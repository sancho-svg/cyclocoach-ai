// Display-only comparison of distinct, historical FIT climbs. Not a performance score.
import {independentHistory} from './evaluation.mjs';
import {sameClimb} from './climbs.mjs';
import {esc,measure} from './workspace.mjs';

export const CLIMB_LIMITS=Object.freeze({seconds:120,hrCoverage:.8,cadCoverage:.8,gradePoints:1,distanceFraction:.2,hrBpm:5,minRides:3,altitudeMetres:200});
const F=Number.isFinite;
const positive=v=>F(v)&&v>0;
const between=(v,a,b)=>F(v)&&v>=a&&v<=b;
const ratio=(a,b)=>Math.abs(a-b)/Math.max(a,b);
const close=(a,b,e)=>Math.abs(a-b)<=e+1e-8;

// Recorded absolute altitude at the two FIT boundaries, not a GPS or terrain correction.
export function climbAltitude(c){
 const z=c?.altitude;
 if(z?.source!=='fit-endpoints'||!between(z.start,-500,9000)||!between(z.end,-500,9000)||!F(c.gain)||c.gain<=0||!close(z.end-z.start,c.gain,.001))return null;
 return {start:z.start,end:z.end};
}
function altitudeDistance(a,b){
 if(!a?.altitude||!b?.altitude)return null;
 return Math.max(Math.abs(a.altitude.start-b.altitude.start),Math.abs(a.altitude.end-b.altitude.end));
}
export function qualifiedClimb(c){
 const L=CLIMB_LIMITS;
 if(!c||!positive(c.distance)||c.distance<300||!positive(c.gain)||c.gain<20||!F(c.seconds)||c.seconds<L.seconds||c.distance/c.seconds>30)return null;
 const grade=100*c.gain/c.distance;
 if(!between(grade,2-1e-8,25+1e-8)||!F(c.grade)||!close(grade,c.grade,.001))return null;
 if(!between(c.hrTime,L.hrCoverage*c.seconds,c.seconds+1e-6)||!F(c.hrSum)||!between(c.hrSum/c.hrTime,35,220)||!F(c.hr)||!close(c.hr,c.hrSum/c.hrTime,.001))return null;
 const cadence=between(c.cadTime,L.cadCoverage*c.seconds,c.seconds+1e-6)&&F(c.cadSum)&&between(c.cadSum/c.cadTime,20,180)&&F(c.cadence)&&close(c.cadence,c.cadSum/c.cadTime,.001)?c.cadSum/c.cadTime:null;
 return {altitude:climbAltitude(c),distance:c.distance,gain:c.gain,seconds:c.seconds,grade,hr:c.hrSum/c.hrTime,cadence,vam:3600*c.gain/c.seconds,speed:3.6*c.distance/c.seconds};
}
function similarity(a,b){
 const L=CLIMB_LIMITS,g=Math.abs(a.grade-b.grade),d=ratio(a.distance,b.distance),h=Math.abs(a.hr-b.hr);
 if(g>L.gradePoints+1e-8||d>L.distanceFraction+1e-8||h>L.hrBpm+1e-8)return null;
 return g/L.gradePoints+d/L.distanceFraction+h/L.hrBpm;
}
const validGPS=c=>Array.isArray(c?.gps)&&c.gps.length===11&&c.gps.every(p=>p&&between(p.lat,-90,90)&&between(p.lon,-180,180)&&!(p.lat===0&&p.lon===0));
function median(values){
 const v=values.filter(F).sort((a,b)=>a-b),mid=Math.floor(v.length/2);
 return {count:v.length,value:v.length>=CLIMB_LIMITS.minRides?(v.length%2?v[mid]:(v[mid-1]+v[mid])/2):null};
}
export function climbPeers(ride,history=[]){
 const currentDate=Date.parse(ride?.date),prior=F(currentDate)?independentHistory(Array.isArray(history)?history.filter(r=>r&&typeof r==='object'):[]).filter(r=>r!==ride&&Date.parse(r?.date)<currentDate):[];
 const qualified=prior.map(r=>({date:r.date,climbs:(Array.isArray(r.climbs)?r.climbs:[]).map((raw,i)=>({raw,i,stats:qualifiedClimb(raw)})).filter(c=>c.stats)}));
 return (Array.isArray(ride?.climbs)?ride.climbs:[]).map((raw,i)=>{
  const current=qualifiedClimb(raw),peers=[],altitudePeers=[];
  if(current)for(const r of qualified){
   let best=null,score=Infinity,altBest=null,altScore=Infinity;
   for(const c of r.climbs){
    const s=similarity(current,c.stats);
    if(s===null)continue;
    if(s<score){score=s;best=c}
    const dz=altitudeDistance(current,c.stats);
    if(dz!==null&&dz<=CLIMB_LIMITS.altitudeMetres+1e-8){
     const as=s+dz/CLIMB_LIMITS.altitudeMetres;
     if(as<altScore){altScore=as;altBest=c}
    }
   }
   const peer=c=>({date:r.date,index:c.i,stats:c.stats,gpsMatch:!!(validGPS(raw)&&validGPS(c.raw)&&sameClimb(raw,c.raw))});
   if(best)peers.push(peer(best));if(altBest)altitudePeers.push(peer(altBest));
  }
  const metricsFor=rows=>['speed','vam','hr','cadence'].map(key=>{
   const ref=median(rows.map(p=>p.stats[key])),value=current?.[key]??null;
   return {key,current:value,reference:ref.value,count:ref.count,delta:F(value)&&F(ref.value)?value-ref.value:null};
  });
  const recent=(a,b)=>Date.parse(b.date)-Date.parse(a.date);
  peers.sort(recent);altitudePeers.sort(recent);
  return {index:i,current,peers,metrics:metricsFor(peers),altitudePeers,altitudeMetrics:metricsFor(altitudePeers)};
 });
}
const METRICS={speed:['Vitesse','km/h',1],vam:['VAM','m/h',0],hr:['FC','bpm',0],cadence:['Cadence','tr/min',0]};
const signed=(v,n)=>{if(!F(v))return '—';const x=Math.round(v*10**n)/10**n;return (x>0?'+':'')+(x===0?0:x).toLocaleString('fr-FR',{maximumFractionDigits:n})};
const altitudeLabel=z=>z?measure(z.start,'m',0)+' → '+measure(z.end,'m',0):'Altitude FIT non établie';
function metricsTable(metrics,cls){
 return '<table class="'+cls+'"><thead><tr><th>Indicateur</th><th>Actuel</th><th>Médiane</th><th>Écart</th></tr></thead><tbody>'+metrics.map(m=>{const [name,unit,n]=METRICS[m.key];return '<tr><th scope="row">'+name+' <small>'+unit+' · '+m.count+' réf.</small></th><td>'+measure(m.current,'',n).trim()+'</td><td>'+measure(m.reference,'',n).trim()+'</td><td>'+signed(m.delta,n)+'</td></tr>'}).join('')+'</tbody></table>';
}
function altReference(c,peers,metrics){
 if(!c.altitude)return '<p class="climb-alt-unavailable">Altitude enregistrée non établie pour cette montée. La comparaison générale reste disponible.</p>';
 return '<details class="climb-alt-reference"><summary>Référence à altitude proche <b>'+peers.length+' sortie(s)</b></summary><p>Altitude FIT : '+altitudeLabel(c.altitude)+'. Bornes de départ et d’arrivée à ±200 m ; mêmes critères de pente, distance et FC.</p>'+(peers.length<CLIMB_LIMITS.minRides?'<p class="climb-peer-note">Médiane à altitude proche non établie : moins de 3 sorties.</p>':'')+metricsTable(metrics,'climb-alt-table')+(peers.length?'<div class="climb-peer-list">'+peers.slice(0,5).map(p=>'<div><strong>'+esc(new Date(p.date).toLocaleDateString('fr-FR'))+' · montée '+(p.index+1)+'</strong><small>'+altitudeLabel(p.stats.altitude)+' · '+measure(p.stats.grade,'%',1)+' · '+measure(p.stats.hr,'bpm',0)+'</small></div>').join('')+'</div>':'')+(peers.length>5?'<small>5 références récentes affichées ; toutes les références admissibles sont utilisées.</small>':'')+'</details>';
}
export function climbProfilePanel(ride,history){
 const rows=climbPeers(ride,history),L=CLIMB_LIMITS;
 const cards=rows.map(({index,current:c,peers,metrics,altitudePeers,altitudeMetrics})=>{
  const label='Montée '+(index+1);
  if(!c)return '<div class="climb-peer-unqualified"><strong>'+label+'</strong><span>Données insuffisantes pour une comparaison de difficulté et de FC.</span></div>';
  const gp=peers.filter(p=>p.gpsMatch).length;
  return '<details class="climb-peer-card"><summary><span><strong>'+label+' · '+measure(c.distance/1000,'km',2)+' · '+measure(c.grade,'%',1)+'</strong><small>'+measure(c.hr,'bpm',0)+' · '+measure(c.gain,'m D+',0)+' · '+altitudeLabel(c.altitude)+'</small></span><b>'+peers.length+' sortie(s)</b></summary><div class="climb-peer-body"><p>Références antérieures : '+gp+' correspondance(s) GPS reconnue(s) et '+(peers.length-gp)+' sans correspondance GPS établie.</p>'+(peers.length<L.minRides?'<p class="climb-peer-note">Référence médiane non établie : au moins 3 sorties antérieures comparables sont nécessaires.</p>':'')+metricsTable(metrics,'climb-peer-table')+altReference(c,altitudePeers,altitudeMetrics)+(peers.length?'<h4>Références récentes</h4><div class="climb-peer-list">'+peers.slice(0,5).map(p=>'<div><strong>'+esc(new Date(p.date).toLocaleDateString('fr-FR'))+' · montée '+(p.index+1)+'</strong><small>'+measure(p.stats.distance/1000,'km',2)+' · '+measure(p.stats.grade,'%',1)+' · '+measure(p.stats.hr,'bpm',0)+' · '+measure(p.stats.vam,'m/h',0)+' · '+altitudeLabel(p.stats.altitude)+' · '+(p.gpsMatch?'GPS reconnu':'GPS non établi')+'</small></div>').join('')+'</div>':'')+(peers.length>5?'<small>5 plus récentes affichées ; toutes les références admissibles sont utilisées pour la médiane.</small>':'')+'</div></details>';
 }).join('');
 return '<section class="climb-peer-panel"><h3>Montées de difficulté proche</h3><p class="section-intro">Comparaison approximative entre montées détectées dans les FIT, indépendamment du parcours.</p>'+(cards||'<p>Aucune montée détectée dans cette sortie.</p>')+'<p class="climb-peer-note">Au moins 2 min par montée, FC couverte à 80 % minimum, pente moyenne à ±1 point, écart relatif de distance ≤ 20 % (rapport à la plus grande distance), FC à ±5 bpm. Une seule montée par sortie antérieure, la plus proche sur ces critères (sans tenir compte de la performance). Médiane à partir de 3 sorties ; cadence si couverture ≥ 80 %. La pente moyenne ne décrit pas tout le profil. Sous-ensemble facultatif à altitude FIT proche : départ et arrivée à ±200 m, trois sorties minimum. Les bornes FIT ne garantissent pas la précision absolue de l’altitude. Vent, fatigue, pauses et conditions non neutralisés ; aucun classement sportif ni preuve de progression.</p></section>';
}
