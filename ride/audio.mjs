// Local sound only. An explicit button both unlocks Web Audio and tests the device.
// A French voice is optional and must be declared local by the browser.
export function createLocalAudio({Audio=globalThis.AudioContext??globalThis.webkitAudioContext,synth=globalThis.speechSynthesis,Utterance=globalThis.SpeechSynthesisUtterance,timers=globalThis}={}){
 let context=null,job=null;
 const voice=()=>{const v=synth?.getVoices?.()??[];return v.find(x=>x.localService&&x.lang.toLowerCase()==='fr-fr')??v.find(x=>x.localService&&x.lang.toLowerCase()==='fr')??null};
 function ready(){return context?.state==='running'}
 async function arm(){try{context??=new Audio();await context.resume();return ready()}catch{return false}}
 function stop(){if(!job)return;const old=job;job=null;if(old.timer!=null)timers.clearTimeout(old.timer);try{old.osc?.stop()}catch{}try{if(old.speaking)synth?.cancel()}catch{}old.finish('cancelled')}
 function speak(text,done=()=>{},allowBeepOnly=false){
  if(!ready()||job||!allowBeepOnly&&!voice())return false;
  const current={finish:done,timer:null,osc:null,speaking:false};job=current;
  const end=(result)=>{if(job!==current)return;job=null;if(current.timer!==null)timers.clearTimeout(current.timer);done(result)};
  try{
   const osc=context.createOscillator(),gain=context.createGain(),t=context.currentTime;current.osc=osc;
   osc.type='sine';osc.frequency.value=880;gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.14,t+.025);gain.gain.linearRampToValueAtTime(0,t+.21);osc.connect(gain);gain.connect(context.destination);osc.start(t);osc.stop(t+.22);
   current.timer=timers.setTimeout(()=>{
    const v=voice();if(!v||!Utterance){end('ended');return}
    try{const u=new Utterance(text);u.voice=v;u.lang='fr-FR';u.rate=.95;u.onend=()=>end('ended');u.onerror=()=>end('error');current.speaking=true;synth.speak(u);}catch{end('error')}
   },300);
   return true;
  }catch{end('error');return false}
 }
 return {arm,play:(done)=>speak('Hydratation',done,true),speak,stop,ready,voice,busy:()=>!!job};
}
