import {monthlyReport,ROOMS} from './report.js';
import {prepareMonth,chargeShare} from './report-validation.js';

export function bangkokDate(now=new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function shiftMonth(month,offset) {
  const d=new Date(month+'-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth()+offset);
  return d.toISOString().slice(0,7);
}
const iso=d=>new Date(d*86400000).toISOString().slice(0,10);

// One row per Bangkok night. Keep room IDs distinct when closures overlap.
// Conflicts withhold occupancy on affected nights. Prices never determine availability.
export function dailyInventory(month,data) {
  const {start,end,stays,closedKeys,validation}=prepareMonth(month,data);
  const invalid=validation.errors.some(e=>['invalid-date','invalid-date-order','missing-date','unknown-room','missing-room'].includes(e.code));
  const days=Array.from({length:end-start},(_,i)=>({
    date:iso(start+i),available:ROOMS.length,arrivals:0,sold:0,agoda:0,net:0,extras:0,conflict:invalid
  }));
  for (const key of closedKeys) days[Number(key.split('/')[1])-start].available--;
  const occupied=new Set();
  for (const s of stays) {
    if (s.from>=start) days[s.from-start].arrivals++;
    for(let n=s.first;n<s.last;n++) {
      const day=days[n-start], key=s.room+'/'+n;
      if (occupied.has(key)||closedKeys.has(key)) day.conflict=true;
      occupied.add(key);
      day.sold++;
      if(s.agoda) day.agoda++;
      else if(s.price){
        const share=chargeShare({...s,first:n,last:n+1});
        day.net+=share.net;
        day.extras+=share.extra;
      }
    }
  }
  return days.map(d=>({...d,net:d.net/100,extras:d.extras/100,occupancy:d.conflict||!d.available ? null : 100*d.sold/d.available}));
}

// Rolling, cumulative windows include tonight, even if a different report month is selected.
export function forwardBookings(today,inventory) {
  const window=inventory.filter(d=>d.date>=today).slice(0,90);
  if(window.length!==90 || window[0].date!==today) throw RangeError('90 nights required');
  return [30,60,90].map(n=>{
    const days=window.slice(0,n);
    const sum=field=>days.reduce((total,d)=>total+d[field],0);
    const conflict=days.some(d=>d.conflict);
    const sold=conflict?null:sum('sold'), available=conflict?null:sum('available');
    return {n,from:today,last:days.at(-1).date,sold,available,arrivals:sum('arrivals'),
      agoda:conflict?null:sum('agoda'),occupancy:available ? 100*sold/available : null};
  });
}

export function dashboard(month,offset,data,today=bangkokDate()) {
  const previous=shiftMonth(month,offset);
  const cached=new Map();
  function daily(key) {
    if(!cached.has(key)) cached.set(key,dailyInventory(key,data));
    return cached.get(key);
  }
  const upcoming=[];
  for(let i=0;i<4;i++) upcoming.push(...daily(shiftMonth(today.slice(0,7),i)));
  return {current:monthlyReport(month,data),previous:monthlyReport(previous,data),
    days:daily(month),priorDays:daily(previous),upcoming:upcoming.filter(d=>d.date>=today).slice(0,90),
    future:forwardBookings(today,upcoming)};
}
