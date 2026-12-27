// Rebuildable derived data. No writes to the original rides/settings database.
// The FIT id is the SHA-256 used by saveRide and validated by restore.
// Cache is local only, versioned, and never a source of original report data.
import {advanced} from './advanced.mjs';
import {recoverMissingDistance} from './fit-summary.mjs';
import {cadenceGroups} from './next.mjs';
export const DERIVED_CACHE='cyclocoach-derived-rc8-v1';
export const cacheSignature=(profile,targets)=>JSON.stringify([5,profile.rest,profile.max,profile.threshold,targets]);
const validId=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
export function createPatch(fresh){
 return {date:fresh.date,summary:{km:fresh.summary.km,distanceSource:fresh.summary.distanceSource},lab:fresh.lab,quality:fresh.quality,diagnostics:fresh.diagnostics,climbs:fresh.climbs,descent:fresh.descent,motion:fresh.motion,endurance:fresh.endurance,coverage:fresh.bands.map(b=>[b.label,b.hrCoverage])};
}
export function applyPatch(report,patch){
 recoverMissingDistance(report,patch);
 report.lab=patch.lab;report.quality=patch.quality;report.diagnostics=patch.diagnostics;report.climbs=patch.climbs;report.descent=patch.descent;report.motion=patch.motion;report.endurance=patch.endurance;
 const c=new Map(patch.coverage);
 for(const band of report.bands)if(c.has(band.label))band.hrCoverage=c.get(band.label);
 return report;
}
const isPatch=p=>p&&typeof p.date==='string'&&p.summary&&Array.isArray(p.lab)&&p.quality&&p.diagnostics&&Array.isArray(p.climbs)&&p.motion&&p.motion.hrEvidence&&Object.hasOwn(p,"endurance")&&Array.isArray(p.coverage)&&p.coverage.every(x=>Array.isArray(x)&&x.length===2);
function reportRows(db){return new Promise((ok,no)=>{
 const tx=db.transaction('rides','readonly'),rows=[],req=tx.objectStore('rides').openCursor();
 req.onsuccess=()=>{const cursor=req.result;if(cursor){const {id,report}=cursor.value;rows.push({id,report});cursor.continue()}};
 tx.oncomplete=()=>ok(rows);tx.onerror=tx.onabort=()=>no(tx.error||Error('Lecture historique interrompue'));
})}
function readRide(db,id){return new Promise((ok,no)=>{const q=db.transaction('rides','readonly').objectStore('rides').get(id);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)})}
const digest=async buffer=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
export async function prepareReports(db,profile,emit,{cacheStorage=globalThis.caches,baseURL=new URL('.',import.meta.url),yieldWork=()=>Promise.resolve(),analyze=advanced}={}){
 const rows=await reportRows(db);
 // Worker messages clone; main-thread fallback must not share mutable references.
 emit({type:'base',rows:structuredClone(rows)});
 let cache=null;try{cache=await cacheStorage?.open(DERIVED_CACHE)}catch{}
 const ids=new Set(rows.filter(r=>validId(r.id)).map(r=>r.id));
 const cacheKey=id=>new URL('__ccai-derived-rc8/'+id,baseURL).href;
 // Remove derived material for no-longer-present rides, never touch other caches.
 if(cache)try{for(const req of await cache.keys()){const id=new URL(req.url).pathname.split('/').at(-1);if(!ids.has(id))await cache.delete(req)}}catch{}
 let hits=0,parsed=0,failed=0,done=0;
 for(const row of rows){
  try{
   const targets=row.report.bands.map(b=>b.target),signature=cacheSignature(profile,targets);let patch=null;
   if(cache&&validId(row.id))try{const hit=await cache.match(cacheKey(row.id));if(hit){const data=await hit.json();if(data.signature===signature&&data.id===row.id&&isPatch(data.patch))patch=data.patch}}catch{}
   if(patch){hits++}else{
    const raw=await readRide(db,row.id);
    if(!raw?.buffer||JSON.stringify(raw.report?.bands?.map(b=>b.target))!==JSON.stringify(targets))throw Error('Sortie modifiée pendant la lecture');
    patch=createPatch(analyze(raw.buffer,profile,targets));parsed++;
    // Verify source identity before making derived results reusable.
    if(cache&&validId(row.id))try{if(await digest(raw.buffer)===row.id)await cache.put(cacheKey(row.id),new Response(JSON.stringify({id:row.id,signature,patch}),{headers:{'Content-Type':'application/json'}}))}catch{}
   }
   applyPatch(row.report,patch);row.analysisVerified=true;
  }catch{row.analysisVerified=false;failed++}
  done++;if(done===rows.length||done%8===0)emit({type:'progress',done,total:rows.length,hits,parsed,failed});
  await yieldWork();
 }
 const ordered=rows.map(r=>r.report).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 return {rows,hits,parsed,failed,coarseGroups:cadenceGroups(ordered)};
}
