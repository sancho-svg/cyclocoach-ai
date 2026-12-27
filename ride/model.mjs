// Adaptation RC4 P2 privée. Aucune commande de navigation, aucune écriture FIT.
// Mesures partielles : mêmes bornes que R32R/R38V, jamais de distance complète.
import {speedDisplay} from './vendor/native-activity/r38v/field-observation.mjs';
import {MIN_MAP_WIDTH,MAX_TRACK_WIDTH} from './map-zoom.mjs';
import {createCourse,createViewport,VIEW_WIDTHS} from './vendor/coach-route-forecast/session/r32l/camera.mjs';
import {forward} from './vendor/coach-altitude-evidence/legacy/banc-r20e-axes-routiers/lambert93.mjs';
import {metres,summary} from './vendor/coach-route-weather/legacy/gpx.mjs';
import {limits} from './vendor/native-activity/r32r/journal.mjs';
const ms=Number.isSafeInteger,finite=Number.isFinite;
export const flags=Object.freeze({navigationAuthorized:false,activationAuthorized:false,productionWriterAuthorized:false,gradeQualified:false,cadenceTarget:null});
const freshGPS=(e,now)=>{const g=e?.gps;return g?.status==='OBSERVED'&&ms(e.at)&&ms(now)&&ms(g.timestamp)&&now>=e.at&&now-e.at<4000&&e.at>=g.timestamp&&now-g.timestamp<4000&&finite(g.accuracyM)&&g.accuracyM>0&&g.accuracyM<=limits.gpsAccuracyM&&finite(g.lat)&&finite(g.lon)};
const freshBLE=(e,now,k)=>{const b=e?.[k];return b?.status==='OBSERVED'&&ms(b.timestamp)&&ms(now)&&ms(e.at)&&now>=e.at&&e.at>=b.timestamp&&now-b.timestamp<=limits.bleAgeMs&&finite(b.value)&&(k==='heart'?b.value>=25&&b.value<=250:b.value>=15&&b.value<=220||b.value===0&&b.zeroConfirmed===true)?b.value:null};
const checkHeading=(g,e,side)=>side?.sampleAt===e.at&&side.timestamp===g.timestamp&&side.lat===g.lat&&side.lon===g.lon&&side.accuracyM===g.accuracyM&&side.speedMps===g.speedMps&&finite(side.heading)&&side.heading>=0&&side.heading<360?side.heading:null;
// Exact pair qualification from R32R analysis, incremental; repeated fixes and
// missing intervals are not counted. Live display remains descriptive.
function acceptedPair(a,b){
 const dt=b.at-a.at,fixDt=b.gps.timestamp-a.gps.timestamp,g=a.gps,h=b.gps;
 if(dt<=0||dt>limits.maxSampleGapMs||fixDt<=0||fixDt>limits.maxSampleGapMs||Math.abs(fixDt-dt)>1000)return null;
 const dx=metres(g,h);if(!finite(dx)||dx/(fixDt/1000)>limits.maxStepSpeedMps||!finite(g.speedMps)||!finite(h.speedMps))return null;
 const predicted=(g.speedMps+h.speedMps)/2*fixDt/1000;
 if(Math.abs(dx-predicted)<=Math.max(3,g.accuracyM+h.accuracyM)&&g.speedMps>=1&&h.speedMps>=1&&dx>=.5)return {dt,dx};
 return null;
}
export function createRideView(){
 const course=createCourse();let startedAt=null,endedAt=null,last=null,latest=null,courseTimestamp=null,rollingMs=0,distanceM=0;
 function start(at){if(startedAt!==null||!ms(at)||at<0)throw Error('START');startedAt=at}
 function gap(){last=null;latest=null;courseTimestamp=null;course.invalidate()}
 function accept(event,sidecar=null,now=event?.at){
  if(startedAt===null||endedAt!==null||!ms(now)||!ms(event?.at)||event.at<startedAt||event.at>now||now-event.at>=4000||latest&&event.at<=latest.at){gap();return false}
  latest=event;
  if(!freshGPS(event,now)){last=null;courseTimestamp=null;course.invalidate();return true}
  const g=event.gps;
  if(last){const p=acceptedPair(last,event);if(p){rollingMs+=p.dt;distanceM+=p.dx}}
  last=event;
  if(courseTimestamp===null||g.timestamp>courseTimestamp){
   course.update({timestamp:g.timestamp,accuracy:g.accuracyM,lat:g.lat,lon:g.lon,speed:g.speedMps,heading:checkHeading(g,event,sidecar)},now);courseTimestamp=g.timestamp;
  }else if(g.timestamp<courseTimestamp){course.invalidate();courseTimestamp=null;last=null}
  return true;
 }
 function stop(now){if(startedAt===null||endedAt!==null||!ms(now)||now<startedAt)throw Error('STOP');endedAt=now;gap()}
 function display(now){
  const active=startedAt!==null&&endedAt===null,nowOK=ms(now)&&now>=startedAt;
  const e=active&&nowOK?latest:null,g=e?.gps,gps=freshGPS(e,now);let projected=null;
  if(gps)try{projected=forward(g.lat,g.lon)}catch{}
  const speed=gps&&ms(g.timestamp)&&now-g.timestamp<=2000?speedDisplay({...e,at:now}):{available:false,text:'Vitesse GPS : —'};
  return {active,elapsedMs:startedAt===null?null:Math.max(0,(endedAt??now)-startedAt),rollingMs,distanceM:rollingMs?distanceM:null,averageKmh:rollingMs?distanceM/(rollingMs/3600000)/1000:null,
   speedKmh:speed.available?g.speedMps*3.6:null,heart:freshBLE(e,now,'heart'),cadence:freshBLE(e,now,'cadence'),gpsObserved:gps,gpsTimestamp:gps?g.timestamp:null,gpsAccuracyM:gps?g.accuracyM:null,position:projected,course:gps&&projected?course.current(now):null,comfortRange:null,slopePercent:null,...flags};
 }
 return Object.freeze({start,accept,gap,stop,display});
}
export function projectTrace(item){
 if(!item||!Array.isArray(item.segments))throw Error('GPX-ABSENT');
 const stats=summary(item);if(stats.points>100000||stats.distanceMetres<=0)throw Error('GPX-INEXPLOITABLE');
 const parts=item.segments.map(seg=>seg.map(p=>forward(p.lat,p.lon)));
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const seg of parts)for(const [x,y] of seg){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
 return {parts,bounds:[minX,minY,maxX,maxY],stats,type:item.type,...flags};
}
export function traceFrame(trace,{width,height,position=null,course=null,viewWidth=600,overviewBounds=null,overviewCenter=null,overviewViewWidth=null,anchorYMax=null}={}){
 if((!trace&&!position&&!overviewBounds)||trace&&!Array.isArray(trace.parts)||!finite(width)||!finite(height)||width<20||height<20||width>4096||height>4096||!finite(viewWidth)||viewWidth<MIN_MAP_WIDTH||viewWidth>MAX_TRACK_WIDTH)return null;
 let project,anchor=null,arrow=null,orientation='NORD',center,radius=Infinity,scale,fitWidth=null;
 if(Array.isArray(position)&&position.length===2&&position.every(finite)){
  center=position;const baseWidth=VIEW_WIDTHS.includes(viewWidth)?viewWidth:600,viewport=createViewport({width,height,viewWidth:baseWidth,course,center});anchor=viewport.anchor;arrow=viewport.relativeArrow;orientation=viewport.orientation;
  const factor=baseWidth/viewWidth;scale=viewport.scale*factor;
  const original=anchor;
  if(finite(anchorYMax))anchor=[original[0],Math.max(0,Math.min(original[1],anchorYMax))];
  radius=Math.max(...[[0,0],[width,0],[0,height],[width,height]].map(([x,y])=>Math.hypot(x-anchor[0],y-anchor[1])))/scale;
  project=p=>{const q=viewport.project(p);return [anchor[0]+(q[0]-original[0])*factor,anchor[1]+(q[1]-original[1])*factor]};
 }else{
  const bounds=trace?.bounds??overviewBounds;if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(finite)||bounds[2]<bounds[0]||bounds[3]<bounds[1])return null;const [a,b,c,d]=bounds;center=[(a+c)/2,(b+d)/2];scale=Math.min((width-20)/Math.max(1,c-a),(height-20)/Math.max(1,d-b));fitWidth=width/scale;
  if(finite(overviewViewWidth)&&overviewViewWidth>=MIN_MAP_WIDTH&&overviewViewWidth<=Math.max(MAX_TRACK_WIDTH,fitWidth)){
   scale=width/overviewViewWidth;if(Array.isArray(overviewCenter)&&overviewCenter.length===2&&overviewCenter.every(finite))center=[Math.max(a,Math.min(c,overviewCenter[0])),Math.max(b,Math.min(d,overviewCenter[1]))];
  }
  radius=Math.hypot(width,height)/2/scale;project=([x,y])=>[width/2+(x-center[0])*scale,height/2-(y-center[1])*scale];
 }
 const lines=[];for(const seg of trace?.parts??[])for(let i=1;i<seg.length;i++){
  const a=seg[i-1],b=seg[i];if(Math.max(a[0],b[0])<center[0]-radius||Math.min(a[0],b[0])>center[0]+radius||Math.max(a[1],b[1])<center[1]-radius||Math.min(a[1],b[1])>center[1]+radius)continue;
  lines.push([project(a),project(b)]);
 }
 return {lines,anchor,arrow,orientation,center,radius,project,scale,width,height,viewWidth:width/scale,fitWidth,...flags};
}
