// Display-only route elevation: no live road gradient, sensor inference, or cadence command.
// Distances use the same projected chainage, per part, as createFollower.
import {validateTerrainProfile} from '../terrain-profile.mjs';
const finite=Number.isFinite,STEP=100,MAX_GAP=100;
export const GRADE_COLORS=['#70b5ee','#a9bccb','#75d8c0','#a4df74','#f3d16b','#f4ac63','#ee7977','#d783cd'];
export const GRADE_LABELS=['Descente','0 %','1–2 %','3–4 %','5–6 %','7–8 %','9–10 %','11 % et +'];
export const gradeBand=g=>!finite(g)?null:(g=Math.round(g),g<0?0:g===0?1:g<=2?2:g<=4?3:g<=6?4:g<=8?5:g<=10?6:7);
const grade=(a,b,d)=>{const g=100*(b-a)/d;return d>=80&&finite(g)&&Math.abs(g)<=35?Math.round(g):null};
function chain(points,raw){
 let distance=0,out=[{s:0,z:finite(raw?.[0]?.ele)?raw[0].ele:null}];
 for(let i=1;i<points.length;i++){
  const d=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  if(!finite(d)||d<.2)continue;
  distance+=d;out.push({s:distance,z:finite(raw?.[i]?.ele)?raw[i].ele:null});
 }
 return {distance,out};
}
function binsFromChain({distance,out}){
 const bins=[];let k=0;
 const at=s=>{
  while(k+1<out.length-1&&out[k+1].s<s-1e-7)k++;
  const a=out[k],b=out[k+1];if(!a||!b)return null;
  if(Math.abs(s-a.s)<1e-7)return a.z;
  if(Math.abs(s-b.s)<1e-7)return b.z;
  return finite(a.z)&&finite(b.z)&&b.s-a.s<=MAX_GAP&&s>=a.s&&s<=b.s?a.z+(b.z-a.z)*(s-a.s)/(b.s-a.s):null;
 };
 for(let s=0;s<distance-1e-7;s+=STEP){
  const e=Math.min(s+STEP,distance),a=at(s);let good=true;
  // Verify every altitude span, not just endpoints.
  for(let j=k;j+1<out.length&&out[j].s<e-1e-7;j++){
   const p=out[j],q=out[j+1];if(q.s<=s+1e-7)continue;
   if(!finite(p.z)||!finite(q.z)||q.s-p.s>MAX_GAP)good=false;
  }
  const m=at((s+e)/2),b=at(e),g=good&&[a,m,b].every(finite)?grade(a,b,e-s):null;
  bins.push({s,e,g,z:g===null?null:[a,m,b]});
 }
 return {distance,bins};
}
function binsFromTerrain(p,distance){
 // Same route and direction, tiny rounding differences only. Align by chainage.
 if(!finite(distance)||distance<=0||Math.abs(distance-p.distanceM)>Math.max(5,p.distanceM*.001))return null;
 const scale=distance/p.distanceM,bins=[];
 for(let i=0;i+2<p.heightDm.length;i+=2){
  const s=i*50,e=Math.min((i+2)*50,p.distanceM),z=p.heightDm.slice(i,i+3).map(x=>finite(x)?x/10:null);
  const g=p.valid[i]&&p.valid[i+1]&&z.every(finite)?grade(z[0],z[2],e-s):null;
  bins.push({s:s*scale,e:e*scale,g,z:g===null?null:z,mid:(i+1)*50*scale});
 }
 // With an unpaired final 50 m no 100 m estimate exists.
 const end=bins.at(-1)?.e??0;if(end<distance-1e-6)bins.push({s:end,e:distance,g:null,z:null});
 return {distance,bins};
}
export function buildGradeProfile(item,trace){
 if(!trace?.parts?.length||trace.parts.length!==item?.segments?.length)return null;
 const chains=trace.parts.map((points,i)=>chain(points,item.segments[i]));
 if(chains.reduce((sum,c)=>sum+c.distance,0)>500000)return null;
 if(item.generated?.terrain){
  try{const p=validateTerrainProfile(item.generated.terrain,item.generated.distanceM),part=chains.length===1?binsFromTerrain(p,chains[0].distance):null;
   if(part)return {source:'IGN',parts:[part],known:part.bins.some(b=>b.g!==null)};
  }catch{}
 }
 const parts=chains.map(binsFromChain);return {source:'GPX',parts,known:parts.some(p=>p.bins.some(b=>b.g!==null))};
}
export function confirmedGradePosition({phase,nav,view,now,connector,incident}){
 const p=nav?.progress,t=p?.timestamp;
 return phase==='riding'&&!connector&&!incident&&nav?.kind==='ON'&&view?.gpsObserved&&finite(view.gpsAccuracyM)&&view.gpsAccuracyM<=20&&t===view.gpsTimestamp&&finite(now)&&finite(t)&&now>=t&&now-t<=2500&&Number.isInteger(p.part)&&finite(p.s)?{part:p.part,s:p.s}:null;
}
export function gradeWindow(profile,position=null,previous=null){
 if(!profile?.known)return null;
 const part=position?.part??previous?.part??profile.parts.findIndex(p=>p.bins.some(b=>b.g!==null)),p=profile.parts[part];
 if(!p||!(p.distance>0))return null;
 const s=position?.s??previous?.s??0;if(!finite(s)||s<0||s>p.distance+.01)return null;
 const cursor=Math.min(s,p.distance),start=Math.max(0,Math.floor(cursor/STEP)*STEP-2*STEP),end=start+1000;
 const bins=p.bins.filter(b=>b.e>start&&b.s<end),current=position?bins.find(b=>cursor>=b.s&&cursor<b.e):null;
 return {part,start,end,cursor:position?cursor:null,grade:current?.g??null,bins};
}
const pct=n=>n===null?'—':(n>0?'+':'')+n+' %';
export const gradeText=pct;
export function gradeGraphic(w){
 if(!w)return '';
 const W=360,H=82,top=9,base=61,x=s=>W*(s-w.start)/(w.end-w.start);
 const z=w.bins.flatMap(b=>b.z??[]),lo=z.length?Math.min(...z):0,hi=z.length?Math.max(...z):0,span=Math.max(12,hi-lo);
 const y=v=>base-4-(base-top-8)*(v-lo)/span,clamp=x=>Math.round(x*10)/10;
 let out='<path d="M0 61H360" stroke="#688196" stroke-width=".7"/>';
 for(const b of w.bins){
  const l=clamp(x(Math.max(b.s,w.start))),r=clamp(x(Math.min(b.e,w.end))),m=clamp((l+r)/2),color=GRADE_COLORS[gradeBand(b.g)]??'#7891a4';
  if(b.z){
   const [a,c,d]=b.z.map(y).map(clamp),mid=clamp(x(b.mid??(b.s+b.e)/2));
   out+='<path d="M'+clamp(x(b.s))+' '+base+' V'+a+' L'+mid+' '+c+' L'+clamp(x(b.e))+' '+d+' V'+base+' Z" fill="'+color+'" fill-opacity=".72" stroke="'+color+'" stroke-width=".9"/>';
  }else out+='<path d="M'+l+' '+(base-4)+'H'+r+'" stroke="'+color+'" stroke-width="2" stroke-dasharray="3 3"/>';
  if(r-l>=17)out+='<text x="'+m+'" y="76" text-anchor="middle" fill="'+color+'" font-size="9.5" font-weight="750">'+(b.g===null?'—':(b.g>0?'+':'')+b.g+'%')+'</text>';
 }
 if(w.cursor!==null){
  const px=clamp(x(w.cursor)),b=w.bins.find(b=>w.cursor>=b.s&&w.cursor<b.e&&b.z);
  out+='<line x1="'+px+'" x2="'+px+'" y1="4" y2="62" stroke="#fff" stroke-width="2"/>';
  if(b){const mid=b.mid??(b.s+b.e)/2,seg=w.cursor<=mid?[b.s,mid,b.z[0],b.z[1]]:[mid,b.e,b.z[1],b.z[2]],f=(w.cursor-seg[0])/(seg[1]-seg[0]),py=clamp(y(seg[2]+f*(seg[3]-seg[2])));out+='<circle cx="'+px+'" cy="'+py+'" r="4.3" fill="#10253b" stroke="#fff" stroke-width="2.1"/>'}
  out+='<path d="M'+(px-4)+' 1h8l-4 5Z" fill="#fff"/>';
 }
 return out;
}

