const net = require('node:net');
const dgram = require('node:dgram');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

async function bridge(...args) {
  try {
    const { stdout } = await run(path.join(__dirname, 'camera-bridge.exe'), args.map(String), {
      windowsHide: true, timeout: 3500
    });
    return stdout.trim();
  } catch (error) {
    throw new Error(error.stderr?.trim() || 'O serviço USB/serial do PTZ Vision está indisponível.');
  }
}

function parseReply(frame, inquiry) {
  if (frame.length < 3 || (frame[0] & 0x0f) !== 0) return null;
  const type = frame[1] & 0xf0;
  if (type === 0x60) throw new Error(`A câmera recusou o VISCA (${Buffer.from(frame).toString('hex')}).`);
  return type === 0x50 || (!inquiry && type === 0x40) ? frame : null;
}

function tcp(host, port, packet, inquiry) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(port, host);
    const timer = setTimeout(() => finish(new Error('Sem resposta VISCA via TCP.')), 1200);
    let frame = [];
    function finish(error, result) {
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve(result);
    }
    socket.on('error', error => finish(error));
    socket.on('end', () => finish(new Error('Conexão VISCA encerrada.')));
    socket.on('connect', () => socket.write(packet));
    socket.on('data', chunk => {
      try {
        for (const byte of chunk) {
          frame.push(byte);
          if (byte !== 0xff && frame.length < 64) continue;
          const result = byte === 0xff ? parseReply(frame, inquiry) : null;
          if (result) return finish(null, result);
          frame = [];
        }
      } catch (error) { finish(error); }
    });
  });
}

function sonyPacket(type, sequence, packet) {
  const header = Buffer.alloc(8);
  header.writeUInt16BE(type);
  header.writeUInt16BE(packet.length, 2);
  header.writeUInt32BE(sequence, 4);
  return Buffer.concat([header, packet]);
}

function udp(connection) {
  let nextSequence = 0;
  let reset = false;
  const sony = connection.mode === 'visca-sony';
  return (packet, inquiry) => new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    const timer = setTimeout(() => finish(new Error('Sem resposta VISCA via UDP.')), 1300);
    let finished = false;
    let waitingForReset = sony && !reset;
    let sequence;
    function finish(error, result) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const done = () => error ? reject(error) : resolve(result);
      try { socket.close(done); } catch { done(); }
    }
    function send(data) {
      socket.send(data, connection.port, connection.host, error => {
        if (error) finish(error);
      });
    }
    function sendVisca() {
      sequence = nextSequence;
      nextSequence = (nextSequence + 1) >>> 0;
      send(sony ? sonyPacket(inquiry ? 0x0110 : 0x0100, sequence, packet) : packet);
    }
    socket.on('error', error => finish(error.code === 'EADDRINUSE'
      ? new Error('A porta UDP local está em uso. Feche outro controlador VISCA ou ajuste a porta local.')
      : error));
    socket.on('message', (message, remote) => {
      if (remote.address !== connection.host || finished) return;
      try {
        if (sony) {
          if (message.length < 9 || message.readUInt16BE(2) !== message.length - 8) return;
          const type = message.readUInt16BE(0);
          if (waitingForReset) {
            if (type !== 0x0201 || message[8] !== 1) return;
            waitingForReset = false;
            reset = true;
            return sendVisca();
          }
          if (message.readUInt32BE(4) !== sequence) return;
          if (type === 0x0201) {
            reset = false;
            nextSequence = 0;
            return finish(new Error('Sequência Sony reiniciada. Repita o comando.'));
          }
          if (type !== 0x0111) return;
          message = message.subarray(8);
        }
        if (message[message.length - 1] !== 0xff) return;
        const result = parseReply([...message], inquiry);
        if (result) finish(null, result);
      } catch (error) { finish(error); }
    });
    socket.bind(sony ? connection.localPort : 0, () => {
      if (waitingForReset) send(sonyPacket(0x0200, 0, Buffer.from([1])));
      else sendVisca();
    });
  });
}

function viscaTransport(connection) {
  const viaUdp = ['visca-udp', 'visca-sony'].includes(connection.mode) ? udp(connection) : null;
  return (bytes, inquiry = false) => {
    const packet = Buffer.from([0x80 + (connection.unit || 1), ...bytes, 0xff]);
    if (viaUdp) return viaUdp(packet, inquiry);
    if (connection.mode === 'serial') {
      return bridge('serial', connection.com, connection.baud, packet.toString('hex'), inquiry ? '1' : '0')
        .then(hex => parseReply([...Buffer.from(hex, 'hex')], inquiry));
    }
    return tcp(connection.host, connection.port, packet, inquiry);
  };
}

