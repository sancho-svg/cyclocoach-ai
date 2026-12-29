// RC37. Questions, observations and evidence from local history; not a medical model,
// a FTP estimator, or a new training prescription. No network or original DB writes.
import {independentHistory} from './evaluation.mjs';
import {match} from './route.mjs';
import {windExposure} from './weather.mjs';
import {labels} from './sport.mjs';
import {descentStats} from './descent.mjs';
import {esc} from './workspace.mjs';

const F=Number.isFinite,day=86400000,valid=(x,a,b)=>F(x)&&x>=a&&x<=b,positive=x=>F(x)&&x>0;
const fmt=(x,n=1)=>F(x)?x.toLocaleString('fr-FR',{maximumFractionDigits:n}):'—';
const signed=(x,u='%',n=1)=>F(x)?(x>0?'+':'')+fmt(x,n)+' '+u:'—';
const num=(x,u,n=1)=>F(x)?fmt(x,n)+' '+u:'non enregistré';
const date=t=>new Date(t).toLocaleDateString('fr-FR',{timeZone:'UTC'});
const sum=a=>a.reduce((s,x)=>s+x,0);
function quantile(a,p){a=a.filter(F).sort((x,y)=>x-y);if(!a.length)return null;const i=(a.length-1)*p,k=Math.floor(i);return a[k]+(a[Math.min(k+1,a.length-1)]-a[k])*(i-k);}
const med=a=>quantile(a,.5);
const range=(a,u,n=0)=>a.filter(F).length?fmt(quantile(a,.25),n)+' à '+fmt(quantile(a,.75),n)+' '+u:'non enregistré';
const distinct=rs=>independentHistory(rs.filter(r=>r&&F(Date.parse(r.date))&&r.summary&&r.motion?.context!=='other')).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
const context=r=>r.motion?.context==='indoor'?'indoor':['gps','outdoor'].includes(r.motion?.context)?'outdoor':'unknown';
const contextLabel=k=>({outdoor:'route / GPS probable',indoor:'intérieur / virtuel déclaré',unknown:'contexte non identifié'}[k]);
const scopeLabel=(rs,kind)=>rs.length+' sortie(s) · '+contextLabel(kind);
const distance=r=>valid(r.summary.km,0,1000)?r.summary.km:null;
const gain=r=>valid(r.summary.gain,0,30000)?r.summary.gain:null;
const duration=r=>positive(r.summary.seconds)?r.summary.seconds/3600:null;
const density=r=>positive(distance(r))&&F(gain(r))?gain(r)/distance(r):null;
const avgHR=r=>r.motion?.moving>0&&r.motion.hrSeconds/r.motion.moving>=.5&&valid(r.motion.hr,35,220)?r.motion.hr:valid(r.summary.hr,35,220)?r.summary.hr:null;
const measuredHR=r=>r.motion?.moving>0&&r.motion.hrSeconds/r.motion.moving>=.8&&valid(r.motion.hr,35,220)?r.motion.hr:null;
const thresholdShare=r=>r.motion?.moving>0&&r.motion.hrSeconds/r.motion.moving>=.8&&F(r.motion.highSeconds)&&F(r.motion.threshold)?100*r.motion.highSeconds/r.motion.hrSeconds:null;
const cad=r=>r.motion?.moving>0&&r.motion.cadSeconds/r.motion.moving>=.5&&r.motion.pedal>0&&valid(r.motion.cadence,1,200)?r.motion.cadence:valid(r.summary.cadence,1,200)?r.summary.cadence:null;
const pause=r=>positive(r.summary.elapsed)&&valid(r.summary.seconds,0,r.summary.elapsed)?(r.summary.elapsed-r.summary.seconds)/60:null;
const coast=r=>r.motion?.moving>0&&r.motion.cadSeconds/r.motion.moving>=.5&&r.motion.cadSeconds>0&&valid(r.motion.coast,0,r.motion.cadSeconds)?100*r.motion.coast/r.motion.cadSeconds:null;
const drift=r=>r.endurance?.matched?.seconds>=60&&F(r.endurance.matched.percent)?r.endurance.matched:null;
const labelLevel=n=>n>=5?'Répété':n>=2?'Indicatif':n===1?'Observation unique':'Non mesuré';
function answer(q,title,sub='',n=null){return {q,title,sub:String(sub??'').trim()||'La mesure doit être renseignée dans les FIT du contexte et de la période examinés ; aucun résultat chiffré n’est extrapolé.',n};}
function metricAnswer(q,rs,get,unit,desc,n=1){const a=rs.map(get).filter(F);return a.length?answer(q,num(med(a),unit,n),desc+' · plage centrale : '+range(a,unit,n)+'.',a.length):answer(q,'Cette mesure n’est pas enregistrée',desc,0);}
function extrema(rs,get,max=true){return rs.filter(r=>F(get(r))).sort((a,b)=>(max?-1:1)*(get(a)-get(b)))[0]??null;}
function bucket(v,limits,names){if(!F(v))return null;const i=limits.findIndex(x=>v<x);return names[i<0?names.length-1:i];}
const distBand=v=>bucket(v,[40,70,100,130],['moins de 40 km','40–69 km','70–99 km','100–129 km','130 km et +']);
const gainBand=v=>bucket(v,[400,800,1200,1600],['moins de 400 m D+','400–799 m D+','800–1 199 m D+','1 200–1 599 m D+','1 600 m D+ et +']);
const densBand=v=>bucket(v,[5,10,15],['peu vallonné (< 5 m/km)','vallonné (5–10 m/km)','vallonné soutenu (10–15 m/km)','très vallonné (15 m/km et +)']);
function groups(rs,key){const m=new Map();for(const r of rs){const k=key(r);if(k==null)continue;const a=m.get(k)??[];a.push(r);m.set(k,a);}return [...m].map(([label,rows])=>({label,rows,n:rows.length}));}
function preferred(rs,key){return groups(rs,key).sort((a,b)=>b.n-a.n||a.label.localeCompare(b.label))[0]??null;}
function easy(rs,key,feel){
 // Use actual effort declared when there are at least two observations per family.
 // Otherwise use paired motion HR as a proxy; summary HR is fallback only, labelled.
 const g=groups(rs,key);
 for(const [get,kind,unit,min] of [[r=>valid(feel(r)?.effort,0,10)?feel(r).effort:null,'ressenti','/10',2],[measuredHR,'FC roulante couverte','bpm',2],[avgHR,'FC enregistrée','bpm',1]]){
  const ranked=g.map(x=>{const values=x.rows.map(get).filter(F);return {...x,k:values.length,value:med(values)};}).filter(x=>x.k>=min).sort((a,b)=>a.value-b.value||b.k-a.k);
  if(ranked.length>=2)return {...ranked[0],kind,unit,runner:ranked[1],families:ranked.length};
  // Don't rank one family as "best".
 }
 return null;
}
function comfortableAnswer(q,rs,key,feel){
 const x=easy(rs,key,feel);
 if(x){const similar=x.runner.value-x.value<(x.kind==='ressenti'?1:2);
 return answer(q,similar?'Pas d’écart net : '+x.label+' / '+x.runner.label:x.label, (x.kind==='ressenti'?'Effort déclaré médian ':'Coût cardiaque observé le plus faible (pas une preuve de confort) : ')+num(x.value,x.unit,1)+' contre '+num(x.runner.value,x.unit,1)+' pour '+x.runner.label+' · '+x.k+' / '+x.n+' sorties renseignées, '+x.families+' familles comparées. Les objectifs peuvent différer.',x.k);}
 const f=preferred(rs,key);
 return f?answer(q,f.label,'Famille la plus souvent réalisée : '+f.n+' sortie(s). Aisance à départager par le ressenti ou la FC des autres familles.',f.n):answer(q,'Profil non classable','Distance ou dénivelé non enregistré pour cette question.',0);
}
function mostAnswer(q,x,desc=''){return x?answer(q,x.label,x.n+' sortie(s). '+desc,x.n):answer(q,'Aucun parcours classable',desc,0);}
function period(rs){
 const end=rs.length?Date.parse(rs[0].date):Date.now(),recent=rs.filter(r=>Date.parse(r.date)>end-90*day),prior=rs.filter(r=>Date.parse(r.date)<=end-90*day&&Date.parse(r.date)>end-180*day);
 if(recent.length>=2&&prior.length>=2)return {recent,prior,method:'90 jours récents / 90 jours précédents',start:end-90*day,end};
 if(rs.length>=4){const n=Math.min(30,Math.floor(rs.length/2));return {recent:rs.slice(0,n),prior:rs.slice(n,2*n),method:'deux séries successives de '+n+' sorties (périodes non égales)',start:Date.parse(rs[n-1].date),end};}
 return {recent,prior:[],method:'historique récent',start:end-90*day,end};
}
function pairedChange(a,b,get,unit,relative=false){
 const x=a.map(get).filter(F),y=b.map(get).filter(F),v=med(x),w=med(y);
 return {x:v,y:w,n:x.length,m:y.length,delta:F(v)&&F(w)&&(!relative||w>0)?(relative?100*(v/w-1):v-w):null,unit};
}
function changeAnswer(q,p,get,unit,relative=false){
 const x=pairedChange(p.recent,p.prior,get,unit,relative);
 return F(x.delta)?answer(q,signed(x.delta,relative?'%':unit,1),num(x.y,unit)+' → '+num(x.x,unit)+' (médianes par sortie, '+x.m+' puis '+x.n+'). '+p.method+'.',Math.min(x.n,x.m)):
 F(x.x)?answer(q,num(x.x,unit),'Valeur récente ; aucune référence antérieure comparable enregistrée. '+p.method+'.',x.n):answer(q,'Mesure non enregistrée',p.method+'.',0);
}
function cellValid(c){return c&&valid(c.grade,0,35)&&valid(c.hr,35,220)&&positive(c.seconds)&&positive(c.meters)&&c.meters/c.seconds<=30.00001&&valid(c.gain,0,c.meters*.350001)&&valid(c.hrSum/c.seconds,35,220);}
function collectStrata(rs,i,mode,wide){
 const all=new Map();
 rs.forEach((r,id)=>{const cells=new Map();for(const c of r.lab?.[i]??[]){if(!cellValid(c))continue;
 const speed=3.6*c.meters/c.seconds,grade=c.grade;
 // Same rounded slope at both levels; wider HR buckets only on fallback.
 const key=grade+':'+(mode==='heart'?Math.floor(Math.log(speed)/Math.log(wide?1.10:1.05)):Math.floor(c.hr/(wide?10:5)));
 const z=cells.get(key)??{seconds:0,meters:0,gain:0,hrSum:0};for(const k of Object.keys(z))z[k]+=c[k];cells.set(key,z);
 }
 for(const [k,z] of cells)if(z.seconds>=(wide?10:30)){const a=all.get(k)??[];a.push({...z,id,speed:3.6*z.meters/z.seconds,vam:3600*z.gain/z.seconds,hr:z.hrSum/z.seconds});all.set(k,a);}});
 return all;
}
// Compare per-ride medians in common strata; avoid pooling sparse steep or
// low-HR cells with other grades. Widen HR/speed buckets before descriptive fallback.
export function terrainTrend(recent,prior,i,mode='performance'){
 for(const wide of [false,true]){
  const a=collectStrata(recent,i,mode,wide),b=collectStrata(prior,i,mode,wide);
  const old=new Set(),now=new Set(),changes=[];
  for(const [k,ar] of a){const br=b.get(k);if(ar.length<(wide?1:2)||!br||br.length<(wide?1:2))continue;
   const val=(rows,field)=>med(rows.map(x=>x[field]));
   if(mode==='heart'){
    const sa=val(ar,'speed'),sb=val(br,'speed'),va=val(ar,'vam'),vb=val(br,'vam');
    if(Math.min(sa,sb)/Math.max(sa,sb)<.97||(i>0&&(!(va>0&&vb>0)||Math.min(va,vb)/Math.max(va,vb)<.97)))continue;
    changes.push(val(ar,'hr')-val(br,'hr'));
   }else{
    const field=mode==='speed'?'speed':i?'vam':'speed',v=val(ar,field),w=val(br,field);
    if(!(w>0&&v>0))continue;
    if(Math.abs(val(ar,'hr')-val(br,'hr'))>(wide?10:5))continue;
    changes.push(100*(v/w-1));
   }
   for(const x of ar)now.add(x.id);for(const x of br)old.add(x.id);
  }
  if(changes.length)return {delta:med(changes),count:changes.length,recent:now.size,prior:old.size,wide,unit:mode==='heart'?'bpm':'%',source:'strata'};
 }
 // Whole-class descriptive medians; explicitly do not call this progress at equal effort.
 if(mode==='heart')return null;
 const field=mode==='speed'?'speed':i?'vam':'speed';
 const get=r=>{const b=r.bands?.[i];return b?.seconds>=30&&positive(b[field])?b[field]:null;};
 const x=pairedChange(recent,prior,get,field==='vam'?'m/h':'km/h',true);
 if(F(x.delta))return {delta:x.delta,recent:x.n,prior:x.m,wide:true,unit:'%',source:'descriptive'};
 return null;
}
function trendMemo(p,i,mode='performance'){const key=i+':'+mode;const memo=p.trends??=new Map();if(!memo.has(key))memo.set(key,terrainTrend(p.recent,p.prior,i,mode));return memo.get(key);}
function terrainAnswer(q,p,i,mode='performance'){
 const v=trendMemo(p,i,mode);
 if(v)return answer(q,signed(v.delta,v.unit),v.source==='descriptive'?'Médianes observées sur la classe de pente ; FC et pente exacte non appariées. '+v.prior+' puis '+v.recent+' sorties. '+p.method+'.':'Pente arrondie identique, '+(mode==='heart'?'vitesse (et VAM en montée) à ±3 %':'FC proche (écart max '+(v.wide?10:5)+' bpm)')+' · '+v.count+' strate(s), '+v.prior+' puis '+v.recent+' sorties. '+(v.wide?'Comparaison exploratoire.':'Comparaison observationnelle.')+' '+p.method+'.',Math.min(v.recent,v.prior));
 const b=p.recent.map(r=>r.bands?.[i]).filter(b=>b?.seconds>=30);
 const val=mode==='heart'?med(b.map(x=>x.hr)):med(b.map(x=>i?x.vam:x.speed)),unit=mode==='heart'?'bpm':i?'m/h':'km/h';
 return F(val)?answer(q,num(val,unit),'Valeur récente observée ; pas de comparaison appariée entre périodes pour cette classe.',b.length):answer(q,'Aucune portion mesurée dans cette classe','La pente et le capteur nécessaires doivent exister dans les FIT.',0);
}
function bandTypical(rs,i,key,unit,min=30){const b=rs.map(r=>r.bands?.[i]).filter(x=>x?.seconds>=min&&F(x[key])&&(key!=='cadence'||x.cadenceCoverage>=50)&&(key!=='hr'||x.hrCoverage>=50));return {value:med(b.map(x=>x[key])),n:b.length,unit};}
function bandQuestion(q,rs,i,key,unit,n=0){const v=bandTypical(rs,i,key,unit);return answer(q,F(v.value)?num(v.value,unit,n):'Pas de mesure dans cette classe',labels[i]+' · médiane des sorties qualifiées (≥30 s par classe).',v.n);}
function monthGroups(rs){return groups(rs,r=>r.date.slice(0,7)).map(g=>({...g,km:sum(g.rows.map(distance).filter(F)),gain:sum(g.rows.map(gain).filter(F)),hours:sum(g.rows.map(duration).filter(F)),kmN:g.rows.map(distance).filter(F).length,gainN:g.rows.map(gain).filter(F).length}));}
function monthAnswer(q,rs,k,u,max=true){const a=monthGroups(rs).filter(x=>x[k+'N']>0).sort((a,b)=>(max?-1:1)*(a[k]-b[k]));return a.length?answer(q,a[0].label+' · '+num(a[0][k],u,0),'Parmi '+a.length+' mois avec relevés ('+a[0][k+'N']+' sorties renseignées pour ce mois). Le mois en cours peut être incomplet ; mois sans FIT non interprétés.',a[0][k+'N']):answer(q,'Aucun mois renseigné','Aucun mois du contexte examiné ne contient de valeur exploitable en '+u+'. Cela ne signifie pas une absence d’activité.',0);}
function record(q,rs,get,unit,n=0){const r=extrema(rs,get);return r?answer(q,num(get(r),unit,n),date(Date.parse(r.date))+' · record enregistré, pas une cible automatique.',1):answer(q,'Aucun record mesuré','La mesure en '+unit+' n’est pas renseignée dans les sorties examinées ; aucun record n’est inventé.',0);}
function effortTrend(q,rs){const a=rs.map(drift).filter(Boolean);if(a.length)return answer(q,signed(med(a.map(x=>x.percent))),'Variation médiane de FC entre deux moitiés de roulage qualifié, segments de pente, vitesse et cadence proches ; '+a.filter(x=>x.seconds>=180).length+' sorties avec ≥3 min communes. Pas de mesure de dérive à puissance constante.',a.length);
 const h=rs.map(r=>r.endurance).filter(x=>x?.first?.seconds>=60&&x?.last?.seconds>=60&&positive(x.first.hr)&&F(x.last.hr));
 return h.length?answer(q,signed(med(h.map(x=>100*(x.last.hr/x.first.hr-1)))),'FC des deux moitiés de portions pédalées ; intensité et terrain non appariés, simple constat.',h.length):answer(q,'Aucune paire de moitiés avec FC','Comparer les portions pédalées qualifiées.',0);
}
function lateChange(q,rs,field,unit,relative=false){const rows=rs.map(r=>r.endurance).filter(x=>x?.first?.seconds>=60&&x?.last?.seconds>=60&&F(x.first[field])&&F(x.last[field])&&(!relative||x.first[field]>0)),vals=rows.map(x=>relative?100*(x.last[field]/x.first[field]-1):x.last[field]-x.first[field]);
 if(vals.length)return answer(q,signed(med(vals),unit),'Médiane par sortie entre première et deuxième moitié du roulage pédalé qualifié. Terrain et effort non identiques.',vals.length);
 const cadence=field==='cadence',typical=rs.map(r=>cadence?cad(r):valid(r.summary.speed,0.1,120)?r.summary.speed:null).filter(F);
 const hint=typical.length?' Repère descriptif, sans conclure sur la fin d’effort : '+num(med(typical),cadence?'tr/min':'km/h',1)+' de médiane par sortie ('+typical.length+' FIT récents).':'';
 return answer(q,'Mesure entre moitiés non disponible','Le calcul nécessite au moins 60 s de roulage pédalé qualifié dans chacune des deux moitiés, avec '+(cadence?'cadence':'vitesse')+' mesurée.'+hint,0);
}
function repeatedRoute(rs,prior){
 const r=rs.find(x=>x.route&&positive(x.summary.speed)&&F(avgHR(x)));if(!r)return answer('Ai-je progressé sur un parcours répété ?','Pas de trace GPS comparable','Les comparaisons par pente restent disponibles.');
 const a=prior.filter(x=>Date.parse(x.date)<Date.parse(r.date)&&x.route&&positive(x.summary.speed)&&F(avgHR(x))&&Math.abs(avgHR(x)-avgHR(r))<=5&&match(r.route,x.route));
 if(!a.length)return answer('Ai-je progressé sur un parcours répété ?',num(r.summary.speed,'km/h'),'Dernière sortie avec trace ; pas d’ancien même tracé à FC ±5 bpm. Les comparaisons sur relief similaire restent utiles.',1);
 return answer('Ai-je progressé sur un parcours répété ?',signed(100*(r.summary.speed/med(a.map(x=>x.summary.speed))-1)),'Dernier tracé reconnu contre '+a.length+' passage(s) antérieur(s), FC proche, sens conservé ; météo et fatigue non contrôlées.',a.length);
}
function firstPriority(rs){
 const b=labels.map((label,i)=>{const rows=rs.map(r=>r.bands?.[i]).filter(x=>x?.seconds>=60&&x.cadenceCoverage>=50&&F(x.below)&&F(x.above));return {label,below:med(rows.map(x=>x.below)),above:med(rows.map(x=>x.above)),n:rows.length};}).filter(x=>x.n);
 const best=b.sort((a,b)=>b.below-a.below)[0];
 return best?answer('Où travailler ma fluidité en priorité ?',best.label+' · '+num(best.below,'%',0)+' sous le seuil bas','Plus forte proportion médiane sous le seuil de grille enregistré ; vérifier le contexte et anticiper le braquet si adapté. Ce n’est pas une nouvelle consigne.',best.n):answer('Où travailler ma fluidité en priorité ?','Regarder les cadences réellement mesurées','Les seuils historiques ne sont pas renseignés sur les pentes observées.',0);
}
const themes=[['overview','Mon bilan'],['progress','Ma progression'],['terrain','Mes parcours'],['endurance','Mon endurance'],['heart','Mon effort cardiaque'],['cadence','Mon pédalage'],['climbing','Mes montées'],['volume','Ma régularité'],['context','Ressenti et météo']];
export {themes as PORTRAIT_THEMES};

