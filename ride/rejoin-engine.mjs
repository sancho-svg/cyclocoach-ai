// Advisory, local-only connector to a qualified downstream point of the original GPX.
// Never mutate the original trace or synthesize an off-road connector.
import {validateGraph,snaps,network,dijkstra,path} from './loop-engine.mjs';
const finite=Number.isFinite,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const normalize=d=>(d%360+360)%360, angle=(a,b)=>Math.abs(((b-a+540)%360)-180);
const bearing=(a,b)=>normalize(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI);
const okPoint=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
const at=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const project=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],q=dx*dx+dy*dy;const t=q?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/q)):0;return {t,d:dist(p,at(a,b,t))}};
export function qualifiedRequest(view,progress,now){
 if(!view?.gpsObserved||!okPoint(view.position)||!finite(view.gpsTimestamp)||now-view.gpsTimestamp<0||now-view.gpsTimestamp>2500||
  !finite(view.gpsAccuracyM)||view.gpsAccuracyM<=0||view.gpsAccuracyM>15||!finite(view.speedKmh)||view.speedKmh<5||
  !['native','estimated'].includes(view.course?.source)||!finite(view.course.mapBearing)||!finite(view.course.relativeArrow)||
  !progress||!Number.isInteger(progress.part)||progress.part<0||!finite(progress.s)||progress.s<0||!finite(progress.timestamp)||!okPoint(progress.point))return null;
 const dt=view.gpsTimestamp-progress.timestamp;
 if(dt<0||dt>120000||dist(view.position,progress.point)>dt/1000*25+35)return null;
 return {position:[...view.position],accuracyM:view.gpsAccuracyM,heading:normalize(view.course.mapBearing+view.course.relativeArrow),progress:{...progress,point:[...progress.point]},timestamp:view.gpsTimestamp};
}
export function responseFresh(request,view,now){
 if(!request||!view?.gpsObserved||!okPoint(view.position)||!finite(view.gpsTimestamp)||now-view.gpsTimestamp<0||now-view.gpsTimestamp>2500||
  !finite(view.gpsAccuracyM)||view.gpsAccuracyM<=0||view.gpsAccuracyM>15||now-request.timestamp<0||now-request.timestamp>6000||dist(request.position,view.position)>25||
  !['native','estimated'].includes(view.course?.source)||!finite(view.course.mapBearing)||!finite(view.course.relativeArrow))return false;
 return angle(request.heading,normalize(view.course.mapBearing+view.course.relativeArrow))<=35;
}
function targetWindow(parts,progress){
 const points=parts?.[progress.part];if(!Array.isArray(points)||points.length<2||points.length>100000)return [];
 const lo=progress.s+80,hi=progress.s+3500,segments=[];let s=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];if(!okPoint(a)||!okPoint(b))return [];
  const len=dist(a,b);if(!finite(len)||len<.2)continue;
  if(s>hi)break;
  // Sparse GPX is not evidence that a junction connects to the route.
  if(len<=70&&s+len>=lo)segments.push({a,b,s,len});
  s+=len;
 }
 return segments;
}
function targets(g,net,parts,progress){
 const spans=targetWindow(parts,progress),grid=new Map(),cell=100,key=(x,y)=>x+':'+y;
 if(!spans.length)return [];
 for(const e of spans)for(let x=Math.floor((Math.min(e.a[0],e.b[0])-5)/cell);x<=Math.floor((Math.max(e.a[0],e.b[0])+5)/cell);x++)
  for(let y=Math.floor((Math.min(e.a[1],e.b[1])-5)/cell);y<=Math.floor((Math.max(e.a[1],e.b[1])+5)/cell);y++){
   const k=key(x,y);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(e);
  }
 const mapPoint=p=>[p[0]+g.bbox[0],p[1]+g.bbox[1]],out=[];
 for(let id=0;id<g.nodes.length;id++){
  const p=mapPoint(g.nodes[id]),row=grid.get(key(Math.floor(p[0]/cell),Math.floor(p[1]/cell)));if(!row)continue;
  const near=row.map(e=>{const x=project(p,e.a,e.b);return {e,d:x.d,s:e.s+x.t*e.len,t:x.t}}).filter(x=>x.d<=5&&x.s>=progress.s+80&&x.s<=progress.s+3500).sort((a,b)=>a.d-b.d);
  if(!near.length||near.some(x=>Math.abs(x.s-near[0].s)>30))continue;
  const chosen=near[0],follow=spans.find(e=>e.s<=chosen.s+18&&e.s+e.len>=chosen.s+18);if(!follow)continue;
  const next=at(follow.a,follow.b,Math.max(0,Math.min(1,(chosen.s+18-follow.s)/follow.len)));
  if(dist(p,next)<10)continue;
  // The graph must contain an admissible outgoing arm that agrees with the original trace.
  const exits=net.adj[id].filter(ei=>{const e=net.edges[ei],shape=net.links[e.id][7],n=shape.length,k=e.reverse?n-4:2;
   const q=mapPoint([shape[k],shape[k+1]]);return angle(bearing(p,next),bearing(p,q))<=35});
  if(exits.length)out.push({id,part:progress.part,s:chosen.s,point:p,exits});
 }
 return out;
}
function dense(points){const out=[];for(const [i,p] of points.entries()){
 if(i){const a=points[i-1],n=Math.ceil(dist(a,p)/20);for(let j=1;j<n;j++)out.push(at(a,p,j/n))}
 out.push(p);
 }return out}
