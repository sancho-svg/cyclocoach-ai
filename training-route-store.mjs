// Single transaction: only sessions setting modified, only on explicit save.
import {validateSessions,cleanSessionDuplicates} from './adherence.mjs';
import {attachRoute} from './training-route.mjs';
import {openDB} from './storage.mjs';
export async function saveTrainingRoute(draft,route,{now=Date.now(),open=openDB}={}){
 const item=attachRoute(draft,route,now);validateSessions([item]);
 const db=await open();
 try{return await new Promise((ok,no)=>{
  const tx=db.transaction('settings','readwrite'),st=tx.objectStore('settings'),q=st.get('sessions');let saved,err;
  q.onsuccess=()=>{try{const rows=validateSessions(q.result?.value??[]);
   // Keep saved prescriptions independent; do not overwrite or silently reassociate.
   if(rows.some(x=>x.created===item.created))throw Error('Prescription déjà enregistrée.');
   const next=cleanSessionDuplicates([...rows,item]).sessions;st.put({id:'sessions',value:next});saved=next.find(x=>x.created===item.created)||next.findLast(x=>x.day===item.day&&x.type===item.type&&JSON.stringify(x.chosenRoute)===JSON.stringify(item.chosenRoute));
  }catch(e){err=e;tx.abort()}};
  tx.oncomplete=()=>ok(saved);tx.onerror=()=>no(err??tx.error);tx.onabort=()=>no(err??tx.error??Error('Écriture annulée.'));
 })}finally{db.close()}
}
