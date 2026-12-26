// IGN terrain-model estimate, not measured road elevation. No gap interpolation.
// All slope classes are descriptive average grades over 100 m.
const finite=Number.isFinite,STEP=50,MAX_GRADE=35;
export const TERRAIN_SOURCE='IGN-MNT-10M-v1';
const count=d=>Math.ceil(d/STEP)+1;
const distanceAt=(i,d)=>Math.min(i*STEP,d);
const bounds=(v,a,b)=>finite(v)&&v>=a&&v<=b;
function summarize(distanceM,heightDm,valid){
 let knownM=0,gain=0,steepM=0,maxGrade=null;
 const bands=Array(8).fill(0);
 for(let i=1;i<heightDm.length;i++){
  const len=distanceAt(i,distanceM)-distanceAt(i-1,distanceM);
  if(valid[i-1]){knownM+=len;gain+=Math.max(0,(heightDm[i]-heightDm[i-1])/10)}
 }
 // Disjoint 100 m portions, no double-counting. Last portions <80 m do not get a grade class.
 for(let i=2;i<heightDm.length;i+=2){
  const len=distanceAt(i,distanceM)-distanceAt(i-2,distanceM);
  if(len<80||!valid[i-2]||!valid[i-1])continue;
  const grade=10*(heightDm[i]-heightDm[i-2])/len;
  if(Math.abs(grade)>MAX_GRADE)continue;
  const r=Math.round(grade),band=r<0?0:r===0?1:r<=2?2:r<=4?3:r<=6?4:r<=8?5:r<=10?6:7;
  bands[band]+=len;if(grade>=7)steepM+=len;maxGrade=maxGrade===null?grade:Math.max(maxGrade,grade);
 }
 const present=heightDm.filter(finite);
 return {source:TERRAIN_SOURCE,distanceM,stepM:STEP,heightDm,valid,knownM:Math.round(knownM*10)/10,coverage:knownM/distanceM,gainM:knownM?Math.round(gain):null,steepM:Math.round(steepM),maxGrade100:maxGrade===null?null:Math.round(maxGrade*10)/10,bandsM:bands.map(x=>Math.round(x)),minM:present.length?Math.min(...present)/10:null,maxM:present.length?Math.max(...present)/10:null};
}
export function estimateTerrain(chain,distanceM){
 if(!finite(distanceM)||distanceM<=0||distanceM>130000||!Array.isArray(chain)||chain.length<2||Math.abs(chain[0][0])>.01||Math.abs(chain.at(-1)[0]-distanceM)>.1)return null;
 const n=count(distanceM),raw=[],spans=[];
 let j=0;
 const at=s=>{
  while(j+1<chain.length-1&&chain[j+1][0]<s-1e-8)j++;
  const [a,z]=chain[j],[b,w]=chain[j+1];if(Math.abs(s-a)<1e-6)return finite(z)?z:null;if(Math.abs(s-b)<1e-6)return finite(w)?w:null;
  if(!finite(z)||!finite(w)||b<=a||s<a-.0001||s>b+.0001)return null;
  return z+(w-z)*(s-a)/(b-a);
 };
 for(let i=0;i<n;i++)raw.push(at(distanceAt(i,distanceM)));
 // Every segment requires continuous source observations, not just endpoint values.
 let k=0;
 for(let i=1;i<n;i++){
  const a=distanceAt(i-1,distanceM),b=distanceAt(i,distanceM);
  while(k<chain.length-1&&chain[k+1][0]<=a+1e-8)k++;
  let ok=finite(raw[i-1])&&finite(raw[i]),z=k;
  while(z<chain.length-1&&chain[z][0]<b-1e-8){
   if(!finite(chain[z][1])||!finite(chain[z+1][1])||chain[z+1][0]<=chain[z][0])ok=false;
   z++;
  }
  spans.push(ok);
 }
 // Median of three contiguous 50 m elevations reduces noise, never bridges a hole.
 const heightDm=raw.map((z,i)=>finite(z)?Math.round(i&&i<n-1&&spans[i-1]&&spans[i]?[raw[i-1],z,raw[i+1]].sort((a,b)=>a-b)[1]:z):null);
 const valid=spans.map((ok,i)=>!!(ok&&finite(heightDm[i])&&finite(heightDm[i+1])&&Math.abs(10*(heightDm[i+1]-heightDm[i])/(distanceAt(i+1,distanceM)-distanceAt(i,distanceM)))<=MAX_GRADE));
 return summarize(distanceM,heightDm,valid);
}
export function validateTerrainProfile(p,distanceM){
 if(!p||p.source!==TERRAIN_SOURCE||p.stepM!==STEP||!finite(distanceM)||distanceM<=0||distanceM>130000||p.distanceM!==distanceM||!Array.isArray(p.heightDm)||p.heightDm.length!==count(distanceM)||!Array.isArray(p.valid)||p.valid.length!==p.heightDm.length-1||!p.heightDm.every(x=>x===null||Number.isInteger(x)&&bounds(x,-1000,10000)))throw Error('Profil MNT invalide.');
 for(const [i,v] of p.valid.entries())if(typeof v!=='boolean'||v&&(!finite(p.heightDm[i])||!finite(p.heightDm[i+1])||Math.abs(10*(p.heightDm[i+1]-p.heightDm[i])/(distanceAt(i+1,distanceM)-distanceAt(i,distanceM)))>MAX_GRADE))throw Error('Profil MNT discontinu.');
 return summarize(distanceM,[...p.heightDm],[...p.valid]);
}
export function terrainPlot(p){
 const paths=[];let run=[];
 for(let i=1;i<p.heightDm.length;i++){
  if(p.valid[i-1]){if(!run.length)run.push({x:distanceAt(i-1,p.distanceM),y:p.heightDm[i-1]/10});run.push({x:distanceAt(i,p.distanceM),y:p.heightDm[i]/10})}
  else if(run.length){paths.push(run);run=[]}
 }
 if(run.length)paths.push(run);
 return {distance:p.distanceM,coverage:p.coverage,low:p.minM,high:p.maxM,paths};
}
export function gainFit(p,range){
 if(!p||!finite(p.gainM)||!p.coverage)return 'UNKNOWN';
 if(!Array.isArray(range)||range.length!==2||!range.every(finite)||range[0]<0||range[1]<range[0])return p.coverage>=.999999?'ESTIMATE':'PARTIAL';
 const inside=p.gainM>=range[0]&&p.gainM<=range[1];
 if(p.coverage>=.999999)return inside?'IN':'OUT';
 return 'PARTIAL';
}
