import {bangkokDay} from './agoda-worker/pricing.js';
import {monthNights,validNight} from './agoda-worker/web-schedule.js';
const tabs=[
  ['prices','ราคาห้องพัก','M3 4h9l9 9-8 8-10-10z M8 8h.01'],
  ['webAvailability','ขายบนเว็บไซต์','M2 4h20v16H2z M2 9h20 M6 6.5h.1 M9 6.5h.1 M12 6.5h.1'],
  ['availability','เปิด–ปิดทุกช่องทาง','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
  ['details','ข้อมูลห้องพัก','M3 19V6 M21 19v-7H3 M21 16H3 M6 12V9h5v3 M13 12V8h5a3 3 0 0 1 3 3v1'],
  ['photos','รูปภาพ','M3 3h18v18H3z M3 17l5-5 4 4 4-5 5 5 M8 8h.01'],
  ['payment','บัญชีรับเงิน','M2 9l10-6 10 6H2 M5 12v6 M12 12v6 M19 12v6 M2 21h20']
];
const compactTitles={prices:'ราคา',webAvailability:'เว็บไซต์',availability:'ทุกช่องทาง',details:'ข้อมูลห้อง',photos:'รูปภาพ',payment:'รับเงิน'};
const icon=path=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const field=(name,label,value,attrs='')=>`<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const choice=(value,text,selected)=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(text)}</option>`;

async function resize(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('เลือกไฟล์ JPG, PNG หรือ WebP เท่านั้น');
  let bitmap;
  try{
    bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',0.89).split(',')[1];
  }catch{throw Error('เปิดไฟล์รูปภาพไม่ได้ กรุณาเลือกไฟล์ใหม่');}
  finally{bitmap?.close();}
}

export function openOwner(api){
  if(!api.authorized()||document.getElementById('ownerPanel'))return;
  const dialog=document.createElement('dialog');
  dialog.id='ownerPanel';dialog.lang='th';dialog.setAttribute('aria-labelledby','ownerTitle');
  const rooms=api.rooms.map(r=>r.num).sort(),types=[...new Set(api.rooms.map(r=>r.type))];
  const group=type=>api.rooms.filter(r=>r.type===type).map(r=>r.num);
  const typeOf=n=>api.rooms.find(r=>r.num===n).type;
  let tab='prices',room='201',scope='room',type=typeOf(room),busy=false,dirty=false,version=0;
  const visibleTabs=tabs.filter(([id])=>id==='details'||(api.hotelEditor===true&&(id!=='payment'||api.financeAllowed===true)));
  if(!visibleTabs.some(([id])=>id===tab))tab='details';
  let details={},rates={},initialClosed=[],selected=new Set(),gallery=[];
  let globalClosed={};
  const isWeb=()=>tab==='webAvailability';
  const today=bangkokDay();
  let period='default',month=api.calendarMonth||today.slice(0,7),schedule={};
  let from=month===today.slice(0,7)?today:month+'-01',through=from,mode='close';
  const dated=()=>isWeb()&&period!=='default';
  const modes={close:'ปิดขายห้องที่เลือก',open:'เปิดขายห้องที่เลือก',only:'ขายเฉพาะห้องที่เลือก',reset:'คืนค่าเริ่มต้นให้ห้องที่เลือก'};
  const webCount=()=>[...selected].filter(n=>!globalClosed[n]).length;
  dialog.innerHTML=`<div class="op-shell">
    <header><div class="op-mark">Z2</div><div><small>โรงแรม ซีทู บูทีค</small><h2 id="ownerTitle">จัดการโรงแรม</h2></div>
      <button type="button" data-act="exit" aria-label="ปิด">${icon('M6 6l12 12M18 6L6 18')}</button></header>
    <nav aria-label="เมนูจัดการโรงแรม">${visibleTabs.map(([id,title,path])=>`<button type="button" data-tab="${id}" aria-label="${title}">${icon(path)}<span>${title}</span><span class="op-short">${compactTitles[id]}</span></button>`).join('')}</nav>
    <form><main></main><footer><output role="status" aria-live="polite"></output>
      <button type="button" data-act="reload">โหลดใหม่</button>
      <button class="op-primary" type="submit">บันทึก</button></footer></form></div>`;
  document.body.append(dialog);
  const $=s=>dialog.querySelector(s),main=$('main'),form=$('form'),save=$('[type=submit]');
  const value=n=>form.elements.namedItem(n).value;
  const active=()=>dialog.open && api.authorized();
  const status=(s,error=false)=>{$('output').textContent=s;$('output').classList.toggle('op-error',error);};
  const heading=(name,note)=>`<h3>${name}</h3><p>${note}</p>`;
  const discard=()=>!dirty||confirm('ออกจากหน้านี้โดยไม่บันทึกการเปลี่ยนแปลงหรือไม่');
  function lock(flag){
    busy=flag;
    dialog.querySelector('nav').inert=main.inert=flag;
    save.disabled=flag;
    $('[data-act=reload]').disabled=flag;
  }
  function report(e){
    if(!active())return;
    status(e.code==='functions/aborted'||e.code==='functions/failed-precondition'||(!e.code && /^[ก-๛]/.test(e.message))
      ?e.message:'ทำรายการไม่สำเร็จ โปรดตรวจสอบสิทธิ์และการเชื่อมต่อ',true);
  }
  function chooseRoom(){
    return `<div class="op-selects">${tab==='photos'?`<label>จัดการตาม<select name="scope">
      ${choice('room','รายห้อง',scope)}${choice('type','ทั้งประเภท',scope)}</select></label>`:''}
      ${scope==='type' && tab==='photos'?`<label>ประเภทห้อง<select name="type">${types.map(t=>choice(t,t+' · '+group(t).length+' ห้อง',type)).join('')}</select></label>`:
      `<label>เลือกห้อง<select name="room">${rooms.map(n=>choice(n,n+' · '+typeOf(n),room)).join('')}</select></label>`}</div>`;
  }
  function prices(){
    if(types.some(t=>!rates[t]))throw Error('ยังไม่มีข้อมูลราคาครบทุกประเภท กรุณาเตรียมข้อมูลห้องก่อน');
    main.innerHTML=heading('ราคาต่อคืน','หน่วยเป็นบาท · ราคาวันพิเศษใช้กับวันศุกร์ วันเสาร์ และวันหยุดในปฏิทิน')+
    `<div class="op-rates"><div class="op-rate-head"><span>ประเภทห้อง</span><span>วันธรรมดา</span><span>วันพิเศษ</span></div>
      ${types.map((t,i)=>`<div><strong>${t}<small>${group(t).length} ห้อง</small></strong>
      ${['weekdayPrice','peakPrice'].map((key,j)=>`<input type="number" required min="1" step="1" inputmode="numeric"
      aria-label="${t} ${j?'วันพิเศษ':'วันธรรมดา'}" name="${key}${i}" value="${esc(rates[t][key])}">`).join('')}</div>`).join('')}</div>`;
  }
  function count(){
    $('#opCount').textContent=dated()?`เลือกแล้ว ${selected.size} ห้อง`:isWeb()
      ?`เลือก ${selected.size} ห้อง · เปิดบนเว็บ ${webCount()} จาก ${rooms.length} ห้อง`
      :`เปิดขาย ${selected.size} จาก ${rooms.length} ห้อง`;
    main.querySelectorAll('button[data-room]').forEach(b=>b.setAttribute('aria-pressed',String(selected.has(b.dataset.room))));
  }
  function scheduleControls(){
    const lines=new Map();
    for(const n of rooms)for(const span of schedule.byRoom?.[n]??[]){
      const k=span.from+' – '+span.through+' · '+(span.open?'เปิด':'ปิด');
      if(!lines.has(k))lines.set(k,[]);
      lines.get(k).push(n);
    }
    const all=[...lines].sort(([a],[b])=>a.localeCompare(b));
    const list=all.length?`<details class="op-saved"><summary>ช่วงวันที่ตั้งไว้ (${all.length})</summary>
      ${all.map(([k,ns])=>`<p><b>${esc(k)}</b><br/>${ns.length===rooms.length?'ทุกห้อง':ns.join(', ')}</p>`).join('')}</details>`:'';
    return `<div class="op-period">${[['default','ค่าปกติ'],['range','ช่วงวันที่'],['month','ทั้งเดือน']].map(([id,label])=>
      `<button type="button" data-period="${id}" aria-pressed="${id===period}">${label}</button>`).join('')}</div>
      ${dated()?`<div class="op-dates">${period==='month'
        ?`<label>เดือนที่ต้องการ<input name="webMonth" type="month" placeholder="YYYY-MM" value="${esc(month)}" required></label>`
        :`<label>คืนแรก<input name="webFrom" type="date" value="${esc(from)}" required></label>
          <label>คืนสุดท้าย (รวมคืนนี้)<input name="webThrough" type="date" min="${esc(from)}" value="${esc(through)}" required></label>`}
        <label>การเปลี่ยนแปลง<select name="webMode">${Object.entries(modes).map(([k,v])=>choice(k,v,mode)).join('')}</select></label></div>
        <p class="op-help" id="webModeHelp"></p>`:''}${list}`;
  }
  function modeHelp(){
    $('#webModeHelp').textContent=mode==='only'?'ห้องอื่นทั้งหมดจะปิดขายบนเว็บเฉพาะช่วงนี้':
      mode==='reset'?'ลบข้อยกเว้นในช่วงนี้ เพื่อใช้ค่าปกติของห้องที่เลือก':'เปลี่ยนเฉพาะห้องที่เลือกและคืนที่ระบุ ห้องอื่นคงเดิม';
  }
  function availability(){
    main.innerHTML=(isWeb()
      ?heading('ขายบนเว็บไซต์','เปลี่ยนเฉพาะการจองใหม่บนเว็บ ไม่กระทบหน้าเคาน์เตอร์ Agoda หรือการจองเดิม')+scheduleControls()
      :heading('เปิด–ปิดทุกช่องทาง','ห้องที่ปิดจะจองใหม่ไม่ได้ทั้งหน้าเคาน์เตอร์และเว็บไซต์ และระบบจะไม่จัดห้องนี้ให้ Agoda อัตโนมัติ ต้องจัดการยอดบน Agoda เอง'))+
    `<div class="op-tools"><strong id="opCount"></strong><button type="button" data-act="all">${dated()?'เลือกทุกห้อง':'เปิดทุกห้อง'}</button>
    <button type="button" data-act="only">${dated()?'ล้างตัวเลือก':'ขายเฉพาะห้องที่เลือก'}</button></div>
    ${isWeb()?`<p class="op-help">${dated()?'สีเขียวคือห้องที่จะแก้ไข':'สีเขียวคือห้องที่เปิดขายตามปกติ ช่วงวันที่ตั้งไว้มีผลก่อนค่าปกติ'} · × ปิดทุกช่องทาง</p>`:''}
    ${[1,2,3,4,5,6].map(i=>`<section class="op-zone"><small>กลุ่มห้อง ${i}00</small><div>
    ${rooms.filter(r=>r.startsWith(i)).map(n=>`<button type="button" data-room="${n}"${isWeb()&&globalClosed[n]?' class="op-blocked" aria-label="'+n+' ปิดทุกช่องทาง"':''}>${n}</button>`).join('')}</div></section>`).join('')}`;
    if(dated())modeHelp();
    count();
  }
  function roomDetails(){
    const d=details[room]||{},desc=d.description??{};
    main.innerHTML=heading('รายละเอียดห้องพัก','ข้อความทั้งสองภาษาจะแสดงตามภาษาที่ลูกค้าเลือก')+chooseRoom()+
    `<label>คำอธิบายภาษาไทย<textarea name="th" maxlength="2000" rows="4" lang="th">${esc(typeof desc==='string'?desc:desc.th)}</textarea></label>
    <label>คำอธิบายภาษาอังกฤษ<textarea name="en" lang="en" maxlength="2000" rows="4">${esc(desc.en)}</textarea></label>
    <label class="op-toggle"><input type="checkbox" name="bathtub" ${d.bathtub?'checked':''}>มีอ่างอาบน้ำ</label>`;
  }
  function payment(data){
    main.innerHTML=heading('บัญชีรับเงิน','ข้อมูลนี้เปิดให้ลูกค้าดูได้ โปรดตรวจสอบเลขบัญชีก่อนบันทึก')+
      field('bank','ธนาคาร',data.bank,'required maxlength="100"')+field('accountName','ชื่อบัญชี (หลัก)',data.accountName,'required maxlength="150"')+
      field('accountNameTh','ชื่อบัญชีภาษาไทย (ถ้ามี)',data.accountNameTh,'maxlength="150"')+
      field('accountNumber','เลขบัญชี',data.accountNumber,'required inputmode="numeric" pattern="[0-9]{6,20}" title="ตัวเลข 6 ถึง 20 หลัก"')+
      field('promptPay','พร้อมเพย์ (ไม่บังคับ)',data.promptPay,'inputmode="numeric" pattern="0[0-9]{9}|[0-9]{13}|[0-9]{15}" title="เบอร์โทรศัพท์ เลขประจำตัว หรือเลขกระเป๋าเงิน"')+
      '<p>ใส่เฉพาะตัวเลข ไม่ต้องใส่ขีดหรือเว้นวรรค</p>';
  }
  const targets=()=>scope==='type'?group(type):[room];
  const ids=n=>Object.values(details[n]?.photos??{});
  function photos(){
    const ns=targets(),lists=ns.map(ids);
    gallery=lists[0].filter(p=>lists.every(list=>list.some(x=>x.id===p.id)));
    main.innerHTML=heading('รูปภาพห้องพัก','รูปภาพและการแก้ไขจะบันทึกทันที · รองรับ JPG, PNG และ WebP')+chooseRoom()+
      (scope==='type'?`<p class="op-info">จัดการรูปที่ใช้ร่วมกันทั้ง ${ns.length} ห้อง รูปเฉพาะห้องจะยังคงอยู่</p>`:'')+
      `<label class="op-upload">${icon('M12 16V3M6 9l6-6 6 6M3 15v5h18v-5')} เพิ่มรูปภาพ
      <input type="file" name="images" accept="image/png,image/jpeg,image/webp" multiple></label>
      <div class="op-gallery">${gallery.map((p,i)=>{
        const cover=ns.every(n=>details[n]?.coverId===p.id);
        return `<figure><img src="${esc(p.url)}" alt="รูปที่ ${i+1}"><figcaption>
        <button type="button" data-photo="cover" data-i="${i}" class="${cover?'op-current':''}" ${cover?'disabled':''}>${cover?'★ รูปปก':'ตั้งเป็นปก'}</button>
        <button type="button" data-photo="left" data-i="${i}" aria-label="เลื่อนขึ้น" ${i?'':'disabled'}>←</button>
        <button type="button" data-photo="right" data-i="${i}" aria-label="เลื่อนลง" ${i===gallery.length-1?'disabled':''}>→</button>
        <button type="button" data-photo="remove" data-i="${i}" class="op-delete">ลบ</button></figcaption></figure>`;
      }).join('')}</div>`+(gallery.length?'':'<p class="op-empty">ยังไม่มีรูปภาพสำหรับรายการนี้</p>');
  }
  async function load(message=''){
    const ticket=++version;lock(true);dirty=false;
    main.innerHTML='<p>กำลังโหลดข้อมูล…</p>';status('');
    dialog.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-current',b.dataset.tab===tab?'page':'false'));
    save.hidden=tab==='photos';
    let ok=false;
    try{
      const path=({prices:'roomTypes',availability:'closedRooms',webAvailability:'webClosedRooms',details:'roomDetails',photos:'roomDetails',payment:'settings/payment'})[tab];
      const [value,closed,overrides]=await Promise.all([api.read(path),isWeb()?api.read('closedRooms'):null,isWeb()?api.read('webRoomSchedule'):null]);
      const data=value||{};
      if(!active()||version!==ticket)return;
      if(tab==='prices'){rates=data;prices();}
      if(tab==='availability'||isWeb()){
        globalClosed=closed||{};
        schedule=overrides||{};
        initialClosed=Object.keys(data).filter(n=>data[n]===true).sort();
        selected=dated()?new Set():new Set(rooms.filter(n=>!initialClosed.includes(n)));
        availability();
      }
      if(tab==='payment')payment(data);
      if(tab==='details'||tab==='photos'){details=data;tab==='details'?roomDetails():photos();}
      status(message);ok=true;main.scrollTop=0;
    }catch(e){main.innerHTML='<p>ไม่สามารถโหลดข้อมูลได้</p>';report(e);}
    finally{if(ticket===version){lock(false);save.disabled=!ok;}}
  }
  async function perform(fn){
    if(busy||!active())return;
    lock(true);status('กำลังบันทึก…');
    try{
      const msg=await fn();
      if(active())await load(msg||'บันทึกแล้ว');
    }catch(e){lock(false);report(e);}
  }
  async function photoChange(cmd){
    const result=await api.room({...cmd,...(scope==='type'?{type}:{room})});
    return result.cleanupPending?'นำรูปออกแล้ว แต่ยังลบไฟล์ต้นฉบับไม่ได้':null;
  }
  dialog.oncancel=e=>{if(!discard())e.preventDefault();};
  dialog.onclose=()=>{version++;dialog.remove();};
  dialog.onclick=e=>{
    const b=e.target.closest('button');
    if(!b||!active())return;
    const {tab:next,act,room:n,photo,i}=b.dataset;
    if(next&&!visibleTabs.some(([id])=>next===id))return;
    if(act==='exit'){if(discard())dialog.close();return;}
    if(busy)return;
    if(isWeb()&&b.dataset.period&&period!==b.dataset.period&&discard()){
      period=b.dataset.period;load();return;
    }
    if(next && next!==tab && discard()){tab=next;load();return;}
    if(act==='reload'&&discard()){load();return;}
    if(n||act==='all'||act==='only'){
      if(n)selected.has(n)?selected.delete(n):selected.add(n);
      else selected=new Set(act==='all'?rooms:[]);
      dirty=true;count();status(act==='only'&&!dated()?'เลือกห้องที่จะเปิดขาย แล้วกดบันทึก':'ยังไม่ได้บันทึก');
    }
    if(photo){
      const index=Number(i),id=gallery[index].id;
      if(photo==='remove'&&!confirm(`ลบรูปนี้จาก ${targets().length} ห้องหรือไม่`))return;
      if(photo==='left'||photo==='right'){
        const order=gallery.map(p=>p.id),to=index+(photo==='left'?-1:1);
        [order[index],order[to]]=[order[to],order[index]];
        perform(()=>photoChange({action:'order',order}));
      }else perform(()=>photoChange({action:photo,id}));
    }
  };
  form.oninput=e=>{
    if(['scope','type','room','images'].includes(e.target.name))return;
    dirty=true;status('ยังไม่ได้บันทึก');
  };
  form.onchange=e=>{
    const el=e.target;
    if(dated()){
      if(el.name==='webMonth')month=el.value;
      if(el.name==='webMode'){mode=el.value;modeHelp();}
      if(el.name==='webFrom'){
        from=el.value;form.elements.webThrough.min=from;
        if(through<from)form.elements.webThrough.value=through=from;
      }
      if(el.name==='webThrough')through=el.value;
    }
    if(el.name==='images'){
      const files=[...el.files];if(!files.length)return;
      perform(async()=>{
        let done=0;
        for(const f of files){
          status(`กำลังเพิ่มรูป ${done+1} จาก ${files.length}`);
          try{
            const image=await resize(f);
            if(!active())return;
            await photoChange({action:'upload',image});done++;
          }catch(err){
            if(done)return `เพิ่มแล้ว ${done} รูป รูปถัดไปไม่สำเร็จ`;
            el.value='';
            throw err;
          }
        }
        return `เพิ่มแล้ว ${done} รูป`;
      });
    }else if(['scope','type','room'].includes(el.name)){
      if(!discard()){el.value=room;return;}
      if(el.name==='room'){room=el.value;type=typeOf(room);}
      if(el.name==='type'){type=el.value;room=group(type)[0];}
      if(el.name==='scope')scope=el.value;
      tab==='photos'?photos():roomDetails();dirty=false;status('');
    }
  };
  form.onsubmit=e=>{
    e.preventDefault();if(!active()||busy||tab==='photos')return;
    let change;
    if(dated()){
      if(!selected.size)return status('กรุณาเลือกห้องที่ต้องการแก้ไข',true);
      let nights;
      try{nights=period==='month'?monthNights(value('webMonth')):{from:value('webFrom'),through:value('webThrough')}}
      catch{return status('กรุณาตรวจสอบเดือน',true)}
      if(!validNight(nights.from)||!validNight(nights.through)||nights.from>nights.through)return status('กรุณาตรวจสอบช่วงวันที่',true);
      change={...nights,mode,selected:[...selected],expectedRevision:schedule.revision??0};
      const note=mode==='only'?'\nห้องอื่นทั้งหมดจะปิดขายบนเว็บไซต์ในช่วงนี้':'';
      if(!confirm(`${modes[mode]} · ${selected.size} ห้อง\n${nights.from} – ${nights.through} (รวมคืนสุดท้าย)${note}\nยืนยันหรือไม่`))return;
    }else if(isWeb()&&!confirm(`ค่าปกติบนเว็บไซต์ เปิด ${webCount()} จาก ${rooms.length} ห้อง\nช่วงวันที่ตั้งไว้ยังคงเดิม ยืนยันหรือไม่`))return;
    if(tab==='availability'&&!confirm(`เปลี่ยนทุกช่องทางในปฏิทิน เปิด ${selected.size} ห้อง ปิด ${rooms.length-selected.size} ห้อง ยืนยันหรือไม่`))return;
    if(tab==='payment'&&!confirm('ยืนยันข้อมูลบัญชีที่จะให้ลูกค้าใช้โอนเงินหรือไม่'))return;
    perform(async()=>{
      if(tab==='prices'){
        const changes={};
        types.forEach((t,i)=>['weekdayPrice','peakPrice'].forEach(k=>{
          const n=Number(value(k+i));
          if(n!==rates[t][k])changes['roomTypes/'+t+'/'+k]=n;
        }));
        if(Object.keys(changes).length)await api.write(changes);
      }
      if(tab==='details')await api.room({action:'details',room,bathtub:form.elements.bathtub.checked,
        description:{th:value('th'),en:value('en')},expected:details[room]?.updatedAt??0});
      if(change)await api.webSchedule(change);
      else if(tab==='availability'||isWeb())await api[tab]([...selected],initialClosed);
      if(tab==='payment'){
        const data=Object.fromEntries(['bank','accountName','accountNameTh','accountNumber','promptPay'].map(k=>[k,value(k).trim()]));
        if(!data.promptPay)delete data.promptPay;
        if(!data.accountNameTh)delete data.accountNameTh;
        await api.write({'settings/payment':data});
      }
    });
  };
  dialog.showModal();load();
}
