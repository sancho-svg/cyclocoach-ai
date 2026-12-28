import {workoutTypes,phaseSeconds,MAX_PHASES} from './structured-workout.mjs';
import {GPX_SOURCE,makeImportedRoute,unpackImportedRoute} from './gpx-training.mjs';
import {validateTerrainProfile} from './terrain-profile.mjs';
// Local, versioned handoff. No network, no automatic prescription or history write.
export const DRAFT_KEY='cyclocoach-plan-route-v1';
const finite=Number.isFinite,types=workoutTypes;
const interval=(x,max)=>Array.isArray(x)&&x.length===2&&x.every(n=>finite(n)&&n>=0&&n<=max)&&x[0]<=x[1];
const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&finite(Date.parse(x));
export function routeRange(plan){
 if(!types.includes(plan?.type)||plan.environment==='indoor'||!Number.isInteger(plan.A?.minutes)||plan.A.minutes<=0||!interval(plan.A.km,1000))return null;
 const min=Math.max(10,plan.A.km[0]),max=Math.min(100,plan.A.km[1]);return min<=max?[min,max]:null;
}
export function importRange(plan){
 if(!types.includes(plan?.type)||plan.environment==='indoor'||!Number.isInteger(plan.A?.minutes)||plan.A.minutes<=0||!interval(plan.A.km,1000)||plan.A.km[1]<=0)return null;
 return [...plan.A.km];
}
export function planDraft(plan,day,now=Date.now(),mode='loop'){
 const range=mode==='gpx'?importRange(plan):routeRange(plan);if(!range||!dateOK(day)||!finite(now))throw Error('Pas de plage cycliste locale compatible.');
 const session={created:new Date(now).toISOString(),day,type:plan.type,minutes:plan.A.minutes,km:plan.A.km,gain:plan.A.gain??null,hr:plan.A.hr,reasons:plan.reasons??[],...(plan.experiment?{experiment:plan.experiment}:{}),...(plan.type!=='récupération'&&Array.isArray(plan.cadence)?{cadenceTargets:plan.cadence.map(c=>[c.easy,...c.target,c.hard])}:{})};
 return checkDraft({version:1,issued:now,session,range,blocks:plan.A.blocks,...(mode==='gpx'?{mode:'gpx'}:{})},now);
}
export function validateRoutePhases(blocks,minutes){
 if(!Array.isArray(blocks)||blocks.length<1||blocks.length>MAX_PHASES||blocks.some(b=>phaseSeconds(b)===null||!interval(b.hr,220)||typeof b.name!=='string'||b.name.length>100||typeof b.instruction!=='string'||b.instruction.length>3000)||blocks.reduce((n,b)=>n+phaseSeconds(b),0)!==minutes*60)throw Error('Phases invalides.');
 return blocks.map(b=>({name:b.name,minutes:b.minutes,hr:[...b.hr],instruction:b.instruction}));
}
export function checkDraft(d,now=Date.now(),{checkAge=true}={}){
 const s=d?.session,gpx=d?.mode==='gpx';
 if(d?.version!==1||!finite(d.issued)||checkAge&&(now<d.issued-1000||now-d.issued>2*3600000)||!s||!types.includes(s.type)||!dateOK(s.day)||!finite(Date.parse(s.created))||!Number.isInteger(s.minutes)||s.minutes<1||s.minutes>600||!interval(s.km,1000)||s.gain!==null&&!interval(s.gain,30000)||!interval(s.hr,220)||(d.mode!==undefined&&!['gpx','loop'].includes(d.mode))||!interval(d.range,gpx?1000:100)||d.range[0]!== (gpx?s.km[0]:Math.max(10,s.km[0]))||d.range[1]!== (gpx?s.km[1]:Math.min(100,s.km[1]))||(!gpx&&d.range[0]<10))throw Error('Séance non qualifiée.');
 validateRoutePhases(d.blocks,s.minutes);
 if(d.preparedRoute!==undefined){
  if(!gpx||d.saved)throw Error('Transfert GPX incompatible.');
  const r=unpackImportedRoute(d.preparedRoute).route;
  if(r.distanceM<d.range[0]*1000||r.distanceM>d.range[1]*1000)throw Error('GPX hors prescription.');
 }
 if(d.saved){const r=validateChosenRoute(s.chosenRoute);if((r.source===GPX_SOURCE)!==gpx||r.distanceM<d.range[0]*1000||r.distanceM>d.range[1]*1000)throw Error('Parcours hors prescription.');}
 return d;
}
export function savedDraft(s,now=Date.now()){const gpx=s.chosenRoute?.source===GPX_SOURCE;return checkDraft({version:1,issued:now,session:s,range:gpx?s.km:[Math.max(10,s.km[0]),Math.min(100,s.km[1])],blocks:s.routePhases,saved:true,...(gpx?{mode:'gpx'}:{})},now)}
export function writeDraft(d,storage=sessionStorage){storage.setItem(DRAFT_KEY,JSON.stringify(checkDraft(d)))}
export function takeDraft(storage=sessionStorage,now=Date.now()){
 const raw=storage.getItem(DRAFT_KEY);if(!raw)return null;storage.removeItem(DRAFT_KEY);
 try{return checkDraft(JSON.parse(raw),now)}catch{return null}
}
// Saved geometry is undensified Lambert-93. Revalidate exact length and closure;
function encodeGeometry(points){
 const bytes=new Uint8Array(points.length*16),view=new DataView(bytes.buffer);
 for(let i=0;i<points.length;i++){view.setFloat64(i*16,points[i][0],true);view.setFloat64(i*16+8,points[i][1],true)}
 let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str);
}
function decodeGeometry(encoded){
 if(typeof encoded!=='string'||encoded.length>256000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('Géométrie encodée invalide.');
 const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),view=new DataView(bytes.buffer);if(bytes.length%16||bytes.length<64)throw Error('Géométrie encodée invalide.');
 return Array.from({length:bytes.length/16},(_,i)=>[view.getFloat64(i*16,true),view.getFloat64(i*16+8,true)]);
}
export function unpackChosenRoute(r){
 if(!r||r.version!==1||r.source!=='pays-auge-routes-v1'||!finite(r.distanceM)||r.distanceM<10000||r.distanceM>100000||!finite(r.unknownSurfaceM)||r.unknownSurfaceM<0||r.unknownSurfaceM>r.distanceM||!finite(r.primaryM)||r.primaryM<0||r.primaryM>r.distanceM||!finite(r.startOffsetM)||r.startOffsetM<0||r.startOffsetM>105)throw Error('Parcours invalide.');
 const points=r.geometry!==undefined?decodeGeometry(r.geometry):r.points;
 if(!Array.isArray(points)||points.length<4||points.length>12000)throw Error('Géométrie invalide.');
 let len=0;for(let i=0;i<points.length;i++){const p=points[i];if(!Array.isArray(p)||p.length!==2||!p.every(finite)||p[0]<480000||p[0]>520000||p[1]<6880000||p[1]>6920000)throw Error('Coordonnée invalide.');if(i)len+=Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]);}
 const a=points[0],b=points.at(-1);if(Math.hypot(a[0]-b[0],a[1]-b[1])>.01||Math.abs(len-r.distanceM)>Math.max(15,len*.002))throw Error('Géométrie invalide.');
 return {version:1,source:r.source,distanceM:r.distanceM,unknownSurfaceM:r.unknownSurfaceM,primaryM:r.primaryM,startOffsetM:r.startOffsetM,points,...(r.terrain?{terrain:validateTerrainProfile(r.terrain,r.distanceM)}:{})};
}
export function validateChosenRoute(r){if(r?.source===GPX_SOURCE)return unpackImportedRoute(r).route;const {points,...data}=unpackChosenRoute(r);return {...data,geometry:encodeGeometry(points)};}
export function attachRoute(d,r,now=Date.now()){
 checkDraft(d,now);if(d.saved)throw Error('Parcours déjà enregistré.');const route=d.mode==='gpx'?makeImportedRoute(r,d):validateChosenRoute({...r,version:1,source:'pays-auge-routes-v1'});
 if(route.distanceM<d.range[0]*1000||route.distanceM>d.range[1]*1000)throw Error('Distance hors prescription.');
 return {...d.session,created:new Date(now).toISOString(),chosenRoute:route,routePhases:validateRoutePhases(d.blocks,d.session.minutes)};
}