// RC50: precise slope and volume questions reuse the same verified local reports.
const terrainMetrics={cadence:['Cadence en pédalant','tr/min',0],hr:['Fréquence cardiaque','bpm',0],speed:['Vitesse','km/h',1],vam:['VAM ascendante','m/h',0]};
function terrainMeasure(r,i,k){
 if(i===-1){const d=descentStats(r);return d&&d.seconds>=30&&F(d[k])?d[k]:null;}
 const b=r.bands?.[i];return b?.seconds>=30&&F(b[k])&&(k!=='cadence'||b.cadenceCoverage>=50)&&(k!=='hr'||b.hrCoverage>=50)?b[k]:null;
}
function dateSpan(rs){return rs.length?'Du '+date(Date.parse(rs.at(-1).date))+' au '+date(Date.parse(rs[0].date))+' · '+rs.length+' FIT dans cette période.':'Aucun FIT dans cette période.';}
export function terrainInsights(model,scope,{metric,metrics,bands,mode='observed',history=false}={}){
 const all=model.partition[scope]??[],p=period(all),n=Math.floor(all.length/3);
 const window=history&&mode==='trend'&&n>=1?{recent:all.slice(0,n),prior:all.slice(-n),method:'premier tiers et dernier tiers de ton historique (nombre égal de sorties)'}:history&&mode==='trend'?{recent:all,prior:[],method:'historique complet, sans série de référence'}:p;
 const rows=history?all:p.recent,answerRows=[];
 const requested=Array.isArray(bands)?[...new Set(bands)].filter(i=>Number.isInteger(i)&&i>=-1&&i<=6):[];
 for(const i of requested)for(const m of metrics?.length?metrics:[metric]){
  const label=i===-1?'Descente':i===0?'Plat · 0 %':labels[i],key=m==='performance'?(i>0?'vam':'speed'):m,info=terrainMetrics[key];
  if(!info)continue;
  const [name,unit,precision]=info,q=name+' · '+label;
  if(key==='vam'&&i<=0){answerRows.push(answer(q,'Non applicable','La VAM ascendante ne s’applique pas au plat ni en descente.',null));continue;}
  const get=r=>terrainMeasure(r,i,key),description=i===-1?'Médianes par sortie, descentes cumulées ≥30 s ; FC/cadence avec couverture ≥80 %. Pas de recherche de performance en descente.':'Médiane par sortie, au moins 30 s sur cette classe de pente.'+(['hr','cadence'].includes(key)?' Couverture du capteur ≥50 %.':'');
  if(mode==='trend'){
   if(i>=0&&key!=='cadence'){
    const v=terrainTrend(window.recent,window.prior,i,key==='hr'?'heart':key==='speed'?'speed':'performance');
    if(v){answerRows.push(answer(q,signed(v.delta,v.unit),v.source==='descriptive'?'Médianes de classe non appariées en FC ou en pente exacte ; ce n’est pas une preuve de progression à effort comparable. '+v.prior+' puis '+v.recent+' sorties. '+window.method+'.':'Pente arrondie identique ; '+(key==='hr'?'vitesse à ±3 % (et VAM à ±3 % en montée).':'FC proche (écart max '+(v.wide?10:5)+' bpm).')+' '+v.count+' strate(s), '+v.prior+' puis '+v.recent+' sorties. '+(v.wide?'Comparaison exploratoire. ':'Comparaison observationnelle. ')+window.method+'.',Math.min(v.recent,v.prior)));continue;}
    const v0=metricAnswer(q,window.recent,get,unit,description+' Aucune comparaison appariée entre périodes pour cette classe.',precision);answerRows.push(v0);continue;
   }
   const x=pairedChange(window.recent,window.prior,get,unit,key==='speed');
   if(F(x.delta)){answerRows.push(answer(q,signed(x.delta,key==='speed'?'%':unit,1),num(x.y,unit,precision)+' → '+num(x.x,unit,precision)+' ; '+x.m+' puis '+x.n+' sorties. Comparaison descriptive, conditions non appariées. '+window.method+'. '+description,Math.min(x.m,x.n)));continue;}
   answerRows.push(metricAnswer(q,window.recent,get,unit,description+' Valeur récente, sans référence antérieure exploitable pour cette classe.',precision));continue;
  }
  answerRows.push(metricAnswer(q,rows,get,unit,description+' '+dateSpan(rows),precision));
 }
 return answerRows;
}
export function volumeInsights(model,scope,{metrics,year=null}={}){
 const all=model.partition[scope]??[],rows=Number.isInteger(year)?all.filter(r=>r.date.slice(0,4)===String(year)):all;
 const defs={distance:['Distance cumulée',distance,'km',1],gain:['Dénivelé positif cumulé',gain,'m D+',0],duration:['Temps chronométré cumulé',duration,'h',1],count:['Sorties distinctes',r=>1,'sortie(s)',0]};
 return (metrics??[]).filter(k=>defs[k]).map(k=>{
  const [label,get,unit,precision]=defs[k],a=rows.map(get).filter(F),q=label+(year?' · '+year:' · depuis tes débuts');
  return answer(q,a.length?num(sum(a),unit,precision):'Aucune mesure enregistrée',dateSpan(rows)+' '+a.length+' sorties renseignées'+(a.length?' ; somme des relevés connus.':' ; aucune absence d’activité déduite.')+(year?' Année civile UTC des dates FIT.':''),a.length);
 });
}
export function overallInsights(model,scope,{metrics}={}){
 const rows=model.partition[scope]??[];
 return (metrics??[]).filter(k=>k==='cadence'||k==='hr').map(k=>metricAnswer((k==='cadence'?'Cadence habituelle':'FC habituelle')+' · historique complet',rows,k==='cadence'?cad:avgHR,k==='cadence'?'tr/min':'bpm','Médiane par sortie ; mesure roulante couverte ou résumé FIT. '+dateSpan(rows),0));
}

