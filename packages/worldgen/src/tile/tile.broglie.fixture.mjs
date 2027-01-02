// Place Broglie, Strasbourg. Authored 1:1 architectural proxies based on the
// maintainer's dimensions and the local OSM landmark positions, not a survey.
// Sources: https://www.strasbourg.eu/lieu/-/entity/id/686724/place-broglie
// https://www.openstreetmap.org/way/15804731 (OSM contributors, local extract).
import { ecefFromLonLatHeight, buildTileManifest } from './tile.quantize.mjs';
export const BROGLIE_ORIGIN = Object.freeze({lat:48.585088,lon:7.750421});
export const BROGLIE_BEARING = 57; // degrees clockwise from north, SW to NE
const rad = Math.PI/180, bearing=BROGLIE_BEARING*rad;
const east=Math.sin(bearing), north=Math.cos(bearing);
const lat=BROGLIE_ORIGIN.lat*rad, lon=BROGLIE_ORIGIN.lon*rad;
const originECEF=ecefFromLonLatHeight(BROGLIE_ORIGIN.lat,BROGLIE_ORIGIN.lon);
export function wgs84ToBroglie(lonDeg,latDeg){
  const p=ecefFromLonLatHeight(latDeg,lonDeg).map((v,i)=>v-originECEF[i]);
  return {x:-Math.sin(lon)*p[0]+Math.cos(lon)*p[1],y:-Math.sin(lat)*Math.cos(lon)*p[0]-Math.sin(lat)*Math.sin(lon)*p[1]+Math.cos(lat)*p[2]};
}
export function broglieToWgs84(x,y){
  let a=BROGLIE_ORIGIN.lon+x/73780,b=BROGLIE_ORIGIN.lat+y/111200;
  for(let i=0;i<4;i++){const p=wgs84ToBroglie(a,b);a+=(x-p.x)/73780;b+=(y-p.y)/111200;}
  return [a,b];
}
// s is the promenade axis; t points to the NW. Render/world XY is ENU.
export function broglieToWorld(s,t){return {x:s*east-t*north,y:s*north+t*east};}
export function worldToBroglie(x,y){return {x:x*east+y*north,y:-x*north+y*east};}
const rect=(minX,maxX,minY,maxY)=>Object.freeze({minX,maxX,minY,maxY});
export function broglieCorners(r){return [[r.minX,r.minY],[r.maxX,r.minY],[r.maxX,r.maxY],[r.minX,r.maxY]].map(([s,t])=>broglieToWorld(s,t));}
export const BROGLIE_SQUARE=rect(-145,130,-25,25);
export const BROGLIE_PROMENADE=rect(-145,130,-12,12);
export const BROGLIE_WALKABLE=rect(-153,140,-32,25);
export const BROGLIE_MAP_BOUNDS=rect(-155,180,-60,60);
export const BROGLIE_ROADS=[rect(-145,130,12,25),rect(-145,130,-25,-12)];
export const BROGLIE_TRACKBED=rect(-145,130,15,20);
export const BROGLIE_GAUGE=1.435;
export const BROGLIE_RAILS=[-1,1].map(side=>{const t=17.5+side*BROGLIE_GAUGE/2;return rect(-145,130,t-.045,t+.045)});
export const BROGLIE_STATION=rect(-92,-48,20,24);
export const BROGLIE_SHELTER=rect(-82,-70,22,23.5);
const building=(id,label,s0,s1,t0,t1,height,levels,roof,front)=>Object.freeze({id,label,...rect(s0,s1,t0,t1),height,levels,roof,front});
export const BROGLIE_BUILDINGS=Object.freeze([
  building('opera','Opéra national du Rhin',130,178,-22,22,19,4,'neoclassical-portico','sw'),
  building('hotel-ville','Hôtel de Ville / Hôtel de Hanau',-38,12,-58,-32,16,3,'mansard-slate','nw'),
  building('banque','Banque de France',-118,-76,25,57,17,4,'mansard-slate','se'),
  ...[[-145,-121],[-75,-52],[-51,-28],[-27,-4],[-3,22],[23,50],[51,78],[79,107],[108,129]].map(([a,b],i)=>building('nw-'+i,i===0?'1 Place Broglie':i===4?'Hôtel des Deux-Ponts':'Historic NW row '+(i+1),a,b,25,43,i%2?17:15,i%2?5:4,i%2?'mansard-slate':'pitched-terracotta','se')),
  building('se-sw','Rue de la Mésange frontage',-145,-40,-47,-25,16,4,'mansard-slate','nw'),
  building('se-civic','Rue Brûlée civic frontage',14,75,-49,-25,16,4,'mansard-slate','nw'),
  building('se-ne','Palais du Gouverneur frontage',77,129,-52,-25,17,4,'mansard-slate','nw'),
]);
export const BROGLIE_CHALETS=Object.freeze(Array.from({length:48},(_,i)=>{const s=-116+Math.floor(i/2)*9.5,t=i%2?6.5:-6.5;return Object.freeze({id:'chalet-'+i,...rect(s-1.5,s+1.5,t-1.25,t+1.25),eave:2.2,height:3,front:i%2?'se':'nw'});}));
export const BROGLIE_TRADES=[0,17,34].map((i,j)=>({id:['stall-bretzel','stall-bakery','stall-wine'][j],chaletId:BROGLIE_CHALETS[i].id,...broglieToWorld((BROGLIE_CHALETS[i].minX+BROGLIE_CHALETS[i].maxX)/2,i%2?5.25:-5.25)}));
export const BROGLIE_TREES=Array.from({length:24},(_,i)=>({s:-125+Math.floor(i/2)*21,t:i%2?10.5:-10.5}));
export const BROGLIE_LANTERNS=Array.from({length:14},(_,i)=>({s:-125+Math.floor(i/2)*38,t:i%2?11:-11}));
export const BROGLIE_ARCH=rect(-136,-135,-4.5,4.5);
export const BROGLIE_SPAWN=Object.freeze({...broglieToWorld(-144,0),azimuthDeg:270-BROGLIE_BEARING});
// Door panels and their occupied sweep are defined in the same rotated
// promenade frame as collision. Door height and seat anchors match Stage 40.
function door(id,label,s,t,sign){const a=t+sign*2.9,lo=Math.min(t,a),hi=Math.max(t,a),r=(s0,s1,t0,t1)=>rect(s+s0,s+s1,Math.min(t0,t1),Math.max(t0,t1));return {id,label,x:s,y:a,reach:2.8,height:2.75,roofHeight:3,bounds:r(-1.46,1.46,lo,hi),sideWalls:[r(-1.46,-1.3,t-sign*.016,a),r(1.3,1.46,t-sign*.016,a)],closed:r(-1.316,1.316,a-.06,a+.06),open:r(1.18,1.316,a,t+sign*.3)};}
export const BROGLIE_DOORS=[door('hotel-ville-door','Hôtel de Ville',-13,-32,1),door('broglie-shop-door','Historic shopfront',-134,25,-1)];
export const BROGLIE_COLLIDERS=[...BROGLIE_BUILDINGS,...BROGLIE_CHALETS,...BROGLIE_TREES.map(p=>rect(p.s-.35,p.s+.35,p.t-.35,p.t+.35)),...BROGLIE_LANTERNS.map(p=>rect(p.s-.2,p.s+.2,p.t-.2,p.t+.2)),rect(-136,-135,-4.5,-4),rect(-136,-135,4,4.5),BROGLIE_SHELTER,rect(123,130,-22,22),...Array.from({length:34},(_,i)=>-38+i*1.5).filter(s=>s<12&&Math.abs(s+13)>=3).map(s=>rect(s,s+.08,-25.5,-25.42)),rect(-38,-16,-25.53,-25.39),rect(-10,12,-25.53,-25.39)];
const corners=broglieCorners(BROGLIE_MAP_BOUNDS).map(p=>broglieToWgs84(p.x,p.y));
export const BROGLIE_BBOX=Object.freeze({minLon:Math.min(...corners.map(p=>p[0])),maxLon:Math.max(...corners.map(p=>p[0])),minLat:Math.min(...corners.map(p=>p[1])),maxLat:Math.max(...corners.map(p=>p[1]))});
export function buildBroglieManifest(){return buildTileManifest({origin:BROGLIE_ORIGIN,buildings:BROGLIE_BUILDINGS.map(b=>({id:b.id,name:b.label,levels:b.levels,heightMeters:b.height,ring:broglieCorners(b).map(p=>broglieToWgs84(p.x,p.y))}))},point=>{const p=wgs84ToBroglie(...point);return [p.x,p.y]});}

// Offline polygon clipping to the WGS84 extract window, then fixed ENU.
export function projectBroglieRing(ring){
  let points=ring;
  for(const [axis,limit,sign] of [[0,BROGLIE_BBOX.minLon,1],[0,BROGLIE_BBOX.maxLon,-1],[1,BROGLIE_BBOX.minLat,1],[1,BROGLIE_BBOX.maxLat,-1]]){
    const result=[];if(!points.length)break;
    let a=points.at(-1),insideA=(a[axis]-limit)*sign>=0;
    for(const b of points){const insideB=(b[axis]-limit)*sign>=0;if(insideA!==insideB){const k=(limit-a[axis])/(b[axis]-a[axis]);result.push([a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])]);}if(insideB)result.push(b);a=b;insideA=insideB;}
    points=result;
  }
  return points.map(p=>wgs84ToBroglie(...p));
}
