// App-owned adaptation of the RC17 browser source: explicit per-role reconnection only,
// no forced GATT loss, no instruction or prescription.
import {SerialGate,AutoChannel,readRoles,findKnown} from './vendor/coach-route-forecast/session/field-legacy/h6g3g6c861-v4f-core.mjs';
import {createClock} from './vendor/clock/paris-clock-v1.mjs';
import {normalizeSample} from './vendor/native-activity/r32r/journal.mjs';
const kinds=['heart','cadence'],ck=(b,m)=>{if(!b)throw Error(m)};
const flags=()=>({activationAuthorized:false,navigationAuthorized:false,cadenceTarget:null});
export function acquireRecorderLease(locks=globalThis.navigator?.locks){
 ck(typeof locks?.request==='function','VERROU-INDISPONIBLE');
 return new Promise((ok,no)=>{
  try{Promise.resolve(locks.request('cyclocoach-terrain-ble-owner-v1',{mode:'exclusive',ifAvailable:true},lock=>{
   if(!lock){no(Error('AUTRE-SESSION'));return}
   return new Promise(release=>ok(release))
  })).catch(no)}catch(e){no(e)}
 })
}
function copyPosition(p){
 const c=p?.coords,t=p?.timestamp;if(!c||!Number.isFinite(t)||t<0||!Number.isSafeInteger(Math.floor(t)))return null;
 return {timestamp:Math.floor(t),coords:{latitude:c.latitude,longitude:c.longitude,accuracy:c.accuracy,altitude:c.altitude,altitudeAccuracy:c.altitudeAccuracy,speed:c.speed,heading:Number.isFinite(c.heading)&&c.heading>=0&&c.heading<360?c.heading:null}}
}
export function createBrowserObservations({nav=globalThis.navigator,storage=globalThis.localStorage,visible=()=>!globalThis.document?.hidden,
 monotonic=()=>globalThis.performance.now(),clock=createClock({monotonic}),lease=()=>acquireRecorderLease(nav?.locks),
 makeChannel=(kind,options)=>new AutoChannel(kind,options)}={}){
 let state='IDLE',anchor=null,lastPosition=null,lastFixTime=null,watch=null,abort=null,release=null,channels={},tasks=[],bleStatus='NOT-STARTED',gpsStatus='NOT-STARTED',generation=0,settling=null,gate=null,jobs={};
 const current=g=>generation===g&&['STARTING','READY'].includes(state);
 function measuredAt(kind,channel){
  const value=kind==='heart'?channel.reader?.at:channel.reader?.eventAt;
  // Project the ORIGINAL notification/event monotonic timestamp onto the
  // session epoch once. Never stamp cached observations with the sampling tick.
  if(!Number.isFinite(value)||value<anchor.monotonicMs||value>monotonic())return null;
  const stamp=anchor.instantMs+Math.floor(value-anchor.monotonicMs);return Number.isSafeInteger(stamp)?stamp:null
 }
 async function start({explicit=false,atRest=false}={}){
  ck(explicit===true&&atRest===true&&visible()&&state==='IDLE','CONDITIONS-SOURCE');ck(typeof nav?.geolocation?.watchPosition==='function'&&typeof nav.geolocation.clearWatch==='function','GPS-INDISPONIBLE');
  state='STARTING';const g=++generation;anchor=clock.capture();lastPosition=null;lastFixTime=null;gpsStatus='WAITING';bleStatus='WAITING';tasks=[];channels={};jobs={};gate=new SerialGate();abort=new AbortController();
  try{
   const acquired=await lease();if(!current(g)){acquired();throw Error('SOURCE-INTERROMPUE')}release=acquired;
   ck(visible(),'ECRAN-MASQUE');
   watch=nav.geolocation.watchPosition(p=>{
    if(!current(g))return;
    const pos=copyPosition(p);if(!pos){lastPosition=null;gpsStatus='INVALID';return}
    if(lastFixTime!==null&&pos.timestamp<=lastFixTime)return;lastFixTime=pos.timestamp;lastPosition=pos;gpsStatus='RECEIVED'
   },()=>{if(current(g)){lastPosition=null;gpsStatus='ERROR'}},{enableHighAccuracy:true,maximumAge:0,timeout:20000});
   // GPS does not depend on either sensor. BLE pairing itself is not performed.
   let roles,known;try{roles=readRoles(storage);known=typeof nav.bluetooth?.getDevices==='function'?await nav.bluetooth.getDevices():[]}catch{roles={heart:null,cadence:null};known=[];bleStatus='UNAVAILABLE'}
   if(!current(g))throw Error('SOURCE-INTERROMPUE');
   if(!Array.isArray(known))known=[];
   for(const kind of kinds)launch(kind,findKnown(known,roles[kind]),false);
   if(bleStatus!=='UNAVAILABLE')bleStatus='KNOWN-DEVICES-ONLY';state='READY';return status()
  }catch(e){if(current(g))void stop();throw e}
 }
 // One role owns exactly one native job; a new request cannot race its cleanup.
 function launch(kind,device,recovery){
  const ch=makeChannel(kind,{gate,clock:monotonic}),controller=new AbortController(),job={controller,ch,recovery,done:false,task:null};
  channels[kind]=ch;jobs[kind]=job;
  job.task=Promise.resolve().then(()=>ch.run(device,controller.signal)).catch(()=>{}).finally(()=>{job.done=true;});
  // Only current role jobs are needed at stop; replaced jobs have already settled.
  tasks=Object.values(jobs).map(j=>j.task);
 }
 function reconnect(kind,device,{explicit=false,atRest=false}={}){
  ck(kinds.includes(kind)&&explicit===true&&atRest===true&&visible()&&state==='READY','CONDITIONS-CAPTEUR');
  const job=jobs[kind];ck(job?.done&&!job.ch.view().linked&&device?.gatt&&device.id,'CAPTEUR-OCCUPE');
  ck(!kinds.some(k=>k!==kind&&channels[k]?.device?.id===device.id),'CAPTEUR-NON-DISTINCT');
  launch(kind,device,true);return status();
 }
 function cancelRecovery(){
  for(const job of Object.values(jobs))if(job.recovery&&!job.done&&!job.ch.view().linked)job.controller.abort();
 }
 function status(){return {state,gps:gpsStatus,ble:bleStatus,channels:Object.fromEntries(kinds.map(kind=>{const ch=channels[kind];let v={};try{v=ch?.view()??{}}catch{}return [kind,{state:v.state??'—',linked:v.linked===true,valid:v.valid===true,settled:ch?.connectionSettled===true||jobs[kind]?.done===true,available:jobs[kind]?.done===true,pending:!!jobs[kind]&&!jobs[kind].done&&!v.linked&&!ch?.connectionSettled}]})),...flags()}}
 function readWithHeading(){
  ck(state==='READY'&&visible(),'SOURCE-NON-PRETE');const now=clock.check(anchor).instantMs;
  const sample={at:now,position:lastPosition};
  for(const kind of kinds){
   const ch=channels[kind];let v={};try{v=ch?.view()??{}}catch{}
   const timestamp=v.linked&&v.valid?measuredAt(kind,ch):null;
   sample[kind]={linked:v.linked===true,valid:v.valid===true&&timestamp!==null,value:v.value,timestamp,zeroConfirmed:false}
  }
  const event=normalizeSample(sample),g=event.gps,h=sample.position?.coords?.heading;
  // A transient sidecar is generated from the very same fix, never serialized
  // into the journal. Both observed coordinates and sample time must match.
  const course=g.status==='OBSERVED'&&now>=g.timestamp&&now-g.timestamp<4000&&Number.isFinite(h)?Object.freeze({sampleAt:event.at,timestamp:g.timestamp,lat:g.lat,lon:g.lon,accuracyM:g.accuracyM,speedMps:g.speedMps,heading:h}):null;
  return {event,course}
 }
 function read(){return readWithHeading().event
 }
 function stop(){
  if(state==='IDLE')return Promise.resolve(status());
  if(state==='STOPPING')return settling??Promise.resolve(status());
  state='STOPPING';++generation;try{if(watch!==null)nav.geolocation.clearWatch(watch)}catch{}watch=null;lastPosition=null;lastFixTime=null;abort?.abort();for(const job of Object.values(jobs))job.controller.abort();gpsStatus='STOPPED';bleStatus='STOPPED';
  // The shared lease is retained until native GATT handshakes truly settle.
  const priorRelease=release;release=null;const pending=tasks.slice();
  settling=Promise.allSettled(pending).then(()=>{priorRelease?.();state='IDLE';channels={};tasks=[];jobs={};gate=null;anchor=null;abort=null;settling=null;return status()});
  return settling
 }
 return Object.freeze({start,stop,read,readWithHeading,status,reconnect,cancelRecovery,sourceKind:'BROWSER-OBSERVATIONS',...flags()})
}
