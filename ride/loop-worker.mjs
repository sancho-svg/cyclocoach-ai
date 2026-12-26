import {openLoopGraph} from './graph-loader.mjs';
import {openTerrain} from './terrain-loader.mjs';
import {generateLoops} from './loop-engine.mjs';
self.onmessage=async e=>{
 const {position,accuracyM,targetKm,distanceRangeKm=null,training=null,historyHints=null}=e.data??{};
 try{
  const graph=await openLoopGraph({progress:(a,b)=>self.postMessage({kind:'progress',a,b})});
  let terrain=null;
  try{terrain=await openTerrain(graph,{progress:(a,b)=>self.postMessage({kind:'terrain-progress',a,b})})}catch{}
  self.postMessage({kind:'calculating',terrainAvailable:!!terrain});
  self.postMessage({kind:'result',terrainAvailable:!!terrain,...generateLoops(graph,{position,accuracyM,targetKm,distanceRangeKm,terrain,training,historyHints})});
 }catch{self.postMessage({kind:'error'})}
};
