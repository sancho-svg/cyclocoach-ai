import {openLoopGraph} from './graph-loader.mjs';
import {generateLoops} from './loop-engine.mjs';
self.onmessage=async e=>{
 const {position,accuracyM,targetKm,distanceRangeKm=null}=e.data??{};
 try{
  const graph=await openLoopGraph({progress:(a,b)=>self.postMessage({kind:'progress',a,b})});
  self.postMessage({kind:'calculating'});
  self.postMessage({kind:'result',...generateLoops(graph,{position,accuracyM,targetKm,distanceRangeKm})});
 }catch{self.postMessage({kind:'error'})}
};
