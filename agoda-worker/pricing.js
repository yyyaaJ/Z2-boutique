// Browser-safe pricing shared by the calendar, reservation server and Agoda.
// ISO dates represent Bangkok nights. UTC arithmetic keeps them independent of device DST.
const DAY=86400000;
const cents=x=>Math.round(Number(x)*100);
const amount=x=>Number.isFinite(x) && x>=0 && Math.abs(x*100-cents(x))<0.00001;
export const bangkokDay=(now=Date.now())=>new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'
}).format(now);
export const midnightBangkok=iso=>Date.parse(iso+'T00:00:00+07:00');

const sameDayOpen=elapsed=>elapsed>=6*3600000 && elapsed<20*3600000;
export function earliestCheckin(now=Date.now()){
  const today=bangkokDay(now);
  return sameDayOpen(now-midnightBangkok(today))?today:bangkokDay(now+DAY);
}

export function holdDates(checkin,checkout,now=Date.now()){
  const start=midnightBangkok(checkin),end=midnightBangkok(checkout);
  if(!(end>start) || end-start>30*DAY || bangkokDay(start)!==checkin || bangkokDay(end)!==checkout)
    return 'invalid-stay';
  if(now>=start && !sameDayOpen(now-start))return 'cutoff';
  return '';
}

export function stayDays(checkin,checkout,holidays={}) {
  const start=Date.parse(checkin+'T00:00:00Z'),end=Date.parse(checkout+'T00:00:00Z');
  if(!(end>start) || new Date(start).toISOString().slice(0,10)!==checkin ||
      new Date(end).toISOString().slice(0,10)!==checkout) throw Error('invalid-stay');
  const days=[];
  for(let ms=start;ms<end;ms+=DAY){
    const d=new Date(ms),date=d.toISOString().slice(0,10);
    days.push({date,peak:[5,6].includes(d.getUTCDay()) || Boolean(holidays[date])});
  }
  return days;
}

export function extraChoices(type){
  if(type?.startsWith('Deluxe ')) return [0,200,400];
  return [0,150,300];
}

export const guestOnly=extra=>extra===150||extra===200;
export const peakMattress=type=>type==='Family Suite'||type==='Cabana Suite';
function extraFor(type,extra,peak){
  if(peakMattress(type) && (extra===300 || (type==='Family Suite'&&extra===490))) return peak?490:300;
  if(!extraChoices(type).includes(extra)) throw Error('invalid-extra');
  return extra;
}

const portion=(total,i,n)=>Math.round(total*(i+1)/n)-Math.round(total*i/n);
export const extraTotal=b=>b.nightly
  ? Object.values(b.nightly).reduce((sum,n)=>sum+cents(n.extra),0)/100
  : Number(b.extrabed??0)*Number(b.nights||0);

export function quoteStay(input,old,types,holidays={},agodaAmount){
  const {room,type,checkin,checkout}=input;
  const days=stayDays(checkin,checkout,holidays), nights=days.length;
  const mode=input.priceMode??'auto', option=Number(input.extrabed??0);
  const discount=Number(input.discount??0);
  if(!amount(discount)||!['auto','flat','agoda'].includes(mode)) throw Error('invalid-request');
  const same=old && String(old.room)===room && old.checkin===checkin && old.checkout===checkout;
  const oldMode=old?.priceMode??(old?.isAgoda?'agoda':'auto');
  const sameBase=same && mode===oldMode && (mode!=='flat'||Number(input.roomTotal)===Number(old.roomTotal));
  const unchanged=sameBase && option===Number(old.extrabed??0) && discount===Number(old.discount??0);
  const previousExtras=old?extraTotal({...old,nights}):0;
  const saved=old?.roomTotal??(old?.totalPrice!=null?Number(old.totalPrice)+Number(old.discount??0)-previousExtras:old?.price);
  if(unchanged && agodaAmount===undefined) {
    // A legacy record may have no nightly detail. Never manufacture new rates on a note edit.
    return {preserved:true,roomTotal:Number(saved??0),extraTotal:previousExtras,
      totalPrice:Number(old.totalPrice??Math.max(0,Number(saved??0)+previousExtras-discount)),
      nights,weekdayNights:old.weekdayNights,peakNights:old.peakNights,nightly:old.nightly};
  }
  const flat=agodaAmount??(sameBase && saved!=null?Number(saved):mode==='flat'?Number(input.roomTotal):null);
  const rates=types?.[type];
  if(flat!=null && (!amount(flat) || (mode==='flat' && flat<=0))) throw Error('invalid-request');
  if(flat==null && !(amount(rates?.weekdayPrice) && rates.weekdayPrice>0 && amount(rates?.peakPrice) && rates.peakPrice>0))
    throw Error('rates-unavailable');
  let base=0,extras=0,peakNights=0;
  const nightly={};
  for(const [i,day] of days.entries()){
    const previous=sameBase && agodaAmount===undefined && old.nightly?.[day.date];
    const peak=previous?.peak??day.peak;
    const cost=previous?cents(previous.rate):flat!=null?portion(cents(flat),i,nights)
      :cents(peak?rates.peakPrice:rates.weekdayPrice);
    const extra=agodaAmount!=null?0:extraFor(type,option,peak);
    nightly[day.date]={rate:cost/100,extra,peak};
    base+=cost;extras+=cents(extra);if(peak)peakNights++;
  }
  if(cents(discount)>base) throw Error('invalid-discount');
  return {nightly,nights,weekdayNights:nights-peakNights,peakNights,roomTotal:base/100,
    extraTotal:extras/100,totalPrice:(base+extras-cents(discount))/100};
}

export function saveQuote(b,q){
  if(q.preserved) return;
  const {extraTotal:unused,...fields}=q;
  Object.assign(b,fields,{price:Math.round(q.roomTotal/q.nights)});
}
