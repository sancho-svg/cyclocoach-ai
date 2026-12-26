// Compact, ephemeral regional hints derived from the existing 201-point FIT signatures.
// Not map matching. Never labels a road as certainly ridden or new.
import {forward} from './ride/vendor/coach-altitude-evidence/legacy/banc-r20e-axes-routiers/lambert93.mjs';
import {GRAPH} from './ride/graph-manifest.mjs';
const B=GRAPH.bounds,MAX_RIDES=300,MAX_SEGMENTS=MAX_RIDES*200,MAX_GAP=500,RADIUS=60,CELL=200,COS=Math.cos(Math.PI/6);
const finite=Number.isFinite,integer=Number.isSafeInteger;
const validBounds=b=>Array.isArray(b)&&b.length===4&&b.every((v,i)=>v===B[i]);
function encode(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
function localPoint(p){
 if(!finite(p?.lat)||!finite(p?.lon))return null;
 // Quick regional rejection avoids projecting trainer/out-of-region points.
 if(p.lat<48.6||p.lat>49.6||p.lon<-.6||p.lon>1.0)return null;
 try{const [x,y]=forward(p.lat,p.lon);return x>=B[0]&&x<=B[2]&&y>=B[1]&&y<=B[3]?[Math.round(x-B[0]),Math.round(y-B[1])]:null}catch{return null}
}
export function historyHints(reports){
 const input=Array.isArray(reports)?reports:[],recent=input.slice(0,MAX_RIDES);
 let usableRides=0,signatureRides=0,segments=0;
 const bytes=new Uint8Array(recent.length*200*8),view=new DataView(bytes.buffer);
 for(const r of recent){
  const route=r?.route;if(!finite(route?.length)||route.length<1000||!Array.isArray(route.points)||route.points.length!==201)continue;
  signatureRides++;
  const step=route.length/200;if(step>MAX_GAP||step<5)continue;
  let previous=null,used=false;
  for(const p of route.points){
   const q=localPoint(p);
   if(previous&&q){
    const len=Math.hypot(q[0]-previous[0],q[1]-previous[1]);
    // Reject bends/gaps with too much disagreement between the chord and the recorded distance.
    if(len>=10&&len>=step*.85&&len<=step*1.15&&len<=MAX_GAP){
     const n=segments++*8;
     [previous[0],previous[1],q[0],q[1]].forEach((v,i)=>view.setUint16(n+i*2,v,true));used=true;
    }
   }
   previous=q;
  }
  if(used)usableRides++;
 }
 return {version:1,totalRides:input.length,examinedRides:recent.length,signatureRides,usableRides,segments,packed:encode(bytes.subarray(0,segments*8))};
}
export function historyIndex(hints,bounds){
 if(!validBounds(bounds)||hints?.version!==1||!integer(hints.totalRides)||!integer(hints.examinedRides)||!integer(hints.usableRides)||!integer(hints.signatureRides)||!integer(hints.segments)||hints.totalRides<0||hints.examinedRides<0||hints.examinedRides>Math.min(MAX_RIDES,hints.totalRides)||hints.signatureRides<0||hints.signatureRides>hints.examinedRides||hints.usableRides<1||hints.usableRides>hints.signatureRides||hints.segments<1||hints.segments>Math.min(MAX_SEGMENTS,hints.usableRides*200)||typeof hints.packed!=='string'||hints.packed.length!==4*Math.ceil(hints.segments*8/3))return null;
 try{
  const bytes=Uint8Array.from(atob(hints.packed),x=>x.charCodeAt(0));
  if(bytes.length!==hints.segments*8)return null;
  const v=new DataView(bytes.buffer),cells=new Map(),key=(x,y)=>x+':'+y;
  const w=B[2]-B[0],h=B[3]-B[1];
  for(let n=0;n<bytes.length;n+=8){
   const ax=v.getUint16(n,true),ay=v.getUint16(n+2,true),bx=v.getUint16(n+4,true),by=v.getUint16(n+6,true);
   const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);if(ax>w||bx>w||ay>h||by>h||len<10||len>MAX_GAP)return null;
   const seg={ax,ay,dx,dy,len};
   for(let x=Math.floor((Math.min(ax,bx)-RADIUS)/CELL);x<=Math.floor((Math.max(ax,bx)+RADIUS)/CELL);x++)
    for(let y=Math.floor((Math.min(ay,by)-RADIUS)/CELL);y<=Math.floor((Math.max(ay,by)+RADIUS)/CELL);y++){
     const k=key(x,y);let row=cells.get(k);if(!row)cells.set(k,row=[]);row.push(seg);
    }
  }
  const summary={totalRides:hints.totalRides,examinedRides:hints.examinedRides,usableRides:hints.usableRides,signatureRides:hints.signatureRides,segments:hints.segments};
  function nearby(x,y,ux,uy){
   const row=cells.get(key(Math.floor(x/CELL),Math.floor(y/CELL)));if(!row)return false;
   for(const s of row){
    if(Math.abs(ux*s.dx+uy*s.dy)/s.len<COS)continue; // both directions, no credit for perpendicular crossings
    const t=Math.max(0,Math.min(1,((x-s.ax)*s.dx+(y-s.ay)*s.dy)/(s.len*s.len)));
    if(Math.hypot(x-s.ax-t*s.dx,y-s.ay-t*s.dy)<=RADIUS)return true;
   }
   return false;
  }
  return {summary,nearby};
 }catch{return null}
}
export function compareHistory(points,index){
 if(!index||!Array.isArray(points)||points.length<2)return null;
 let matched=0,total=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  if(!finite(len)||len<=0)continue;
  const count=Math.ceil(len/60),part=len/count;
  for(let j=0;j<count;j++){
   const t=(j+.5)/count;
   if(index.nearby(a[0]+t*dx-B[0],a[1]+t*dy-B[1],dx/len,dy/len))matched+=part;
  }
  total+=len;
 }
 if(!(total>0))return null;
 return {...index.summary,nearFraction:Math.max(0,Math.min(1,matched/total))};
}
