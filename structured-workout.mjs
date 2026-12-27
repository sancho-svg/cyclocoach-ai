// RC39 : phases explicites ; jamais de test maximal ou watts inventés.
const day=86400000;
export const structuredTypes=['fractionné','bilan de référence'];
export const workoutTypes=['endurance','cadence','récupération','expérimentation',...structuredTypes];
export const phaseSeconds=b=>Number.isFinite(b?.minutes)&&b.minutes>=0&&b.minutes<=600&&Math.abs(b.minutes*60-Math.round(b.minutes*60))<1e-6?Math.round(b.minutes*60):null;
export const phaseDuration=b=>{const s=phaseSeconds(b);return s===null?'—':s%60?Math.floor(s/60)+' min '+String(s%60).padStart(2,'0')+' s':s/60+' min';};
export const MAX_PHASES=24;
const block=(name,minutes,hr,instruction)=>({name,minutes,hr:[...hr],instruction});
const safe='Si circulation, descente ou inconfort : roule souple. Ne rattrape rien.';
function expandCadence(a,experiment=null){
 const [warm,main,cool]=a.blocks;
 if(!warm||!main||!cool)return a;
 const work=experiment?(experiment.steep?1:3):5,rest=experiment?3:3,desired=experiment?4:3;
 // Keep the experiment's A–B–B–A order; if the full protocol cannot fit, no experiment.
 const count=Math.min(desired,Math.floor((main.minutes+rest)/(work+rest)));
 if(count<2||experiment&&count!==4)return {...a,blocks:[warm,{...main,name:'Roulage souple',instruction:'Cadence confortable, sans chercher des passages expérimentaux.'},cool]};
 const parts=[warm];let used=0;
 for(let i=0;i<count;i++){
  const rpm=experiment?experiment.rpms[[0,1,1,0][i]]:null;
  parts.push(block((experiment?'Passage ':'Effort cadence ')+(i+1)+'/'+count,work,main.hr,experiment?rpm+' tr/min sur '+experiment.label+' si le terrain est sûr et adapté. FC proche, ne force pas.':'Cadence fluide et confortable. '+safe));used+=work;
  if(i<count-1){parts.push(block('Récupération '+(i+1)+'/'+(count-1),rest,warm.hr,'Braquet facile, pédale souplement. Ne reprends pas si inconfort.'));used+=rest;}
 }
 if(main.minutes>used)parts.push(block('Endurance souple',main.minutes-used,main.hr,'Rouler régulièrement, sans accélérer pour rattraper.'));
 parts.push(cool);return {...a,blocks:parts};
}
function activePlan(a,kind){
 const [warm,main,cool]=a.blocks;if(!warm||!main||!cool)return a;
 if(kind==='fractionné'){
  const count=3,work=4,rest=3,total=count*work+(count-1)*rest;
  if(main.minutes<total)return a;
  const phases=[{...warm,instruction:'Pédalage progressif, braquet facile.'}];
  for(let i=0;i<count;i++){
   phases.push(block('Effort '+(i+1)+'/'+count,work,main.hr,'Effort modéré, conversation possible. '+safe));
   if(i<count-1)phases.push(block('Récupération '+(i+1)+'/'+(count-1),rest,warm.hr,'Ralentis et pédale souplement.'));
  }
  if(main.minutes>total)phases.push(block('Endurance souple',main.minutes-total,main.hr,'Allure confortable ; ne rattrape aucun effort.'));
  return {...a,blocks:[...phases,cool]};
 }
 if(kind==='bilan de référence'&&main.minutes>=20){
  const before=Math.floor((main.minutes-20)/2),after=main.minutes-20-before,parts=[{...warm,instruction:'Échauffement progressif, sans forcer.'}];
  if(before)parts.push(block('Stabilisation',before,main.hr,'Trouve une allure confortable et régulière, sur terrain sûr.'));
  parts.push(block('Référence 20 min',20,main.hr,'Allure régulière et confortable, sans recherche de maximum. Importe le FIT après la sortie ; pas de FTP déduite.'));
  if(after)parts.push(block('Roulage souple',after,warm.hr,'Pédale souplement, sans chercher à prolonger le bloc de référence.'));
  return {...a,blocks:[...parts,{...cool,instruction:'Retour progressif à une allure facile.'}]};
 }
 return a;
}
export function structurePlan(plan,{now,sessions=null,fatigue,pain,allowSpecial=false,eligibleHistory=false}={}){
 if(!plan?.A?.minutes||plan.type==='repos'||plan.type==='récupération')return plan;
 const out={...plan,reasons:[...plan.reasons]};
 if(plan.type==='cadence'||plan.type==='expérimentation'){
  out.A=expandCadence(plan.A,plan.experiment);
  // Plan B must remain allégé, without structured efforts.
  out.B={...plan.B,blocks:plan.B.blocks.map((b,i)=>({...b,instruction:i===1?'Roulage facile, aucune répétition à rattraper.':b.instruction}))};
 }
 const time=Date.parse(now);
 if(!allowSpecial||!Array.isArray(sessions)||!eligibleHistory||!Number.isFinite(time)||pain||!Number.isFinite(fatigue)||fatigue>3||plan.A.minutes<60||!(plan.endHours>=36)||plan.hardCount>0)return out;
 // A linked FIT is not proof every phase was completed; defer invitations conservatively.
 const recently=(kind,linkedDays,pendingDays)=>sessions.some(s=>{
  if(s?.type!==kind)return false;const t=Date.parse(s.day||s.created);if(!Number.isFinite(t)||t>time)return false;
  return time-t<(s.rideId?linkedDays:pendingDays)*day;
 });
 if(sessions.some(s=>structuredTypes.includes(s?.type)&&!s.rideId&&Number.isFinite(Date.parse(s.day||s.created))&&time-Date.parse(s.day||s.created)>=0&&time-Date.parse(s.day||s.created)<7*day))return out;
 let kind=null;
 if(!recently('bilan de référence',182,30))kind='bilan de référence';
 else if(plan.type==='endurance'&&!recently('fractionné',30,14))kind='fractionné';
 if(!kind)return out;
 const A=activePlan(plan.A,kind);
 if(A===plan.A)return out;
 return {...out,type:kind,experiment:null,A,primary:kind==='bilan de référence'?'Comparer une référence confortable, sans recherche de FTP':'Alterner effort modéré et récupération',secondary:'Rester maître de l’effort et de la sécurité',reasons:[...out.reasons,kind==='bilan de référence'?'Bilan périodique proposé : environ six mois entre références associées à un FIT. Sans puissance mesurée, ce n’est pas un test FTP ; aucune valeur en watts ne sera déduite.':'Séance fractionnée modérée proposée après récupération suffisante et historique récent documenté. Aucune obligation d’augmenter l’intensité.'],success:'Respecter les phases seulement si les conditions le permettent. Interrompre en cas de douleur ou malaise ; ne rattraper aucun bloc.'};
}
