// RC4 only. Preserve the reference graph (aliases, cycles and shared backing buffers)
// using the established lossless V3 binary/primitive codec. The original formats are unchanged.
import {encodeRecord as encodeTree} from './record-v3.mjs';
import {decodeRecord as decodeTree} from './record-v3-readable-v1.mjs';
const schema='CCAI-RC4-reference-graph-v1',MAX=200000,DEPTH=128;
const ck=(b,m='GRAPHE-RC4-FORMAT')=>{if(!b)throw Error(m)};
const plain=x=>Object.getPrototypeOf(x)===Object.prototype;
const types=new Map(['Int8Array','Uint8Array','Uint8ClampedArray','Int16Array','Uint16Array','Int32Array','Uint32Array','Float32Array','Float64Array','BigInt64Array','BigUint64Array','Float16Array','DataView'].filter(n=>typeof globalThis[n]==='function').map(n=>[n,globalThis[n]]));
const primitive=x=>x===null||['undefined','string','number','boolean','bigint'].includes(typeof x);
const leaf=x=>x instanceof ArrayBuffer||x instanceof Blob||x instanceof Date;
export function packGraph(value){
 const nodes=[],seen=new Map();let tokens=0;
 function visit(x,d){
  ck(++tokens<=MAX*5&&d<=DEPTH,'GRAPHE-RC4-BUDGET');
  if(primitive(x))return ['v',x];
  ck(x&&typeof x==='object','GRAPHE-RC4-TYPE');
  if(seen.has(x))return ['r',seen.get(x)];
  ck(nodes.length<MAX,'GRAPHE-RC4-BUDGET');const id=nodes.length;seen.set(x,id);nodes.push(null);
  const next=v=>visit(v,d+1);
  let desc;
  if(leaf(x))desc=['leaf',x];
  else if(ArrayBuffer.isView(x)){
   const n=x.constructor.name;ck(types.has(n)&&x.buffer instanceof ArrayBuffer,'GRAPHE-RC4-VUE');desc=['view',n,x.byteOffset,x.byteLength,next(x.buffer)];
  }else if(x instanceof Map)desc=['map',[...x].map(([k,v])=>[next(k),next(v)])];
  else if(x instanceof Set)desc=['set',[...x].map(next)];
  else if(Array.isArray(x)){ck(x.length<=MAX&&Object.keys(x).every(k=>/^(0|[1-9][0-9]*)$/.test(k)&&Number(k)<x.length),'GRAPHE-RC4-TABLEAU');desc=['array',x.length,Object.keys(x).map(k=>[Number(k),next(x[k])])]}
  else{ck(plain(x)&&Object.getOwnPropertySymbols(x).length===0,'GRAPHE-RC4-TYPE');desc=['object',Object.keys(x).map(k=>[k,next(x[k])])]}
  nodes[id]=desc;return ['r',id];
 }
 const root=visit(value,0);return [schema,root,nodes];
}
export function unpackGraph(packed){
 ck(Array.isArray(packed)&&packed.length===3&&packed[0]===schema&&Array.isArray(packed[2])&&packed[2].length<=MAX);
 const defs=packed[2],values=[],state=new Uint8Array(defs.length);let tokens=0,visited=0;
 function resolve(t,d){
  ck(++tokens<=MAX*5&&d<=DEPTH&&Array.isArray(t)&&t.length===2,'GRAPHE-RC4-BUDGET');
  if(t[0]==='v'){ck(primitive(t[1]));return t[1]}
  const id=t[1];ck(t[0]==='r'&&Number.isSafeInteger(id)&&id>=0&&id<defs.length,'GRAPHE-RC4-REFERENCE');
  if(state[id]){ck(Object.hasOwn(values,id),'GRAPHE-RC4-REFERENCE-PREMATUREE');return values[id]}
  state[id]=1;visited++;
  const n=defs[id];ck(Array.isArray(n));const size=k=>ck(n.length===k),next=v=>resolve(v,d+1);
  const remember=value=>{values[id]=value;return value};
  function pairs(list,fn){ck(Array.isArray(list));for(const p of list){ck(Array.isArray(p)&&p.length===2);fn(p[0],p[1])}}
  let v;
  switch(n[0]){
   case 'leaf':size(2);ck(leaf(n[1]));v=remember(n[1]);break;
   case 'view':{
    size(5);const C=types.get(n[1]),off=n[2],bytes=n[3];
    ck(C&&Number.isSafeInteger(off)&&off>=0&&Number.isSafeInteger(bytes)&&bytes>=0,'GRAPHE-RC4-VUE');
    const b=next(n[4]);ck(b instanceof ArrayBuffer&&off<=b.byteLength&&bytes<=b.byteLength-off,'GRAPHE-RC4-VUE');
    if(n[1]==='DataView')v=remember(new C(b,off,bytes));else{ck(off%C.BYTES_PER_ELEMENT===0&&bytes%C.BYTES_PER_ELEMENT===0,'GRAPHE-RC4-VUE');v=remember(new C(b,off,bytes/C.BYTES_PER_ELEMENT))}break;
   }
   case 'array':case 'object':{
    const arr=n[0]==='array';size(arr?3:2);if(arr)ck(Number.isSafeInteger(n[1])&&n[1]>=0&&n[1]<=MAX);
    v=remember(arr?new Array(n[1]):{});const keys=new Set();
    pairs(n[arr?2:1],(k,x)=>{ck((arr?Number.isSafeInteger(k)&&k>=0&&k<v.length:typeof k==='string')&&!keys.has(k));keys.add(k);Object.defineProperty(v,k,{value:next(x),enumerable:true,writable:true,configurable:true})});break;
   }
   case 'map':size(2);v=remember(new Map());pairs(n[1],(k,x)=>{const a=next(k);ck(!v.has(a));v.set(a,next(x))});break;
   case 'set':size(2);v=remember(new Set());ck(Array.isArray(n[1]));for(const item of n[1]){const a=next(item);ck(!v.has(a));v.add(a)}break;
   default:throw Error('GRAPHE-RC4-TYPE');
  }
  state[id]=2;return v;
 }
 const result=resolve(packed[1],0);ck(visited===defs.length,'GRAPHE-RC4-NOEUD-INUTILISE');return result;
}
export function encodeRecord(value){return encodeTree(packGraph(value))}
export async function decodeRecord(blob,opts){return unpackGraph(await decodeTree(blob,opts))}
