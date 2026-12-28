// Private staff UI. Authority and current booking revision are verified in the callable.
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const when=ms=>ms?new Date(ms).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'}):'–';
const money=v=>'฿'+Number(v).toLocaleString('en-US');
const clock=ms=>new Date(ms+7*3600000).toISOString().slice(0,16);
const reason={amount:'ยอดเงินไม่ตรง',account:'บัญชีไม่ตรง',unreadable:'อ่านสลิปไม่ได้',duplicate:'รายการซ้ำ',late:'โอนช้า',mismatch:'ข้อมูลไม่ตรง'};
const labels={approve:'อนุมัติ',reject:'ปฏิเสธ',incident:'แจ้งตรวจสอบ',resolve:'ปิดการตรวจสอบ',refund:'บันทึกคืนเงิน',cancel:'ยกเลิกห้อง',revoke:'เปลี่ยนลิงก์'};
const overdue=b=>b.status==='slip_review'&&b.pay.reviewBy<=Date.now();
const title=b=>b.status==='slip_review'?(overdue(b)?'เกินเวลา 30 นาที':'รอตรวจสลิป'):b.pay.incident?'ตรวจสอบยอด':
  b.pay.refund==='pending'?'ตรวจสอบคืนเงิน':b.status==='cancelled'?'ยกเลิกแล้ว':b.status==='confirmed'?'ยืนยันแล้ว':
  b.pay.state==='rejected'?'รอสลิปใหม่':'กันห้องอยู่';

