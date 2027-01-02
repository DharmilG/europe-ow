import type { Aabb2D, PlayerState } from './player.entity.js';
import { advanceVerticalMotion, BUILDING_CAMERA_PADDING, DEFAULT_PLAYER_RADIUS, sweepPlayerSlide } from './player.entity.js';
import { BROGLIE_BEARING, BROGLIE_COLLIDERS, BROGLIE_WALKABLE, BROGLIE_PROMENADE, BROGLIE_STATION } from '../../../../packages/worldgen/src/tile/tile.broglie.fixture.mjs';

// Spatial bins contain indices into pre-expanded AABBs. All candidate and
// result storage is reused on the movement hot path; door changes rebuild
// the grid only on a successful fresh G edge. Coordinates here are s/t.
export function createBroglieGrid(raw:ReadonlyArray<Aabb2D>,radius=DEFAULT_PLAYER_RADIUS){
 const padding=radius+BUILDING_CAMERA_PADDING,cell=8;
 const boxes=raw.map(b=>({minX:b.minX-padding,maxX:b.maxX+padding,minY:b.minY-padding,maxY:b.maxY+padding}));
 const minX=-32,minY=-16,width=64,height=32;
 const bins:Array<number[]>=Array.from({length:width*height},()=>[]);
 for(let i=0;i<boxes.length;i++){const b=boxes[i];for(let x=Math.floor(b.minX/cell);x<=Math.floor(b.maxX/cell);x++)for(let y=Math.floor(b.minY/cell);y<=Math.floor(b.maxY/cell);y++){const ix=x-minX,iy=y-minY;if(ix>=0&&ix<width&&iy>=0&&iy<height)bins[iy*width+ix].push(i);}}
 const marks=new Uint32Array(boxes.length), candidates=new Uint32Array(boxes.length), result={x:0,y:0,collided:false};let epoch=0;
 return {move(x:number,y:number,dx:number,dy:number){
   result.collided=false;
   // Rare malformed/teleported starting overlap uses the tested union recovery.
   const startBin=bins[(Math.floor(y/cell)-minY)*width+Math.floor(x/cell)-minX];
   if(startBin)for(const index of startBin){const b=boxes[index];if(x>b.minX&&x<b.maxX&&y>b.minY&&y<b.maxY){const safe=sweepPlayerSlide(x,y,dx,dy,0,boxes);result.x=safe.x;result.y=safe.y;result.collided=safe.collided;return result;}}
   for(let contact=0;contact<4;contact++){
     epoch=(epoch+1)>>>0;if(epoch===0){marks.fill(0);epoch=1;}
     let n=0;
     const lowX=Math.max(minX,Math.floor(Math.min(x,x+dx)/cell)),highX=Math.min(minX+width-1,Math.floor(Math.max(x,x+dx)/cell));
     const lowY=Math.max(minY,Math.floor(Math.min(y,y+dy)/cell)),highY=Math.min(minY+height-1,Math.floor(Math.max(y,y+dy)/cell));
     for(let ix=lowX;ix<=highX;ix++)for(let iy=lowY;iy<=highY;iy++)for(const index of bins[(iy-minY)*width+ix-minX])if(marks[index]!==epoch){marks[index]=epoch;candidates[n++]=index;}
     let best=Infinity,nx=0,ny=0,bestIndex=Infinity;
     for(let k=0;k<n;k++){
       const index=candidates[k],b=boxes[index];let entry=-Infinity,exit=Infinity,hx=0,hy=0;
       if(Math.abs(dx)<1e-12){if(x<=b.minX||x>=b.maxX)continue;}else{const a=(b.minX-x)/dx,c=(b.maxX-x)/dx;entry=Math.min(a,c);exit=Math.max(a,c);hx=-Math.sign(dx);}
       if(Math.abs(dy)<1e-12){if(y<=b.minY||y>=b.maxY)continue;}else{const a=(b.minY-y)/dy,c=(b.maxY-y)/dy,near=Math.min(a,c);if(near>entry){entry=near;hx=0;hy=-Math.sign(dy);}exit=Math.min(exit,Math.max(a,c));}
       if(entry>=exit||exit<0||entry<0||entry>1)continue;
       if(entry<best||(entry===best&&index<bestIndex)){best=entry;bestIndex=index;nx=hx;ny=hy;}
     }
     if(!Number.isFinite(best)){x+=dx;y+=dy;break;}
     result.collided=true;x+=dx*best+nx*1e-7;y+=dy*best+ny*1e-7;dx*=1-best;dy*=1-best;const inward=Math.min(0,dx*nx+dy*ny);dx-=inward*nx;dy-=inward*ny;
   }
   result.x=x;result.y=y;return result;
 }};
}
const bearing=BROGLIE_BEARING*Math.PI/180,east=Math.sin(bearing),north=Math.cos(bearing);
export function broglieFloor(s:number,t:number){
 if(s>=BROGLIE_STATION.minX&&s<=BROGLIE_STATION.maxX&&t>=BROGLIE_STATION.minY&&t<=BROGLIE_STATION.maxY)return .16;
 return s>=BROGLIE_PROMENADE.minX&&s<=BROGLIE_PROMENADE.maxX&&Math.abs(t)<=BROGLIE_PROMENADE.maxY?.12:0;
}
export function createBroglieMovement(doorBoxes:ReadonlyArray<Aabb2D>=[]){
 let grid=createBroglieGrid([...BROGLIE_COLLIDERS,...doorBoxes]);
 return {setDoors(boxes:ReadonlyArray<Aabb2D>){grid=createBroglieGrid([...BROGLIE_COLLIDERS,...boxes]);},
 step(state:PlayerState,dx:number,dy:number,dt:number,jumpPressed:boolean,sprintIntent:boolean){
   const s=state.x*east+state.y*north,t=-state.x*north+state.y*east;
   const moved=grid.move(s,t,dx*east+dy*north,-dx*north+dy*east);
   const r=state.radius,ns=Math.max(BROGLIE_WALKABLE.minX+r,Math.min(BROGLIE_WALKABLE.maxX-r,moved.x)),nt=Math.max(BROGLIE_WALKABLE.minY+r,Math.min(BROGLIE_WALKABLE.maxY-r,moved.y));
   const x=ns*east-nt*north,y=ns*north+nt*east,dist=Math.hypot(x-state.x,y-state.y);
   state.vx=x-state.x;state.vy=y-state.y;if(dist>1e-4)state.yawRad=Math.atan2(state.vy,state.vx);state.x=x;state.y=y;
   state.groundOffset=broglieFloor(ns,nt);state.inWater=state.submerged=false;
   advanceVerticalMotion(state,state.groundOffset,false,dt,jumpPressed,state);
   if(state.grounded)state.stepAccum+=dist;
   const speed=dt>0&&state.grounded?dist/dt:0;
   state.gaitSpeed+=(speed-state.gaitSpeed)*(1-Math.exp(-dt*16));if(speed<.025&&state.gaitSpeed<.025)state.gaitSpeed=0;
   const target=sprintIntent&&dt>0?Math.min(1,dist/dt/5):0;
   state.sprintBlend+=(target-state.sprintBlend)*(1-Math.exp(-dt*10));if(target===0&&state.sprintBlend<.002)state.sprintBlend=0;
   const phase=state.stepAccum/3.2*Math.PI*2,weight=state.grounded?Math.min(1,state.gaitSpeed/5):0;
   const pitch=weight*(-.24*Math.cos(phase*2)+.08*Math.sin(phase))-.32*state.sprintBlend;
   state.cameraPitch+=(pitch-state.cameraPitch)*(1-Math.exp(-dt*10));if(pitch===0&&Math.abs(state.cameraPitch)<.002)state.cameraPitch=0;
   return state;
 }};
}
