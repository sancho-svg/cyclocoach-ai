// RC48. Read-only interpretation of the current preparation and anonymous field counters.
// No account, FIT, coordinates, biological values, absolute timestamps or voice contents.
const finite=Number.isFinite;
const item=(label,text,state)=>({label,text,state});
const validBox=b=>Array.isArray(b)&&b.length===4&&b.every(finite)&&b[0]<=b[2]&&b[1]<=b[3];
export function workoutSoundLabel({markers=false,ready=false,voiceCount=0,confirmed=false,workouts=false}={}){
 if(!markers)return '';
 if(!ready)return 'Efforts : chrono et consignes à l’écran · son non disponible';
 if(confirmed&&voiceCount===162&&workouts)return 'Efforts : annonces Antoine, bips et chrono';
 if(confirmed&&voiceCount===152)return 'Efforts : bips et chrono · pack 152, voix de phase absente';
 return 'Efforts : bips et chrono · voix Antoine non confirmée';
}
export function preparation({traceBounds=null,mapBounds=null,cueCount=0,rejoin='IDLE',gps=false,accuracy=null,heartLinked=false,heartMeasured=false,cadenceLinked=false,cadenceMeasured=false,soundReady=false,confirmed=false,voiceCount=0,workouts=false,markers=false,shell='UNKNOWN'}={}){
 const route=validBox(traceBounds),map=validBox(mapBounds),inside=route&&map&&traceBounds[0]>=mapBounds[0]&&traceBounds[1]>=mapBounds[1]&&traceBounds[2]<=mapBounds[2]&&traceBounds[3]<=mapBounds[3];
 const routeRow=!route?item('Parcours','Sortie libre · aucun itinéraire à suivre','info'):!map?item('Parcours','Trace seule · carte locale non préparée, pas de directions qualifiées','warn'):!inside?item('Parcours','Trace hors emprise ou partiellement couverte · guidage limité','warn'):item('Parcours',cueCount>0?cueCount+' changements de direction qualifiés sur la carte locale':'Carte locale préparée · aucune direction qualifiée',cueCount>0?'info':'warn');
 const rejoinRow=!route?null:!inside?item('Raccordement','Non garanti sur ce parcours','warn'):rejoin==='READY'?item('Raccordement','Réseau vérifié · calcul possible hors connexion si GPS qualifié','ok'):item('Raccordement',rejoin==='PREPARING'?'Préparation en cours · ne pas compter sur le recalcul':'Non préparé · suivre la trace, sans recalcul garanti','warn');
 const gpsRow=gps&&finite(accuracy)&&accuracy>=0&&accuracy<=30?item('GPS','Position récente · précision ± '+Math.round(accuracy)+' m','ok'):item('GPS','Position précise non confirmée','warn');
 const sensor=(label,linked,measured)=>linked?item(label,measured?'Mesure reçue':'Connecté · mesure à confirmer',measured?'ok':'info'):item(label,'Non connecté','warn');
 const voiceRow=!soundReady?item('Son','Son non disponible · écran uniquement','warn'):confirmed&&voiceCount===162&&workouts?item('Son','Antoine confirmé · 162 annonces, fractionnés inclus','ok'):confirmed&&voiceCount===152?item('Son','Antoine confirmé · 152 annonces'+(markers?' · efforts au bip seulement':''),markers?'warn':'ok'):item('Son','Voix non confirmée · bips et écran seulement','warn');
 const shellRow=shell==='VERIFIED'?item('Application','Cache de l’application confirmé · carte et parcours à vérifier séparément','ok'):item('Application','Cache hors connexion non confirmé','warn');
 const rows=[routeRow,rejoinRow,gpsRow,sensor('Polar H10',heartLinked,heartMeasured),sensor('Wahoo',cadenceLinked,cadenceMeasured),voiceRow,shellRow].filter(Boolean);
 return {rows,limits:rows.some(r=>r.state==='warn'),mapCovered:inside};
}
const count=(n)=>Number.isSafeInteger(n)&&n>=0?n:0;
const counters=(source,names)=>Object.fromEntries(names.map(k=>[k,count(source?.[k])]));
export function createFieldEvidence(){
 let active=false,finished=false,prepared=null,counts=null,result=null;
 const navKeys=['requests','ended','errors','cancelled','refused'];
 const sampleKeys=['samples','gps','heart','cadence','moving','onRoute','offRoute','positionUncertain','qualifiedCue','slopeShown','trainingShown','gap'];
 let nav=null;
 function start(state={}){
  if(active||finished)return false;
  prepared={route:state.route===true,mapCovered:state.mapCovered===true,rejoinReady:state.rejoinReady===true,
   voicePack:[152,162].includes(state.voicePack)?state.voicePack:0,antoineConfirmed:state.antoineConfirmed===true,
   workout:state.workout===true,shellVerified:state.shellVerified===true};
  counts=counters(null,sampleKeys);nav=counters(null,navKeys);active=true;return true;
 }
 function observe(v,{navigation=null,slope=false,training=false}={}){
  if(!active)return;
  counts.samples++;
  if(v?.gpsObserved===true)counts.gps++;
  if(finite(v?.heart))counts.heart++;
  if(finite(v?.cadence))counts.cadence++;
  if(v?.gpsObserved===true&&finite(v?.speedKmh)&&v.speedKmh>=3.6)counts.moving++;
  if(prepared.route){if(navigation?.kind==='ON')counts.onRoute++;else if(navigation?.kind==='OFF')counts.offRoute++;else counts.positionUncertain++;if(navigation?.kind==='ON'&&navigation?.cue)counts.qualifiedCue++;}
  if(slope===true)counts.slopeShown++;
  if(training===true)counts.trainingShown++;
 }
 function gap(){if(active)counts.gap++}
 function navRequested(){if(active)nav.requests++}
 function navResult(outcome){if(!active)return;const key=({ended:'ended',error:'errors',cancelled:'cancelled',refused:'refused'})[outcome];if(key)nav[key]++}
 function stop({elapsedMs,rollingMs,hydration,workout,wake,interrupted=false}={}){
  if(!active)return result;active=false;finished=true;
  const seconds=n=>finite(n)&&n>=0?Math.round(n/1000):null;
  result={format:'CycloCoach-field-evidence-v1',version:'RC50',prepared:{...prepared},duration:{elapsedSeconds:seconds(elapsedMs),rollingSeconds:seconds(rollingMs)},samples:{...counts},navigationAudio:{...nav},
   hydration:counters(hydration,['requests','ended','cancelled','errors','skippedUnavailable','skippedInterrupted','skippedExpired']),
   workoutAudio:counters(workout,['requests','ended','beepOnly','errors','cancelled','skipped']),
   screen:counters(wake,['requests','acquired','losses','reacquired','refused','unavailable']),
   interrupted:interrupted===true,physicalAudibilityProven:false,physicalScreenObserved:false};
  return result;
 }
 return {start,observe,gap,navRequested,navResult,stop,result:()=>result};
}
