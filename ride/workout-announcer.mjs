// RC42. Events come from the same qualified rolling clock as the on-screen phase.
// No wall-clock progression, no replay after loss or late phase, no HR announcements.
import {phaseSeconds} from '../structured-workout.mjs';
import {trainingProgress} from './training-progress.mjs';
export const ANNOUNCE_WINDOW_MS=10000;
function workType(type,name){
 if(type==='fractionné'&&/^effort\b/i.test(name))return 'fractionné';
 if(type==='cadence'&&/^effort cadence\b/i.test(name))return 'effort de cadence';
 if(type==='expérimentation'&&/^passage\b/i.test(name))return 'passage';
 if(type==='bilan de référence'&&/^référence\b/i.test(name))return 'bloc de référence';
 return null;
}
export function workoutMarkers(blocks,type){
 if(!trainingProgress(blocks,0))return [];
 const all=[];let start=0;
 for(const [index,b] of blocks.entries()){
  const sec=phaseSeconds(b),end=start+sec*1000,kind=sec>0?workType(type,b.name):null;
  if(kind)all.push({index,start,end,kind,sec});
  start=end;
 }
 return all.map((w,i)=>({...w,n:i+1,total:all.length}));
}
// Use only the exact, pre-recorded RC45 phrases. Duration, number and individual targets remain on screen.
function begin(w){return 'Attention, début '+(w.kind==='effort de cadence'?'de l’effort de cadence':w.kind==='passage'?'du passage':w.kind==='bloc de référence'?'du bloc de référence':'du fractionné')+'.'}
function finish(w,blocks,p){
 if(w.kind!=='fractionné')return 'Fin '+(w.kind==='effort de cadence'?'de l’effort de cadence':w.kind==='passage'?'du passage':'du bloc de référence')+'.';
 const next=p.state==='ACTIVE'?blocks[p.index]:null,sec=phaseSeconds(next);
 if(next&&/^récupération\b/i.test(next.name)&&sec>0)return 'Fin du fractionné. Récupération.';
 if(p.state==='COMPLETE')return 'Fin du fractionné. Séance terminée.';
 return 'Fin du fractionné. Roule souplement.';
}
export function createWorkoutAnnouncer({play,stop}={}){
 if(typeof play!=='function'||typeof stop!=='function')throw Error('AUDIO-PORT');
 let blocks=null,markers=[],pending=null,active=null,lastElapsed=0,lastRaw=0,lastIndex=null,initial=true,closed=true,current=null;
 const counts={requests:0,ended:0,beepOnly:0,errors:0,cancelled:0,skipped:0};
 function drop(){if(pending){pending=null;counts.skipped++}}
 function terminal(job,result,meta={}){if(active!==job)return;active=null;if(result==='ended'){counts.ended++;if(meta?.beepOnly)counts.beepOnly++;}else if(result==='cancelled')counts.cancelled++;else counts.errors++;}
 function cancel(){if(active){const job=active;try{stop()}catch{}terminal(job,'cancelled')}}
 function gap(){drop();cancel();current=null}
 function start(bs,type){
  gap();blocks=bs;markers=workoutMarkers(bs,type);lastElapsed=0;lastRaw=0;lastIndex=trainingProgress(bs,0)?.index??null;initial=true;closed=markers.length===0;current=null;
  for(const k of Object.keys(counts))counts[k]=0;
 }
 function observe(view,now,{visible=true}={}){
  if(closed||!blocks)return;
  const p=trainingProgress(blocks,view?.rollingMs);
  if(!p||!Number.isFinite(now)||!visible){gap();return;}
  const elapsed=p.elapsedMs,raw=view.rollingMs,oldIndex=lastIndex,oldElapsed=lastElapsed,oldRaw=lastRaw,advanced=raw>oldRaw;
  const moving=!!view.gpsObserved&&Number.isFinite(view.speedKmh)&&view.speedKmh>=3.6;
  // Do not announce a phase if its transition was not observed on qualified rolling.
  lastIndex=p.index;lastElapsed=elapsed;lastRaw=raw;
  if(raw<oldRaw){end();return;}
  if(!moving){gap();return;}
  current={index:p.index,t:now,elapsed,advanced};
  if(!advanced)return;
  const first=initial;initial=false;
  if(pending&&(pending.index!==p.index||now-pending.time>ANNOUNCE_WINDOW_MS||elapsed-pending.elapsed>ANNOUNCE_WINDOW_MS))drop();
  const entering=markers.find(w=>w.index===p.index&&(oldIndex!==p.index||first&&oldElapsed===0)&&elapsed>=w.start&&elapsed-w.start<=ANNOUNCE_WINDOW_MS);
  // Only the directly departed work interval; crossed and already expired phases are never replayed.
  const leaving=markers.find(w=>w.index===oldIndex&&oldIndex!==p.index&&elapsed>=w.end&&elapsed-w.end<=ANNOUNCE_WINDOW_MS&&!markers.some(other=>other.index>oldIndex&&other.index<p.index));
  if(!entering&&!leaving)return;
  if(active)cancel();drop();
  // Prescribed effort blocks are separated by recovery. If malformed adjacent work is imported,
  // never announce recovery or easy riding while a new effort starts. Announce the current phase only.
  const text=entering?begin(entering):finish(leaving,blocks,p);
  pending={text,index:p.index,time:now,elapsed};
 }
 function pump(now,{ready=false,busy=false,visible=false}={}){
  if(closed)return false;
  if(!visible||!current||!Number.isFinite(now)||now<current.t||now-current.t>2500){gap();return false}
  if(!pending)return false;
  if(now<pending.time||now-pending.time>ANNOUNCE_WINDOW_MS||current.index!==pending.index){drop();return false}
  if(!ready){drop();return false}
  if(busy||active||!current.advanced)return false;
  const job=pending;pending=null;active=job;counts.requests++;
  try{const accepted=play(job.text,(result,meta)=>terminal(job,result,meta));if(!accepted)terminal(job,'error');return accepted===true;}catch{terminal(job,'error');return false}
 }
 function end(){gap();closed=true;}
 return {start,observe,pump,gap,end,summary:()=>({...counts,active:!!active,pending:!!pending,enabled:!closed})};
}
