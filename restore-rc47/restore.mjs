// RC47: authenticated restoration of missing data only, no clear/delete/put on live database.
import {orderBackupVolumes,readBackupVolumes} from '../backup-rc4/vendor/coach-route-forecast/long-distance/backup-volumes-v1.mjs';
import {withVolumeSpool} from '../backup-rc4/vendor/coach-route-forecast/long-distance/volume-spool-v1.mjs';
import {parseSnapshot,SNAPSHOT_SCHEMA} from '../backup-rc4/vendor/origin-backup/snapshot-v6.mjs';
import {decodeBackup,hash} from '../backup.mjs';
import {readFIT} from '../fit.mjs';
import {sameActivity} from '../dedup.mjs';
import {advanced} from '../advanced.mjs';
import {validateGrid} from '../grid-history.mjs';
const known=new WeakSet(),active=s=>!s?.aborted,ck=(b,m)=>{if(!b)throw Error(m)};
const MAX=256*1024*1024;
function checked(data){const sealed={rides:data.rides,settings:data.settings};known.add(sealed);return sealed;}
export async function inspectBackup(files,password,{signal,progress=()=>{}}={}){
 ck(active(signal)&&Array.isArray(files)&&files.length,'Sélectionne ta sauvegarde.');
 const json=files.length===1&&/\.json$/i.test(files[0].name);
 ck(json||files.every(x=>/\.ccav$/i.test(x.name)),'Sélectionne un seul JSON ou tous les volumes .ccav, sans mélange.');
 ck(files.reduce((a,f)=>a+f.size,0)<=MAX,'Sauvegarde trop volumineuse pour cette restauration (256 Mio). Rien n’a été modifié.');
 if(json){const data=await decodeBackup(await files[0].text());ck(active(signal),'Vérification annulée.');return checked(data);}
 ck(typeof password==='string'&&[...password].length>=12,'Saisis le mot de passe de la sauvegarde.');
 const ordered=await orderBackupVolumes(files,password,{explicit:true,signal,progress:(n,t)=>progress('Authentification',n,t)});
 const verified=await withVolumeSpool(async spool=>{
  const closing=await readBackupVolumes(ordered.files,password,{explicit:true,signal,onPart:(piece,h)=>spool.append(piece,h),progress:(n,t)=>progress('Déchiffrement',n,t)});
  ck(closing.meta?.schema===SNAPSHOT_SCHEMA&&closing.meta.databases===1&&closing.meta.sourceByteComparison===true&&closing.meta.atomicAcrossDatabases===false,'Format de sauvegarde chiffrée non pris en charge.');
  const blob=await spool.finish(closing.totalBytes),rides=[],settings=[];
  const m=await parseSnapshot(blob,{signal,onRecord:async r=>{
   ck(r.database==='CycloCoach'&&['rides','settings'].includes(r.store)&&r.value?.id===r.key&&typeof r.key==='string','Enregistrement de sauvegarde invalide.');
   if(r.store==='rides'){
    ck(r.value.buffer instanceof ArrayBuffer&&r.value.buffer.byteLength>0&&/^[a-f0-9]{64}$/.test(r.key)&&await hash(r.value.buffer)===r.key,'FIT ou empreinte invalide.');
    readFIT(r.value.buffer);rides.push({id:r.key,buffer:r.value.buffer,report:r.value.report});
   }else settings.push(r.value);
   progress('Contrôle des données',r.ordinal+1,closing.meta.rows);
  }});
  ck(active(signal)&&m.rowCount===closing.meta.rows&&rides.length+settings.length===m.rowCount,'Sauvegarde incomplète.');
  // Use the existing JSON settings validator without copying or hex-encoding the FIT originals.
  const validated=await decodeBackup(JSON.stringify({format:'CycloCoach',version:1,rides:[],settings}));
  const profile=validated.settings.find(s=>s.id==='profile')?.value;
  for(const r of rides){const targets=r.report?.bands?.map(b=>b.target);r.report=advanced(r.buffer,profile,targets?validateGrid(targets):undefined);ck(active(signal),'Vérification annulée.');}
  return {rides,settings:validated.settings};
 },{explicit:true,signal});
 ck(active(signal)&&verified.temporaryRemoved,'Vérification interrompue.');
 return checked(verified.result);
}
export function recoverMissing(db,data){
 ck(known.has(data),'La sauvegarde doit être vérifiée avant récupération.');
 return new Promise((ok,no)=>{
  const tx=db.transaction(['rides','settings'],'readwrite'),rides=tx.objectStore('rides'),settings=tx.objectStore('settings');
  let error;const current=[],keys=new Set(),sk=new Set();let rideDone=false,settingsDone=false,scheduled=false,added=0,skipped=0,settingsAdded=0,settingsKept=0;
  const fail=e=>{error=e;try{tx.abort()}catch{}};
  tx.onabort=()=>no(error??tx.error??Error('Récupération interrompue.'));tx.onerror=e=>{error??=e.target?.error||tx.error;};tx.oncomplete=()=>ok({added,skipped,settingsAdded,settingsKept});
  function write(){if(!rideDone||!settingsDone||scheduled)return;scheduled=true;try{
   for(const r of data.rides){if(keys.has(r.id)||current.some(c=>sameActivity(c,r))){skipped++;continue;}rides.add(r);keys.add(r.id);current.push({report:{date:r.report.date,summary:r.report.summary}});added++;}
   for(const s of data.settings){if(sk.has(s.id)){settingsKept++;continue;}settings.add(s);sk.add(s.id);settingsAdded++;}
  }catch(e){fail(e);}}
  const cursor=rides.openCursor(),skeys=settings.getAllKeys();
  cursor.onsuccess=()=>{const c=cursor.result;if(c){keys.add(c.primaryKey);const p=c.value.report;current.push({report:{date:p?.date,summary:p?.summary}});c.continue();}else{rideDone=true;write();}};
  skeys.onsuccess=()=>{for(const k of skeys.result)sk.add(k);settingsDone=true;write();};
 });
}
