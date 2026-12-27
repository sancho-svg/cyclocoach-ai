// Exact rolling 24-hour windows, same selection as the existing dashboard.
// All values are observed totals, not physiological estimates.
import {observedTotals} from './progress.mjs';
export const ROLLING_DAYS=[7,30,90,365];
const day=86400000,fmt=(v,n=1)=>Number.isFinite(v)?v.toLocaleString('fr-FR',{maximumFractionDigits:n}):'—';
export function rollingComparison(rs,days,now=Date.now()){
 if(!ROLLING_DAYS.includes(days)||!Number.isFinite(now))throw Error('Période invalide');
 const start=now-days*day,prior=start-days*day;
 const rows=rs.map(r=>[r,Date.parse(r.date)]).filter(([,t])=>Number.isFinite(t));
 const current=observedTotals(rows.filter(([,t])=>t>=start&&t<=now).map(([r])=>r));
 const previous=observedTotals(rows.filter(([,t])=>t>=prior&&t<start).map(([r])=>r));
 return {current,previous};
}
const meta=[['km','Distance','km',1,1],['gain','Dénivelé','m',1,0],['seconds','Temps roulant','h',3600,1]];
export function insightsHTML(rs,days=30,now=Date.now()){
 const {current,previous}=rollingComparison(rs,days,now);
 return '<div class="insight-switch" aria-label="Période glissante">'+ROLLING_DAYS.map(n=>'<button type="button" data-insight-days="'+n+'" aria-pressed="'+(n===days)+'">'+n+' j</button>').join('')+'</div><div class="insight-top"><div><span>Derniers '+days+' jours</span><strong>'+current.count+' <small>sorties</small></strong></div><div><span>Période précédente</span><strong>'+previous.count+' <small>sorties</small></strong></div></div><div class="insight-legend"><span><i></i>Actuel</span><span><i></i>Précédent</span></div>'+meta.map(([key,label,unit,scale,n])=>{
  const a=current[key],b=previous[key],av=Number.isFinite(a.value)?a.value/scale:null,bv=Number.isFinite(b.value)?b.value/scale:null,max=Math.max(av??0,bv??0,1);
  const delta=a.total>0&&b.total>0&&!a.missing&&!b.missing&&Number.isFinite(av)&&bv>0?100*(av/bv-1):null;
  const row=(v,x,old)=>'<div class="insight-bar-row"><div class="insight-track'+(v===null?' missing':'')+'">'+(v===null?'':'<i class="'+(old?'previous':'current')+'" style="width:'+100*v/max+'%"></i>')+'</div><span>'+fmt(v,n)+' '+unit+'</span></div>'+(x.missing?'<small>'+x.known+' / '+x.total+' sorties renseignées</small>':'');
  return '<div class="insight-metric"><div class="insight-label"><h3>'+label+'</h3><span>'+(delta===null?'Écart non estimable':(delta>0?'+':'')+fmt(delta,1)+' %')+'</span></div>'+row(av,a,false)+row(bv,b,true)+'</div>';
 }).join('')+'<p class="insight-foot">Comparaison des volumes enregistrés sur deux périodes de même durée. Aucun écart calculé lorsque des mesures manquent ou lorsque la référence est nulle. L’absence de FIT ne signifie pas repos.</p>';
}
