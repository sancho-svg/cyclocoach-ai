// A connection action requires recent, distinct stationary GPS observations.
export function createStationaryGate(){
 let first=null,last=null;
 function clear(){first=last=null}
 function allowed(now){return !!last&&!!first&&last.timestamp-first.timestamp>=1500&&now>=last.timestamp&&now-last.timestamp<=2500}
 function observe(g,now){
  if(g?.status!=='OBSERVED'||!Number.isFinite(g.timestamp)||now<g.timestamp||now-g.timestamp>2500||
   !Number.isFinite(g.accuracyM)||g.accuracyM>20||!Number.isFinite(g.speedMps)||g.speedMps<0||g.speedMps>1/3.6||
   !Number.isFinite(g.lat)||!Number.isFinite(g.lon)){clear();return false}
  if(last&&g.timestamp===last.timestamp)return allowed(now);
  if(last&&(g.timestamp<last.timestamp||g.timestamp-last.timestamp>2500||
   Math.hypot((g.lat-last.lat)*111320,(g.lon-last.lon)*111320*Math.cos(g.lat*Math.PI/180))>10))clear();
  if(!first)first=g;last=g;return allowed(now)
 }
 return {observe,allowed,clear}
}
