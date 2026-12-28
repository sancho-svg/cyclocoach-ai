import {expected,requestedWorkoutClips} from './antoine-catalogue.mjs';
export const PACK_HASH='498ad7da3189cb8243b2e20dd6358cb8f12a30a1db50864031b9839bae28a693',PACK_BYTES=39253014,PROFILE='fr-CA-AntoineNeural';
export const FULL_PACK_HASH='915ea297fb8fb853f325baf9188a8f89970202f2f4fddd79454c01d6c38ecb07',FULL_PACK_BYTES=41702126;
const fullExpected=[...expected,...requestedWorkoutClips];
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');

const verified=new WeakMap();
export async function verifyPack(buffer){
 if(!(buffer instanceof ArrayBuffer))throw Error('Bibliothèque Antoine invalide');
 const full=buffer.byteLength===FULL_PACK_BYTES,hash=full?FULL_PACK_HASH:PACK_HASH,entries=full?fullExpected:expected;
 if((!full&&buffer.byteLength!==PACK_BYTES)||await digest(buffer)!==hash)throw Error('La bibliothèque ne correspond pas à un pack Antoine vérifié.');
 const d=new DataView(buffer),v=new Uint8Array(buffer),decoder=new TextDecoder('utf-8',{fatal:true});
 if(decoder.decode(v.subarray(0,8))!=='CCVOICE1')throw Error('Format non reconnu');
 const n=d.getUint32(8,true),base=12+n;if(n<2||n>250000||base>=v.length)throw Error('Manifeste invalide');
 const m=JSON.parse(decoder.decode(v.subarray(12,base)));
 if(m.format!=='CCVOICE1'||m.profile!==PROFILE||m.sampleRate!==48000||m.encoding!=='WAV PCM16 mono'||!Array.isArray(m.clips)||m.clips.length!==entries.length)throw Error('Profil ou catalogue incorrect');
 let off=0;const clips=new Map();
 for(let i=0;i<entries.length;i++){
  const c=m.clips[i],e=entries[i];
  if(!c||c.id!==e.id||c.text!==e.text||c.offset!==off||!Number.isSafeInteger(c.bytes)||c.bytes<44||c.bytes>1000000||off+c.bytes>v.length-base||!(/^[0-9a-f]{64}$/).test(c.sha256))throw Error('Entrée invalide : '+e.id);
  const b=v.subarray(base+off,base+off+c.bytes),w=new DataView(b.buffer,b.byteOffset,b.byteLength);
  if(decoder.decode(b.subarray(0,4))!=='RIFF'||decoder.decode(b.subarray(8,16))!=='WAVEfmt '||w.getUint32(4,true)!==b.length-8||w.getUint16(20,true)!==1||w.getUint16(22,true)!==1||w.getUint32(24,true)!==48000||w.getUint16(34,true)!==16||decoder.decode(b.subarray(36,40))!=='data'||w.getUint32(40,true)!==b.length-44||((b.length-44)%2)!==0||await digest(b)!==c.sha256)throw Error('WAV invalide : '+e.id);
  clips.set(e.id,b.slice());off+=c.bytes;
 }
 if(base+off!==v.length)throw Error('Octets supplémentaires');
 const token=Object.freeze({name:'Antoine',profile:PROFILE,hash,count:clips.size,workouts:full});verified.set(token,clips);return token;
}
export function authentic(pack){return verified.has(pack)}
export function clipBytes(pack,id){const c=verified.get(pack)?.get(id);return c?c.slice().buffer:null}
const texts=new Map(expected.map(x=>[x.text,x.id]));
const trainingTexts=new Map(requestedWorkoutClips.map(x=>[x.text,x.id]));
export function resolveClip(text,owner){
 if(typeof text!=='string')return null;
 if(owner==='hydration')return text==='Hydratation'?'hydratation':null;
 if(owner==='test')return text==='Hydratation'?'hydratation':text==='Attention, début du fractionné.'?'fraction-debut':null;
 if(owner==='training')return trainingTexts.get(text)??null;
 if(owner!=='navigation')return null;
 if(text==='Attention, écart du tracé'||text==='Attention, écart du raccordement'||text==='Hors parcours.')return 'hors-parcours';
 if(text==='Raccordement calculé'||text==='Raccordement calculé.')return 'raccordement';
 if(text==='Parcours retrouvé'||text==='Parcours retrouvé.')return 'retour';
 const id=texts.get(text);
 // An identifier may contain straight or numbered turn cues; its caller must supply a qualified navigation event.
 if(id&&(/^(?:[3-9]0|1[0-5]0)-(gauche|droite)$/.test(id)||id==='gauche'||id==='droite'))return id;
 return null;
}
