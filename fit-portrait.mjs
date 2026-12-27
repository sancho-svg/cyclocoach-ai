import {sustainedHeart} from './hr-zones-review.mjs';
// RC38. Compact, reconstructible observations. FIT originals never modified.
const F=Number.isFinite,valid=(x,a,b)=>F(x)&&x>=a&&x<=b;
export function activityContext(session,records){
 const sport=session?.[5],sub=session?.[6];
 if(F(sport)&&sport!==2&&sport!==0)return 'other';
 if(sport===2&&[5,6,58].includes(sub))return 'indoor';
 if(sport===2&&[7,8,9,11].includes(sub))return 'outdoor';
 // GPS alone is not a guarantee of outside riding (virtual rides may have GPS).
 // Require moving GPS coordinates, not only an initial fix or an invalid 0/0.
 let first=null,last=null,validGps=0;
 for(const p of records){if(!valid(p.lat,-90,90)||!valid(p.lon,-180,180)||p.lat===0&&p.lon===0)continue;validGps++;if(!first)first=p;last=p;}
 if(validGps>=20&&validGps>=records.length*.8&&first&&last&&records.some(p=>valid(p.lat,-90,90)&&valid(p.lon,-180,180)&&!(p.lat===0&&p.lon===0)&&Math.hypot(p.lat-first.lat,(p.lon-first.lon)*Math.cos(first.lat*Math.PI/180))>.001))return 'gps';
 return 'unknown';
}
const sum=(a,k)=>a.reduce((s,x)=>s+x[k],0);
const cell=()=>({seconds:0,hr:0,speed:0,cad:0});
// Append only qualified, non-descending, pedalled portions. The split uses
// the midpoint of *qualified nonnegative terrain moving time*, not clock time.
export function halfEffort(samples){
 const usable=s=>valid(s.dt,0.001,5)&&valid(s.grade,-.5,35)&&valid(s.speed,1,108)&&valid(s.hr,35,220)&&valid(s.cadence,1,200)&&s.band>=0;
 const total=samples.reduce((n,s)=>n+(usable(s)?s.dt:0),0);
 if(total<120)return null;
 const halves=[new Map(),new Map()],all=[cell(),cell()];let elapsed=0;
 const add=(c,s,t)=>{c.seconds+=t;c.hr+=s.hr*t;c.speed+=s.speed*t;c.cad+=s.cadence*t};
 for(const s of samples){if(!usable(s))continue;
  const key=[Math.round(s.grade),Math.floor(Math.log(s.speed)/Math.log(1.05)),Math.floor(s.cadence/5)].join(':');
  const first=Math.max(0,Math.min(s.dt,total/2-elapsed));
  for(const [i,t] of [[0,first],[1,s.dt-first]])if(t>0){const c=halves[i].get(key)??cell();add(c,s,t);add(all[i],s,t);halves[i].set(key,c);}
  elapsed+=s.dt;
 }
 let seconds=0,aHR=0,bHR=0,aSpeed=0,bSpeed=0,aCad=0,bCad=0,cells=0;
 for(const [k,a] of halves[0]){const b=halves[1].get(k);if(!b||a.seconds<15||b.seconds<15)continue;const t=Math.min(a.seconds,b.seconds),as=a.speed/a.seconds,bs=b.speed/b.seconds,ac=a.cad/a.seconds,bc=b.cad/b.seconds;if(Math.min(as,bs)/Math.max(as,bs)<.95||Math.abs(ac-bc)>5)continue;seconds+=t;aHR+=a.hr/a.seconds*t;bHR+=b.hr/b.seconds*t;aSpeed+=as*t;bSpeed+=bs*t;aCad+=ac*t;bCad+=bc*t;cells++;}
 const avg=c=>({seconds:c.seconds,hr:c.hr/c.seconds,speed:c.speed/c.seconds,cadence:c.cad/c.seconds});
 const matched=seconds>=60?{seconds,cells,firstHr:aHR/seconds,lastHr:bHR/seconds,firstSpeed:aSpeed/seconds,lastSpeed:bSpeed/seconds,firstCadence:aCad/seconds,lastCadence:bCad/seconds,percent:100*(bHR/aHR-1)}:null;
 return {seconds:total,first:avg(all[0]),last:avg(all[1]),matched};
}
export function motionPortrait(records,session,threshold){
 let moving=0,stopped=0,excluded=0,hrSeconds=0,hrSum=0,highSeconds=0,tempSeconds=0,tempSum=0,cadSeconds=0,pedal=0,cadSum=0,coast=0;
 for(let i=1;i<records.length;i++){const a=records[i-1],b=records[i];if(!F(a.time)||!F(b.time)||!F(a.distance)||!F(b.distance))continue;const dt=b.time-a.time,dx=b.distance-a.distance;if(dt<=0)continue;if(dt>5||dx<0||dx/dt>30){excluded+=dt;continue;}if(dx===0){stopped+=dt;continue;}moving+=dt;if(valid(b.temperature,-40,70)){tempSeconds+=dt;tempSum+=b.temperature*dt;}if(valid(b.hr,35,220)){hrSeconds+=dt;hrSum+=b.hr*dt;if(valid(threshold,35,220)&&b.hr>=threshold)highSeconds+=dt;}if(valid(b.cadence,0,200)){cadSeconds+=dt;if(b.cadence===0)coast+=dt;else{pedal+=dt;cadSum+=b.cadence*dt;}}}
 return {hrEvidence:sustainedHeart(records),context:activityContext(session,records),moving,stopped,excluded,hrSeconds,hr:hrSeconds?hrSum/hrSeconds:null,highSeconds:valid(threshold,35,220)?highSeconds:null,threshold:valid(threshold,35,220)?threshold:null,tempSeconds,temperature:tempSeconds?tempSum/tempSeconds:null,cadSeconds,pedal,coast,cadence:pedal?cadSum/pedal:null};
}
