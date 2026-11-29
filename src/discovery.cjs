const dgram = require('node:dgram');
const os = require('node:os');
const net = require('node:net');

function localHosts(seeds = []) {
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
  return targets;
}
async function discoverVisca(seeds = []) {
  const targets=localHosts(seeds),hosts=new Set(targets);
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

function position(payload){
  return payload.length===11&&payload[0]===0x90&&payload[1]===0x50&&payload[10]===255&&[...payload.subarray(2,10)].every(n=>n<16);
}
function probeTcp(host,port){
  return new Promise(resolve=>{
    const socket=net.createConnection({host,port}),timer=setTimeout(()=>finish(null),650);let data=Buffer.alloc(0),done=false;
    function finish(value){if(done)return;done=true;clearTimeout(timer);socket.destroy();resolve(value);}
    socket.setTimeout(200,()=>finish(null));
    socket.on('connect',()=>{socket.setTimeout(400);socket.write(Buffer.from('81090612ff','hex'));});
    socket.on('error',()=>finish(null));socket.on('close',()=>finish(null));
    socket.on('data',chunk=>{
      data=Buffer.concat([data,chunk]);if(data.length>64)return finish(null);
      let end;while((end=data.indexOf(255))>=0){const frame=data.subarray(0,end+1);data=data.subarray(end+1);if(position(frame))return finish({host,port,mode:'visca-tcp'});}
    });
  });
}
async function discoverTcp(seeds=[]){
  const jobs=localHosts(seeds).flatMap(host=>[5678,1259].map(port=>({host,port}))),found=[];let index=0;
  await Promise.all(Array.from({length:32},async()=>{while(index<jobs.length){const {host,port}=jobs[index++];const camera=await probeTcp(host,port);if(camera)found.push(camera);}}));
  return found;
}
function describeRtsp(url){
  const parsed=new URL(url);
  if(parsed.protocol!=='rtsp:'||!net.isIPv4(parsed.hostname)||parsed.username||parsed.password)return Promise.resolve(false);
  return new Promise(resolve=>{
    const socket=net.createConnection({host:parsed.hostname,port:Number(parsed.port)||554});let data=Buffer.alloc(0),done=false;
    const timer=setTimeout(()=>finish(false),1500);
    function finish(value){if(done)return;done=true;clearTimeout(timer);socket.destroy();resolve(value);}
    socket.setTimeout(700,()=>finish(false));socket.on('error',()=>finish(false));socket.on('close',()=>finish(false));
    socket.on('connect',()=>socket.write(`DESCRIBE ${url} RTSP/1.0\r\nCSeq: 1\r\nAccept: application/sdp\r\nUser-Agent: PTZ-Vision\r\n\r\n`));
    socket.on('data',chunk=>{
      data=Buffer.concat([data,chunk]);if(data.length>81920)return finish(false);
      const boundary=data.indexOf('\r\n\r\n');if(boundary<0)return;
      const header=data.subarray(0,boundary).toString('utf8');if(!/^RTSP\/1\.0 200\b/.test(header))return finish(false);
      const size=Number(/^Content-Length:\s*(\d+)/im.exec(header)?.[1]);if(!size||size>65536)return finish(false);
      if(data.length>=boundary+4+size){const sdp=data.subarray(boundary+4,boundary+4+size).toString('utf8');finish(/(?:^|\r?\n)m=video\s/.test(sdp)&&/^a=rtpmap:\d+\s+H264\//im.test(sdp));}
    });
  });
}
async function discoverRtsp(host){
  const end=Date.now()+7000;
  for(const port of [554,8554])for(const path of ['/stream2','/stream1','/Streaming/Channels/102','/cam/realmonitor?channel=1&subtype=1','/live/av0','/h264/ch1/sub/av_stream','/live']){
    if(Date.now()>end)return '';
    const url=`rtsp://${host}:${port}${path}`;if(await describeRtsp(url))return url;
  }
  return '';
}
module.exports = { discoverVisca,discoverTcp,discoverRtsp,describeRtsp,probeTcp };
