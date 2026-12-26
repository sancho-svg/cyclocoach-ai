// Position preview only; no ride clock, BLE, upload, storage or navigation cues.
import {forward} from './vendor/coach-altitude-evidence/legacy/banc-r20e-axes-routiers/lambert93.mjs';
const finite=Number.isFinite,MAX_ACCURACY=100,MAX_AGE=30000;
export function createPositionPreview({geo=globalThis.navigator?.geolocation,now=()=>Date.now(),visible=()=>!globalThis.document?.hidden,onChange=()=>{}}={}){
 let generation=0,watch=null,running=false,state='IDLE',fix=null,accuracy=null,lastTimestamp=null;
 function snapshot(){return {state,position:fix?[...fix.position]:null,accuracyM:accuracy,timestamp:fix?.timestamp??null,running};}
 function notify(){onChange(snapshot())}
 function release(){generation++;running=false;if(watch!==null)try{geo?.clearWatch(watch)}catch{}watch=null;fix=null;accuracy=null;lastTimestamp=null;}
 function stop({preserveDenied=false}={}){const denied=state==='DENIED';release();state=preserveDenied&&denied?'DENIED':'IDLE';notify()}
 function refresh(){if(fix&&now()-fix.timestamp>MAX_AGE){fix=null;accuracy=null;state='STALE';notify()}return snapshot()}
 function start({retry=false}={}){
  if(!visible()||running||state==='DENIED'&&!retry)return false;
  if(typeof geo?.watchPosition!=='function'||typeof geo?.clearWatch!=='function'){state='UNAVAILABLE';notify();return false}
  release();const g=++generation;running=true;state='SEARCHING';notify();
  try{
   const id=geo.watchPosition(p=>{
    if(generation!==g||!running||!visible())return;
    const c=p?.coords,t=p?.timestamp,n=now(),a=c?.accuracy;
    if(!finite(t)||t>n+1000||n-t>MAX_AGE||lastTimestamp!==null&&t<=lastTimestamp)return;
    lastTimestamp=t;fix=null;accuracy=finite(a)&&a>0?a:null;
    if(!finite(c?.latitude)||!finite(c?.longitude)||!accuracy){state='UNAVAILABLE';notify();return}
    if(accuracy>MAX_ACCURACY){state='IMPRECISE';notify();return}
    try{fix={position:forward(c.latitude,c.longitude),timestamp:t};state='FIX'}catch{state='OUTSIDE_PROJECTION'}
    notify();
   },e=>{
    if(generation!==g||!running||!visible())return;fix=null;accuracy=null;
    if(e?.code===1){release();state='DENIED'}else state=e?.code===3?'TIMEOUT':'UNAVAILABLE';notify();
   },{enableHighAccuracy:true,maximumAge:0,timeout:20000});
   if(generation===g&&running)watch=id;else try{geo.clearWatch(id)}catch{}
   return running;
  }catch{release();state='UNAVAILABLE';notify();return false}
 }
 function retry(){release();state='IDLE';return start({retry:true})}
 return Object.freeze({start,stop,retry,refresh,snapshot});
}
