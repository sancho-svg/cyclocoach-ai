import {halfEffort} from './fit-portrait.mjs';
import {descentAccumulator,observeDescent,descentSummary} from './descent.mjs';
import {diagnostics} from './diagnostics.mjs';
import {readFIT,records} from './fit.mjs';
import {qualifySession} from './fit-summary.mjs';
export const grid=[[91,93,96,102],[91,93,96,100],[90,91,94,98],[87,89,91,96],[86,89,89,93],[82,86,86,90],[80,84,84,87]];
export const labels=['0 %','1–2 %','3–4 %','5–6 %','7–8 %','9–10 %','11 % et +'];
const finite=Number.isFinite;
const div=(a,b)=>b>0?a/b:null;
export function analyze(buffer,targets=grid,decoded=null){
 const messages=decoded??readFIT(buffer),r=records(messages),sessions=messages.filter(x=>x.global===18);if(!r.length)throw Error('Aucun relevé sportif');if(sessions.length!==1)throw Error('Une seule session FIT est actuellement prise en charge');
 const s=sessions[0].fields,q=qualifySession(s,r);if(!q.date)throw Error('Date de session FIT absente');
 const bins=labels.map((label,i)=>({label,target:targets[i],seconds:0,meters:0,gain:0,hrSum:0,hrTime:0,cadSum:0,cadTime:0,inTarget:0,below:0,above:0,pairedGain:0,pairedTime:0}));
 const descent=descentAccumulator();
 let excluded=0,downhill=0,accepted=0,previous=-1,invalidHr=0,invalidCad=0;const samples=[];const diagnosticSamples=[];const lab=labels.map(()=>({}));
 for(const x of r){if(!finite(x.distance)||!finite(x.alt)||!finite(x.time)||x.distance<previous)continue;previous=x.distance;samples.push(x);}
 // Centered 50 m distance window; grade is an estimate, not instantaneous sensor grade.
 let lo=0,hi=0;
 for(let i=1;i<samples.length;i++){const a=samples[i-1],b=samples[i],dt=b.time-a.time,dx=b.distance-a.distance;if(dt<=0)continue;if(dt>5||dx<=0||dx/dt>30){excluded+=dt;diagnosticSamples.push({dt,band:-1});continue;}
 const center=(a.distance+b.distance)/2;while(lo+1<i&&samples[lo+1].distance<=center-25)lo++;while(hi<samples.length-1&&samples[hi].distance<center+25)hi++;
 const span=samples[hi].distance-samples[lo].distance;if(span<35||span>100||samples[hi].time-samples[lo].time>120){excluded+=dt;diagnosticSamples.push({dt,band:-1});continue;}
 const grade=100*(samples[hi].alt-samples[lo].alt)/span;if(Math.abs(grade)>35){excluded+=dt;diagnosticSamples.push({dt,band:-1});continue;}if(grade<-.5){diagnosticSamples.push({dt,band:-1});downhill+=dt;observeDescent(descent,{dt,dx,grade,hr:b.hr,cadence:b.cadence});continue;}
 const j=grade<.5?0:grade<2.5?1:grade<4.5?2:grade<6.5?3:grade<8.5?4:grade<10.5?5:6;
 if(!finite(b.hr)||b.hr<35||b.hr>220)invalidHr+=dt;if(!finite(b.cadence)||b.cadence<0||b.cadence>200)invalidCad+=dt;
 diagnosticSamples.push({dt,grade,band:j,hr:b.hr,cadence:b.cadence,speed:dx/dt*3.6});
 const z=bins[j],gain=Math.max(0,grade)*dx/100;z.seconds+=dt;z.meters+=dx;z.gain+=gain;accepted+=dt;
 if(finite(b.hr)&&b.hr>=35&&b.hr<=220){z.hrSum+=b.hr*dt;z.hrTime+=dt;z.pairedGain+=gain;z.pairedTime+=dt;}
 if(finite(b.cadence)&&b.cadence>0&&b.cadence<=200){if(finite(b.hr)&&b.hr>=35&&b.hr<=220){const rpm=Math.floor(b.cadence/5)*5,hr=Math.floor(b.hr/5)*5,g=Math.round(grade);const key=[rpm,hr,g].join(':');const q=lab[j][key]??={rpm,hr,grade:g,seconds:0,gain:0,meters:0};q.seconds+=dt;q.gain+=gain;q.meters+=dx;q.hrSum=(q.hrSum??0)+b.hr*dt;const fine=q.fine??={};const f=fine[b.cadence]??={rpm:b.cadence,seconds:0,gain:0,meters:0,hrSum:0};f.seconds+=dt;f.gain+=gain;f.meters+=dx;f.hrSum+=b.hr*dt;}z.cadSum+=b.cadence*dt;z.cadTime+=dt;const [low,min,max,high]=z.target;if(b.cadence>=min&&b.cadence<=max)z.inTarget+=dt;if(b.cadence<low)z.below+=dt;if(b.cadence>high)z.above+=dt;}
 }
 return {endurance:halfEffort(diagnosticSamples),descent:descentSummary(descent),diagnostics:diagnostics(diagnosticSamples,targets),lab:lab.map(x=>Object.values(x)),date:q.date,summary:{km:q.km,distanceSource:q.distanceSource,distanceReason:q.distanceReason,seconds:q.seconds,elapsed:q.elapsed,gain:s[22],speed:s[14]*.0036,hr:s[16],maxHr:s[17],cadence:s[18]},quality:{records:r.length,accepted,excluded,downhill,invalidHr,invalidCad,missingAltitude:r.length-samples.length},bands:bins.map(z=>({label:z.label,target:z.target,seconds:z.seconds,km:z.meters/1000,speed:div(z.meters*3.6,z.seconds),vam:z.label===labels[0]?null:div(z.gain*3600,z.seconds),hr:div(z.hrSum,z.hrTime),hrCoverage:div(z.hrTime*100,z.seconds),cadence:div(z.cadSum,z.cadTime),vamHr:z.label===labels[0]?null:div(z.pairedGain*3600,z.hrSum),adherence:div(z.inTarget*100,z.cadTime),below:div(z.below*100,z.cadTime),above:div(z.above*100,z.cadTime),cadenceCoverage:div(z.cadTime*100,z.seconds),confidence:z.seconds>=120?'indicative':z.seconds>0?'faible':'absente'}))};
}
