import {inverse} from './vendor/coach-altitude-evidence/legacy/banc-r20e-axes-routiers/lambert93.mjs';
export function loopItem(route,i){
 const seg=[];for(const [j,p] of route.points.entries()){
  if(j){const a=route.points[j-1],n=Math.ceil(Math.hypot(p[0]-a[0],p[1]-a[1])/20);
   for(let k=1;k<n;k++)seg.push({...inverse(a[0]+(p[0]-a[0])*k/n,a[1]+(p[1]-a[1])*k/n),ele:null});}
  seg.push({...inverse(...p),ele:null});
 }
 if(seg.length>100000)throw Error('TRACE-LIMITE');
 return {type:'trace',name:'Boucle '+(i+1),segments:[seg],generated:route};
}
export function loopGPX(item){
 if(!item?.generated)throw Error('TRACE');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="CycloCoach AI" xmlns="http://www.topografix.com/GPX/1/1"><metadata><desc>Proposition routière locale. © OpenStreetMap contributors, ODbL 1.0. Vérifier la signalisation.</desc></metadata><trk><name>'+item.name+'</name><trkseg>'+item.segments[0].map(p=>'<trkpt lat="'+p.lat.toFixed(7)+'" lon="'+p.lon.toFixed(7)+'"/>').join('')+'</trkseg></trk></gpx>';
}
