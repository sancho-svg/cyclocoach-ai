// Display-only reference scale. Never selects a cadence target or infers slope.
const MIN=75,MAX=105;
export const CADENCE_REFERENCES=Object.freeze({climb:Object.freeze([89,91]),flat:Object.freeze([93,96])});
const pct=v=>(v-MIN)/(MAX-MIN)*100;
export function cadenceReference(value){
 const valid=Number.isFinite(value)&&(value===0||value>=15&&value<=220);
 const state=!valid?'missing':value<MIN?'below':value>MAX?'above':'observed';
 const label='Repères indicatifs : montée 89 à 91, plat 93 à 96 tours par minute ; pente non qualifiée. '+(!valid?'Mesure indisponible.':'Cadence mesurée : '+Math.round(value)+' tours par minute'+(state==='observed'?'.':' ; hors échelle de 75 à 105.'));
 return {state,position:state==='observed'?pct(value):null,label};
}
export function renderCadenceReference(el,value){
 const m=cadenceReference(value),marker=el.querySelector('.cadence-marker'),outside=el.querySelector('.cadence-outside');
 el.dataset.state=m.state;el.setAttribute('aria-label',m.label);
 marker.hidden=m.position===null;
 if(m.position!==null)marker.style.left=m.position+'%';else marker.style.removeProperty('left');
 outside.hidden=!['below','above'].includes(m.state);
}
