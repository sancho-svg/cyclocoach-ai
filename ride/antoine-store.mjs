// Prior P1 and RC44 data remain intact; RC45 full pack takes precedence.
const OLD='cyclocoach-antoine-p1-private',CURRENT='cyclocoach-antoine-ride-private-v1',FULL='cyclocoach-antoine-ride-private-v2';
function open(name,create){return new Promise((ok,no)=>{
 const q=indexedDB.open(name,1);q.onupgradeneeded=()=>{if(create)q.result.createObjectStore('voice');else q.transaction.abort()};q.onsuccess=()=>ok(q.result);q.onerror=q.onblocked=()=>no(Error('Stockage Antoine indisponible'));
})}
async function read(name){let db;try{db=await open(name,false);return await new Promise((ok,no)=>{const t=db.transaction('voice','readonly'),r=t.objectStore('voice').get('pack');let value;r.onsuccess=()=>{value=r.result};t.oncomplete=()=>ok(value);t.onerror=t.onabort=()=>no(t.error)})}finally{db?.close()}}
export async function findAntoine(verify){
 for(const name of [FULL,CURRENT,OLD])try{const b=await read(name);if(b)return {pack:await verify(b),source:name===OLD?'bibliothèque P1 conservée':'bibliothèque importée localement'}}catch{}
 return null;
}
export async function saveAntoine(buffer,verify){
 const pack=await verify(buffer);const db=await open(pack.workouts?FULL:CURRENT,true);try{await new Promise((ok,no)=>{const t=db.transaction('voice','readwrite');t.objectStore('voice').put(buffer,'pack');t.oncomplete=ok;t.onerror=t.onabort=()=>no(t.error)})}finally{db.close()}return pack;
}
