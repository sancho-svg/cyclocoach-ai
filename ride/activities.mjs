import {listObservedActivities,readObservedActivity} from './activity-store.mjs';
import {activityGPX} from './activity-capture.mjs';
const $=id=>document.getElementById(id);
const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const time=n=>Number.isFinite(n)?Math.floor(n/3600000)+' h '+Math.floor(n/60000%60)+' min':'—';
const date=t=>new Date(t).toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short'});
const scope=()=>isSecureContext&&window.top===window.self&&(location.origin==='https://sancho-svg.github.io'||['localhost','127.0.0.1','[::1]'].includes(location.hostname))&&location.pathname==='/cyclocoach-ai/ride/activities.html'&&!location.search&&!location.hash;
function download(content,type,file){
 const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=file;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b}
function item(s){
 const card=document.createElement('article');card.className='observed-card';const h=document.createElement('h3');h.textContent=date(s.startedAt);const p=document.createElement('p');p.textContent=(s.routeName?s.routeName+' · ':'')+fmt(s.distanceM===null?null:s.distanceM/1000,2)+' km observés · '+time(s.elapsedMs)+' · '+s.gpsPoints+' points GPS'+(s.truncated?' · enregistrement limité':'');const details=document.createElement('small');details.textContent='FC : '+s.heartPoints+' mesures · cadence : '+s.cadencePoints+' mesures';card.append(h,p,details);
 const actions=document.createElement('div');actions.className='observed-actions';
 async function exp(kind,b){b.disabled=true;try{const r=await readObservedActivity(s.id);if(!r)throw Error('ABSENTE');if(kind==='json')download(JSON.stringify(r),'application/json','CycloCoach-activite-'+s.id+'.json');else{const g=activityGPX(r);if(!g){$('activityListStatus').textContent='Pas de trace GPS continue exportable pour cette activité.';return}download(g,'application/gpx+xml','CycloCoach-activite-'+s.id+'.gpx')}$('activityListStatus').textContent='Export préparé.'}catch{$('activityListStatus').textContent='Export impossible. Réessaie.'}finally{b.disabled=false}}
 const j=button('Exporter les mesures',()=>void exp('json',j)),g=button('Exporter GPX observé',()=>void exp('gpx',g));g.disabled=s.gpsPoints<2;actions.append(j,g);card.append(actions);return card
}
if(!scope())$('activityListStatus').textContent='Adresse non autorisée.';
else listObservedActivities().then(rows=>{$('activityListStatus').textContent=rows.length?rows.length+' activité(s) sauvegardée(s)':'Aucune activité CycloCoach sauvegardée.';for(const s of rows)$('activityList').append(item(s))}).catch(()=>{$('activityListStatus').textContent='Stockage local indisponible.'});
