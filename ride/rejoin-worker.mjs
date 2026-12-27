import {openLoopGraph} from './graph-loader.mjs';
import {calculateRejoin} from './rejoin-engine.mjs';
let graph=null,loading=false;
self.onmessage=async({data:m})=>{
 if(m?.kind==='prepare'&&!graph&&!loading){
  loading=true;
  try{graph=await openLoopGraph({progress:(a,b)=>self.postMessage({kind:'progress',a,b})});self.postMessage({kind:'ready'})}
  catch{self.postMessage({kind:'unavailable'})}finally{loading=false}
 }else if(m?.kind==='rejoin'){
  if(!graph){self.postMessage({kind:'result',id:m.id,status:'UNAVAILABLE'});return}
  try{self.postMessage({kind:'result',id:m.id,...calculateRejoin(graph,m.request)})}catch{self.postMessage({kind:'result',id:m.id,status:'UNQUALIFIED'})}
 }
}
