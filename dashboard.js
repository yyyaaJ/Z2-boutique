import {closingData,checkClose} from './month-close.js';
import {monthlyWorkbook} from './monthly-excel.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth,connectAuthEmulator,onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getDatabase,connectDatabaseEmulator,onValue,ref,push,set} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import {ROOMS} from './report.js';
import {dashboard,shiftMonth,bangkokDate} from './dashboard-data.js';

const $=id=>document.getElementById(id);
const paths={
  closing:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  calendar:'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16M8 14h2m3 0h2m-7 3h2',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',plus:'M12 4v16M4 12h16',
  close:'M6 6l12 12M6 18L18 6',logout:'M10 3H4v18h6M9 12h12m-5-5 5 5-5 5',
  exit:'M6 18L18 6M7 6h11v11',user:'M8 8a4 4 0 1 1 8 0 4 4 0 1 1-8 0M4 20v-2a8 5 0 0 1 16 0v2',
  overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  revenue:'M3 6h17v15H3zM3 6l14-4v4M21 11h-6v5h6zM17 13.5h.2',
  profit:'M2 18l7-7 4 4 8-9M14 6h7v7',
  expenses:'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6m-6 4h6m-6 4h3',
  rooms:'M4 21V5l11-2v18M15 5h5v16M2 21h20M11 12v1',
  bed:'M3 5v15M3 16h18v4M3 12h18v4M6 12V8h5v4m2 0V8h5v4',
  checks:'M8 5H4v16h16V5h-4M8 3h8v5H8zM8 14l3 3 5-6',
  forward:'M3 4v16h18M8 15v-3m5 3V9m5 6V5',
  adr:'M3 3h9l10 10-9 9L3 12zM8 7a1 1 0 1 0 .01 0',
  edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4'
};
const icon=k=>`<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[k]}"/></svg></i>`;
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
const pages={overview:'ภาพรวม',revenue:'รายได้และภาษี',expenses:'ค่าใช้จ่าย',rooms:'วันปิดห้อง',forward:'การจองล่วงหน้า',checks:'ตรวจสอบข้อมูล',closing:'ปิดเดือน / Excel'};
const months='มกราคม กุมภาพันธ์ มีนาคม เมษายน พฤษภาคม มิถุนายน กรกฎาคม สิงหาคม กันยายน ตุลาคม พฤศจิกายน ธันวาคม'.split(' ');
const short='ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.'.split(' ');
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)?`${+s.slice(8)} ${short[+s.slice(5,7)-1]} ${s.slice(0,4)}`:'—';
const monthName=m=>months[+m.slice(5)-1]+' '+m.slice(0,4);
const num=(v,d=2)=>v==null?'—':Number(v).toLocaleString('en-US',{maximumFractionDigits:d});
const money=v=>v==null?'—':'฿'+num(v);
const pct=v=>v==null?'—':num(v,1)+'%';
const unit=(v,u)=>v==null?'—':num(v)+' '+u;
const params=new URLSearchParams(location.search);
const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const sample=local && params.get('sample')==='1';
const validMonth=v=>/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(v);
let month=validMonth(params.get('month'))?params.get('month'):bangkokDate().slice(0,7);
let page=Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'overview';
let offset=-1,filter='errors',year,db,auth,session=0,enabled=false;
let data={},model,stops=[],drawTimer,toastTimer,edit=null;
const go=(target,text)=>`<a class="link" href="#${target}">${text}${icon('right')}</a>`;
const button=(action,text,cls='small',id='')=>`<button class="${cls}" data-action="${action}" data-id="${esc(id)}">${text}</button>`;
const heading=(title,right='')=>`<div class="head"><h2>${title}</h2>${right}</div>`;
const empty=text=>`<div class="empty">${text}</div>`;
const table=(heads,body)=>`<div class="tablewrap"><table><thead><tr>${heads.map((h,i)=>`<th class="${i?'num':''}">${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
const tr=values=>`<tr>${values.map((v,i)=>`<td class="${i?'num':''}">${v}</td>`).join('')}</tr>`;
const stats=values=>`<section class="card stats">${values.map(([name,value])=>`<div><span>${name}</span><b>${value}</b></div>`).join('')}</section>`;
const compare=()=>`<select id="compare" aria-label="ช่วงเปรียบเทียบ" class="chartselect"><option value="-1">เทียบเดือนก่อน</option><option value="-12" ${offset===-12?'selected':''}>เทียบปีก่อน</option></select>`;
function metric(key,title,symbol) {
  const now=model.current[key],before=model.previous[key],percent=key==='occupancyPct';
  const diff=now==null||before==null||(!percent&&!before)?null:percent?now-before:(now-before)*100/Math.abs(before);
  const change=diff==null?'ไม่มีฐานเปรียบเทียบ':`<span class="badge ${diff>0?'green':diff<0?'red':''}">${diff>0?'↑ ':diff<0?'↓ ':''}${num(Math.abs(diff),1)}${percent?' จุด':'%'}</span>${offset===-1?'เดือนก่อน':'ปีก่อน'}`;
  return `<article class="card metric"><div class="metric-title">${title}${icon(symbol)}</div><div class="value ${now<0?'negative':''}">${percent?pct(now):money(now)}</div><small>${change}</small></article>`;
}
function channels(r) {
  const a=r.channels.agoda, d=r.channels.direct,ok=r.occupiedNights!=null;
  const line=(label,c,color)=>`<div class="row channel"><span><i class="dot ${color}"></i>${label}</span><span class="muted">${ok?unit(c.nights,'คืน'):'—'}</span><strong>${pct(c.sharePct)}</strong></div>`;
  const fill=r.occupiedNights?`conic-gradient(var(--blue) 0 ${d.sharePct}%,var(--amber) ${d.sharePct}% 100%)`:'#e9edf6';
  return `<section class="card"><h2>ช่องทางการจอง</h2>
  <div class="ring" style="background:${fill}"><b>${num(r.occupiedNights)}</b><small>ห้อง-คืน</small></div>
  ${line('จองตรง',d,'')}${line('Agoda',a,'gold')}</section>`;
}
function progress(v) {
  return v==null?'—':`<div class="progress"><div class="track"><div style="width:${v}%"></div></div><b>${pct(v)}</b></div>`;
}
function horizons(compact) {
  return `<section class="card">${heading('การจองล่วงหน้า',compact?go('forward','ดูรายละเอียด'):'')}
  <p class="sub">รวมคืนนี้ · เริ่ม ${date(model.future[0].from)} ตามเวลากรุงเทพฯ</p>
  ${table(['ช่วงเวลา','ถึงคืนวันที่','เช็กอิน','ห้อง-คืนที่จอง','เปิดขาย','อัตราเข้าพัก'],model.future.map(f=>tr([
  `<b>${f.n} วัน</b>`,date(f.last),num(f.arrivals),num(f.sold),num(f.available),progress(f.occupancy)])).join(''))}</section>`;
}
function overview(r) {
  const chart=`<section class="card">${heading('อัตราเข้าพักรายวัน',compare())}
    <div class="legends"><span><i class="dot"></i>${monthName(month)}</span><span><i class="dot compare"></i>${monthName(model.previous.month)}</span></div>
    <div id="chart" class="occupancy" tabindex="0" role="group" aria-label="อัตราเข้าพักรายวัน ใช้ลูกศรซ้ายขวาเพื่อดูแต่ละวัน"></div></section>`;
  return `${r.validation.errors.length?`<div class="notice amber row">ข้อมูลไม่ครบ · กรุณาตรวจสอบ ${r.validation.errors.length} รายการ${go('checks','ตรวจสอบ')}</div>`:''}
  <div class="grid metrics">${metric('totalRevenue','รายได้รวม','revenue')}${metric('operatingProfit','กำไรจากการดำเนินงาน','profit')}${metric('occupancyPct','อัตราเข้าพัก','bed')}${metric('adr','ราคาห้องเฉลี่ย (ADR)','adr')}</div>
  <div class="grid charts">${chart}${channels(r)}</div>
  <div class="stack">${stats([['RevPAR',money(r.revPar)],['ADR สุทธิ',money(r.netAdr)],['ระยะเข้าพักเฉลี่ย',unit(r.averageStayNights,'คืน')],['จองล่วงหน้าเฉลี่ย',unit(r.averageLeadDays,'วัน')]])}
  ${horizons(true)}</div>`;
}
function drawChart() {
  const el=$('chart');
  if(!el) return;
  const w=el.clientWidth,h=222,x=i=>42+i*(w-54)/(model.days.length-1),y=v=>h-29-v*1.81;
  const label=(x,y,value,align='middle')=>`<text x="${x}" y="${y}" text-anchor="${align}" fill="#708097" font-size="11">${value}</text>`;
  const axes=[0,25,50,75,100].map(v=>label(33,y(v)+4,v+'%','end')+`<path stroke="#e3e9f2" stroke-dasharray="4 4" d="M42 ${y(v)}H${w-12}"/>`).join('');
  const ticks=model.days.map((d,i)=>i===0||i===model.days.length-1||((i+1)%(w<450?7:5)===0&&model.days.length-i>2)?label(x(i),h-5,i+1):'').join('');
  function series(days,main) {
    const segments=[];
    let part=[];
    days.slice(0,model.days.length).forEach((d,i)=>{
      if(d.occupancy==null){ part=[]; return; }
      if(!part.length) segments.push(part);
      part.push([x(i),y(d.occupancy)]);
    });
    return segments.map(group=>{
      const path='M'+group.join(' L');
      return (main?`<path fill="url(#fade)" d="${path} L${group.at(-1)[0]} ${y(0)} H${group[0][0]}Z"/>`:'')+
        `<path fill="none" stroke="${main?'#285ae1':'#aebdd2'}" stroke-width="${main?2.8:2}" stroke-dasharray="${main?'none':'5 5'}" stroke-linecap="round" stroke-linejoin="round" d="${path}"/>`+
        (group.length===1?`<circle cx="${group[0][0]}" cy="${group[0][1]}" r="3" fill="#285ae1"/>`:'');
    }).join('');
  }
  el.innerHTML=`<svg aria-hidden="true"><defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#3872ff" stop-opacity=".24"/><stop offset="1" stop-color="#3872ff" stop-opacity=".015"/></linearGradient></defs>${axes}${ticks}${series(model.priorDays,false)}${series(model.days,true)}<g id="marker"></g></svg><div id="tip" class="pop" aria-live="polite" hidden></div>`;
  let idx=0;
  function show(i) {
    idx=Math.max(0,Math.min(model.days.length-1,i));
    const d=model.days[idx];
    $('marker').innerHTML=`<path stroke="#6086e8" d="M${x(idx)} 8V193"/>`+(d.occupancy==null?'':`<circle cx="${x(idx)}" cy="${y(d.occupancy)}" r="5" fill="#285ae1" stroke="white" stroke-width="2"/>`);
    $('tip').hidden=false;
    $('tip').style.left=Math.max(0,x(idx)+(x(idx)>w-168?-156:8))+'px';
    $('tip').innerHTML=`${date(d.date)}<br>เข้าพัก <b>${pct(d.occupancy)}</b><br>ช่วงเทียบ ${pct(model.priorDays[idx]?.occupancy)}`;
  }
  el.onpointermove=e=>show(Math.round((e.clientX-el.getBoundingClientRect().left-42)*(model.days.length-1)/(w-54)));
  el.onfocus=()=>show(idx);
  el.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(idx+(e.key==='ArrowLeft'?-1:1))}};
  el.onpointerleave=el.onblur=()=>{if($('tip')){$('tip').hidden=true;$('marker').innerHTML=''}};
}
function lines(title,rows) {
  return `<section class="card lines"><h2>${title}</h2>${rows.map(([k,v,total])=>`<div class="row ${total?'total':''}"><span>${k}</span><b>${v}</b></div>`).join('')}</section>`;
}
function revenue(r) {
  const a=r.channels.agoda;
  const basis=a.basis==='net'?'สุทธิ':a.basis==='gross'?'ก่อนหักคอมมิชชัน':'ยังไม่ระบุประเภท';
  return `<section class="card row"><div><h2>ยอด Agoda ทั้งเดือน · ${money(a.amount)}</h2><p>${a.amount==null?'ยังไม่ได้บันทึกยอดเดือนนี้':basis} · คอมมิชชัน ${money(a.commission)}</p></div>${button('agoda','บันทึกยอด Agoda')}</section>
  <div class="grid split">${lines('รายได้รวม VAT',[
    ['ค่าห้องจองตรงหลังหักส่วนลด',money(r.channels.direct.roomRevenue)],['Agoda ก่อนหักคอมมิชชัน',money(a.roomRevenue)],['เตียงเสริม',money(r.extraBedRevenue)],['รายได้รวม',money(r.totalRevenue),1],['ส่วนลดที่หักแล้ว',money(r.discounts)],['ยอดจองตรงที่ตรวจสอบราคาได้',money(r.knownDirectRoomRevenue)]])}
  ${lines('กำไรจากการดำเนินงาน',[['รายได้ก่อน VAT',money(r.revenueExVat)],['คอมมิชชัน Agoda',money(a.commission)],['ค่าใช้จ่ายคงที่',money(r.expenses.fixed)],['ค่าใช้จ่ายผันแปร',money(r.expenses.variable)],['กำไรจากการดำเนินงาน',money(r.operatingProfit),1]])}
  ${lines('ภาษีมูลค่าเพิ่ม',[['ภาษีขาย 7%',money(r.vat.output)],['ภาษีซื้อจากค่าใช้จ่าย',money(r.vat.input)],['ส่วนต่าง VAT โดยประมาณ',money(r.vat.balance),1]])}
  ${lines('จุดคุ้มทุน',[['จำนวนห้อง-คืนที่ต้องขาย',unit(r.breakEvenNights,'คืน')],['อัตราเข้าพักจริง',pct(r.occupancyPct)],['อัตราเข้าพัก ณ จุดคุ้มทุน',pct(r.breakEvenOccupancyPct),1]])}</div>
  <section class="card">${heading('เปรียบเทียบผลประกอบการ',compare())}
  ${table(['รายการ',monthName(month),monthName(model.previous.month),'ผลต่าง'],[['totalRevenue','รายได้รวม'],['revenueExVat','รายได้ก่อน VAT'],['operatingProfit','กำไร'],['adr','ADR'],['revPar','RevPAR'],['netAdr','ADR สุทธิ']].map(([key,label])=>{
    const v=r[key],b=model.previous[key];return tr([label,money(v),money(b),v==null||b==null?'—':money(v-b)]);
  }).join(''))}</section>`;
}
const editButton=(action,id)=>button(action,icon('edit')+'แก้ไข','link',id);
function expenses(r) {
  const items=Object.entries(data.expenses??{}).filter(([,e])=>e?.date?.startsWith?.(month+'-')).sort((a,b)=>b[1].date.localeCompare(a[1].date));
  return `<div class="stack">${stats([['คงที่',money(r.expenses.fixed)],['ผันแปร',money(r.expenses.variable)],['VAT',money(r.vat.input)],['รวมก่อน VAT',money(r.expenses.total)]])}
  <section class="card">${heading('รายการค่าใช้จ่าย',unit(items.length,'รายการ'))}<p class="sub">ไม่รวมคอมมิชชัน Agoda ที่บันทึกในรายได้และภาษี</p>
  ${items.length?table(['วันที่','หมวดหมู่','ประเภท','ก่อน VAT','VAT','รวม',''],items.map(([id,e])=>tr([date(e.date),esc(e.category),e.costType==='fixed'?'คงที่':'ผันแปร',money(e.amountBeforeVat),money(e.vat),money(+e.amountBeforeVat + +e.vat),editButton('expense',id)])).join('')):empty('ยังไม่มีค่าใช้จ่ายในเดือนนี้')}</section></div>`;
}
function rooms(r) {
  const items=Object.entries(data.roomClosures??{}).filter(([,c])=>c?.from<shiftMonth(month,1)+'-01'&&c.to>month+'-01');
  return `<div class="stack">${stats([['ห้องทั้งหมด',unit(r.rooms,'ห้อง')],['ปิดห้อง',unit(r.closedNights,'ห้อง-คืน')],['เปิดขาย',unit(r.availableNights,'ห้อง-คืน')],['เข้าพัก',unit(r.occupiedNights,'ห้อง-คืน')]])}
  <section class="card">${heading('ช่วงปิดห้อง',button('closure',icon('plus')+'เพิ่มวันปิดห้อง'))}
  <p class="sub">ใช้คำนวณจำนวนห้องเปิดขายในรายงานเท่านั้น ไม่มีผลกับการรับจองในปฏิทินหรือ Agoda</p>
  ${items.length?table(['ห้อง','ปิดตั้งแต่','เปิดอีกครั้ง',''],items.map(([id,c])=>tr([esc(c.room),date(c.from),date(c.to),editButton('closure',id)])).join('')):empty('ไม่มีช่วงปิดห้องในเดือนนี้')}</section></div>`;
}
function forward(){
  return `<div class="stack">${horizons(false)}<section class="card"><h2>ยอดจองรายคืน · 90 วัน</h2>
  <p class="sub">นับรวมผู้เข้าพักต่อเนื่อง ยกเว้นรายการยกเลิกและรอตรวจสอบ</p>
  ${table(['คืนวันที่','เช็กอิน','จองตรง','Agoda','ยอดจอง','เปิดขาย','อัตราเข้าพัก'],model.upcoming.map(d=>tr([date(d.date),num(d.arrivals),...(d.conflict?['—','—','—','—','ตรวจสอบข้อมูล']:[num(d.sold-d.agoda),num(d.agoda),num(d.sold),num(d.available),progress(d.occupancy)])])).join(''))}</section></div>`;
}
const messages={
  'missing-date':'ขาดวันที่','invalid-date':'วันที่ไม่ถูกต้อง','invalid-date-order':'วันสิ้นสุดต้องอยู่หลังวันเริ่มต้น',
  'unknown-room':'ไม่พบห้องในระบบ','missing-room':'ยังไม่ระบุห้อง','missing-direct-price':'ขาดราคาจองตรง',
  'invalid-direct-amount':'จำนวนเงินไม่ถูกต้อง','inconsistent-direct-price':'ยอดชำระไม่ตรงกับค่าห้อง เตียงเสริม และส่วนลด',
  'overlapping-bookings':'การจองซ้อนกัน','booking-during-closure':'มีการจองช่วงปิดห้อง','overlapping-closures':'วันปิดห้องซ้อนกัน',
  'missing-agoda-total':'ยังไม่มียอด Agoda รายเดือน','invalid-agoda-total':'ยอด Agoda ไม่ถูกต้อง',
  'unknown-agoda-basis':'ระบุยอดก่อนหรือหลังหักคอมมิชชัน','invalid-agoda-commission':'คอมมิชชัน Agoda ไม่ถูกต้อง',
  'missing-agoda-commission':'ยังไม่ได้ระบุคอมมิชชัน Agoda','invalid-expense':'ตรวจสอบข้อมูลค่าใช้จ่าย',
  'missing-booking-fields':'ข้อมูลการจองไม่ครบ','night-count-mismatch':'จำนวนคืนไม่ตรงกับวันที่','invalid-created-at':'วันที่สร้างการจองไม่ถูกต้อง',
  'unspecified-channel':'ไม่ระบุช่องทางการจอง','missing-payment-method':'ยังไม่ระบุวิธีชำระเงิน','invalid-payment-method':'วิธีชำระเงินไม่ถูกต้อง',
  pending:'รายการจองรอตรวจสอบ'
};
const groups={errors:'ข้อผิดพลาด',warnings:'คำเตือน',unassigned:'ไม่ทราบเดือน',pending:'รอตรวจสอบ'};
const actionBySource={bookingFinance:'payment',monthlyAgoda:'agoda',expenses:'expense',roomClosures:'closure'};
function finding(item){
  const b=['bookings','bookingFinance'].includes(item.source)?data.bookings?.[item.id]:null;
  const room=item.room||b?.room;
  const span=item.from?`${date(item.from)} – ${date(item.to)} (ไม่รวมวันสุดท้าย)`:b?`${date(b.checkin)} – ${date(b.checkout)}`:'';
  const related=item.relatedId?' / '+esc(item.relatedId):'';
  const action=actionBySource[item.source]||actionBySource[item.relatedSource];
  const editId=actionBySource[item.source]?item.id:item.relatedId;
  const editLink=action?editButton(action,editId):sample?'':`<a class="link" href="./index.html?booking=${encodeURIComponent(item.id)}">เปิดการจอง ${icon('exit')}</a>`;
  return `<div class="issue"><div><h3>${esc(messages[item.code]??item.code)}${room?' · ห้อง '+esc(room):''}</h3>
  <p>${span} ${esc(item.fields?.join(', '))}</p><code>${esc(item.id)}${related}</code></div>${editLink}</div>`;
}
function checks(r) {
  const sets={...r.validation,pending:r.pendingReview.map(p=>({...p,code:'pending',source:'bookings'}))};
  const tabs=Object.entries(groups).map(([key,title])=>`<button data-filter="${key}" aria-pressed="${key===filter}">${title} · ${sets[key].length}</button>`).join('');
  return `<section class="card"><div class="tabs">${tabs}</div>
  ${filter==='unassigned'?'<p>ไม่มีวันที่เพียงพอที่จะระบุเดือน จึงแสดงรายการเหล่านี้ทุกเดือน</p>':''}
  ${sets[filter].map(finding).join('')||empty('ไม่มีรายการในกลุ่มนี้')}</section>`;
}
let review=null;
function closing(r){
  const saved=data.monthlySummary?.[month];
  const s=saved||closingData(month,data);
  review=saved||s.count?null:JSON.stringify(s);
  if(s.count)return `<section class="card stack">${heading('ตรวจสอบก่อนปิดเดือน',go('checks','ตรวจสอบข้อมูล'))}
    <div class="notice amber">ยังปิดเดือนไม่ได้ · พบ ${s.count} รายการ</div>
    <p>แก้ไขข้อผิดพลาด คำเตือน รายการไม่ทราบเดือน และการจองรอตรวจสอบทั้งหมดก่อนยืนยันยอด</p>
    ${stats([...Object.entries(r.validation).map(([k,v])=>[groups[k],v.length]),['รอตรวจสอบ',r.pendingReview.length]])}</section>`;
  const basis=s.report.channels.agoda.basis;
  const caption=basis==='gross'?'ก่อนหักคอมมิชชัน':basis==='net'?'หลังหักคอมมิชชัน':'ไม่มีการจอง';
  const confirmField=(key,label,expected)=>`<div><label>${label}
      <input name="${key}" type="number" min="0" step="0.01" required placeholder="0.00"></label>
      <small id="${key}Diff">ยอดในระบบ ${money(expected)}</small>
      <label class="tick"><input name="${key}Confirmed" type="checkbox" required> ตรวจสอบกับเอกสารแล้ว</label></div>`;
  return `<div class="stack">
    <section class="card">
      ${heading(monthName(month),saved?button('export','ดาวน์โหลด Excel','primary'):'<span class="badge green">ตรวจสอบข้อมูลผ่านแล้ว</span>')}
      <p class="sub">${saved?'ปิดเดือนแล้ว · '+new Date(saved.closedAt).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+' · แสดงยอดที่บันทึกไว้ ณ เวลาปิดเดือน':'เทียบยอดตามคืนเข้าพักกับเอกสารธนาคารและรายงาน Agoda'}</p>
    </section>
    ${stats([['รายได้รวม',money(s.report.totalRevenue)],['ค่าใช้จ่ายก่อน VAT',money(s.report.expenses.total)],['ส่วนต่าง VAT',money(s.report.vat.balance)],['กำไร',money(s.report.operatingProfit)]])}
    <div class="grid split">
      ${lines('ยอดธนาคาร',[['เงินโอนจองตรง',money(s.methods.transfer)],['ชำระด้วยบัตร',money(s.methods.card)],['Agoda สุทธิ',money(s.report.channels.agoda.netRevenue)],['ยอดธนาคารที่คาดไว้',money(s.bank),1]])}
      ${lines('รายงาน Agoda',[['ยอดก่อนหักคอมมิชชัน',money(s.report.channels.agoda.roomRevenue)],['คอมมิชชัน',money(s.report.channels.agoda.commission)],['ยอดสุทธิ',money(s.report.channels.agoda.netRevenue)],['ยอดที่ต้องยืนยัน · '+caption,money(s.agoda),1]])}
    </div>
    ${saved?lines('ยอดที่ยืนยันแล้ว',[['ธนาคาร',money(saved.confirmations.bank)],['Agoda',money(saved.confirmations.agoda)]]):`
    <form class="card" id="closeForm">
      <h2>ยืนยันยอดจากเอกสาร</h2>
      <p>ยอดธนาคารไม่รวมเงินสดและวิธีอื่น ๆ หากวันรับเงินจริงต่างจากคืนเข้าพัก โปรดตรวจสอบช่วงเวลาก่อนยืนยัน</p>
      <div class="grid split">${confirmField('bank','ยอดธนาคาร (บาท)',s.bank)}${confirmField('agoda','ยอด Agoda · '+caption+' (บาท)',s.agoda)}</div>
      <div class="row"><p id="closeNote" role="status">ยอดทั้งสองต้องตรงกันและได้รับการยืนยัน</p><button id="seal" disabled class="primary">ปิดเดือน</button></div>
    </form>`}</div>`;
}
function values(form){
  const f=form.elements;
  return {month,sample,review,bank:f.bank.valueAsNumber,agoda:f.agoda.valueAsNumber,
    bankConfirmed:f.bankConfirmed.checked,agodaConfirmed:f.agodaConfirmed.checked};
}
$('content').addEventListener('input',e=>{
  const form=e.target.closest('#closeForm');
  if(!form||!review)return;
  const s=JSON.parse(review),v=values(form);
  for(const key of ['bank','agoda']){
    const diff=v[key]-s[key];
    $(key+'Diff').textContent=isNaN(diff)?'ยอดในระบบ '+money(s[key]):diff===0?'ยอดตรงกัน':'ผลต่าง '+money(diff);
    $(key+'Diff').className=diff?'negative':'';
  }
  $('seal').disabled=!!checkClose(s,v);
});
$('content').addEventListener('submit',async e=>{
  e.preventDefault();
  if(e.target.id!=='closeForm'||!review||!enabled)return;
  const input=values(e.target);
  if(checkClose(JSON.parse(review),input)||!confirm('ยืนยันปิดเดือน '+monthName(month)+'? เมื่อบันทึกแล้วจะไม่สามารถเขียนทับสรุปนี้ได้'))return;
  const control=$('seal'),note=$('closeNote');
  control.disabled=true;
  note.textContent='กำลังตรวจสอบและบันทึก…';
  try{
    const token=await auth.currentUser.getIdToken();
    const res=await fetch(local?'/api/close-month':'https://us-central1-z2-web-calendar.cloudfunctions.net/financeClose',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(input)});
    const {code}=await res.json();
    if(code==='ok')return;
    note.textContent=({closed:'เดือนนี้ปิดแล้ว',changed:'ข้อมูลเปลี่ยน กรุณาตรวจสอบยอดอีกครั้ง',denied:'ไม่มีสิทธิ์ปิดเดือน',blocked:'พบรายการที่ต้องตรวจสอบ',mismatch:'ยอดไม่ตรงกัน'})[code]||'บันทึกไม่สำเร็จ';
  }catch{note.textContent='ติดต่อระบบปิดเดือนไม่ได้ กรุณาลองอีกครั้ง'}
  control.disabled=false;
});
async function downloadSummary(){
  const s=data.monthlySummary?.[month];
  if(!s||!enabled)return;
  try{
    if(!window.XLSX)await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      script.onload=resolve;script.onerror=reject;document.head.append(script);
    });
    if(enabled&&s===data.monthlySummary?.[month])window.XLSX.writeFile(monthlyWorkbook(window.XLSX,s),'Z2-'+month+'.xlsx');
  }catch{alert('ดาวน์โหลด Excel ไม่สำเร็จ โปรดตรวจสอบการเชื่อมต่อ')}
}

