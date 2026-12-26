// Adaptateur privé RC4 : seule la base CycloCoach originale est éligible.
// Aucun accès aux autres bases de l'origine, aucune écriture FIT ou paramètres.
import {openExisting} from './vendor/origin-backup/inventory-v1.mjs';
export const BASE='CycloCoach';
export const STORES=['rides','settings'];
const ck=(b,m)=>{if(!b)throw Error(m)};
export function assertScope(loc=location){
 const production=loc.origin==='https://sancho-svg.github.io'&&loc.pathname==='/cyclocoach-ai/backup-rc4/index.html';
 const local=['localhost','127.0.0.1','[::1]'].includes(loc.hostname)&&loc.pathname==='/cyclocoach-ai/backup-rc4/index.html';
 ck(isSecureContext&&window.top===window.self&&(production||local)&&!loc.search&&!loc.hash,'ADRESSE-NON-AUTORISEE');
}
export function legacyOnly(idb=indexedDB){
 ck(typeof idb.databases==='function'&&typeof idb.open==='function','INVENTAIRE-INDISPONIBLE');
 return Object.freeze({
  async databases(){
   const list=await idb.databases();const found=list.filter(x=>x.name===BASE);
   ck(found.length===1&&found[0].version===1,'BASE-RC4-ABSENTE-OU-VERSION-INCONNUE');
   return [{name:BASE,version:1}];
  },
  open(name){ck(name===BASE,'BASE-HORS-PERIMETRE');return idb.open(BASE)},
  cmp(a,b){return idb.cmp(a,b)}
 })
}
export const noLocalKeys=Object.freeze({length:0,key:()=>null,getItem:()=>null});
export async function inspectLegacy(idb=legacyOnly()){
 await idb.databases();const db=await openExisting(idb,BASE,1);
 try {
  ck(JSON.stringify([...db.objectStoreNames])===JSON.stringify(STORES),'SCHEMA-RC4-INCONNU');
  return await new Promise((ok,no)=>{
   const tx=db.transaction(STORES,'readonly'),values={};let err;
   tx.oncomplete=()=>ok(Object.freeze(values));tx.onabort=()=>no(err??Error('LECTURE-INTERROMPUE'));tx.onerror=()=>no(tx.error??Error('LECTURE'));
   try{for(const n of STORES){const s=tx.objectStore(n);ck(s.keyPath==='id'&&!s.autoIncrement&&s.indexNames.length===0,'SCHEMA-RC4-INCONNU');const r=s.count();r.onsuccess=()=>values[n]=r.result}}
   catch(e){err=e;tx.abort()}
  });
 }finally{db.close()}
}
