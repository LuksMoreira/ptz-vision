const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../src/axis-magnet.js');
test('axis detents suppress accidental cross-axis motion and release for deliberate diagonals',()=>{
 const m=create();assert.deepEqual(m.apply(.8,.1),{x:.8,y:0,axis:'x'});
 assert.equal(m.apply(.8,.35).y,0,'hysteresis holds outside entry cone');
 assert.deepEqual(m.apply(.8,.65),{x:.8,y:.65,axis:null});
 assert.equal(m.apply(.8,.15).axis,'x','reacquires');m.reset();
 assert.deepEqual(m.apply(-.1,-.8),{x:0,y:-.8,axis:'y'});
 assert.equal(m.apply(0,0).axis,null,'center clears lock');
 assert.deepEqual(m.apply(.6,.6),{x:.6,y:.6,axis:null},'diagonal from center is preserved');
});
test('all levels, signs, off, and invalid inputs remain bounded and stop safely',()=>{
 for(const level of ['light','medium','strong'])for(const sign of [-1,1]){const m=create();assert.equal(m.apply(sign*.9,sign*.05,level).y,0);assert.equal(m.apply(sign*.9,sign*.9,level).axis,null);m.reset();assert.equal(m.apply(sign*.05,sign*.9,level).x,0);}
 const m=create();m.apply(1,0);assert.deepEqual(m.apply(.8,.1,'off'),{x:.8,y:.1,axis:null});assert.deepEqual(m.apply(NaN,1),{x:0,y:0,axis:null});
});
