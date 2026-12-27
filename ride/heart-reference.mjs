// Display-only comparison with an existing prescribed phase. No new HR target or correction.
const validHR=v=>Number.isFinite(v)&&v>=25&&v<=250;
export function heartReference(value,phase,active){
 if(active!==true||phase?.state!=='ACTIVE'||!Array.isArray(phase.hr)||phase.hr.length!==2||!phase.hr.every(validHR)||phase.hr[0]>phase.hr[1])return null;
 const [low,high]=phase.hr,axisLow=Math.max(25,low-15),axisHigh=Math.min(250,high+15),pct=v=>(v-axisLow)/(axisHigh-axisLow)*100;
 const observed=validHR(value),state=!observed?'missing':value<low?'below':value>high?'above':'within';
 const position=observed&&value>=axisLow&&value<=axisHigh?pct(value):null;
 const edge=observed&&position===null?(value<axisLow?'left':'right'):null;
 const stateText={missing:'Mesure absente',below:'Sous la plage',within:'Dans la plage',above:'Au-dessus'}[state];
 return {state,stateText,measure:observed?Math.round(value):null,position,edge,bandStart:pct(low),bandEnd:pct(high),
  label:'FC prévue '+low+' à '+high+' bpm. '+(observed?'FC mesurée '+Math.round(value)+' bpm, '+stateText.toLowerCase()+(edge?' ; hors échelle':''):'Mesure indisponible')+'. Repère informatif.'};
}
export function renderHeartReference(el,value,phase,active){
 const m=heartReference(value,phase,active);el.hidden=!m;
 const band=el.querySelector('.heart-band'),marker=el.querySelector('.heart-marker'),edge=el.querySelector('.heart-edge');
 if(!m){delete el.dataset.state;marker.hidden=true;marker.style.removeProperty('left');edge.hidden=true;delete edge.dataset.side;el.removeAttribute('aria-label');return}
 el.dataset.state=m.state;el.setAttribute('aria-label',m.label);
 el.querySelector('.heart-reference-value').textContent=m.measure===null?'FC —':'FC '+m.measure;
 el.querySelector('.heart-reference-state').textContent=m.stateText;
 band.style.left=m.bandStart+'%';band.style.width=(m.bandEnd-m.bandStart)+'%';
 marker.hidden=m.position===null;if(marker.hidden)marker.style.removeProperty('left');else marker.style.left=m.position+'%';
 edge.hidden=m.edge===null;if(m.edge)edge.dataset.side=m.edge;else delete edge.dataset.side;
}
