// RC52: bounded multiline questions; RC50: conservative French intent routing over local FIT-derived analyses.
export const MAX_COACH_QUESTION_LENGTH=1000;
export const QUICK_QUESTIONS=Object.freeze([
 'Sur quels parcours suis-je le plus à l’aise ?',
 'Quelle cadence donne la meilleure VAM ?',
 'Quelle cadence préserve ma FC sans sacrifier la vitesse ou la VAM ?',
 'Est-ce que je progresse ?',
 'Mon endurance s’améliore-t-elle ?',
 'Dois-je modifier mes zones cardiaques COROS ?'
]);
export const EXTRA_QUESTIONS=Object.freeze([
 'Où dois-je travailler ma fluidité en priorité ?',
 'Ma FC baisse-t-elle à performance proche sur 5–6 % ?',
 'Quelle VAM habituelle ai-je sur chaque pente ?',
 'Est-ce que je conserve ma cadence en fin de sortie ?',
 'Quel est mon record de distance ?',
 'Combien de kilomètres depuis mes débuts ?',
 'Quel mois ai-je roulé le plus de kilomètres ?',
 'Quel est l’effet observé du vent sur ma vitesse ?'
]);
const ascii=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const norm=s=>ascii(s).replace(/frequence\s+de\s+pedalage|rythme\s+de\s+pedalage|cadence\s+de\s+pedalage/g,'cadence').replace(/frequence\s+cardiaque|rythme\s+cardiaque|cardio\b|pulsations?/g,'fc').replace(/vitesse\s+ascensionnelle(?:\s+moyenne)?/g,'vam').replace(/tr\s*\/\s*min|tours?\s+par\s+minute|rpm/g,'cadence').replace(/home[ -]?trainer|velo\s+d.interieur|rouvy/g,'interieur').replace(/\bdenivele\s*positif|\bd\s*\+/g,'denivele').replace(/[’']/g,' ').replace(/[^a-z0-9%+\s–—-]/g,' ').replace(/\s+/g,' ').trim();
const stop=new Set('a au aux avec ai as mes mon ma des de du le la les je me moi est ce que quoi quel quelle quelles quels quels suis tu il elle on nous dans sur pour par en et ou un une ses cette ces se plus moins une mon mes ma d l y t m s avoir etre fait font donne donnees dois peut peux comment actuellement cyclocoach coach'.split(' '));
const stem=w=>({progres:'progression',progresse:'progression',progresser:'progression',evolution:'progression',pente:'pente',pentes:'pente',montees:'montee',descend:'descente',descentes:'descente',rouler:'roule',roulais:'roule',roulage:'roule',efficacite:'efficace',efficaces:'efficace',kilometres:'distance',kilometrage:'distance',longueur:'distance',cardiaque:'fc',pedalage:'cadence',zones:'zone',meilleures:'meilleur',meilleure:'meilleur',meilleurs:'meilleur',ideal:'meilleur',ideale:'meilleur',optimale:'meilleur',optimal:'meilleur',habituellement:'habituel',habituelle:'habituel'}[w]??w.replace(/s$/,''));
const terms=s=>new Set(norm(s).split(/\s+/).filter(w=>w&&!stop.has(w)).map(stem));
const scopeFrom=q=>{const a=/\binterieur\b|\bvirtuel\b/.test(q),b=/\bexterieur\b|\bsur route\b|\bdehors\b/.test(q);return a&&b?'mixed':a?'indoor':b?'outdoor':null;};
const group=(result,name)=>result?.groups?.[name]??[];
const allQuestions=result=>{const seen=new Set(),out=[];for(const [theme,rows] of Object.entries(result?.groups??{}))if(theme!=='overview')for(const [i,row] of rows.entries()){if(!row?.q||seen.has(norm(row.q)))continue;seen.add(norm(row.q));out.push({theme,index:i,row});}return out;};
// Read decimal slopes before punctuation normalization; classes match rounded FIT slopes.
export function questionSlopes(input){
 const q=ascii(input).replace(/\bzero\b/g,'0').replace(/\bpour\s*cent\b/g,'%').replace(/\u2212/g,'-');
 if(/(?:augment|baisse|diminu|progress|recul|amelior)[^%]{0,40}\bde\s+\d+(?:[.,]\d+)?\s*%/.test(q)&&!/\b(?:pente|plat|descente|montee|sur|a)\b\s*(?:de\s+)?(?:-?\d|la pente|les pentes)/.test(q))return null;
 const out=new Set(),band=n=>{const g=Math.round(n);return g<0?-1:g===0?0:g<=2?1:g<=4?2:g<=6?3:g<=8?4:g<=10?5:6;};
 if(/\bdescente[s]?\b|\bpente[s]? negative[s]?\b/.test(q))out.add(-1);
 if(/\bfaux[- ]plat\b/.test(q))out.add(1);
 else if(/\bplat\b/.test(q))out.add(0);
 // Include every intervening *class* for a stated numeric range, not just endpoints.
 for(const m of q.matchAll(/(-?\d+(?:[.,]\d+)?)\s*(?:%\s*)?(?:(?:[–—-]|\ba\b)\s*(-?\d+(?:[.,]\d+)?)\s*)?%/g)){
  const a=Number(m[1].replace(',','.')),b=m[2]===undefined?a:Number(m[2].replace(',','.'));
  for(let k=Math.min(band(a),band(b));k<=Math.max(band(a),band(b));k++)out.add(k);
 }
 for(const m of q.matchAll(/(?:au dessus de|au-dessus de|superieur(?:e)? a|plus de|au moins|a partir de|>=|≥)\s*(-?\d+(?:[.,]\d+)?)\s*%/g)){for(let k=band(Number(m[1].replace(',','.')));k<=6;k++)out.add(k);}
 for(const m of q.matchAll(/(?:en dessous de|en-dessous de|inferieur(?:e)? a|moins de|au plus|<=|≤)\s*(-?\d+(?:[.,]\d+)?)\s*%/g)){for(let k=-1;k<=band(Number(m[1].replace(',','.')));k++)out.add(k);}
 const all=/\b(?:chaque|toute[s]? les|differents?|differentes?)\s+(?:classes? de\s+|pourcentages? de\s+)?pente[s]?\b|\bpar (?:classe de )?pente\b|\bpente par pente\b/.test(q);
 if(all)return [-1,0,1,2,3,4,5,6];
 return out.size?[...out].sort((a,b)=>a-b):null;
}
const cadenceQuery=q=>/\bcadence(s)?\b/.test(q);
const hasFC=q=>/\bfc\b|\bcardiaque\b/.test(q);
const heartGoal=q=>hasFC(q)&&/preserv|economis|economi|compromis|sans sacrifi|sans perd|sans diminu|moins|baisse|redui|limit|basse|faible|epargn|menag/.test(q);
const optimal=q=>/meilleur|optim|ideale?|efficac|pour (?:augmenter|ameliorer|gagner)|plus rapide|plus performan/.test(q);
const progress=q=>/\bprogress(?:ion|e|er|eais)?\b|\bprogres\b|\bevolu|\bamelior|\bchange|\baugmen|\bdiminu|\bbaisse|\brecul|\bplus vite\b|\bmonte mieux\b|\broule mieux\b|\bavant\b/.test(q);
const allPeriod=q=>/depuis (?:mes |le |mon )?(?:debut[s]?|commencement)|depuis que j ai commence|tout(?:e)? (?:mon |l )?historique|\btotal(?:e|es|s)?\b|\bcumul(?:e|es|ees)?\b/.test(q);
const count=q=>/\bcombien\b|\bnombre\b|\btotal\b/.test(q);
const half=q=>/deuxieme moitie|seconde moitie|fin (?:de |des |d une |d un )?(?:sortie|parcours|entrainement)|fin d effort|apres (?:deux|trois|2|3) heures|\bfatigue\b|\bderive\b/.test(q);
const distance=q=>/\bdistance[s]?\b|\bkilometr(?:e[s]?|age)\b|\bkm\b/.test(q);
const gain=q=>/\bdenivele\b|\bd[+]\b|\bgain vertical\b/.test(q);
const duration=q=>/\bduree[s]?\b|\bheure[s]?\b|\btemps\b/.test(q);
export function resolveCoachQuestion(input,result){
 const raw=String(input??'').slice(0,MAX_COACH_QUESTION_LENGTH),q=norm(raw),scope=scopeFrom(q),items=allQuestions(result),bands=questionSlopes(raw),band=bands?.length===1?bands[0]:null,multiple=!!(bands&&bands.length>1);
 const msg=(type,extra={})=>({type,scope,...extra});
 const take=(theme,...indices)=>msg('portrait',{answers:indices.map(i=>group(result,theme)[i]).filter(Boolean)});
 if(q.length<3)return msg('empty');
 // A request covering two contexts may ask for their counts, but must not silently choose one.
 if((scope==='mixed'||/\bpar contexte\b/.test(q))&&count(q)&&/\bsortie[s]?\b|\bactivite[s]?\b/.test(q))return msg('contexts',{answers:group(result,'context').slice(7,8)});
 if(scope==='mixed')return msg('context-choice');
 const exact=items.find(x=>norm(x.row.q)===q);
 if(exact)return msg('portrait',{answers:[exact.row]});
 if(/\bftp\b|\btest de puissance\b/.test(q))return msg('ftp');
 if(/\bzone(s)?\b/.test(q)&&(hasFC(q)||/\bcoros\b|\bdura\b|reglag|modifier/.test(q))||/\bcoros\b.*\bfc\b/.test(q))return msg('zones');
 // Explicit yearly or whole-history volume. No silent substitution for unsupported calendar questions.
 const year=/\b(?:en|annee)\s+(20\d{2})\b/.exec(q),calendarYear=year?Number(year[1]):/\bcette annee\b/.test(q)?new Date().getFullYear():null;
 const totalMetric=[distance(q)?'distance':null,gain(q)?'gain':null,duration(q)?'duration':null,/\b(?:sorties|activites|seances)\b/.test(q)?'count':null].filter(Boolean);
 if((calendarYear!==null||allPeriod(q))&&(count(q)||/\bvolume\b|\bparcouru\b|\baccumul/.test(q))&&!/\bmois\b|\brecord\b|\bplus long\b/.test(q)&&totalMetric.length)return msg('volume',{metrics:totalMetric,year:calendarYear});
 if(calendarYear!==null)return msg('period-choice',{year:calendarYear});
 // Comparisons of cadence with VAM/speed/FC specifically use the existing qualified optimum engine.
 const isCad=cadenceQuery(q),fc=hasFC(q),vam=/\bvam\b/.test(q),speed=/\bvitesse\b|\bkm\/h\b/.test(q);
 const goal=heartGoal(q),opt=optimal(q);
 const evolutionary=progress(q)&&!(/\bquelle\b.*\bcadence\b.*(?:meilleur|optim|pour|preserv|compromis)/.test(q)||/\bne pas\b|\bsans sacrifi\b/.test(q));
 if(isCad&&(!evolutionary||goal&&/preserv|compromis/.test(q))&&(opt||goal||/\bcompromis\b/.test(q)||(vam||speed)&&!evolutionary&&!/\bmoyenne\b|\bhabituelle\b|\bmesuree\b/.test(q))){
  const focus=goal?'heart':vam?'vam':speed?'speed':'vam';return msg('cadence',{focus,band,bands,multiple});
 }
 // Late-ride observations have their own calculated metrics, not cadence-optimum questions.
 if(half(q)){
  if(isCad)return take('endurance',3);
  if(speed)return take('endurance',2);
  if(/\bderive\b/.test(q))return take('heart',8);
  if(fc||/\bendurance\b|\beffort\b/.test(q))return take('endurance',1);
 }
 if(bands&&evolutionary&&(vam||speed||fc||isCad||/\bmonte\b|\broule\b|\bpente\b/.test(q))){
  const metric=fc&&(/\bfc\b.*(?:baisse|evolu|change|diminu|cout)|cout cardiaque|baisse.*\bfc\b/.test(q)||!vam&&!speed)?'hr':isCad?'cadence':vam?'vam':speed?'speed':'performance';
  return msg('terrain',{metric,bands,mode:'trend',history:allPeriod(q)});
 }
 if(bands&&(vam||speed||fc)&&(!isCad||/moyen|habituel|mesur/.test(q))){const metrics=[vam?'vam':null,speed?'speed':null,fc?'hr':null,isCad?'cadence':null].filter(Boolean);return msg('terrain',{metric:metrics[0],metrics,bands,mode:'observed',history:allPeriod(q)});}
 if(isCad&&bands&&allPeriod(q))return msg('terrain',{metric:'cadence',bands,mode:'observed',history:true});
 if(isCad&&bands)return msg('cadence',{focus:'habitual',band,bands,multiple});
 if(/\broue libre\b|\bsans pedaler\b/.test(q))return take('cadence',5);
 if(/\bfluidit[e]?\b|\bfluid[e]?\b/.test(q)&&/priorit|travaill|amelior|point faible/.test(q))return take('cadence',4);
 if(/\bparcours\b|\bdistance\b|\bkilometrage\b|\bdenivele\b|\brelief\b/.test(q)&&/\baise\b|confort|le moins|\bfacile\b|\baisance\b/.test(q))return take('terrain',distance(q)&&!gain(q)?4:gain(q)&&!distance(q)?5:0);
 if(/\bmois\b/.test(q)&&/\bplus\b|\bmoins\b|\bmaxim|\bminim/.test(q)&&(distance(q)||gain(q)))return take('volume',gain(q)?/\bmoins\b|\bminim/.test(q)?8:7:/\bmoins\b|\bminim/.test(q)?6:5);
 if(/\brecord\b|\brecords\b|\bplus long(?:ue)?\b|\bplus grand\b|\bplus gros\b|\bmaximal[e]?\b/.test(q)){
  if(/\bmontee\b/.test(q))return take('climbing',gain(q)?3:vam?4:2);
  if(distance(q)||/\bparcours\b/.test(q))return take('volume',10);
  if(gain(q))return take('volume',11);
  if(duration(q))return take('volume',12);
  if(vam)return take('climbing',4);
 }
 if(/\bvent\b/.test(q))return take('context',speed||/effet|influenc|impact|ralenti/.test(q)?0:5);
 if(/\btemperature\b|\bchaleur\b/.test(q))return take('context',speed||/effet|influenc|impact/.test(q)?1:6);
 if(/\bjambes\b|\blourdes\b/.test(q))return take('context',4);
 if(/\bressenti\b|\bressens\b/.test(q))return take('context',isCad?3:2);
 if(/\bseuil\b/.test(q)&&fc&&/\btemps\b|\bpart\b|\bproportion\b|\bpourcentage\b/.test(q))return take('heart',1);
 if(fc&&/\bpic\b|\bmax\b|\bmaximale\b/.test(q))return take('heart',2);
 if(allPeriod(q)&&!evolutionary&&!opt&&!goal&&(isCad||fc)&&/moyen|habituel|typique|representati/.test(q))return msg('overall',{metrics:[isCad?'cadence':null,fc?'hr':null].filter(Boolean)});
 if(isCad&&fc&&!opt&&!goal&&!evolutionary){return msg('portrait',{answers:[group(result,'cadence')[0],group(result,'heart')[0]].filter(Boolean)});}
 if(evolutionary&&!bands&&distance(q))return take('progress',allPeriod(q)?16:10);
 if(evolutionary&&!bands&&gain(q))return take('progress',11);
 if(evolutionary&&isCad)return take('cadence',7);
 if(evolutionary&&fc&&!vam&&!speed)return take('heart',3);
 if(evolutionary&&/\bparcours\b/.test(q)&&/meme|repete|identique/.test(q))return take('progress',13);
 if(/\bpriorite[s]?\b|quoi travailler|que.*travailler|que.*ameliorer|points? faibles?/.test(q)&&!/\bpente\b/.test(q))return msg('priorities');
 if(/\bpente[s]?\b|\bmontee[s]?\b/.test(q)&&evolutionary)return take('progress',/recul|moins|regress/.test(q)?2:1);
 if(evolutionary&&!/\b(vam|vitesse|fc|cadence|montee|montees|distance|denivele|endurance|plat)\b/.test(q))return msg('portrait',{answers:group(result,'overview').filter((_,i)=>[1,2,3].includes(i))});
 if(/\bendurance\b/.test(q)&&!/\b(pente|fc|cadence|vitesse|distance|heure|heures)\b/.test(q))return msg('portrait',{answers:group(result,'endurance').slice(0,3)});
 if(/\b(?:sorties|seances)\b/.test(q)&&/\b(?:trois|3) heures\b/.test(q))return take('endurance',count(q)?4:5);
 if(/\bpause[s]?\b|\barret[s]?\b|hors chronometre/.test(q))return take('endurance',7);
 if(/\bmontee[s]?\b/.test(q)&&count(q))return take('climbing',1);
 if(vam&&opt)return take('climbing',4);
 if(fc&&/moyen|habituel|typique/.test(q))return take('heart',0);
 if(isCad&&/moyen|habituel|typique|representati/.test(q))return take('cadence',0);
 if(distance(q)&&/moyen|habituel|typique|caracteris/.test(q))return take('terrain',2);
 if(gain(q)&&/moyen|habituel|typique/.test(q))return take('terrain',3);
 if(duration(q)&&/moyen|habituel|typique/.test(q))return take('endurance',0);
 if(count(q)&&!bands&&totalMetric.length===1)return take('volume',{count:0,distance:1,gain:2,duration:3}[totalMetric[0]]);
 if(/\bparcours\b|\brelief\b/.test(q)&&/souvent|frequent|habituel/.test(q))return take('terrain',/\brelief\b/.test(q)?6:1);
 // Lexical retrieval: a single unambiguous supported question, or explicit suggestions.
 const tokens=terms(q),n=tokens.size;
 const scored=items.map(x=>{const v=terms(x.row.q),common=[...tokens].filter(t=>v.has(t)).length;return {...x,common,score:common?common/(n||1)*.7+common/(v.size||1)*.3:0};}).filter(x=>x.common>=1).sort((a,b)=>b.score-a.score||b.common-a.common);
 const first=scored[0],second=scored[1];
 if(first&&first.common>=2&&first.score>=.64&&(!second||first.score-second.score>=.13))return msg('portrait',{answers:[first.row]});
 if(first&&first.score>=.34)return msg('suggestions',{questions:scored.filter(x=>x.score>=.34).slice(0,4).map(x=>x.row.q)});
 return msg('unmatched');
}
export function questionContext(input){return scopeFrom(norm(input));}
