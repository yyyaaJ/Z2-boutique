import {monthlyReport} from './report.js';
import {prepareMonth} from './report-validation.js';
import {dailyInventory} from './dashboard-data.js';

export function closingData(month,data) {
  const r=monthlyReport(month,data);
  const count=r.pendingReview.length+Object.values(r.validation).reduce((n,list)=>n+list.length,0);
  if(count)return {count};
  const cents={cash:0,transfer:0,card:0,other:0};
  for(const s of prepareMonth(month,data).stays){
    if(s.agoda)continue;
    const {base,discount,extra}=s.price;
    const through=d=>Math.round((base-discount)*(d-s.from)/(s.to-s.from));
    cents[data.bookingFinance[s.id].paymentMethod]+=through(s.last)-through(s.first)+extra*(s.last-s.first);
  }
  const methods=Object.fromEntries(Object.entries(cents).map(([k,n])=>[k,n/100]));
  const costs=Object.entries(data.expenses??{}).filter(([,e])=>e?.date?.startsWith?.(month+'-'))
    .map(([id,e])=>({id,date:e.date,category:e.category,costType:e.costType,amountBeforeVat:Number(e.amountBeforeVat),vat:Number(e.vat)}))
    .sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const {validation,issues,pendingReview,...report}=r;
  return {month,bankBasis:'โอน + บัตร + Agoda สุทธิ',bank:(cents.transfer+cents.card+Math.round(r.channels.agoda.netRevenue*100))/100,agoda:r.channels.agoda.amount??0,
    methods,report,costs,days:dailyInventory(month,data)};
}

export function checkClose(snapshot,input) {
  if(snapshot.count)return 'blocked';
  if(input.review!==JSON.stringify(snapshot))return 'changed';
  for(const key of ['bank','agoda']){
    if(input[key+'Confirmed']!==true || !Number.isFinite(input[key]) || input[key]!==snapshot[key])return 'mismatch';
  }
  return null;
}
