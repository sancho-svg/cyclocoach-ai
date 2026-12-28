// Local sound only. The explicit test button unlocks Web Audio.
// Prefer the actual French local Antoine voice if exposed; do not rename a fallback.
const french=v=>v?.localService===true&&['fr-fr','fr'].includes(String(v.lang??'').toLowerCase().replace('_','-'));
export const isAntoine=v=>french(v)&&/\bantoine\b/i.test(String(v.name??''));
export function selectFrenchVoice(voices){
 const all=Array.from(voices??[]).filter(french),exact=v=>String(v.lang).toLowerCase().replace('_','-')==='fr-fr';
 return all.find(v=>isAntoine(v)&&exact(v))??all.find(isAntoine)??all.find(exact)??all[0]??null;
}
export function createLocalAudio({Audio=globalThis.AudioContext??globalThis.webkitAudioContext,synth=globalThis.speechSynthesis,Utterance=globalThis.SpeechSynthesisUtterance,timers=globalThis}={}){
 let context=null,job=null;
 const voice=()=>selectFrenchVoice(synth?.getVoices?.()??[]);
 function ready(){return context?.state==='running'}
 async function arm(){try{context??=new Audio();await context.resume();voice();return ready()}catch{return false}}
 function clear(current){if(current.timer!==null)timers.clearTimeout(current.timer);if(current.watchdog!==null)timers.clearTimeout(current.watchdog)}
 function stop(owner=null){if(!job||owner!==null&&job.owner!==owner)return false;const old=job;job=null;clear(old);try{old.osc?.stop()}catch{}try{if(old.speaking)synth?.cancel()}catch{}old.finish('cancelled',{voiceName:old.voiceName,beepOnly:old.beepOnly});return true}
 function speak(text,done=()=>{},allowBeepOnly=false,owner='general'){
  if(!ready()||job||!allowBeepOnly&&!voice())return false;
  const current={finish:done,timer:null,watchdog:null,osc:null,speaking:false,owner,voiceName:null,beepOnly:false};job=current;
  const end=(result)=>{if(job!==current)return;job=null;clear(current);done(result,{voiceName:current.voiceName,beepOnly:current.beepOnly})};
  try{
   const osc=context.createOscillator(),gain=context.createGain(),t=context.currentTime;current.osc=osc;
   osc.type='sine';osc.frequency.value=880;gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.14,t+.025);gain.gain.linearRampToValueAtTime(0,t+.21);osc.connect(gain);gain.connect(context.destination);osc.start(t);osc.stop(t+.22);
   current.timer=timers.setTimeout(()=>{
    const v=voice();
    if(!v||!Utterance||typeof synth?.speak!=='function'){current.beepOnly=true;end(allowBeepOnly?'ended':'error');return}
    try{const u=new Utterance(text);u.voice=v;u.lang='fr-FR';u.rate=.95;current.voiceName=v.name;u.onend=()=>end('ended');u.onerror=()=>end('error');current.speaking=true;
     current.watchdog=timers.setTimeout(()=>{if(job===current){job=null;clear(current);try{synth.cancel()}catch{}done('error',{voiceName:current.voiceName,beepOnly:false})}},12000);
     synth.speak(u);
    }catch{end('error')}
   },300);
   return true;
  }catch{end('error');return false}
 }
 return {arm,play:(done)=>speak('Hydratation',done,true,'hydration'),speak,stop,ready,voice,busy:()=>!!job,owner:()=>job?.owner??null};
}
