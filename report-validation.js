// One read-only pass prepares exactly the records used by the monthly calculations.
// Findings use Firebase keys and field names. Never copy guest details into a finding.
const DAY = 86400000;
const bangkok = new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Bangkok', year:'numeric', month:'2-digit', day:'2-digit'
});

export const ROOMS = Object.freeze(Array.from({length:6}, (_, i) =>
  Array.from({length:i === 2 ? 10 : 9}, (_, j) => String((i+1)*100+j+1))).flat());

// Treat date-only fields as Bangkok calendar labels, independent of the device clock.
function day(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const ms = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(date) ? ms / DAY : NaN;
}
function creationDay(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > 8640000000000000) return NaN;
  const parts = Object.fromEntries(bangkok.formatToParts(timestamp).map(p => [p.type,p.value]));
  return day([parts.year,parts.month,parts.day].join('-'));
}
function bounds(month) {
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw RangeError('Expected YYYY-MM');
  const start = day(month+'-01');
  const next = new Date(start * DAY);
  next.setUTCMonth(next.getUTCMonth()+1);
  return [start, next.getTime()/DAY];
}
function cents(value) {
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) value = Number(value);
  if (!Number.isFinite(value) || value < 0) return null;
  const n = Math.round(value*100);
  return Number.isSafeInteger(n) && Math.abs(value*100-n) < 0.000001 ? n : null;
}

