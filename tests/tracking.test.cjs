const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTracking}=require('../src/tracking.cjs');
test('only camera-confirmed tracking modes enable tracking',()=>{
 for(const mode of ['Off','Single_Track','Frame_Track']) assert.equal(parseTracking(`get_aimode=${mode}\r\n`),mode);
 for(const text of ['','<html>Login</html>','get_aimode=Unsupported','get_aimode=Off_fake','status=200']) assert.throws(()=>parseTracking(text));
});
