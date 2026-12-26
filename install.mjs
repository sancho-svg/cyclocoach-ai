const button=document.querySelector('#install'),status=document.querySelector('#offline');let prompt;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;button.hidden=false;});
button.addEventListener('click',async()=>{if(!prompt)return;try{await prompt.prompt();await prompt.userChoice;}finally{prompt=null;button.hidden=true;}});
window.addEventListener('appinstalled',()=>{button.hidden=true;});
if('serviceWorker' in navigator&&window.isSecureContext){
 const show=reg=>{if(reg.waiting){status.textContent='Mise à jour prête. Ferme toutes les fenêtres CycloCoach puis rouvre l’application.';return;}const controller=navigator.serviceWorker.controller;if(!controller){status.textContent='Préparation des ressources locales…';return;}const port=new MessageChannel(),timer=setTimeout(()=>{port.port1.close();status.textContent='Version du cache non confirmée. Recharge après connexion.'},1500);port.port1.onmessage=e=>{clearTimeout(timer);port.port1.close();status.textContent=e.data?.revision&&e.data?.resources>0?'Application et écran de roulage préparés hors connexion. Carte locale à vérifier dans Préparer ma sortie.':'Cache non confirmé.'};controller.postMessage('CCAI-SHELL-REVISION',[port.port2]);};
 navigator.serviceWorker.register('./sw.js').then(reg=>{show(reg);reg.addEventListener('updatefound',()=>{reg.installing?.addEventListener('statechange',()=>show(reg))});navigator.serviceWorker.addEventListener('controllerchange',()=>show(reg));return navigator.serviceWorker.ready.then(()=>show(reg))}).catch(()=>{status.textContent='Mode hors connexion non confirmé : vérifie la connexion.';});
}else status.textContent='Installation : ouvrir depuis HTTPS ou localhost.';

const storageButton=document.querySelector('#protectStorage'),storageStatus=document.querySelector('#storageStatus');
async function storageInfo(){try{const persistent=await navigator.storage?.persisted?.();const estimate=await navigator.storage?.estimate?.();storageStatus.textContent=(persistent?'Stockage persistant accordé.':'Stockage persistant non confirmé : sauvegardes indispensables.')+(estimate?.usage!=null?' Espace utilisé sur cette origine : '+(estimate.usage/1048576).toFixed(1)+' Mo.':'');}catch{storageStatus.textContent='État du stockage indisponible.';}}
storageButton.addEventListener('click',async()=>{try{if(navigator.storage?.persist)await navigator.storage.persist();}catch{}await storageInfo();});
storageInfo();
