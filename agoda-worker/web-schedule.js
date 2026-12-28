// Bangkok calendar nights. Operator-selected last nights are inclusive, stays exclude checkout.
const shift=(iso,days)=>new Date(Date.parse(iso)+days*86400000).toISOString().slice(0,10);
export const validNight=s=>typeof s==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(s)&&
  Number.isFinite(Date.parse(s))&&shift(s,0)===s;
export function monthNights(month){
  const from=month+'-01';
  if(!validNight(from))throw Error('invalid-stay');
  const end=new Date(from);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  return {from,through:end.toISOString().slice(0,10)};
}

export function editSchedule(schedule,change,rooms){
  const {from,through,mode,selected,expectedRevision}=change;
  if(!validNight(from)||!validNight(through)||through<from)throw Error('invalid-stay');
  if(!['open','close','only','reset'].includes(mode)||!Array.isArray(selected)||!selected.length||
     selected.length>rooms.length||new Set(selected).size!==selected.length||
     !selected.every(n=>rooms.includes(n)))throw Error('invalid-request');
  if(expectedRevision!==(schedule?.revision??0))throw Error('stale-closures');
  const byRoom={...schedule?.byRoom};
  for(const n of mode==='only'?rooms:selected){
    const spans=[];
    for(const old of byRoom[n]??[]){
      if(old.through<from||old.from>through){spans.push(old);continue}
      if(old.from<from)spans.push({...old,through:shift(from,-1)});
      if(old.through>through)spans.push({...old,from:shift(through,1)});
    }
    if(mode!=='reset')spans.push({from,through,open:mode==='open'||(mode==='only'&&selected.includes(n))});
    const merged=[];
    for(const span of spans.sort((a,b)=>a.from.localeCompare(b.from))){
      const last=merged.at(-1);
      if(last&&last.open===span.open&&shift(last.through,1)===span.from)last.through=span.through;
      else merged.push({...span});
    }
    if(merged.length)byRoom[n]=merged;
    else delete byRoom[n];
  }
  return {revision:expectedRevision+1,byRoom};
}

// A single blocked night rules out the entire stay. Hotel-wide closures are checked separately.
export function websiteClosed(schedule,defaults,room,checkin,checkout){
  const closed=!!defaults?.[room];
  let cursor=checkin;
  for(const s of schedule?.byRoom?.[room]??[]){
    if(s.through<cursor)continue;
    if(s.from>=checkout)break;
    if((closed&&s.from>cursor)||!s.open)return true;
    if(s.through>=checkout||shift(s.through,1)>=checkout)return false;
    cursor=shift(s.through,1);
  }
  return closed;
}
