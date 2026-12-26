import {TERRAIN} from './terrain-manifest.mjs';
import {GRAPH} from './graph-manifest.mjs';
import {makeTerrainReader} from './terrain-reader.mjs';
export const TERRAIN_CACHE='cyclocoach-terrain-ign-v1-'+TERRAIN.chunks[0].sha256.slice(0,12);
const base=new URL('./maps/pays-auge-terrain-ign-v1/',import.meta.url);
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export async function openTerrain(graph,{progress=()=>{},cacheStorage=globalThis.caches,fetcher=globalThis.fetch}={}){
 if(!cacheStorage||typeof DecompressionStream!=='function'||TERRAIN.graphFirstSHA256!==GRAPH.chunks[0].sha256||graph.links.length!==TERRAIN.links)throw Error('ALTI-NON-COMPATIBLE');
 const cache=await cacheStorage.open(TERRAIN_CACHE),pieces=[];let total=0;
 for(const [i,p] of TERRAIN.chunks.entries()){
  const url=new URL(p.file,base).href;let r=await cache.match(url),b=r?await r.arrayBuffer():null;
  if(!b||b.byteLength!==p.bytes||await sha(b)!==p.sha256){
   // A failed optional terrain fetch must not stop distance-only proposals.
   r=await fetcher(url,{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(12000)});
   if(!r.ok||r.url!==url)throw Error('ALTI-TELECHARGEMENT');
   b=await r.arrayBuffer();if(b.byteLength!==p.bytes||await sha(b)!==p.sha256)throw Error('ALTI-INTEGRITE');
   await cache.put(url,new Response(b,{headers:{'Content-Type':'application/octet-stream'}}));
  }
  pieces.push(b);total+=b.byteLength;progress(i+1,TERRAIN.chunks.length);
 }
 if(total!==TERRAIN.compressedBytes)throw Error('ALTI-TAILLE');
 const bytes=await new Response(new Blob(pieces).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(bytes.byteLength!==TERRAIN.rawBytes)throw Error('ALTI-DECOMPRESSE');
 return makeTerrainReader(graph,bytes,{samples:TERRAIN.samples,spacingM:TERRAIN.spacingM,missing:TERRAIN.missing});
}
