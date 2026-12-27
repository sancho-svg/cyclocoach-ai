import {descentPair} from './descent.mjs';
import {matchedBands} from './matched-pair.mjs';
// Display-only, two original FIT summaries. No writes or inferred sporting judgments.
import {esc,measure,rideChoices} from './workspace.mjs';
import {labels} from './sport.mjs';
const number=v=>Number.isFinite(v)&&v>=0?v:null;
const fmt=(x,n=1)=>Number.isFinite(x)?x.toLocaleString('fr-FR',{maximumFractionDigits:n}):'—';
const signed=(x,n)=>{if(!Number.isFinite(x))return '—';const v=Math.round((x+Number.EPSILON)*10**n)/10**n;return (v>0?'+':'')+fmt(v===0?0:v,n)};
const date=r=>Number.isFinite(Date.parse(r?.date))?new Date(r.date).toLocaleDateString('fr-FR')+' '+new Date(r.date).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'Date inconnue';
export const PAIR_METRICS=Object.freeze({speed:{label:'Vitesse',unit:'km/h',decimals:1},vam:{label:'VAM',unit:'m/h',decimals:0},hr:{label:'FC',unit:'bpm',decimals:0,coverage:'hrCoverage'},cadence:{label:'Cadence',unit:'tr/min',decimals:0,coverage:'cadenceCoverage'}});
const summaryFields=[['km','Distance','km',1,1],['gain','D+','m',0,1],['seconds','Durée','min',0,60],['speed','Vitesse','km/h',1,1],['hr','FC moy.','bpm',0,1],['cadence','Cadence','tr/min',0,1]];
export function pairSummary(a,b){
 return summaryFields.map(([key,label,unit,n,scale])=>{const x=number(a?.summary?.[key]),y=number(b?.summary?.[key]),av=x===null?null:x/scale,bv=y===null?null:y/scale;return {key,label,unit,n,a:av,b:bv,delta:av===null||bv===null?null:av-bv}});
}
function bandValue(b,key){
 const m=PAIR_METRICS[key],v=number(b?.[key]),seconds=number(b?.seconds);
 if(!b||key==='vam'&&b.label===labels[0]||seconds===null||seconds<120||v===null||m.coverage&&(!Number.isFinite(b[m.coverage])||b[m.coverage]<80||b[m.coverage]>100))return null;
 return v;
}
export function pairBands(a,b,key='speed'){
 if(!Object.hasOwn(PAIR_METRICS,key))return [];
 return labels.map(label=>{const x=Array.isArray(a?.bands)?a.bands.find(v=>v?.label===label):null,y=Array.isArray(b?.bands)?b.bands.find(v=>v?.label===label):null,av=bandValue(x,key),bv=bandValue(y,key);return {label,a:av,b:bv,aSeconds:number(x?.seconds),bSeconds:number(y?.seconds),delta:av===null||bv===null?null:av-bv}});
}
export function pairResult(a,b,key='speed',mode='descriptive'){
 if(!a||!b||a===b)return '<p class="pair-empty">Choisis une autre sortie FIT pour la comparer à la sortie sélectionnée.</p>';
 const validKey=Object.hasOwn(PAIR_METRICS,key)?key:'speed',m=PAIR_METRICS[validKey],matched=mode==='matched',rows=matched?matchedBands(a,b,validKey):pairBands(a,b,validKey),max=Math.max(1,...rows.flatMap(r=>[r.a??0,r.b??0]));
 const value=v=>measure(v,m.unit,m.decimals),time=s=>s===null?'—':fmt(s/60,1)+' min',delta=(v,n)=>Number.isFinite(v)?signed(v,n):'—';
 const bar=(v,k)=>'<div class="pair-bar-row"><span>'+k+'</span><div class="pair-bar-track">'+(v===null?'':'<i class="pair-bar-'+k.toLowerCase()+'" style="width:'+100*v/max+'%"></i>')+'</div><b>'+value(v)+'</b></div>';
 const comparable=rows.filter(r=>Number.isFinite(r.delta)),near=comparable.filter(r=>Math.abs(r.delta)<(validKey==='vam'?1:validKey==='speed'?.1:1)),higher=comparable.filter(r=>!near.includes(r)&&r.delta>0),lower=comparable.filter(r=>!near.includes(r)&&r.delta<0);
 const sentence=(list,way)=>list.length?'A '+(validKey==='hr'?'a une FC':'a un indicateur')+' '+way+' que B sur '+list.map(r=>r.label+' ('+signed(r.delta,m.decimals)+' '+m.unit+')').join(', ')+'. ':'';
 const conclusion='<div class="coach-conclusion pair-conclusion"><h3>Ce que le coach constate</h3><p>'+(!comparable.length?'Aucune classe de pente suffisamment comparable pour cet indicateur.':sentence(higher,'plus élevé')+sentence(lower,'plus faible')+(near.length?'Écarts minimes sur '+near.map(r=>r.label).join(', ')+'.':''))+'</p><small>'+esc(m.label)+' · '+(matched?'pente et FC proches':'comparaison descriptive')+'. Ne suffit pas à prouver un progrès.</small></div>';
 return conclusion+'<div class="pair-date-legend"><div><i class="pair-key-a"></i><strong>A · '+esc(date(a))+'</strong></div><div><i class="pair-key-b"></i><strong>B · '+esc(date(b))+'</strong></div></div><table class="pair-summary"><thead><tr><th>Indicateur</th><th>A</th><th>B</th><th>Écart A−B</th></tr></thead><tbody>'+pairSummary(a,b).map(r=>'<tr><th scope="row">'+r.label+' <small>'+r.unit+'</small></th><td>'+fmt(r.a,r.n)+'</td><td>'+fmt(r.b,r.n)+'</td><td>'+delta(r.delta,r.n)+'</td></tr>').join('')+'</tbody></table><h3>'+(matched?'Pente et FC proches · appariées':'Par classe de pente estimée')+'</h3>'+(matched?'<p class="pair-method">Même pente arrondie et même tranche cardiaque de 5 bpm ; portions pédalées et mesures FIT valides. Échelle commune par indicateur.</p>':'')+'<div class="pair-band-list">'+rows.map(r=>'<div class="pair-band-card"><div class="pair-band-head"><strong>'+esc(r.label)+'</strong><span>Écart : '+(r.delta===null?'—':delta(r.delta,m.decimals)+' '+m.unit)+'</span></div>'+bar(r.a,'A')+bar(r.b,'B')+'<small>'+(matched?'Commun '+time(r.sharedSeconds)+' · '+r.strataCount+' strate(s) · A '+time(r.aSeconds)+' / B '+time(r.bSeconds):'Temps qualifié : A '+time(r.aSeconds)+' · B '+time(r.bSeconds))+(r.delta===null?' · comparaison non établie':'')+'</small></div>').join('')+'</div><p class="pair-note">'+(matched?'Comparaison appariée descriptive : au moins 30 s par strate dans chacune des sorties et 2 min de durée commune cumulée par classe. Les moyennes A et B sont pondérées par la durée commune (la plus courte de chaque strate). Les anciennes cellules sans cadence détaillée ne permettent pas de comparaison de cadence ; couverture détaillée ≥ 80 %.':'Comparaison descriptive : classes de pente estimées, au moins 2 min qualifiées par sortie pour la classe, couverture ≥ 80 % pour FC et cadence.')+' VAM au plat non évaluée ; descente traitée séparément en mode descriptif. Les différences de parcours, d’altitude, de vent, de fatigue et d’effort ne sont pas neutralisées. Un écart ne prouve pas une progression.</p>'+(matched?'':descentPair(a,b));
}
export function pairPanel(reports,index,otherIndex,key='speed',mode='descriptive'){
 const choices=rideChoices(reports).filter(x=>x.index!==index),other=choices.some(x=>x.index===otherIndex)?otherIndex:null;
 return '<section class="pair-panel"><h2>Comparer deux sorties FIT</h2><p class="section-intro">La sortie sélectionnée est A. Choisis librement la sortie B, même sur un autre parcours.</p><label>Sortie B<select id="pairRide" '+(choices.length?'':'disabled')+'><option value="" '+(other===null?'selected':'')+'>Choisis une autre sortie</option>'+choices.map(x=>'<option value="'+x.index+'" '+(x.index===other?'selected':'')+'>'+esc(x.label)+'</option>').join('')+'</select></label><label>Méthode de comparaison<select id="pairMode"><option value="descriptive" '+(mode!=='matched'?'selected':'')+'>Toutes les portions qualifiées</option><option value="matched" '+(mode==='matched'?'selected':'')+'>Pente et FC proches</option></select></label><label>Indicateur par pente<select id="pairMetric">'+Object.entries(PAIR_METRICS).map(([v,m])=>'<option value="'+v+'" '+(v===key?'selected':'')+'>'+m.label+' · '+m.unit+'</option>').join('')+'</select></label><div id="pairResult">'+pairResult(reports[index],other===null?null:reports[other],key,mode)+'</div></section>';
}
