// FIT summary qualification. Never coerce null or missing values to zero.
// Session total is authoritative. When absent, a complete observed distance
// counter at the session endpoints is a distinct source, not a GPS estimate.
const finite=Number.isFinite;
const nonNegative=x=>finite(x)&&x>=0;
const positive=x=>finite(x)&&x>0;
const stamp=x=>Number.isSafeInteger(x)&&x>=0;
export function qualifyDistance(session,records){
 if(nonNegative(session?.[9]))return {km:session[9]/100000,source:'session-fit',reason:null};
 const missing=(reason)=>({km:null,source:null,reason});
 const start=session?.[2],elapsed=session?.[7];
 if(!stamp(start)||!positive(elapsed))return missing('BORNES_SESSION_ABSENTES');
 const end=start+elapsed/1000;
 if(!Array.isArray(records)||records.length<3)return missing('RELEVES_INSUFFISANTS');
 const first=records[0],last=records.at(-1);
 if(!stamp(first?.time)||!stamp(last?.time)||Math.abs(first.time-start)>1||Math.abs(last.time-end)>1||first.distance!==0||!nonNegative(last.distance))return missing('COMPTEUR_NON_BORNE');
 let prev=first;
 for(const row of records){
  if(!stamp(row?.time)||row.time<start-1||row.time>end+1||!nonNegative(row.distance))return missing('RELEVE_INCOMPLET');
  const dt=row.time-prev.time,dx=row.distance-prev.distance;
  if(dt<0||dx<0||(dt===0&&dx!==0)||(dt>0&&dx/dt>30))return missing('COMPTEUR_INCOHERENT');
  prev=row;
 }
 return {km:last.distance/1000,source:'compteur-fit-borne',reason:null};
}
export function qualifySession(session,records){
 const distance=qualifyDistance(session,records);
 const start=session?.[2],timer=session?.[8],elapsed=session?.[7];
 // Reject the epoch accidentally produced by arithmetic on a null start_time.
 const date=stamp(start)?new Date((start+631065600)*1000).toISOString():null;
 return {date,km:distance.km,distanceSource:distance.source,distanceReason:distance.reason,seconds:positive(timer)?timer/1000:null,elapsed:positive(elapsed)?elapsed/1000:null};
}
export function recoverMissingDistance(stored,fresh){
 const km=stored?.summary?.km,proof=fresh?.summary;
 if(nonNegative(km)||!nonNegative(proof?.km)||!['session-fit','compteur-fit-borne'].includes(proof.distanceSource)||!stored?.summary||!stamp(Date.parse(stored.date))||stored.date!==fresh.date)return false;
 // A different session/date must never patch the old report, even in memory.
 stored.summary.km=proof.km;stored.summary.distanceSource=proof.distanceSource;stored.summary.distanceRecovered=true;
 return true;
}
