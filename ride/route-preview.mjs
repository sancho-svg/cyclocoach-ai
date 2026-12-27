// Route comparison: locally computed geometry and qualified terrain spans only.
import {terrainPlot} from '../terrain-profile.mjs';
const finite=Number.isFinite;
export function comparisonModel(routes){
 const cards=routes.map(r=>{
  const points=Array.isArray(r.points)&&r.points.length>=2&&r.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(finite))?r.points:[];
  let box=null;
  if(points.length){
   let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
   for(const [x,y] of points){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
   if(x1>x0||y1>y0)box={x0,y0,x1,y1};
  }
  const paths=r.terrain?.knownM>0?terrainPlot(r.terrain).paths:[];
  return {points,box,paths,distance:r.distanceM,coverage:r.terrain?.coverage??0};
 });
 let extent=1,dist=1000,low=Infinity,high=-Infinity;
 for(const c of cards){
  if(c.box)extent=Math.max(extent,c.box.x1-c.box.x0,c.box.y1-c.box.y0);
  if(finite(c.distance))dist=Math.max(dist,c.distance);
  for(const path of c.paths)for(const p of path){low=Math.min(low,p.y);high=Math.max(high,p.y)}
 }
 dist=Math.ceil(dist/1000)*1000;
 const altitude=finite(low)&&finite(high)?[Math.floor(low/10)*10,Math.max(Math.floor(low/10)*10+20,Math.ceil(high/10)*10)]:null;
 return {cards,extent,dist,altitude};
}
function canvas(w,h,label){
 const el=document.createElement('canvas');el.width=w*2;el.height=h*2;el.setAttribute('role','img');el.setAttribute('aria-label',label);
 const ctx=el.getContext('2d');ctx?.scale(2,2);
 return {el,ctx,w,h};
}
function line(ctx,pts,color,width){
 if(!pts.length)return;
 ctx.beginPath();ctx.moveTo(...pts[0]);for(const p of pts.slice(1))ctx.lineTo(...p);
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();
}
function label(text,cls){const el=document.createElement('div');el.className=cls;el.textContent=text;return el}
function plotMap(c,model){
 const {el,ctx,w,h}=canvas(124,108,'Tracé schématique de la boucle, nord en haut, point de départ marqué.');
 if(!ctx||!c.box)return el;
 const b=c.box,s=(Math.min(w,h)-26)/model.extent,mx=(b.x0+b.x1)/2,my=(b.y0+b.y1)/2;
 const xy=([x,y])=>[w/2+(x-mx)*s,h/2-(y-my)*s];
 ctx.fillStyle='#eaf2f2';ctx.fillRect(0,0,w,h);
 ctx.strokeStyle='#d5e4e6';ctx.lineWidth=.6;
 for(let x=14;x<w;x+=16){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke()}
 for(let y=14;y<h;y+=16){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
 const path=c.points.map(xy);line(ctx,path,'#fff',5);line(ctx,path,'#087a69',2.4);
 const [x,y]=path[0];ctx.beginPath();ctx.arc(x,y,4.7,0,Math.PI*2);ctx.fillStyle='#143952';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.6;ctx.stroke();
 ctx.fillStyle='#315268';ctx.font='bold 10px sans-serif';ctx.fillText('N ↑',5,11);
 return el;
}
function plotProfile(c,model){
 const {el,ctx,w,h}=canvas(210,108,'Profil d’altitude estimé IGN ; les zones sans données sont laissées vides.');
 if(!ctx||!model.altitude||!c.paths.length)return el;
 const [lo,hi]=model.altitude,left=4,right=w-4,top=10,bottom=h-8;
 const xy=p=>[left+p.x/model.dist*(right-left),bottom-(p.y-lo)/(hi-lo)*(bottom-top)];
 ctx.fillStyle='#f0f5f7';ctx.fillRect(0,0,w,h);
 ctx.strokeStyle='#d6e2eb';ctx.lineWidth=.7;
 for(let i=0;i<5;i++){const y=top+(bottom-top)*i/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke()}
 for(const span of c.paths){
  const pts=span.map(xy);
  ctx.beginPath();ctx.moveTo(pts[0][0],bottom);for(const p of pts)ctx.lineTo(...p);ctx.lineTo(pts.at(-1)[0],bottom);ctx.closePath();
  const grad=ctx.createLinearGradient(0,top,0,bottom);grad.addColorStop(0,'#83cfbb');grad.addColorStop(1,'#d7ece6');ctx.fillStyle=grad;ctx.fill();line(ctx,pts,'#1d7868',1.8);
 }
 return el;
}
export function renderRoutePreview(c,model){
 const el=document.createElement('div');el.className='route-preview';
 const map=document.createElement('div');map.className='route-preview-panel';
 map.append(label('Tracé · nord en haut','route-preview-label'));
 if(c.box)map.append(plotMap(c,model));else map.append(label('Tracé indisponible','route-preview-empty'));
 map.append(label('● Départ / arrivée','route-preview-note'));
 const alt=document.createElement('div');alt.className='route-preview-panel';
 alt.append(label('Relief estimé · IGN','route-preview-label'));
 if(c.paths.length&&model.altitude){
  alt.append(plotProfile(c,model));
  alt.append(label(model.altitude[0]+'–'+model.altitude[1]+' m · 0–'+(model.dist/1000)+' km','route-preview-note'));
 }else alt.append(label('Altitude indisponible','route-preview-empty'));
 el.append(map,alt);return el;
}
