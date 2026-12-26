import {MAP} from './map-manifest.mjs';
export const MAP_CACHE='cyclocoach-map-pays-auge-v1-'+MAP.chunks[0].sha256.slice(0,12);
const base=new URL('./maps/pays-auge-v1/',import.meta.url),finite=Number.isFinite;
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export const mapMB=(MAP.compressedBytes/1e6).toFixed(1).replace('.',',');
export async function openRoadMap({download=false,progress=()=>{},cacheStorage=globalThis.caches,fetcher=globalThis.fetch}={}){
 if(!cacheStorage||typeof DecompressionStream!=='function')throw Error('CARTE-NON-COMPATIBLE');
 const cache=await cacheStorage.open(MAP_CACHE),pieces=[];let total=0;
 for(let i=0;i<MAP.chunks.length;i++){
  const p=MAP.chunks[i],url=new URL(p.file,base).href;
  let r=await cache.match(url),b=r?await r.arrayBuffer():null;
  if(!b||b.byteLength!==p.bytes||await sha(b)!==p.sha256){
   if(!download)throw Error('CARTE-NON-PREPAREE');
   r=await fetcher(url,{cache:'no-store',credentials:'same-origin',redirect:'error'});
   if(!r.ok||r.url!==url)throw Error('TELECHARGEMENT-CARTE');
   b=await r.arrayBuffer();
   if(b.byteLength!==p.bytes||await sha(b)!==p.sha256)throw Error('CARTE-INTEGRE-ECHEC');
   await cache.put(url,new Response(b,{headers:{'Content-Type':'application/octet-stream'}}));
  }
  pieces.push(b);total+=b.byteLength;progress(i+1,MAP.chunks.length);
 }
 if(total!==MAP.compressedBytes)throw Error('TAILLE-CARTE');
 const bytes=await new Response(new Blob(pieces).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(bytes.byteLength!==MAP.rawBytes)throw Error('TAILLE-DECOMPRESSEE');
 const data=JSON.parse(new TextDecoder().decode(bytes));
 if(data.version!==1||JSON.stringify(data.bbox)!==JSON.stringify(MAP.bounds)||data.step!==2000||Object.keys(data.cells).length!==MAP.cells||data.junctions.length!==MAP.junctions||data.places.length!==MAP.places)throw Error('STRUCTURE-CARTE');
 return data;
}
export function localMapCoverage(data,center,radius=0){
 if(!data||!center?.every(finite))return 'NONE';const [x,y]=center,[a,b,c,d]=data.bbox;
 if(x<a||x>c||y<b||y>d)return 'OUTSIDE';
 if(x-radius<a||x+radius>c||y-radius<b||y+radius>d)return 'EDGE';
 // Source extent may include gaps near departmental boundaries or at sea.
 return 'REGION';
}
const styles={
 8:['#a0a9ad',2.4],7:['#7aafd0',2.2],6:['#b5b8a8',1.6],5:['#64a787',2.3],
 4:['#e4dfe0',2.2],3:['#fff',4.5],2:['#fdf4d7',6],1:['#f5d69a',7.4],0:['#e5bba0',8],
};
export function drawRoadMap(ctx,data,frame,{width,height}){
 if(!data||!frame||localMapCoverage(data,frame.center,frame.radius)==='OUTSIDE')return false;
 const {center:[x,y],radius,project,scale}=frame,step=data.step;
 if(!finite(radius)||radius>40000)return false;
 const minX=Math.floor((x-radius)/step),maxX=Math.floor((x+radius)/step),minY=Math.floor((y-radius)/step),maxY=Math.floor((y+radius)/step);
 const cellList=[];for(let i=minX;i<=maxX;i++)for(let j=minY;j<=maxY;j++){const c=data.cells[i+','+j];if(c)cellList.push([i*step,j*step,c]);}
 // Road hierarchy, casings for legibility and separate minor paths.
 for(const type of [7,8,6,5,4,3,2,1,0]){
  if((type===6||type===4)&&scale<.35||scale<.06&&[3,5,8].includes(type))continue;
  const [color,w]=styles[type],line=Math.max(.7,Math.min(w,w*Math.max(scale<.06?.16:.5,Math.min(1,scale))));
  ctx.beginPath();for(const [ox,oy,cell] of cellList){const s=cell[type]??[];for(let k=0;k<s.length;k+=4){const a=[ox+s[k],oy+s[k+1]],b=[ox+s[k+2],oy+s[k+3]];
   if(Math.max(a[0],b[0])<x-radius||Math.min(a[0],b[0])>x+radius||Math.max(a[1],b[1])<y-radius||Math.min(a[1],b[1])>y+radius)continue;
   ctx.moveTo(...project(a));ctx.lineTo(...project(b));}}
  ctx.lineCap='round';ctx.lineJoin='round';ctx.setLineDash(type===6?[4,6]:type===8?[8,4]:[]);
  if([0,1,2,3].includes(type)){ctx.lineWidth=line+(scale<.06?.8:2);ctx.strokeStyle='#b9b8ad';ctx.stroke();}
  ctx.lineWidth=line;ctx.strokeStyle=color;ctx.stroke();
 }
 ctx.setLineDash([]);ctx.textAlign='center';ctx.textBaseline='middle';
 const occupied=[];for(const [px,py,kind,name] of [...data.places].sort((a,b)=>['city','town','village','suburb','hamlet'].indexOf(a[2])-['city','town','village','suburb','hamlet'].indexOf(b[2]))){
  if(Math.abs(px-x)>radius||Math.abs(py-y)>radius||scale<.12&&!['city','town','village'].includes(kind))continue;
  const [sx,sy]=project([px,py]);if(sx<10||sx>width-10||sy<12||sy>height-12)continue;
  const size=scale<.035?(kind==='city'||kind==='town'?19:13):kind==='city'||kind==='town'?22:17;ctx.font='600 '+size+'px system-ui';const w=ctx.measureText(name).width;
  if(occupied.some(([a,b,c,d])=>sx+w/2>a&&sx-w/2<c&&sy+size>b&&sy-size<d))continue;
  occupied.push([sx-w/2-4,sy-size,sx+w/2+4,sy+size]);ctx.lineWidth=4;ctx.strokeStyle='#f8faf5';ctx.strokeText(name,sx,sy);ctx.fillStyle='#455a56';ctx.fillText(name,sx,sy);
 }
 return cellList.length>0;
}
