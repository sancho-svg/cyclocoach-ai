// Display-only: observed rolling/pedalling intervals with valid HR and cadence.
// Existing sport.mjs lab cells are grouped by rounded grade, 5 bpm band and 5 rpm band.
// Reweight common strata to their shorter observed duration; no geographic identity required.
export const MATCHED_METRICS=Object.freeze(['speed','vam','hr','cadence']);
export const MATCHED_LIMITS=Object.freeze({stratumSeconds:30,sharedSeconds:120,cadenceCoverage:.8});
const finite=Number.isFinite,nonNegative=v=>finite(v)&&v>=0;
const labels=['0 %','1–2 %','3–4 %','5–6 %','7–8 %','9–10 %','11 % et +'];
const empty=()=>({seconds:0,metres:0,gain:0,hrSum:0,cadSeconds:0,cadSum:0});
function validCell(c){
 return c&&Number.isInteger(c.grade)&&c.grade>=0&&c.grade<=35&&Number.isInteger(c.hr)&&c.hr>=35&&c.hr<=220&&c.hr%5===0&&Number.isInteger(c.rpm)&&c.rpm>=0&&c.rpm<=200&&c.rpm%5===0&&finite(c.seconds)&&c.seconds>0&&finite(c.meters)&&c.meters>0&&c.meters/c.seconds<=30.00001&&nonNegative(c.gain)&&c.gain<=c.meters*.350001&&finite(c.hrSum)&&c.hrSum/c.seconds>=c.hr-.00001&&c.hrSum/c.seconds<Math.min(221,c.hr+5)+.00001&&c.hrSum/c.seconds<=220.00001;
}
function exactCadence(c){
 if(!c.fine||typeof c.fine!=='object'||Array.isArray(c.fine))return null;
 let seconds=0,sum=0;
 for(const f of Object.values(c.fine)){
  if(!f||!Number.isInteger(f.rpm)||f.rpm<=0||f.rpm>200||Math.floor(f.rpm/5)*5!==c.rpm||!finite(f.seconds)||f.seconds<=0)return null;
  seconds+=f.seconds;sum+=f.rpm*f.seconds;
 }
 return Math.abs(seconds-c.seconds)<=1e-6&&seconds>0?{seconds,sum}:null;
}
function strata(cells){
 const map=new Map();
 if(!Array.isArray(cells))return map;
 for(const c of cells){
  if(!validCell(c))continue;
  const k=c.grade+':'+c.hr,z=map.get(k)??empty(),cad=exactCadence(c);
  z.seconds+=c.seconds;z.metres+=c.meters;z.gain+=c.gain;z.hrSum+=c.hrSum;
  if(cad){z.cadSeconds+=cad.seconds;z.cadSum+=cad.sum}
  map.set(k,z);
 }
 return map;
}
function metric(z,key){
 if(!z||z.seconds<MATCHED_LIMITS.stratumSeconds)return null;
 if(key==='speed')return {value:z.metres*3.6/z.seconds,seconds:z.seconds};
 if(key==='vam')return {value:z.gain*3600/z.seconds,seconds:z.seconds};
 if(key==='hr')return {value:z.hrSum/z.seconds,seconds:z.seconds};
 if(key==='cadence'&&z.cadSeconds/z.seconds>=MATCHED_LIMITS.cadenceCoverage&&z.cadSeconds>=MATCHED_LIMITS.stratumSeconds)return {value:z.cadSum/z.cadSeconds,seconds:z.cadSeconds};
 return null;
}
export function matchedBands(a,b,key='speed'){
 if(!MATCHED_METRICS.includes(key))return [];
 return labels.map((label,i)=>{
  const left=strata(Array.isArray(a?.lab)?a.lab[i]:null),right=strata(Array.isArray(b?.lab)?b.lab[i]:null);
  const aSeconds=[...left.values()].reduce((s,z)=>s+z.seconds,0),bSeconds=[...right.values()].reduce((s,z)=>s+z.seconds,0);
  let sharedSeconds=0,count=0,sumA=0,sumB=0;
  if(!(key==='vam'&&i===0))for(const [k,z] of left){
   const x=metric(z,key),y=metric(right.get(k),key);
   if(!x||!y||!finite(x.value)||!finite(y.value))continue;
   const w=Math.min(x.seconds,y.seconds);
   if(w<MATCHED_LIMITS.stratumSeconds)continue;
   sharedSeconds+=w;count++;sumA+=w*x.value;sumB+=w*y.value;
  }
  const eligible=sharedSeconds>=MATCHED_LIMITS.sharedSeconds,av=eligible?sumA/sharedSeconds:null,bv=eligible?sumB/sharedSeconds:null;
  return {label,a:av,b:bv,delta:eligible?av-bv:null,aSeconds,bSeconds,sharedSeconds,strataCount:count};
 });
}
