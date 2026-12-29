import {phaseDuration} from '../structured-workout.mjs';
import {preparation,workoutSoundLabel,createFieldEvidence} from './field-readiness.mjs';
import {renderHeartReference} from './heart-reference.mjs';
import {renderCadenceReference} from './cadence-reference.mjs';
import {sessionTimeline,sessionChartHTML,renderSegmentProgress} from '../session-timeline.mjs';
import {comparisonModel,renderRoutePreview} from './route-preview.mjs';
import {createMapExpansion,mapCanvasSize} from './map-fullscreen.mjs';
import {qualifiedRequest,responseFresh} from './rejoin-engine.mjs';
import {trainingProgress,departureGate,phasePresentation} from './training-progress.mjs';
import {gainFit,terrainPlot} from '../terrain-profile.mjs';
import {routeRequest,ROUTE_REQUEST_KEY} from '../route-coach.mjs';
import {inspectTrainingGPX,importedFit,unpackImportedRoute} from '../gpx-training.mjs';
import {takeDraft,unpackChosenRoute} from '../training-route.mjs';
import {saveTrainingRoute} from '../training-route-store.mjs';
import {createBrowserObservations} from './sensor-observations.mjs';
import {createStationaryGate} from './sensor-stop.mjs';
import {createWakeControl} from './vendor/native-activity/r32an/wake-control.mjs';
import {parseGPX,MAX_BYTES,summary} from './vendor/coach-route-weather/legacy/gpx.mjs';
import {createRideView,projectTrace,traceFrame} from './model.mjs';
import {createPairing,OneShotChannel} from './one-shot.mjs';
import {createLocalAudio,isAntoine,voiceKey} from './audio.mjs';
import {verifyPack,PACK_BYTES,FULL_PACK_BYTES,resolveClip} from './antoine-pack.mjs';
import {findAntoine,saveAntoine} from './antoine-store.mjs';
import {createWorkoutAnnouncer,workoutMarkers} from './workout-announcer.mjs';
import {elevationProfile,drawElevation} from './profile.mjs';
import {buildGradeProfile,confirmedGradePosition,gradeWindow,gradeGraphic,gradeText,gradeBand,GRADE_COLORS,uphillAhead} from './grade-profile.mjs';
import {openRoadMap,drawRoadMap,localMapCoverage,mapMB} from './road-map.mjs';
import {createPositionPreview} from './position-preview.mjs';
import {bindMapPinch,zoomMapFrame,MIN_MAP_WIDTH,MAX_TRACK_WIDTH,createCyclistZoom} from './map-zoom.mjs';
import {loopItem,loopGPX} from './loop-trace.mjs';
import {createFollower} from './follow.mjs';
import {createHydration} from './vendor/coach-route-forecast/session/r32m/hydration.mjs';
const $=id=>document.getElementById(id);
const appScope=()=>isSecureContext&&window.top===window.self&&(location.origin==='https://sancho-svg.github.io'||['localhost','127.0.0.1','[::1]'].includes(location.hostname))&&location.pathname==='/cyclocoach-ai/ride/index.html'&&!location.search&&!location.hash;
const now=()=>Date.now(), visible=()=>!document.hidden;
const pairing=createPairing({bluetooth:navigator.bluetooth,storage:localStorage}),audio=createLocalAudio();
const nav={locks:navigator.locks,geolocation:navigator.geolocation,bluetooth:{getDevices:async()=>pairing.devices()}};
const source=createBrowserObservations({visible,nav,storage:pairing.storage,makeChannel:(k,o)=>new OneShotChannel(k,o)}),model=createRideView();
const stationarity=createStationaryGate(),fieldEvidence=createFieldEvidence();let sensorChoice=null,sensorBusy=false,shellState='UNKNOWN';
const hydration=createHydration({play:done=>audio.play(done),stop:()=>audio.stop('hydration')});
const workoutAudio=createWorkoutAnnouncer({play:(text,done)=>audio.speak(text,done,true,'training'),stop:()=>audio.stop('training')});
let phase='setup',busy=true,token=0,timer=null,trace=null,parsed=null,current=null,lastView=null,started=false,stopped=false,readingFile=false;
let soundResult='idle',testedVoiceKey=null,soundEpoch=0,packLoading=true;
let roadMap=null,mapBusy=false,follower=null,navState=null,previewTimer=null,showWholeTrace=false;
let gradeProfile=null,gradeTrace=null,gradeLast=null,gradeKey='';
let routeWorker=null,routeBusy=false,loopCandidates=[],generatedSelection=null;
let rejoinWorker=null,rejoinReady='IDLE',rejoinPending=null,connector=null,connectorFollower=null,connectorNav=null,rejoinSeq=0,rejoinCooldown=0,rejoinAttempts=0,rejoinNotice=null,incidentAnchor=null,rejoinFailure='';
let trainingDraft=null,trainingStarted=false,trainingSaved=false,trainingSaving=false,loopDeparture=null,importedSelection=null,importedStats=null,coachRequestItem=null;
const gpxWorkout=()=>trainingDraft?.mode==='gpx';
const selectedTrainingRoute=()=>gpxWorkout()?(importedSelection&&trace?.parts?.[0]?.[0]?{points:[trace.parts[0][0]]}:null):generatedSelection?.generated;

