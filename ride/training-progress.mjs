import {phaseSeconds,phaseDuration,MAX_PHASES} from '../structured-workout.mjs';
// Display only. The existing model supplies qualified, observed rolling time.
// Neither a GPS loss nor a stop creates elapsed workout time; no target or alerts inferred.
export function trainingProgress(blocks,rollingMs){
 if(!Array.isArray(blocks)||blocks.length===0||blocks.length>MAX_PHASES||!Number.isFinite(rollingMs)||rollingMs<0||
  blocks.some(b=>phaseSeconds(b)===null||typeof b.name!=='string'||!Array.isArray(b.hr)||b.hr.length!==2||!b.hr.every(Number.isFinite)))return null;
 const totalMs=blocks.reduce((n,b)=>n+phaseSeconds(b)*1000,0);
 if(totalMs<=0)return null;
 let start=0;
 for(const [index,b] of blocks.entries()){
  const end=start+phaseSeconds(b)*1000;
  if(rollingMs<end)return {state:'ACTIVE',index,name:b.name,hr:[...b.hr],elapsedMs:Math.min(rollingMs,totalMs),totalMs,remainingMs:end-rollingMs};
  start=end;
 }
 return {state:'COMPLETE',index:blocks.length,name:'Durée prévue atteinte',hr:null,elapsedMs:totalMs,totalMs,remainingMs:0};
}
// Do not demand a connector or presume the saved GPS origin is the current one.
// Check a fresh fix near the actual first route point before launching a saved session.
export function departureGate(route,view,now){
 const p=route?.points?.[0],q=view?.position;
 if(!p||!Array.isArray(q)||q.length!==2||!q.every(Number.isFinite)||!view.gpsObserved||!Number.isFinite(now)||!Number.isFinite(view.gpsTimestamp)||now-view.gpsTimestamp<0||now-view.gpsTimestamp>4000||!Number.isFinite(view.gpsAccuracyM)||view.gpsAccuracyM<=0||view.gpsAccuracyM>30)return {state:'GPS',distanceM:null};
 const distanceM=Math.hypot(p[0]-q[0],p[1]-q[1]);
 return {state:distanceM<=150?'NEAR':'FAR',distanceM};
}

// Presentation is derived solely from the already-qualified elapsed time; no wall-clock extrapolation.
export function phasePresentation(blocks,p,view,phase,started){
 if(!p)return null;
 if(p.state==='COMPLETE')return {clock:'00:00',instruction:'Séance terminée. Reste souple, ne rattrape aucun effort.',next:'',status:'Temps prévu terminé',kind:'complete'};
 const b=blocks[p.index],next=blocks.slice(p.index+1).find(x=>phaseSeconds(x)>0),sec=Math.ceil(p.remainingMs/1000);
 const clock=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
 const r=String(b?.instruction??'').trim();
 // Older saved plans may contain extensive preparatory notes; retain full text in normal view.
 const short=r.length<=155?r:r.slice(0,155).replace(/\s+\S*$/,'')+'…';
 const status=!started?'Départ à confirmer':phase!=='riding'?'Chrono arrêté':!view?.gpsObserved?'Chrono suspendu · GPS':!Number.isFinite(view.speedKmh)||view.speedKmh<3.6?'Chrono suspendu · roulage non confirmé':'Temps roulant qualifié';
 return {clock,instruction:r||'Suis la phase préparée, sans forcer.',short:short||'Suis la phase préparée, sans forcer.',next:next?'À 00:00 : '+next.name+' · '+phaseDuration(next):'Fin de séance à la fin de cette phase',status,kind:/récupération|souple|retour|échauffement/i.test(b.name)?'easy':/effort|passage|référence/i.test(b.name)?'work':'steady'};
}
