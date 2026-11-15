const http = require('node:http');
const net = require('node:net');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const run = promisify(execFile);
const defaultCamera = '192.0.2.1';
const settingsDir = process.env.RUNPU_SETTINGS_DIR || path.join(process.env.LOCALAPPDATA || require('node:os').homedir(), 'RunpuPTZ');
const settingsFile = path.join(settingsDir, 'config.json');
let camera = defaultCamera;
let presets = [];
try {
  const config = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  if (net.isIPv4(config.camera)) camera = config.camera;
  if (Array.isArray(config.presets)) presets = config.presets.filter(preset =>
    preset && typeof preset.id === 'string' && typeof preset.name === 'string' &&
    net.isIPv4(preset.camera) && validPosition(preset.panTilt, 8) && validPosition(preset.zoom, 4));
} catch (error) {
  if (error.code !== 'ENOENT') console.error('Não foi possível ler a configuração:', error.message);
}
const address = '127.0.0.1';
const port = 8758;
const origin = `http://${address}:${port}`;
const html = fs.readFileSync(path.join(__dirname, 'painel.html'));
const trackingModes = ['Off', 'Single_Track', 'Frame_Track'];
const directions = { left: [1,3], right: [2,3], up: [3,1], down: [3,2], stop: [3,3] };
const lens = {
  zoom: { register: 7, directions: { stop: 0, in: 0x20, out: 0x30 } },
  focus: { register: 8, directions: { stop: 0, far: 0x20, near: 0x30 } }
};
const timers = {};
let queue = Promise.resolve();

function serialize(action) {
  const result = queue.then(action);
  queue = result.catch(() => {});
  return result;
}

function validPosition(position, length) {
  return Array.isArray(position) && position.length === length &&
    position.every(value => Number.isInteger(value) && value >= 0 && value <= 15);
}

async function readPosition(command, length) {
  const reply = await visca(command, true);
  const position = reply.slice(2, -1);
  if (!validPosition(position, length)) throw new Error('A câmera retornou uma posição VISCA inválida');
  return position;
}

function cameraPresets() {
  return presets.filter(preset => preset.camera === camera).map(({ id, name }) => ({ id, name }));
}

async function saveConfig(nextCamera, nextPresets) {
  await fs.promises.mkdir(settingsDir, { recursive: true });
  const pendingFile = path.join(settingsDir, `config-${process.pid}.tmp`);
  await fs.promises.writeFile(pendingFile, JSON.stringify({ camera: nextCamera, presets: nextPresets }) + '\n');
  await fs.promises.rename(pendingFile, settingsFile);
  camera = nextCamera;
  presets = nextPresets;
}

function visca(bytes, inquiry = false) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(5678, camera);
    let frame = [];
    function finish(error, result) {
      socket.destroy();
      if (error) reject(error);
      else resolve(result);
    }
    socket.setTimeout(1200, () => finish(new Error('Sem resposta VISCA da câmera')));
    socket.on('error', error => finish(error));
    socket.on('end', () => finish(new Error('Conexão VISCA encerrada')));
    socket.on('connect', () => socket.write(Buffer.from([0x81, ...bytes, 0xff])));
    socket.on('data', chunk => {
      for (const byte of chunk) {
        frame.push(byte);
        if (byte !== 0xff) continue;
        const type = frame[1] & 0xf0;
        if (type === 0x60) return finish(new Error(`A câmera recusou o comando VISCA (${Buffer.from(frame).toString('hex')})`));
        if (type === 0x50 || (!inquiry && type === 0x40)) return finish(null, frame);
        frame = [];
      }
    });
  });
}

async function cgi(endpoint, target = camera) {
  const login = process.env.PTZ_LOGIN;
  if (!login) throw new Error('Configure PTZ_LOGIN para usar o rastreamento da câmera.');
  const curl = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe');
  const { stdout } = await run(curl, [
    '--silent', '--show-error', '--fail', '--max-time', '3', '--digest', '--user',
    login, `http://${target}/cgi-bin/${endpoint}`
  ], { windowsHide: true });
  return stdout;
}

async function trackingStatus(target) {
  const result = await cgi('param.cgi?get_aimode', target);
  const mode = /^get_aimode=(\S+)/m.exec(result)?.[1];
  if (!mode) throw new Error('A câmera não informou o modo de rastreamento');
  return mode;
}

async function focusStatus() {
  const reply = await visca([9, 4, 0x38], true);
  return { 2: 'auto', 3: 'manual' }[reply[2]] ?? null;
}

async function move(axis, direction, speed) {
  clearTimeout(timers[axis]);
  if (direction !== 'stop') {
    const timer = setTimeout(() => {
      serialize(() => {
        if (timers[axis] === timer) return move(axis, 'stop', 1);
      }).catch(console.error);
    }, 1500);
    timers[axis] = timer;
  } else {
    delete timers[axis];
  }
  if (axis === 'pan') {
    await visca([1, 6, 1, speed, speed, ...directions[direction]]);
  } else {
    const { register, directions } = lens[axis];
    const opcode = directions[direction] + (direction === 'stop' ? 0 : speed);
    await visca([1, 4, register, opcode]);
  }
}

async function stopAll() {
  try {
    await move('pan', 'stop', 1);
  } finally {
    try {
      await move('zoom', 'stop', 1);
    } finally {
      if (timers.focus) await move('focus', 'stop', 1);
    }
  }
}