const inventory = new Set(ROOMS);
const rows = data => Object.entries(data ?? {}).filter(([,v]) => v != null);
const empty = value => value == null || (typeof value === 'string' && !value.trim());
const iso = n => new Date(n*DAY).toISOString().slice(0,10);
const roomKey = value => ['string','number'].includes(typeof value) ? String(value) : '';
const byId = (a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

// A malformed date may still identify its intended month (e.g. 2026-02-30).
function monthHint(date) {
  return typeof date === 'string' ? date.match(/^\d{4}-(?:0[1-9]|1[0-2])(?=-|$)/)?.[0] : undefined;
}
function interval(row, fields, month, start, end) {
  const [a,b] = fields;
  const from=day(row[a]), to=day(row[b]);
  if (to > from) {
    if (to <= start || from >= end) return null;
    return {from,to,first:Math.max(from,start),last:Math.min(to,end)};
  }
  const hints = [monthHint(row[a]),monthHint(row[b])].filter(Boolean);
  // With no arrival date the last billable night is a better hint than checkout.
  if (!monthHint(row[a]) && Number.isFinite(to)) hints[0] = iso(to-1).slice(0,7);
  if (hints.length && !hints.includes(month)) return null;
  const bad = fields.filter(k => !Number.isFinite(day(row[k])));
  if (!bad.length) return {problem:{code:'invalid-date-order',fields}};
  const code=bad.every(k=>empty(row[k])) ? 'missing-date' : 'invalid-date';
  return {unassigned:!hints.length,problem:{code,fields:bad}};
}

// Cumulative rounding keeps split months and payment methods in agreement.
export function chargeShare({price,from,to,first,last}) {
  const start=first-from,end=last-from;
  const {base,discount,rates,extras,extra}=price;
  const share=amount=>{
    const at=i=>Math.round(amount*(rates?rates[i]:i)/(rates?base:to-from));
    return at(end)-at(start);
  };
  const reduction=share(discount);
  return {
    net:rates?rates[end]-rates[start]-reduction:share(base-discount),
    extra:extras?extras[end]-extras[start]:extra*(end-start),
    discount:reduction,vat:share(Math.round(base*7/107))
  };
}

function directPrice(b,nights,flag) {
  const extra=cents(b.extrabed ?? 0), discount=cents(b.discount ?? 0);
  const paid=cents(b.totalPrice);
  let base=cents(b.roomTotal);
  const invalid = ['extrabed','discount','totalPrice','roomTotal'].filter(k => b[k] != null && cents(b[k]) == null);
  if (invalid.length) {
    flag('invalid-direct-amount',invalid);
    return null;
  }
  if (b.nightly!=null) {
    const entries=Object.entries(b.nightly).sort(([a],[b])=>a.localeCompare(b));
    const from=day(b.checkin),rates=[0],extras=[0];
    for(const [i,[date,charge]] of entries.entries()) {
      const rate=cents(charge?.rate),amount=cents(charge?.extra);
      if(day(date)!==from+i || rate==null || amount==null || typeof charge?.peak!=='boolean') {
        flag('invalid-direct-amount',['nightly']);
        return null;
      }
      rates.push(rates[i]+rate);
      extras.push(extras[i]+amount);
    }
    if(entries.length!==nights || !rates.at(-1) || (base!=null && base!==rates.at(-1)) ||
       discount>rates.at(-1) || (paid!=null && paid!==rates.at(-1)+extras.at(-1)-discount)) {
      flag('inconsistent-direct-price',['nightly','roomTotal','totalPrice','discount']);
      return null;
    }
    return {base:rates.at(-1),discount,rates,extras};
  }
  if (base == null && paid != null) base=paid+discount-extra*nights;
  if (base == null || base === 0) {
    flag('missing-direct-price',['roomTotal','totalPrice']);
    return null;
  }
  if (discount > base || (paid != null && paid !== base+extra*nights-discount)) {
    flag('inconsistent-direct-price',['roomTotal','totalPrice','discount','extrabed']);
    return null;
  }
  return {base,discount,extra};
}

function agodaAmounts(row,required,month,validation) {
  function flag(code,field) {
    validation.errors.push({source:'monthlyAgoda',id:month,code,fields:[field]});
  }
  if (row == null && !required) return {amount:null,gross:0,net:0,commission:0};
  const amount=cents(row?.amount);
  let commission=cents(row?.agodaCommission);
  if (amount == null) flag(empty(row?.amount) ? 'missing-agoda-total' : 'invalid-agoda-total','amount');
  // A missing monthly record needs one entry, regardless of the number of bookings.
  if (row == null) return {amount:null,gross:null,net:null,commission:null};
  const knownBasis=['gross','net'].includes(row.basis);
  if (!knownBasis) flag('unknown-agoda-basis','basis');
  if (commission == null) {
    flag(empty(row.agodaCommission) ? 'missing-agoda-commission' : 'invalid-agoda-commission','agodaCommission');
  } else if (row.basis === 'gross' && amount != null && commission > amount) {
    flag('invalid-agoda-commission','agodaCommission');
    commission=null;
  }
  if (amount == null || !knownBasis) return {amount,gross:null,net:null,commission};
  if (row.basis === 'net') return {amount,net:amount,gross:commission == null ? null : amount+commission,commission};
  return {amount,gross:amount,net:commission == null ? null : amount-commission,commission};
}

// Sweep clipped half-open intervals. Emit each pair once even for multi-night or triple overlaps.
function conflicts(intervals, validation) {
  intervals.sort((a,b) => a.first-b.first || byId(a,b));
  const active = new Map();
  let valid = true;
  for (const current of intervals) {
    const {room,first,last} = current;
    const prior = (active.get(room) ?? []).filter(r => r.last > first);
    for (const other of prior) {
      const bothClosed = current.closed && other.closed;
      const [a,b] = current.closed !== other.closed
        ? (current.closed ? [other,current] : [current,other])
        : [current,other].sort(byId);
      const code = bothClosed ? 'overlapping-closures' : b.closed ? 'booking-during-closure' : 'overlapping-bookings';
      const findings = bothClosed ? validation.warnings : validation.errors;
      findings.push({code,room,source:a.source,id:a.id,relatedSource:b.source,relatedId:b.id,
        from:iso(first),to:iso(Math.min(last,other.last))});
      if (!bothClosed) valid=false;
    }
    prior.push(current);
    active.set(room,prior);
  }
  return valid;
}

function checkMetadata(b,stay,bookingFinance,validation) {
  const {id,room,from,to,agoda,created} = stay;
  function warn(code,fields) {
    validation.warnings.push({source:'bookings',id,room,code,fields});
  }
  const optional=['name','createdAt','type','nights'];
  if (!agoda && stay.price) optional.push('roomTotal','totalPrice');
  const absent=optional.filter(k=>empty(b[k]));
  if (absent.length) warn('missing-booking-fields',absent);
  if (!empty(b.nights) && String(b.nights) !== String(to-from)) warn('night-count-mismatch',['nights']);
  if (!empty(b.createdAt) && !(created <= from)) warn('invalid-created-at',['createdAt']);
  if (!agoda && b.isAgoda == null && empty(b.priceMode)) warn('unspecified-channel',['isAgoda','priceMode']);
  if (agoda || bookingFinance === undefined) return;
  const method=bookingFinance?.[id]?.paymentMethod;
  if (!['card','cash','transfer','other'].includes(method)) {
    validation.warnings.push({source:'bookingFinance',id,room,fields:['paymentMethod'],
      code:empty(method) ? 'missing-payment-method' : 'invalid-payment-method'});
  }
}

function checkExpense(id,e,month,validation) {
  const hint=monthHint(e.date);
  if (hint && hint !== month) return;
  const list=hint ? validation.errors : validation.unassigned;
  const fields=[];
  if (!Number.isFinite(day(e.date))) fields.push('date');
  if (typeof e.category !== 'string' || !e.category.trim() || e.category.length > 80) fields.push('category');
  if (!['fixed','variable'].includes(e.costType)) fields.push('costType');
  const amount=cents(e.amountBeforeVat), tax=cents(e.vat);
  if (amount == null) fields.push('amountBeforeVat');
  if (tax == null) fields.push('vat');
  if (fields.length) list.push({source:'expenses',id,code:'invalid-expense',fields});
  // A missing category requires correction but doesn't change the arithmetic.
  if (fields.some(k=>k !== 'category')) return hint ? null : undefined;
  return {amount,tax,costType:e.costType};
}

export function prepareMonth(month,{bookings,expenses,roomClosures,monthlyAgoda,bookingFinance}={}) {
  const [start,end]=bounds(month);
  const validation={errors:[],warnings:[],unassigned:[]};
  const stays=[], intervals=[], costs=[], pendingReview=[];
  const closed=new Set();
  let capacityValid=true, staysValid=true, costsValid=true, pricesValid=true, needsAgoda=false;

  for (const [source,records] of [['roomClosures',roomClosures],['bookings',bookings]]) {
    const closure=source === 'roomClosures';
    const dateFields=closure ? ['from','to'] : ['checkin','checkout'];
    for (const [id,row] of rows(records)) {
      if (!closure && (['cancelled','web_hold','slip_review'].includes(row.status) ||
        (row.source==='web' && row.status!=='confirmed'))) continue;
      const span=interval(row,dateFields,month,start,end);
      if (!closure && row.status === 'pending_review') {
        const change=row.pendingChange && interval(row.pendingChange,dateFields,month,start,end);
        for (const [part,key] of [[span,''],[change,'pendingChange.']]) {
          if (!part?.problem) continue;
          const list=part.unassigned ? validation.unassigned : validation.warnings;
          list.push({id,source,code:part.problem.code,fields:part.problem.fields.map(k=>key+k)});
        }
        if ((span && !span.unassigned) || (change && !change.unassigned)) {
          pendingReview.push({id,nights:span && !span.problem ? span.last-span.first : 0,
            proposedNights:change && !change.problem ? change.last-change.first : 0});
        }
        continue;
      }
      if (!span) continue;
      const room=roomKey(row.room);
      const findings=span.unassigned ? validation.unassigned : validation.errors;
      const flag=(code,fields)=>findings.push({source,id,room,code,fields});
      if (span.problem) flag(span.problem.code,span.problem.fields);
      if (!inventory.has(room)) flag(empty(row.room) ? 'missing-room' : 'unknown-room',['room']);
      if (span.unassigned) continue;
      const agoda=!closure && (row.isAgoda === true || row.priceMode === 'agoda' || row.source === 'agoda_email');
      if (!span.problem && agoda) needsAgoda=true;
      if (span.problem || !inventory.has(room)) {
        if (closure) capacityValid=false;
        else staysValid=false;
      }
      if (span.problem) continue;
      const {first,last,from,to}=span;
      if (inventory.has(room)) intervals.push({source,id,room,first,last,closed:closure});
      if (closure) {
        if (inventory.has(room)) {
          for (let d=first; d<last; d++) closed.add(room+'/'+d);
        }
        continue;
      }
      // A bad room number should not hide an independently fixable price problem.
      const price=agoda ? null : directPrice(row,to-from,flag);
      if (!agoda && !price) pricesValid=false;
      const stay={id,room,agoda,price,created:creationDay(row.createdAt),...span};
      checkMetadata(row,stay,bookingFinance,validation);
      if (inventory.has(room)) stays.push(stay);
    }
  }
  if (!conflicts(intervals,validation)) staysValid=false;
  for (const [id,e] of rows(expenses)) {
    const cost=checkExpense(id,e,month,validation);
    if (cost === null) costsValid=false;
    else if (cost) costs.push(cost);
  }
  const row=monthlyAgoda?.[month];
  const agoda=agodaAmounts(row,needsAgoda,month,validation);
  return {start,end,stays,costs,agoda,basis:row?.basis ?? null,closedNights:closed.size,closedKeys:closed,
    capacityValid,staysValid,costsValid,pricesValid,pendingReview,validation};
}

export function validateMonth(month,data) {
  return prepareMonth(month,data).validation;
}
