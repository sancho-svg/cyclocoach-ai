// Map view only: no route changes, no location acquisition, no storage.
export const MIN_MAP_WIDTH=90, MAX_TRACK_WIDTH=50000;
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v)),finite=Number.isFinite;
export function zoomMapFrame(frame,from,to,ratio){
 if(!frame||!frame.center?.every(finite)||!finite(frame.viewWidth)||!finite(frame.width)||!finite(frame.height)||!finite(ratio)||ratio<=0||!from?.every(finite)||!to?.every(finite))return null;
 const overview=frame.anchor===null,maximum=overview?Math.max(MAX_TRACK_WIDTH,frame.fitWidth??0):MAX_TRACK_WIDTH;
 const width=clamp(frame.viewWidth*ratio,MIN_MAP_WIDTH,maximum);
 if(!overview)return {kind:'tracking',width};
 // In a north-up overview preserve the real-world point under the pinch centroid.
 const oldScale=frame.width/frame.viewWidth,newScale=frame.width/width;
 const x=frame.center[0]+(from[0]-frame.width/2)/oldScale-(to[0]-frame.width/2)/newScale;
 const y=frame.center[1]-(from[1]-frame.height/2)/oldScale+(to[1]-frame.height/2)/newScale;
 return {kind:'overview',width,center:[x,y]};
}
export function bindMapPinch(canvas,{enabled,getFrame,onZoom}){
 const points=new Map();let start=null;
 const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height]};
 const geometry=()=>{const [a,b]=[...points.values()];if(!a||!b)return null;return {mid:[(a[0]+b[0])/2,(a[1]+b[1])/2],distance:Math.hypot(a[0]-b[0],a[1]-b[1])}};
 function begin(){const g=geometry(),frame=getFrame();start=g&&frame&&g.distance>=12?{...g,frame}:null;}
 function down(e){if(e.pointerType!=='touch'||!enabled())return;points.set(e.pointerId,point(e));try{canvas.setPointerCapture(e.pointerId)}catch{}if(points.size===2)begin();else start=null;}
 function move(e){if(!points.has(e.pointerId))return;if(!enabled()){cancel();return}points.set(e.pointerId,point(e));if(points.size!==2)return;const g=geometry(),current=getFrame();if(!current||!g||g.distance<8)return;if(!start||!!start.frame.anchor!==!!current.anchor){begin();return}const result=zoomMapFrame(start.frame,start.mid,g.mid,start.distance/g.distance);if(result)onZoom(result);}
 function up(e){points.delete(e.pointerId);start=null;if(points.size===2)begin();}
 function cancel(){points.clear();start=null;}
 canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);canvas.addEventListener('lostpointercapture',up);
 return {cancel};
}

// Cyclist tracking camera only. An explicit manual zoom remains in force until
// Recentrer; qualified GPS speed selects a stable automatic width in the background.
export const AUTO_CLOSE_WIDTH=300;
export function createCyclistZoom(){
 let auto=AUTO_CLOSE_WIDTH,custom=null,lastFix=null,candidate=null,count=0;
 function clearPending(){candidate=null;count=0}
 function observe(v,now){
  const t=v?.gpsTimestamp,s=v?.speedKmh;
  if(!v?.gpsObserved||!finite(t)||!finite(now)||now<t||now-t>2000||!finite(s)||s<0||!finite(v.gpsAccuracyM)||v.gpsAccuracyM<=0||v.gpsAccuracyM>25){
   clearPending();lastFix=null;return width();
  }
  if(t===lastFix)return width();
  if(lastFix!==null&&(t<lastFix||t-lastFix>3000))clearPending();
  lastFix=t;
  // Hysteresis around the speed thresholds avoids oscillation when speed varies a little.
  const next=auto===300?(s>=36?600:s>=21?450:300):auto===450?(s>=36?600:s<=17?300:450):(s<=17?300:s<=31?450:600);
  if(next===auto){clearPending();return width();}
  if(next!==candidate){candidate=next;count=1;}else count++;
  // Two distinct recent fixes, never repeated rendering of the same GPS fix.
  if(count>=2){auto=next;clearPending();}
  return width();
 }
 function width(){return custom??auto}
 function manual(w){if(finite(w)&&w>0)custom=clamp(w,MIN_MAP_WIDTH,MAX_TRACK_WIDTH);return width()}
 function recenter(){custom=null;return width()}
 function start(){auto=AUTO_CLOSE_WIDTH;custom=null;lastFix=null;clearPending();return width()}
 return Object.freeze({observe,width,manual,recenter,start,mode:()=>custom===null?'AUTO':'MANUAL',automaticWidth:()=>auto});
}
