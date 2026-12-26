import {createBrowserObservations} from './vendor/native-activity/r32an/browser-observations.mjs';
import {createWakeControl} from './vendor/native-activity/r32an/wake-control.mjs';
import {parseGPX,MAX_BYTES,summary} from './vendor/coach-route-weather/legacy/gpx.mjs';
import {createRideView,projectTrace,traceFrame} from './model.mjs';
import {createPairing,OneShotChannel} from './one-shot.mjs';
import {createLocalAudio} from './audio.mjs';
import {elevationProfile,drawElevation} from './profile.mjs';
import {createHydration} from './vendor/coach-route-forecast/session/r32m/hydration.mjs';
const $=id=>document.getElementById(id);
const appScope=()=>isSecureContext&&window.top===window.self&&(location.origin==='https://sancho-svg.github.io'||['localhost','127.0.0.1','[::1]'].includes(location.hostname))&&location.pathname==='/cyclocoach-ai/ride/index.html'&&!location.search&&!location.hash;
const now=()=>Date.now(), visible=()=>!document.hidden;
const pairing=createPairing({bluetooth:navigator.bluetooth,storage:localStorage}),audio=createLocalAudio();
const nav={locks:navigator.locks,geolocation:navigator.geolocation,bluetooth:{getDevices:async()=>pairing.devices()}};
const source=createBrowserObservations({visible,nav,storage:pairing.storage,makeChannel:(k,o)=>new OneShotChannel(k,o)}),model=createRideView();
const hydration=createHydration({play:done=>audio.play(done),stop:()=>audio.stop()});
let phase='setup',busy=true,token=0,timer=null,trace=null,parsed=null,current=null,lastView=null,started=false,stopped=false,readingFile=false;
const wake=createWakeControl({visible,onChange:renderWake});
const fmt=(x,n=0)=>Number.isFinite(x)?x.toLocaleString('fr-FR',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const duration=x=>Number.isFinite(x)?String(Math.floor(x/3600000)).padStart(2,'0')+':'+String(Math.floor(x/60000)%60).padStart(2,'0')+':'+String(Math.floor(x/1000)%60).padStart(2,'0'):'—';
function renderWake(){$('wakeState').textContent='Écran : '+({ACQUIRED:'maintien demandé et accepté',RELEASED:'maintien perdu',REFUSED:'refusé',UNAVAILABLE:'indisponible',REQUESTED:'demande en cours',STOPPED:'arrêté'}[wake.summary().state]??'—')}
function status(t){$('status').textContent=t}
function connectionReady(){const c=source.status().channels;return ['heart','cadence'].every(k=>!pairing.snapshot()[k]||c[k]?.settled)}
function update(){
 const paired=pairing.snapshot();
 const instructions={setup:['Préparer le roulage','Je suis à l’arrêt, Dura éteint.','Tester le son'],sound:['Vérifier le son','', 'Continuer vers les capteurs'],heart:['Préparer le Polar H10','Continuer sans Polar', $('check').checked?'Continuer sans Polar':paired.heart?'Utiliser le Polar associé':'Associer Polar H10'],cadence:['Préparer le Wahoo','Continuer sans Wahoo', $('check').checked?'Continuer sans Wahoo':paired.cadence?'Utiliser le Wahoo associé':'Associer Wahoo cadence'],connect:['Connecter les capteurs','Je suis toujours à l’arrêt, Dura éteint.','Connecter les capteurs et le GPS'],connecting:['Connexion en cours','','Connexion en cours…'],check:['Vérifier les mesures','J’ai vérifié les capteurs et les mesures disponibles.','Confirmer les mesures'],dura:['Préparer le Dura','Dura allumé pour son enregistrement indépendant, je suis toujours à l’arrêt.','Démarrer ma sortie'],riding:['Roulage en cours','','En cours'],stopping:['Arrêt en cours','','Arrêt en cours…'],done:['Bilan descriptif','','Terminé'],blocked:['Roulage indisponible','','Bloqué']};
 const steps={setup:1,sound:2,heart:3,cadence:4,connect:5,connecting:5,check:6,dura:7};$('setupProgress').hidden=!steps[phase];if(steps[phase]){$('stepProgress').value=steps[phase];$('stepText').textContent='Étape '+steps[phase]+' sur 7';}
 const [h,c,b]=instructions[phase];$('heading').textContent=h;$('checkText').textContent=c;$('go').textContent=b;
 $('instruction').textContent=phase==='riding'?'Ne manipule pas le téléphone en roulant. Arrête-toi avant de toucher l’écran.':phase==='setup'?'Choisis éventuellement un GPX. Aucun FIT de ton historique ne sera modifié.':phase==='sound'?'Écoute le bip et le mot Hydratation si une voix française locale est disponible. Ajuste le volume à l’arrêt.':phase==='heart'||phase==='cadence'?'Capteurs réveillés, Dura éteint. Sélection volontaire, aucune association pendant le roulage.':phase==='dura'?'Allume le Dura maintenant. Il doit rester un enregistreur indépendant.':phase==='check'?(connectionReady()?'Les valeurs peuvent attendre une mesure réelle. Une absence reste affichée à —.':'Connexion BLE en cours. Laisse le Dura éteint.'):' ';
 $('routeSetup').hidden=phase!=='setup';$('checkLabel').hidden=!c;$('go').hidden=phase==='riding';
 const required=['setup','connect','check','dura'].includes(phase),can=['setup','sound','heart','cadence','connect','check','dura'].includes(phase);
 $('go').disabled=busy||readingFile||!appScope()||!can||(required&&!$('check').checked)||(phase==='check'&&!connectionReady());
 $('stop').disabled=!['connecting','check','dura','riding'].includes(phase);
 $('check').disabled=busy||!appScope()||!can;
 $('returnHome').hidden=['connecting','check','dura','riding','stopping'].includes(phase)||busy;
 document.body.dataset.riding=String(phase==='riding');
 for(const id of ['gpx','items','zoom']){$(id).disabled=phase!=='setup'||readingFile||busy||(id==='items'&&!parsed)}
}
function transition(next){phase=next;$('check').checked=false;update()}
function routeDraw(v=null){
 const canvas=$('trace');canvas.hidden=!trace;if(!trace){$('mapStatus').textContent='Aucune trace GPX sélectionnée. Carte non préparée.';return}
 // Geometrical trace only; no road network or route following.
 const frame=traceFrame(trace,{width:canvas.width,height:canvas.height,position:v?.position??null,course:v?.course??null,viewWidth:Number($('zoom').value)});
 const ctx=canvas.getContext('2d');if(!ctx||!frame){$('mapStatus').textContent='Affichage de la trace indisponible.';return}
 ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#edf3f3';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.strokeStyle='#136e59';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();for(const [a,b] of frame.lines){ctx.moveTo(...a);ctx.lineTo(...b)}ctx.stroke();
 if(frame.anchor){const [x,y]=frame.anchor;if(Number.isFinite(frame.arrow)){ctx.save();ctx.translate(x,y);ctx.rotate(frame.arrow*Math.PI/180);ctx.fillStyle='#14364d';ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(0,-29);ctx.lineTo(22,22);ctx.lineTo(0,12);ctx.lineTo(-22,22);ctx.closePath();ctx.stroke();ctx.fill();ctx.restore()}else{ctx.fillStyle='#14364d';ctx.beginPath();ctx.arc(x,y,13,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.stroke()}}
 $('mapStatus').textContent=(frame.orientation==='CAP'?'Trace · cap GPS confirmé':frame.anchor?'Trace · nord carte, cap non confirmé':'Trace · aperçu, position absente')+(frame.anchor&&frame.lines.length===0?' · Trace hors de la fenêtre affichée.':'')+' · Aucun guidage actif, pas de fond routier.';
}
function render(v){
 $('cadence').textContent=fmt(v?.cadence);$('heart').textContent=fmt(v?.heart);$('speed').textContent=fmt(v?.speedKmh,1);
 $('gpsState').textContent=v?.gpsObserved?'GPS : mesure récente · précision '+fmt(v.gpsAccuracyM)+' m':'GPS : —';
 const c=source.status().channels;
 $('heartState').textContent='Polar : '+(c.heart?.linked?(Number.isFinite(v?.heart)?'mesure valide':'connecté · attente de mesure'):c.heart?.state??'—');
 $('cadenceState').textContent='Wahoo : '+(c.cadence?.linked?(Number.isFinite(v?.cadence)?'mesure valide':'connecté · attente de pédalage'):c.cadence?.state??'—');
 $('distance').textContent=fmt(v?.distanceM==null?null:v.distanceM/1000,2);$('avg').textContent=fmt(v?.averageKmh,1);
 $('elapsed').textContent=duration(v?.elapsedMs);$('moving').textContent=started?duration(v?.rollingMs):'—';
 routeDraw(v);
}
function tick(){
 if(!visible()||!['check','dura','riding'].includes(phase))return;
 try{
  const {event,course}=source.readWithHeading();current={event,course};const t=now();
  if(phase==='riding'){model.accept(event,course,t);lastView=model.display(t);render(lastView);const g=event.gps;hydration.observe(g.status==='OBSERVED'?{t:g.timestamp,lat:g.lat,lon:g.lon,accuracy:g.accuracyM,speed:g.speedMps}:null,t);hydration.pump(t,{voiceReady:audio.ready(),priorityBusy:false,visible:visible()});const h=hydration.summary();$('hydrationState').textContent=audio.ready()?'Hydratation : '+Math.floor(h.rollingMs/60000)+' min de roulage qualifié · '+h.requests+' rappel(s)':'Hydratation : son indisponible';}
  else{const tmp=createRideView();tmp.start(event.at);tmp.accept(event,course,t);const v=tmp.display(t);render({...v,elapsedMs:null});update()}
 }catch{if(started&&!stopped){hydration.gap();model.gap();lastView=model.display(now());render(lastView)}else render(null)}
}
function loop(){if(timer!==null)clearInterval(timer);timer=setInterval(tick,1000);tick()}
async function stop(why='Arrêt demandé à l’arrêt.'){
 if(['done','blocked','stopping'].includes(phase))return;
 token++;transition('stopping');if(timer!==null)clearInterval(timer);timer=null;
 hydration.end();audio.stop();wake.close();if(started&&!stopped){model.stop(now());stopped=true;lastView=model.display(now());render(lastView)}else render(null);
 status(why+' Attente de la fermeture des connexions.');
 try{await source.stop();if(source.status().state!=='IDLE')throw Error('ARRET');transition('done');status('Sources arrêtées. Aucun FIT de l’historique modifié ; le Dura conserve son enregistrement indépendant.')}
 catch{transition('blocked');status('Arrêt non confirmé. Ne relance pas le banc.')}
}
async function go(){
 if($('go').disabled||!visible())return;
 const g=++token;
 if(phase==='setup'){
  busy=true;update();const armed=await audio.arm();if(g!==token)return;busy=false;
  $('soundState').textContent=armed?(audio.voice()?'Son : bip + voix française locale sélectionnée':'Son : bip disponible · voix française locale non trouvée'):'Son indisponible sur cet appareil';
  if(armed)audio.play(outcome=>{if(outcome==='error')$('soundState').textContent='Son : lecture interrompue ou refusée'});
  transition('sound');
 }else if(phase==='sound'){audio.stop();transition('heart');}
 else if(phase==='heart'||phase==='cadence'){
  const kind=phase,skip=$('check').checked;
  try{if(skip)pairing.skip(kind);else if(!pairing.snapshot()[kind]){busy=true;update();await pairing.choose(kind)}
   if(g!==token||!visible()){busy=false;update();return;}busy=false;status(skip?'Capteur ignoré pour cette sortie.':'Capteur sélectionné.');transition(kind==='heart'?'cadence':'connect');
  }catch{busy=false;status('Association non confirmée. Réessaie ou continue sans ce capteur.');update()}
 }else if(phase==='connect'){
  transition('connecting');status('Connexion unique aux capteurs choisis et démarrage du GPS.');
  try{await source.start({explicit:true,atRest:true});if(g!==token||!visible())return;if(source.status().state!=='READY')throw Error('SOURCE');transition('check');status('Vérifie les données affichées. Dura toujours éteint.');loop()}
  catch{if(g===token)await stop('Connexion refusée ou interrompue.')}
 }else if(phase==='check'){transition('dura');status('Le compteur est indépendant de l’application.')}
 else if(phase==='dura'){
  started=true;model.start(now());transition('riding');wake.riding(true);void wake.arm();status('Roulage et rappel d’hydratation. Arrêt à l’arrêt.');loop();
 }
}
function selectTrace(){
 trace=null;$('gpxPreview').hidden=true;$('elevation').hidden=true;const index=Number($('items').value),item=parsed?.items[index];if(item)try{const s=summary(item);trace=projectTrace(item);$('routeinfo').textContent=(item.type==='trace'?'Trace GPX':'Itinéraire géométrique non routé')+' · '+fmt(s.distanceMetres/1000,2)+' km · '+s.points+' points. Aucun guidage autorisé.';const e=elevationProfile(item);$('gpxPreview').hidden=false;$('gpxLow').textContent=Number.isFinite(e.low)?fmt(e.low)+' m':'—';$('gpxHigh').textContent=Number.isFinite(e.high)?fmt(e.high)+' m':'—';$('gpxCover').textContent=Number.isFinite(e.coverage)?fmt(e.coverage*100)+' %':'—';$('elevation').hidden=!drawElevation($('elevation'),e);$('gpxQualification').textContent=e.paths.length?'Altitudes présentes dans le GPX, non vérifiées. Les lacunes ne sont pas comblées. Ni carte ni guidage routier.':'Altitudes insuffisantes pour une courbe. Ni carte ni guidage routier.';}catch{$('routeinfo').textContent='Trace non exploitable par la projection actuelle. Aucun guidage.'}
 routeDraw(null);
}
$('gpx').addEventListener('change',async()=>{
 if(phase!=='setup'||readingFile)return;const f=$('gpx').files[0];readingFile=true;update();parsed=null;trace=null;$('gpxPreview').hidden=true;$('elevation').hidden=true;$('items').replaceChildren();try{if(!f||f.size>MAX_BYTES)throw Error('GPX');parsed=parseGPX(new Uint8Array(await f.arrayBuffer()));for(const [i,item] of parsed.items.entries()){const o=document.createElement('option');o.value=String(i);o.textContent=item.name||'Trace '+(i+1);$('items').appendChild(o)}selectTrace()}catch{$('routeinfo').textContent='GPX invalide ou non pris en charge.';routeDraw(null)}finally{readingFile=false;update()}
});
$('items').addEventListener('change',selectTrace);$('zoom').addEventListener('change',()=>routeDraw(null));$('check').addEventListener('change',update);$('go').addEventListener('click',go);$('stop').addEventListener('click',()=>{void stop()});
document.addEventListener('visibilitychange',()=>{if(!visible()&&['connecting','check','dura','riding'].includes(phase))void stop('Écran masqué : interruption de sécurité.')});
window.addEventListener('pagehide',()=>{if(['connecting','check','dura','riding'].includes(phase)){hydration.end();audio.stop();wake.close();void source.stop()}});
if(!appScope()){busy=false;transition('blocked');status('Adresse non autorisée. Aucune acquisition.')}else{update();render(null);pairing.load().finally(()=>{busy=false;update()})}
