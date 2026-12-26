// Display only. The existing model supplies qualified, observed rolling time.
// Neither a GPS loss nor a stop creates elapsed workout time; no target or alerts inferred.
export function trainingProgress(blocks,rollingMs){
 if(!Array.isArray(blocks)||blocks.length===0||!Number.isFinite(rollingMs)||rollingMs<0||
  blocks.some(b=>!Number.isInteger(b?.minutes)||b.minutes<0||typeof b.name!=='string'||!Array.isArray(b.hr)||b.hr.length!==2||!b.hr.every(Number.isFinite)))return null;
 const totalMs=blocks.reduce((n,b)=>n+b.minutes*60000,0);
 if(totalMs<=0)return null;
 let start=0;
 for(const [index,b] of blocks.entries()){
  const end=start+b.minutes*60000;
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
