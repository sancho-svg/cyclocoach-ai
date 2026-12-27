// Display-only controller: same map DOM, same GPS/Sensors, no navigation or storage.
const marker='cyclocoach-map-expanded-v1';
export function mapCanvasSize(expanded,width,height,dpr=1){
 if(!expanded||!Number.isFinite(width)||!Number.isFinite(height)||width<20||height<20)return {width:640,height:540};
 const scale=Math.min(1.6,Math.max(1,Number.isFinite(dpr)?dpr:1),4096/width,4096/height);
 return {width:Math.max(20,Math.round(width*scale)),height:Math.max(20,Math.round(height*scale))};
}
export function createMapExpansion(map,{doc=document,win=window,onChange=()=>{}}={}){
 let active=false,nativeSeen=false,closing=false,orientationLocked=false,serial=0,own=null,inert=[];
 function apply(next){
  active=next;map.dataset.expanded=String(next);doc.body.dataset.mapExpanded=String(next);
  if(next){
   onChange(true);
   // Hide other interactive surfaces from screen readers/keyboard, not just touch.
   for(let node=map;node.parentElement&&node!==doc.body;node=node.parentElement){
    for(const sib of node.parentElement.children)if(sib!==node&&!sib.inert){sib.inert=true;inert.push(sib)}
   }
  }else{for(const sib of inert)sib.inert=false;inert=[];onChange(false);}
 }
 function unlock(){if(orientationLocked){orientationLocked=false;try{win.screen?.orientation?.unlock?.()}catch{}}}
 function exitNative(){if(doc.fullscreenElement===map)try{Promise.resolve(doc.exitFullscreen()).catch(()=>{})}catch{}}
 function close({historyPopped=false}={}){
  if(!active)return;
  ++serial;apply(false);nativeSeen=false;unlock();exitNative();
  const id=own;own=null;
  if(!historyPopped&&id&&win.history.state?.[marker]===id){
   closing=true;try{win.history.back()}catch{closing=false;}
  }
 }
 function fullscreenChange(){
  if(doc.fullscreenElement===map){
   if(!active){exitNative();return;}
   if(nativeSeen)return;
   nativeSeen=true;map.dataset.fullscreenMode='native';
   // Android supports portrait locking in native fullscreen on compatible devices.
   const g=serial;try{const p=win.screen?.orientation?.lock?.('portrait');if(p)Promise.resolve(p).then(()=>{if(active&&g===serial)orientationLocked=true;else try{win.screen.orientation.unlock()}catch{}}).catch(()=>{})}catch{}
   onChange(true);
  }else if(active&&nativeSeen){close();}
 }
 function open(){
  if(active||closing)return false;
  const g=++serial;nativeSeen=false;map.dataset.fullscreenMode='viewport';apply(true);
  // A same-document back entry allows Android back to leave the fallback view.
  try{const id='map-'+g+'-'+Date.now();win.history.pushState({[marker]:id},'',win.location.href);own=id}catch{own=null;}
  // Use the real click's transient activation, never from a timer.
  if(typeof map.requestFullscreen==='function'&&doc.fullscreenEnabled!==false){
   try{Promise.resolve(map.requestFullscreen()).catch(()=>{/* fixed-viewport fallback remains active */})}catch{}
  }
  return true;
 }
 function pop(){closing=false;if(active&&(!own||win.history.state?.[marker]!==own))close({historyPopped:true});}
 doc.addEventListener('fullscreenchange',fullscreenChange);
 win.addEventListener('popstate',pop);
 win.addEventListener('keydown',e=>{if(active&&e.key==='Escape'){e.preventDefault();close()}});
 return {open,close,active:()=>active};
}