function render(){
  if(!enabled||!model) return;
  const r=model.current;
  $('title').textContent=page==='overview'?'รายงานประจำเดือน':pages[page];
  $('mode').textContent=sample?'ข้อมูลตัวอย่าง':local?'Emulator':'';
  $('monthText').textContent=monthName(month);
  $('caption').textContent=page==='forward'?'นับจากวันนี้ · เวลากรุงเทพฯ':'Z2 Boutique Hotel · '+r.rooms+' ห้อง';
  document.querySelector('.month').hidden=page==='forward';
  $('addExpense').hidden=page==='forward';
  const count=r.validation.errors.length+r.validation.warnings.length+r.pendingReview.length+r.validation.unassigned.length;
  $('nav').innerHTML=Object.entries(pages).map(([key,title])=>
    `<a href="#${key}" ${key===page?'aria-current="page"':''}>${icon(key)}${title}${key==='checks'&&count?`<em>${count}</em>`:''}</a>`).join('');
  $('content').innerHTML=({overview,revenue,expenses,rooms,checks,forward,closing})[page](r);
  const currentLink=$('nav').querySelector('[aria-current]');
  if(currentLink&&$('nav').scrollWidth>$('nav').clientWidth) $('nav').scrollLeft=currentLink.offsetLeft-10;
  if(page!=='closing'&&page!=='forward'&&data.monthlySummary?.[month])$('content').insertAdjacentHTML('afterbegin','<div class="notice amber row">ปิดเดือนแล้ว · หน้านี้แสดงข้อมูลปัจจุบัน '+go('closing','ดูสรุปที่บันทึกไว้')+'</div>');
  drawChart();
}
function recalculate() {
  if(!enabled) return;
  model=dashboard(month,offset,data);
  $('gate').hidden=true;
  $('app').hidden=false;
  render();
}
function defaultFilter(){
  const v=model.current.validation;
  return Object.keys(v).find(k=>v[k].length)|| (model.current.pendingReview.length?'pending':'errors');
}
function selectMonth(value){
  if(!validMonth(value)) return;
  month=value;
  const url=new URL(location.href);
  url.searchParams.set('month',month);
  history.replaceState(null,'',url);
  $('picker').close();
  recalculate();
  if(page==='checks'){filter=defaultFilter();render()}
}
function monthButtons(){
  $('year').textContent=year;
  $('months').innerHTML=short.map((s,i)=>{
    const v=year+'-'+String(i+1).padStart(2,'0');
    return `<button data-month="${v}" class="${v===month?'primary':''}">${s}</button>`;
  }).join('');
}
$('period').onclick=()=>{year=+month.slice(0,4);monthButtons();$('picker').showModal()};
$('yearBack').onclick=()=>{year=Math.max(year-1,1900);monthButtons()};
$('yearNext').onclick=()=>{year=Math.min(year+1,2199);monthButtons()};
$('today').onclick=()=>selectMonth(bangkokDate().slice(0,7));
$('prev').onclick=()=>selectMonth(shiftMonth(month,-1));
$('next').onclick=()=>selectMonth(shiftMonth(month,1));
window.addEventListener('hashchange',()=>{
  page=Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'overview';
  if(model) filter=defaultFilter();
  render();window.scrollTo(0,0);
});
window.addEventListener('resize',drawChart);
let dayShown=bangkokDate();
function checkDate(){
  if(model&&dayShown!==bangkokDate()){
    dayShown=bangkokDate();
    recalculate();
  }
}
setInterval(checkDate,60000);
window.addEventListener('focus',checkDate);
document.addEventListener('change',e=>{if(e.target.id==='compare'){offset=+e.target.value;recalculate()}});
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b) return;
  if(b.hasAttribute('data-close')) b.closest('dialog').close();
  if(b.dataset.month) selectMonth(b.dataset.month);
  if(b.dataset.filter){filter=b.dataset.filter;render()}
  if(b.dataset.action==='export')return downloadSummary();
  if(b.dataset.action) openEditor(b.dataset.action,b.dataset.id);
});
const collections={payment:'bookingFinance',agoda:'monthlyAgoda',expense:'expenses',closure:'roomClosures'};
function openEditor(kind,id){
  if(!enabled) return;
  const key=kind==='agoda'?month:id;
  const row=data[collections[kind]]?.[key]??{};
  edit={kind,key,month,original:JSON.stringify(row),session};
  const input=(name,label,type='number',value=row[name]??'',attrs='required')=>
    `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${type==='number'?'min="0" step=".01"':''} ${attrs}></label>`;
  const select=(name,label,choices)=>`<label>${label}<select name="${name}" required>${Object.entries(choices).map(([v,text])=>`<option value="${v}" ${v===String(row[name])?'selected':''}>${text}</option>`).join('')}</select></label>`;
  const today=bangkokDate(),start=today.startsWith(month)?today:month+'-01';
  $('editorTitle').textContent=({payment:'วิธีชำระค่าห้อง',expense:key?'แก้ไขค่าใช้จ่าย':'เพิ่มค่าใช้จ่าย',agoda:'ยอด Agoda · '+monthName(month),closure:key?'แก้ไขวันปิดห้อง':'เพิ่มวันปิดห้อง'})[kind];
  if(kind==='payment'){
    const b=data.bookings?.[key];
    $('fields').innerHTML='<p>ห้อง '+esc(b?.room)+' · '+date(b?.checkin)+' – '+date(b?.checkout)+'</p>'+
      select('paymentMethod','วิธีชำระเงิน',{'':'เลือกวิธีชำระเงิน',cash:'เงินสด',transfer:'โอน',card:'บัตร',other:'อื่น ๆ'});
  }else if(kind==='agoda'){
    $('fields').innerHTML=input('amount','ยอด Agoda ทั้งเดือน (บาท)')+
      select('basis','ประเภทของยอด',{unknown:'ยังไม่ระบุ',gross:'ก่อนหักคอมมิชชัน',net:'หลังหักคอมมิชชัน'})+
      input('agodaCommission','คอมมิชชัน (บาท) · เว้นว่างถ้าไม่ทราบ','number',row.agodaCommission??'','')+
      '<p>บันทึกเพื่อแทนที่ยอดของเดือนนี้ ระบบไม่รวมราคาจากอีเมล</p>';
  }else if(kind==='expense'){
    $('fields').innerHTML=input('date','วันที่','date',row.date??start)+input('category','หมวดหมู่','text',row.category??'','required maxlength="80" placeholder="เช่น ค่าไฟฟ้า"')+
      select('costType','ประเภท',{fixed:'คงที่',variable:'ผันแปร'})+input('amountBeforeVat','จำนวนเงินก่อน VAT (บาท)')+input('vat','VAT (บาท) · ระบุ 0 ถ้าไม่มีภาษี')+
      '<p>แยกคอมมิชชัน Agoda ไว้ในยอดรายเดือน เพื่อป้องกันการนับซ้ำ</p>';
  }else{
    $('fields').innerHTML=select('room','ห้อง',Object.fromEntries(ROOMS.map(r=>[r,r])))+
      input('from','วันแรกที่ปิด','date',row.from??start)+input('to','วันที่เปิดอีกครั้ง','date')+'<p>มีผลเฉพาะรายงาน ไม่ปิดรับจองในปฏิทิน</p>';
  }
  $('problem').textContent='';
  $('save').disabled=false;
  $('editor').showModal();
}
$('addExpense').onclick=()=>openEditor('expense','');
$('editor').oncancel=e=>{if($('save').disabled)e.preventDefault()};
$('entry').onsubmit=async e=>{
  e.preventDefault();
  if(!enabled||!edit||edit.session!==session||$('save').disabled)return;
  const {key,kind,original,session:current}=edit;
  const row=Object.fromEntries(new FormData(e.target));
  const path=collections[kind];
  const fail=msg=>$('problem').textContent=msg;
  if(key&&JSON.stringify(data[path]?.[key]??{})!==original) return fail('ข้อมูลเปลี่ยน กรุณาปิดแล้วเปิดใหม่');
  for(const k of ['amount','agodaCommission','amountBeforeVat','vat']){
    if(!(k in row)) continue;
    if(row[k]===''&&k==='agodaCommission'){delete row[k];continue}
    row[k]=Number(row[k]);
    if(!Number.isSafeInteger(Math.round(row[k]*100))||row[k]<0)return fail('จำนวนเงินไม่ถูกต้อง');
  }
  if(kind==='expense'){
    row.category=row.category.trim();
    if(!row.category) return fail('กรุณาระบุหมวดหมู่');
  }
  if(kind==='agoda'&&row.basis==='gross'&&row.agodaCommission>row.amount)return fail('คอมมิชชันสูงกว่ายอดทั้งหมด');
  if(kind==='closure'&&row.to<=row.from)return fail('วันเปิดต้องอยู่หลังวันปิด');
  const target=key?ref(db,path+'/'+key):push(ref(db,path));
  $('save').disabled=true;
  $('editor').querySelectorAll('[data-close]').forEach(b=>b.disabled=true);
  try{
    await set(target,row);
    if(current!==session)return;
    $('editor').close();
    const nextMonth=(row.date||row.from||month).slice(0,7);
    if(nextMonth!==month&&validMonth(nextMonth))selectMonth(nextMonth);
    $('toast').textContent='บันทึกเรียบร้อยแล้ว';
    $('toast').hidden=false;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>$('toast').hidden=true,2500);
  }catch{
    if(current===session)fail('บันทึกไม่ได้ กรุณาตรวจสอบสิทธิ์และการเชื่อมต่อ');
  }finally{
    $('save').disabled=false;
    $('editor').querySelectorAll('[data-close]').forEach(b=>b.disabled=false);
  }
};
function clearPrivate(){
  ++session;
  enabled=false;
  stops.splice(0).forEach(stop=>stop());
  clearTimeout(drawTimer);
  data={};model=null;edit=null;review=null;
  $('picker').close();$('editor').close();
  $('fields').replaceChildren();$('content').replaceChildren();$('nav').replaceChildren();
  $('toast').hidden=true;
  $('app').hidden=true;$('gate').hidden=false;
}
function denied(){
  clearPrivate();
  $('status').textContent='เฉพาะผู้ที่ได้รับสิทธิ์การเงินเท่านั้น';
  $('switchUser').hidden=false;
}
function start(user){
  clearPrivate();
  $('login').reset();
  $('login').hidden=!!user;
  $('switchUser').hidden=true;
  $('status').textContent=user?'กำลังโหลดรายงาน…':(sample?'เข้าสู่ระบบเพื่อดูข้อมูลตัวอย่าง':'สำหรับผู้ดูแลระบบ');
  if(!user)return;
  const current=session;
  const cancel=()=>{if(session===current)denied()};
  stops.push(onValue(ref(db,'financeUsers/'+user.uid),snap=>{
    if(current!==session)return;
    if(snap.val()!==true)return denied();
    if(enabled)return;
    enabled=true;
    const waiting=new Set(['bookings','roomClosures','monthlyAgoda','expenses','bookingFinance','monthlySummary']);
    for(const path of [...waiting]){
      stops.push(onValue(ref(db,path),value=>{
        if(current!==session)return;
        data[path]=value.val()??{};
        waiting.delete(path);
        if(waiting.size)return;
        clearTimeout(drawTimer);
        drawTimer=setTimeout(()=>{
          if(current!==session)return;
          const first=!model;
          recalculate();
          if(first&&page==='checks'){filter=defaultFilter();render()}
        },40);
      },cancel));
    }
  },cancel));
}
$('login').onsubmit=async e=>{
  e.preventDefault();
  const fields=new FormData(e.target);
  try{await signInWithEmailAndPassword(auth,fields.get('email').trim(),fields.get('password'))}
  catch{$('status').textContent='เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบอีเมลและรหัสผ่าน'}
};
$('logout').onclick=$('switchUser').onclick=()=>signOut(auth);
try{
  const project=sample?'demo-z2-dashboard':'demo-z2-default-rtdb';
  const config=local?{apiKey:'demo-z2',projectId:'demo-z2',databaseURL:`https://${project}.firebaseio.com`}:JSON.parse(localStorage.getItem('fb_config'));
  if(!config?.databaseURL||location.protocol==='file:'||(!local&&location.protocol!=='https:'))throw Error('Missing configuration');
  const app=initializeApp(config,'hotel-booking');
  db=getDatabase(app);auth=getAuth(app);
  if(local){
    connectDatabaseEmulator(db,'127.0.0.1',9000);
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  }
  $('env').textContent=sample?'Demo · ตัวอย่าง':local?'Emulator':'Z2 Boutique';
  onAuthStateChanged(auth,start);
}catch{
  $('status').textContent='กรุณาเปิดรายงานผ่านปฏิทินที่เชื่อมต่อ Firebase แล้ว';
}

