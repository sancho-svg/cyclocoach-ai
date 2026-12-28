import {assertScope,makeRepository,validProfile} from './db.mjs';
import {importBatch} from './core.mjs';
const $=id=>document.getElementById(id);
let phase='inspect',busy=false,repo=null,ctrl=null,report=null;
const status=t=>{$('status').textContent=t};
function update(){
 $('returnFiles').hidden=busy||!['inspect','select','done','failed'].includes(phase);
 $('consent').hidden=phase!=='inspect';$('select').hidden=phase!=='select';
 $('go').textContent={inspect:'Vérifier la base',select:'Analyser et importer les nouveaux FIT',done:'Import terminé',failed:'Interrompu — recharger la page'}[phase];
 $('go').disabled=busy||!(phase==='inspect'?$('idle').checked&&$('saved').checked:phase==='select'?$('files').files.length>0:false);
 $('stop').disabled=!(busy&&phase==='select');
 for(const id of ['idle','saved','files'])$(id).disabled=busy;
 $('selected').textContent=$('files').files.length+' fichier(s) sélectionné(s)';
}
async function go(){
 if(busy||document.hidden||phase==='done'||phase==='failed')return;busy=true;update();
 try{
  assertScope();
  if(phase==='inspect'){
   if(!$('idle').checked||!$('saved').checked)throw Error('Confirme les deux protections.');
   repo=await makeRepository();const info=await repo.inspect();if(!info.rides.length)throw Error('Historique absent. Aucune base nouvelle créée.');
   if(!validProfile(info.profile))throw Error('Profil cardiaque RC4 absent ou non valide ; vérifier les réglages de l’application.');
   $('counts').textContent=info.rides.length+' sortie(s) déjà enregistrée(s) · '+info.settings+' réglage(s)';$('counts').hidden=false;
   phase='select';$('heading').textContent='Importer les FIT';status('Sélectionne les fichiers FIT en une fois. Le traitement ne remplace aucune sortie existante.');
  }else if(phase==='select'){
   const files=Array.from($('files').files);ctrl=new AbortController();status('Analyse locale en cours. Laisse la page ouverte.');
   let wake=null;try{wake=await navigator.wakeLock?.request('screen')}catch{}
   try{report=await importBatch(files,{repo,signal:ctrl.signal,onProgress:({done,total,row,count})=>{$('progress').textContent=done+' / '+total+' — '+row.statut+' · '+count+' sorties dans la base'}})}finally{await wake?.release().catch(()=>{})}
   phase='done';$('heading').textContent='Bilan d’importation';
   status(report.halt|| (report.verified?'Traitement terminé. Nombre de sorties et identifiants vérifiés après import.':'Vérification finale non concluante. Ne relance rien avant contrôle.'));
   $('result').textContent=['Avant : '+report.initial+' sorties','Après : '+report.final+' sorties',...Object.entries(report.counts).map(([k,v])=>v+' '+k),'Réglages : '+report.reglagesAvant+' → '+report.reglagesApres,report.verified?'Inventaire final vérifié.':'Inventaire final à contrôler.'].join('\n');
   for(const r of report.results){const li=document.createElement('li');li.textContent=r.fichier+' — '+r.statut+' : '+r.motif;$('rows').append(li)}$('details').hidden=false;$('audit').hidden=false;
  }
 }catch(e){phase='failed';status('Interrompu : '+String(e?.message||'Erreur technique').slice(0,200)+'. Les sorties existantes ne sont pas écrasées.');}
 finally{busy=false;if(phase==='done'||phase==='failed'){repo?.close();repo=null}update()}
}
$('go').addEventListener('click',go);$('stop').addEventListener('click',()=>ctrl?.abort());for(const id of ['idle','saved','files'])$(id).addEventListener('change',update);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&busy&&phase==='select')ctrl?.abort()});
$('audit').addEventListener('click',()=>{if(!report)return;const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));a.href=u;a.download='cyclocoach-bilan-import-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),60000)});
try{assertScope();status('Confirme les deux conditions de protection.');update()}catch(e){phase='failed';status('Adresse non autorisée : ouvrir dans Chrome à l’adresse exacte.');update()}
