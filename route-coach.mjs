// Route-first coach. GPX geometry stays original; history describes rather than guarantees performance.
import {inspectTrainingGPX,makeImportedRoute,unpackImportedRoute} from './gpx-training.mjs';
import {projectTrace} from './ride/model.mjs';
import {buildGradeProfile,gradeBand,GRADE_LABELS} from './ride/grade-profile.mjs';
const DAY=86400000,F=Number.isFinite,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const quantile=(a,p)=>{const s=[...a].sort((a,b)=>a-b);return s.length?s[Math.floor((s.length-1)*p)]:null};
const round5=n=>Math.ceil(n/5)*5;
export const ROUTE_REQUEST_KEY='cyclocoach-gpx-coach-v1';
export function routeRequest(item,now=Date.now()){
 return {version:1,issued:now,route:makeImportedRoute(item,{range:[0,1000],session:{gain:null}})};
}
export function readRouteRequest(raw,now=Date.now()){
 if(!raw)return null;const d=JSON.parse(raw);
 if(d?.version!==1||!F(d.issued)||now<d.issued-1000||now-d.issued>2*3600000)throw Error('Demande GPX expirée. Importe de nouveau le parcours.');
 return unpackImportedRoute(d.route).item;
}
export function describeGPX(item){
 const stats=inspectTrainingGPX(item),projected=projectTrace(item),profile=buildGradeProfile(item,projected);
 const bands=Array(8).fill(0);let known=0,total=0;
 for(const part of profile?.parts??[])for(const b of part.bins){const len=b.e-b.s;total+=len;const i=gradeBand(b.g);if(i!==null){known+=len;bands[i]+=len}}
 return {...stats,km:stats.distanceM/1000,density:stats.coverage>=.95&&F(stats.gainM)?stats.gainM/(stats.distanceM/1000):null,gradeCoverage:total>0?known/total:0,bands:bands.map((m,i)=>({label:GRADE_LABELS[i],km:m/1000})),steepKm:bands.slice(5).reduce((a,b)=>a+b,0)/1000};
}
function historical(reports,now){
 const seen=new Set(),rows=[];
 for(const r of reports??[]){const t=Date.parse(r?.date),s=r?.summary;
  if(!['gps','outdoor'].includes(r?.motion?.context)||!F(t)||now<t||now-t>365*DAY||!F(s?.km)||s.km<5||!F(s.seconds)||s.seconds<600)continue;
  const speed=s.km*3600/s.seconds;if(speed<3||speed>60)continue;
  const key=[r.date,s.km,s.seconds].join('|');if(seen.has(key))continue;seen.add(key);
  rows.push({age:(now-t)/DAY,km:s.km,minutes:s.seconds/60,speed,gain:F(s.gain)&&s.gain>=0?s.gain:null,density:F(s.gain)&&s.gain>=0?s.gain/s.km:null,hr:F(s.hr)?s.hr:null});
 }
 return rows;
}
function similar(a,r){
 const length=a.km>=r.km*.65&&a.km<=r.km*1.5;
 const relief=r.density===null||a.density!==null&&Math.abs(a.density-r.density)<=Math.max(5,r.density*.35);
 return length&&relief;
}
export function estimateRoute(reports,r,now){
 const t=Date.parse(now);if(!F(t))throw Error('Date non valide.');
 const rows=historical(reports,t),matches=rows.filter(a=>similar(a,r)),near=matches.filter(a=>a.age<=90);
 const src=near.length>=3?near:matches.length>=3?matches:near.length?near:matches.length?matches:rows.filter(a=>a.age<=90).length?rows.filter(a=>a.age<=90):rows;
 const isSimilar=src.length>0&&src.every(a=>similar(a,r));
 const sorted=[...src].sort((a,b)=>Math.abs(Math.log(a.km/r.km))+Math.abs((a.density??r.density??0)-(r.density??a.density??0))/20-(Math.abs(Math.log(b.km/r.km))+Math.abs((b.density??r.density??0)-(r.density??b.density??0))/20)||a.age-b.age).slice(0,24);
 const median=quantile(sorted.map(a=>a.speed),.5),slow=quantile(sorted.map(a=>a.speed),.25);
 const typical=median?Math.ceil(r.km/median*60):null;
 const upper=slow?round5(r.km/Math.min(slow,median*.9)*60):null;
 const volume=rows.filter(a=>a.age<=180&&r.density!==null&&a.density!==null&&a.km>=r.km*.9&&a.gain>=r.gainM*.8&&a.minutes>=((typical??Infinity)*.85));
 const latest=rows.filter(a=>a.age<=90);
 return {total:rows.length,matched:matches.length,count:sorted.length,mode:sorted.length?isSimilar?(r.density===null?'distance similaire, relief GPX incomplet':'distance et relief proches'):'autres sorties extérieures, extrapolation':'aucune sortie extérieure qualifiée',typical,upper,median,volumeCount:volume.length,maxRecentMin:volume.length?Math.max(...volume.map(a=>a.minutes)):null,usualDensity:quantile((latest.length?latest:rows).map(a=>a.density).filter(F),.5),maxKm:rows.length?Math.max(...rows.map(a=>a.km)):null,maxGain:rows.some(a=>a.gain!==null)?Math.max(...rows.map(a=>a.gain).filter(F)):null};
}
const rangeKm=km=>[Math.max(0,Math.floor(km*.95*10)/10),Math.min(1000,Math.ceil(km*1.05*10)/10)];
const rangeGain=r=>r.density===null||r.gainM>25000?null:[Math.max(0,Math.floor(r.gainM*.8)),Math.min(30000,Math.ceil(r.gainM*1.2+20))];
function safeBlocks(base,minutes,recovery){
 const warm=Math.max(4,Math.round(minutes*.2)),cool=warm;
 const first=base.A.blocks[0],last=base.A.blocks.at(-1),hr=base.A.hr;
 return [{name:'Échauffement',minutes:warm,hr:[...first.hr],instruction:'Braquet facile, pédalage progressif.'},{name:recovery?'Roulage souple':'Endurance sur le parcours',minutes:minutes-warm-cool,hr:[...hr],instruction:recovery?'Terrain facile, sans accélération.':'Effort régulier, conversation possible. Anticipe le braquet facile en montée ; ne cherche pas à rattraper la durée.'},{name:'Retour au calme',minutes:cool,hr:[...last.hr],instruction:'Réduis progressivement l’effort, sans sprint.'}];
}
export function coachForGPX(item,reports,base,{now,cap=600,declaredFresh=false}={}){
 const route=describeGPX(item),history=estimateRoute(reports,route,now),notes=[];
 const fail=reason=>({route,history,plan:null,reason,notes});
 if(!base||base.type==='repos')return fail('Repos prioritaire aujourd’hui. Garde ce parcours pour une journée adaptée.');
 if(base.environment==='indoor')return fail('Ne pars pas sur ce GPX extérieur dans les conditions météo déclarées.');
 if(history.typical===null)return fail('Le parcours est analysé. Aucun temps personnel extérieur mesurable : utilise la trace libre ou choisis un parcours connu avant une prescription guidée.');
 if(!F(cap)||cap<20||history.upper>cap||history.upper>600)return fail('Le temps roulant prudent dépasse ta disponibilité. Prévois aussi les arrêts : raccourcis le parcours ou choisis un autre jour.');
 if(history.typical<15)return fail('Ce parcours est trop court pour une séance structurée complète ; tu peux suivre librement la trace.');
 const recovery=base.type==='récupération',duration=Math.max(20,history.upper),extend=duration>base.A.minutes;
 const hardTerrain=route.density!==null&&history.usualDensity!==null&&route.density>Math.max(6,history.usualDensity*1.3);
 const unknownRelief=route.gradeCoverage<.8||route.density===null;
 if(recovery&&(extend||unknownRelief||route.steepKm>.1||route.density>Math.max(3, (history.usualDensity??6)*.5)))return fail('Récupération prioritaire : ce parcours n’est pas clairement facile et court. Choisis une trace moins exigeante ou le repos.');
 if(extend&&!recovery&&(!declaredFresh||base.hardCount>0||!(base.endHours>=36)||history.volumeCount<3||unknownRelief||history.maxRecentMin===null||duration>history.maxRecentMin*1.1))
  return fail('Ce parcours dépasse la durée habituelle proposée et les garde-fous du jour. Une sortie longue exige une récupération confirmée et plusieurs volumes comparables récents. Raccourcis-le ou reporte-le.');
 if(!recovery&&history.maxKm!==null&&route.km>history.maxKm*1.1)return fail('Distance au-delà des plus longues sorties extérieures observées. Préfère une progression par étapes.');
 if(!recovery&&route.density!==null&&history.maxGain!==null&&route.gainM>history.maxGain*1.2+100)return fail('Dénivelé indiqué nettement au-delà des sorties extérieures observées. Préfère une progression par étapes.');
 const structured=['cadence','fractionné','bilan de référence','expérimentation'].includes(base.type);
 // Keep original structured phases only when duration and safe terrain actually fit.
 const same=structured&&history.count>=3&&history.matched>=3&&!extend&&!unknownRelief&&!hardTerrain&&route.steepKm<.3&&history.typical>=base.A.minutes*.9&&duration>=base.A.minutes*.9;
 const type=recovery?'récupération':same?base.type:'endurance',minutes=same?base.A.minutes:duration;
 if(structured&&!same)notes.push('Séance spécifique remplacée par une endurance maîtrisée sur ce parcours ; aucun effort concentré ni rattrapage.');
 if(extend)notes.push('Volume plus long que la séance habituelle, proposé uniquement grâce au volume extérieur récent comparable et à la fraîcheur déclarée.');
 if(unknownRelief)notes.push('Relief partiellement inconnu : pas de fractionné ni d’allongement sur cette base.');
 if(hardTerrain||route.steepKm>0)notes.push('Relief exigeant par endroits : braquet facile anticipé, respecte la FC et renonce aux efforts si le terrain ou la circulation ne le permet pas.');
 const A={...base.A,minutes,km:rangeKm(route.km),gain:rangeGain(route),blocks:same?base.A.blocks:safeBlocks(base,minutes,recovery)};
 const B={...base.B,km:null,gain:null};
 const plan={...base,type,A,B,experiment:same?base.experiment:null,primary:recovery?'Roulage facile sur cette trace':same?base.primary:'Terminer le parcours à allure confortable',secondary:'La sécurité et les sensations priment ; aucun objectif de vitesse.',success:'Rester maître de l’effort. Si la trace devient trop difficile, arrête ou écourte à un endroit sûr ; ne prolonge pas pour finir le chronomètre.',reasons:[...base.reasons,'GPX : temps roulant indicatif estimé sur '+history.count+' sortie(s) extérieure(s) ('+history.mode+').',...notes]};
 return {route,history,plan,reason:'Parcours compatible avec cette prescription prudente. Les temps restent indicatifs et excluent les arrêts.',notes};
}
