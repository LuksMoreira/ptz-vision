const {test}=require('node:test');
const assert=require('node:assert/strict');
const net=require('node:net');
const {once}=require('node:events');
const {describeRtsp,probeTcp}=require('../src/discovery.cjs');

test('VISCA TCP discovery uses a read-only inquiry and validates partial replies',async()=>{
 const server=net.createServer(socket=>socket.once('data',data=>{
  assert.equal(data.toString('hex'),'81090612ff');
  socket.write(Buffer.from('9041ff90500102','hex'));
  setTimeout(()=>socket.end(Buffer.from('030405060708ff','hex')),10);
 }));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const camera=await probeTcp('127.0.0.1',server.address().port);assert.equal(camera.mode,'visca-tcp');}finally{server.close();}
});
test('RTSP discovery accepts H264 video and rejects HEVC or unrelated services',async()=>{
 for(const codec of ['H264','H265']){
  const server=net.createServer(socket=>socket.once('data',data=>{
   assert.match(data.toString(),/^DESCRIBE /);
   const sdp=`v=0\r\nm=video 0 RTP/AVP 96\r\na=rtpmap:96 ${codec}/90000\r\n`;
   socket.end(`RTSP/1.0 200 OK\r\nContent-Length: ${Buffer.byteLength(sdp)}\r\n\r\n${sdp}`);
  }));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{assert.equal(await describeRtsp(`rtsp://127.0.0.1:${server.address().port}/stream`),codec==='H264');}finally{server.close();}
 }
 assert.equal(await describeRtsp('http://127.0.0.1/video'),false);
});
