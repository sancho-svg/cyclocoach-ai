// RC36 — descriptive answers from qualified, local FIT observations only.
// No changes to the rider's grid, prescriptions, original data or sensor controls.
import {labels} from './sport.mjs';
import {independentHistory,evaluate} from './evaluation.mjs';
import {descentStats} from './descent.mjs';
import {rollingComparison} from './dashboard-insights.mjs';
import {personalRecords} from './lab.mjs';
import {climbPeers} from './climb-peers.mjs';
import {esc,measure} from './workspace.mjs';

export const ANSWER_LIMITS=Object.freeze({rpmWidth:5,minRides:3,minSeconds:180,minRideSeconds:30,winFraction:2/3,performanceGap:.01,performanceTolerance:.03,hrGap:2});
const L=ANSWER_LIMITS,F=Number.isFinite,fmt=(v,n=1)=>F(v)?v.toLocaleString('fr-FR',{maximumFractionDigits:n}):'—';
const pct=(v,n=1)=>(v>0?'+':'')+fmt(v,n)+' %';
const rpmText=r=>r+'–'+Math.min(200,r+4)+' tr/min';
const between=(v,a,b)=>F(v)&&v>=a&&v<=b;
const gradeBand=g=>g===0?0:g<=2?1:g<=4?2:g<=6?3:g<=8?4:g<=10?5:6;
function valid(c,i){
 return c&&Number.isInteger(c.grade)&&between(c.grade,0,35)&&gradeBand(c.grade)===i&&Number.isInteger(c.rpm)&&between(c.rpm,0,200)&&c.rpm%5===0&&Number.isInteger(c.hr)&&between(c.hr,35,220)&&c.hr%5===0&&F(c.seconds)&&c.seconds>0&&F(c.meters)&&c.meters>0&&c.meters/c.seconds<=30.00001&&between(c.gain,0,c.meters*.350001)&&F(c.hrSum)&&between(c.hrSum/c.seconds,c.hr-1e-6,Math.min(220,c.hr+5)+1e-6);
}
const empty=()=>({seconds:0,meters:0,gain:0,hrSum:0});
function add(z,c){for(const k of Object.keys(empty()))z[k]+=c[k];return z}
function buildGroups(reports,i,mode,relaxed=false){
 const bins=new Map();
 // For cardiac comparisons, use the cell's mean speed (not an invented sample).
 // A log band of 5% is merely a search bucket; the final pair must be within 3%.
 reports.forEach((r,id)=>{
  for(const c of r.lab?.[i]??[]){
   if(!valid(c,i)||c.rpm===0)continue; // no coasting or unidentified cadence
   const speed=3.6*c.meters/c.seconds;
   const key=c.grade+':'+(mode==='heart'?Math.floor(Math.log(speed)/Math.log(relaxed?1.10:1.05)):Math.floor(c.hr/(relaxed?10:5))*(relaxed?10:5));
   if(!bins.has(key))bins.set(key,new Map());
   const group=bins.get(key);
   if(!group.has(c.rpm))group.set(c.rpm,new Map());
   const ride=group.get(c.rpm);
   ride.set(id,add(ride.get(id)??empty(),c));
  }
 });
 return [...bins.entries()].map(([key,group])=>({key,grade:Number(key.split(':')[0]),cells:[...group.entries()].map(([rpm,ride])=>{
  const rows=[...ride.values()].filter(z=>z.seconds>=(relaxed?10:L.minRideSeconds)),z=rows.reduce(add,empty());
  return {rpm,count:rows.length,...z,speed:z.meters*3.6/z.seconds,vam:i?z.gain*3600/z.seconds:null,hr:z.hrSum/z.seconds};
 }).filter(z=>z.count>=(relaxed?2:L.minRides)&&z.seconds>=(relaxed?60:L.minSeconds))})).filter(g=>g.cells.length>=2);
}
const closePerf=(a,b,k)=>a[k]>0&&b[k]>0&&Math.min(a[k],b[k])/Math.max(a[k],b[k])>=1-L.performanceTolerance-1e-9;
function performanceVote(g,k){
 const [a,b]=g.cells.filter(c=>c[k]>0).sort((a,b)=>b[k]-a[k]);
 if(!b)return null;
 if(a[k]/b[k]<1+L.performanceGap)return null;
 return {cell:a,other:b,delta:100*(a[k]/b[k]-1),grade:g.grade};
}
function heartVote(g,i){
 // Protect both speed and uphill VAM against the strongest observed cadence
 // in the stratum. A winner must also have a similar-performance rival.
 const maxSpeed=Math.max(...g.cells.map(c=>c.speed)),maxVam=i?Math.max(...g.cells.map(c=>c.vam)):null;
 const eligible=g.cells.filter(c=>c.speed>=maxSpeed*(1-L.performanceTolerance)&&(!i||c.vam>=maxVam*(1-L.performanceTolerance))).sort((a,b)=>a.hr-b.hr);
 const [a]=eligible;
 if(!a)return null;
 const rivals=eligible.slice(1).filter(b=>closePerf(a,b,'speed')&&(!i||closePerf(a,b,'vam')));
 const b=rivals[0];
 if(!b||b.hr-a.hr<L.hrGap)return null;
 return {cell:a,other:b,delta:b.hr-a.hr,grade:g.grade};
}
function consensus(groups,vote){
 if(!groups.length)return {status:'insufficient',total:0};
 const results=groups.map(vote).filter(Boolean),counts=new Map();
 for(const x of results){const a=counts.get(x.cell.rpm)??[];a.push(x);counts.set(x.cell.rpm,a)}
 const best=[...counts.values()].sort((a,b)=>b.length-a.length||a[0].cell.rpm-b[0].cell.rpm)[0];
 if(!best||best.length/groups.length<L.winFraction)return {status:'variable',total:groups.length};
 const span=xs=>[Math.min(...xs),Math.max(...xs)];
 return {status:best.length>=2?'trend':'tentative',rpm:best[0].cell.rpm,total:groups.length,votes:best.length,minRides:Math.min(...best.map(v=>Math.min(v.cell.count,v.other.count))),speed:span(best.map(x=>x.cell.speed)),vam:best[0].cell.vam===null?null:span(best.map(x=>x.cell.vam)),hr:span(best.map(x=>x.cell.hr)),delta:span(best.map(x=>x.delta)),speedDelta:span(best.map(x=>100*(x.cell.speed/x.other.speed-1))),vamDelta:best[0].cell.vam===null?null:span(best.map(x=>100*(x.cell.vam/x.other.vam-1)))};
}
export function cadenceAnswers(input){
 const reports=independentHistory(input.filter(r=>r&&F(Date.parse(r.date))));
 return labels.map((label,i)=>{
  const performance=buildGroups(reports,i,'speed'),heart=buildGroups(reports,i,'heart');
  return {label,speed:consensus(performance,g=>performanceVote(g,'speed')),vam:i?consensus(performance,g=>performanceVote(g,'vam')):{status:'na'},heart:consensus(heart,g=>heartVote(g,i))};
 });
}
// Strict result first. For an empty strict comparison, explore wider cardiac
// strata and shorter exposures, never replacing contradictory strict votes.
// Even if no winner is supported, show the measured cadence and use count.
export function adaptiveCadenceAnswers(input){
 const reports=independentHistory(input.filter(r=>r&&F(Date.parse(r.date))));
 const strict=cadenceAnswers(reports);
 return strict.map((g,i)=>{
  const cells=new Map();let seconds=0,count=0;
  for(const r of reports){
   let used=false;
   for(const c of r.lab?.[i]??[]){if(!valid(c,i)||c.rpm===0)continue;cells.set(c.rpm,(cells.get(c.rpm)??0)+c.seconds);seconds+=c.seconds;used=true;}
   if(used)count++;
  }
  const top=[...cells.entries()].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0];
  const bands=reports.map(r=>r.bands?.[i]).filter(b=>b&&b.seconds>=10&&F(b.cadence)&&b.cadenceCoverage>=50).sort((a,b)=>a.cadence-b.cadence);
  const mid=bands.length?bands.length%2?bands[bands.length>>1].cadence:(bands[(bands.length>>1)-1].cadence+bands[bands.length>>1].cadence)/2:null;
  const observed={rpm:top?.[0],seconds,count,typical:mid,bandCount:bands.length,bandSeconds:bands.reduce((s,b)=>s+b.seconds*b.cadenceCoverage/100,0)};
  const performance=()=>buildGroups(reports,i,'speed',true),heart=()=>buildGroups(reports,i,'heart',true);
  const relax=(x,groups,vote)=>{
   if(x.status==='na'||x.status==='trend'||x.status==='tentative')return {...x,observed};
   if(x.status==='insufficient'){
    const v=consensus(groups(),vote);
    if(v.status==='trend'||v.status==='tentative')return {...v,status:'exploratory',observed};
   }
   return {...x,observed};
  };
  return {...g,speed:relax(g.speed,performance,x=>performanceVote(x,'speed')),vam:relax(g.vam,performance,x=>performanceVote(x,'vam')),heart:relax(g.heart,heart,x=>heartVote(x,i))};
 });
}
export function descentAnswer(input,includeShort=false){
 const stats=independentHistory(input).map(descentStats).filter(x=>x&&(includeShort?x.seconds>0:!x.short));
 const total=(a,k)=>a.reduce((s,x)=>s+x[k],0);
 const cad=stats.filter(x=>F(x.cadence)&&F(x.cadCoverage)&&x.pedalSeconds>0),hr=stats.filter(x=>F(x.hr)&&F(x.hrCoverage)),coast=stats.filter(x=>F(x.coast)&&F(x.cadCoverage));
 const hrSeconds=hr.reduce((s,x)=>s+x.seconds*x.hrCoverage,0),knownCad=coast.reduce((s,x)=>s+x.seconds*x.cadCoverage,0);
 return {count:stats.length,speed:stats.length?3600*total(stats,'km')/total(stats,'seconds'):null,cadence:cad.length?cad.reduce((s,x)=>s+x.cadence*x.pedalSeconds,0)/total(cad,'pedalSeconds'):null,hr:hrSeconds?hr.reduce((s,x)=>s+x.hr*x.seconds*x.hrCoverage,0)/hrSeconds:null,coast:knownCad?100*total(coast,'coastSeconds')/knownCad:null,cadCount:cad.length,hrCount:hr.length,coastCount:coast.length};
}
const row=(label,headline,sub='')=>'<div class="answer-row"><span>'+esc(label)+'</span><strong>'+esc(headline)+'</strong>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</div>';
const interval=(v,unit,n=0)=>!v?'—':fmt(v[0],n)+(Math.round(v[0]*10**n)!==Math.round(v[1]*10**n)?' à '+fmt(v[1],n):'')+' '+unit;
function answerRow(label,x,kind){
 if(x.status==='na')return row(label,'Non applicable','La VAM ascendante n’est pas un indicateur sur ce terrain.');
 if(x.status==='insufficient'||x.status==='variable'){
  const o=x.observed;
  if(o&&F(o.rpm))return row(label,x.status==='variable'?'Résultats variables · '+rpmText(o.rpm):rpmText(o.rpm)+' · plage la plus roulée','Ce n’est pas une cadence optimale : '+o.count+' sorties, '+fmt(o.seconds/60,0)+' min avec cadence et FC appariées. '+(x.status==='variable'?x.total+' comparaisons trop proches ou discordantes.':'Aucun avantage comparatif net établi.'));
  if(o&&F(o.typical))return row(label,measure(o.typical,'tr/min',0)+' · cadence habituelle','Médiane de '+o.bandCount+' sorties avec cadence mesurée, '+fmt(o.bandSeconds/60,0)+' min couvertes. Aucun classement de performance sans FC appariée.');
  return row(label,'Capteur ou terrain non mesuré','Aucune cadence exploitable pour cette classe dans les FIT examinés.');
 }
 const signedSpan=v=>pct(v[0])+(Math.round(v[0]*10)!==Math.round(v[1]*10)?' à '+pct(v[1]):'');
 const info=(kind==='heart'?'FC inférieure de '+interval(x.delta,'bpm',1)+' ; vitesse '+signedSpan(x.speedDelta)+(x.vamDelta?' · VAM '+signedSpan(x.vamDelta):'')+' (écarts face à la cadence comparée, tolérance 3 %). Valeurs : '+interval(x.speed,'km/h',1)+(x.vam?' · '+interval(x.vam,'m/h'):''):kind==='vam'?interval(x.vam,'m/h')+' · '+interval(x.hr,'bpm'):interval(x.speed,'km/h',1)+' · '+interval(x.hr,'bpm'))+'. '+(x.status==='exploratory'?'Comparaison exploratoire (critères élargis)':x.status==='tentative'?'Indice à confirmer':'Tendance observée')+' : '+x.votes+'/'+x.total+' comparaison(s), ≥ '+x.minRides+' sorties par cadence et comparaison.';
 return row(label,rpmText(x.rpm),info);
}
export function answersHTML(reports,results=cadenceAnswers(reports),excluded=0,focus='vam'){
 const qualified=descentAnswer(reports),d=qualified.count?qualified:descentAnswer(reports,true),shortNote=!qualified.count&&d.count?" Descentes courtes cumulées : observation indicative.":"";
 const kinds=[['vam','VAM'],['speed','Vitesse'],['heart','Préserver ma FC']];
 const selected=kinds.some(([k])=>k===focus)?focus:'vam';
 const filter='<div class="answer-switch" role="group" aria-label="Ma question">'+kinds.map(([k,label])=>'<button type="button" data-answer-focus="'+k+'" aria-pressed="'+(k===selected)+'">'+label+'</button>').join('')+'</div>';
 const detail=(k,html)=>'<div data-answer-kind="'+k+'"'+(k===selected?'':' hidden')+'>'+html+'</div>';
 return '<section class="coach-answers"><h2>Mes réponses personnalisées</h2><p>'+reports.length+' FIT vérifiés disponibles'+(excluded?' · '+excluded+' non recalculé(s), exclus':'')+'. Voici ce que tes mesures permettent de conclure, par pente.</p>'+filter+'<div class="answer-card answer-descent"><h3>Descente</h3>'+detail('vam',row('VAM ascendante','Non applicable'))+detail('speed',row('Vitesse observée',measure(d.speed,'km/h',1),d.count+' sortie(s) avec descente qualifiée.'+shortNote))+detail('heart',row('FC observée',measure(d.hr,'bpm',0),d.hrCount+' sortie(s) avec FC suffisamment couverte.'+shortNote))+row('Cadence en pédalant',F(d.cadence)?measure(d.cadence,'tr/min',0):'Non déterminée',F(d.cadence)?d.cadCount+' sortie(s) avec cadence suffisamment couverte.'+shortNote:'Cadence non mesurée sur les portions qualifiées.')+row('Roue libre',measure(d.coast,'%',0),d.coastCount+' sortie(s) avec cadence suffisamment couverte.')+'<p>En descente, pas de cadence optimale ni de recherche de vitesse : relief, roue libre et sécurité priment.</p></div>'+results.map(g=>'<article class="answer-card"><h3>'+esc(g.label==='0 %'?'Plat · 0 %':g.label)+'</h3>'+detail('vam',answerRow('Meilleure VAM à FC proche',g.vam,'vam')+(g.vam.status==='na'?answerRow('Au plat, regarder la vitesse',g.speed,'speed'):''))+detail('speed',answerRow('Meilleure vitesse à FC proche',g.speed,'speed'))+detail('heart',answerRow('Compromis : économiser la FC',g.heart,'heart'))+'</article>').join('')+'<details><summary>Sur quelles preuves le coach s’appuie-t-il ?</summary><p>Cadences par plages de 5 tr/min, pente FIT lissée sur 50 m et arrondie. Au moins 3 sorties distinctes et 3 min cumulées par cadence et comparaison, avec au moins 30 s par sortie. VAM et vitesse : même pente arrondie et tranche FC de 5 bpm ; avantage ≥ 1 %. Compromis FC : même pente, performances moyennes des cellules proches (écart maximum de 3 % en vitesse ET en VAM en montée), baisse de FC ≥ 2 bpm. Les plages affichées sont les valeurs des comparaisons favorables, pas des moyennes globales. Au moins deux comparaisons concordantes et deux tiers des votes pour une tendance ; une seule est à confirmer. Si aucune comparaison stricte, essai exploratoire sur 2 sorties par cadence, 60 s cumulées et 10 s par sortie, tranches FC de 10 bpm ou groupes de vitesse de 10 % (protection finale de 3 % en vitesse ET VAM conservée). Si les résultats restent discordants, cadence la plus roulée ou médiane observée, sans prétendre qu’il s’agit d’un optimum. Ce sont des associations observées sur portions pédalées, pas des preuves de causalité ou des cibles prescrites. Vent, altitude, fatigue, délai de réponse cardiaque et contexte intérieur/extérieur non neutralisés. Aucune modification de la grille.</p></details></section>';
}
// Direct, focused answers: same qualified computations as the detailed laboratory.
export function directCadenceHTML(reports,results,focus='vam',band=null){
 const qualified=descentAnswer(reports),d=qualified.count?qualified:descentAnswer(reports,true),shortNote=!qualified.count&&d.count?' Descentes courtes cumulées : observation indicative.':'';
 const wrap=(h,body)=>'<article class="coach-result-card"><h3>'+esc(h)+'</h3>'+body+'</article>';
 const cards=[];
 const included=i=>band===null||(Array.isArray(band)?band.includes(i):band===i);
 if(included(-1)){
  cards.push(wrap('Descente',row('Cadence en pédalant',F(d.cadence)?measure(d.cadence,'tr/min',0):'Non déterminée',F(d.cadence)?d.cadCount+' sortie(s) avec cadence couverte.'+shortNote:'Pas de cadence exploitable.')+row('Roue libre',measure(d.coast,'%',0),d.coastCount+' sortie(s)')+row('Vitesse et FC observées',measure(d.speed,'km/h',1)+' · '+measure(d.hr,'bpm',0),d.count+' sortie(s) avec descente qualifiée.')+'<p>La VAM ascendante ne s’applique pas aux descentes. Aucune cadence optimale ni recherche de vitesse n’y est prescrite.</p>'));
 }
 for(const [i,g] of results.entries()){
  if(!included(i))continue;
  const title=i===0?'Plat · 0 %':g.label;
  let body;
  if(focus==='habitual'){const o=g.vam?.observed??g.speed?.observed;body=row('Cadence habituelle',F(o?.typical)?measure(o.typical,'tr/min',0):'Non mesurée',F(o?.typical)?'Médiane de '+o.bandCount+' sorties avec cadence mesurée. Ce n’est pas une cadence optimale.':'Aucune cadence habituelle qualifiée pour cette pente.');}
  else if(focus==='heart')body=answerRow('Compromis : économiser la FC',g.heart,'heart');
  else if(focus==='speed')body=answerRow('Meilleure vitesse à FC proche',g.speed,'speed');
  else if(g.vam.status==='na')body=answerRow('VAM ascendante',g.vam,'vam')+answerRow('Au plat, regarder la vitesse',g.speed,'speed');
  else body=answerRow('Meilleure VAM à FC proche',g.vam,'vam');
  cards.push(wrap(title,body));
 }
 return '<p class="coach-evidence-line">'+reports.length+' FIT vérifiés dans ce contexte · résultats observés, pas de cible imposée.</p>'+cards.join('')+'<p class="coach-evidence-line">En l’absence d’avantage comparatif, la cadence observée est distinguée d’un optimum. Les variations de terrain, vent et fatigue ne sont pas toutes neutralisées.</p>';
}
export function rideAnswerHTML(r,history){
 const s=r.summary??{},e=evaluate(r,history),p=e.comparisons.filter(x=>F(x.change)),good=p.filter(x=>x.change>=5).sort((a,b)=>b.change-a.change),bad=p.filter(x=>x.change<=-5).sort((a,b)=>a.change-b.change);
 const perf=x=>x.label+' : '+pct(x.change)+' de '+(x.metric==='vam'?'VAM':'vitesse')+' par rapport à la médiane de '+x.count+' sorties antérieures à FC proche.';
 const positives=e.positives,improvements=e.improvements;
 const cardio=r.cardiac,qualified=F(cardio?.coverage)&&cardio.coverage>=.8&&cardio.validSeconds>0;
 const high=qualified?100*((cardio.zones??[]).slice(3).reduce((a,z)=>a+z.seconds,0)+(cardio.aboveMaxSeconds??0))/cardio.validSeconds:null;
 const drift=r.diagnostics?.drift;
 const desc=descentStats(r);
 return '<section class="coach-conclusion"><h2>Ce que le coach retient</h2>'+row('Ta sortie',measure(s.km,'km')+' · '+measure(s.gain,'m D+',0)+' · '+measure(s.speed,'km/h',1),'Temps roulant : '+measure(F(s.seconds)?s.seconds/60:null,'min',0))+row('Performance par rapport à tes sorties',!p.length?'Pas de comparaison suffisamment documentée':good.length?'Performance supérieure observée sur '+good[0].label:bad.length?'Performance en retrait sur '+bad[0].label:'Pas d’écart de 5 % ou plus dans les classes comparées',[...good.map(perf),...bad.map(perf)].join(' ')||(!p.length?'Au moins trois sorties antérieures à FC proche nécessaires.':'Classe de pente comparable, pas nécessairement même route.'))+row('Maîtrise du pédalage',improvements.length?'Un axe de travail est identifié':positives.length?'Seuils généralement respectés sur les pentes qualifiées':'Pas de conclusion',improvements.join(' ')||positives.join(' '))+row('Effort cardiaque',qualified?'FC moyenne '+measure(s.hr,'bpm',0)+' · '+fmt(high,0)+' % du temps cardiaque en Z4 ou plus':'Couverture insuffisante pour évaluer la répartition',qualified?'Répartition selon tes zones actuelles, pas un diagnostic ni une mesure de forme.':'')+row('Stabilité de la FC',drift&&F(drift.percent)?pct(drift.percent)+' entre deux blocs comparables':'Non évaluée',drift?'Vitesse et cadence proches, vent et fatigue non contrôlés.':'Deux blocs de 5 min comparables nécessaires.')+row('Montées',F(r.climbs?.length)?r.climbs.length+' détectée(s)':'Non évaluées','Profil et comparaisons détaillés disponibles dans Comparer.')+row('Descente',desc&&!desc.short?'Cadence en pédalant '+measure(desc.cadence,'tr/min',0)+' · roue libre '+measure(desc.coast,'%',0):'Données insuffisantes','Pas de cible de cadence ni de VAM ascendante en descente.')+'<p class="answer-note">Les écarts sont descriptifs : les différences de parcours, météo, fatigue et altitude peuvent les expliquer.</p></section>';
}
export function progressAnswerHTML(rs,days=30,now=Date.now()){
 const {current:a,previous:b}=rollingComparison(rs,days,now);
 const change=(k,unit,scale=1)=>{const x=a[k],y=b[k],v=F(x.value)?measure(x.value/scale,unit,unit==='m'?0:1):'Non renseigné';return {v,n:!x.missing&&!y.missing&&F(x.value)&&y.value>0?'Écart de '+pct(100*(x.value/y.value-1))+' par rapport aux '+days+' jours précédents.':'Écart non estimable (référence ou couverture insuffisante).'}};
 const rec=personalRecords(rs),k=change('km','km'),g=change('gain','m'),t=change('seconds','h',3600);
 return '<section class="coach-conclusion"><h2>Le bilan du coach · '+days+' jours</h2>'+row('Activité enregistrée',a.count+' sortie(s)',b.count+' durant la période précédente.')+row('Distance',k.v,k.n)+row('Dénivelé positif',g.v,g.n)+row('Temps roulant',t.v,t.n)+row('Tes records FIT',measure(rec.distance?.summary?.km,'km')+' · '+measure(rec.gain?.summary?.gain,'m D+',0), 'Plus longue durée : '+measure(F(rec.duration?.summary?.seconds)?rec.duration.summary.seconds/3600:null,'h')+'. Records évalués séparément sur l’historique disponible.')+'<p class="answer-note">Le volume enregistré ne prouve pas une hausse ou une baisse de forme. Une sortie absente du FIT ne signifie pas un jour de repos.</p></section>';
}

