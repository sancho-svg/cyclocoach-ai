import {metres} from './vendor/coach-route-weather/legacy/gpx.mjs';
// GPX preview only: geometric distance, provided elevations, no interpolation or routing.
export function elevationProfile(item){
 let distance=0,covered=0,low=Infinity,high=-Infinity,count=0,paths=[];
 for(const seg of item?.segments??[]){let line=[];for(let i=0;i<seg.length;i++){
  const p=seg[i],prev=seg[i-1],d=prev?metres(prev,p):0;distance+=d;
  if(Number.isFinite(p.ele)){low=Math.min(low,p.ele);high=Math.max(high,p.ele);count++;line.push({x:distance,y:p.ele});}
  else{if(line.length)paths.push(line);line=[];}
  if(prev&&Number.isFinite(prev.ele)&&Number.isFinite(p.ele))covered+=d;
 }if(line.length)paths.push(line);}
 return {distance,coverage:distance>0?covered/distance:null,low:count?low:null,high:count?high:null,count,paths:paths.filter(path=>path.length>=2&&path.at(-1).x>path[0].x)};
}
export function drawElevation(canvas,model){
 const c=canvas.getContext('2d');if(!c||!model.paths.length||!(model.distance>0))return false;
 const w=canvas.width,h=canvas.height,left=62,right=w-20,top=18,bottom=h-42;
 const range=Math.max(1,model.high-model.low),lo=model.low-range*.1,hi=model.high+range*.1;
 const x=v=>left+(right-left)*v/model.distance,y=v=>bottom-(bottom-top)*(v-lo)/(hi-lo);
 c.clearRect(0,0,w,h);c.fillStyle='#f6faf9';c.fillRect(0,0,w,h);c.font='18px system-ui';c.fillStyle='#496675';c.textAlign='right';c.lineWidth=1;
 for(let i=0;i<=4;i++){const value=lo+(hi-lo)*i/4,pos=y(value);c.strokeStyle='#d5e4e6';c.beginPath();c.moveTo(left,pos);c.lineTo(right,pos);c.stroke();c.fillText(String(Math.round(value)),left-8,pos+5)}
 c.strokeStyle='#08765e';c.lineWidth=3.5;c.lineJoin='round';for(const line of model.paths){c.beginPath();for(let i=0;i<line.length;i++){const t=line[i];if(i)c.lineTo(x(t.x),y(t.y));else c.moveTo(x(t.x),y(t.y));}c.stroke()}
 c.fillStyle='#496675';c.textAlign='left';c.fillText('0 km',left,bottom+28);c.textAlign='right';c.fillText((model.distance/1000).toLocaleString('fr-FR',{maximumFractionDigits:1})+' km',right,bottom+28);return true;
}
