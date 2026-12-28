// Recreate every worksheet from the recorded snapshot, without reading live data.
export function monthlyWorkbook(XLSX,s) {
  const book=XLSX.utils.book_new();
  function sheet(name,headers,rows,widths,amounts=[]) {
    const ws=XLSX.utils.aoa_to_sheet([headers,...rows]);
    ws['!cols']=widths.map(wch=>({wch}));
    if(rows.length) ws['!autofilter']={ref:ws['!ref']};
    rows.forEach((row,i)=>amounts.forEach(j=>{
      const cell=ws[XLSX.utils.encode_cell({r:i+1,c:j})];
      if(cell?.t==='n')cell.z='#,##0.00;[Red](#,##0.00);0.00';
    }));
    XLSX.utils.book_append_sheet(book,ws,name);
  }
  const r=s.report, a=r.channels.agoda, c=s.confirmations;
  const at=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'medium'}).format(s.closedAt);
  sheet('Summary',['รายงานประจำเดือน',s.month,'หน่วย'],[
    ['ปิดเดือนเมื่อ',at,'Asia/Bangkok'],['ผู้ยืนยัน',s.closedBy,'UID'],
    ['ห้องทั้งหมด',r.rooms,'ห้อง'],['ปิดห้อง',r.closedNights,'ห้อง-คืน'],
    ['เปิดขาย',r.availableNights,'ห้อง-คืน'],['เข้าพัก',r.occupiedNights,'ห้อง-คืน'],
    ['อัตราเข้าพัก',r.occupancyPct,'%'],['เช็กอิน',r.arrivals,'รายการ'],
    ['ห้อง-คืนจองตรง',r.channels.direct.nights,'ห้อง-คืน'],['ห้อง-คืน Agoda',a.nights,'ห้อง-คืน'],
    ['ระยะเข้าพักเฉลี่ย',r.averageStayNights,'คืน'],['จองล่วงหน้าเฉลี่ย',r.averageLeadDays,'วัน'],
    ['ADR',r.adr,'THB'],['RevPAR',r.revPar,'THB'],['ADR สุทธิ',r.netAdr,'THB'],
    ['ค่าห้องจองตรงหลังส่วนลด',r.channels.direct.roomRevenue,'THB'],['ส่วนลดที่หักแล้ว',r.discounts,'THB'],
    ['Agoda ก่อนหักคอมมิชชัน',a.roomRevenue,'THB'],['เตียงเสริม',r.extraBedRevenue,'THB'],
    ['รายได้รวม',r.totalRevenue,'THB'],['ภาษีขาย',r.vat.output,'THB'],['ภาษีซื้อ',r.vat.input,'THB'],
    ['ส่วนต่าง VAT โดยประมาณ',r.vat.balance,'THB'],['รายได้ก่อน VAT',r.revenueExVat,'THB'],
    ['คอมมิชชัน Agoda',a.commission,'THB'],['ค่าใช้จ่ายคงที่',r.expenses.fixed,'THB'],
    ['ค่าใช้จ่ายผันแปร',r.expenses.variable,'THB'],['ค่าใช้จ่ายรวมก่อน VAT',r.expenses.total,'THB'],
    ['กำไรจากการดำเนินงาน',r.operatingProfit,'THB'],['จุดคุ้มทุน',r.breakEvenNights,'ห้อง-คืน'],
    ['อัตราเข้าพัก ณ จุดคุ้มทุน',r.breakEvenOccupancyPct,'%']
  ],[36,40,22],[1]);
  sheet('Reconciliation',['รายการ','จำนวน (บาท)','ยืนยัน (บาท)','ผลต่าง (บาท)'],[
    ['ธนาคาร · '+s.bankBasis,s.bank,c.bank,c.bank-s.bank],['Agoda · '+(a.basis??'ไม่มีการจอง'),s.agoda,c.agoda,c.agoda-s.agoda],
    ['Agoda สุทธิ',a.netRevenue],['เงินสด',s.methods.cash],['เงินโอน',s.methods.transfer],['บัตร',s.methods.card],['อื่น ๆ',s.methods.other]
  ],[40,21,21,21],[1,2,3]);
  sheet('Daily',['คืนวันที่','เปิดขาย','เข้าพัก','จองตรง','Agoda','เช็กอิน','อัตราเข้าพัก (%)','ค่าห้องจองตรงหลังส่วนลด','ที่นอนเสริม'],
    s.days.map(d=>[d.date,d.available,d.sold,d.sold-d.agoda,d.agoda,d.arrivals,d.occupancy,d.net??null,d.extras??null]),[17,14,14,14,14,14,22,26,19],[6,7,8]);
  sheet('Expenses',['วันที่','หมวดหมู่','ประเภท','ก่อน VAT','VAT','รวม (บาท)'],
    (s.costs??[]).map(e=>[e.date,e.category,e.costType,e.amountBeforeVat,e.vat,Math.round((e.amountBeforeVat+e.vat)*100)/100]),[17,34,16,18,18,18],[3,4,5]);
  return book;
}