export function climbAnswerHTML(r,history){
 const rows=climbPeers(r,history),qualified=rows.filter(x=>x.current),compared=qualified.map(x=>({index:x.index,v:x.metrics.find(m=>m.key==='vam'),alt:x.altitudeMetrics.find(m=>m.key==='vam')})).filter(x=>F(x.v?.delta)&&x.v.reference>0);
 return '<section class="coach-conclusion"><h2>Ce que révèlent les montées</h2>'+row('Montées comparables',compared.length+' sur '+rows.length,qualified.length+' qualifiée(s) ; références sur des montées de pente, distance et FC proches.')+(compared.length?compared.map(x=>row('Montée '+(x.index+1),pct(100*x.v.delta/x.v.reference)+' de VAM',measure(x.v.current,'m/h',0)+' contre '+measure(x.v.reference,'m/h',0)+' (médiane de '+x.v.count+' sorties). '+(F(x.alt?.delta)&&x.alt.reference>0?'À altitude proche : '+pct(100*x.alt.delta/x.alt.reference)+' ('+x.alt.count+' références).':'Référence à altitude proche non établie.'))).join(''):row('Évolution', 'Pas de conclusion','Au moins trois sorties antérieures comparables par montée.'))+'<p class="answer-note">Comparaison descriptive, conditions non neutralisées.</p></section>';
}
