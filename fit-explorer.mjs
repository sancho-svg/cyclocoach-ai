// Display-only, bounded sampling of the selected original FIT in elapsed time.
// No performance estimate, gap filling, database mutation or network request.
export const TRACE_METRICS=Object.freeze({
 alt:{label:'Altitude',unit:'m',color:'#82d8c6',min:-500,max:9000,decimals:0},
 speed:{label:'Vitesse',unit:'km/h',color:'#84b9f1',min:0,max:150,decimals:1},
 hr:{label:'FC',unit:'bpm',color:'#f49bab',min:25,max:250,decimals:0},
 cadence:{label:'Cadence',unit:'tr/min',color:'#e4c57c',min:0,max:220,decimals:0}
});
const valid=(v,m)=>Number.isFinite(v)&&v>=m.min&&v<=m.max;
const fmt=(v,n=0)=>Number.isFinite(v)?v.toLocaleString('fr-FR',{maximumFractionDigits:n}):'—';
export function elapsedLabel(seconds){
 const t=Math.max(0,Math.floor(seconds)),h=Math.floor(t/3600),m=Math.floor(t/60)%60,s=t%60;
 return (h?h+' h ':'')+String(m).padStart(2,'0')+' min'+(s?' '+String(s).padStart(2,'0')+' s':'');
}
export function buildFitTrace(records,{limit=240}={}){
 if(!Array.isArray(records)||!Number.isInteger(limit)||limit<2||limit>480)return null;
 let start=Infinity,end=-Infinity;
 for(const r of records)if(Number.isFinite(r?.time)){start=Math.min(start,r.time);end=Math.max(end,r.time)}
 if(!Number.isFinite(start)||!Number.isFinite(end)||end-start>7*86400)return null;
 const duration=end-start,step=Math.max(1,Math.ceil((duration+1)/limit)),n=Math.floor(duration/step)+1;
 const bins=Array.from({length:n},(_,i)=>({at:i*step,count:0,values:Object.fromEntries(Object.keys(TRACE_METRICS).map(k=>[k,{sum:0,count:0}]))}));
 for(const r of records){
  if(!Number.isFinite(r?.time))continue;const i=Math.min(n-1,Math.floor((r.time-start)/step)),b=bins[i];if(!b)continue;b.count++;
  for(const [k,m] of Object.entries(TRACE_METRICS))if(valid(r[k],m)){b.values[k].sum+=r[k];b.values[k].count++}
 }
 const points=bins.map(b=>({at:b.at,count:b.count,values:Object.fromEntries(Object.entries(b.values).map(([k,v])=>[k,v.count?v.sum/v.count:null])),counts:Object.fromEntries(Object.entries(b.values).map(([k,v])=>[k,v.count]))}));
 return {duration,step,points,available:Object.keys(TRACE_METRICS).filter(k=>points.some(p=>Number.isFinite(p.values[k])))};
}
const chartBox={left:34,right:336,top:15,bottom:112};
export function fitGraph(model,metric,cursor){
 const m=TRACE_METRICS[metric];if(!m||!model?.points?.length)return '';
 const rows=model.points,valid=rows.filter(p=>Number.isFinite(p.values[metric]));
 if(!valid.length)return '<p class="fit-empty">Aucune mesure valide pour cet indicateur.</p>';
 const pad=Math.max(1,Math.abs(Math.max(...valid.map(p=>p.values[metric])))*.015),lo=Math.min(...valid.map(p=>p.values[metric])),hi=Math.max(...valid.map(p=>p.values[metric]));
 const min=Math.max(m.min,lo-Math.max(pad,(hi-lo)*.08)),max=Math.min(m.max,hi+Math.max(pad,(hi-lo)*.08));
 const span=Math.max(.001,max-min),{left,right,top,bottom}=chartBox,x=i=>rows.length===1?(left+right)/2:left+(right-left)*i/(rows.length-1),y=v=>bottom-(bottom-top)*(v-min)/span;
 let runs=[],run=[];rows.forEach((p,i)=>{const v=p.values[metric];if(Number.isFinite(v))run.push([x(i),y(v)]);else if(run.length){runs.push(run);run=[]}});if(run.length)runs.push(run);
 const lines=runs.map(r=>r.length===1?'<circle cx="'+r[0][0]+'" cy="'+r[0][1]+'" r="2" fill="'+m.color+'"/>':'<polyline points="'+r.map(([a,b])=>a.toFixed(2)+','+b.toFixed(2)).join(' ')+'" fill="none" stroke="'+m.color+'" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>').join('');
 const ticks=[0,.5,1].map(f=>{const py=bottom-f*(bottom-top),v=min+f*span;return '<path d="M'+left+' '+py+'H'+right+'" stroke="#597588" stroke-opacity=".44"/><text x="'+(left-6)+'" y="'+(py+3)+'" text-anchor="end">'+fmt(v,m.decimals)+'</text>'}).join('');
 const c=Math.min(rows.length-1,Math.max(0,Math.round(cursor)||0)),px=x(c),cv=rows[c].values[metric],mark='<path d="M'+px+' '+top+'V'+bottom+'" stroke="white" stroke-width="1.3" stroke-dasharray="3 3"/>'+(Number.isFinite(cv)?'<circle cx="'+px+'" cy="'+y(cv)+'" r="4" fill="'+m.color+'" stroke="white" stroke-width="1.5"/>':'');
 return '<svg viewBox="0 0 350 140" role="img" aria-label="'+m.label+' par temps écoulé ; lacunes non reliées"><g font-size="9.5" fill="#d1dfeb">'+ticks+'<text x="'+left+'" y="132">0 min</text><text x="'+right+'" y="132" text-anchor="end">'+elapsedLabel(model.duration)+'</text></g>'+lines+mark+'</svg>';
}
export function traceHeader(model,metric,cursor){
 const p=model.points[cursor],m=TRACE_METRICS[metric];return '<div class="fit-readout"><span>'+elapsedLabel(p.at)+' écoulées</span><strong style="color:'+m.color+'">'+fmt(p.values[metric],m.decimals)+' <small>'+m.unit+'</small></strong></div>';
}
export function traceValues(model,cursor){const p=model.points[cursor];return Object.entries(TRACE_METRICS).map(([k,m])=>'<div class="fit-value"><span style="color:'+m.color+'">'+m.label+'</span><strong>'+fmt(p.values[k],m.decimals)+' <small>'+m.unit+'</small></strong></div>').join('')}
export function explorerHTML(model){
 const metric=model.available[0],cursor=model.points.findIndex(p=>Number.isFinite(p.values[metric]));
 if(!metric||cursor<0)return '<p class="fit-empty">Ce fichier ne contient pas de mesures horodatées exploitables.</p>';
 return '<div class="fit-surface"><div class="fit-tabs" aria-label="Courbe à explorer">'+Object.entries(TRACE_METRICS).map(([k,m])=>'<button type="button" data-trace-metric="'+k+'" aria-pressed="'+(k===metric)+'" '+(model.available.includes(k)?'':'disabled')+'>'+m.label+'</button>').join('')+'</div><div class="fit-chart-head">'+traceHeader(model,metric,cursor)+'</div><div class="fit-graph">'+fitGraph(model,metric,cursor)+'</div><label class="fit-scrub-label">Explorer le temps écoulé<input class="fit-scrub" type="range" min="0" max="'+(model.points.length-1)+'" step="1" value="'+cursor+'"></label><div class="fit-values">'+traceValues(model,cursor)+'</div></div><p class="fit-note">Moyennes des enregistrements FIT par intervalle de '+model.step+' s, arrêts inclus lorsqu’ils sont enregistrés. — : donnée absente. Aucun lissage entre les intervalles non renseignés.</p>';
}