const server = http.createServer(async (req, res) => {
  function json(code, data) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }
  if (req.headers.host !== `${address}:${port}`) return json(403, {});
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(204, { 'X-PTZ-Vision': '1', 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (req.method === 'GET' && (req.url === '/' || req.url === '/obs')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(html);
  }
  try {
    if (req.method === 'GET' && req.url === '/settings') return json(200, { camera });
    if (req.method === 'GET' && req.url === '/presets') return json(200, { camera, presets: cameraPresets() });
    if (req.method === 'GET' && req.url === '/status') {
      const { target, ptz, focus, tracking } = await serialize(async () => {
        const target = camera;
        const tracking = trackingStatus(target).catch(() => null);
        const ptz = await visca([9, 6, 0x12], true).then(() => true, () => false);
        const focus = ptz ? await focusStatus().catch(() => null) : null;
        return { target, ptz, focus, tracking };
      });
      return json(200, { camera: target, ptz, focus, tracking: await tracking });
    }
    if (req.method !== 'POST' || req.headers.origin !== origin) return json(404, {});
    const url = new URL(req.url, origin);
    if (url.pathname === '/release') {
      await serialize(async () => {
        for (const axis of Object.keys(timers)) await move(axis, 'stop', 1);
      });
      return json(200, {});
    }
    if (['/presets', '/presets/recall', '/presets/delete'].includes(url.pathname)) {
      const { pathname, searchParams } = url;
      const result = await serialize(async () => {
        if (searchParams.get('camera') !== camera) {
          return { code: 409, error: 'O IP da câmera mudou. Abra a aba Presets novamente.' };
        }
        if (pathname === '/presets') {
          const name = searchParams.get('name')?.trim();
          if (!name || name.length > 60) return { code: 400, error: 'Digite um nome com até 60 caracteres.' };
          if (cameraPresets().some(preset => preset.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
            return { code: 409, error: 'Já existe um preset com esse nome para esta câmera.' };
          }
          await stopAll();
          const panTilt = await readPosition([9, 6, 0x12], 8);
          const zoom = await readPosition([9, 4, 0x47], 4);
          await saveConfig(camera, [...presets, { id: randomUUID(), camera, name, panTilt, zoom }]);
        } else {
          const preset = presets.find(entry => entry.camera === camera && entry.id === searchParams.get('id'));
          if (!preset) return { code: 404, error: 'Preset não encontrado.' };
          if (pathname === '/presets/delete') {
            await saveConfig(camera, presets.filter(entry => entry !== preset));
          } else {
            await stopAll();
            await visca([1, 6, 2, 8, 8, ...preset.panTilt]);
            await visca([1, 4, 0x47, ...preset.zoom]);
          }
        }
        return { code: 200, camera, presets: cameraPresets() };
      });
      const { code, ...data } = result;
      return json(code, data);
    }
    if (url.pathname === '/settings') {
      const ip = url.searchParams.get('camera')?.trim();
      if (!ip || !net.isIPv4(ip)) return json(400, { error: 'Digite um endereço IPv4 válido, como 192.168.1.100.' });
      const saved = await serialize(async () => {
        if (ip === camera) return camera;
        if (Object.keys(timers).length) await stopAll();
        await saveConfig(ip, presets);
        return camera;
      });
      return json(200, { camera: saved });
    }
    if (url.pathname === '/stop') {
      await serialize(stopAll);
      return json(200, {});
    }
    if (url.pathname === '/focus') {
      const mode = url.searchParams.get('mode');
      if (!['auto', 'manual'].includes(mode)) return json(400, { error: 'Modo de foco inválido' });
      const actual = await serialize(async () => {
        if (timers.focus) await move('focus', 'stop', 1);
        await visca([1, 4, 0x38, mode === 'auto' ? 2 : 3], true);
        return focusStatus();
      });
      if (actual !== mode) return json(502, { error: 'A câmera não confirmou o modo de foco' });
      return json(200, { focus: actual });
    }
    if (url.pathname === '/tracking') {
      const mode = url.searchParams.get('mode');
      if (!trackingModes.includes(mode)) return json(400, { error: 'Modo inválido' });
      const actual = await serialize(async () => {
        await stopAll();
        const result = JSON.parse(await cgi(`ptzctrl.cgi?post_aimode&${mode}`));
        if (String(result.status) !== '200') throw new Error('A câmera recusou o modo de rastreamento');
        let actual;
        for (let attempt = 0; attempt < 10; attempt++) {
          actual = await trackingStatus();
          if (actual === mode) return actual;
          await delay(200);
        }
        return actual;
      });
      if (actual !== mode) return json(502, { error: 'A câmera não confirmou o modo solicitado', tracking: actual });
      return json(200, { tracking: actual });
    }
    if (url.pathname === '/move') {
      const axis = url.searchParams.get('axis');
      const direction = url.searchParams.get('direction');
      const speed = Number(url.searchParams.get('speed'));
      const valid = axis === 'pan' ? Object.keys(directions) : Object.keys(lens[axis]?.directions ?? {});
      if (!valid.includes(direction) || !Number.isInteger(speed) || speed < 1 || speed > (axis === 'pan' ? 18 : 7)) {
        return json(400, { error: 'Movimento inválido' });
      }
      await serialize(() => move(axis, direction, speed));
      return json(200, {});
    }
    return json(404, {});
  } catch (error) {
    const message = error.cmd ? 'Falha ao acessar a interface da câmera' : error.message;
    return json(502, { error: message });
  }
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE' && process.argv.includes('--open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true });
  } else {
    console.error(error.message);
    process.exitCode = 1;
  }
});
server.listen(port, address, () => {
  console.log(`PTZ Vision disponível em ${origin}`);
  if (process.argv.includes('--open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true });
  }
});
