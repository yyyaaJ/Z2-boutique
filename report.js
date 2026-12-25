// Pure monthly calculations. Public money values are THB. Internally use satang.
import {ROOMS,prepareMonth} from './report-validation.js';
export {ROOMS,validateMonth} from './report-validation.js';

const baht = n => n == null ? null : n / 100;
const rate = (sum, count) => sum == null || !count ? null : baht(Math.round(sum/count));
const pct = (n, d) => n == null || !d ? null : Math.round(n*10000/d)/100;
const vat = gross => Math.round(gross*7/107);

// Keep the Phase 2 summary codes for callers. Detailed findings live in validation.
function summaryIssue({code,source,id}) {
  if (source === 'monthlyAgoda') return {code};
  if (source === 'roomClosures') return {code:'invalid-closure',id};
  if (source === 'expenses') return {code:'invalid-expense',id};
  if (code === 'booking-during-closure' || code === 'overlapping-bookings') {
    return {code:'room-night-conflict',id};
  }
  return {code:code.includes('direct-') ? 'unverified-direct-price' : 'invalid-stay',id};
}

export function monthlyReport(month, data={}) {
  const {start,end,stays,costs,agoda:ag,basis,closedNights,capacityValid,staysValid,
    costsValid,pricesValid,pendingReview,validation}=prepareMonth(month,data);
  const issues=validation.errors.map(summaryIssue);
  const available=capacityValid ? ROOMS.length*(end-start)-closedNights : null;
  let arrivals=0, length=0, leadCount=0, leadDays=0;
  let directNights=0, agodaNights=0, direct=0, extras=0, discounts=0, directVat=0;
  for (const {from,to,first,last,created,agoda,price} of stays) {
    const count=last-first, nights=to-from;
    if (from >= start) {
      arrivals++;
      length += nights;
      const lead=from-created;
      if (lead >= 0) { leadDays += lead; leadCount++; }
    }
    if (agoda) {
      agodaNights += count;
      continue;
    }
    directNights += count;
    if (!price) continue;
    // Round cumulative shares at each boundary so split months reconcile to the stay.
    const share = n => Math.round(n*(last-from)/nights) - Math.round(n*(first-from)/nights);
    direct += share(price.base-price.discount);
    directVat += share(vat(price.base));
    extras += price.extra*count;
    discounts += share(price.discount);
  }
  let fixed=0, variable=0, inputVat=0;
  for (const {amount,tax,costType} of costs) {
    if (costType === 'fixed') fixed += amount;
    else variable += amount;
    inputVat += tax;
  }
  const sold=staysValid ? directNights+agodaNights : null;
  const verified = staysValid && pricesValid;
  const room = verified && ag.gross != null ? direct+ag.gross : null;
  const netRoom = verified && ag.net != null ? direct+ag.net : null;
  const total = room == null ? null : room+extras;
  const outputVat = room == null ? null : directVat+vat(ag.gross);
  const exVat = total == null ? null : total-outputVat;
  // Commission is already deducted in netRoom. Expenses exclude that commission.
  const contribution = costsValid && netRoom != null && outputVat != null
    ? netRoom + extras - outputVat - variable : null;
  const breakEven = contribution > 0 && sold > 0 ? Math.ceil(fixed*sold/contribution) : null;
  return {
    month, days:end-start, rooms:ROOMS.length, closedNights:capacityValid ? closedNights : null,
    availableNights:available, occupiedNights:sold, occupancyPct:pct(sold,available),
    adr:rate(room,sold), revPar:rate(room,available), netAdr:rate(netRoom,sold),
    arrivals, averageStayNights:rate(length*100,arrivals),
    averageLeadDays:rate(leadDays*100,leadCount), leadTimeSample:leadCount,
    channels:{
      direct:{nights:directNights,sharePct:pct(directNights,sold),roomRevenue:verified ? baht(direct) : null},
      agoda:{nights:agodaNights,sharePct:pct(agodaNights,sold),amount:baht(ag.amount),
        basis,roomRevenue:baht(ag.gross),netRevenue:baht(ag.net),commission:baht(ag.commission)}
    },
    knownDirectRoomRevenue:baht(direct), roomRevenue:baht(room),
    extraBedRevenue:verified ? baht(extras) : null, discounts:verified ? baht(discounts) : null,
    totalRevenue:baht(total), revenueExVat:baht(exVat),
    vat:{output:baht(outputVat),input:costsValid ? baht(inputVat) : null,
      balance:costsValid && outputVat != null ? baht(outputVat-inputVat) : null},
    expenses:{fixed:costsValid ? baht(fixed) : null,variable:costsValid ? baht(variable) : null,
      total:costsValid ? baht(fixed+variable) : null},
    operatingProfit:contribution == null ? null : baht(contribution-fixed),
    breakEvenNights:breakEven, breakEvenOccupancyPct:pct(breakEven,available),
    pendingReview, issues, validation
  };
}

