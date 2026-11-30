const {test}=require('node:test'),assert=require('node:assert/strict');
const {inventory,captureSource,probeSerial}=require('../src/usb-discovery.cjs');
test('USB preview uses the exact connected identity rather than a duplicate friendly name',()=>{
 const devices=[{id:'@device:pnp:usb#one',name:'Camera'},{id:'@device:pnp:usb#two',name:'Camera'}];assert.deepEqual(captureSource(devices[1].id,devices),{captureDevice:'@device_pnp_usb#two'});assert.throws(()=>captureSource('unplugged',devices));
});
test('only confirmed Pan/Tilt cameras are listed; webcams, focus-only devices and peripherals are excluded',async()=>{
 const calls=[],pnp=[1,2,3].map(i=>({Name:'Camera '+i,PNPClass:'Camera',PNPDeviceID:'USB\\VID_TEST\\'+i}));pnp.push({Name:'HID',PNPClass:'HIDClass',PNPDeviceID:'USB\\HID'});
 const result=await inventory({inspect:async()=>pnp,bridge:async(action,id)=>{calls.push(action);if(action==='list')return JSON.stringify([1,2,3].map(i=>({id:'@device:pnp:usb#vid_test#'+i,name:'Camera '+i})));if(action==='ports')return '[]';if(id.endsWith('1'))return '{"axes":[true,true,true,true]}';if(id.endsWith('2'))return '{"axes":[false,false,false,true]}';throw Error('Busy');}});
 assert.equal(result.detected.length,1);assert.equal(result.detected[0].name,'Camera 1');assert.equal(result.devices.length,1);assert(calls.every(a=>['list','ports','status'].includes(a)));
});
test('VISCA serial identification sends only position inquiries and checks reply address and payload',async()=>{
 const calls=[];const result=await probeSerial(async(...args)=>{calls.push(args);return args[2]===38400&&args[3]==='82090612ff'?'a0500000000000000000ff':'';},{com:'COM5',key:'serial'});
 assert.equal(result.baud,38400);assert.equal(result.unit,2);assert(calls.every(a=>a[0]==='serial'&&/^8[1-7]090612ff$/.test(a[3])&&a[4]==='1'));
 assert.equal(await probeSerial(async()=> '90501000000000000000ff',{com:'COM5'},()=>true),null);
});
test('serial adapters remain hidden until confirmed and container association identifies camera video',async()=>{
 const serial={key:'USB\\SERIAL',name:'Camera USB serial',com:'COM5',baud:9600,unit:1,container:'same-device'};
 const options={inspect:async()=>[{Name:'Capture',PNPClass:'Camera',PNPDeviceID:'USB\\VIDEO',Container:'same-device'},{Name:'Adapter (COM5)',PNPClass:'Ports',PNPDeviceID:serial.key,Container:'same-device',Com:'COM5'}],bridge:async action=>action==='list'?'[{"id":"@device:pnp:usb#video","name":"Capture"}]':action==='ports'?'["COM5"]':'{"axes":[false,false,false,false]}'};
 assert.equal((await inventory(options)).detected.length,0);const result=await inventory({...options,confirmed:new Map([[serial.key,serial]])});assert.equal(result.detected.length,1);assert.equal(result.detected[0].mode,'serial');assert.equal(result.detected[0].previewDevice,'@device:pnp:usb#video');assert.deepEqual(result.ports,['COM5']);
});
