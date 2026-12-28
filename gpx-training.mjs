// A selected GPX trace is associated only on an explicit prescription save.
// No routing or repair: preserve original coordinates and supplied elevations.
import {metres,MAX_POINTS} from './ride/vendor/coach-route-weather/legacy/gpx.mjs';
import {forward} from './ride/vendor/coach-altitude-evidence/legacy/banc-r20e-axes-routiers/lambert93.mjs';
export const GPX_SOURCE='gpx-import-v1';
const finite=Number.isFinite, fail=x=>{throw Error(x)};
export function inspectTrainingGPX(item){
 if(item?.type!=='trace'||!Array.isArray(item.segments)||item.segments.length!==1)fail('Sélectionne une trace GPX continue (un seul segment), pas un itinéraire à router.');
 const seg=item.segments[0];
 if(!Array.isArray(seg)||seg.length<2||seg.length>MAX_POINTS)fail('Nombre de points GPX invalide.');
 let distanceM=0,knownM=0,gainM=0,maxGapM=0;
 for(let i=0;i<seg.length;i++){
  const p=seg[i];if(!p||!finite(p.lat)||!finite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180||p.ele!==null&&(!finite(p.ele)||Math.abs(p.ele)>12000))fail('Coordonnées ou altitude GPX invalides.');
  forward(p.lat,p.lon); // same projection used by navigation
  if(i){const a=seg[i-1],d=metres(a,p);distanceM+=d;maxGapM=Math.max(maxGapM,d);
   if(finite(a.ele)&&finite(p.ele)){knownM+=d;gainM+=Math.max(0,p.ele-a.ele);}
  }
 }
 if(!finite(distanceM)||distanceM<=0||distanceM>1000000)fail('Distance GPX non exploitable.');
 if(maxGapM>500)fail('Trace trop espacée (plus de 500 m entre deux points). Aucun raccord inventé.');
 return {distanceM,coverage:knownM/distanceM,gainM:knownM>0?gainM:null,maxGapM};
}
export function importedFit(item,draft){
 const stats=inspectTrainingGPX(item),range=draft?.range,goal=draft?.session?.gain;
 if(!Array.isArray(range)||stats.distanceM<range[0]*1000||stats.distanceM>range[1]*1000)fail('Distance hors de la prescription. Reviens au coach pour choisir une séance adaptée.');
 const gainStatus=stats.gainM===null||stats.coverage<.95?'inconnu':!goal?'indicatif':stats.gainM>goal[1]?'élevé':stats.gainM<goal[0]?'faible':'compatible';
 return {...stats,gainStatus};
}
function encode(points){
 const bytes=new Uint8Array(points.length*24),v=new DataView(bytes.buffer);
 for(let i=0;i<points.length;i++){const p=points[i];v.setFloat64(i*24,p.lat,true);v.setFloat64(i*24+8,p.lon,true);v.setFloat64(i*24+16,p.ele===null?NaN:p.ele,true)}
 let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(raw);
}
function decode(s){
 if(typeof s!=='string'||s.length>MAX_POINTS*32||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))fail('Trace GPX encodée invalide.');
 const b=Uint8Array.from(atob(s),x=>x.charCodeAt(0)),v=new DataView(b.buffer);
 if(b.length%24||b.length<48)fail('Trace GPX encodée invalide.');
 return Array.from({length:b.length/24},(_,i)=>{const ele=v.getFloat64(i*24+16,true);return {lat:v.getFloat64(i*24,true),lon:v.getFloat64(i*24+8,true),ele:Number.isNaN(ele)?null:ele}});
}
export function makeImportedRoute(item,draft){
 const stats=importedFit(item,draft);
 return {version:1,source:GPX_SOURCE,name:String(item.name??'').slice(0,250),distanceM:stats.distanceM,geometry:encode(item.segments[0])};
}
export function unpackImportedRoute(r){
 if(r?.version!==1||r.source!==GPX_SOURCE||typeof r.name!=='string'||r.name.length>250||!finite(r.distanceM))fail('Parcours GPX enregistré invalide.');
 const item={type:'trace',name:r.name,segments:[decode(r.geometry)]},stats=inspectTrainingGPX(item);
 if(Math.abs(stats.distanceM-r.distanceM)>0.01)fail('Distance GPX enregistrée incohérente.');
 return {item,stats,route:{version:1,source:GPX_SOURCE,name:r.name,distanceM:stats.distanceM,geometry:encode(item.segments[0])}};
}
