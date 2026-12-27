// Display-only descent observations from the existing 50 m estimated slope window.
// No cadence targets, corrections or performance prescription on descents.
import {measure} from './workspace.mjs';

const F=Number.isFinite,between=(x,lo,hi)=>F(x)&&x>=lo&&x<=hi;
export const DESCENT_MIN_SECONDS=120;
export const DESCENT_MIN_COVERAGE=.8;
export function descentAccumulator(){return {seconds:0,metres:0,loss:0,hrSeconds:0,hrSum:0,cadSeconds:0,pedalSeconds:0,cadSum:0,coastSeconds:0}}
export function observeDescent(z,{dt,dx,grade,hr,cadence}){
 if(!between(dt,Number.EPSILON,5)||!F(dx)||dx<=0||dx/dt>30||!between(grade,-35,-.5)||grade>=-.5)return;
 z.seconds+=dt;z.metres+=dx;z.loss+=-grade*dx/100;
 if(between(hr,35,220)){z.hrSeconds+=dt;z.hrSum+=hr*dt}
 if(between(cadence,0,200)){z.cadSeconds+=dt;if(cadence===0)z.coastSeconds+=dt;else{z.pedalSeconds+=dt;z.cadSum+=cadence*dt}}
}
export function descentSummary(z){
 return {...z,version:1,source:'fit-estimated-grade-50m'};
}
const near=(a,b)=>Math.abs(a-b)<=1e-6;
export function descentStats(r){
 const z=r?.descent;if(!z||z.version!==1||z.source!=='fit-estimated-grade-50m'||!F(z.seconds)||z.seconds<0||!F(z.metres)||z.metres<0||!F(z.loss)||z.loss<0||z.loss>z.metres*.350001||z.metres>30*z.seconds+1e-6||!between(z.hrSeconds,0,z.seconds+1e-6)||!between(z.cadSeconds,0,z.seconds+1e-6)||!between(z.pedalSeconds,0,z.cadSeconds+1e-6)||!between(z.coastSeconds,0,z.cadSeconds+1e-6)||!near(z.cadSeconds,z.pedalSeconds+z.coastSeconds)||!F(z.hrSum)||!F(z.cadSum)||z.hrSum<35*z.hrSeconds-1e-6||z.hrSum>220*z.hrSeconds+1e-6||z.cadSum<0||z.cadSum>200*z.pedalSeconds+1e-6)return null;
 if(!z.seconds&&(z.metres||z.loss||z.hrSeconds||z.cadSeconds))return null;
 if(z.seconds>0&&!(z.metres>0&&z.loss>0))return null;
 const h=z.seconds>0?Math.min(1,z.hrSeconds/z.seconds):null,c=z.seconds>0?Math.min(1,z.cadSeconds/z.seconds):null;
 const hr=z.hrSeconds>0&&h>=DESCENT_MIN_COVERAGE?z.hrSum/z.hrSeconds:null,pedal=z.pedalSeconds>0&&c>=DESCENT_MIN_COVERAGE?z.cadSum/z.pedalSeconds:null;
 return {seconds:z.seconds,km:z.metres/1000,loss:z.loss,speed:z.seconds>0?z.metres*3.6/z.seconds:null,hr,hrCoverage:h,cadence:pedal,cadCoverage:c,pedalSeconds:z.pedalSeconds,coastSeconds:z.coastSeconds,coast:c>=DESCENT_MIN_COVERAGE&&z.cadSeconds>0?100*z.coastSeconds/z.cadSeconds:null,short:z.seconds<DESCENT_MIN_SECONDS};
}
const metric=(label,v)=>'<div><small>'+label+'</small><strong>'+v+'</strong></div>';
const coverage=v=>F(v)?measure(v*100,'%',0):'—';
export function descentPanel(r){
 const x=descentStats(r);
 return '<article class="descent-panel"><h3>Descente · pente estimée négative</h3>'+(!x?'<p>Analyse indisponible : les données dérivées n’ont pas pu être établies.</p>':!x.seconds?'<p>Aucun intervalle de descente qualifié dans ce FIT.</p>':'<div class="descent-grid">'+metric('Temps qualifié',measure(x.seconds/60,'min',1))+metric('Distance',measure(x.km,'km',2))+metric('D− estimé',measure(x.loss,'m',0))+metric('Vitesse moyenne',measure(x.speed,'km/h',1))+metric('FC moyenne',measure(x.hr,'bpm',0))+metric('Cadence en pédalant',measure(x.cadence,'tr/min',0))+metric('Roue libre observée',measure(x.coast,'%',0))+metric('Couverture cadence',coverage(x.cadCoverage))+'</div><p class="descent-note">FC couverte à '+coverage(x.hrCoverage)+' ; durée de pédalage mesuré '+measure(x.pedalSeconds/60,'min',1)+'.'+(x.short?' Échantillon court (moins de 2 min).':'')+'</p>')+'<p class="descent-note">Pente lissée sur environ 50 m, arrondie négative (seuil inférieur à −0,5 %). D− estimé, pas le total FIT. Roue libre : cadence mesurée à zéro ; pourcentage du temps avec cadence valide. FC et cadence affichées si couverture ≥ 80 %. Aucune cible de cadence ni recommandation de vitesse en descente.</p></article>';
}
const compareFields=[['seconds','Temps qualifié','min',1,60],['km','Distance','km',2,1],['loss','D− estimé','m',0,1],['speed','Vitesse moyenne','km/h',1,1],['hr','FC moyenne','bpm',0,1],['cadence','Cadence en pédalant','tr/min',0,1],['coast','Roue libre observée','%',0,1]];
export function descentPair(a,b){
 const x=descentStats(a),y=descentStats(b);
 const val=(v,unit,n,scale)=>measure(F(v)?v/scale:null,unit,n);
 return '<section class="descent-pair"><h3>Descente · comparaison descriptive</h3>'+(!x||!y?'<p>Analyse de descente indisponible pour au moins une des sorties.</p>':x.short||y.short?'<p>Comparaison non établie : au moins 2 min qualifiées par sortie sont nécessaires. A '+measure(x.seconds/60,'min',1)+' · B '+measure(y.seconds/60,'min',1)+'.</p>':'<table class="descent-table"><thead><tr><th>Indicateur</th><th>A</th><th>B</th></tr></thead><tbody>'+compareFields.map(([k,label,unit,n,scale])=>'<tr><th scope="row">'+label+'</th><td>'+val(x[k],unit,n,scale)+'</td><td>'+val(y[k],unit,n,scale)+'</td></tr>').join('')+'</tbody></table><p class="descent-note">Couverture FC A '+coverage(x.hrCoverage)+' / B '+coverage(y.hrCoverage)+' ; cadence A '+coverage(x.cadCoverage)+' / B '+coverage(y.cadCoverage)+'.</p>')+'<p class="descent-note">Portions non appariées, relief et conditions différents possibles. Pas de classement, de seuil de vitesse ou de cible de cadence. VAM ascendante non applicable.</p></section>';
}
