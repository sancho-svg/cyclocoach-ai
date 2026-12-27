// RC38 — observation et revue des paramètres, aucune prescription d'effort.
// Les références déclarées sont distinctes des données FIT ; aucune écriture COROS.
const F=Number.isFinite,day=86400000, keys=['max','rest','threshold'];
const labels={max:'FC maximale',rest:'FC au repos',threshold:'FC au seuil'};
const modes={max:'FC maximale',reserve:'Réserve cardiaque',threshold:'FC au seuil'};
const required={max:['max'],reserve:['max','rest'],threshold:['threshold']};
const bpm=x=>Number.isInteger(x)&&x>=35&&x<=220;
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&F(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const empty=()=>({mode:null,device:{},references:{},deviceDate:null});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function coherent(v){return (!bpm(v.rest)||!bpm(v.max)||v.rest<v.max)&&(!bpm(v.rest)||!bpm(v.threshold)||v.rest<v.threshold)&&(!bpm(v.threshold)||!bpm(v.max)||v.threshold<=v.max);}
export function normalizeZoneReview(input){
 if(!input||typeof input!=='object')return empty();
 const mode=Object.hasOwn(modes,input.mode)?input.mode:null,device={},references={},deviceDate=iso(input.deviceDate)?input.deviceDate:null;
 for(const k of keys){if(bpm(input.device?.[k]))device[k]=input.device[k];const r=input.references?.[k];if(bpm(r?.value)&&iso(r.date)&&['professional','qualified-test'].includes(r.source))references[k]={value:r.value,date:r.date,source:r.source};}
 if(!coherent(device))return empty();
 if(!coherent(Object.fromEntries(keys.map(k=>[k,references[k]?.value]))))return {mode,device,references:{},deviceDate};
 return {mode,device,references,deviceDate};
}
export function readZoneReview(form,now=new Date()){
 const mode=form.get('mode')||null,device={},references={},today=now.toISOString().slice(0,10);
 if(mode!==null&&!Object.hasOwn(modes,mode))throw Error('Choisis le type de zones utilisé sur COROS.');
 for(const k of keys){
  const v=form.get('device-'+k);if(v!==''&&v!=null){if(!bpm(Number(v)))throw Error('Valeur COROS invalide : '+labels[k]);device[k]=Number(v);}
  const x=form.get('ref-'+k),date=form.get('date-'+k),source=form.get('source-'+k);
  if(x||date||source){if(!bpm(Number(x))||!iso(date)||date>today||!['professional','qualified-test'].includes(source))throw Error('Référence '+labels[k]+' : valeur, date et provenance requises.');references[k]={value:Number(x),date,source};}
 }
 if(!coherent(device)||!coherent(Object.fromEntries(keys.map(k=>[k,references[k]?.value]))))throw Error('Les valeurs de FC au repos, au seuil et maximale doivent être cohérentes.');
 if(mode&&required[mode].some(k=>!bpm(device[k])))throw Error('Renseigne les valeurs réellement affichées par COROS pour le mode choisi.');
 return {mode,device,references,deviceDate:today};
}
// Exact time-weighted window, no interpolation across gaps or suspect jumps.
// Each recorded interval is weighted by its end sample, as in existing motion analysis.
export function sustainedHeart(records){
 const windows=[60,1200].map(seconds=>({seconds,head:0,queue:[],total:0,weighted:0,best:null}));
 const reset=w=>{w.queue=[];w.head=0;w.total=0;w.weighted=0};
 for(let i=1;i<records.length;i++){
  const a=records[i-1],b=records[i],dt=b.time-a.time,dx=b.distance-a.distance;
  if(![a.time,b.time,a.distance,b.distance,a.hr,b.hr].every(F)||dt<=0||dt>5||dx<=0||dx/dt>30||a.hr<35||a.hr>220||b.hr<35||b.hr>220||Math.abs(b.hr-a.hr)>Math.min(15,8*dt)){windows.forEach(reset);continue;}
  for(const w of windows){
   w.queue.push({dt,hr:b.hr});w.total+=dt;w.weighted+=dt*b.hr;
   while(w.total>w.seconds+1e-8){const p=w.queue[w.head],remove=Math.min(p.dt,w.total-w.seconds);w.weighted-=remove*p.hr;w.total-=remove;p.dt-=remove;if(p.dt<1e-8)w.head++;}
   if(w.total>=w.seconds-1e-7){const mean=w.weighted/w.seconds;if(w.best===null||mean>w.best)w.best=mean;}
   if(w.head>2048){w.queue=w.queue.slice(w.head);w.head=0;}
  }
 }
 return {best60:windows[0].best,best1200:windows[1].best};
}
function distinctDays(rows,field,target){return new Set(rows.filter(r=>F(r.motion?.hrEvidence?.[field])&&r.motion.hrEvidence[field]<=220&&r.motion.hrEvidence[field]>=target).map(r=>new Date(r.date).toISOString().slice(0,10))).size;}
const maxOf=a=>a.length?Math.max(...a):null;
const num=x=>F(x)?Math.round(x)+' bpm':'non mesuré';
export function reviewZones(reports,profile,input,now=new Date()){
 const data=normalizeZoneReview(input),time=now.getTime(),today=now.toISOString().slice(0,10);
 const all=reports.filter(r=>r?.motion&&r.motion.context!=='other'&&F(Date.parse(r.date))&&Date.parse(r.date)<=time);
 const recent=all.filter(r=>Date.parse(r.date)>=time-90*day);
 const inspect=(field,k,delta)=>{const device=data.device[k],ref=bpm(device)?device:bpm(profile?.[k])?profile[k]:null;const values=recent.map(r=>r.motion.hrEvidence?.[field]).filter(x=>F(x)&&x>=35&&x<=220);
  return {ref,best:maxOf(values),n:values.length,days:F(ref)?distinctDays(recent,field,ref+delta):0,device:bpm(device)};};
 const hi=inspect('best60','max',3),th=inspect('best1200','threshold',5);
 const signal=hi.days>=2||th.days>=2;
 const active=data.mode?required[data.mode]:[];
 const confirmed=active.map(k=>({key:k,...data.references[k],current:data.device[k]})).filter(x=>bpm(x.value)&&iso(x.date)&&x.date<=today&&Date.parse(x.date)>=time-180*day&&bpm(x.current));
 // A declared reference is not inferred, and it may already be contradicted by recent observations.
 const conflicts=confirmed.filter(x=>x.key==='max'&&distinctDays(recent,'best60',x.value+3)>=2||x.key==='threshold'&&distinctDays(recent,'best1200',x.value+5)>=2);
 const proposed=confirmed.filter(x=>x.current!==x.value&&!conflicts.includes(x));
 const resulting={...data.device,...Object.fromEntries(proposed.map(x=>[x.key,x.value]))};
 const incompatible=!coherent(resulting);
 const changes=incompatible?[]:proposed;
 const observations=[];
 if(hi.n)observations.push('FC enregistrée : meilleure moyenne continue sur 1 min '+num(hi.best)+' ('+hi.n+' FIT récents).'+(hi.days?' '+hi.days+' jour(s) distinct(s) à au moins 3 bpm au-dessus de la FC maximale '+(hi.device?'saisie COROS':'du profil')+' ('+num(hi.ref)+').':''));
 if(th.n)observations.push('Meilleure moyenne continue sur 20 min : '+num(th.best)+' ('+th.n+' FIT récents).'+(th.days?' '+th.days+' jour(s) distinct(s) à au moins 5 bpm au-dessus du seuil '+(th.device?'saisi COROS':'du profil')+' ('+num(th.ref)+').':'')+' Une moyenne sur 20 min ne mesure pas à elle seule le seuil lactique.');
 if(!observations.length)observations.push('Pas de séquence continue admissible récente. Les autres analyses FIT restent disponibles.');
 let state,title,detail;
 if(incompatible||conflicts.length){state='review';title='Fais vérifier tes références avant de modifier les zones';detail='Les références déclarées ne concordent pas avec les valeurs saisies ou des observations répétées. Ne change pas les réglages sur cette seule base.'}
 else if(changes.length){state='change';title='Actualisation à reporter dans COROS';detail=changes.map(x=>labels[x.key]+' : '+x.current+' → '+x.value+' bpm (référence déclarée du '+x.date.split('-').reverse().join('/')+')').join(' ; ')+'. Vérifie que cette référence est toujours adaptée, conserve le type de zones et les pourcentages choisis, puis contrôle les zones affichées après synchronisation.'}
 else if(signal){state='review';title='Tes zones méritent une vérification';detail='Des mesures continues répétées diffèrent des références saisies. Vérifie le capteur et fais confirmer les références adaptées au vélo ; aucun nouveau seuil ou maximum n’est déduit automatiquement.'}
 else if(!data.mode||active.some(k=>!bpm(data.device[k]))){state='setup';title='Vérifie une fois les réglages COROS';detail='Le coach ne lit pas la configuration du Dura. Renseigne le type de zones et les valeurs affichées ; il surveille déjà les FIT avec les valeurs du profil comme repères provisoires.'}
 else if(confirmed.length===active.length){state='keep';title='Pas de modification indiquée par la revue';detail='Les références déclarées récentes concordent avec les réglages saisis. Ce contrôle ne garantit pas que les zones soient adaptées à toute situation.'}
 else{state='keep';title='Conserve tes réglages en attendant une référence vérifiée';detail='Aucun indice répété ne justifie une modification à partir des FIT récents. Ce constat ne valide pas physiologiquement tes zones ; une référence vérifiée reste utile.'}
 return {state,title,detail,observations,changes,recent:recent.length,total:all.length,data};
}
export function zonesReviewHTML(report,compact=false){
 const r=report,d=r.data;
 const summary='<section class="zone-review" data-zone-state="'+r.state+'"><h2>Mes zones cardiaques COROS Dura</h2><strong>'+esc(r.title)+'</strong><p>'+esc(r.detail)+'</p>';
 if(compact)return summary+'<button type="button" class="quiet-button" data-zone-open>Voir le contrôle des zones</button></section>';
 const modeOptions=[['','Non renseigné'],...Object.entries(modes)].map(([k,l])=>'<option value="'+k+'" '+((d.mode??'')===k?'selected':'')+'>'+l+'</option>').join('');
 const device=keys.map(k=>'<label>'+labels[k]+' (bpm)<input type="number" min="35" max="220" step="1" name="device-'+k+'" value="'+esc(d.device[k])+'"></label>').join('');
 const refs=keys.map(k=>{const x=d.references[k]??{};return '<fieldset><legend>'+labels[k]+'</legend><label>Valeur confirmée (bpm)<input name="ref-'+k+'" type="number" min="35" max="220" value="'+esc(x.value)+'"></label><label>Date<input type="date" name="date-'+k+'" value="'+esc(x.date)+'"></label><label>Provenance<select name="source-'+k+'"><option value="">Non renseignée</option><option value="professional" '+(x.source==='professional'?'selected':'')+'>Professionnel qualifié</option><option value="qualified-test" '+(x.source==='qualified-test'?'selected':'')+'>Résultat de test cycliste qualifié et déjà validé</option></select></label></fieldset>';}).join('');
 return summary+(d.deviceDate?'<p><small>Réglages COROS déclarés le '+esc(d.deviceDate.split('-').reverse().join('/'))+' ; à vérifier s’ils ont changé.</small></p>':'')+'<p><small>'+r.recent+' FIT récents sur '+r.total+' exploitables dans cet historique (90 jours, tous contextes cyclistes, pas de comparaison de performance route/intérieur).</small></p><details><summary>Pourquoi cette conclusion ?</summary>'+r.observations.map(x=>'<p>'+esc(x)+'</p>').join('')+'<p>La FC au repos ne se déduit pas d’un FIT de sortie. Une FC plus basse à vitesse comparable n’est pas à elle seule un motif pour déplacer les zones. Pas de test maximal imposé, pas de modification automatique. En cas de symptômes, ne cherche pas à tester tes limites ; demande un avis médical.</p></details><details><summary>Renseigner ou mettre à jour mes réglages COROS</summary><p>Dans l’application COROS : Profil → Paramètres → Zone de FC. Vérifie le type et les valeurs affichées. Aucune connexion directe au Dura.</p><form id="corosZoneReview"><label>Type de zones<select name="mode">'+modeOptions+'</select></label>'+device+'<details><summary>Références déjà confirmées (facultatif)</summary><p>Ne renseigne pas un pic de FC ni une estimation issue d’une sortie ordinaire. Ne réalise pas de test maximal pour remplir ces champs.</p>'+refs+'</details><button class="primary-action">Enregistrer les valeurs</button></form></details></section>';
}
