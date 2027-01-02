import type { BuildingMeshData, DoorDrawRange } from './render.building-mesh.js';
import { guardedAtlasRect } from './render.atlas-uv.mjs';
import atlas from '../../../../assets/textures/retro-base.atlas.json' with { type: 'json' };
import { BROGLIE_BUILDINGS, BROGLIE_CHALETS, BROGLIE_TRADES, BROGLIE_PROMENADE, BROGLIE_RAILS, BROGLIE_STATION, BROGLIE_SHELTER, BROGLIE_DOORS, BROGLIE_TREES, BROGLIE_LANTERNS, BROGLIE_ARCH, BROGLIE_MAP_BOUNDS, broglieToWorld } from '../../../worldgen/src/tile/tile.broglie.fixture.mjs';
import type { BroglieRect } from '../../../worldgen/src/tile/tile.broglie.fixture.mjs';

export const BROGLIE_SEAT = 0.016;
const GRADE=-10;
const regions=new Map(atlas.regions.map(r=>[r.name,guardedAtlasRect(r,atlas.maxSize)]));
type P=[number,number,number];
type RGB=[number,number,number];
const white:RGB=[1,1,1], dark:RGB=[.28,.24,.22], stone:RGB=[.84,.79,.72];
const rect=(minX:number,maxX:number,minY:number,maxY:number):BroglieRect=>({minX,maxX,minY,maxY});

