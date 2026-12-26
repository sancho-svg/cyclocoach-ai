// RC4 local importer. One FIT at a time; never deletes, replaces or edits existing rides.
import {advanced} from './vendor/advanced.mjs';
import {readFIT} from './vendor/fit.mjs';
import {sameActivity} from './vendor/dedup.mjs';
const ck=(b,m)=>{if(!b)throw Error(m)};
const active=s=>!s?.aborted;
const MAX_FILE=64*1024*1024;
export const STATUSES=['ajouté','déjà présent','doublon dans le lot','activité probablement identique','à examiner','non traité'];
export function identity(report){
 const date=Date.parse(report?.date),km=report?.summary?.km,seconds=report?.summary?.seconds;
 return {date:Number.isFinite(date)?new Date(date).toISOString():null,summary:{km:Number.isFinite(km)&&km>=0?km:null,seconds:Number.isFinite(seconds)&&seconds>0?seconds:null}};
}
const qualified=x=>x.date!==null&&x.summary.km!==null&&x.summary.seconds!==null;
export const validProfile=p=>p&&[p.rest,p.threshold,p.max].every(x=>Number.isInteger(x)&&x>=35&&x<=220)&&p.rest<p.threshold&&p.threshold<=p.max;
export const digest=async buffer=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
export function analyzeFit(buffer,profile){
 const messages=readFIT(buffer),sessions=messages.filter(x=>x.global===18);
 ck(sessions.length===1,'Nombre de sessions FIT non pris en charge : '+sessions.length);
 const s=sessions[0].fields;
 ck(s[5]==null||s[5]===2,'Sport FIT différent du cyclisme ou non classé');
 const report=advanced(buffer,profile),info=identity(report);
 ck(qualified(info),'Date, distance ou durée manquante/invalide : analyse à examiner');
 return {report,info};
}
function probable(info,existing){
 for(const e of existing){
  if(e.report.date!==info.date)continue;
  if(!qualified(e.report))return {id:e.id,reason:'Même date de départ, résumé d’origine incomplet (pas de double comptage automatique)'};
  if(sameActivity({report:info},e))return {id:e.id,reason:'Même départ, distance à 20 m et durée à 2 s près ; FIT différent'};
  return {id:e.id,reason:'Même date de départ mais chiffres différents ; vérifier avant tout ajout'};
 }
 return null;
}
export async function importBatch(files,{repo,signal,onProgress=()=>{},analyze=analyzeFit}={}){
 ck(repo&&typeof repo.inspect==='function'&&typeof repo.addNew==='function','DEPOT-ABSENT');
 const src=await repo.inspect();ck(active(signal),'INTERROMPU');ck(validProfile(src.profile),'PROFIL-RC4-INVALIDE');
 const list=Array.from(files),results=[],known=new Map(src.rides.map(r=>[r.id,r])),activityIndex=new Map(),seen=new Set();
 const track=r=>{const d=r.report.date;if(d!==null){const list=activityIndex.get(d)||[];list.push(r);activityIndex.set(d,list)}};
 for(const r of known.values())track(r);
 const start=known.size;let count=start,halt=null;
 function push(f,status,reason,extra={}){
  const row={numero:results.length+1,fichier:String(f.name||'FIT sans nom'),statut:status,motif:reason,...extra};results.push(row);onProgress({done:results.length,total:list.length,row,count});return row;
 }
 for(const file of list){
  if(!active(signal)){halt='Traitement interrompu. Les ajouts déjà validés restent enregistrés.';break}
  let buffer,id,info,report;
  try{
   ck(/\.fit$/i.test(file.name),'Extension différente de .fit');
   ck(Number.isSafeInteger(file.size)&&file.size>0&&file.size<=MAX_FILE,'FIT vide ou trop volumineux (>64 Mio)');
   buffer=await file.arrayBuffer();ck(buffer instanceof ArrayBuffer&&buffer.byteLength===file.size,'Lecture incomplète du fichier');
   if(!active(signal)){halt='Traitement interrompu.';break}
   id=await digest(buffer);
   if(known.has(id)){push(file,'déjà présent','Octets FIT identiques (SHA-256)',{id});continue}
   if(seen.has(id)){push(file,'doublon dans le lot','Même fichier que précédemment sélectionné ; vérifier le statut de la première occurrence',{id});continue}
   seen.add(id);
   ({report,info}=analyze(buffer,src.profile));
   const dup=probable(info,activityIndex.get(info.date)||[]);
   if(dup){push(file,'activité probablement identique',dup.reason,{id,existant:dup.id,date:info.date});continue}
  }catch(e){if(!active(signal)){halt='Traitement interrompu.';break}push(file,'à examiner',String(e?.message||'Fichier FIT non exploitable').slice(0,200),id?{id}:{});continue}
  if(!active(signal)){halt='Traitement interrompu.';break}
  // Atomic INSERT-only; count guard aborts concurrent/unexpected changes. A failed
  // transaction never becomes an existing or added row in the audit.
  try{await repo.addNew({id,buffer,report},count);count++;const r={id,report:info};known.set(id,r);track(r);push(file,'ajouté','FIT original ajouté sans écrasement',{id,date:info.date});}
  catch(e){halt='Enregistrement interrompu : '+String(e?.message||'base ou stockage indisponible').slice(0,150);push(file,'à examiner','Ajout non confirmé : '+String(e?.message||'erreur').slice(0,150),{id});break}
 }
 for(let i=results.length;i<list.length;i++)push(list[i],'non traité','Traitement arrêté avant ce fichier');
 const final=await repo.inspect();
 const counts=Object.fromEntries(STATUSES.map(k=>[k,results.filter(r=>r.statut===k).length]));
 const finalIds=new Set(final.rides.map(r=>r.id));
 const expectedIds=new Set(known.keys());
 const verified=final.rides.length===count&&finalIds.size===expectedIds.size&&[...expectedIds].every(x=>finalIds.has(x))&&final.settings===src.settings;
 return {initial:start,final:final.rides.length,reglagesAvant:src.settings,reglagesApres:final.settings,selected:list.length,counts,results,halt,verified};
}
