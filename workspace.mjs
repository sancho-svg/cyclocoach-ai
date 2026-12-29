// Local presentation controls. These functions never access or modify storage.
export const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,n=1)=>Number.isFinite(x)?x.toLocaleString('fr-FR',{maximumFractionDigits:n}):'—';
export const measure=(x,unit,n=1)=>Number.isFinite(x)?`${fmt(x,n)} ${unit}`:'—';
const day=r=>Number.isFinite(Date.parse(r?.date))?new Date(r.date).toLocaleDateString('fr-FR'):'Date inconnue';
const clock=r=>Number.isFinite(Date.parse(r?.date))?new Date(r.date).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'';
export const RIDE_FILTERS=Object.freeze({
 distance:Object.freeze({all:'Toutes les distances',lt50:'Moins de 50 km',from50:'50 à moins de 100 km',from100:'100 km et plus'}),
 gain:Object.freeze({all:'Tous les dénivelés',lt500:'Moins de 500 m',from500:'500 à moins de 1 000 m',from1000:'1 000 m et plus'}),
 sort:Object.freeze({recent:'Date · plus récente',old:'Date · plus ancienne',distance:'Distance · décroissante',gain:'D+ · décroissant',duration:'Durée · décroissante',speed:'Vitesse · décroissante'})
});
export const DEFAULT_RIDE_FILTERS=Object.freeze({distance:'all',gain:'all',sort:'recent'});
const present=v=>Number.isFinite(v)&&v>=0;
const bounded=(v,key,limits)=>key==='all'||present(v)&&(key===limits[0]?v<limits[3]:key===limits[1]?v>=limits[3]&&v<limits[4]:key===limits[2]&&v>=limits[4]);
export function normalizeRideFilters(filters={}){
 return Object.fromEntries(Object.keys(DEFAULT_RIDE_FILTERS).map(k=>[k,Object.hasOwn(RIDE_FILTERS[k],filters?.[k])?filters[k]:DEFAULT_RIDE_FILTERS[k]]));
}
export function rideChoices(reports,month='all',filters={}){
 const f=normalizeRideFilters(filters);
 const rows=reports.map((r,index)=>({index,date:r.date,label:`${day(r)}${clock(r)?' '+clock(r):''} · ${measure(r.summary?.km,'km')} · D+ ${measure(r.summary?.gain,'m',0)}`,summary:r.summary??{}})).filter(x=>(month==='all'||x.date?.slice(0,7)===month)&&bounded(x.summary.km,f.distance,['lt50','from50','from100',50,100])&&bounded(x.summary.gain,f.gain,['lt500','from500','from1000',500,1000]));
 const field={distance:'km',gain:'gain',duration:'seconds',speed:'speed'}[f.sort];
 const order=(x,y)=>{const a=Date.parse(x.date),b=Date.parse(y.date),va=Number.isFinite(a),vb=Number.isFinite(b);return va!==vb?(va?-1:1):va&&a!==b?(f.sort==='old'?a-b:b-a):x.index-y.index};
 rows.sort((a,b)=>{if(!field)return order(a,b);const x=a.summary[field],y=b.summary[field],vx=present(x),vy=present(y);return vx!==vy?(vx?-1:1):vx&&x!==y?y-x:order(a,b)});
 return rows.map(({summary,...row})=>row);
}
export function activityMonths(reports){return [...new Set(reports.map(r=>r.date?.slice(0,7)).filter(x=>/^\d{4}-\d{2}$/.test(x)))].sort().reverse()}
export function activityPicker(reports,index=0,month='all',filters={}){
 const f=normalizeRideFilters(filters),choices=rideChoices(reports,month,f),i=choices.findIndex(x=>x.index===index),chosen=i>=0?reports[index]:null;
 const months=activityMonths(reports),monthName=m=>new Date(m+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'}),active=f.distance!=='all'||f.gain!=='all'||f.sort!=='recent',any=active||month!=='all';
 const select=(k,label,id)=>`<label>${label}<select id="${id}">${Object.entries(RIDE_FILTERS[k]).map(([v,t])=>`<option value="${v}"${f[k]===v?' selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
 return `<div class="activity-picker"><div class="activity-header"><span>${chosen?'Sortie sélectionnée':'Sélection des sorties'}</span><button type="button" class="quiet-button" data-ride-latest ${index===0&&!any?'disabled':''}>Dernière sortie</button></div><strong class="selected-date">${chosen?esc(day(chosen)):'Aucune sortie sélectionnée'}</strong>${clock(chosen)?`<small class="selected-clock">${esc(clock(chosen))}</small>`:''}<label class="picker-month">Filtrer par mois<select id="rideMonth"><option value="all">Toutes les sorties</option>${months.map(m=>`<option value="${m}"${m===month?' selected':''}>${esc(monthName(m))}</option>`).join('')}</select></label><details class="ride-filters" ${active?'open':''}><summary>Distance, dénivelé et tri</summary><div class="ride-filter-fields">${select('distance','Distance','rideDistance')}${select('gain','Dénivelé','rideGain')}${select('sort','Tri','rideSort')}</div><small>Les valeurs manquantes sont exclues uniquement du filtre correspondant.</small></details><div class="activity-select"><button class="quiet-button" type="button" data-step-ride="-1" aria-label="Sortie précédente dans la sélection" ${i<=0?'disabled':''}>‹</button><select id="ride" aria-label="Choisir une sortie" ${choices.length?'':'disabled'}>${i<0?'<option value="" selected disabled>Choisir une sortie</option>':''}${choices.map(r=>`<option value="${r.index}"${r.index===index?' selected':''}>${esc(r.label)}</option>`).join('')}</select><button class="quiet-button" type="button" data-step-ride="1" aria-label="Sortie suivante dans la sélection" ${i<0||i===choices.length-1?'disabled':''}>›</button></div><div class="ride-filter-status"><small>${choices.length} sortie(s) sur ${reports.length} · ${i<0?'—':i+1} / ${choices.length}</small>${any?'<button type="button" class="quiet-button" data-reset-ride-filters>Réinitialiser</button>':''}</div>${i<0?'<p class="ride-filter-empty">'+(choices.length?'Choisis une sortie de la liste pour afficher son analyse.':'Aucune sortie correspondante. Modifie ou réinitialise les filtres pour afficher une analyse.')+'</p>':''}</div>`;
}
export function workspacePanels(scope,items,active){
 const selected=items.some(x=>x.id===active)?active:items[0].id;
 return `<div class="workspace" data-workspace="${esc(scope)}"><div class="workspace-switch" aria-label="Rubriques de ${esc(scope)}">${items.map(x=>`<button type="button" data-workspace-view="${esc(x.id)}" aria-controls="${esc(scope)}-${esc(x.id)}" aria-pressed="${selected===x.id}" ${selected===x.id?'class="selected"':''}>${esc(x.label)}</button>`).join('')}</div>${items.map(x=>`<div class="workspace-panel" id="${esc(scope)}-${esc(x.id)}" data-workspace-panel="${esc(x.id)}" ${selected===x.id?'':'hidden'}${selected!==x.id&&typeof x.html==='function'?' data-deferred-panel':''}>${typeof x.html==='function'?(selected===x.id?x.html():''):x.html}</div>`).join('')}</div>`;
}
export const zonesColors=['#77949c','#5297ad','#39956d','#c4a03e','#ce7748','#a74957','#78355a'];
export function zoneRows(cardiac){
 const zones=Array.isArray(cardiac?.zones)?cardiac.zones:[],valid=Number.isFinite(cardiac?.validSeconds)&&cardiac.validSeconds>0?cardiac.validSeconds:null;
 const rows=zones.map((z,i)=>({label:`Z${i+1}`,range:Number.isFinite(z.lower)&&Number.isFinite(z.upper)?`${z.lower}–${z.upper} bpm`:'—',seconds:Number.isFinite(z.seconds)&&z.seconds>=0?z.seconds:null,color:zonesColors[i%6]}));
 if(Number.isFinite(cardiac?.aboveMaxSeconds)&&cardiac.aboveMaxSeconds>0)rows.push({label:'Au-dessus du max.',range:'Hors zones',seconds:cardiac.aboveMaxSeconds,color:zonesColors[6]});
 return {valid,rows:rows.map(r=>({...r,percent:valid&&r.seconds!==null?100*r.seconds/valid:null})),coverage:Number.isFinite(cardiac?.coverage)&&cardiac.coverage>=0&&cardiac.coverage<=1?cardiac.coverage:null};
}
export function cardiacChart(cardiac){
 const {valid,rows,coverage}=zoneRows(cardiac);
 return `<h3>Répartition cardiaque</h3>${valid?`<div class="zone-strip" role="img" aria-label="Répartition du temps cardiaque mesuré">${rows.filter(r=>r.percent>0).map(r=>`<span style="flex:${r.percent};background:${r.color}" title="${esc(r.label)} ${fmt(r.percent,0)} %"></span>`).join('')}</div><div class="zone-rows">${rows.map(r=>`<div class="zone-row"><i style="background:${r.color}"></i><div><strong>${esc(r.label)}</strong><small>${esc(r.range)}</small></div><span>${measure(r.seconds===null?null:r.seconds/60,'min')}</span><b>${r.percent===null?'—':fmt(r.percent,0)+' %'}</b></div>`).join('')}</div><small>Temps FC observé : ${measure(valid/60,'min')}${coverage===null?'':' · couverture '+fmt(coverage*100,0)+' %'}. Pourcentages du temps mesuré.</small>`:'<p class="empty-state">Aucune durée cardiaque valide pour calculer une répartition.</p>'}`;
}
export function recordCards(records){
 return `<div class="record-grid">${[['distance','Distance','km','km',1,1],['gain','Dénivelé','gain','m',0,1],['duration','Durée','seconds','h',1,3600]].map(([k,label,field,unit,n,scale])=>{const r=records[k],v=r?.summary?.[field];return `<article class="record-card"><span>${label}</span><strong>${measure(Number.isFinite(v)?v/scale:null,unit,n)}</strong><small>${r?esc(day(r)):'Non renseigné'}</small></article>`}).join('')}</div>`;
}
export function dataList(rows,{month='all',page=0,pageSize=12}={}){
 const source=rows.filter(x=>month==='all'||x.report?.date?.slice(0,7)===month),pages=Math.max(1,Math.ceil(source.length/pageSize)),current=Math.max(0,Math.min(pages-1,page));
 return {source,page:current,pages,items:source.slice(current*pageSize,(current+1)*pageSize)};
}
export function dataListHTML(rows,options){
 const {source,page,pages,items}=dataList(rows,options),month=options?.month??'all';
 const months=activityMonths(rows.map(x=>x.report));return `<div class="data-manager"><div class="data-filter"><label>Afficher les sorties<select id="dataMonth"><option value="all">Tous les mois</option>${months.map(m=>`<option value="${m}" ${m===month?'selected':''}>${esc(m)}</option>`).join('')}</select></label><small>${source.length} sortie(s) · page ${page+1} / ${pages}</small></div><div class="data-rows">${items.map(x=>`<div class="data-row"><div><strong>${esc(day(x.report))}</strong><small>${measure(x.report.summary?.km,'km')}</small></div><button type="button" data-remove-ride="${esc(x.id)}" class="danger-outline">Supprimer</button></div>`).join('')||'<p>Aucune sortie.</p>'}</div><div class="pager"><button type="button" data-data-page="-1" ${page===0?'disabled':''}>Précédent</button><button type="button" data-data-page="1" ${page+1===pages?'disabled':''}>Suivant</button></div></div>`;
}