export function buildBroglieMesh():BuildingMeshData {
  const vertices:number[]=[],uvs:number[]=[],indices:number[]=[];
  function face(points:P[],material:string,color:RGB=white){
    const r=regions.get(material);if(!r)throw new Error(`unknown Broglie material ${material}`);
    const base=vertices.length/7;
    const uv=[[r.nx,r.ny+r.nh],[r.nx+r.nw,r.ny+r.nh],[r.nx+r.nw,r.ny],[r.nx,r.ny]];
    for(const [i,p] of points.entries()){const w=broglieToWorld(p[0],p[1]);vertices.push(w.x,w.y,p[2]+GRADE,...color,1);uvs.push(...uv[i]);}
    indices.push(base,base+1,base+2);if(points.length===4)indices.push(base,base+2,base+3);
  }
  function top(r:BroglieRect,z:number,mat:string,c:RGB=white){face([[r.minX,r.minY,z],[r.maxX,r.minY,z],[r.maxX,r.maxY,z],[r.minX,r.maxY,z]],mat,c);}
  function box(r:BroglieRect,z0:number,z1:number,mat:string,c:RGB=white,cap=true){
    const corners=[[r.minX,r.minY],[r.maxX,r.minY],[r.maxX,r.maxY],[r.minX,r.maxY]];
    for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4];face([[a[0],a[1],z0],[b[0],b[1],z0],[b[0],b[1],z1],[a[0],a[1],z1]],mat,c);}
    if(cap){top(r,z1,mat,c);if(z0>.2)face([[r.minX,r.maxY,z0],[r.maxX,r.maxY,z0],[r.maxX,r.minY,z0],[r.minX,r.minY,z0]],mat,c);}
  }
  function tile(r:BroglieRect,z:number,mat:string,step=3){
    const nx=Math.ceil((r.maxX-r.minX)/step),ny=Math.ceil((r.maxY-r.minY)/step);
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)top(rect(r.minX+(r.maxX-r.minX)*i/nx,r.minX+(r.maxX-r.minX)*(i+1)/nx,r.minY+(r.maxY-r.minY)*j/ny,r.minY+(r.maxY-r.minY)*(j+1)/ny),z,mat);
  }
  // Disjoint cross-section strips. No ground plane underneath the raised
  // promenade or trackbed; vertical curb faces close the physical step.
  tile(rect(-153,180,-60,-12),0,'cobble-tram');
  tile(BROGLIE_PROMENADE,.12,'paver-broglie');
  tile(rect(-153,-145,-12,12),0,'paver-broglie');tile(rect(130,180,-12,12),0,'paver-broglie');
  tile(rect(-153,180,12,15),0,'cobble-tram');
  tile(rect(-153,180,15,20),0,'cobble-tram',2);
  tile(rect(-153,180,20,60),0,'cobble-tram');
  for(const t of [-12,12])face([[-145,t,-BROGLIE_SEAT],[130,t,-BROGLIE_SEAT],[130,t,.12],[-145,t,.12]],'stone-limestone',stone);
  for(const s of [-145,130])face([[s,-12,-BROGLIE_SEAT],[s,12,-BROGLIE_SEAT],[s,12,.12],[s,-12,.12]],'stone-limestone',stone);
  for(let s=-145;s<130;s+=1.5)box(rect(s,s+.16,16,19),-BROGLIE_SEAT,BROGLIE_SEAT,'chalet-wood',dark);
  for(const rail of BROGLIE_RAILS){
    const groove=rect(rail.minX,rail.maxX,rail.minY-.025,rail.maxY+.025);
    box(groove,-BROGLIE_SEAT,.032,'rail-grooved',dark,false);tile(groove,.032,'rail-grooved',3);
    box(rail,.016,.048,'rail-grooved',white,false);tile(rail,.048,'rail-grooved',3);
  }
  box(BROGLIE_STATION,-BROGLIE_SEAT,.16,'paver-broglie');
  for(const s of [BROGLIE_SHELTER.minX,BROGLIE_SHELTER.maxX-.12])box(rect(s,s+.12,BROGLIE_SHELTER.minY,BROGLIE_SHELTER.maxY),.16,2.9,'rail-grooved');
  box(BROGLIE_SHELTER,2.85,3.02,'roof-mansard-slate');
  face([[BROGLIE_SHELTER.minX,23.5,0.3],[BROGLIE_SHELTER.maxX,23.5,0.3],[BROGLIE_SHELTER.maxX,23.5,2.85],[BROGLIE_SHELTER.minX,23.5,2.85]],'window-shutter',[.7,.87,.9]);
  // Roofs have closed gables and seated soffit returns. The mansard's
  // two slopes use a common ridge and physically overhang the wall.
  function roof(r:BroglieRect,eave:number,height:number,mansard:boolean,mat:string){
    const a=r.minX-.18,b=r.maxX+.18,c=r.minY-.18,d=r.maxY+.18,m=(c+d)/2;
    const h=mansard?eave+(height-eave)*.72:height, inset=mansard?(d-c)*.20: (d-c)/2;
    const l=c+inset,u=d-inset;
    face([[a,c,eave],[b,c,eave],[b,l,h],[a,l,h]],mat);
    face([[b,d,eave],[a,d,eave],[a,u,h],[b,u,h]],mat);
    for(const x of [a,b]){if(mansard)face([[x,c,eave],[x,d,eave],[x,u,h],[x,l,h]],'stone-limestone');else face([[x,c,eave],[x,d,eave],[x,m,height]],'plaster-alsace-cream');}
    if(mansard){face([[a,l,h],[b,l,h],[b,m,height],[a,m,height]],mat);face([[b,u,h],[a,u,h],[a,m,height],[b,m,height]],mat);for(const x of [a,b])face([[x,l,h],[x,u,h],[x,m,height]],'stone-limestone');}
    // Each soffit return meets the parent wall and adjacent return edge.
    box(rect(a,b,c,d),eave-.12,eave,'chalet-wood',dark,false);
    for(const [t0,t1] of [[c,r.minY],[r.maxY,d]])top(rect(a,b,t0,t1),eave-.12,'chalet-wood',dark);
    for(const [s0,s1] of [[a,r.minX],[r.maxX,b]])top(rect(s0,s1,r.minY,r.maxY),eave-.12,'chalet-wood',dark);
    box(rect(a,b,m-.07,m+.07),height-.04,height+.05,mat);
    if(mansard)for(let s=a+3;s<b-2;s+=5){
      for(const side of [-1,1]){const t=side<0?c+inset*.45:d-inset*.45;const z=eave+(h-eave)*.45;
        box(rect(s-.55,s+.55,t-.45,t+.45),z-.30,z+.55,'stone-limestone');
        const front=t+side*.466;face([[s-.36,front,z-.03],[s+.36,front,z-.03],[s+.36,front,z+.45],[s-.36,front,z+.45]],'window-evening');
        box(rect(s-.64,s+.64,t-.52,t+.52),z+.53,z+.69,'roof-mansard-slate');
      }
    }
  }
  function facade(r:BroglieRect,eave:number,levels:number,mat:string){
    for(const axis of [0,1])for(const sign of [-1,1]){
      const start=axis===0?r.minX:r.minY,end=axis===0?r.maxX:r.maxY;
      const wall=axis===0?(sign<0?r.minY:r.maxY):(sign<0?r.minX:r.maxX);
      const point=(u:number,z:number,depth:number):P=>axis===0?[u,wall+sign*depth,z]:[wall+sign*depth,u,z];
      const panel=(a:number,b:number,z0:number,z1:number,offset:number,material:string,color:RGB=white)=>face([point(a,z0,offset),point(b,z0,offset),point(b,z1,offset),point(a,z1,offset)],material,color);
      const count=Math.max(1,Math.round((end-start)/3.5)),w=(end-start)/count;
      for(let k=0;k<count;k++){
        const a=start+k*w,b=a+w;
        panel(a,b,0,eave,BROGLIE_SEAT,mat);
        const floors=Math.max(2,levels-1), upper=(eave-4.2)/(floors-1);
        for(let f=0;f<floors;f++){
          const z=f===0?0:4.2+(f-1)*upper,h=f===0?4.2:upper;
          panel(a+.18,b-.18,z+.24,z+h-.14,.032,'stone-limestone',[.73,.7,.66]);
          const center=(a+b)/2, half=Math.min(.74,w*.25);
          if(f===0){
            panel(center-half,center+half,z+.6,z+2.95,.048,'window-evening',[.86,.84,.80]);
            for(let q=0;q<4;q++){
              const u=q*Math.PI/4,v=(q+1)*Math.PI/4;
              face([point(center,z+2.95,.048),point(center+half*Math.cos(u),z+2.95+half*Math.sin(u),.048),point(center+half*Math.cos(v),z+2.95+half*Math.sin(v),.048)],'window-evening',[.86,.84,.80]);
            }
          }else panel(center-half,center+half,z+.64,z+h-.42,.048,'window-evening',[.86,.84,.80]);
          panel(a+w*.13,b-w*.13,z+.48,z+.64,.064,'stone-limestone',stone);
          panel(a,b,z+h-.18,z+h-.04,.080,'stone-limestone',stone);
        }
      }
      panel(start,end,eave-.27,eave-.05,.096,'stone-limestone',stone);
    }
  }
  for(const b of BROGLIE_BUILDINGS){
    const opera=b.id==='opera',mansard=b.roof==='mansard-slate',eave=opera?b.height-2.8:b.height-3.8;
    const mat=opera||b.id==='banque'?'sandstone-vosges': b.id==='hotel-ville'?'stone-limestone':b.levels%2?'plaster-alsace-ochre':'plaster-alsace-cream';
    box(b,-BROGLIE_SEAT,eave,mat,white,false);facade(b,eave,b.levels,mat);
    if(opera){box(b,eave-BROGLIE_SEAT,b.height-.65,'sandstone-vosges');const parapet=rect(b.minX-.1,b.maxX+.1,b.minY-.1,b.maxY+.1);box(parapet,b.height-.65,b.height,'sandstone-vosges',white,false);top(parapet,b.height,'roof-mansard-slate');top(parapet,b.height-.65,'sandstone-vosges');}
    else roof(b,eave,b.height,mansard,mansard?'roof-mansard-slate':'roof-terracotta');
  }
  // Opéra portico faces the SW boulevard. Six faceted stone columns stand
  // on a 44 m plinth, with capitals and a continuous entablature/pediment.
  box(rect(123,130,-22,22),-BROGLIE_SEAT,.65,'sandstone-vosges');
  box(rect(124,130,-21.5,21.5),.65,.95,'stone-limestone');
  function column(s:number,t:number,radius:number,z0:number,z1:number,mat:string,segments=8){
    for(let i=0;i<segments;i++){const a=i*Math.PI*2/segments,b=(i+1)*Math.PI*2/segments;
      face([[s+radius*Math.cos(a),t+radius*Math.sin(a),z0],[s+radius*Math.cos(b),t+radius*Math.sin(b),z0],[s+radius*Math.cos(b),t+radius*Math.sin(b),z1],[s+radius*Math.cos(a),t+radius*Math.sin(a),z1]],mat,i%2?[.91,.86,.80]:white);}
  }
  for(let i=0;i<6;i++){const t=-17.5+i*7;box(rect(125.4,127.6,t-1.1,t+1.1),.95,1.5,'sandstone-vosges');column(126.5,t,.68,1.48,12.6,'sandstone-vosges',12);box(rect(125.5,127.5,t-1,t+1),12.58,13.3,'stone-limestone');}
  box(rect(124.5,130.2,-21.6,21.6),13.28,14.8,'sandstone-vosges');
  face([[124.45,-21.6,14.8],[124.45,21.6,14.8],[124.45,0,18.4]],'sandstone-vosges');
  face([[124.45,-21.6,14.8],[130.2,-21.6,14.8],[130.2,0,18.4],[124.45,0,18.4]],'roof-mansard-slate');
  face([[124.45,0,18.4],[130.2,0,18.4],[130.2,21.6,14.8],[124.45,21.6,14.8]],'roof-mansard-slate');
  // Civic railings leave the Hotel de Ville entrance clear.
  for(let s=-38;s<12;s+=1.5){if(Math.abs(s+13)<3)continue;box(rect(s,s+.08,-25.5,-25.42),0,1.45,'rail-grooved',dark);}
  for(const [a,b] of [[-38,-16],[-10,12]])box(rect(a,b,-25.53,-25.39),1.3,1.42,'rail-grooved',dark);
  for(const c of BROGLIE_CHALETS){
    const z=.12;box(c,z-BROGLIE_SEAT,z+c.eave,'chalet-wood',white,false);
    roof(c,z+c.eave,z+c.height,false,'roof-terracotta');
    const sign=c.front==='se'?-1:1,t=sign<0?c.minY:c.maxY;
    const front=(a:number,b:number,lo:number,hi:number,d:number,mat:string)=>{const left=sign>0?b:a,right=sign>0?a:b;face([[left,t+sign*d,z+lo],[right,t+sign*d,z+lo],[right,t+sign*d,z+hi],[left,t+sign*d,z+hi]],mat);};
    front(c.minX+.20,c.maxX-.20,.85,1.93,.032,'window-evening');
    front(c.minX,c.maxX,1.94,2.15,.048,'chalet-trim');
    const trade=BROGLIE_TRADES.find(t=>t.chaletId===c.id);
    if(trade)front(c.minX+.4,c.maxX-.4,1.98,2.14,.064,trade.id==='stall-bretzel'?'sign-bretzel':trade.id==='stall-bakery'?'sign-bakery':'sign-wine');
    box(rect(c.minX+.15,c.maxX-.15,Math.min(t,t+sign*.22),Math.max(t,t+sign*.22)),z+.75,z+.9,'chalet-wood');
  }
  for(const p of BROGLIE_TREES){top(rect(p.s-.65,p.s+.65,p.t-.65,p.t+.65),.12+BROGLIE_SEAT,'rail-grooved',dark);column(p.s,p.t,.26,.12,4.4,'chalet-wood',6);for(const a of [-1,1]){const s=p.s+a*.65;face([[p.s-.10,p.t,3.4],[p.s+.10,p.t,3.4],[s+.07,p.t,6.4],[s-.07,p.t,6.4]],'chalet-wood',dark);face([[p.s,p.t-.10,3.4],[p.s,p.t+.10,3.4],[p.s,p.t+a*.85+.07,6.2],[p.s,p.t+a*.85-.07,6.2]],'chalet-wood',dark);}}
  for(const p of BROGLIE_LANTERNS){box(rect(p.s-.16,p.s+.16,p.t-.16,p.t+.16),.12,.42,'rail-grooved',dark);column(p.s,p.t,.075,.40,3.6,'rail-grooved',6);box(rect(p.s-.2,p.s+.2,p.t-.2,p.t+.2),3.5,3.9,'window-evening');box(rect(p.s-.24,p.s+.24,p.t-.24,p.t+.24),3.88,4.04,'rail-grooved',dark);}
  for(const t of [BROGLIE_ARCH.minY,BROGLIE_ARCH.maxY-.5])box(rect(BROGLIE_ARCH.minX,BROGLIE_ARCH.maxX,t,t+.5),.12,4.6,'chalet-wood');
  box(BROGLIE_ARCH,4.35,5.55,'chalet-trim');
  box(rect(BROGLIE_ARCH.minX-.12,BROGLIE_ARCH.minX+.016,-1.75,1.75),3.3,5.56,'chalet-wood');
  face([[BROGLIE_ARCH.minX-.136,1.7,3.34],[BROGLIE_ARCH.minX-.136,-1.7,3.34],[BROGLIE_ARCH.minX-.136,-1.7,5.52],[BROGLIE_ARCH.minX-.136,1.7,5.52]],'sign-market');
  for(const d of BROGLIE_DOORS){for(const w of d.sideWalls)box(w,-BROGLIE_SEAT,d.height+BROGLIE_SEAT,'stone-limestone');box(rect(d.bounds.minX-BROGLIE_SEAT,d.bounds.maxX+BROGLIE_SEAT,d.bounds.minY-BROGLIE_SEAT,d.bounds.maxY+BROGLIE_SEAT),d.height-BROGLIE_SEAT,d.roofHeight,'chalet-wood');}
  const staticIndexCount=indices.length,doorRanges:DoorDrawRange[]=[];
  for(const d of BROGLIE_DOORS){const closedStart=indices.length;box(d.closed,-BROGLIE_SEAT,d.height,'chalet-wood');const openStart=indices.length;box(d.open,-BROGLIE_SEAT,d.height,'chalet-wood');doorRanges.push({id:d.id,closedStart,openStart,count:openStart-closedStart});}
  const vertexCount=vertices.length/7;
  if(vertexCount>120000||indices.length/3>60000)throw new Error('Broglie tile budget exceeded');
  return {vertexData:new Float32Array(vertices),uvData:new Float32Array(uvs),indexData:vertexCount>65535?new Uint32Array(indices):new Uint16Array(indices),indexCount:indices.length,staticIndexCount,doorRanges,vertexCount,buildingCount:BROGLIE_BUILDINGS.length+BROGLIE_CHALETS.length,halfExtentMeters:[180,150,-GRADE]};
}
