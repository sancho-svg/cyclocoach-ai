import {assertScope,legacyOnly,noLocalKeys,inspectLegacy} from './scope.mjs';
import {exportWithReceipt,verifySavedOriginVolumes} from './vendor/origin-backup/saved-copy-rc4-graph-v1.mjs';
import {confirmSecret} from './vendor/coach-route-forecast/long-distance/verified-seal-v1.mjs';
const $=id=>document.getElementById(id);
let generation=0,phase='inspect',busy=false,ctrl=null,iter=null,volume=null,receipt=null,initial=null,source=null,urls=new Set();
const ck=(b,m)=>{if(!b)throw Error(m)};
function status(t){$('status').textContent=t}
function update(){
 $('returnFiles').hidden=busy||!!iter||!['inspect','password','done','failed'].includes(phase);
 const keyOk=[...$('pass').value].length>=12&&$('pass').value===$('confirm').value;
 const verifyOk=receipt&&$('files').files.length===receipt.volumeCount+1&&$('verifyPass').value.length>=12;
 $('consent').hidden=phase!=='inspect';$('passwords').hidden=phase!=='password';$('verify').hidden=phase!=='verify';
 $('go').textContent=({inspect:'Vérifier la base',password:'Préparer la sauvegarde chiffrée',download:volume?.final?'Télécharger FIN':'Télécharger le volume '+((volume?.index??0)+1),verify:'Vérifier les fichiers téléchargés',done:'Sauvegarde vérifiée',failed:'Interrompu — recharger la page'})[phase];
 $('go').disabled=busy||!({inspect:$('idle').checked,password:keyOk,download:!!volume,verify:verifyOk,done:false,failed:false})[phase];
 $('stop').disabled=!(busy||iter||phase==='download'||phase==='verify')||phase==='done'||phase==='failed';
 for(const id of ['idle','pass','confirm','files','verifyPass'])$(id).disabled=busy;
}
function progress(n,t,kind){$('progress').textContent=(kind??'Traitement')+' : '+n+' / '+t}
async function abort(message){
 generation++;ctrl?.abort();phase='failed';volume=null;receipt=null;for(const u of urls)URL.revokeObjectURL(u);urls.clear();
 $('pass').value=$('confirm').value=$('verifyPass').value='';$('files').value='';$('result').textContent='';
 try{await iter?.return()}catch{}iter=null;status(message);update();
}
async function next(){
 const r=await iter.next();ck(!ctrl?.signal.aborted&&phase!=='failed'&&!r.done,'FIN-ABSENTE');volume=r.value;phase='download';status(volume.final?'Dernier fichier : volume FIN authentifié. Télécharge-le également.':'Volume prêt, chiffrement et relecture locaux réussis. Télécharge-le.');update();
}
async function go(){
 if(busy||document.hidden||phase==='failed'||phase==='done')return;
 busy=true;const mine=generation;const live=()=>ck(generation===mine&&!document.hidden,'INTERROMPU');update();
 try{
  assertScope();
  if(phase==='inspect'){
   ck($('idle').checked,'ARRET-REQUIS');source=legacyOnly();initial=await inspectLegacy(source);live();
   ck(initial.rides>0,'HISTORIQUE-VIDE');$('counts').textContent=initial.rides+' sortie(s) FIT · '+initial.settings+' réglage(s)';$('counts').hidden=false;
   phase='password';status('Base originale trouvée. Vérifie le nombre de sorties avant de continuer.');
  }else if(phase==='password'){
   const key=$('pass').value;confirmSecret(key,$('confirm').value);$('pass').value=$('confirm').value='';
   const now=await inspectLegacy(source);live();ck(now.rides===initial.rides&&now.settings===initial.settings,'INVENTAIRE-MODIFIE');
   ctrl=new AbortController();status('Création de l’archive chiffrée. Laisse la page ouverte.');
   iter=exportWithReceipt(key,key,{explicit:true,idleConfirmed:true,idb:source,storage:noLocalKeys,signal:ctrl.signal,progress});await next();live();
  }else if(phase==='download'){
   const v=volume;ck(v?.proof?.localReadbackVerified===true,'VOLUME-ABSENT');
   const u=URL.createObjectURL(v.file);urls.add(u);const a=document.createElement('a');a.href=u;a.download=v.name;a.click();setTimeout(()=>{URL.revokeObjectURL(u);urls.delete(u)},60000);
   volume=null;status('Téléchargement demandé ; présence du fichier pas encore vérifiée.');
   if(v.final){receipt=v.receipt;const r=await iter.next();ck(!ctrl?.signal.aborted&&phase!=='failed'&&r.done&&receipt,'CLOTURE-NON-QUALIFIEE');iter=null;phase='verify';status('Sélectionne les '+(receipt.volumeCount+1)+' fichiers téléchargés. La vérification est indispensable.')}
   else await next();live();
  }else if(phase==='verify'){
   const key=$('verifyPass').value,files=Array.from($('files').files);$('verifyPass').value='';
   ck(receipt&&files.length===receipt.volumeCount+1,'LOT-INCOMPLET');
   ctrl=new AbortController();status('Relecture et authentification des fichiers sélectionnés…');
   const proof=await verifySavedOriginVolumes(files,key,{explicit:true,receipt,signal:ctrl.signal,progress});live();
   ck(!ctrl?.signal.aborted&&phase!=='failed'&&proof.selectedFilesVerified&&proof.exactGeneratedSetVerified&&proof.temporaryRemoved&&proof.databases===1&&proof.rows===initial.rides+initial.settings,'PREUVE-INCOMPLETE');
   phase='done';receipt=null;$('files').value='';$('result').textContent='SAUVEGARDE VÉRIFIÉE : '+initial.rides+' sorties et '+initial.settings+' réglages. '+(proof.volumeCount+1)+' fichiers relus.';
   status('Copie les fichiers chiffrés sur un autre support. Aucune restauration ni mise à jour effectuée.');
  }
 }catch(e){if(phase==='verify'&&!ctrl?.signal.aborted){status('Vérification refusée. Vérifie le mot de passe et le lot complet, puis réessaie.');$('result').textContent='Aucune preuve de sauvegarde.'}
 else await abort('Interrompu : '+(/^[A-Z0-9-]{1,100}$/.test(e?.message)?e.message:'ERREUR-TECHNIQUE')+'. Aucune base modifiée.')}
 finally{busy=false;update()}
}
$('go').addEventListener('click',go);$('stop').addEventListener('click',()=>{void abort('Interrompu volontairement. Les volumes partiels ne sont pas une sauvegarde validée.')});
for(const id of ['idle','pass','confirm','files','verifyPass'])$(id).addEventListener('input',update);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(busy||iter)){void abort('Interrompu : page masquée pendant le traitement.')}})
try{assertScope();status('Confirme que l’application est fermée pour éviter toute écriture concurrente.');update()}catch{void abort('Adresse non autorisée. Ouvre uniquement le compagnon à l’adresse de l’application d’origine.')}