export function calculateRejoin(data,{position,accuracyM,heading,progress,parts}){
 const g=validateGraph(data);if(!okPoint(position)||!finite(accuracyM)||accuracyM<=0||accuracyM>15||!finite(heading)||!progress||!finite(progress.s)||!okPoint(progress.point)||!Number.isInteger(progress.part))return {status:'UNQUALIFIED'};
 const [a,b,c,d]=g.bbox;if(position[0]<a||position[0]>c||position[1]<b||position[1]>d)return {status:'OUTSIDE'};
 // Unique road and direction: reject a parallel road or ambiguous intersection, never snap widely.
 const near=snaps(g,position,Math.min(20,accuracyM+8)),opts=[];
 for(const s of near){
  const l=g.links[s.id],shape=l[7],hd=bearing([shape[s.i-2],shape[s.i-1]],[shape[s.i],shape[s.i+1]]);
  if(l[2]!==2&&angle(heading,hd)<=40)opts.push({...s,reverse:false});
  if(l[2]!==1&&angle(heading,normalize(hd+180))<=40)opts.push({...s,reverse:true});
 }
 opts.sort((a,b)=>a.distance-b.distance);if(!opts.length)return {status:'NO_ROAD'};
 const snap=opts[0];if(near[0].distance+accuracyM<snap.distance)return {status:'AMBIGUOUS'};if(opts.some(x=>x.id!==snap.id&&x.distance<=snap.distance+Math.max(4,accuracyM)))return {status:'AMBIGUOUS'};
 const net=network(g,snap),origin=[a,b];
 // A confirmed direction; don't advise a U-turn or a fabricated connector to the projected start.
 const original=net.split;
 const first=net.adj[net.start].filter(ei=>{
  const e=net.edges[ei],id=original&&e.id===original.right?original.id:e.id;
  return id===snap.id&&e.reverse===snap.reverse;
 });
 if(first.length!==1)return {status:'DIRECTION'};
 net.adj[net.start]=first;
 const ends=targets(g,net,parts,progress);if(!ends.length)return {status:'NO_TARGET'};
 const budget={work:0,limited:false},scan=dijkstra(net,net.start,budget,{maxCost:5000});
 if(budget.limited)return {status:'LIMIT'};
 const reachable=ends.filter(x=>finite(scan.cost[x.id])&&scan.meters[x.id]>=20&&scan.meters[x.id]<=3000)
  .sort((x,y)=>(scan.cost[x.id]+.25*(x.s-progress.s))-(scan.cost[y.id]+.25*(y.s-progress.s)));
 for(const end of reachable){
  const indices=path(net,scan,net.start,end.id);if(!indices?.length)continue;
  const incoming=net.edges[indices.at(-1)];if(!end.exits.some(ei=>net.edges[ei].id!==incoming.id))continue;
  const points=[];let meters=0,unknown=0,primary=0;
  for(const ei of indices){
   const e=net.edges[ei],l=net.links[e.id],shape=l[7];meters+=e.len;if(l[4])unknown+=e.len;if(l[3]===5)primary+=e.len;
   for(let i=0;i<shape.length;i+=2){
    const j=e.reverse?shape.length-2-i:i,p=[shape[j]+origin[0],shape[j+1]+origin[1]];
    if(!points.length||dist(p,points.at(-1))>.01)points.push(p);
   }
  }
  if(points.length<2||dist(points[0],position)>20||dist(points.at(-1),end.point)>.01)continue;
  const geometry=dense(points);if(geometry.length>5000)continue;
  return {status:'OK',points:geometry,target:{part:end.part,s:end.s,point:end.point},distanceM:meters,unknownSurfaceM:unknown,primaryM:primary,startOffsetM:dist(points[0],position)};
 }
 return {status:'NO_ROUTE'};
}