export function setupPayments(call,finance){
  const button=document.getElementById('webPayments');
  let rows=[],chosen='',url='',ticket=0,busy=false,seen=false;
  const dlg=document.createElement('dialog');
  dlg.id='reviewPanel';dlg.lang='th';dlg.setAttribute('aria-label','การจองเว็บไซต์');
  dlg.innerHTML='<header><b>การจองเว็บไซต์</b><button data-close aria-label="ปิด">×</button></header><div class="rp-grid"><nav></nav><main></main></div><output role="status"></output>';
  document.body.append(dlg);
  const $=q=>dlg.querySelector(q),main=$('main'),out=$('output');
  const revoke=()=>{if(url)URL.revokeObjectURL(url);url='';};
  const item=()=>rows.find(b=>b.bookingCode===chosen);
  function update(){
    const late=rows.filter(overdue).length;
    const pending=rows.filter(b=>b.status==='slip_review'||b.pay.incident||b.pay.refund==='pending').length;
    button.textContent='จองเว็บ ('+pending+')'+(late?' · เกินเวลา '+late:'');
    button.classList.toggle('pending',pending>0);
    button.classList.toggle('urgent',late>0);
    if(!dlg.open)return;
    $('nav').innerHTML=rows.map(b=>'<button data-code="'+esc(b.bookingCode)+'" aria-current="'+(chosen===b.bookingCode)+'"><b>'+esc(b.bookingCode)+' · '+esc(b.room)+'</b><span class="'+(overdue(b)?'rp-red':'')+'">'+title(b)+'</span><small>'+esc(b.name)+'</small></button>').join('');
    if(item()&&$('.rp-label'))$('.rp-label').textContent=title(item());
  }
  function sync(data){
    if(!finance())return reset();
    const old=item()?.revision;
    rows=Object.values(data||{}).filter(b=>b.source==='web'&&b.pay&&b.bookingCode).sort((a,b)=>{
      const rank=b=>b.status==='slip_review'?0:b.pay.incident||b.pay.refund==='pending'?1:2;
      return rank(a)-rank(b)||(rank(a)===0?a.pay.reviewBy-b.pay.reviewBy:b.updatedAt-a.updatedAt);
    });
    seen=true;button.hidden=false;
    if(!item())chosen=rows[0]?.bookingCode||'';
    update();
    if(dlg.open&&old!==item()?.revision&&!busy)render();
  }
  function open(code){
    if(!seen||!finance())return;
    chosen=code||rows[0]?.bookingCode||'';
    if(!dlg.open)dlg.showModal();update();render();
  }
  function reset(){
    seen=false;button.hidden=true;rows=[];chosen='';ticket++;dlg.close();revoke();
    main.innerHTML='';$('nav').innerHTML='';out.textContent='';
  }
  button.onclick=()=>open();
  dlg.onclose=()=>{ticket++;revoke();main.innerHTML='';out.textContent=''};
  dlg.oncancel=e=>{if(busy)e.preventDefault()};
  setInterval(update,15000);
  function render(){
    const current=++ticket,b=item();revoke();out.textContent='';
    if(!b){main.textContent='ยังไม่มีการจองผ่านเว็บไซต์';return}
    const p=b.pay,slip=p.slips?.[p.latest],pending=b.status==='slip_review',code=b.bookingCode;
    const attention=p.incident||p.refund==='pending';
    const opt=(x,label)=>'<option value="'+x+'">'+label+'</option>';
    const actions=[...(pending?['approve','reject']:[]),...(b.status!=='cancelled'?['cancel']:[]),
      'incident',...(attention&&finance()?['refund','resolve']:[]),'revoke'];
    const history=Object.values(p.history||{}).map(e=>'<li>'+esc(when(e.at))+' · '+esc(labels[e.action])+' · '+esc(reason[e.reason]||e.reason)+' · '+esc(e.staff)+'</li>').join('');
    main.innerHTML=`<div class="rp-label">${title(b)}</div>
      <h2>${esc(code)} · ห้อง ${esc(b.room)} · ${money(b.totalPrice)}</h2>
      <p>${esc(b.name)} · ${esc(b.phone)} ${b.lineId?' · LINE '+esc(b.lineId):''}</p>
      <p>${esc(b.type)} · ${esc(b.checkin)} → ${esc(b.checkout)} · ${esc(b.guests)} คน${b.childSharing?' · เด็กต่ำกว่า 125 ซม. 1 คนใช้เตียงเดิมฟรี':''}</p>
      <p>เริ่มกันห้อง ${when(b.createdAt)} · กำหนดส่ง ${when(b.holdExpiresAt)}</p>
      <p data-bank></p>
      ${b.status==='confirmed'?'<p class="rp-red" data-agoda>ปิดขายห้องและคืนที่จองใน Agoda ด้วยตนเองทันที และบันทึกผู้ดำเนินการในสมุดเวร</p>':
        b.status==='cancelled'&&p.approved?'<p class="rp-red" data-agoda>ตรวจปฏิทินและยอดคงเหลือก่อนเปิดขายคืนใน Agoda ด้วยตนเอง</p>':''}
      ${slip?`<p>รับสลิป ${when(slip.submittedAt)} ${pending?'· ตรวจภายใน '+when(p.reviewBy):''}</p>
        ${slip.duplicate?'<p class="rp-red">พบไฟล์ซ้ำกับรายการอื่น ตรวจสอบประวัติและรายการเดินบัญชีก่อนตัดสินใจ</p>':''}
        <div class="rp-files">${Object.keys(p.slips).sort((a,b)=>p.slips[a].submittedAt-p.slips[b].submittedAt).map((id,i)=>
          '<button data-slip="'+esc(id)+'" data-latest="'+(id===p.latest)+'">สลิป '+(i+1)+(id===p.latest?' (ล่าสุด)':'')+'</button>').join('')}</div><div data-preview></div>`:''}
      ${p.incident?'<p class="rp-red">รอตรวจสอบ · '+esc(reason[p.incident.kind]||'โอนผิด')+'</p>':''}
      ${p.refund==='recorded'?'<p>บันทึกคืนเงินแล้ว</p>':''}
      ${p.approved?'<p>รับเงินแล้ว · '+esc(p.approved.reference)+' · '+when(p.approved.paidAt)+'</p>':''}
      <form>
        <label>เลือกการดำเนินการ<select name="action" required><option value="">เลือก</option>${actions.map(k=>opt(k,labels[k])).join('')}</select></label>
        <div data-fields></div>
        <button class="rp-save" type="submit">บันทึกผล</button>
      </form>
      <details><summary>ประวัติการตัดสินใจ</summary><ul>${history}</ul><div data-refunds></div></details>`;
    main.scrollTop=0;
    const showBank=async()=>{
      const {bank}=await call({code,action:'bank'});
      if(current!==ticket)return;
      $('[data-bank]').textContent=bank?[bank.bank,bank.accountName,bank.accountNameTh,bank.accountNumber,bank.promptPay].filter(Boolean).join(' · '):'ไม่ได้บันทึกบัญชีปลายทาง';
      if(finance()&&p.refund==='recorded'){
        const {refunds}=await call({code,action:'refundHistory'});
        if(current===ticket)$('[data-refunds]').textContent=Object.values(refunds).map(r=>[when(r.date),money(r.amount),r.reference,r.staff].join(' · ')).join('\n');
      }
    };
    showBank().catch(()=>{if(current===ticket)out.textContent='อ่านข้อมูลบัญชีไม่สำเร็จ'});
    const form=$('form'),fields=$('[data-fields]');
    let viewed=false;
    form.elements.action.onchange=e=>{
      const action=e.target.value;
      const transfer=action==='approve'||action==='refund';
      const amounts=`<div class="rp-pair"><label>ยอดตามหลักฐาน (บาท)<input required type="number" step=".01" min=".01" name="amount"></label>
        <label>วันที่และเวลาไทย<input required type="datetime-local" name="time" max="${clock(Date.now())}"></label></div>
        <label>เลขอ้างอิงธนาคาร<input required name="reference" minlength="6" maxlength="90"></label>`;
      fields.innerHTML=(transfer?amounts:'')+
        (action==='approve'?'<label class="rp-check"><input type="checkbox" name="checked" required>ตรวจยอดเข้าจริง บัญชี เวลา และเลขอ้างอิงไม่ซ้ำแล้ว</label>':'')+
        (action==='incident'?'<label>ประเภท<select name="kind">'+opt('late','โอนช้า')+opt('duplicate','โอนซ้ำ')+opt('wrong','โอนผิด')+'</select></label>':'')+
        (action==='reject'?'<label>เหตุผลที่แจ้งลูกค้า<select name="reason" required><option value="">เลือกเหตุผล</option>'+Object.entries(reason).map(([k,v])=>opt(k,v)).join('')+'</select></label><p>ลูกค้ามีเวลา 15 นาทีเพื่อส่งใหม่</p>':
          action?'<label>เหตุผลภายใน<input name="reason" maxlength="300" required></label>':'')+
        (action==='refund'?'<p class="rp-red">บันทึกเฉพาะเงินที่คืนแล้ว ระบบนี้ไม่โอนเงิน</p>':'');
    };
    for(const btn of main.querySelectorAll('[data-slip]'))btn.onclick=async()=>{
      viewed=false;
      const target=$('[data-preview]');target.textContent='กำลังโหลด…';revoke();
      const marker=btn.dataset.slip;target.dataset.selected=marker;
      try{
        const {file,mime}=await call({code,action:'slip',slipId:marker});
        if(ticket!==current||target.dataset.selected!==marker)return;
        const bytes=Uint8Array.from(atob(file),s=>s.charCodeAt(0));
        url=URL.createObjectURL(new Blob([bytes],{type:mime}));
        target.innerHTML='';
        if(mime==='application/pdf'){
          const a=document.createElement('a');a.href=url;a.download=code+'.pdf';a.textContent='ดาวน์โหลด PDF เพื่อตรวจสอบ';
          a.onclick=()=>{if(marker===p.latest)viewed=true};target.append(a);
        }else{
          const img=document.createElement('img');img.alt='หลักฐานการโอน';img.src=url;
          img.onload=()=>{if(marker===p.latest)viewed=true};target.append(img);
        }
      }catch{target.textContent='เปิดสลิปไม่ได้ โปรดตรวจสอบสิทธิ์'}
    };
    form.onsubmit=async e=>{
      e.preventDefault();if(busy||current!==ticket)return;
      const data=Object.fromEntries(new FormData(form)),action=data.action;
      if(action==='approve'&&!viewed){out.textContent='กรุณาเปิดสลิปล่าสุดก่อนอนุมัติ';return}
      if(!confirm(labels[action]+' · '+code+' ?'))return;
      const cmd={code,expected:b.revision,requestId:crypto.randomUUID(),action,reason:data.reason};
      if(data.amount){
        cmd.amount=Number(data.amount);cmd.reference=data.reference;
        cmd[action==='approve'?'paidAt':'refundedAt']=Date.parse(data.time+':00+07:00');
        cmd.checked=!!data.checked;
      }
      if(data.kind)cmd.kind=data.kind;
      busy=true;dlg.querySelector('.rp-grid').inert=true;out.textContent='กำลังบันทึก…';
      try{
        await call(cmd);
        if(current===ticket){render();out.textContent='บันทึกผลแล้ว'}
      }catch(err){
        if(current===ticket)out.textContent=({duplicate:'สลิปหรือเลขอ้างอิงซ้ำ ห้ามอนุมัติซ้ำ',stale:'ข้อมูลเปลี่ยนแล้ว กรุณาเลือกรายการใหม่',
          'verify-transfer':'ตรวจสอบยอด เวลา และเลขอ้างอิงอีกครั้ง','invalid-request':'ข้อมูลไม่ครบหรือไม่ถูกต้อง'})[err.message]||'บันทึกไม่ได้ โปรดตรวจสอบสถานะและสิทธิ์';
      }finally{busy=false;dlg.querySelector('.rp-grid').inert=false}
    };
  }
  dlg.onclick=e=>{
    const btn=e.target.closest('button');if(!btn||busy)return;
    if(btn.hasAttribute('data-close'))dlg.close();
    if(btn.dataset.code)open(btn.dataset.code);
  };
  return {sync,open,reset};
}
