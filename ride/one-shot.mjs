// A single direct GATT connection per selected sensor. No radio retries or reconnect on loss.
import {AutoChannel} from './vendor/coach-route-forecast/session/field-legacy/h6g3g6c861-v4f-core.mjs';
export class OneShotChannel extends AutoChannel {
 async run(device,signal){
  this.device=device;this.count=0;this.connections=0;this.connectionSettled=false;
  if(!device||signal.aborted){this.state='Capteur non sélectionné';this.connectionSettled=true;return;}
  const abort=()=>{this.clean();this.state='Arrêté';};
  signal.addEventListener('abort',abort,{once:true});
  try{
   const ok=await this.gate.run(()=>this.handshake(device,signal),signal);this.connectionSettled=true;
   if(ok&&!signal.aborted){
    let lost=false;this.loss=()=>{lost=true};device.addEventListener('gattserverdisconnected',this.loss);
    while(!lost&&!signal.aborted&&device.gatt.connected)await this.sleep(250,signal);
    if(!signal.aborted)this.state='Signal perdu — reconnexion manuelle à l’arrêt';
   }
  }finally{this.connectionSettled=true;signal.removeEventListener('abort',abort);this.clean();if(signal.aborted)this.state='Arrêté';}
 }
}
const SERVICES=Object.freeze({heart:0x180d,cadence:0x1816});
export function createPairing({bluetooth,storage}={}){
 const key='cyclocoach-known-ble-v1';let roles={heart:null,cadence:null},selected={heart:null,cadence:null};
 function save(){try{storage?.setItem(key,JSON.stringify(roles))}catch{}}
 async function load(){try{const x=JSON.parse(storage?.getItem(key)||'null');if(x&&['heart','cadence'].every(k=>x[k]===null||typeof x[k]==='string')&&(!x.heart||x.heart!==x.cadence))roles={heart:x.heart,cadence:x.cadence};let timer;try{const known=await Promise.race([Promise.resolve(bluetooth?.getDevices?.()??[]),new Promise(resolve=>{timer=setTimeout(()=>resolve([]),2500)})]);for(const k of Object.keys(roles))selected[k]=known.find(d=>d.id===roles[k]&&d.gatt)??null}finally{clearTimeout(timer)}}catch{}return snapshot()}
 function snapshot(){return Object.fromEntries(Object.keys(roles).map(k=>[k,!!selected[k]]))}
 async function choose(kind){
  if(!(kind in SERVICES)||typeof bluetooth?.requestDevice!=='function')throw Error('Bluetooth indisponible');
  // Called directly by a click, before the first await.
  const d=await bluetooth.requestDevice({filters:[{services:[SERVICES[kind]]}]});
  if(!d?.gatt||!d.id||Object.entries(selected).some(([k,v])=>k!==kind&&v?.id===d.id))throw Error('Capteur non distinct');
  selected[kind]=d;roles[kind]=d.id;save();return true;
 }
 async function restore(kind){
  if(!(kind in SERVICES))throw Error('Capteur inconnu');
  if(selected[kind])return selected[kind];
  const known=await bluetooth?.getDevices?.()??[];
  const d=known.find(d=>d.id===roles[kind]&&d.gatt);
  if(!d||Object.entries(selected).some(([k,v])=>k!==kind&&v?.id===d.id))return null;
  selected[kind]=d;return d;
 }
 function skip(kind){if(!(kind in SERVICES))throw Error('Capteur inconnu');selected[kind]=null;}
 // The source sees only devices explicitly selected for this session, even if getDevices is unsupported.
 return {load,snapshot,choose,skip,restore,devices:()=>Object.values(selected).filter(Boolean),storage:{getItem:k=>k===key?JSON.stringify(Object.fromEntries(Object.keys(roles).map(k=>[k,selected[k]?.id??null]))):null}};
}