const cyclistZoom=createCyclistZoom();
let finishPrompt=false;
let overviewZoom=null,mapFrame=null,drawnView=null,mapPaint=null;
const previewPhase=()=>['setup','sound','heart','cadence','connect'].includes(phase);
const preview=createPositionPreview({geo:navigator.geolocation,now,visible,onChange:previewChanged});
const wake=createWakeControl({visible,onChange:renderWake});
const fmt=(x,n=0)=>Number.isFinite(x)?x.toLocaleString('fr-FR',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const duration=x=>Number.isFinite(x)?String(Math.floor(x/3600000)).padStart(2,'0')+':'+String(Math.floor(x/60000)%60).padStart(2,'0')+':'+String(Math.floor(x/1000)%60).padStart(2,'0'):'—';
function renderWake(){$('wakeState').textContent='Écran : '+({ACQUIRED:'maintien demandé et accepté',RELEASED:'maintien perdu',REFUSED:'refusé',UNAVAILABLE:'indisponible',REQUESTED:'demande en cours',STOPPED:'arrêté'}[wake.summary().state]??'—')}
function status(t){$('status').textContent=t}
function connectionReady(){const c=source.status().channels;return ['heart','cadence'].every(k=>!pairing.snapshot()[k]||c[k]?.settled)}
const sensorKinds={heart:['sensorHeart','sensorHeartStatus','Polar H10'],cadence:['sensorCadence','sensorCadenceStatus','Wahoo cadence']};
const pairingPhase=()=>['setup','heart','cadence'].includes(phase);
function pairingFailure(e){const name=e?.name;return name==='NotFoundError'?'Sélection annulée ou aucun capteur trouvé. Réveille le capteur et réessaie.':name==='NotAllowedError'||name==='SecurityError'?'Autorisation Bluetooth refusée. Vérifie le Bluetooth et les autorisations de Chrome.':name==='NetworkError'||name==='NotSupportedError'?'Bluetooth indisponible ou connexion refusée. Vérifie que le Dura est éteint.':typeof navigator.bluetooth?.requestDevice!=='function'?'Bluetooth non disponible dans ce navigateur. Ouvre CycloCoach dans Chrome sur ton téléphone.':'Association non confirmée. Réessaie à l’arrêt.';}

function sensorMessage(t){$('sensorFeedback').textContent=t;$('sensorFeedback').hidden=!t}
function closeSensorPanel(){sensorChoice=null;$('sensorPanel').hidden=true;$('sensorConfirm').checked=false;$('sensorConnect').disabled=true}
function canSensor(kind){
 if(!appScope()||!visible()||busy||sensorBusy)return false;
 if(pairingPhase())return !readingFile&&!routeBusy&&!trainingSaving;
 const c=source.status();return ['check','dura','riding'].includes(phase)&&c.state==='READY'&&stationarity.allowed(now())&&c.channels[kind]?.available&&!c.channels[kind]?.linked;
}
function renderSensors(){
 const c=source.status().channels,paired=pairing.snapshot();
 for(const [kind,[id,label,name]] of Object.entries(sensorKinds)){
  const s=c[kind],linked=s?.linked===true,pending=s?.pending===true;
  const failed=paired[kind]&&s?.settled===true&&!linked&&['check','dura','riding'].includes(phase);
  const state=linked?(s.valid?'measuring':'connected'):pending?'connecting':failed?'failed':paired[kind]?'associated':'unassociated';
  const text=state==='measuring'?'Connecté · mesure':state==='connected'?'Connecté · attente':state==='connecting'?'Connexion…':state==='failed'?'Associé · non connecté':state==='associated'?'Associé · à connecter':'Non associé';
  const el=$(id);el.dataset.linked=String(linked);el.dataset.sensorState=state;el.disabled=linked||!canSensor(kind);
  if($(label).textContent!==text)$(label).textContent=text;
  el.setAttribute('aria-label',name+' : '+text+(el.disabled?'':pairingPhase()?' — choisir le capteur à l’arrêt':' — connecter à l’arrêt'));
 }
 if(sensorChoice&&!sensorBusy&&!canSensor(sensorChoice))closeSensorPanel();
 if(sensorChoice)$('sensorConnect').disabled=sensorBusy||!$('sensorConfirm').checked||!canSensor(sensorChoice);
}
function openSensorPanel(kind){
 if(!canSensor(kind))return;
 sensorChoice=kind;$('sensorPanel').hidden=false;$('sensorConfirm').checked=false;
 $('sensorTitle').textContent=sensorKinds[kind][2];
 $('sensorHelp').textContent=pairingPhase()?'Choisis ou réassocie ce capteur dans la fenêtre Bluetooth. La connexion réelle sera établie à l’étape 5.':'Reconnecte le capteur déjà associé sans relancer le GPS ni l’autre capteur. Si nécessaire, prépare un nouveau capteur avant le départ.';
 $('sensorConfirmText').textContent=(pairingPhase()||phase==='check')?'Je suis à l’arrêt, Dura éteint.':'Je suis à l’arrêt ; Dura sur ANT+ ou éteint.';
 $('sensorConnect').textContent=pairingPhase()?'Associer':'Connecter';
 sensorMessage('');renderSensors();update();
}
async function connectIcon(){
 const kind=sensorChoice,initial=pairingPhase(),initialPhase=phase,g=token;
 if(!kind||!$('sensorConfirm').checked||!canSensor(kind))return;
 sensorBusy=true;$('sensorConnect').disabled=true;sensorMessage(initial?'Ouverture de la sélection Bluetooth…':'Connexion en cours…');renderSensors();update();
 try{
  if(initial){
   // requestDevice must be invoked straight from the deliberate click.
   await pairing.choose(kind);
   if(g!==token||phase!==initialPhase)return;
   sensorMessage(sensorKinds[kind][2]+' associé · la connexion sera effectuée avant le départ.');
  }else{
   const device=await pairing.restore(kind);
   if(g!==token||!visible()||!stationarity.allowed(now())||!['check','dura','riding'].includes(phase))return;
   if(!device){sensorMessage('Capteur non associé : fais la première association avant le départ.');return}
   source.reconnect(kind,device,{explicit:true,atRest:true});
   sensorMessage(sensorKinds[kind][2]+' : tentative unique. L’icône se colore si la connexion aboutit.');
  }
 }catch(e){sensorMessage(pairingFailure(e))}
 finally{sensorBusy=false;closeSensorPanel();renderSensors();update()}
}

function voiceState(){
 const v=audio.voice();return {voiceCount:isAntoine(v)?v.count:0,workouts:isAntoine(v)&&v.workouts===true,confirmed:soundResult==='heard'&&!!testedVoiceKey&&voiceKey(v)===testedVoiceKey,soundReady:audio.ready()===true};
}
function departureState(){
 const v=drawnView,c=source.status().channels,t=now(),voice=voiceState();
 const gps=v?.gpsObserved===true&&Number.isFinite(v.gpsTimestamp)&&t-v.gpsTimestamp>=0&&t-v.gpsTimestamp<=5000;
 return preparation({traceBounds:trace?.bounds,mapBounds:roadMap?.bbox,cueCount:follower?.cueCount??0,rejoin:rejoinReady,gps,accuracy:v?.gpsAccuracyM,
 heartLinked:c.heart?.linked===true,heartMeasured:Number.isFinite(v?.heart),cadenceLinked:c.cadence?.linked===true,cadenceMeasured:Number.isFinite(v?.cadence),
 ...voice,markers:hasWorkoutVoice(),shell:shellState});
}
let departureKey='';
function renderDeparture(){
 $('preflight').hidden=phase!=='dura';if(phase!=='dura')return null;
 const p=departureState(),key=JSON.stringify(p);
 if(key!==departureKey){departureKey=key;const list=$('preflightRows');list.replaceChildren();
 for(const r of p.rows){const li=document.createElement('li'),label=document.createElement('strong'),text=document.createElement('span');li.dataset.state=r.state;label.textContent=r.label; text.textContent=r.text;li.append(label,text);list.append(li);}
 $('preflightNote').textContent=p.limits?'Certaines fonctions ne sont pas confirmées. Reste à l’arrêt pour vérifier les éléments signalés.':'Les contrôles disponibles sont satisfaisants ; le guidage et l’audibilité réels restent à vérifier en roulant.';}
 return p;
}
async function checkShell(){
 try{
  const c=navigator.serviceWorker?.controller;if(!c)return;
  const channel=new MessageChannel();
  const response=await new Promise(resolve=>{const timer=setTimeout(()=>{channel.port1.close();resolve(null)},1500);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data)};c.postMessage('CCAI-SHELL-REVISION',[channel.port2]);});
  if(response&&typeof response.revision==='string'&&/^[a-f0-9]{64}$/.test(response.revision)&&response.resources===229)shellState='VERIFIED';
 }catch{}finally{if(phase==='dura')update()}
}
const preparationSteps={setup:1,sound:2,heart:3,cadence:4,connect:5,connecting:5,check:6,dura:7};
function actionBlocker(){
 const linked=!!(trainingDraft&&trainingSaved&&selectedTrainingRoute());
 if(!appScope())return 'Adresse non autorisée : ouvre le GPS depuis CycloCoach.';
 if(busy)return 'Attends la fin de la préparation en cours.';
 if(sensorBusy)return 'Sélection ou connexion du capteur en cours.';
 if(sensorChoice)return 'Confirme ou annule la sélection du capteur.';
 if(readingFile)return 'Lecture du GPX en cours.';
 if(mapBusy)return 'Préparation de la carte locale en cours.';
 if(routeBusy)return 'Calcul du parcours en cours.';
 if(trainingSaving)return 'Enregistrement du parcours en cours.';
 if(phase==='connecting')return 'Établissement des connexions Bluetooth et du GPS en cours.';
 if(phase==='stopping')return 'Fermeture de la session en cours.';
 if(!['setup','sound','heart','cadence','connect','check','dura'].includes(phase))return phase==='blocked'?'Préparation interrompue. Reviens à l’accueil.':'';
 if(phase==='setup'&&packLoading)return 'Vérification de la bibliothèque Antoine en cours.';
 if(phase==='setup'&&trainingDraft&&!linked)return 'Choisis et enregistre le parcours de cette séance.';
 if(phase==='sound'&&(packLoading||!['heard','unavailable'].includes(soundResult)))return 'Attends la fin du test sonore ou relance-le à l’arrêt.';
 if(phase==='check'&&!connectionReady())return 'Attends la fin des tentatives de connexion aux capteurs. Dura toujours éteint.';
 if(phase==='dura'&&trainingDraft){
  if(!linked)return 'Le parcours de la séance doit être enregistré.';
  const gate=departureGate(selectedTrainingRoute(),drawnView,now());
  if(gate.state==='FAR')return 'Départ trop éloigné ('+fmt(gate.distanceM)+' m). Rejoins le départ enregistré avant de démarrer la séance.';
  if(gate.state!=='NEAR')return 'Départ non confirmé : attends une position GPS récente et précise (± 30 m maximum).';
 }
 if(['setup','sound','connect','check','dura'].includes(phase)&&!$('check').checked)return 'Coche la confirmation « '+$('checkText').textContent+' » pour continuer.';
 return '';
}
function update(){
 const linked=!!(trainingDraft&&trainingSaved&&selectedTrainingRoute());
 const gate=phase==='dura'&&linked?departureGate(selectedTrainingRoute(),drawnView,now()):null;
 $('departureGate').hidden=!gate;
 if(gate){$('departureGate').dataset.state=gate.state;$('departureGate').textContent=gate.state==='NEAR'?'Départ du parcours confirmé à proximité · '+fmt(gate.distanceM)+' m.':gate.state==='FAR'?'Tu es à '+fmt(gate.distanceM)+' m du départ enregistré. Arrête la préparation avant de rejoindre le départ, ou reviens au coach pour choisir un autre parcours.':'Attends un GPS précis près du départ du parcours (± 30 m maximum).';}
 const paired=pairing.snapshot();
 $('sensorSetup').textContent=pairingPhase()?'Polar H10 : '+(paired.heart?'associé':'à associer')+' · Wahoo : '+(paired.cadence?'associé':'à associer')+'. Connexion réelle à l’étape 5.':'';
 $('sensorSetup').hidden=!pairingPhase();
 const instructions={setup:['Préparer le roulage','Je suis à l’arrêt, Dura éteint.','Tester le son'],sound:['Vérifier la voix Antoine',soundResult==='heard'?'J’ai entendu et reconnu Antoine.':soundResult==='unavailable'?'Je comprends : pas de guidage vocal, écran et bips si disponibles.':'', soundResult==='heard'?'Continuer avec Antoine':soundResult==='unavailable'?'Continuer sans voix':'Attendre le test sonore'],heart:['Préparer le Polar H10','Continuer sans Polar', $('check').checked?'Continuer sans Polar':paired.heart?'Utiliser le Polar associé':'Associer Polar H10'],cadence:['Préparer le Wahoo','Continuer sans Wahoo', $('check').checked?'Continuer sans Wahoo':paired.cadence?'Utiliser le Wahoo associé':'Associer Wahoo cadence'],connect:['Connecter les capteurs','Je suis toujours à l’arrêt, Dura éteint.','Connecter les capteurs et le GPS'],connecting:['Connexion en cours','','Connexion en cours…'],check:['Vérifier les mesures','J’ai vérifié les capteurs et les mesures disponibles.','Confirmer les mesures'],dura:['Préparer le Dura','Dura allumé pour son enregistrement indépendant, je suis toujours à l’arrêt.','Démarrer la sortie'],riding:['Roulage en cours','','En cours'],stopping:['Arrêt en cours','','Arrêt en cours…'],done:['Bilan descriptif','','Terminé'],blocked:['Roulage indisponible','','Bloqué']};
 const steps=preparationSteps;$('setupProgress').hidden=!steps[phase];if(steps[phase]){$('stepProgress').value=steps[phase];$('stepText').textContent='Étape '+steps[phase]+' sur 7';$('stepName').textContent=({setup:'Parcours',sound:'Voix Antoine',heart:'Capteurs',cadence:'Capteurs',connect:'Connexion',connecting:'Connexion',check:'Vérification',dura:'Départ'})[phase]+' · à l’arrêt';}
 const [h,c,b]=instructions[phase];$('heading').textContent=h;$('checkText').textContent=c;$('go').textContent=b;const prep=renderDeparture();if(prep?.limits)$('checkText').textContent='J’ai vérifié les limites de préparation ; Dura allumé, je suis toujours à l’arrêt.';
 $('instruction').textContent=phase==='riding'?'Ne manipule pas le téléphone en roulant. Arrête-toi avant de toucher l’écran.':phase==='setup'?(trainingDraft?(linked?'Parcours enregistré. Tu peux préparer tes capteurs et le guidage.':'Choisis et enregistre le parcours de cette séance, puis prépare le roulage.'):'Propose une boucle ou importe un GPX. Aucun FIT de ton historique ne sera modifié.'):phase==='sound'?'Antoine est lu depuis la bibliothèque préenregistrée. Écoute le test à l’arrêt. Si ce n’est pas sa voix, ne confirme pas. Sans bibliothèque vérifiée, pas de guidage vocal.':phase==='heart'||phase==='cadence'?'Capteurs réveillés, Dura éteint. Pour changer un capteur déjà associé, utilise l’icône Cardio ou Cadence en haut. La connexion réelle aura lieu à l’étape 5.':phase==='dura'?'Allume le Dura maintenant. Il doit rester un enregistreur indépendant.':phase==='check'?(connectionReady()?'Les valeurs peuvent attendre une mesure réelle. Une absence reste affichée à —.':'Connexion BLE en cours. Laisse le Dura éteint.'):' ';
 $('routeSetup').hidden=phase!=='setup';$('checkLabel').hidden=!c;$('go').hidden=phase==='riding';$('fullStartLabel').hidden=phase!=='dura';
 const can=['setup','sound','heart','cadence','connect','check','dura'].includes(phase),why=actionBlocker();
 $('go').disabled=!can||!!why;
 $('actionHint').textContent=why||((phase==='dura')?'Prêt à démarrer : appuie sur Démarrer la sortie.':'');
 $('actionHint').hidden=!$('actionHint').textContent;
 $('actionHint').dataset.state=why?'blocked':'ready';
 $('stop').disabled=!['connecting','check','dura','riding'].includes(phase);$('stop').textContent=phase==='riding'?'Terminer la sortie':'Interrompre à l’arrêt';
 $('check').disabled=busy||!appScope()||!can||(phase==='setup'&&packLoading)||(phase==='sound'&&(packLoading||!['heard','unavailable'].includes(soundResult)));
 $('voicePackPanel').hidden=!['setup','sound'].includes(phase);$('voicePackFile').disabled=packLoading||!['setup','sound'].includes(phase)||soundResult==='testing'||$('check').checked;
 $('retryVoice').hidden=phase!=='sound';$('retryVoice').disabled=phase!=='sound'||soundResult==='testing'||packLoading||busy||$('check').checked;
 $('voiceNotRecognized').hidden=phase!=='sound'||soundResult!=='heard';$('voiceNotRecognized').disabled=phase!=='sound'||soundResult!=='heard'||$('check').checked;
 $('returnHome').hidden=['connecting','check','dura','riding','stopping'].includes(phase)||busy; $('rideImportFit').hidden=!(started&&phase==='done');
 document.body.dataset.riding=String(phase==='riding');
 $('prepareMap').disabled=phase!=='setup'||mapBusy||routeBusy||busy||!!roadMap;
 for(const id of ['gpx','items']){const hidden=!!trainingDraft&&(!gpxWorkout()||trainingSaved);$(id).hidden=hidden;document.querySelector('label[for='+id+']').hidden=hidden;$(id).disabled=phase!=='setup'||hidden||readingFile||routeBusy||trainingSaving||trainingSaved||busy||(id==='items'&&!parsed)}
 const requestOK=phase==='setup'&&!trainingSaved&&!!coachRequestItem;
 $('askRouteCoach').hidden=!requestOK;$('askRouteCoach').disabled=!requestOK||busy||readingFile||mapBusy||trainingSaving||routeBusy;
 updateLoopUI();renderSensors();updateFullscreen();updateActivityControls();
}
function mountMap(){
 const host=$(previewPhase()?'previewMapHost':'rideMapHost');if($('map').parentElement!==host)host.appendChild($('map'));
}
function previewChanged(v){
 if(!previewPhase())return;renderFullMetrics(null);
 const label=$('previewPosition'),state=v.state;label.dataset.state=state;
 const messages={IDLE:'Position non confirmée',SEARCHING:'Recherche de ta position…',FIX:'Position du téléphone · ± '+fmt(v.accuracyM)+' m',DENIED:'Position refusée. Autorise-la dans Chrome ou Android.',TIMEOUT:'Position non obtenue. Réessaie près d’une fenêtre ou dehors.',UNAVAILABLE:'Position indisponible.',IMPRECISE:'Localisation trop imprécise · ± '+fmt(v.accuracyM)+' m',STALE:'Position expirée · nouvelle recherche…',OUTSIDE_PROJECTION:'Position hors zone cartographique.'};
 const msg=messages[state]??messages.IDLE;if(label.textContent!==msg)label.textContent=msg;
 $('gpsRetry').hidden=!['DENIED','TIMEOUT','UNAVAILABLE','IMPRECISE','STALE','OUTSIDE_PROJECTION'].includes(state);
 $('gpsState').textContent=state==='FIX'?'GPS : aperçu · ± '+fmt(v.accuracyM)+' m':'GPS : position non confirmée';
 routeDraw(null);update();
}
function startPreview(){
 if(!appScope()||!previewPhase()||!visible())return;
 preview.start();if(previewTimer===null)previewTimer=setInterval(()=>preview.refresh(),3000);
}
function stopPreview(){
 if(previewTimer!==null){clearInterval(previewTimer);previewTimer=null}
 preview.stop({preserveDenied:true});
}
function transition(next){
 const wasPreview=previewPhase(),keepFull=(phase==='dura'&&next==='riding')||(started&&['stopping','done'].includes(next)&&['riding','stopping'].includes(phase));if(expansion.active()&&!keepFull)expansion.close();gestures.cancel();closeSensorPanel();finishPrompt=false;phase=next;$('check').checked=false;
 if(wasPreview&&!previewPhase())stopPreview();mountMap();update();updateMapControls();renderTraining(drawnView);if(previewPhase())routeDraw(null);
}
function updateRejoinPrep(){
 $('rejoinPrep').hidden=!trace;
 $('rejoinPrep').textContent=!roadMap?'Raccordement : prépare la carte locale.':rejoinReady==='READY'?'Réseau de raccordement vérifié · prêt hors connexion.':rejoinReady==='PREPARING'?'Préparation du réseau de raccordement (0,65 Mo au premier téléchargement)…':rejoinReady==='UNAVAILABLE'?'Raccordement indisponible : suivi du tracé seul. Reviens en ligne pour préparer le réseau.':'Raccordement : réseau non préparé.';
 if(phase==='dura')update();
}
function clearConnector(){connector=null;connectorFollower=null;connectorNav=null;rejoinPending=null;rejoinNotice=null}
function closeRejoin(){clearConnector();incidentAnchor=null;rejoinAttempts=0;rejoinFailure='';rejoinCooldown=0;if(rejoinWorker){rejoinWorker.terminate();rejoinWorker=null}rejoinReady='IDLE';updateRejoinPrep()}
function prepareRejoin(){
 if(!trace||!roadMap||phase!=='setup'||rejoinWorker||typeof Worker!=='function'){updateRejoinPrep();return;}
 try{
  const w=new Worker(new URL('./rejoin-worker.mjs',import.meta.url),{type:'module'});rejoinWorker=w;rejoinReady='PREPARING';updateRejoinPrep();
  w.onmessage=({data:m})=>{
   if(rejoinWorker!==w)return;
   if(m?.kind==='ready'){rejoinReady='READY';updateRejoinPrep();}
   else if(m?.kind==='unavailable'){rejoinReady='UNAVAILABLE';rejoinWorker=null;w.terminate();updateRejoinPrep();}
   else if(m?.kind==='result'&&rejoinPending?.id===m.id){
    const req=rejoinPending.request;rejoinPending=null;
    if(phase!=='riding'||!visible()||navState?.kind!=='OFF'||!responseFresh(req,lastView,now())){rejoinFailure='Position évoluée : nouveau raccordement seulement si le GPS le permet.';return;}
    if(m.status!=='OK'||!Array.isArray(m.points)||m.points.length<2){rejoinFailure='Aucun raccordement qualifié. Arrête-toi pour vérifier la trace.';return;}
    connector=m;connectorFollower=createFollower({parts:[m.points]},roadMap);connectorNav=null;rejoinNotice={text:'Raccordement calculé',expires:now()+10000};rejoinFailure='';routeDraw(lastView);renderNav();
   }
  };
  w.onerror=()=>{if(rejoinWorker===w){w.terminate();rejoinWorker=null;rejoinReady='UNAVAILABLE';clearConnector();rejoinFailure='Calcul indisponible. Arrête-toi pour vérifier la trace.';updateRejoinPrep();}};
  w.postMessage({kind:'prepare'});
 }catch{rejoinReady='UNAVAILABLE';updateRejoinPrep();}
}
function makeFollower(){clearConnector();incidentAnchor=null;rejoinAttempts=0;rejoinFailure='';follower=trace?createFollower(trace,roadMap):null;navState=null;prepareRejoin();renderNav();}
function recovered(n){
 return n?.kind==='ON'&&(!incidentAnchor||n.progress?.part===incidentAnchor.part&&n.progress.s>=incidentAnchor.s-20&&n.progress.s<=incidentAnchor.s+3600);
}
function monitorRejoin(v,t){
 if(recovered(navState)){
  const was=!!(connector||incidentAnchor);
  if(was){clearConnector();incidentAnchor=null;rejoinFailure='';rejoinAttempts=0;rejoinCooldown=0;rejoinNotice={text:'Parcours retrouvé',expires:t+10000}}
  return;
 }
 if(connector){
  connectorNav=connectorFollower?.observe(v)??null;
  if(connectorNav?.kind==='OFF'){clearConnector();rejoinNotice={text:'Attention, écart du raccordement',expires:t+10000};rejoinFailure='Écart du raccordement. Vérifie la trace à l’arrêt.';rejoinCooldown=t+15000;}
  return;
 }
 if(navState?.kind!=='OFF')return;
 incidentAnchor??=follower?.lastConfirmed();
 if(rejoinPending&&t-rejoinPending.request.timestamp>8000){rejoinPending=null;rejoinFailure='Calcul non confirmé.';}
 if(rejoinReady!=='READY'||!incidentAnchor||rejoinPending||t<rejoinCooldown||rejoinAttempts>=3)return;
 const request=qualifiedRequest(v,incidentAnchor,t);if(!request)return;
 const id=++rejoinSeq;rejoinPending={id,request};rejoinAttempts++;rejoinCooldown=t+15000;
 try{rejoinWorker.postMessage({kind:'rejoin',id,request:{...request,parts:trace.parts}})}
 catch{rejoinPending=null;rejoinFailure='Calcul indisponible.';}
}
function takeNavAnnouncement(){
 if(rejoinNotice){const msg=rejoinNotice;rejoinNotice=null;if(now()<=msg.expires&&(msg.text==='Parcours retrouvé'?recovered(navState):msg.text==='Raccordement calculé'?!!connector:navState?.kind==='OFF'))return msg.text;}
 if(connector){const msg=connectorFollower?.takeAnnouncement();return msg?.startsWith('Attention')?'Attention, écart du raccordement':resolveClip(msg,'navigation')?msg:null;}
 if(incidentAnchor&&navState?.kind==='ON'&&!recovered(navState))return null;
 return follower?.takeAnnouncement()??null;
}
function renderGrade(){
 const el=$('rideGrade'),g=gradeTrace===trace?gradeProfile:null,graph=$('gradeGraph');
 el.hidden=!trace; if(!trace){$('gradeClimb').hidden=true;return;}
 $('gradeSource').textContent=g?.source==='IGN'?'· IGN estimé':'· GPX non vérifié';
 const p=confirmedGradePosition({phase,nav:navState,view:drawnView,now:now(),connector,incident:!!incidentAnchor});
 if(p)gradeLast=p;
 const climb=uphillAhead(g,p),climbEl=$('gradeClimb');
 climbEl.hidden=!climb;
 climbEl.dataset.state=climb?(climb.active?'active':'ahead'):'none';
 if(climb){
  const approx=m=>m<10&&m>0?fmt(Math.max(1,Math.round(m)))+' m':m>=1000?fmt(m/1000,1)+' km':fmt(Math.round(m/10)*10)+' m';
  $('gradeClimbMain').textContent=climb.active?'Montée en cours':'Montée à ≈ '+approx(climb.aheadM);
  $('gradeClimbDetails').textContent=(climb.active?'Reste ≈ ':'≈ ')+approx(climb.remainingM)+' · D+ ≈ '+fmt(climb.gainM)+' m';
 }else{$('gradeClimbMain').textContent='';$('gradeClimbDetails').textContent=''}
 const w=gradeWindow(g,p,gradeLast);
 graph.toggleAttribute('hidden',!w);
 el.dataset.position=p&&w?'confirmed':'unconfirmed';
 $('gradeCurrent').textContent=w&&p?gradeText(w.grade):'—';
 $('gradeCurrent').style.color=w&&p&&w.grade!==null?GRADE_COLORS[gradeBand(w.grade)]:'';
 $('gradeState').textContent=!w?'Altitudes insuffisantes':p?'Pente moyenne sur 100 m · estimée':phase==='riding'?'Position sur parcours non confirmée':'Aperçu du parcours · 100 m / portion';
 $('gradeRange').textContent=w?fmt(w.start/1000,1)+'–'+fmt(Math.min(w.end,g.parts[w.part].distance)/1000,1)+' km':'';
 const key=JSON.stringify(w);if(key!==gradeKey){gradeKey=key;graph.innerHTML=gradeGraphic(w)}
}
function renderNav(){
 renderGrade();
 const banner=$('navBanner');banner.hidden=!trace;const n=navState;
 banner.dataset.kind=n?.kind??'WAIT';
 if(!trace)return;
 if(phase!=='riding'){$('navMain').textContent='Suivi du GPX';$('navDetail').textContent=roadMap?(follower?.cueCount??0)+' changement(s) de direction qualifié(s) sur la carte locale':'Suivi géométrique · annonces de direction non préparées';return;}
 if(connector){
  const q=connectorNav;banner.dataset.kind='REJOIN';
  $('navMain').textContent=q?.kind==='ON'&&q.cue?(q.cue.side==='droite'?'↱ ':'↰ ')+q.cue.side.charAt(0).toUpperCase()+q.cue.side.slice(1)+' · '+fmt(q.cue.ahead)+' m':'Raccordement au parcours';
  $('navDetail').textContent=(q?.kind==='ON'?fmt(q.remaining/1000,1)+' km de raccordement restant':'Position ou sens du raccordement à confirmer')+' · trace orange · revêtement non renseigné : '+fmt(100*connector.unknownSurfaceM/connector.distanceM)+' %. Respecte la signalisation.';
  return;
 }
 if(incidentAnchor&&n?.kind==='ON'&&!recovered(n)){banner.dataset.kind='UNCERTAIN';$('navMain').textContent='Reprise du parcours non confirmée';$('navDetail').textContent='Sens ou portion du tracé à vérifier. Arrête-toi si nécessaire.';return;}
 if(rejoinPending){banner.dataset.kind='OFF';$('navMain').textContent='Écart du tracé';$('navDetail').textContent='Recherche locale d’un raccordement en aval…';return;}
 $('navMain').textContent=n?.kind==='OFF'?'Écart du tracé':n?.kind==='ON'&&n.cue?(n.cue.side==='droite'?'↱ ':'↰ ')+n.cue.side.charAt(0).toUpperCase()+n.cue.side.slice(1)+' · '+fmt(n.cue.ahead)+' m':n?.kind==='ON'?'Sur le tracé':'Position ou sens du tracé à confirmer';
 $('navDetail').textContent=n?.kind==='OFF'?(rejoinFailure||(!incidentAnchor?'Position précédente sur le parcours non confirmée. Arrête-toi pour vérifier la trace.':rejoinReady!=='READY'?'Réseau de raccordement non préparé. Arrête-toi pour vérifier la trace.':'Raccordement en attente d’un GPS et d’un cap suffisamment précis. Arrête-toi si nécessaire.')):n?.kind==='ON'?(n.cue?'Changement de direction du GPX · ':'')+fmt(n.remaining/1000,1)+' km sur cette portion': 'Pas de consigne de direction non confirmée.';
}
async function loadMap(download=false){
 if(mapBusy||roadMap||phase!=='setup')return;
 mapBusy=true;update();$('mapPrep').textContent=download?'Téléchargement de la carte locale ('+mapMB+' Mo)…':'Vérification de la carte locale…';
 try{
  roadMap=await openRoadMap({download,progress:(a,b)=>{if(download)$('mapPrep').textContent='Contrôle de la carte : '+a+' / '+b;}});
  $('mapPrep').textContent='Carte locale vérifiée · '+mapMB+' Mo · extrait Calvados / Pays d’Auge.';
  $('prepareMap').textContent='Carte hors connexion préparée';makeFollower();routeDraw(lastView);
 }catch(e){$('mapPrep').textContent=download?'Carte non préparée. Réessaie avec une connexion.':'Carte facultative : téléchargement unique de '+mapMB+' Mo.';}
 finally{mapBusy=false;update();}
}
function routeDraw(v=null){
 const isPreview=previewPhase(),p=isPreview?preview.snapshot():null,centered=isPreview&&!showWholeTrace&&p.position;
 const outside=!!(centered&&roadMap&&localMapCoverage(roadMap,p.position)==='OUTSIDE');
 const position=isPreview?(centered&&!outside?p.position:null):v?.position??null;
 if(!isPreview)cyclistZoom.observe(v,now());
 const sourceTrace=trace,canvas=$('trace');
 $('mapMode').hidden=!isPreview||!trace;$('mapMode').textContent=showWholeTrace?'Recentrer sur moi':'Voir le parcours';
 const show=!!(sourceTrace||position||roadMap);canvas.hidden=!show;
 if(show){const r=canvas.getBoundingClientRect(),size=mapCanvasSize(expansion.active(),r.width,r.height,window.devicePixelRatio);
  if(canvas.width!==size.width||canvas.height!==size.height){gestures.cancel();canvas.width=size.width;canvas.height=size.height;}
 }
 if(!show){mapFrame=null;delete canvas.dataset.camera;updateFullscreen();$('mapControls').hidden=true;$('mapCredit').hidden=true;$('mapStatus').textContent='Le fond de carte local s’affichera après sa préparation.';return}
 // Keep the cyclist above the live panel, without changing scale or orientation.
 const cr=canvas.getBoundingClientRect(),br=$('mapBottom').getBoundingClientRect();
 const anchorYMax=expansion.active()&&position&&cr.height>0?(br.top-cr.top)*canvas.height/cr.height-43:null;
 const frame=traceFrame(sourceTrace,{width:canvas.width,height:canvas.height,position,course:isPreview?null:v?.course??null,viewWidth:cyclistZoom.width(),overviewBounds:roadMap?.bbox??null,overviewCenter:overviewZoom?.center??null,overviewViewWidth:overviewZoom?.width??null,anchorYMax});
 const ctx=canvas.getContext('2d');if(!ctx||!frame){mapFrame=null;delete canvas.dataset.camera;updateFullscreen();$('mapControls').hidden=true;$('mapStatus').textContent='Affichage cartographique indisponible.';return}
 mapFrame=frame;updateFullscreen();canvas.dataset.anchorY=frame.anchor?String(frame.anchor[1]):'';canvas.dataset.viewWidth=String(frame.viewWidth);canvas.dataset.camera=frame.anchor?cyclistZoom.mode():'OVERVIEW';updateMapControls();
 ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#edf1e9';ctx.fillRect(0,0,canvas.width,canvas.height);
 const mapped=drawRoadMap(ctx,roadMap,frame,{width:canvas.width,height:canvas.height});
 ctx.strokeStyle='#fff';ctx.lineWidth=10;ctx.lineCap='round';ctx.beginPath();for(const [a,b] of frame.lines){ctx.moveTo(...a);ctx.lineTo(...b)}ctx.stroke();
 ctx.strokeStyle='#0672cb';ctx.lineWidth=6;ctx.stroke();
 if(phase==='riding'&&connector){ctx.beginPath();for(let i=1;i<connector.points.length;i++){ctx.moveTo(...frame.project(connector.points[i-1]));ctx.lineTo(...frame.project(connector.points[i]));}ctx.strokeStyle='#fff';ctx.lineWidth=12;ctx.stroke();ctx.strokeStyle='#b5631b';ctx.lineWidth=8;ctx.stroke();}
 if(isPreview&&showWholeTrace&&generatedSelection?.generated){const [sx,sy]=frame.project(generatedSelection.generated.points[0]);ctx.beginPath();ctx.arc(sx,sy,10,0,Math.PI*2);ctx.fillStyle='#174e45';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.stroke();}
 if(frame.anchor){const [x,y]=frame.anchor;if(isPreview&&Number.isFinite(p?.accuracyM)){ctx.beginPath();ctx.arc(x,y,Math.max(14,p.accuracyM*frame.scale),0,Math.PI*2);ctx.fillStyle='#267db827';ctx.fill();ctx.strokeStyle='#267db890';ctx.lineWidth=2;ctx.stroke()}
  if(Number.isFinite(frame.arrow)){ctx.beginPath();ctx.arc(x,y,33,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#14364d';ctx.lineWidth=3;ctx.stroke();ctx.save();ctx.translate(x,y);ctx.rotate(frame.arrow*Math.PI/180);ctx.fillStyle='#14364d';ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(0,-29);ctx.lineTo(22,22);ctx.lineTo(0,12);ctx.lineTo(-22,22);ctx.closePath();ctx.stroke();ctx.fill();ctx.restore()}else{ctx.fillStyle='#14364d';ctx.beginPath();ctx.arc(x,y,18,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.stroke()}}
 const coverage=localMapCoverage(roadMap,frame.center,frame.radius);
 const viewLabel=isPreview?(outside?'Position obtenue hors de la carte locale · aperçu':frame.anchor?'Carte centrée sur ta position · nord en haut':showWholeTrace&&trace?'Aperçu du parcours':trace?'Aperçu GPX · position non confirmée':'Aperçu de la zone locale · position non confirmée'):(frame.orientation==='CAP'?'Cap GPS confirmé':frame.anchor?'Nord carte · cap non confirmé':trace?'Aperçu GPX · position absente':'Aperçu de la carte locale');
 $('mapStatus').textContent=viewLabel+' · '+(mapped?(coverage==='EDGE'&&frame.anchor?'Extrait local · bord de zone':'Extrait routier du Calvados'):(roadMap?'Fond routier absent dans cette vue':'Carte non préparée'))+(frame.anchor&&trace&&frame.lines.length===0?' · Trace hors de la fenêtre.':'');
 $('mapCredit').hidden=!mapped;
}
function canZoom(){
 if(!appScope()||!visible()||!mapFrame)return false;
 if(previewPhase()||['check','dura','done'].includes(phase))return true;
 return phase==='riding'&&drawnView?.gpsObserved&&Number.isFinite(drawnView.gpsTimestamp)&&now()-drawnView.gpsTimestamp>=0&&now()-drawnView.gpsTimestamp<=2000&&Number.isFinite(drawnView.speedKmh)&&drawnView.speedKmh<=1;
}
function updateMapControls(){
 const f=mapFrame;$('mapControls').hidden=!f;if(!f)return;
 const allowed=canZoom(),max=f.anchor===null?Math.max(MAX_TRACK_WIDTH,f.fitWidth??0):MAX_TRACK_WIDTH;
 const mode=f.anchor?cyclistZoom.mode():'OVERVIEW';$('mapControls').dataset.camera=mode;
 $('mapScale').textContent=(f.viewWidth>=1000?fmt(f.viewWidth/1000,1)+' km':fmt(f.viewWidth)+' m');
 $('zoomMode').textContent=mode==='AUTO'?'Auto':mode==='MANUAL'?'Manuel':previewPhase()&&showWholeTrace?'Parcours':'Aperçu';
 $('zoomOut').disabled=!allowed||f.viewWidth>=max-.01;$('zoomIn').disabled=!allowed||f.viewWidth<=MIN_MAP_WIDTH+.01;$('zoomReset').disabled=!allowed;$('zoomReset').setAttribute('aria-label','Recentrer sur le cycliste · zoom automatique');
}
function repaintMap(){if(mapPaint===null)mapPaint=requestAnimationFrame(()=>{mapPaint=null;routeDraw(previewPhase()?null:drawnView)})}
function applyMapZoom(z){
 if(!z||!canZoom())return;
 if(z.kind==='tracking')cyclistZoom.manual(z.width);else overviewZoom={center:z.center,width:z.width};
 repaintMap();
}
function zoomStep(ratio){if(!canZoom())return;const f=mapFrame,mid=f.anchor??[f.width/2,f.height/2];applyMapZoom(zoomMapFrame(f,mid,mid,ratio))}
function resetMapZoom(){if(!canZoom())return;gestures.cancel();cyclistZoom.recenter();showWholeTrace=false;overviewZoom=null;repaintMap()}
const gestures=bindMapPinch($('trace'),{enabled:canZoom,getFrame:()=>mapFrame,onZoom:applyMapZoom});
function canExpand(){return !!mapFrame&&appScope()&&visible()&&!busy&&!mapBusy&&!readingFile&&!routeBusy&&!sensorBusy&&!sensorChoice&&(['setup','check','dura','done'].includes(phase)||phase==='riding'&&stationarity.allowed(now()))}
function updateFullscreen(){
 const open=expansion.active(),button=$('mapFullscreen');
 button.disabled=!open&&!canExpand();
 button.setAttribute('aria-pressed',String(open));button.setAttribute('aria-label',open?'Quitter le plein écran carte':'Plein écran carte');
 $('mapFullscreenText').textContent=open?'Quitter':'Plein écran';
}
function renderFullMetrics(v){
 renderCadenceReference($('fullCadenceReference'),v?.cadence);
 $('fullCadence').textContent=fmt(v?.cadence);$('fullHeart').textContent=fmt(v?.heart);$('fullSpeed').textContent=fmt(v?.speedKmh,1);
 $('fullDistance').textContent=fmt(v?.distanceM==null?null:v.distanceM/1000,2)+' km';
 $('fullElapsed').textContent=duration(v?.elapsedMs);
 $('fullGps').textContent=v?.gpsObserved?'GPS ± '+fmt(v.gpsAccuracyM)+' m':previewPhase()&&preview.snapshot()?.state==='FIX'?'GPS ± '+fmt(preview.snapshot().accuracyM)+' m':'GPS : —';
}
const expansion=createMapExpansion($('map'),{onChange(open){
 gestures.cancel();
 if(open){if($('navBanner').parentElement!==$('fullNavSlot')){sensorMessage('');} $('fullNavSlot').appendChild($('navBanner'));$('fullNavSlot').hidden=false;$('fullMetrics').hidden=false;}
 else{$('rideMapHost').before($('navBanner'));$('fullNavSlot').hidden=true;$('fullMetrics').hidden=true;}
 if(!open)finishPrompt=false;updateFullscreen();renderFullMetrics(drawnView);renderNav();renderTraining(drawnView);updateActivityControls();repaintMap();
}});
function canFinishActivity(){
 // Stopping is always available as a safety operation, but normal UI requests
 // explicit confirmation that the cyclist is stopped; a moving qualified fix locks it.
 const v=drawnView,t=now();return phase==='riding'&&visible()&&!(v?.gpsObserved&&Number.isFinite(v.speedKmh)&&Number.isFinite(v.gpsTimestamp)&&t-v.gpsTimestamp>=0&&t-v.gpsTimestamp<=2000&&v.speedKmh>1);
}
function updateActivityControls(){
 const open=expansion.active(),preparing=['setup','sound','heart','cadence','connect','check','dura'].includes(phase),done=started&&phase==='done';
 $('fullActivity').hidden=!open;
 $('fullStartConfirm').hidden=!(open&&phase==='dura');
 $('fullReady').checked=$('check').checked;
 $('fullReadyText').textContent=$('checkText').textContent;
 $('fullReady').disabled=$('check').disabled;
 $('fullStartActivity').textContent=phase==='dura'?'Démarrer la sortie':preparing?'Préparer le départ · '+preparationSteps[phase]+'/7':phase==='riding'?'Sortie démarrée':'Démarrer la sortie';
 const why=actionBlocker();
 // Before step 7 the control simply reveals the preparation, even if a map is loading.
 $('fullStartActivity').disabled=!open||!preparing||!appScope()||sensorBusy||!!sensorChoice||busy||(phase==='dura'&&!!why);
 $('fullFinishActivity').disabled=!open||!canFinishActivity()||finishPrompt;
 if(finishPrompt&&!canFinishActivity()){finishPrompt=false;$('fullFinishRest').checked=false;}
 $('fullFinishConfirm').hidden=!(open&&finishPrompt);
 $('fullConfirmFinish').disabled=!canFinishActivity()||!$('fullFinishRest').checked;
 $('fullImportFit').hidden=!done;
 const text=phase==='stopping'?'Arrêt des connexions…':done?'Enregistre la sortie sur le Dura. Quitte le plein écran pour le bilan technique et l’import FIT.':phase==='riding'?'Sortie démarrée · les mesures et le chrono suivent le roulage observé.':phase==='dura'?(why||'Prêt à démarrer. Les éventuelles limites ont été présentées à l’étape 7.'):preparing?'Étape '+preparationSteps[phase]+'/7 · '+$('heading').textContent+'. Appuie sur Préparer le départ pour continuer.':phase==='connecting'?'Connexion Bluetooth et GPS en cours.':'';
 if($('fullActivityStatus').textContent!==text)$('fullActivityStatus').textContent=text;
 $('fullActivityStatus').dataset.state=phase==='riding'?'started':phase==='dura'&&why?'blocked':'preparation';
}
function fullStartAction(){
 if($('fullStartActivity').disabled||!visible())return;
 if(phase==='dura'){void go();return;}
 // The existing seven-step preparation remains the only way to activate sensors.
 const stage=phase;
 const target=phase==='setup'&&trainingDraft&&!trainingSaved?(gpxWorkout()?(importedSelection?'trainingConfirm':'gpx'):generatedSelection?'trainingConfirm':'trainingChoices'):'checkLabel';
 status('Reprends la préparation : étape '+preparationSteps[phase]+' sur 7.');
 expansion.close();
 // Android may finish leaving native fullscreen after the first animation frame.
 const reveal=()=>{if(phase!==stage||expansion.active()||document.fullscreenElement)return;const node=$(target);if(!node)return;if(target==='checkLabel')node.setAttribute('tabindex','-1');node.scrollIntoView({block:'start'});node.focus({preventScroll:true});};
 if(document.fullscreenElement)document.addEventListener('fullscreenchange',reveal,{once:true});
 requestAnimationFrame(reveal);
 setTimeout(()=>{if(phase===stage&&!expansion.active()&&!document.fullscreenElement){const r=$(target).getBoundingClientRect();if(r.top<0||r.top>innerHeight-60)reveal()}},300);
}
function fullFinishAction(){
 if(!canFinishActivity()||$('fullFinishActivity').disabled)return;
 finishPrompt=true;$('fullFinishRest').checked=false;updateActivityControls();
}
$('fullStartActivity').addEventListener('click',fullStartAction);
$('fullReady').addEventListener('change',()=>{$('check').checked=$('fullReady').checked;update()});
$('fullFinishActivity').addEventListener('click',fullFinishAction);
$('fullFinishRest').addEventListener('change',updateActivityControls);
$('fullCancelFinish').addEventListener('click',()=>{finishPrompt=false;updateActivityControls()});
$('fullConfirmFinish').addEventListener('click',()=>{if(canFinishActivity()&&$('fullFinishRest').checked)void stop('Sortie terminée à l’arrêt.')});
function toggleFullscreen(){if(expansion.active()){expansion.close();return}if(canExpand())expansion.open();}
$('mapFullscreen').addEventListener('click',toggleFullscreen);
window.addEventListener('resize',()=>{if(expansion.active()){gestures.cancel();repaintMap()}});
if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(()=>{if(expansion.active())repaintMap()});observer.observe($('map'));observer.observe($('mapBottom'));}

function voiceLabel(){const v=audio.voice();return isAntoine(v)?'Antoine · '+v.count+' enregistrements vérifiés'+(v.workouts?' (fractionnés inclus)':' (fractionnés : bips uniquement)'):'Bibliothèque Antoine indisponible ou voix désactivée';}
function hasWorkoutVoice(){return !!(trainingDraft&&trainingSaved&&workoutMarkers(trainingDraft.blocks,trainingDraft.session.type).length);}
function pumpRideAudio(view,t){
 workoutAudio.observe(view,t,{visible:visible()});
 // A confirmed navigation manoeuvre may interrupt a lower-priority message.
 // A phase not yet played can wait briefly but is never replayed after its window.
 if(follower&&view?.gpsObserved&&Number.isFinite(view.speedKmh)&&view.speedKmh>=5&&audio.ready()&&audio.voice()&&audio.owner()!=='navigation'){
  const message=takeNavAnnouncement();
  if(message&&resolveClip(message,'navigation')){if(audio.busy())audio.stop();fieldEvidence.navRequested();let settled=false;const accepted=audio.speak(message,outcome=>{settled=true;fieldEvidence.navResult(outcome)},false,'navigation');if(!accepted&&!settled)fieldEvidence.navResult('refused');}
 }
 workoutAudio.pump(t,{ready:audio.ready(),busy:audio.busy(),visible:visible()});
 hydration.pump(t,{voiceReady:audio.ready(),priorityBusy:audio.busy()&&audio.owner()!=='hydration',visible:visible()});
}
function renderTraining(v){
 const linked=!!(trainingDraft&&trainingSaved&&selectedTrainingRoute());
 $('rideTraining').hidden=!linked||!['check','dura','riding','done','stopping'].includes(phase);$('fullTraining').hidden=$('rideTraining').hidden;
 $('targetState').textContent=linked?'Cible de cadence : non activée (pente non qualifiée)':'Cible de séance : non prescrite';
 const p=linked?trainingProgress(trainingDraft.blocks,started?(v?.rollingMs??0):0):null;
 for(const id of ['heartReference','fullHeartReference'])renderHeartReference($(id),v?.heart,p,phase==='riding'&&started&&!stopped);
 if(!linked||!p)return;
 const s=trainingDraft.session;
 $('rideTrainingTitle').textContent=s.type+' · '+s.minutes+' min prévues';
 $('rideTrainingPhase').textContent=p.state==='ACTIVE'?'Phase '+(p.index+1)+' · '+p.name:p.name;
 $('rideTrainingHR').textContent=p.hr?formatRange(p.hr)+' bpm':'—';
 const presentation=phasePresentation(trainingDraft.blocks,p,v,phase,started);
 $('rideTrainingClock').textContent=presentation.clock;
 $('rideTrainingProgress').max=p.totalMs;$('rideTrainingProgress').value=p.elapsedMs;
 const timeline=sessionTimeline(trainingDraft.blocks);
 renderSegmentProgress($('rideTrainingTimeline'),timeline,p.elapsedMs);
 renderSegmentProgress($('fullTrainingTimeline'),timeline,p.elapsedMs);
 for(const id of ['rideTrainingNext','fullTrainingNext']){$(id).textContent=presentation.next;$(id).hidden=!presentation.next}
 $('fullTrainingPhase').textContent=$('rideTrainingPhase').textContent;
 $('fullTrainingClock').textContent=presentation.clock;
 $('fullTrainingTarget').textContent=p.hr?'FC prévue '+$('rideTrainingHR').textContent:'Aucune cible de phase';
 $('rideTrainingInstruction').textContent=presentation.instruction;
 $('fullTrainingInstruction').textContent=presentation.short??presentation.instruction;
 const sound=voiceState(),soundLabel=workoutSoundLabel({markers:hasWorkoutVoice(),ready:sound.soundReady,...sound});
 for(const id of ['rideTrainingStatus','fullTrainingStatus'])$(id).textContent=presentation.status+(soundLabel?' · '+soundLabel:'');
 for(const id of ['rideTraining','fullTraining'])$(id).dataset.phaseKind=presentation.kind;
 $('rideTrainingFoot').textContent='Temps roulant observé ; arrêts et lacunes GPS exclus. '+(p.state==='COMPLETE'?'Ne cherche pas à rattraper un écart.':'Repères de séance, sans correction automatique.');
}
function render(v){
 drawnView=v;
 renderCadenceReference($('cadenceReference'),v?.cadence);
 $('cadence').textContent=fmt(v?.cadence);$('heart').textContent=fmt(v?.heart);$('speed').textContent=fmt(v?.speedKmh,1);
 $('gpsState').textContent=v?.gpsObserved?'GPS : mesure récente · précision '+fmt(v.gpsAccuracyM)+' m':'GPS : —';
 const c=source.status().channels;
 $('heartState').textContent='Polar : '+(c.heart?.linked?(Number.isFinite(v?.heart)?'mesure valide':'connecté · attente de mesure'):c.heart?.state??'—');
 $('cadenceState').textContent='Wahoo : '+(c.cadence?.linked?(Number.isFinite(v?.cadence)?'mesure valide':'connecté · attente de pédalage'):c.cadence?.state??'—');
 $('distance').textContent=fmt(v?.distanceM==null?null:v.distanceM/1000,2);$('avg').textContent=fmt(v?.averageKmh,1);
 $('elapsed').textContent=duration(v?.elapsedMs);$('moving').textContent=started?duration(v?.rollingMs):'—';
 renderNav();renderTraining(v);renderSensors();renderFullMetrics(v);updateActivityControls();routeDraw(v);
}
function tick(){
 if(!visible()||!['check','dura','riding'].includes(phase))return;
 try{
  const {event,course}=source.readWithHeading();current={event,course};const t=now();
  if(!stationarity.observe(event.gps,t)){source.cancelRecovery();if(sensorChoice&&!sensorBusy)closeSensorPanel();}
  if(phase==='riding'){model.accept(event,course,t);lastView=model.display(t);navState=follower?.observe(lastView)??null;monitorRejoin(lastView,t);render(lastView);fieldEvidence.observe(lastView,{navigation:navState,slope:$('rideGrade').dataset.position==='confirmed'&&$('gradeCurrent').textContent!=='—',training:!$('rideTraining').hidden});const g=event.gps;hydration.observe(g.status==='OBSERVED'?{t:g.timestamp,lat:g.lat,lon:g.lon,accuracy:g.accuracyM,speed:g.speedMps}:null,t);pumpRideAudio(lastView,t);const h=hydration.summary();$('soundState').textContent=isAntoine(audio.voice())?audio.voice().workouts?'Antoine : navigation, hydratation et fractionnés':'Antoine : navigation et hydratation · fractionnés : bips':'Antoine indisponible ou désactivé · guidage visuel et bips';$('hydrationState').textContent=audio.ready()?'Hydratation : '+Math.floor(h.rollingMs/60000)+' min de roulage qualifié · '+h.requests+' rappel(s)':'Hydratation : son indisponible';}
  else{const tmp=createRideView();tmp.start(event.at);tmp.accept(event,course,t);const v=tmp.display(t);render({...v,elapsedMs:null});update()}
 }catch{stationarity.clear();source.cancelRecovery();closeSensorPanel();if(started&&!stopped){fieldEvidence.gap();workoutAudio.gap();hydration.gap();model.gap();follower?.reset();clearConnector();incidentAnchor=null;navState=null;lastView=model.display(now());render(lastView)}else render(null)}
}
function loop(){if(timer!==null)clearInterval(timer);timer=setInterval(tick,1000);tick()}
function renderFieldReport(){
 const r=fieldEvidence.result();$('fieldReport').hidden=!r||phase!=='done';if(!r)return;
 const q=r.samples,n=q.samples,nav=r.navigationAudio,w=r.workoutAudio;const percent=x=>n?Math.round(100*x/n)+' %':'non mesuré';
 const voiceCount=nav.ended+w.ended-w.beepOnly;
 $('fieldReportText').textContent=n?'Sur '+n+' lectures : GPS '+percent(q.gps)+' · FC '+percent(q.heart)+' · cadence '+percent(q.cadence)+'. '+Math.max(0,voiceCount)+' lecture(s) vocale(s) de direction ou d’effort terminée(s) côté application.':'Aucune lecture de roulage recueillie.';
 $('fieldReportDownload').disabled=!r;
}
$('fieldReportDownload').addEventListener('click',()=>{const r=fieldEvidence.result();if(!r||phase!=='done')return;const u=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='CycloCoach-bilan-technique-RC56.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);});
async function stop(why='Arrêt demandé à l’arrêt.'){
 if(['done','blocked','stopping'].includes(phase))return;
 token++;transition('stopping');if(timer!==null)clearInterval(timer);timer=null;
 workoutAudio.end();hydration.end();audio.stop();wake.close();follower?.reset();closeRejoin();navState=null;if(started&&!stopped){model.stop(now());stopped=true;lastView=model.display(now());render(lastView)}else render(null);
 if(started)fieldEvidence.stop({elapsedMs:lastView?.elapsedMs,rollingMs:lastView?.rollingMs,hydration:hydration.summary(),workout:workoutAudio.summary(),wake:wake.summary(),interrupted:!why.startsWith('Sortie terminée')&&!why.startsWith('Arrêt demandé')});
 status(why+' Attente de la fermeture des connexions.');
 try{await source.stop();if(source.status().state!=='IDLE')throw Error('ARRET');transition('done');renderFieldReport();status(started?'Sortie terminée. Termine et enregistre la sortie sur le Dura, puis importe son FIT.':'Préparation interrompue. Aucun FIT de l’historique modifié.');updateActivityControls()}
 catch{transition('blocked');status('Arrêt non confirmé. Ne relance pas le banc.')}
}
async function runSoundTest(){
 if(phase!=='sound'||soundResult==='testing'||packLoading||!visible())return;
 const attempt=++soundEpoch;soundResult='testing';testedVoiceKey=null;$('check').checked=false;audio.enableVoice(true);update();
 const armed=await audio.arm();if(phase!=='sound'||!visible()||soundResult!=='testing'||soundEpoch!==attempt)return;
 $('soundState').textContent=armed?'Test du bip et de la voix · '+voiceLabel():'Son indisponible sur cet appareil';
 function finish(outcome,meta){
  if(phase!=='sound'||soundResult!=='testing'||soundEpoch!==attempt)return;
  testedVoiceKey=outcome==='ended'&&!meta?.beepOnly&&meta?.voiceKey&&meta.voiceKey===voiceKey(audio.voice())?meta.voiceKey:null;
  soundResult=testedVoiceKey?'heard':'unavailable';
  $('soundState').textContent=soundResult==='heard'?'Enregistrement original : '+meta.voiceName+' · confirme uniquement si tu as reconnu Antoine.':'Antoine non confirmé. Aucune autre voix ne sera utilisée ; navigation visuelle, rappels sonores si le bip fonctionne.';
  $('check').checked=false;update();
 }
 function afterHydration(outcome,meta){
  if(outcome==='ended'&&!meta?.beepOnly&&audio.voice()?.workouts&&phase==='sound'&&soundEpoch===attempt){
   $('soundState').textContent='Test à l’arrêt : exemple de début de fractionné.';
   if(!audio.speak('Attention, début du fractionné.',finish,false,'test'))finish('error');
  }else finish(outcome,meta);
 }
 if(!armed||!audio.speak('Hydratation',afterHydration,true,'test'))finish('error');
}
$('retryVoice').addEventListener('click',()=>void runSoundTest());
$('voiceNotRecognized').addEventListener('click',()=>{if(phase==='sound'&&soundResult==='heard'){soundResult='unavailable';audio.enableVoice(false);$('check').checked=false;$('soundState').textContent='Antoine non reconnu : voix désactivée. Relance le test ou continue sans voix.';update();}});
async function go(){
 if(!visible())return;
 const why=actionBlocker();if($('go').disabled||why){if(why)status(why);update();return}
 const g=++token;
 if(phase==='setup'){
  transition('sound');void runSoundTest();
 }else if(phase==='sound'){
  if(!$('check').checked||!['heard','unavailable'].includes(soundResult))return;
  const confirmed=soundResult==='heard'&&audio.pinVoice(testedVoiceKey);if(soundResult==='heard'&&!confirmed){soundResult='unavailable';testedVoiceKey=null;$('check').checked=false;$('soundState').textContent='La voix testée a changé ou disparu. Relance le test ou confirme le mode sans voix.';update();return}if(!confirmed)audio.enableVoice(false);audio.stop();
  if(!confirmed)$('soundState').textContent='Voix désactivée pour cette sortie · guidage visuel et bips disponibles selon appareil.';
  else $('soundState').textContent='Voix Antoine reconnue lors du test pré-départ.';
  transition('heart');
 }
 else if(phase==='heart'||phase==='cadence'){
  const kind=phase,skip=$('check').checked;
  try{if(skip)pairing.skip(kind);else if(!pairing.snapshot()[kind]){busy=true;status('Ouverture de la sélection Bluetooth…');update();await pairing.choose(kind)}
   if(g!==token||!visible()){busy=false;if(g===token)status('Capteur sélectionné. Reviens à cette étape et confirme la sélection.');update();return;}busy=false;status(skip?'Capteur ignoré pour cette sortie.':'Capteur sélectionné.');transition(kind==='heart'?'cadence':'connect');
  }catch(e){busy=false;status(pairingFailure(e));update()}
 }else if(phase==='connect'){
  transition('connecting');status('Connexion unique aux capteurs choisis et démarrage du GPS.');
  try{await source.start({explicit:true,atRest:true});if(g!==token||!visible())return;if(source.status().state!=='READY')throw Error('SOURCE');transition('check');status('Vérifie les données affichées. Dura toujours éteint.');loop()}
  catch{if(g===token)await stop('Connexion refusée ou interrompue.')}
 }else if(phase==='check'){transition('dura');status('Le compteur est indépendant de l’application.')}
 else if(phase==='dura'){

  const prep=departureState(),vs=voiceState();fieldEvidence.start({route:!!trace,mapCovered:prep.mapCovered,rejoinReady:rejoinReady==='READY',voicePack:vs.voiceCount,antoineConfirmed:vs.confirmed,workout:hasWorkoutVoice(),shellVerified:shellState==='VERIFIED'});
  started=true;if(trainingDraft&&trainingSaved&&selectedTrainingRoute())workoutAudio.start(trainingDraft.blocks,trainingDraft.session.type);cyclistZoom.start();overviewZoom=null;showWholeTrace=false;model.start(now());transition('riding');wake.riding(true);void wake.arm();status(trainingDraft&&trainingSaved?'Roulage · parcours et repères de séance affichés. Hydratation active selon GPS. Arrêt à l’arrêt.':'Roulage, suivi GPX si sélectionné et hydratation. Arrêt à l’arrêt.');loop();if($('fullStart').checked&&mapFrame&&appScope()&&visible()&&!expansion.active())expansion.open();
 }
}
function selectTrace(){
 generatedSelection=null;importedSelection=null;importedStats=null;coachRequestItem=null;$('importSafety').checked=false;$('profileTitle').textContent='Profil altimétrique du GPX';$('terrainStats').hidden=true;showWholeTrace=false;overviewZoom=null;trace=null;follower=null;navState=null;$('gpxPreview').hidden=true;$('elevation').hidden=true;const index=Number($('items').value),item=parsed?.items[index];if(item)try{generatedSelection=item.generated?item:null;const s=summary(item);trace=projectTrace(item);$('routeinfo').textContent=(item.type==='trace'?'Trace GPX':'Itinéraire géométrique non routé')+' · '+fmt(s.distanceMetres/1000,2)+' km · '+s.points+' points. Suivi du tracé original ; raccordement local si qualifié.';const e=elevationProfile(item);$('gpxPreview').hidden=false;$('gpxLow').textContent=Number.isFinite(e.low)?fmt(e.low)+' m':'—';$('gpxHigh').textContent=Number.isFinite(e.high)?fmt(e.high)+' m':'—';$('gpxCover').textContent=Number.isFinite(e.coverage)?fmt(e.coverage*100)+' %':'—';$('elevation').hidden=!drawElevation($('elevation'),e);$('gpxQualification').textContent=e.paths.length?'Altitudes présentes dans le GPX, non vérifiées. Les lacunes ne sont pas comblées. Le tracé original est conservé.':'Altitudes insuffisantes pour une courbe. Le tracé original est conservé.';}catch{$('routeinfo').textContent='Trace non exploitable par la projection actuelle.'}
 if(generatedSelection){
  showWholeTrace=true;const r=generatedSelection.generated;$('routeinfo').textContent=loopDescription(r)+' · départ sur la route à '+fmt(r.startOffsetM)+' m du GPS lors du calcul. Raccordement possible en cours de roulage, si qualifié.';
  $('profileTitle').textContent='Profil altimétrique estimé · IGN';
  if(r.terrain){const e=terrainPlot(r.terrain);$('gpxPreview').hidden=false;$('gpxLow').textContent=Number.isFinite(e.low)?fmt(e.low)+' m':'—';$('gpxHigh').textContent=Number.isFinite(e.high)?fmt(e.high)+' m':'—';$('gpxCover').textContent=coverageLabel(r.terrain);$('elevation').hidden=!drawElevation($('elevation'),e);
   $('terrainStats').hidden=false;$('terrainGain').textContent=altitudeLine(r)+(trainingDraft?' · '+fitLabel(r):'');
   const bands=$('terrainBands');bands.replaceChildren();const names=['Descente','0 %','1–2 %','3–4 %','5–6 %','7–8 %','9–10 %','11 % et +'];
   for(const [i,n] of names.entries())if(r.terrain.bandsM[i]>0){const row=document.createElement('div'),lab=document.createElement('small'),bar=document.createElement('progress'),value=document.createElement('small');lab.textContent=n;bar.max=r.distanceM;bar.value=r.terrain.bandsM[i];value.textContent=fmt(r.terrain.bandsM[i]/1000,1)+' km';row.append(lab,bar,value);bands.append(row)}
   if(!bands.children.length)bands.textContent='Pentes moyennes non estimables.';
   $('gpxQualification').textContent='Terrain IGN, pas la hauteur réelle de la chaussée. D+ sur les portions renseignées (pas de 50 m) et pentes moyennes sur 100 m. Les lacunes sont laissées vides ; aucune valeur de pente en temps réel n’en est déduite.';
  }else{$('gpxQualification').textContent='Modèle de terrain indisponible. Recalcule avec une connexion pour préparer l’altitude locale.';}
 }
 if(trace&&item&&!generatedSelection)try{inspectTrainingGPX(item);coachRequestItem=item}catch{}
 if(gpxWorkout()&&trace&&item&&!generatedSelection){
  try{importedStats=importedFit(item,trainingDraft);importedSelection=item;showWholeTrace=true;}catch(e){$('importFit').textContent=String(e?.message??e);}
 }
 gradeProfile=null;gradeTrace=trace;gradeLast=null;gradeKey='';
 if(trace&&item)try{gradeProfile=buildGradeProfile(item,trace)}catch{}
 updateLoopUI();makeFollower();routeDraw(null);
}

function qualifiedDeparture(){
 const p=preview.snapshot(),age=now()-p.timestamp;
 return p.state==='FIX'&&p.position&&Number.isFinite(p.accuracyM)&&p.accuracyM<=30&&Number.isFinite(p.timestamp)&&age>=-1000&&age<=30000&&roadMap&&localMapCoverage(roadMap,p.position)==='REGION';
}
function coverageLabel(p){return fmt(Math.floor(p.coverage*1000+1e-8)/10,1)+' %'}
function altitudeLine(r){
 const p=r?.terrain;if(!p||!Number.isFinite(p.gainM))return 'D+ non estimable';
 return 'D+ '+(p.coverage>=.999999?'estimé':'partiel')+' ≈ '+fmt(p.gainM)+' m · couverture '+coverageLabel(p);
}
function fitLabel(r){
 const p=r.terrain,range=trainingDraft?.session.gain;
 if(!p||!Number.isFinite(p.gainM))return 'Terrain non renseigné';
 if(!range)return p.coverage>=.999999?'Estimation IGN non mesurée':'Estimation partielle : lacunes non comblées';
 const fit=gainFit(p,range);
 if(fit==='IN')return 'D+ estimé dans la plage du coach';
 if(fit==='OUT')return 'D+ estimé hors de la plage du coach';
 if(p.gainM>range[1])return 'D+ partiel déjà au-dessus de la cible';
 if(p.gainM>=range[0]&&p.coverage>=.95)return 'D+ partiel proche de la cible · non confirmé';
 return 'D+ partiel · compatibilité non confirmée';
}
function loopDescription(r){return '≈ '+fmt(r.distanceM/1000,1)+' km · '+altitudeLine(r)+' · revêtement non renseigné : '+fmt(100*r.unknownSurfaceM/r.distanceM)+' % · routes principales : '+fmt(100*r.primaryM/r.distanceM)+' %'}
function formatRange(r){return Array.isArray(r)?r.map(x=>fmt(x)).join('–'):'non estimable'}
function showTrainingContext(){
 const d=trainingDraft;if(!d)return;
 const s=d.session;$('trainingContext').hidden=false;$('trainingConfirm').hidden=false;
 $('loopPrep').hidden=gpxWorkout();if(gpxWorkout())document.querySelector('label[for=gpx]').textContent='Importer le GPX de cette séance';
 $('trainingTitle').textContent=s.type.charAt(0).toUpperCase()+s.type.slice(1)+' · '+s.day.split('-').reverse().join('/');
 $('trainingSummary').textContent=s.minutes+' min · '+formatRange(s.km)+' km · FC du bloc principal '+formatRange(s.hr)+' bpm';
 $('terrainWarning').textContent='D+ cible : '+formatRange(s.gain)+' m ; dénivelé estimé à partir du MNT IGN, pas une mesure de chaussée. Les lacunes sont exclues. '+(s.type==='récupération'?'Vérifie que le terrain est facile.':s.type==='expérimentation'?'La pente du protocole doit être vérifiée séparément.':'Vérifie le terrain avant de partir.')+' Séance à réévaluer le jour même.';
 if(gpxWorkout())$('terrainWarning').textContent='Choisis une trace continue dans la distance prévue. D+ cible : '+formatRange(s.gain)+' m. Altitudes GPX indicatives ; ni revêtement ni sécurité des efforts ne sont certifiés. Séance à réévaluer le jour même.';
 const list=$('trainingPhases');list.innerHTML=sessionChartHTML(sessionTimeline(d.blocks));for(const b of d.blocks){const p=document.createElement('p');p.textContent=b.name+' · '+phaseDuration(b)+' · '+formatRange(b.hr)+' bpm. '+b.instruction;list.appendChild(p)}
 $('loopDistanceLabel').textContent='Distance prescrite : '+formatRange(d.range)+' km';$('loopDistance').value=String((d.range[0]+d.range[1])/2);$('loopDistance').hidden=true;
 $('generateLoops').textContent='Rechercher les boucles de cette séance';$('downloadLoop').textContent='Télécharger le GPX sélectionné';
 if(d.preparedRoute&&!d.saved){const item=unpackImportedRoute(d.preparedRoute).item;showLoopItem(item);$('trainingSaved').textContent='Parcours préparé par le coach : vérifie-le puis enregistre la prescription.';}
 if(d.saved){trainingSaved=true;$('trainingSaved').textContent='Prescription et parcours déjà enregistrés. Le tracé d’origine est conservé ; vérifie les conditions le jour du départ.';$('saveTrainingRoute').hidden=true;$('generateLoops').hidden=true;const item=gpxWorkout()?unpackImportedRoute(s.chosenRoute).item:loopItem(unpackChosenRoute(s.chosenRoute),0);showLoopItem(item);}
}
function departureStillNear(){const p=preview.snapshot().position;return !!(loopDeparture&&p&&Math.hypot(p[0]-loopDeparture[0],p[1]-loopDeparture[1])<=100)}
function renderTrainingChoices(){
 const el=$('trainingChoices');el.replaceChildren();el.hidden=!trainingDraft||!loopCandidates.length;
 if(!trainingDraft)return;
 const model=comparisonModel(loopCandidates);
 for(const [i,r] of loopCandidates.entries()){
  const card=document.createElement('article');card.className='training-option';card.dataset.selected=String(generatedSelection?.generated===r);
  const title=document.createElement('strong');title.textContent='Boucle '+(i+1)+' · '+fmt(r.distanceM/1000,1)+' km';card.append(title);
  const relief=document.createElement('p');relief.className='terrain-option-alt';relief.textContent=altitudeLine(r);card.append(relief);
  card.append(renderRoutePreview(model.cards[i],model));
  const fit=document.createElement('small');fit.className='terrain-fit';fit.dataset.fit=gainFit(r.terrain,trainingDraft?.session.gain);fit.textContent=fitLabel(r);card.append(fit);
  if(r.terrain?.knownM>0){const st=document.createElement('small');st.textContent='Pentes moyennes sur 100 m : '+(r.terrain.steepM?fmt(r.terrain.steepM/1000,1)+' km estimés à 7 % et +':'aucune portion renseignée à 7 % et +');card.append(st);}
  const familiarity=document.createElement('small');familiarity.className='history-fit';familiarity.textContent=r.familiarity?fmt(r.familiarity.nearFraction*100)+' % du parcours proche des traces FIT exploitables':'Familiarité non estimable à partir des traces disponibles';card.append(familiarity);
  const a=document.createElement('small');a.textContent='Distance dans la plage prévue · départ à '+fmt(r.startOffsetM)+' m du GPS.';card.append(a);
  const b=document.createElement('small');b.textContent='Revêtement non renseigné : '+fmt(100*r.unknownSurfaceM/r.distanceM)+' % · routes principales : '+fmt(100*r.primaryM/r.distanceM)+' %';card.append(b);
  const button=document.createElement('button');button.type='button';button.textContent=generatedSelection?.generated===r?'Parcours choisi':'Choisir et afficher';button.disabled=trainingSaving||trainingSaved||routeBusy||!departureStillNear();button.addEventListener('click',()=>{$('loopChoices').value=String(i);useLoop()});card.append(button);el.append(card);
 }
}
function updateLoopUI(){
 const active=phase==='setup'&&!busy&&!readingFile&&!mapBusy&&appScope(),distance=Number($('loopDistance').value);
 if(gpxWorkout()){
  $('generateLoops').disabled=true;$('useLoop').disabled=true;$('reviewTraining').hidden=true;$('downloadLoop').hidden=true;
  $('trainingSelection').textContent=importedSelection?'GPX associé · '+fmt(importedStats.distanceM/1000,1)+' km':'Choisis une trace GPX pour cette séance';
  $('importFit').hidden=false;$('importSafetyLabel').hidden=!importedSelection||trainingSaved;
  $('importSafety').disabled=!active||trainingSaving||trainingSaved;
  $('saveTrainingRoute').hidden=trainingSaved;
  $('saveTrainingRoute').disabled=!active||trainingSaving||trainingSaved||!importedSelection||!$('importSafety').checked;
  if(importedStats){const x=importedStats,g=x.gainM===null?'D+ non estimable':'D+ brut '+fmt(x.gainM)+' m · couverture '+fmt(x.coverage*100)+' %';
   const verdict={inconnu:'D+ incomplet : vérifie que le terrain convient.',indicatif:'Altitude indicative uniquement.',compatible:'D+ indicatif dans la plage.',élevé:'D+ indicatif au-dessus : privilégie un parcours plus facile ou reviens au coach.',faible:'D+ indicatif inférieur : vérifie l’objectif de la séance.'}[x.gainStatus];
   $('importFit').textContent='Distance dans la plage prescrite · '+g+'. '+verdict+' Les altitudes fournies peuvent être bruitées.';
  }else if(!parsed)$('importFit').textContent='Importe une trace GPX continue, puis vérifie la compatibilité.';
  return;
 }
 const qualified=qualifiedDeparture(),ok=Number.isFinite(distance)&&distance>=10&&distance<=100;
 $('generateLoops').disabled=!active||routeBusy||trainingSaving||trainingSaved||!qualified||!ok||typeof Worker!=='function';
 $('loopDistance').disabled=!active||routeBusy||!!trainingDraft;$('cancelLoops').hidden=!routeBusy;
 $('useLoop').disabled=!active||routeBusy||trainingSaving||trainingSaved||!loopCandidates.length||!!trainingDraft&&!departureStillNear();$('loopChoices').disabled=!active||routeBusy||trainingSaving||trainingSaved;
 $('downloadLoop').hidden=!generatedSelection;$('downloadLoop').disabled=!active||routeBusy||trainingSaving;
 $('trainingSelection').textContent=generatedSelection?'Boucle sélectionnée · '+fmt(generatedSelection.generated.distanceM/1000,1)+' km':'Choisis une boucle pour cette séance';
 $('reviewTraining').hidden=!trainingDraft||!active||!generatedSelection||trainingSaved;
 $('saveTrainingRoute').hidden=trainingSaved;
 $('saveTrainingRoute').disabled=!trainingDraft||!active||routeBusy||trainingSaving||trainingSaved||!generatedSelection||!loopCandidates.includes(generatedSelection.generated)||!departureStillNear();
 for(const button of $('trainingChoices').querySelectorAll('button'))button.disabled=!active||routeBusy||trainingSaving||trainingSaved||!departureStillNear();
 if(trainingDraft&&!trainingSaved&&!routeBusy&&loopCandidates.length&&!departureStillNear())$('loopStatus').textContent='Position différente du départ calculé ou GPS indisponible. Recherche de nouveau les boucles depuis ta position.';
 if(!routeBusy&&!loopCandidates.length&&!trainingSaved&&$('loopStatus').dataset.result!=='1'){
  const p=preview.snapshot();
  $('loopStatus').textContent=!roadMap?'Prépare d’abord la carte locale.':p.state==='FIX'&&p.position&&localMapCoverage(roadMap,p.position)==='OUTSIDE'?'Position hors de la zone pilote. Aucun parcours inventé.':!qualified?'Attends une position GPS précise (± 30 m maximum).':!ok?'Choisis une distance entre 10 et 100 km.':trainingDraft?'Position confirmée. Recherche des boucles de la séance…':'Position confirmée. Tu peux demander des boucles.';
 }
 // The user explicitly requested routes from the prescription screen. Start once the local GPS and map are ready.
 if(trainingDraft&&!trainingDraft.saved&&!trainingStarted&&!trainingSaved&&!$('generateLoops').disabled&&visible()){
  trainingStarted=true;queueMicrotask(()=>{if(!$('generateLoops').disabled&&visible())requestLoops();else trainingStarted=false});
 }
}
async function saveSelectedTraining(){
 if($('saveTrainingRoute').disabled||!visible())return;
 trainingSaving=true;update();$('trainingSaved').textContent='Enregistrement local de la prescription et du parcours…';
 try{
  const saved=await saveTrainingRoute(trainingDraft,gpxWorkout()?importedSelection:generatedSelection.generated);
  if(!saved)throw Error('Enregistrement non confirmé.');
  trainingSaved=true;$('trainingSaved').textContent='Séance et parcours enregistrés. Tu peux poursuivre vers le test du son, ou les retrouver dans ton tableau de bord et Coach → Prescriptions.';$('saveTrainingRoute').textContent='Séance et parcours enregistrés';$('generateLoops').hidden=true;
 }catch(e){$('trainingSaved').textContent='Enregistrement interrompu : '+String(e?.message??e);}
 finally{trainingSaving=false;update();renderTrainingChoices();if(trainingSaved)$('checkLabel').scrollIntoView({block:'center'});}
}
function finishLoops(message){
 if(routeWorker){routeWorker.terminate();routeWorker=null}routeBusy=false;
 $('loopStatus').dataset.result='1';$('loopStatus').textContent=message;update();
}
function requestLoops(){
 if($('generateLoops').disabled||!visible()||!qualifiedDeparture())return;
 trainingStarted=true;$('historyStatus').hidden=true;loopCandidates=[];if(trainingDraft&&!trainingSaved&&generatedSelection){generatedSelection=null;parsed=null;trace=null;follower=null;navState=null;showWholeTrace=false;overviewZoom=null;$('items').replaceChildren();$('gpxPreview').hidden=true;$('routeinfo').textContent='Choisis une nouvelle boucle.';renderNav();updateRejoinPrep();routeDraw(null)}$('loopChoices').replaceChildren();$('loopOptions').hidden=true;renderTrainingChoices();$('loopStatus').dataset.result='0';routeBusy=true;update();
 $('loopStatus').textContent='Préparation du réseau routier…';
 try{
  const w=new Worker(new URL('./loop-worker.mjs',import.meta.url),{type:'module'});routeWorker=w;
  w.onmessage=e=>{
   if(routeWorker!==w||!routeBusy||phase!=='setup'||!visible())return;
   const m=e.data;
   if(m?.kind==='progress')$('loopStatus').textContent='Réseau vérifié : '+m.a+' / '+m.b;
   else if(m?.kind==='terrain-progress')$('loopStatus').textContent='Altitude IGN vérifiée : '+m.a+' / '+m.b;
   else if(m?.kind==='calculating')$('loopStatus').textContent=m.terrainAvailable?'Recherche de boucles et estimation du dénivelé…':'Recherche de boucles par distance (altitude non disponible)…';
   else if(m?.kind==='result'){
    if(m.status==='OK'){
     loopCandidates=m.routes;for(const [i,r] of loopCandidates.entries()){const o=document.createElement('option');o.value=String(i);o.textContent='Boucle '+(i+1)+' · '+loopDescription(r);$('loopChoices').appendChild(o)}
     $('loopOptions').hidden=!!trainingDraft;finishLoops(loopCandidates.length+' proposition(s). '+(m.terrainAvailable?(trainingDraft?'Compare les tracés et profils à échelle commune, puis la distance et le dénivelé estimé.':'Compare distance et dénivelé estimé.'):'Altitude non disponible : comparaison par distance uniquement.')+' Choisis une boucle pour voir son tracé.');const evidence=loopCandidates[0]?.familiarity;$('historyStatus').hidden=!trainingDraft;$('historyStatus').textContent=evidence?'Diversité estimée avec '+evidence.usableRides+' sortie(s) FIT contributrice(s) sur '+evidence.totalRides+' sorties enregistrées'+(evidence.examinedRides<evidence.totalRides?' (les '+evidence.examinedRides+' plus récentes examinées)':'')+'. Proximité géographique approximative ; une portion non reconnue n’est pas nécessairement nouvelle.':'Traces historiques insuffisantes pour estimer la diversité ; classement par distance et relief disponible.';renderTrainingChoices();
    }else finishLoops(m.status==='NO_ROAD'?'Aucune route admissible à proximité du GPS.':m.status==='OUTSIDE'?'Position hors de la zone pilote.':(trainingDraft?'Aucune boucle trouvée dans la plage prescrite. Modifie la séance uniquement depuis le coach.':'Aucune boucle admissible trouvée à cette distance. Essaie une autre distance.'));
   }else if(m?.kind==='error')finishLoops('Réseau indisponible ou non vérifié. Réessaie avec une connexion.');
  };
  w.onerror=()=>{if(routeWorker===w)finishLoops('Calcul indisponible sur cet appareil.')};
  const p=preview.snapshot();loopDeparture=[...p.position];w.postMessage({historyHints:trainingDraft?.historyHints??null,position:p.position,accuracyM:p.accuracyM,targetKm:Number($('loopDistance').value),distanceRangeKm:trainingDraft?.range??null,training:trainingDraft?{type:trainingDraft.session.type,gainRange:trainingDraft.session.gain,band:['Descente','0 %','1–2 %','3–4 %','5–6 %','7–8 %','9–10 %','11 % et +'].indexOf(trainingDraft.session.experiment?.label)}:null});
 }catch{finishLoops('Calcul indisponible sur cet appareil.')}
}
function showLoopItem(item){
 parsed={items:[item]};$('gpx').value='';$('items').replaceChildren();const o=document.createElement('option');o.value='0';o.textContent=item.name;$('items').appendChild(o);selectTrace();update();
}
function useLoop(){
 if($('useLoop').disabled||!visible())return;
 const i=Number($('loopChoices').value),r=loopCandidates[i];if(!r)return;
 try{
  showLoopItem(loopItem(r,i));$('loopStatus').textContent=trainingDraft?'Parcours choisi. Vérifie le tracé et le terrain, puis enregistre la prescription si tu le souhaites.':'Boucle affichée. Inspecte-la avant le départ.';
  renderTrainingChoices();if(trainingDraft)$('map').scrollIntoView({block:'start'});
 }catch{finishLoops('Trace non exploitable.')}
}
function downloadLoop(){
 if($('downloadLoop').disabled||!generatedSelection||!visible())return;
 const blob=new Blob([loopGPX(generatedSelection)],{type:'application/gpx+xml'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='cyclocoach-boucle.gpx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
$('loopDistance').addEventListener('input',()=>{if(!routeBusy){$('loopStatus').dataset.result='0';updateLoopUI()}});
$('reviewTraining').addEventListener('click',()=>{if(!$('reviewTraining').hidden&&visible())$('trainingConfirm').scrollIntoView({block:'center'})});$('saveTrainingRoute').addEventListener('click',()=>void saveSelectedTraining());$('generateLoops').addEventListener('click',requestLoops);$('useLoop').addEventListener('click',useLoop);$('cancelLoops').addEventListener('click',()=>finishLoops('Calcul interrompu.'));$('downloadLoop').addEventListener('click',downloadLoop);

$('askRouteCoach').addEventListener('click',()=>{
 if($('askRouteCoach').disabled||!visible()||!coachRequestItem)return;
 try{sessionStorage.setItem(ROUTE_REQUEST_KEY,JSON.stringify(routeRequest(coachRequestItem)));location.href='../index.html';}
 catch(e){$('routeinfo').textContent='Demande non transférée : '+String(e?.message??e);}
});
$('gpx').addEventListener('change',async()=>{
 if(phase!=='setup'||trainingDraft&&!gpxWorkout()||readingFile||routeBusy||trainingSaved||trainingSaving)return;generatedSelection=null;importedSelection=null;importedStats=null;coachRequestItem=null;$('importSafety').checked=false;const f=$('gpx').files[0];readingFile=true;update();parsed=null;showWholeTrace=false;overviewZoom=null;trace=null;follower=null;navState=null;renderNav();$('gpxPreview').hidden=true;$('elevation').hidden=true;$('items').replaceChildren();try{if(!f||f.size>MAX_BYTES)throw Error('GPX');parsed=parseGPX(new Uint8Array(await f.arrayBuffer()));for(const [i,item] of parsed.items.entries()){const o=document.createElement('option');o.value=String(i);o.textContent=item.name||'Trace '+(i+1);$('items').appendChild(o)}selectTrace()}catch{$('routeinfo').textContent='GPX invalide ou non pris en charge.';routeDraw(null)}finally{readingFile=false;update();renderTrainingChoices();if(gpxWorkout())$('trainingSaved').textContent=importedSelection?'Vérifie le tracé puis enregistre la séance et son parcours.':'Aucun parcours associé.';}
});
$('gpsRetry').addEventListener('click',()=>{if(previewPhase()&&appScope()&&visible())preview.retry()});$('mapMode').addEventListener('click',()=>{if(previewPhase()&&trace){showWholeTrace=!showWholeTrace;overviewZoom=null;if(!showWholeTrace)cyclistZoom.recenter();gestures.cancel();routeDraw(null)}});$('prepareMap').addEventListener('click',()=>void loadMap(true));$('items').addEventListener('change',()=>{selectTrace();update()});$('importSafety').addEventListener('change',update);$('zoomIn').addEventListener('click',()=>zoomStep(1/1.6));$('zoomOut').addEventListener('click',()=>zoomStep(1.6));$('zoomReset').addEventListener('click',resetMapZoom);$('check').addEventListener('change',update);$('go').addEventListener('click',go);$('stop').addEventListener('click',()=>{void stop()});
for(const [kind,[id]] of Object.entries(sensorKinds))$(id).addEventListener('click',()=>openSensorPanel(kind));
$('sensorConfirm').addEventListener('change',renderSensors);$('sensorConnect').addEventListener('click',()=>void connectIcon());$('sensorCancel').addEventListener('click',()=>{if(!sensorBusy){closeSensorPanel();update()}});
async function prepareAntoine(){
 try{const found=await findAntoine(verifyPack);if(found&&audio.installLibrary(found.pack)){$('voicePackStatus').textContent=found.pack.count+' annonces vérifiées · '+found.source+'. '+(found.pack.workouts?'Fractionnés inclus.':'Importe le pack 162 pour la voix des fractionnés.');if(found.pack.workouts)$('voicePackOptions').open=false;}else $('voicePackStatus').textContent='Bibliothèque absente. Importe le fichier Antoine 162 annonces (une seule fois).';}
 catch{$('voicePackStatus').textContent='Bibliothèque Antoine non disponible. Importe le fichier .ccvoice.';}
 finally{packLoading=false;update();}
}
$('voicePackFile').addEventListener('change',async()=>{
 const file=$('voicePackFile').files?.[0];$('voicePackFile').value='';
 if(!file||packLoading||!['setup','sound'].includes(phase)||soundResult==='testing'||!visible())return;
 packLoading=true;$('check').checked=false;update();
 try{if(![PACK_BYTES,FULL_PACK_BYTES].includes(file.size)||(audio.voice()?.workouts&&file.size===PACK_BYTES))throw Error('Taille non conforme ou ancienne version');const pack=await saveAntoine(await file.arrayBuffer(),verifyPack);if(!audio.installLibrary(pack))throw Error('Lecteur occupé');if(phase==='sound'){soundResult='unavailable';testedVoiceKey=null;$('soundState').textContent='Bibliothèque vérifiée : relance le test Antoine.';}$('voicePackStatus').textContent=pack.count+' annonces vérifiées et enregistrées localement. '+(pack.workouts?'Fractionnés inclus.':'Importe le pack 162 pour la voix des fractionnés.');}
 catch{$('voicePackStatus').textContent='Fichier refusé ou stockage indisponible. La bibliothèque précédente n’a pas été supprimée.';}
 finally{packLoading=false;update();}
});
if(appScope()){void prepareAntoine();void checkShell();}else packLoading=false;
document.addEventListener('visibilitychange',()=>{if(!visible()){if(phase==='sound'&&soundResult==='testing'){soundEpoch++;soundResult='unavailable';testedVoiceKey=null;audio.stop('test');$('soundState').textContent='Test interrompu : relance-le à l’arrêt.';$('check').checked=false;update()}workoutAudio.gap();if(expansion.active())expansion.close();stationarity.clear();source.cancelRecovery();if(!sensorBusy)closeSensorPanel();renderSensors();gestures.cancel();if(routeBusy)finishLoops('Calcul interrompu : écran masqué.')}if(previewPhase()){if(!visible())stopPreview();else startPreview();}else if(!visible()&&['connecting','check','dura','riding'].includes(phase))void stop('Écran masqué : interruption de sécurité.')});
window.addEventListener('pagehide',()=>{closeRejoin();if(routeBusy)finishLoops('Calcul interrompu.');gestures.cancel();if(mapPaint!==null)cancelAnimationFrame(mapPaint);mapPaint=null;stopPreview();if(['connecting','check','dura','riding'].includes(phase)){workoutAudio.end();hydration.end();audio.stop();wake.close();void source.stop()}});
if(!appScope()){busy=false;transition('blocked');status('Adresse non autorisée. Aucune acquisition.')}else{try{trainingDraft=takeDraft();if(trainingDraft)showTrainingContext()}catch{trainingDraft=null;status('Séance non transférée. Reviens au coach.')}update();render(null);startPreview();pairing.load().finally(()=>{busy=false;update();void loadMap(false)})}

window.addEventListener('pageshow',e=>{if(e.persisted&&previewPhase()&&appScope()&&visible()){startPreview();prepareRejoin()}});
