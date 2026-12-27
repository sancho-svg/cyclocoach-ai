// Separate database, intentionally excluded from original FIT statistics and backups.
export const ACTIVITY_DB='CycloCoach-Activites-v1';
function open(){return new Promise((ok,no)=>{const q=indexedDB.open(ACTIVITY_DB,1);q.onupgradeneeded=()=>{q.result.createObjectStore('summaries',{keyPath:'id'});q.result.createObjectStore('records',{keyPath:'id'})};q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);q.onblocked=()=>no(Error('STOCKAGE-BLOQUE'))})}
export async function saveObservedActivity(record){
 const s=record?.summary;
 if(s?.kind!=='cyclocoach-observation-v1'||typeof s.id!=='string'||!Array.isArray(record.segments)||!Array.isArray(record.heart)||!Array.isArray(record.cadence))throw Error('ACTIVITE-INVALIDE');
 const db=await open();
 try{await new Promise((ok,no)=>{const tx=db.transaction(['summaries','records'],'readwrite');tx.objectStore('summaries').add(s);tx.objectStore('records').add({id:s.id,record});tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error??Error('ECRITURE-ANNULEE'))});return s.id}finally{db.close()}
}
export async function listObservedActivities(){const db=await open();try{return await new Promise((ok,no)=>{const r=db.transaction('summaries').objectStore('summaries').getAll();r.onsuccess=()=>ok(r.result.sort((a,b)=>b.startedAt-a.startedAt));r.onerror=()=>no(r.error)})}finally{db.close()}}
export async function readObservedActivity(id){const db=await open();try{return await new Promise((ok,no)=>{const r=db.transaction('records').objectStore('records').get(id);r.onsuccess=()=>ok(r.result?.record??null);r.onerror=()=>no(r.error)})}finally{db.close()}}
