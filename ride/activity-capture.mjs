// Local, observed activity only: no FIT creation, no planned coordinates,
// no interpolation or substitution of unavailable measurements.
const finite=Number.isFinite,integer=Number.isSafeInteger,MAX_POINTS=86400;
const nonnegative=x=>finite(x)&&x>=0?x:null;
const dist=(a,b)=>{const rr=Math.PI/180,dy=(b.lat-a.lat)*rr,dx=(b.lon-a.lon)*rr,h=Math.sin(dy/2)**2+Math.cos(a.lat*rr)*Math.cos(b.lat*rr)*Math.sin(dx/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(Math.max(0,h))))};
export function createActivityCapture(startedAt,{id=globalThis.crypto?.randomUUID?.(),routeName=''}={}){
 if(!integer(startedAt)||startedAt<0||typeof id!=='string'||!id)throw Error('ACTIVITE-IDENTITE');
 const segments=[],heart=[],cadence=[];let segment=null,lastGPS=null,points=0,truncated=false,ended=null;
 function gap(){segment=null}
 function observe(e,now){
  if(ended||!integer(e?.at)||!integer(now)||e.at<startedAt||e.at>now||now-e.at>=4000){gap();return}
  const g=e.gps,t=g?.timestamp,valid=g?.status==='OBSERVED'&&integer(t)&&t>=startedAt&&t<=e.at&&now-t<4000&&finite(g.lat)&&Math.abs(g.lat)<=90&&finite(g.lon)&&Math.abs(g.lon)<=180&&finite(g.accuracyM)&&g.accuracyM>0&&g.accuracyM<=25;
  if(!valid)gap();
  else if(lastGPS===null||t>lastGPS.t){
   const p={t,lat:g.lat,lon:g.lon,accuracyM:g.accuracyM,speedMps:nonnegative(g.speedMps)};
   if(points>=MAX_POINTS){truncated=true;gap();}
   else{
    if(!segment||!lastGPS||t-lastGPS.t>4000||dist(lastGPS,p)>25*(t-lastGPS.t)/1000+lastGPS.accuracyM+p.accuracyM){segment=[];segments.push(segment)}
    segment.push(p);lastGPS=p;points++;
   }
  }else if(lastGPS&&t<lastGPS.t)gap();
  for(const [kind,rows,min,max] of [['heart',heart,25,250],['cadence',cadence,0,220]]){
   const b=e[kind];if(b?.status!=='OBSERVED'||!integer(b.timestamp)||b.timestamp<startedAt||b.timestamp>e.at||now-b.timestamp>3500||!finite(b.value)||b.value<min||b.value>max||kind==='cadence'&&b.value===0&&!b.zeroConfirmed||rows.length&&b.timestamp<=rows.at(-1).t)continue;
   if(rows.length>=MAX_POINTS){truncated=true;continue;}rows.push({t:b.timestamp,value:b.value});
  }
 }
 function finish(endedAt,view){
  if(ended)return ended;
  if(!integer(endedAt)||endedAt<startedAt)throw Error('ACTIVITE-FIN');
  const summary={id,kind:'cyclocoach-observation-v1',startedAt,endedAt,elapsedMs:endedAt-startedAt,rollingMs:nonnegative(view?.rollingMs),distanceM:nonnegative(view?.distanceM),averageKmh:nonnegative(view?.averageKmh),routeName:String(routeName).slice(0,160),gpsPoints:points,heartPoints:heart.length,cadencePoints:cadence.length,truncated};
  ended={summary,segments,heart,cadence};return ended;
 }
 return {observe,gap,finish};
}
export function activityGPX(record){
 const segments=record?.segments?.filter(seg=>seg.length>=2)??[];
 if(!segments.length)return null;
 const xml=s=>'<trkpt lat="'+s.lat+'" lon="'+s.lon+'"><time>'+new Date(s.t).toISOString()+'</time></trkpt>';
 return '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="CycloCoach AI — observations partielles" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Sortie observée CycloCoach AI</name>'+segments.map(seg=>'<trkseg>'+seg.map(xml).join('')+'</trkseg>').join('')+'</trk></gpx>';
}
