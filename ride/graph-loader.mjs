import {GRAPH} from './graph-manifest.mjs';
import {validateGraph} from './loop-engine.mjs';
export const GRAPH_CACHE='cyclocoach-route-graph-v1-'+GRAPH.chunks[0].sha256.slice(0,12);
const base=new URL('./maps/pays-auge-routes-v1/',import.meta.url);
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export async function openLoopGraph({progress=()=>{},cacheStorage=globalThis.caches,fetcher=globalThis.fetch}={}){
 if(!cacheStorage||typeof DecompressionStream!=='function')throw Error('RESEAU-NON-COMPATIBLE');
 const cache=await cacheStorage.open(GRAPH_CACHE),pieces=[];let total=0;
 for(const [i,p] of GRAPH.chunks.entries()){
  const url=new URL(p.file,base).href;let r=await cache.match(url),b=r?await r.arrayBuffer():null;
  if(!b||b.byteLength!==p.bytes||await sha(b)!==p.sha256){
   r=await fetcher(url,{cache:'no-store',credentials:'same-origin',redirect:'error'});
   if(!r.ok||r.url!==url)throw Error('RESEAU-TELECHARGEMENT');
   b=await r.arrayBuffer();
   if(b.byteLength!==p.bytes||await sha(b)!==p.sha256)throw Error('RESEAU-INTEGRITE');
   await cache.put(url,new Response(b,{headers:{'Content-Type':'application/octet-stream'}}));
  }
  pieces.push(b);total+=b.byteLength;progress(i+1,GRAPH.chunks.length);
 }
 if(total!==GRAPH.compressedBytes)throw Error('RESEAU-TAILLE');
 const bytes=await new Response(new Blob(pieces).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(bytes.byteLength!==GRAPH.rawBytes)throw Error('RESEAU-DECOMPRESSE');
 const g=validateGraph(JSON.parse(new TextDecoder().decode(bytes)));
 if(JSON.stringify(g.bbox)!==JSON.stringify(GRAPH.bounds)||g.sourceSha256!==GRAPH.sourceSHA256||g.nodes.length!==GRAPH.nodes||g.links.length!==GRAPH.links)throw Error('RESEAU-STRUCTURE');
 return g;
}