export function buildPortrait(input,{weather=()=>null,feel=()=>null}={}){
 const reports=distinct(input),partition=Object.fromEntries(['outdoor','indoor','unknown'].map(k=>[k,reports.filter(r=>context(r)===k)]));
 // Never mix indoor and road when a context is identifiable. Select the most
 // recent outdoor context if present; remaining contexts are separately accessible.
 const kind=partition.outdoor.length?'outdoor':partition.unknown.length?'unknown':'indoor';
 return {reports,partition,kind,weather,feel,verifiedCount:input.length};
}
export function portraitQuestions(model,scope=model.kind){
 if(!Object.hasOwn(model.partition,scope))scope=model.kind;
 const all=model.partition[scope],p=period(all),rs=p.recent,FIT=model.reports;
 const km=rs.map(distance).filter(F),dg=rs.map(gain).filter(F),t=rs.map(duration).filter(F);
 const pairKey=r=>F(distance(r))&&F(gain(r))?distBand(distance(r))+' / '+gainBand(gain(r)):null;
 const volume=(q,get,unit,scale=1)=>{const a=rs.map(get).filter(F),b=p.prior.map(get).filter(F);return a.length?answer(q,num(sum(a)/scale,unit,1),p.method+(b.length?' · série précédente '+num(sum(b)/scale,unit,1):' · pas de série précédente')+' ; '+a.length+' sorties renseignées. '+(!p.method.startsWith('90')?'Les durées calendaires peuvent différer.':''),a.length):answer(q,'Aucune mesure enregistrée',rs.length+' FIT récents examinés dans ce contexte ; ce volume en '+unit+' n’est pas renseigné. Il n’est pas compté comme nul.',0);};
 const comfort=comfortableAnswer('Sur quel type de parcours suis-je le plus à l’aise ?',rs,pairKey,model.feel);
 const long=rs.filter(r=>positive(duration(r))&&duration(r)>=3),short=rs.filter(r=>positive(duration(r))&&duration(r)<3);
 const ph=rs.map(thresholdShare).filter(F),hrR=rs.map(avgHR).filter(F);
 const goodLong=rs.filter(r=>positive(distance(r))&&F(measuredHR(r))&&hrR.length&&measuredHR(r)<=med(hrR));
 const highPeak=rs.filter(r=>valid(r.summary.maxHr,35,220));
 const climbRows=rs.flatMap(r=>(r.climbs??[]).filter(c=>c.seconds>=60&&positive(c.gain)&&positive(c.distance)).map(c=>({...c,ride:r})));
 const bestVam=[...climbRows].filter(c=>c.seconds>=120&&positive(c.vam)).sort((a,b)=>b.vam-a.vam)[0];
 const longest=[...climbRows].sort((a,b)=>b.seconds-a.seconds)[0],mostGain=[...climbRows].sort((a,b)=>b.gain-a.gain)[0];
 const slopeTime=labels.map((label,i)=>({label,seconds:sum(rs.map(r=>r.bands?.[i]?.seconds).filter(x=>F(x)&&x>=0))})).sort((a,b)=>b.seconds-a.seconds);
 const gains=labels.slice(1).map((label,i)=>({label,i:i+1,v:trendMemo(p,i+1)})).filter(x=>x.v?.source==='strata').sort((a,b)=>b.v.delta-a.v.delta);
 const gainBest=gains[0],gainWorst=gains.at(-1);
 const frequent=preferred(rs,pairKey);
 const bestTrend=answer('Sur quelles pentes mon évolution est-elle la plus favorable ?',gainBest?gainBest.label+' · '+signed(gainBest.v.delta):'Pas de pente dominante appariée',gainBest?'VAM à pente et FC proches ; '+gainBest.v.prior+' puis '+gainBest.v.recent+' sorties. Une valeur négative reste un recul observé.':'Les valeurs descriptives par pente sont accessibles ci-dessous.',gainBest?Math.min(gainBest.v.recent,gainBest.v.prior):0);
 const routeProgress=repeatedRoute(rs,all);
 const thirds=Math.floor(all.length/3),longitudinal={recent:thirds?all.slice(0,thirds):rs,prior:thirds?all.slice(-thirds):[],method:'premier tiers et dernier tiers de ton historique (nombre égal de sorties)'};
 const worstTrend=answer('Sur quelle pente dois-je examiner un éventuel recul ?',gainWorst?gainWorst.label+' · '+signed(gainWorst.v.delta):'Pas de recul apparié identifiable',gainWorst?'Variation observée la moins favorable, à pente et FC proches ; '+gainWorst.v.prior+' puis '+gainWorst.v.recent+' sorties. Une valeur positive ne signifie pas un recul.':'Les résultats descriptifs sont disponibles par pente.',gainWorst?Math.min(gainWorst.v.recent,gainWorst.v.prior):0);
 const progress=[terrainAnswer('Est-ce que je roule plus vite sur le plat à FC proche ?',p,0),bestTrend,worstTrend,terrainAnswer('Est-ce que je monte mieux sur 3–4 % ?',p,2),terrainAnswer('Qu’en est-il sur 5–6 % ?',p,3),terrainAnswer('Qu’en est-il sur 7–8 % ?',p,4),terrainAnswer('Sur 9–10 % ?',p,5),terrainAnswer('Sur 11 % et plus ?',p,6),terrainAnswer('Ma FC baisse-t-elle à vitesse proche sur le plat ?',p,0,'heart'),terrainAnswer('Ma FC baisse-t-elle à VAM et vitesse proches sur 3–4 % ?',p,2,'heart'),changeAnswer('Mes distances habituelles augmentent-elles ?',p,distance,'km'),changeAnswer('Mes dénivelés habituels augmentent-ils ?',p,gain,'m D+'),changeAnswer('Est-ce que je pédale différemment ?',p,cad,'tr/min'),routeProgress,terrainAnswer('Depuis mes débuts, mon efficacité sur le plat a-t-elle changé ?',longitudinal,0),terrainAnswer('Depuis mes débuts, ma VAM sur 3–4 % a-t-elle changé ?',longitudinal,2),changeAnswer('Depuis mes débuts, mes distances typiques ont-elles changé ?',longitudinal,distance,'km'),changeAnswer('Depuis mes débuts, mes durées typiques ont-elles changé ?',longitudinal,duration,'h')];
 const terrain=[comfort,mostAnswer('Quel parcours est le plus souvent choisi ?',frequent,'Distance et D+ croisés.'),metricAnswer('Quelle distance me caractérise actuellement ?',rs,distance,'km','Distance médiane des sorties récentes.',0),metricAnswer('Quel dénivelé typique ?',rs,gain,'m D+','Dénivelé médian des sorties récentes.',0),comfortableAnswer('Sur quelle plage kilométrique l’effort est-il le moins élevé ?',rs,r=>distBand(distance(r)),model.feel),comfortableAnswer('Sur quel dénivelé l’effort est-il le moins élevé ?',rs,r=>gainBand(gain(r)),model.feel),mostAnswer('Quel relief est le plus fréquent ?',preferred(rs,r=>densBand(density(r))),'D+ divisé par la distance, pas la pente instantanée.'),metricAnswer('Quelle densité de dénivelé ?',rs,density,'m/km','D+ par kilomètre.',1),record('Mon plus long parcours récent avec FC roulante sous ma médiane ?',goodLong,distance,'km',1),record('Quel a été mon plus gros dénivelé récent ?',rs,gain,'m D+')];
 const endurance=[metricAnswer('Quelle durée est devenue habituelle ?',rs,duration,'h','Temps chronométré FIT.'),effortTrend('Est-ce que mon effort cardiaque reste stable en deuxième moitié ?',rs),lateChange('Est-ce que ma vitesse diminue en deuxième moitié ?',rs,'speed','%',true),lateChange('Est-ce que ma cadence se dégrade en deuxième moitié ?',rs,'cadence','tr/min'),answer('Combien de sorties de trois heures ou plus ?',long.length+' sortie(s)','Sur '+t.length+' sorties avec durée, période récente.',t.length),effortTrend('Quelle stabilité sur les sorties de trois heures ou plus ?',long),effortTrend('Et sur les sorties plus courtes ?',short),metricAnswer('Quel temps passé hors chronomètre ?',rs,pause,'min','Écart entre durée écoulée et chrono FIT, pas nécessairement des arrêts complets.',0),record('Quelle est ma plus longue durée enregistrée ?',all,duration,'h',1)];
 const heart=[metricAnswer('Quelle FC moyenne caractérise mes sorties ?',rs,avgHR,'bpm','FC roulante si couverte, sinon moyenne FIT.',0),metricAnswer('Quelle part de temps au-dessus de mon seuil déclaré ?',rs,thresholdShare,'%','Seuil FC du profil utilisé pour le recalcul ; ≥80 % de couverture roulante.',1),metricAnswer('Quel pic cardiaque est habituellement enregistré ?',highPeak,r=>r.summary.maxHr,'bpm','Médiane des maxima de sortie, pas une estimation de FC maximale physiologique.',0),changeAnswer('Ma FC moyenne évolue-t-elle ?',p,avgHR,'bpm'),terrainAnswer('Mon coût cardiaque à vitesse proche sur le plat a-t-il changé ?',p,0,'heart'),terrainAnswer('Mon coût cardiaque en montée à performance proche a-t-il changé ?',p,2,'heart'),bandQuestion('Quelle FC est habituelle sur 5–6 % ?',rs,3,'hr','bpm'),bandQuestion('Quelle FC est habituelle sur 9–10 % ?',rs,5,'hr','bpm'),effortTrend('La FC dérive-t-elle sur des portions rapprochées ?',rs)];
 const cadence=[metricAnswer('Quelle cadence est la plus représentative de mon pédalage ?',rs,cad,'tr/min','Cadence lors du pédalage mesuré, sinon moyenne FIT.',0),bandQuestion('Quelle cadence ai-je sur le plat ?',rs,0,'cadence','tr/min'),bandQuestion('Quelle cadence ai-je sur 5–6 % ?',rs,3,'cadence','tr/min'),bandQuestion('Quelle cadence ai-je sur 9–10 % ?',rs,5,'cadence','tr/min'),firstPriority(rs),metricAnswer('Combien de roue libre observée ?',rs,coast,'%','Part du temps roulant avec cadence zéro parmi mesures valides, pas une lacune de capteur.',1),lateChange('Est-ce que je conserve ma cadence en deuxième moitié ?',rs,'cadence','tr/min'),changeAnswer('Ma cadence habituelle change-t-elle ?',p,cad,'tr/min')];
 const climbing=[answer('Quel terrain occupe le plus de temps ?',slopeTime[0]?.seconds>0?slopeTime[0].label:'Pas de pente qualifiée',slopeTime[0]?.seconds>0?num(slopeTime[0].seconds/3600,'h')+' cumulées sur portions de pente non négative qualifiées.':'La pente nécessite altitude et distance.',rs.length),answer('Combien de montées sont détectées ?',String(climbRows.length),'Montées détectées dans les FIT récents (≥300 m, ≥20 m de gain, ≥60 s).',rs.length),longest?answer('Quelle montée a duré le plus longtemps ?',num(longest.seconds/60,'min',1),num(longest.distance/1000,'km')+' · '+num(longest.grade,'%')+' · '+date(Date.parse(longest.ride.date)),1):answer('Quelle montée a duré le plus longtemps ?','Aucune montée qualifiée','Aucune montée identifiée parmi les FIT récents selon les critères du moteur (≥300 m, ≥20 m de gain et ≥60 s). Les portions mesurées par classe de pente restent consultables.',0),mostGain?answer('Quelle montée présente le plus grand gain vertical ?',num(mostGain.gain,'m D+',0),num(mostGain.distance/1000,'km')+' · '+num(mostGain.grade,'%')+' · '+num(mostGain.vam,'m/h',0)+' VAM.',1):answer('Quelle montée présente le plus grand gain vertical ?','Aucune montée qualifiée','Aucune montée qualifiée selon les critères du moteur (≥300 m, ≥20 m de gain et ≥60 s). Le dénivelé total des sorties est disponible séparément lorsqu’il est enregistré.',0),bestVam?answer('Quelle est ma meilleure VAM observée sur une montée de deux minutes ou plus ?',num(bestVam.vam,'m/h',0),num(bestVam.grade,'%')+' · '+num(bestVam.seconds/60,'min',1)+' · '+date(Date.parse(bestVam.ride.date))+'. Le pourcentage de pente influence la VAM ; pas un objectif imposé.',1):answer('Quelle est ma meilleure VAM observée sur une montée de deux minutes ou plus ?','Aucune montée de deux minutes qualifiée','Les VAM par classes de pente restent consultables.',0),...labels.slice(1).map((l,i)=>bandQuestion('Quelle VAM habituelle sur '+l+' ?',rs,i+1,'vam','m/h')),bestTrend];
 const weeks=groups(rs,r=>{const d=new Date(r.date);d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);});
 const volumeQ=[answer('Combien de sorties récemment ?',rs.length+' sortie(s)',p.method+' · '+scopeLabel(all,scope)+'. Sur l’ensemble des contextes : '+FIT.length+' FIT distincts.',rs.length),volume('Combien de kilomètres ?',distance,'km'),volume('Combien de dénivelé ?',gain,'m D+'),volume('Combien d’heures ?',duration,'h'),answer('Quelle fréquence de pratique sur les semaines actives ?',weeks.length?num(med(weeks.map(x=>x.n)),'sorties/semaine',1):'Pas de semaine documentée',weeks.length+' semaines avec au moins une sortie ; les semaines sans FIT ne prouvent pas le repos.',weeks.length),monthAnswer('Quel mois a le plus de kilomètres enregistrés ?',all,'km','km'),monthAnswer('Quel mois a le moins de kilomètres enregistrés ?',all,'km','km',false),monthAnswer('Quel mois a le plus de D+ enregistré ?',all,'gain','m D+'),monthAnswer('Quel mois a le moins de D+ enregistré ?',all,'gain','m D+',false),answer('Quel volume ai-je accumulé depuis mes débuts ?',num(all.map(distance).some(F)?sum(all.map(distance).filter(F)):null,'km',0)+' · '+num(all.map(gain).some(F)?sum(all.map(gain).filter(F)):null,'m D+',0),all.map(distance).filter(F).length+' distances et '+all.map(gain).filter(F).length+' dénivelés renseignés parmi '+all.length+' sorties ; sommes des valeurs connues.',all.length),record('Record de distance FIT ?',all,distance,'km',1),record('Record de dénivelé FIT ?',all,gain,'m D+'),record('Record de durée FIT ?',all,duration,'h',1)];
 const notes=rs.map(r=>({r,f:model.feel(r),w:model.weather(r)})),efforts=notes.filter(x=>valid(x.f?.effort,0,10)),comf=notes.filter(x=>['comfortable','high','low'].includes(x.f?.comfort)),legs=notes.filter(x=>['fresh','normal','heavy','pain'].includes(x.f?.legs)),winds=notes.map(x=>({r:x.r,w:x.w,e:windExposure(x.r.route?.points,x.w)})).filter(x=>x.e&&F(x.e.component));
 const windA=winds.filter(x=>x.e.component>=5).map(x=>x.r),windB=winds.filter(x=>x.e.component<5).map(x=>x.r);
 const wt=terrainTrend(windA,windB,0),temperature=r=>r.motion?.moving>0&&r.motion.tempSeconds/r.motion.moving>=.5&&valid(r.motion.temperature,-40,70)?r.motion.temperature:null;
 const tv=rs.map(temperature).filter(F),tm=med(tv),hot=rs.filter(r=>F(temperature(r))&&temperature(r)>tm),cold=rs.filter(r=>F(temperature(r))&&temperature(r)<=tm);
 const tt=terrainTrend(hot,cold,0);
 const contextQ=[answer('Le vent déclaré est-il associé à une différence de vitesse sur le plat ?',wt?signed(wt.delta):'Exposition partielle : pas de contraste mesuré',wt?'Vent de face net estimé ≥5 km/h contre <5 ; '+wt.prior+' et '+wt.recent+' sorties. '+(wt.source==='strata'?'Pente et FC proches.':'Comparaison descriptive non appariée.')+' Vent et autres conditions non contrôlés.':'Les sorties déclarées permettent déjà d’observer leur exposition géométrique lorsqu’elle est renseignée.',wt?Math.min(wt.prior,wt.recent):0),answer('La vitesse observée diffère-t-elle selon la température enregistrée ?',tt?signed(tt.delta):F(tm)?num(tm,'°C',1)+' · température médiane':'Température non enregistrée',tt?'Capteur au-dessus de '+num(tm,'°C',1)+' contre en dessous ou égal ; '+(tt.source==='strata'?'pente et FC proches.':'comparaison non appariée.')+' Pas de lien causal établi.':'Comparaison possible sur le plat si les deux groupes sont représentés.',tt?Math.min(tt.prior,tt.recent):tv.length),answer('Quel est mon effort ressenti habituel ?',efforts.length?num(med(efforts.map(x=>x.f.effort)),'/10',1):'Le FIT n’enregistre pas le ressenti déclaré',efforts.length?'Médiane des notes personnelles.':'Le coach peut déjà indiquer l’effort cardiaque observé : '+num(med(hrR),'bpm',0)+'.',efforts.length),answer('Ma cadence est-elle ressentie comme confortable ?',comf.length?num(100*comf.filter(x=>x.f.comfort==='comfortable').length/comf.length,'%',0)+' de réponses confortables':'Pas de ressenti de cadence déclaré',comf.length+' réponses personnelles ; les fréquences mesurées restent disponibles.',comf.length),answer('Mes jambes sont-elles souvent lourdes après les sorties ?',legs.length?num(100*legs.filter(x=>x.f.legs==='heavy').length/legs.length,'%',0)+' de déclarations':'Le FIT ne mesure pas la sensation des jambes',legs.length+' réponses personnelles ; pas de déduction médicale.',legs.length),answer('Quelle exposition au vent est documentée ?',winds.length?num(med(winds.map(x=>x.e.head)),'%',0)+' de distance face au vent (médiane)':'Vent historique non renseigné','Calcul géométrique approximatif avec vent déclaré et trace GPS ; aucune météo inventée.',winds.length),metricAnswer('Quelle température a été enregistrée par mon appareil ?',rs,r=>r.motion?.moving>0&&r.motion.tempSeconds/r.motion.moving>=.5&&valid(r.motion.temperature,-40,70)?r.motion.temperature:null,'°C','Température du capteur FIT si disponible ; exposition/échauffement de l’appareil possibles, pas une station météo.',1),answer('Combien de sorties par contexte ?',model.partition.outdoor.length+' route / GPS · '+model.partition.indoor.length+' intérieur · '+model.partition.unknown.length+' inconnues','GPS en mouvement = extérieur probable, pas garanti ; sous-sport intérieur/virtuel déclaré prioritaire. Contextes séparés.',FIT.length)];
 const overview=[comfort,progress[0],bestTrend,endurance[1],cadence[4],terrain[2],volumeQ[0]];
 return {scope,scopeLabel:scopeLabel(all,scope),period:p.method+' · '+date(p.start)+' au '+date(p.end),recent:rs.length,total:all.length,groups:{overview,progress,terrain,endurance,heart,cadence,climbing,volume:volumeQ,context:contextQ}};
}
function card(a){return '<article class="portrait-card"><h3>'+esc(a.q)+'</h3><strong>'+esc(a.title)+'</strong><p>'+esc(a.sub)+'</p>'+(F(a.n)?'<small>'+esc(labelLevel(a.n))+' · '+a.n+' observation(s) / sortie(s) selon la question</small>':'')+'</article>';}
export function portraitQuestionOptions(result,theme){return '<option value="all">Toutes les réponses du thème</option>'+result.groups[theme].map((a,i)=>'<option value="'+i+'">'+esc(a.q)+'</option>').join('');}
export function portraitHTML(model,result,theme='overview'){
 const selected=themes.some(([id])=>id===theme)?theme:'overview',count=Object.values(result.groups).slice(1).reduce((n,rows)=>n+rows.length,0);
 const available=Object.entries(model.partition).filter(([,rs])=>rs.length);
 return '<section class="cyclist-portrait"><h2>Mon portrait de cycliste</h2><p>'+model.reports.length+' FIT cyclistes distincts analysés'+(model.verifiedCount!==model.reports.length?' sur '+model.verifiedCount+' FIT recalculés':'')+' · '+count+' questions sportives. Choisis un thème ; le coach donne les conclusions.</p><div class="portrait-context"><label for="portraitScope">Contexte des sorties</label><select id="portraitScope">'+(available.length?available:[[result.scope,[]]]).map(([k,rs])=>'<option value="'+k+'" '+(k===result.scope?'selected':'')+'>'+esc(contextLabel(k))+' ('+rs.length+')</option>').join('')+'</select><small>'+esc(result.period)+' · '+result.recent+' sorties récentes sur '+result.total+' dans ce contexte.</small></div><div class="portrait-themes" role="group" aria-label="Thème des réponses">'+themes.map(([id,text])=>'<button type="button" class="quiet-button" data-portrait-theme="'+id+'" aria-pressed="'+(selected===id)+'">'+esc(text)+'</button>').join('')+'</div><label for="portraitQuestion">Une question précise ?</label><select id="portraitQuestion">'+portraitQuestionOptions(result,selected)+'</select><div id="portraitCards" aria-live="polite" tabindex="-1">'+(result.total?result.groups[selected].map(card).join(''):'<p>Aucun FIT dans ce contexte. Importe tes sorties pour commencer.</p>')+'</div><details><summary>Comment le coach qualifie ses conclusions</summary><p>Le coach utilise les FIT distincts et les mesures disponibles. Priorité aux sorties récentes : 90 jours et référence précédente de 90 jours ; sinon séries successives de sorties. Les comparaisons de performance recherchent des pentes et efforts proches, puis des observations descriptives. Une observation unique ne vaut pas une tendance. Les médianes par sortie limitent l’effet d’une seule très longue sortie. La semaine ou le mois sans FIT ne signifie pas une absence d’activité. La FC, la cadence et le ressenti sont des observables distincts. Pas d’estimation de FTP, de diagnostic ou de confort subjectif inventé. Vent, altitude, fatigue et conditions peuvent expliquer les différences.</p></details></section>';
}
export function portraitCards(result,theme,question='all'){const rows=result.groups[theme]??result.groups.overview;return (question==='all'?rows:rows.filter((_,i)=>String(i)===String(question))).map(card).join('');}
