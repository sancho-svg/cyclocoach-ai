// Explicitly open only the original RC4 database, and never create or migrate a database.
import {identity,validProfile} from './core.mjs';
const BASE='CycloCoach',STORES=['rides','settings'],ck=(b,m)=>{if(!b)throw Error(m)};
export function assertScope(loc=location){
 const p=loc.pathname==='/cyclocoach-ai/import-rc4/index.html';
 const origin=loc.origin==='https://sancho-svg.github.io'||['localhost','127.0.0.1','[::1]'].includes(loc.hostname);
 ck(isSecureContext&&window.top===window.self&&p&&origin&&!loc.search&&!loc.hash,'ADRESSE-NON-AUTORISEE');
}
async function openExisting(idb){
 ck(typeof idb?.databases==='function','INVENTAIRE-INDISPONIBLE');const dbs=await idb.databases(),matches=dbs.filter(x=>x.name===BASE);
 ck(matches.length===1&&matches[0].version===1,'BASE-RC4-ABSENTE-OU-VERSION-INCONNUE');
 return new Promise((ok,no)=>{const r=idb.open(BASE);let failed=false;r.onupgradeneeded=()=>{failed=true;r.transaction.abort();no(Error('BASE-DISPARUE'))};r.onblocked=()=>{failed=true;no(Error('BASE-OCCUPEE'))};r.onerror=()=>no(Error('BASE-LECTURE'));r.onsuccess=()=>{const db=r.result;if(failed||db.version!==1||JSON.stringify([...db.objectStoreNames])!==JSON.stringify(STORES)){db.close();no(Error('SCHEMA-RC4-INCONNU'));return}db.onversionchange=()=>db.close();ok(db)}})
}
function schema(s){ck(s.keyPath==='id'&&!s.autoIncrement&&s.indexNames.length===0,'SCHEMA-RC4-INCONNU')}
export async function makeRepository(idb=globalThis.indexedDB){
 const db=await openExisting(idb);
 return {
  close:()=>db.close(),
  inspect(){return new Promise((ok,no)=>{
   const tx=db.transaction(STORES,'readonly'),rides=[],out={rides,settings:null,profile:null};let failure=null;
   tx.oncomplete=()=>ok(out);tx.onerror=tx.onabort=()=>no(failure||tx.error||Error('LECTURE-INTERROMPUE'));
   const abort=e=>{failure=e;try{tx.abort()}catch{}};
   try{
    const r=tx.objectStore('rides'),s=tx.objectStore('settings');schema(r);schema(s);
    const cursor=r.openCursor();cursor.onsuccess=()=>{try{const c=cursor.result;if(!c)return;
     const id=c.primaryKey;ck(typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)&&c.value?.id===id,'IDENTIFIANT-FIT-INVALIDE');
     // Keep only three scalars and the digest from each cursor row, not FIT
     // buffers or the detailed report (important for Android memory).
     rides.push({id,report:identity(c.value.report)});c.continue();
    }catch(e){abort(e)}};
    const c=s.count();c.onsuccess=()=>{out.settings=c.result};
    const p=s.get('profile');p.onsuccess=()=>{out.profile=p.result?.value??null};
   }catch(e){abort(e)}
  })},
  addNew(row,expectedCount){return new Promise((ok,no)=>{
   ck(row&&typeof row.id==='string'&&row.buffer instanceof ArrayBuffer,'FIT-INVALIDE');
   const tx=db.transaction('rides','readwrite');let failure=null;
   tx.oncomplete=()=>ok();tx.onabort=tx.onerror=()=>no(failure||tx.error||Error('AJOUT-INTERROMPU'));
   try{const store=tx.objectStore('rides');schema(store);
    const n=store.count();n.onsuccess=()=>{try{ck(n.result===expectedCount,'BASE-MODIFIEE');store.add(row)}catch(e){failure=e;tx.abort()}};
   }catch(e){failure=e;tx.abort()}
  })}
 };
}
export {validProfile};
