// Binary int16 decimetres, one uniform vector per graph link in canonical graph order.
export function makeTerrainReader(graph,buffer,{samples,spacingM=25,missing=-32768}={}){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength%2||spacingM!==25||missing!==-32768)throw Error('RESEAU-ALTI-STRUCTURE');
 const view=new DataView(buffer),offsets=[0],counts=[];
 for(const link of graph.links){const n=Math.ceil(link[5]/spacingM)+1;counts.push(n);offsets.push(offsets.at(-1)+n)}
 if(offsets.at(-1)!==samples||samples*2!==buffer.byteLength)throw Error('RESEAU-ALTI-TAILLE');
 for(let i=0;i<samples;i++){const v=view.getInt16(i*2,true);if(v!==missing&&(v<-1000||v>10000))throw Error('RESEAU-ALTI-VALEUR');}
 const read=(id,i)=>{const v=view.getInt16((offsets[id]+i)*2,true);return v===missing?null:v};
 function cut(id,from,to){
  if(!Number.isInteger(id)||id<0||id>=counts.length||![from,to].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||from===to)throw Error('RESEAU-ALTI-INTERVALLE');
  const n=counts[id],scale=n-1,a=Math.min(from,to),b=Math.max(from,to);
  const height=f=>{const x=f*scale,i=Math.floor(x),j=Math.ceil(x);if(i===j)return read(id,i);const p=read(id,i),q=read(id,j);return p===null||q===null?null:p+(q-p)*(x-i)};
  let points=[[a,height(a)]];
  for(let i=Math.floor(a*scale)+1;i<Math.ceil(b*scale);i++){const f=i/scale;if(f>a&&f<b)points.push([f,read(id,i)])}
  points.push([b,height(b)]);if(from>to)points.reverse();
  return points.map(([f,z])=>[(f-from)/(to-from),z]);
 }
 const stats=counts.map((n,id)=>{
  let missingCount=0,up=0,down=0;
  for(let i=1;i<n;i++){const a=read(id,i-1),b=read(id,i);if(a===null||b===null)missingCount++;else{up+=Math.max(0,(b-a)/10);down+=Math.max(0,(a-b)/10);}}
  return {missing:missingCount/(n-1),up,down};
 });
 return {cut,stats:(id,reverse=false)=>{const s=stats[id];return s?{missing:s.missing,gain:reverse?s.down:s.up}:null}};
}
