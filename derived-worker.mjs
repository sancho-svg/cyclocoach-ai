import {openDB} from './storage.mjs';
import {prepareReports} from './derived.mjs';
self.onmessage=async({data})=>{
 let db;
 try{db=await openDB();const result=await prepareReports(db,data.profile,m=>self.postMessage(m));self.postMessage({type:'complete',...result})}
 catch(e){self.postMessage({type:'error',message:String(e?.message||e)})}
 finally{db?.close()}
};
