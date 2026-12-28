// RC45: verified prerecorded Antoine packs only. No speech synthesis or network.
import {authentic,clipBytes,resolveClip} from './antoine-pack.mjs';
export const isAntoine=v=>authentic(v);
export const voiceKey=v=>authentic(v)?v.hash:null;
export function createLocalAudio({Audio=globalThis.AudioContext??globalThis.webkitAudioContext,timers=globalThis}={}){
 let context=null,job=null,pack=null,voiceEnabled=true,pinned=null;
 const voice=()=>voiceEnabled&&authentic(pack)&&(pinned===null||pinned===pack.hash)?pack:null;
 const installLibrary=value=>{if(!authentic(value)||job||pinned||(pack&&pack.count>value.count))return false;pack=value;return true};
 const enableVoice=enabled=>{voiceEnabled=enabled===true;pinned=null;if(!voiceEnabled&&job?.speaking)stop()};
 const pinVoice=key=>{if(!key||voiceKey(voice())!==key)return false;pinned=key;return true};
 function ready(){return context?.state==='running'}
 async function arm(){try{context??=new Audio();await context.resume();return ready()}catch{return false}}
 function clear(j){if(j.timer!=null)timers.clearTimeout(j.timer);if(j.watchdog!=null)timers.clearTimeout(j.watchdog)}
 function stop(owner=null){if(!job||owner!==null&&owner!==job.owner)return false;const j=job;job=null;clear(j);for(const n of j.nodes)try{n.stop()}catch{}j.done('cancelled',{voiceName:j.voiceName,voiceKey:j.voiceKey,beepOnly:j.beepOnly});return true}
 function speak(text,done=()=>{},allowBeepOnly=false,owner='general'){
  const v=voice(),id=v?resolveClip(text,owner):null;if(!ready()||job||!allowBeepOnly&&!id)return false;
  const j={done,owner,nodes:[],timer:null,watchdog:null,speaking:false,voiceName:null,voiceKey:null,beepOnly:false};job=j;
  const end=result=>{if(job!==j)return;job=null;clear(j);done(result,{voiceName:j.voiceName,voiceKey:j.voiceKey,beepOnly:j.beepOnly,clipId:id})};
  function tone(freq,t,d){const o=context.createOscillator(),g=context.createGain();j.nodes.push(o);o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.14,t+.025);g.gain.linearRampToValueAtTime(0,t+d-.01);o.connect(g);g.connect(context.destination);o.start(t);o.stop(t+d)}
  try{
   const t=context.currentTime;
   // Distinct start/end bips precede workout speech; fallback remains audible with the older pack.
   if(owner==='training'){const finish=/^Fin\b/.test(text);tone(finish?880:660,t,.12);tone(finish?660:880,t+.16,.12)}else tone(880,t,.22);
   j.timer=timers.setTimeout(async()=>{
    if(job!==j)return;
    const current=voice();const bytes=id&&current===v?clipBytes(current,id):null;
    if(!bytes){j.beepOnly=true;end(allowBeepOnly?'ended':'error');return}
    j.watchdog=timers.setTimeout(()=>{if(job===j){end('error');for(const node of j.nodes)try{node.stop()}catch{}}},12000);
    try{const buffer=await context.decodeAudioData(bytes);if(job!==j)return;if(voice()!==v){end('cancelled');return}if(!Number.isFinite(buffer.duration)||buffer.duration<=0||buffer.duration>10)throw Error('DUREE');const src=context.createBufferSource();j.nodes.push(src);src.buffer=buffer;src.connect(context.destination);j.speaking=true;j.voiceName=v.name;j.voiceKey=v.hash;src.onended=()=>end('ended');src.start()}catch{end('error')}
   },owner==='training'?330:300);return true;
  }catch{end('error');return false}
 }
 return {arm,installLibrary,enableVoice,pinVoice,play:done=>speak('Hydratation',done,true,'hydration'),speak,stop,ready,voice,busy:()=>!!job,owner:()=>job?.owner??null};
}