function uvcDriver(connection) {
  const call = (...args) => bridge(args[0], connection.device, ...args.slice(1));
  return {
    status: async () => JSON.parse(await call('status')),
    move: (axis, direction, speed) => {
      if (direction === 'stop') return;
      const [property, sign] = { left:[0,-1], right:[0,1], up:[1,1], down:[1,-1],
        in:[2,1], out:[2,-1], far:[3,1], near:[3,-1] }[direction];
      return call('step', property, sign, speed);
    },
    async vector({x, y, z}) {
      // UVC exposes finite driver steps rather than continuous velocities.
      for (const [property, value, maximum] of [[0,x,18],[1,y,18],[2,z,7]]) {
        if (value !== 0) await call('step', property, Math.sign(value), Math.max(1, Math.round(Math.abs(value) * maximum)));
      }
    },
    focus: async mode => { await call('focus', mode); return JSON.parse(await call('status')).focus; },
    capture: async () => ({ usb: JSON.parse(await call('position')) }),
    recall: position => call('recall', ...position.usb),
  };
}

function onvifDriver(connection) {
  let client;
  let pending;
  let movingPan = false;
  let movingZoom = false;
  async function open() {
    if (client) return client;
    if (pending) return pending;
    const { Onvif } = require('onvif');
    const login = process.env.PTZ_ONVIF_LOGIN || process.env.PTZ_LOGIN || '';
    const separator = login.indexOf(':');
    const endpoint = `${connection.secure ? 'https' : 'http'}://${connection.host}:${connection.port}${connection.endpoint}`;
    const candidate = new Onvif({ url:endpoint, username:separator < 0 ? login : login.slice(0, separator),
      password:separator < 0 ? '' : login.slice(separator + 1), timeout:1500, preserveAddress:true });
    pending = candidate.connect().then(() => (client = candidate)).catch(async error => {
      await candidate.close().catch(() => {});
      throw error;
    }).finally(() => { pending = null; });
    return pending;
  }
  const profile = connection.profile ? { profileToken:connection.profile } : {};
  return {
    async close() { if (client) await client.close(); },
    async status() {
      const status = await (await open()).ptz.getStatus(profile);
      return { axes:[true,true,true,false], focus:null,
        presetSupport: !!status.position?.panTilt && !!status.position?.zoom };
    },
    async move(axis, direction, speed) {
      if (axis === 'focus' && direction === 'stop') return;
      if (axis === 'focus') throw new Error('Foco indisponível neste modo ONVIF.');
      const ptz = (await open()).ptz;
      if (direction === 'stop') return ptz.stop({...profile, panTilt:axis === 'pan', zoom:axis === 'zoom'});
      const value = speed / (axis === 'pan' ? 18 : 7);
      const velocity = axis === 'zoom' ? { zoom:{x:direction === 'in' ? value : -value} } :
        { panTilt:{ x:direction === 'left' ? -value : direction === 'right' ? value : 0,
          y:direction === 'down' ? -value : direction === 'up' ? value : 0 } };
      return ptz.continuousMove({...profile, velocity, timeout:1500});
    },
    async vector({x, y, z}) {
      const ptz = (await open()).ptz;
      const panTilt = x !== 0 || y !== 0;
      const zoom = z !== 0;
      if (!panTilt && !zoom) {
        await ptz.stop({...profile,panTilt:true,zoom:true});
        movingPan = movingZoom = false;
        return;
      }
      const stopPan = movingPan && !panTilt;
      const stopZoom = movingZoom && !zoom;
      if (stopPan || stopZoom) {
        await ptz.stop({...profile,panTilt:stopPan,zoom:stopZoom});
      }
      const velocity = {};
      if (panTilt) velocity.panTilt = {x,y};
      if (zoom) velocity.zoom = {x:z};
      await ptz.continuousMove({...profile,velocity,timeout:1500});
      movingPan = panTilt;
      movingZoom = zoom;
    },
    async capture() {
      const { position } = await (await open()).ptz.getStatus(profile);
      if (!position?.panTilt || !position?.zoom) throw new Error('O perfil ONVIF não fornece posição absoluta completa.');
      return { onvif:position };
    },
    async recall(position) { await (await open()).ptz.absoluteMove({...profile, position:position.onvif}); },
    async stream() {
      const session = await open();
      try {
        return (await session.media.getStreamUri({...profile, protocol:'RTSP'})).uri;
      } catch (error) {
        if (!session.uri.media2) throw error;
        return session.media2.getStreamUri({...profile, protocol:'RtspUnicast'});
      }
    },
  };
}

module.exports = { bridge, viscaTransport, uvcDriver, onvifDriver };
