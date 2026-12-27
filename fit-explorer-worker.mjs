import {readFIT,records} from './fit.mjs';
import {buildFitTrace} from './fit-explorer.mjs';
self.onmessage=({data})=>{try{
 if(!(data instanceof ArrayBuffer)||data.byteLength>64*1024*1024)throw Error('Fichier trop volumineux pour cette exploration.');
 const model=buildFitTrace(records(readFIT(data)));
 self.postMessage({model});
}catch(e){self.postMessage({error:'Courbes indisponibles pour ce FIT.'})}};
