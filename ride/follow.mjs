// Advisory GPX following, never computes a new road itinerary.
// A spoken directional cue requires a real shared OSM node and unique matched arms.
const finite=Number.isFinite,STEP=150,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const normalize=x=>(x%360+360)%360, angle=(a,b)=>((b-a+540)%360)-180;
const bearing=(a,b)=>normalize(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI);
const key=(x,y)=>x+','+y;
function indexTrace(trace){
 const grid=new Map(),parts=[],edges=[],sparse=[];let global=0;
 for(const [part,points] of trace.parts.entries()){
  let pos=0;const local=[];
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],len=dist(a,b);if(!finite(len)||len<.2)continue;
   const e={part,a,b,len,s:pos,global:global+pos,heading:bearing(a,b)};pos+=len;local.push(e);edges.push(e);
   // Sparse geometry is shown but not trusted for positional following.
   if(len>250){sparse.push(e);continue;}
   for(let x=Math.floor(Math.min(a[0],b[0])/STEP);x<=Math.floor(Math.max(a[0],b[0])/STEP);x++)for(let y=Math.floor(Math.min(a[1],b[1])/STEP);y<=Math.floor(Math.max(a[1],b[1])/STEP);y++){
    const k=key(x,y);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(e);
   }
  }
  parts.push({edges:local,len:pos});global+=pos;
 }
 function nearby(p,r){
  const found=new Set();for(let x=Math.floor((p[0]-r)/STEP);x<=Math.floor((p[0]+r)/STEP);x++)for(let y=Math.floor((p[1]-r)/STEP);y<=Math.floor((p[1]+r)/STEP);y++)for(const e of grid.get(key(x,y))??[])found.add(e);
  return [...found];
 }
 function at(part,s){
  const p=parts[part];if(!p||s<0||s>p.len||!p.edges.length)return null;
  let lo=0,hi=p.edges.length-1;while(lo<hi){const m=(lo+hi)>>1;if(p.edges[m].s+p.edges[m].len<s)lo=m+1;else hi=m;}
  const e=p.edges[lo];if(e.len>70)return null;
  const t=(s-e.s)/e.len;return [e.a[0]+t*(e.b[0]-e.a[0]),e.a[1]+t*(e.b[1]-e.a[1])];
 }
 return {nearby,at,parts,total:global,edges,sparse};
}
function project(p,e){const t=Math.min(1,Math.max(0,((p[0]-e.a[0])*(e.b[0]-e.a[0])+(p[1]-e.a[1])*(e.b[1]-e.a[1]))/(e.len*e.len))),q=[e.a[0]+t*(e.b[0]-e.a[0]),e.a[1]+t*(e.b[1]-e.a[1])];return {e,d:dist(p,q),s:e.s+t*e.len,global:e.global+t*e.len,q};}
export function qualifiedCues(index,map){
 if(!map?.junctions)return [];
 const candidates=[];
 for(const [x,y,arms] of map.junctions){
  const p=[x,y],m=index.nearby(p,9).map(e=>project(p,e)).filter(m=>m.d<=8&&m.e.len<=70).sort((a,b)=>a.d-b.d);if(!m.length)continue;
  const best=m[0];
  if(m.some(a=>a.e.part!==best.e.part||Math.abs(a.s-best.s)>45))continue; // repeated crossing: abstain
  const part=best.e.part,before=index.at(part,best.s-23),after=index.at(part,best.s+23);
  if(!before||!after||dist(before,p)<15||dist(after,p)<15||Math.min(dist(best.e.a,p),dist(best.e.b,p))>18)continue;
  const incoming=bearing(p,before),outgoing=bearing(p,after),turn=angle(normalize(incoming+180),outgoing);
  if(Math.abs(turn)<45||Math.abs(turn)>140)continue;
  const aa=arms.filter(a=>Math.abs(angle(incoming,a[1]))<=24),bb=arms.filter(a=>Math.abs(angle(outgoing,a[1]))<=24);
  if(aa.length!==1||bb.length!==1||aa[0][0]===bb[0][0]||(aa[0][2]&&aa[0][2]===bb[0][2]))continue;
  candidates.push({part,s:best.s,global:best.global,side:turn>0?'droite':'gauche',point:p});
 }
 candidates.sort((a,b)=>a.global-b.global);
 // Two closely spaced/ambiguous junctions: no manufactured simplification.
 return candidates.filter((a,i)=>!(i&&Math.abs(a.global-candidates[i-1].global)<35)&&!(i+1<candidates.length&&Math.abs(a.global-candidates[i+1].global)<35));
}
export function createFollower(trace,map=null){
 if(!trace?.parts?.length)return null;
 const index=indexTrace(trace),cues=qualifiedCues(index,map);let last=null,lastFix=null,miss=0,good=0,off=false,announced=new Map(),pending=null,state={kind:'WAIT',cue:null},lastT=null,confirmed=null;
 function reset(){last=null;lastFix=null;miss=0;good=0;off=false;pending=null;state={kind:'WAIT',cue:null};lastT=null;confirmed=null}
 function observe(v){
  if(!v?.gpsObserved||!v.position?.every(finite)||!finite(v.gpsTimestamp)||!finite(v.gpsAccuracyM)||v.gpsAccuracyM>20){last=null;good=0;miss=0;pending=null;state={kind:'WAIT',cue:null};return state}
  if(v.gpsTimestamp===lastFix)return state;
  if(lastT!==null&&(v.gpsTimestamp<=lastT||v.gpsTimestamp-lastT>5500)){last=null;good=0;miss=0;pending=null}
  lastT=lastFix=v.gpsTimestamp;
  const p=v.position,course=v.course,headed=course&&['native','estimated'].includes(course.source)&&finite(course.mapBearing)&&finite(course.relativeArrow)&&v.speedKmh>=5,
    heading=headed?normalize(course.mapBearing+course.relativeArrow):null,near=index.nearby(p,80).map(e=>project(p,e)).sort((a,b)=>a.d-b.d),closest=near[0];
  const offLimit=Math.max(36,v.gpsAccuracyM*2+12);
  if(!closest||closest.d>offLimit){
   if(!(v.speedKmh>=5)||index.sparse.some(e=>project(p,e).d<=offLimit)){good=0;miss=0;last=null;pending=null;return state={kind:off?'OFF':'UNCERTAIN',distance:closest?.d??null,cue:null};}
   good=0;last=null;miss++;
   if(miss>=3&&!off){off=true;pending={id:'off:'+lastFix,text:'Attention, écart du tracé'};}
   return state={kind:off?'OFF':'UNCERTAIN',distance:closest?.d??null,cue:null};
  }
  miss=0;const tolerance=Math.max(12,v.gpsAccuracyM+5);
  if(!headed||closest.d>tolerance){good=0;last=null;pending=null;return state={kind:off?'OFF':'UNCERTAIN',distance:closest.d,cue:null};}
  let options=near.filter(a=>a.d<=tolerance&&Math.abs(angle(heading,a.e.heading))<=55);
  if(last)options=options.filter(a=>a.e.part===last.e.part&&a.s>=last.s-20&&a.s<=last.s+65);
  const best=options[0];
  if(!best||options.some(a=>a.e.part!==best.e.part||Math.abs(a.s-best.s)>45)){good=0;last=null;pending=null;return state={kind:off?'OFF':'UNCERTAIN',distance:closest.d,cue:null};}
  last=best;good++;
  if(good<2)return state={kind:off?'OFF':'UNCERTAIN',distance:best.d,cue:null};
  if(off){off=false;pending=null}
  const cue=cues.find(a=>a.part===best.e.part&&a.s-best.s>=12&&a.s-best.s<=250);
  const remaining=Math.max(0,index.parts[best.e.part].len-best.s),ahead=cue?cue.s-best.s:null;
  const sent=cue?announced.get(cue.global):null;
  if(cue&&ahead>=30&&ahead<=150&&!sent)pending={id:cue.global,stage:'approche',ahead,text:'Dans '+Math.max(30,Math.min(150,Math.round(ahead/10)*10))+' mètres, à '+cue.side+'.'};
  else if(cue&&ahead>=12&&ahead<=25&&(!sent||sent.stage==='approche'&&sent.ahead>=65))pending={id:cue.global,stage:'imminente',ahead,text:'Tournez à '+cue.side+'.'};
  else if(pending&&typeof pending.id==='number')pending=null;
  confirmed={part:best.e.part,s:best.s,point:[...best.q],timestamp:v.gpsTimestamp};
  return state={kind:'ON',progress:{...confirmed},distance:best.d,remaining,cue:cue?{side:cue.side,ahead}:null};
 }
 function takeAnnouncement(){if(!pending)return null;const p=pending;pending=null;if(typeof p.id==='number')announced.set(p.id,{stage:p.stage,ahead:p.ahead});return p.text}
 return {observe,takeAnnouncement,reset,cueCount:cues.length,summary:()=>state,lastConfirmed:()=>confirmed?{...confirmed,point:[...confirmed.point]}:null};
}
