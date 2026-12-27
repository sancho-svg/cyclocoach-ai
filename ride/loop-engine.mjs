import {historyIndex,compareHistory} from '../route-history.mjs';
import {estimateTerrain,gainFit} from '../terrain-profile.mjs';
// Regional loop proposals based on directed, qualified OSM links. No off-road connector,
// no invented surface or altitude, no permission to bypass real-world signs.
const finite=Number.isFinite,integer=Number.isSafeInteger,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const WEIGHT=[1,1.12,1,1.04,1.22,1.65,.90],MAX_WORK=1250000;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function validateGraph(g){
 if(g?.version!==1||g.id!=='pays-auge-routes-v1'||!Array.isArray(g.bbox)||g.bbox.length!==4||!g.bbox.every(finite)||!Array.isArray(g.nodes)||g.nodes.length<2||g.nodes.length>100000||!Array.isArray(g.links)||g.links.length<1||g.links.length>150000)throw Error('GRAPHE-STRUCTURE');
 const [a,b,c,d]=g.bbox,coord=p=>Array.isArray(p)&&p.length===2&&p.every(finite)&&p[0]>=0&&p[0]<=c-a&&p[1]>=0&&p[1]<=d-b;
 if(!g.nodes.every(coord))throw Error('GRAPHE-COORDONNEES');
 const keys=new Set();
 for(const l of g.links){
  if(!Array.isArray(l)||l.length!==8)throw Error('GRAPHE-LIEN');const [u,v,dir,cls,unknown,len,wid,shape]=l;
  if(!integer(u)||!integer(v)||u<0||v<0||u>=g.nodes.length||v>=g.nodes.length||u===v||![0,1,2].includes(dir)||!integer(cls)||cls<0||cls>=WEIGHT.length||![0,1].includes(unknown)||!finite(len)||len<1||!integer(wid)||wid<=0||!Array.isArray(shape)||shape.length<4||shape.length%2)throw Error('GRAPHE-LIEN');
  const key=u<v?u+':'+v:v+':'+u;if(keys.has(key))throw Error('GRAPHE-AMBIGU');keys.add(key);
  if(shape[0]!==g.nodes[u][0]||shape[1]!==g.nodes[u][1]||shape.at(-2)!==g.nodes[v][0]||shape.at(-1)!==g.nodes[v][1])throw Error('GRAPHE-EXTREMITE');
  let length=0;for(let i=0;i<shape.length;i+=2){if(!coord([shape[i],shape[i+1]]))throw Error('GRAPHE-POINT');if(i)length+=Math.hypot(shape[i]-shape[i-2],shape[i+1]-shape[i-1]);}
  if(Math.abs(length-len)>.11)throw Error('GRAPHE-LONGUEUR');
 }
 return g;
}
export function snaps(g,p,maxSnap){
 const a=p[0]-g.bbox[0],b=p[1]-g.bbox[1],out=[];
 for(const [id,l] of g.links.entries()){
  const s=l[7];let best=null;
  for(let i=2;i<s.length;i+=2){const x=s[i-2],y=s[i-1],dx=s[i]-x,dy=s[i+1]-y,q=dx*dx+dy*dy;if(!q)continue;
   if(a<Math.min(x,s[i])-maxSnap||a>Math.max(x,s[i])+maxSnap||b<Math.min(y,s[i+1])-maxSnap||b>Math.max(y,s[i+1])+maxSnap)continue;
   const t=clamp(((a-x)*dx+(b-y)*dy)/q,0,1),point=[x+t*dx,y+t*dy],d=Math.hypot(point[0]-a,point[1]-b);
   if(d<=maxSnap&&(!best||d<best.distance))best={id,i,point,distance:d};
  }
  if(best)out.push(best);
 }
 return out.sort((a,b)=>a.distance-b.distance).slice(0,8);
}
function length(shape){let n=0;for(let i=2;i<shape.length;i+=2)n+=Math.hypot(shape[i]-shape[i-2],shape[i+1]-shape[i-1]);return n;}
export function network(g,snap,terrain=null,training=null,target=30000){
 const nodes=g.nodes.slice(),links=g.links.slice(),original=links[snap.id],shape=original[7],p=snap.point;
 let start,split=null;
 // Prefer an actual intersection if the projection is within 3 m along its endpoint.
 const nearA=dist(p,nodes[original[0]]),nearB=dist(p,nodes[original[1]]);
 if(nearA<=3&&snap.i===2)start=original[0];
 else if(nearB<=3&&snap.i===shape.length-2)start=original[1];
 else{
  const left=shape.slice(0,snap.i).concat(p),right=p.concat(shape.slice(snap.i));
  const l=length(left),r=length(right);
  if(l<1)start=original[0];else if(r<1)start=original[1];
  else{split={id:snap.id,right:links.length,fraction:l/(l+r)};start=nodes.length;nodes.push(p);links[snap.id]=[original[0],start,original[2],original[3],original[4],l,original[6],left];links.push([start,original[1],original[2],original[3],original[4],r,original[6],right]);}
 }
 const edges=[],adj=Array.from({length:nodes.length},()=>[]);
 const add=(id,reverse)=>{const l=links[id],u=l[reverse?1:0],v=l[reverse?0:1];
  let cost=l[5]*WEIGHT[l[3]]*(l[4]?1.04:1);
  if(terrain&&training){
   let source=id,factor=1;if(split&&id===split.id)factor=split.fraction;else if(split&&id===split.right){source=split.id;factor=1-split.fraction;}
   const q=terrain.stats(source,reverse);
   if(q){const density=Array.isArray(training.gainRange)?(training.gainRange[0]+training.gainRange[1])/(2*target)*1000:null;
    const climbing=training.type==='récupération'?4:training.type==='cadence'?2.5:density!==null?Math.max(0,Math.min(3,(14-density)*.35)):0;
    cost+=(q.missing>0?60+q.missing*l[5]*.6:0)+q.gain*factor*climbing;}
  }
  const edge={from:u,to:v,id,reverse,len:l[5],cost};adj[u].push(edges.length);edges.push(edge)};
 for(let i=0;i<links.length;i++){const d=links[i][2];if(d===0||d===1)add(i,false);if(d===0||d===2)add(i,true);}
 return {nodes,links,edges,adj,start,split};
}
class Heap{
 a=[];
 push(node,cost){const a=this.a;let i=a.length;a.push([node,cost]);while(i){const p=(i-1)>>1;if(a[p][1]<=cost)break;a[i]=a[p];i=p;a[i]=[node,cost];}}
 pop(){const a=this.a;if(!a.length)return null;const top=a[0],end=a.pop();if(a.length){let i=0;a[0]=end;for(;;){let x=i*2+1;if(x>=a.length)break;if(x+1<a.length&&a[x+1][1]<a[x][1])x++;if(a[x][1]>=end[1])break;a[i]=a[x];i=x;a[i]=end;}}return top;}
}
export function dijkstra(net,start,budget,{goal=null,blockedNodes=null,blockedLinks=null,maxCost=Infinity}={}){
 const n=net.nodes.length,cost=new Float64Array(n).fill(Infinity),meters=new Float64Array(n).fill(Infinity),prev=new Int32Array(n).fill(-1),q=new Heap();cost[start]=0;meters[start]=0;q.push(start,0);
 for(let row;(row=q.pop())!==null;){
  const [u,d]=row;if(d!==cost[u])continue;if(d>maxCost||u===goal)break;
  for(const ei of net.adj[u]){
   if(++budget.work>MAX_WORK){budget.limited=true;return {cost,meters,prev}}
   const e=net.edges[ei];if(blockedLinks?.has(e.id)||blockedNodes?.has(e.to))continue;
   const nd=d+e.cost;if(nd>maxCost||nd>=cost[e.to])continue;
   cost[e.to]=nd;meters[e.to]=meters[u]+e.len;prev[e.to]=ei;q.push(e.to,nd);
  }
 }
 return {cost,meters,prev};
}
export function path(net,r,start,end){
 const edges=[];let u=end;for(let j=0;u!==start&&j<net.nodes.length;j++){const i=r.prev[u];if(i<0)return null;edges.push(i);u=net.edges[i].from}
 return u===start?edges.reverse():null;
}
function anchors(net,r,target,strict=false){
 const origin=net.nodes[net.start],count=strict?16:12,ratios=strict?[.36,.42,.49,.55]:[.40,.50],sectors=Array.from({length:count},()=>Array(ratios.length).fill(null));
 for(let i=0;i<net.nodes.length;i++){
  const m=r.meters[i];if(!finite(m)||m<target*.25||m>target*.58||net.adj[i].length<1)continue;
  const p=net.nodes[i],angle=(Math.atan2(p[1]-origin[1],p[0]-origin[0])+2*Math.PI)%(2*Math.PI),sector=Math.min(count-1,Math.floor(angle/(2*Math.PI/count)));
  for(const [j,ratio] of ratios.entries()){
   const score=Math.abs(m-target*ratio)+Math.max(0,target*.1-dist(p,origin))*.5;
   if(!sectors[sector][j]||score<sectors[sector][j].score)sectors[sector][j]={id:i,score};
  }
 }
 return [...new Set(ratios.flatMap((_,j)=>sectors.map(x=>x[j]?.id).filter(x=>x!==undefined)))].slice(0,strict?48:20);
}
function terrainFor(net,indices,terrain,meters){
 if(!terrain)return null;const chain=[];let cursor=0;
 for(const j of indices){
  const e=net.edges[j],s=net.split;let id=e.id,from=0,to=1;
  if(s&&e.id===s.id)to=s.fraction;else if(s&&e.id===s.right){id=s.id;from=s.fraction}
  if(e.reverse)[from,to]=[to,from];
  const samples=terrain.cut(id,from,to);
  for(const [f,z] of samples){
   const m=cursor+Math.max(0,Math.min(1,f))*e.len,last=chain.at(-1);
   if(last&&Math.abs(m-last[0])<1e-6){
    // If either adjoining road part is unknown, leave the junction unknown too.
    if(!finite(z)||!finite(last[1])||Math.abs(z-last[1])>1)last[1]=null;
   }else chain.push([m,z]);
  }
  cursor+=e.len;
 }
 return estimateTerrain(chain,meters);
}
function makeCandidate(net,indices,g,departure,target,low=target*.75,high=target*1.25,terrain=null,training=null,history=null){
 const physical=new Set(),visited=new Set([net.start]),points=[],origin=[g.bbox[0],g.bbox[1]];
 let node=net.start,meters=0,unknown=0,primary=0;
 for(const [i,j] of indices.entries()){
  const e=net.edges[j],l=net.links[e.id];if(e.from!==node||physical.has(e.id)||visited.has(e.to)&&!(i===indices.length-1&&e.to===net.start))return null;
  physical.add(e.id);visited.add(e.to);node=e.to;meters+=e.len;if(l[4])unknown+=e.len;if(l[3]===5)primary+=e.len;
  const s=l[7];for(let k=0;k<s.length;k+=2){const at=e.reverse?s.length-2-k:k,p=[s[at]+origin[0],s[at+1]+origin[1]],last=points.at(-1);
   if(last&&dist(last,p)<.01)continue;points.push(p);
  }
 }
 if(node!==net.start||points.length<4||dist(points[0],points.at(-1))>.01||meters<low||meters>high)return null;
 const offset=dist(points[0],departure),shapeMeters=points.reduce((s,p,i)=>i?s+dist(p,points[i-1]):s,0);
 if(Math.abs(shapeMeters-meters)>Math.max(5,indices.length*.08)||offset>105)return null;
 const elevation=terrainFor(net,indices,terrain,meters),fit=gainFit(elevation,training?.gainRange);
 let terrainRank=0,score=Math.abs(meters-target)/target+primary/meters*.32+unknown/meters*.025+offset/2500;
 if(training&&elevation){
  if(training.gainRange){terrainRank=fit==='IN'?0:fit==='PARTIAL'&&elevation.coverage>=.95&&finite(elevation.gainM)&&elevation.gainM>=training.gainRange[0]&&elevation.gainM<=training.gainRange[1]?1:fit==='OUT'?2:3;
   if(finite(elevation.gainM)){const [lo,hi]=training.gainRange;score+=Math.max(0,lo-elevation.gainM,elevation.gainM-hi)/Math.max(100,hi-lo)*.25;}
  }
  score+=(1-elevation.coverage)*.7;
  if(training.type==='récupération'||training.type==='cadence')score+=elevation.steepM/meters*(training.type==='récupération'?3:1.2);
  if(training.type==='expérimentation'&&Number.isInteger(training.band)&&training.band>=2&&training.band<8)score+=elevation.bandsM[training.band]>0?0:.3;
 }else if(training)terrainRank=4;
 const familiarity=compareHistory(points,history);
 // A soft tie-break in the existing terrain/quality ranking; never relax constraints.
 if(familiarity)score+=familiarity.nearFraction*.12;
 return {distanceM:meters,unknownSurfaceM:unknown,primaryM:primary,startOffsetM:offset,points,physical:[...new Set([...physical].map(id=>net.split&&id===net.split.right?net.split.id:id))],score,terrainRank,...(elevation?{terrain:elevation}:{}),...(familiarity?{familiarity}:{})};
}
export function generateLoops(data,{position,accuracyM,targetKm,distanceRangeKm=null,terrain=null,training=null,historyHints=null}){
 const g=validateGraph(data);if(!Array.isArray(position)||position.length!==2||!position.every(finite)||!finite(accuracyM)||accuracyM<=0||accuracyM>30||!finite(targetKm)||targetKm<10||targetKm>100)throw Error('DEPART-OU-DISTANCE-NON-QUALIFIE');
 const [a,b,c,d]=g.bbox;if(position[0]<a||position[0]>c||position[1]<b||position[1]>d)return {status:'OUTSIDE',routes:[],work:0};
 const strict=distanceRangeKm!==null;if(strict&&(!Array.isArray(distanceRangeKm)||distanceRangeKm.length!==2||!distanceRangeKm.every(finite)||distanceRangeKm[0]<10||distanceRangeKm[1]>100||distanceRangeKm[0]>targetKm||distanceRangeKm[1]<targetKm))throw Error('PLAGE-NON-QUALIFIEE');
 const target=targetKm*1000,low=strict?distanceRangeKm[0]*1000:target*.75,high=strict?distanceRangeKm[1]*1000:target*1.25,near=snaps(g,position,100);if(!near.length)return {status:'NO_ROAD',routes:[],work:0};
 const budget={work:0,limited:false},result=[],chosenStarts=new Set(),history=training?historyIndex(historyHints,g.bbox):null;
 for(const [variant,options] of (terrain&&training?[null,training]:[null]).entries())for(const snap of near){
  if(budget.limited||chosenStarts.size>=(terrain&&training?6:3)||result.length>=3&&(!terrain||!training||result.filter(r=>r.terrainRank===0).length>=3))break;
  const net=network(g,snap,terrain,options,target),p=net.nodes[net.start],key=p.map(v=>Math.round(v/5)).join(':')+':'+variant;if(chosenStarts.has(key))continue;chosenStarts.add(key);
  const out=dijkstra(net,net.start,budget,{maxCost:target*.95});if(budget.limited)break;
  let foundHere=0;
  for(const anchor of anchors(net,out,target,strict)){
   if(budget.limited)break;
   const first=path(net,out,net.start,anchor);if(!first?.length)continue;
   const blockedNodes=new Set(first.slice(0,-1).map(i=>net.edges[i].to)),blockedLinks=new Set(first.map(i=>net.edges[i].id));
   const back=dijkstra(net,anchor,budget,{goal:net.start,blockedNodes,blockedLinks,maxCost:target*1.55});
   const second=path(net,back,anchor,net.start);if(!second?.length)continue;
   const route=makeCandidate(net,[...first,...second],g,position,target,low,high,terrain,training,history);if(!route)continue;
   // Same start/edge catalogue for candidates within this pass; prevent near-identical loops.
   const links=new Set(route.physical);
   const duplicate=result.findIndex(r=>r.physical.filter(x=>links.has(x)).length/Math.min(r.physical.length,route.physical.length)>.8);
   if(duplicate>=0){const prev=result[duplicate];if(route.terrainRank<prev.terrainRank||route.terrainRank===prev.terrainRank&&route.score<prev.score)result[duplicate]=route;continue;}
   result.push(route);foundHere++;
   if(foundHere>=(strict&&terrain&&training?16:strict?15:8))break;
  }
 }
 result.sort((a,b)=>a.terrainRank-b.terrainRank||a.score-b.score);
 return {status:result.length?'OK':budget.limited?'LIMIT':'NO_LOOP',work:budget.work,limited:budget.limited,routes:result.slice(0,3).map(({physical,score,terrainRank,...r})=>r)};
}