// A descriptive *known uphill block*, not a claim about a summit or live gradient.
// Only adjacent qualified 100 m average grade bins (rounded grade >= 3%),
// spanning at least 200 m. Never skip an altitude gap or a different GPX part.
const uphill=b=>!!b&&finite(b.g)&&b.g>=3&&Array.isArray(b.z)&&b.z.length===3&&b.z.every(finite);
const knownBin=b=>!!b&&finite(b.g)&&Array.isArray(b.z)&&b.z.length===3&&b.z.every(finite);
const adjacent=(a,b)=>a&&b&&Math.abs(a.e-b.s)<.01;
function gainFrom(b,at){
 const mid=b.mid??(b.s+b.e)/2,[a,m,z]=b.z;
 const segments=[[b.s,mid,a,m],[mid,b.e,m,z]];
 let gain=0;
 for(const [s,e,z0,z1] of segments){
  if(e<=at||e<=s)continue;
  const fraction=(e-Math.max(s,at))/(e-s);
  gain+=Math.max(0,z1-z0)*fraction;
 }
 return gain;
}
export function uphillAhead(profile,position){
 if(!profile?.known||!position||!Number.isInteger(position.part)||!finite(position.s))return null;
 const part=profile.parts[position.part],at=position.s;
 if(!part||at<0||at>=part.distance)return null;
 const bins=part.bins;
 let i=bins.findIndex(b=>b.s<=at&&at<b.e);
 if(i<0||!knownBin(bins[i]))return null;
 const here=i;
 while(i<bins.length&&bins[i].s<=at+2000){
  if(!knownBin(bins[i])||i>here&&!adjacent(bins[i-1],bins[i]))return null;
  if(!uphill(bins[i])){i++;continue}
  let l=i,r=i;
  // Include earlier qualified spans when the cyclist is already in the block.
  while(l>0&&uphill(bins[l-1])&&adjacent(bins[l-1],bins[l]))l--;
  while(r+1<bins.length&&uphill(bins[r+1])&&adjacent(bins[r],bins[r+1]))r++;
  const start=bins[l].s,end=bins[r].e;
  if(end-start>=199.99){
   const active=start<=at&&at<end,from=active?at:start;
   const gainM=bins.slice(l,r+1).reduce((sum,b)=>sum+gainFrom(b,from),0);
   return {active,start,end,aheadM:Math.max(0,start-at),remainingM:end-from,gainM};
  }
  i=r+1;
 }
 return null;
}
