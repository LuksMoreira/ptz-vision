const dgram = require('node:dgram');
const os = require('node:os');
const net = require('node:net');

async function discoverVisca(seeds = []) {
  const hosts = new Set(seeds.filter(net.isIPv4));
  for (const item of Object.values(os.networkInterfaces()).flat()) {
    if (item.internal || item.family !== 'IPv4') continue;
    const octets = item.address.split('.').map(Number);
    if (!(octets[0] === 10 || octets[0] === 192 && octets[1] === 168 ||
          octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)) continue;
    const mask = item.netmask.split('.').map(Number);
    for (let last = 1; last < 255; last++) {
      const candidate = [...octets.slice(0,3), last];
      if (candidate.every((value,i) => (value & mask[i]) === (octets[i] & mask[i])))
        hosts.add(candidate.join('.'));
    }
  }
  const targets = [...hosts].slice(0,1024);
  if (!targets.length) return [];
  return new Promise((resolve,reject) => {
    const socket = dgram.createSocket('udp4');
    const found = new Map();
    let timer;
    function finish(error) {
      clearTimeout(timer);
      socket.close(() => error ? reject(error) : resolve([...found.values()]));
    }
    socket.on('error', finish);
    socket.on('message', (message,sender) => {
      if (!hosts.has(sender.address)) return;
      let mode = 'visca-udp', payload = message;
      if (message.length >= 11 && message.readUInt16BE(0) === 0x0111 &&
          message.readUInt16BE(2) === message.length - 8) {
        mode = 'visca-sony';
        payload = message.subarray(8);
      }
      if (payload.length !== 11 || payload[0] !== 0x90 || payload[1] !== 0x50 ||
          payload[10] !== 0xff || [...payload.subarray(2,10)].some(value => value > 15)) return;
      const key = `${sender.address}:${sender.port}:${mode}`;
      found.set(key,{host:sender.address,port:sender.port,mode,localPort:0});
    });
    socket.bind(0, async () => {
      const inquiry = Buffer.from('81090612ff','hex');
      // Read-only pan/tilt inquiry. No reset or movement commands are broadcast.
      const sony = Buffer.concat([Buffer.from('0110000500000000','hex'),inquiry]);
      for (let i = 0; i < targets.length; i += 24) {
        await Promise.all(targets.slice(i,i+24).flatMap(host =>
          [[1259,inquiry],[52381,sony]].map(([port,packet]) => new Promise(done =>
            socket.send(packet,port,host,() => done())))));
        await new Promise(done => setTimeout(done,15));
      }
      timer = setTimeout(() => finish(),1000);
    });
  });
}

module.exports = { discoverVisca };
