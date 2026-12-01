class MotionState{
 constructor(){this.set({x:0,y:0,z:0});}
 set(vector,display=vector){this.value={...vector};this.display={};for(const axis of ['x','y','z'])this.display[axis]=vector[axis]===0?0:Math.max(-1,Math.min(1,Number(display[axis])||vector[axis]));this.at=Date.now();}
 get(){const fresh=Date.now()-this.at<1600;return {vector:fresh?this.value:{x:0,y:0,z:0},display:fresh?this.display:{x:0,y:0,z:0},at:this.at};}
}
module.exports={MotionState};
