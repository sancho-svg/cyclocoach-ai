import {phaseSeconds,phaseDuration,MAX_PHASES} from './structured-workout.mjs';
// Display exactly the existing prescription, without changing duration, targets or coaching.
export const PHASE_COLORS=['#32718b','#176c59','#52677b','#875c9c','#ad7937','#347da0','#967064','#687e47'];
const finite=Number.isFinite;
export function sessionTimeline(blocks){
 if(!Array.isArray(blocks)||blocks.length<1||blocks.length>MAX_PHASES||blocks.some(b=>phaseSeconds(b)===null||typeof b.name!=='string'||!Array.isArray(b.hr)||b.hr.length!==2||!b.hr.every(finite)||b.hr[0]<0||b.hr[1]>220||b.hr[1]<b.hr[0]))return null;
 const phases=[];let seconds=0;
 for(const [index,b] of blocks.entries()){
  const duration=phaseSeconds(b);if(!duration)continue;
  phases.push({index,name:b.name,minutes:b.minutes,start:seconds/60,end:(seconds+duration)/60,hr:[...b.hr],color:PHASE_COLORS[index%PHASE_COLORS.length]});
  seconds+=duration;
 }
 const total=seconds/60;if(!total||total>600)return null;
 const lo=Math.max(0,10*Math.floor((Math.min(...phases.map(p=>p.hr[0]))-5)/10));
 const hi=Math.min(220,Math.max(lo+10,10*Math.ceil((Math.max(...phases.map(p=>p.hr[1]))+5)/10)));
 return {phases,total,lo,hi};
}
const n=x=>Math.round(x*100)/100;
export function sessionChartHTML(model){
 if(!model)return '';
 const W=340,H=150,l=32,r=331,t=8,b=121;
 const x=v=>n(l+(r-l)*v/model.total),y=v=>n(b-(b-t)*(v-model.lo)/(model.hi-model.lo));
 const ticks=[model.lo,(model.lo+model.hi)/2,model.hi];
 let out='';
 for(const tick of ticks){const py=y(tick);out+='<path d="M'+l+' '+py+'H'+r+'" stroke="#d9e3ea" stroke-width=".8"/><text x="26" y="'+(py+3)+'" text-anchor="end" fill="#50677a" font-size="10">'+tick+'</text>'}
 for(const p of model.phases){
  const px=x(p.start),end=x(p.end),w=end-px,top=y(p.hr[1]),bottom=y(p.hr[0]),center=(px+end)/2;
  out+='<rect data-phase="'+p.index+'" x="'+px+'" y="'+t+'" width="'+w+'" height="'+(b-t)+'" fill="'+p.color+'" opacity=".055"/>';
  out+='<path d="M'+px+' '+t+'V'+b+'" stroke="#bfcfd9" stroke-width=".7" stroke-dasharray="3 3"/>';
  if(bottom>top)out+='<rect x="'+px+'" y="'+top+'" width="'+w+'" height="'+n(bottom-top)+'" fill="'+p.color+'" fill-opacity=".29"/>';
  out+='<path d="M'+px+' '+top+'H'+end+(bottom!==top?'M'+px+' '+bottom+'H'+end:'')+'" stroke="'+p.color+'" stroke-width="1.7"/>';
  if(w>16)out+='<text x="'+n(center)+'" y="'+(b-7)+'" text-anchor="middle" fill="'+p.color+'" font-size="11" font-weight="700">'+(p.index+1)+'</text>';
 }
 out+='<path d="M'+l+' '+b+'H'+r+'" stroke="#9fb4c2" stroke-width="1"/>';
 out+='<text x="'+l+'" y="139" fill="#50677a" font-size="10">0 min</text><text x="'+r+'" y="139" text-anchor="end" fill="#50677a" font-size="10">'+model.total+' min</text>';
 return '<div class="session-chart"><div class="session-chart-title"><strong>Plages cardiaques prévues</strong><small>bpm / durée</small></div><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Plages de fréquence cardiaque prescrites selon le temps prévu ; les phases numérotées sont détaillées ci-dessous.">'+out+'</svg></div>';
}
export function segmentState(model,elapsedMs){
 if(!model||!finite(elapsedMs)||elapsedMs<0)return null;
 const elapsed=Math.min(elapsedMs/60000,model.total);
 const parts=model.phases.map(p=>({...p,fraction:Math.max(0,Math.min(1,(elapsed-p.start)/p.minutes)),active:elapsed>=p.start&&elapsed<p.end}));
 const active=parts.find(p=>p.active),next=active?parts.find(p=>p.start===active.end):null;
 return {elapsed,total:model.total,parts,active:active??null,next:next??null};
}
export function renderSegmentProgress(el,model,elapsedMs){
 const state=segmentState(model,elapsedMs);
 if(!state){el.replaceChildren();el.hidden=true;return null}
 el.hidden=false;
 const key=JSON.stringify(model.phases.map(p=>[p.index,p.name,p.minutes,p.color]));
 if(el.dataset.timeline!==key||el.children.length!==state.parts.length){
  el.dataset.timeline=key;el.replaceChildren();
  for(const p of state.parts){
   const part=document.createElement('span'),fill=document.createElement('i');
   part.className='session-segment';part.style.flexGrow=String(p.minutes);part.style.setProperty('--segment',p.color);part.title=p.name+' · '+phaseDuration(p);
   part.append(fill);el.append(part);
  }
 }
 for(const [i,p] of state.parts.entries()){
  const part=el.children[i];part.dataset.state=p.active?'active':p.fraction===1?'done':'future';
  part.firstElementChild.style.width=(p.fraction*100)+'%';
 }
 if(el.getAttribute('role')==='progressbar'){
  el.setAttribute('aria-valuemin','0');el.setAttribute('aria-valuemax',String(state.total));el.setAttribute('aria-valuenow',String(n(state.elapsed)));
  el.setAttribute('aria-valuetext',Math.floor(state.elapsed)+' min roulées sur '+state.total+' min prévues');
 }
 return state;
}
