// Unique URL and modules can load online even under a previous offline shell.
// Same verified pack and IndexedDB store as RC45/46 ride. No FIT, GPS, or BLE access.
import {verifyPack,FULL_PACK_BYTES,clipBytes} from './pack.mjs';
import {findAntoine,saveAntoine} from './store.mjs';
const $=id=>document.getElementById(id);
const input=$('voiceFile'),status=$('status'),progress=$('progress'),sample=$('sample');
let busy=false, sampleURL=null, usable=false;
function message(text,state){status.textContent=text;status.dataset.state=state;}
function pending(on){busy=on;input.disabled=on||!usable;progress.hidden=!on;}
function show(pack){
 if(!pack?.workouts){message(pack?'152 annonces présentes. Importe la bibliothèque complète de 162 annonces pour les fractionnés.':'Aucune bibliothèque complète détectée. Choisis le fichier Antoine.','ready');return;}
 message('162 annonces vérifiées et enregistrées localement. Fractionnés inclus.','success');
 const bytes=clipBytes(pack,'fraction-debut');
 if(bytes){if(sampleURL)URL.revokeObjectURL(sampleURL);sampleURL=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));sample.src=sampleURL;$('listenArea').hidden=false;}
}
async function initialize(){
 usable=isSecureContext&&window.top===window.self&&(location.origin==='https://sancho-svg.github.io'||['localhost','127.0.0.1','[::1]'].includes(location.hostname))&&location.pathname==='/cyclocoach-ai/antoine-import/index.html';
 if(!usable){message('Ouvre cette page directement dans Chrome, à la même adresse que CycloCoach AI.','error');return;}
 pending(true);try{const found=await findAntoine(verifyPack);show(found?.pack);}catch{message('Stockage local inaccessible. Vérifie que le site est ouvert dans Chrome.','error');}finally{pending(false);}
}
input.addEventListener('change',async()=>{
 const file=input.files?.[0];input.value='';if(!file||busy||!usable)return;
 if(file.size!==FULL_PACK_BYTES){message('Ce n’est pas le fichier complet de 162 annonces (41,7 Mo). Choisis le .ccvoice, pas le ZIP. La bibliothèque précédente reste intacte.','error');return;}
 pending(true);message('Vérification et enregistrement des 162 annonces…','loading');
 try{const pack=await saveAntoine(await file.arrayBuffer(),verifyPack);if(!pack.workouts)throw Error('FORMAT');show(pack);}
 catch{message('Le fichier n’a pas pu être vérifié ou enregistré. La bibliothèque précédente reste intacte. Vérifie le fichier téléchargé et le stockage du navigateur.','error');}
 finally{pending(false);}
});
window.addEventListener('pagehide',()=>{sample.pause();if(sampleURL)URL.revokeObjectURL(sampleURL);});
initialize();
