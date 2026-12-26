// Presentation-only chart. Actual monthly values; missing months and measurements are not zero.
import {monthly} from './progress.mjs';
const labels={km:{label:'Distance',unit:'km',count:'kmCount',scale:1,decimals:1,barDecimals:0},gain:{label:'Dénivelé',unit:'m',count:'gainCount',scale:1,decimals:0},seconds:{label:'Durée',unit:'h',count:'timeCount',scale:3600,decimals:1}};
const fmt=(x,n=0)=>Number.isFinite(x)?x.toLocaleString('fr-FR',{maximumFractionDigits:n}):'—';
const keyOf=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
const monthShort=d=>d.toLocaleDateString('fr-FR',{month:'short'}).replace(/\.$/,'');
export function volumeSeries(reports,{metric='km',months=6,now=new Date()}={}){
 if(!Object.hasOwn(labels,metric)||![6,12].includes(months)||!Number.isFinite(+now))throw Error('GRAPHIQUE_INVALIDE');
 const config=labels[metric],byMonth=new Map(monthly(reports.filter(r=>Number.isFinite(Date.parse(r.date))&&Date.parse(r.date)<=+now)).map(m=>[m.month,m]));
 const slots=[];
 for(let i=months-1;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1),key=keyOf(d),row=byMonth.get(key),known=row?.[config.count]??0,count=row?.count??0;const value=known&&Number.isFinite(row?.[metric])?row[metric]/config.scale:null;
  slots.push({key,label:monthShort(d),full:d.toLocaleDateString('fr-FR',{month:'long',year:'numeric'}),value,known,count,current:i===0,partial:known<count});}
 const max=Math.max(0,...slots.map(x=>x.value??0)),valid=slots.filter(x=>x.value!==null),total=valid.length?valid.reduce((sum,x)=>sum+x.value,0):null;
 return {metric,months,config,slots,max,total,known:slots.reduce((s,x)=>s+x.known,0),count:slots.reduce((s,x)=>s+x.count,0)};
}
export function volumeChart(reports,options={}){
 const s=volumeSeries(reports,options),{metric,months,config}=s;
 const chart= s.slots.map(x=>{
  const percent=x.value!==null&&s.max>0?Math.max(0,Math.min(100,100*x.value/s.max)):0;
  const title=`${x.full} : ${x.value===null?'donnée non disponible':fmt(x.value,config.decimals)+' '+config.unit}${x.count?' · '+x.known+'/'+x.count+' sorties renseignées':' · aucune sortie enregistrée'}${x.current?' · mois en cours':''}`;
  // All text is derived from fixed labels, numeric data and Intl dates, not file names.
  return `<div class="volume-col${x.current?' current':''}${x.partial?' partial':''}" role="listitem" aria-label="${title}"><strong>${x.value===null?'—':fmt(x.value,config.barDecimals??config.decimals)}${x.partial&&x.value!==null?'<sup>*</sup>':''}</strong><div class="volume-track"><div class="volume-fill${x.value===null?' unknown':x.value===0?' zero':''}" style="height:${percent}%"></div></div><span>${x.label}</span>${x.current?'<small>en cours</small>':''}</div>`;
 }).join('');
 const metricButtons=Object.entries(labels).map(([k,v])=>`<button type="button" data-volume-metric="${k}" aria-pressed="${k===metric}"${k===metric?' class="selected"':''}>${v.label}</button>`).join('');
 const periodButtons=[6,12].map(m=>`<button type="button" data-volume-months="${m}" aria-pressed="${m===months}"${m===months?' class="selected"':''}>${m} mois</button>`).join('');
 return `<div class="volume-controls"><div class="volume-switch" aria-label="Indicateur">${metricButtons}</div><div class="volume-period" aria-label="Période">${periodButtons}</div></div><div class="volume-total"><div><span>${config.label} ${s.known<s.count?'connue':'enregistrée'}</span><strong>${fmt(s.total,config.decimals)} <small>${config.unit}</small></strong></div><span>${s.count} sortie(s)${s.known<s.count?' · '+s.known+' renseignées':''}</span></div><div class="volume-chart-scroll"><div class="volume-chart ${months===12?'twelve':''} metric-${metric}" role="list" aria-label="${config.label} mensuelle, ${config.unit}">${chart}</div></div><p class="chart-foot">${s.slots.some(x=>x.partial)?'* Total partiel : certaines mesures manquent. ':''}${metric==='km'?'Barres arrondies au km. ':''}— : donnée absente, pas zéro. Mois courant incomplet.</p>`;
}
export function coverageBar(metric){
 if(!metric?.total)return '';
 const percent=100*metric.known/metric.total;
 return `<div class="history-coverage"><div class="coverage-track" role="meter" aria-label="Sorties avec distance renseignée" aria-valuemin="0" aria-valuemax="${metric.total}" aria-valuenow="${metric.known}"><i style="width:${percent}%"></i></div><span>${metric.known} / ${metric.total} distances renseignées</span></div>`;
}
