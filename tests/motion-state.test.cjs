const {test}=require('node:test'),assert=require('node:assert/strict');
const {MotionState}=require('../src/motion-state.cjs');
test('visual state preserves position independently of speed and expires safely',()=>{
 const old=Date.now;let now=10000;Date.now=()=>now;
 try{const s=new MotionState();s.set({x:.1,y:0,z:-.2},{x:.8,y:.5,z:-.7});assert.deepEqual(s.get().display,{x:.8,y:0,z:-.7});assert.equal(s.get().vector.x,.1);now+=1601;assert.deepEqual(s.get().vector,{x:0,y:0,z:0});assert.deepEqual(s.get().display,{x:0,y:0,z:0});s.set({x:0,y:0,z:0});assert.deepEqual(s.get().display,{x:0,y:0,z:0});}finally{Date.now=old;}
});
