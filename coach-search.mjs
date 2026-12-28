// RC49: deterministic local question matching. No network, generative model or guessed measurement.
export const QUICK_QUESTIONS=Object.freeze([
 'Sur quels parcours suis-je le plus à l’aise ?',
 'Quelle cadence donne la meilleure VAM ?',
 'Quelle cadence préserve ma FC sans sacrifier la vitesse ou la VAM ?',
 'Est-ce que je progresse ?',
 'Mon endurance s’améliore-t-elle ?',
 'Dois-je modifier mes zones cardiaques COROS ?'
]);
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/fr[eé]quence\s+de\s+p[eé]dalage|frequence\s+de\s+pedalage|rythme\s+de\s+pedalage/g,'cadence').replace(/frequence\s+cardiaque|rythme\s+cardiaque|cardio\b/g,'fc').replace(/vitesse\s+ascensionnelle(?:\s+moyenne)?/g,'vam').replace(/tr\s*\/\s*min|tours?\s+par\s+minute|rpm/g,'cadence').replace(/home[ -]?trainer|velo\s+d.interieur|rouvy/g,'interieur').replace(/\bd[ée]niv[ée]l[ée]\s*positif|\bd\s*\+/g,'denivele').replace(/[’']/g,' ').replace(/[^a-z0-9%+\s–—-]/g,' ').replace(/\s+/g,' ').trim();
const stop=new Set('a au aux avec ai as mes mon ma des de du le la les je me moi est ce que quoi quel quelle quelles quels quels suis tu il elle on nous dans sur pour par en et ou un une ses cette ces se plus moins une mon mes ma d l y t m s avoir etre fait font donne donnees dois peut peux comment actuellement'.split(' '));
const stem=w=>({progres:'progression',progresse:'progression',progresser:'progression',evolution:'progression',pente:'pente',pentes:'pente',montees:'montee',descend:'descente',descentes:'descente',rouler:'roule',roulais:'roule',roulage:'roule',efficacite:'efficace',efficaces:'efficace',kilometres:'distance',kilometrage:'distance',longueur:'distance',cardiaque:'fc',pédalage:'cadence',pedalage:'cadence',fatigue:'fatigue',endurance:'endurance',progression:'progression',reglages:'reglage',zones:'zone',meilleures:'meilleur',meilleure:'meilleur',meilleurs:'meilleur',ideal:'meilleur',ideale:'meilleur',optimale:'meilleur',optimal:'meilleur'}[w]??w.replace(/s$/,''));
const terms=s=>new Set(norm(s).split(/\s+/).filter(w=>w&&!stop.has(w)).map(stem));
const scopeFrom=q=>/\binterieur\b|\bvirtuel\b/.test(q)?'indoor':/\bexterieur\b|\bsur route\b/.test(q)?'outdoor':null;
const group=(result,name)=>result?.groups?.[name]??[];
const allQuestions=result=>{const seen=new Set(),out=[];for(const [theme,rows] of Object.entries(result?.groups??{}))if(theme!=='overview')for(const [i,row] of rows.entries()){if(!row?.q||seen.has(norm(row.q)))continue;seen.add(norm(row.q));out.push({theme,index:i,row});}return out;};
function slopeBand(raw){
 const q=norm(raw);if(/\bdescente\b|\bdescentes\b|\bpente negative\b/.test(q))return -1;
 if(/\bfaux[- ]plat\b/.test(q))return 1;
 const nums=[];for(const m of q.matchAll(/(-?\d+)\s*(?:(?:[–—-]|\ba\b)\s*(-?\d+)\s*)?%/g)){nums.push(+m[1]);if(m[2]!==undefined)nums.push(+m[2]);}
 const band=n=>n<0?-1:n===0?0:n<=2?1:n<=4?2:n<=6?3:n<=8?4:n<=10?5:6;
 if(nums.length){const b=[...new Set(nums.map(band))];return b.length===1?b[0]:'multiple';}
 return /\bplat\b/.test(q)?0:null;
}
const cadenceQuery=q=>/\bcadence(s)?\b/.test(q);
const hasFC=q=>/\bfc\b|\bcardiaque\b/.test(q);
const heartGoal=q=>hasFC(q)&&(/preserv|economis|economi|compromis|sans sacrifi|sans perd|sans diminu|moins|baisse|redui|limit|basse|faible|epargn/.test(q)||!(/\bvam\b|\bvitesse\b/.test(q)));
export function resolveCoachQuestion(input,result){
 const q=norm(String(input??'').slice(0,240)),scope=scopeFrom(q),items=allQuestions(result),slope=slopeBand(q);
 const msg=(type,extra={})=>({type,scope,...extra});
 if(q.length<3)return msg('empty');
 const exact=items.find(x=>norm(x.row.q)===q);
 if(exact)return msg('portrait',{answers:[exact.row]});
 // Match precisely supported intents before generic question retrieval.
 if(/\bftp\b|\btest de puissance\b/.test(q))return msg('ftp');
 if(/\bzone(s)?\b/.test(q)&&(hasFC(q)||/\bcoros\b|\bdura\b|reglag|modifier/.test(q))||/\bcoros\b.*\bfc\b/.test(q))return msg('zones');
 if(cadenceQuery(q)&&(/meilleur|optim|ideale?|efficac|\bvam\b|\bvitesse\b|preserv|economis|compromis|sans sacrifi|sans perd/.test(q)||heartGoal(q))){
  const focus=heartGoal(q)?'heart':/\bvam\b/.test(q)?'vam':/\bvitesse\b/.test(q)?'speed':'vam';
  return msg('cadence',{focus,band:slope==='multiple'?null:slope,multiple:slope==='multiple'});
 }
 if(cadenceQuery(q)&&slope!==null)return msg('cadence',{focus:'habitual',band:slope==='multiple'?null:slope,multiple:slope==='multiple'});
 if(/\bparcours\b|\bdistance\b|\bkilometrage\b|\bdenivele\b/.test(q)&&/\baise\b|confort|le moins|\bfacile\b/.test(q)){
  const rows=group(result,'terrain'),a=/\b(distance|kilometrage)\b/.test(q)&&!/denivele/.test(q)?rows.find(x=>/plage kilometrique/.test(norm(x.q))):/\bdenivele\b/.test(q)&&!/distance|kilometrage/.test(q)?rows.find(x=>/denivele.*effort|effort.*denivele/.test(norm(x.q))):rows[0];
  return a?msg('portrait',{answers:[a]}):msg('unmatched');
 }
 if(/\bpriorite\b|quoi travailler|que.*travailler|que.*ameliorer|points? faibles?/.test(q)&&!/\bpente\b|\bcadence\b/.test(q))return msg('priorities');
 if(/\bprogress(?:ion|e|er)?\b|\bprogres\b|\bevolution\b/.test(q)&&slope===null&&!/\b(vam|vitesse|fc|cadence|montee|montees|distance|denivele|endurance|plat)\b/.test(q))return msg('portrait',{answers:group(result,'overview').filter((_,i)=>[1,2,3].includes(i))});
 if(/\bendurance\b/.test(q)&&!/\b(pente|fc|cadence|vitesse|distance|heure|heures)\b/.test(q))return msg('portrait',{answers:group(result,'endurance').slice(0,3)});
 // Lexical matching keeps the underlying question visible; no arbitrary answer for a weak match.
 const tokens=terms(q),n=tokens.size;
 const scored=items.map(x=>{const v=terms(x.row.q),common=[...tokens].filter(t=>v.has(t)).length;return {...x,common,score:common?common/(n||1)*.7+common/(v.size||1)*.3:0};}).filter(x=>x.common>=1).sort((a,b)=>b.score-a.score||b.common-a.common);
 const first=scored[0],second=scored[1];
 if(first&&first.common>=2&&first.score>=.64&&(!second||first.score-second.score>=.13))return msg('portrait',{answers:[first.row]});
 if(first&&first.score>=.34)return msg('suggestions',{questions:scored.filter(x=>x.score>=.34).slice(0,4).map(x=>x.row.q)});
 return msg('unmatched');
}
export function questionContext(input){return scopeFrom(norm(input));}
