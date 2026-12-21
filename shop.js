/* หน้าร้าน: ลงทะเบียนเครื่อง · เปิดร้าน · ขาย · ปิดร้าน (ทำงานต่อได้แม้เน็ตหลุด) */
(function () {
  'use strict';
  const { LS, api, NetError, esc, baht, num, ymd, thaiDate, thaiClock, weekday, toast, alertErr, beep } = Coop;
  const $ = id => document.getElementById(id);
  const CUST = ['ครู', 'อาหารกลางวัน', 'ชุมชน', 'ทั่วไป'];

  let dev = LS.get('device', null);            // { token, id, name }
  let data = LS.get('shop', null);             // ข้อมูลล่าสุดจาก shopInit
  let queue = LS.get('queue', []);             // งานรอส่ง [{kind, body}]
  let day = LS.get('day', null);               // { date, sellers, treasurer, closed, closeInfo }
  let localSales = LS.get('localSales', {});   // { 'yyyy-mm-dd': [{id,total}] }
  let training = LS.get('training', false);
  const TRAIN_REMIND_MS = 20 * 60000;
  let trainAck = 0, trainAsking = false;
  let skewMs = Number(LS.get('skew', 0)) || 0;   // นาฬิกามือถือคลาดจากเซิร์ฟเวอร์ (มิลลิวินาที) · จำไว้ใช้ตอนเน็ตหลุด
  const srvNow = () => Date.now() + skewMs;        // เวลาตามเซิร์ฟเวอร์ ใช้ลงเวลาบิล
  let cart = [];                               // { key, code, pack, qty, price, name, unit }
  let cust = { type: null, memberId: '', memberName: '' };
  let byKey = new Map(), members = new Map();

  /* ---------------- เริ่มต้น ---------------- */
  Coop.registerSW();
  setInterval(tick, 1000); tick();
  window.addEventListener('online', () => { setStatus(); flush(); pollShop(); });
  window.addEventListener('offline', setStatus);
  setInterval(() => { if (queue.length) flush(); }, 15000);   // บิลค้าง: ลองส่งใหม่ทุก 15 วินาที
  setInterval(pollShop, 60000);                                // เช็กเน็ต + เวลาเปิดร้านทุก 1 นาที
  setInterval(netNag, 30000);


  function start() {
    if (!dev) return show('scrPair');
    if (data) { indexData(); route(); }
    else { $('loadingMsg').textContent = 'กำลังโหลดข้อมูล…'; show('scrLoading'); }
    refresh();
    flush();
  }

  async function refresh() {
    try {
      const t0 = Date.now();
      const r = await api('shopInit', { device: dev.token });
      skewMs = r.serverTime - (t0 + Date.now()) / 2; LS.set('skew', skewMs);
      netResult(true);
      delete r.ok;
      data = r;
      if (dev.expires !== (r.deviceExpires || '')) { dev.expires = r.deviceExpires || ''; LS.set('device', dev); }
      if (!LS.set('shop', data)) {   // พื้นที่เครื่องเต็ม: เก็บแบบไม่มีรูปสมาชิก → ไม่มีรูปสินค้า
        const lite = Object.assign({}, data, { members: data.members.map(m => Object.assign({}, m, { photo: '' })) });
        if (!LS.set('shop', lite)) LS.set('shop', Object.assign({}, lite, { products: data.products.map(p => Object.assign({}, p, { photo: '' })) }));
      }
      indexData();
      // ถ้าเครื่องนี้ไม่มีสถานะวันนี้ แต่เซิร์ฟเวอร์ปิดร้านไปแล้ว ให้ตามเซิร์ฟเวอร์
      if (r.today && (!day || day.date !== r.today.date) && r.today.status !== 'เปิด') {
        day = { date: r.today.date, sellers: r.today.sellers, treasurer: r.today.treasurer, closed: true, closeInfo: { salesTotal: num(r.today.salesTotal), cash: num(r.today.cash), diff: num(r.today.diff) } };
        LS.set('day', day);
      }
      route();
    } catch (e) {
      if (e instanceof NetError) netResult(false);
      if (handleDeviceError(e)) return;
      if (!data) { $('loadingMsg').innerHTML = 'โหลดข้อมูลไม่ได้: ' + esc(e.message) + '<br><button class="btn" onclick="location.reload()">ลองใหม่</button>'; show('scrLoading'); }
    }
    setStatus();
  }

  function indexData() {
    $('shopName').textContent = (data.settings && data.settings.schoolName) ? 'สหกรณ์ ' + data.settings.schoolName : 'สหกรณ์โรงเรียน';
    byKey = new Map();
    data.products.forEach(p => {
      byKey.set(String(p.code).toUpperCase(), { p, pack: false });
      if (p.barcode) byKey.set(String(p.barcode).toUpperCase(), { p, pack: false });
      if (p.packSize > 1) byKey.set((p.code + '.L').toUpperCase(), { p, pack: true });
    });
    members = new Map(data.members.map(m => [String(m.id), m]));
  }

  function route() {
    const today = ymd(now());
    stopCam();
    if (!data) return;
    if (day && day.date === today && day.closed) return showClosed();
    if (day && day.date === today) return show('scrSell');
    showOpen();
  }

  function show(id) {
    ['scrPair', 'scrLoading', 'scrOpen', 'scrSell', 'scrClosed'].forEach(s => $(s).classList.toggle('hidden', s !== id));
    $('saveBar').classList.toggle('hidden', id !== 'scrSell');
    if (id === 'scrSell') { renderCart(); renderCust(); }
  }

  const now = () => new Date(srvNow());

  function tick() {
    $('clock').textContent = thaiClock(new Date());
    const off = Math.abs(skewMs) > 5 * 60000;
    $('skewBanner').classList.toggle('hidden', !off);
    if (off) $('skewBanner').textContent = '⚠️ นาฬิกามือถือเครื่องนี้คลาดจากเวลาจริง ' + Math.round(Math.abs(skewMs) / 60000) + ' นาที ให้ตั้งเวลาอัตโนมัติในการตั้งค่ามือถือ';
    $('trainBanner').classList.toggle('hidden', !training);
    document.body.classList.toggle('training', training);
    if (training && Date.now() - trainAck >= TRAIN_REMIND_MS && !Swal.isVisible() && !trainAsking) trainRemind();
    updateHours();
  }

  /* ---------------- เวลาเปิดร้าน (ครูตั้งในหน้าครู) ---------------- */
  // เวลาไทยตามนาฬิกาเซิร์ฟเวอร์ → 'YYYY-MM-DD HH:mm'
  function bkk() { return new Date(Date.now() + skewMs).toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 16); }
  // คืนข้อความเหตุผลถ้าร้านปิด ('' = เปิดอยู่/ไม่ทราบ)
  function closedReason() {
    const st = data && data.shop;
    if (!st) return '';
    const now = bkk();
    if (!st.open) return st.reason + (st.next ? ' · เปิดครั้งถัดไป ' + st.next : '');
    if (st.until && now >= st.until) return 'หมดเวลาเปิดพิเศษ ' + st.until.slice(11);
    if (!st.until && st.closes && now.slice(11) >= st.closes) return 'เลยเวลาปิด ' + st.closes;
    return '';
  }
  function minsToClose() {
    const st = data && data.shop;
    if (!st || !st.open || !st.closes) return Infinity;
    const [h, m] = st.closes.split(':').map(Number), [nh, nm] = bkk().slice(11).split(':').map(Number);
    return (h * 60 + m) - (nh * 60 + nm);
  }
  var lastHoursKey = '';
  function updateHours() {
    const hb = $('hoursBanner'), tb = $('tempBanner');
    if (tb) {
      tb.classList.toggle('hidden', !(dev && dev.expires));
      if (dev && dev.expires) tb.textContent = '📱 เครื่องชั่วคราว (' + (dev.name || '').replace(/^ชั่วคราว: /, '') + ') ใช้ได้ถึง ' + dev.expires.slice(11, 16) + ' น. วันนี้เท่านั้น';
    }
    if (!hb || !data) return;
    const why = training ? '' : closedReason(), left = training ? Infinity : minsToClose();
    const selling = !$('scrSell').classList.contains('hidden'), opening = !$('scrOpen').classList.contains('hidden');
    let html = '', cls = '';
    if (why && (selling || opening)) { html = '🔒 <b>ร้านปิด</b> · ' + esc(why) + (selling ? '<br><small>ขายเพิ่มไม่ได้ · ปิดร้านและนับเงินได้ตามปกติ (☰ เมนู → ปิดร้าน)</small>' : ''); cls = 'red'; }
    else if (left <= 10 && left > 0 && selling) { html = '⏰ อีก <b>' + left + ' นาที</b> ร้านปิด (' + esc(data.shop.closes) + ' น.) เตรียมนับเงินปิดร้าน'; cls = 'yellow'; }
    hb.className = 'banner ' + cls + (html ? '' : ' hidden');
    if (hb.innerHTML !== html) hb.innerHTML = html;
    const key = why + '|' + queue.length + '|' + netBad;
    if (key !== lastHoursKey) { lastHoursKey = key; if (selling) updateSave(); if (opening) updateOpenBtn(); }
  }
  // ครูแก้ราคา/สินค้าระหว่างวัน → โหลดรายการสินค้าใหม่เอง (ไม่ปิดกล้อง ไม่ล้างตะกร้า) และปรับราคาในตะกร้าให้ตรง
  var syncing = false;
  async function syncProducts() {
    if (syncing || !dev) return;
    syncing = true;
    try {
      const r = await api('shopInit', { device: dev.token });
      delete r.ok;
      const oldPrice = new Map(data.products.map(p => [p.code, p.price + '|' + p.packPrice]));
      Object.assign(data, { products: r.products, members: r.members, settings: r.settings, officers: r.officers, roster: r.roster, prodVer: r.prodVer });
      LS.set('shop', data);
      indexData();
      let changed = 0;
      cart.forEach(c => { const p = data.products.find(x => x.code === c.code); if (!p) return; const np = c.pack ? p.packPrice : p.price; if (np !== c.price) { c.price = np; changed++; } c.name = p.name; });
      if (cart.length) renderCart();
      const priceMoved = r.products.some(p => oldPrice.has(p.code) && oldPrice.get(p.code) !== p.price + '|' + p.packPrice);
      if (!Swal.isVisible()) toast(changed ? '💲 ราคาสินค้าเปลี่ยน · ปรับราคาในตะกร้าแล้ว ' + changed + ' รายการ' : priceMoved ? '💲 ราคาสินค้าอัปเดตแล้ว' : 'รายการสินค้าอัปเดตแล้ว', changed ? 'warning' : 'info');
    } catch (e) { /* ลองใหม่รอบถัดไป */ }
    finally { syncing = false; }
  }
  // ถามเซิร์ฟเวอร์: เน็ตใช้ได้ไหม + ร้านเปิดไหม (แทน ping)
  var polling = null;
  function pollShop() {
    if (!dev) return Promise.resolve();
    if (polling) return polling;
    if (!navigator.onLine) { netResult(false); return Promise.resolve(); }
    polling = (async () => {
      try {
        const t0 = Date.now();
        const r = await Promise.race([api('shopStatus', { device: dev.token }), new Promise((_, rj) => setTimeout(() => rj(new NetError('timeout')), 15000))]);
        skewMs = r.serverTime - (t0 + Date.now()) / 2; LS.set('skew', skewMs);
        if (data) { data.shop = r.shop; LS.set('shop', data); }
        if (data && r.prodVer && data.prodVer && r.prodVer !== data.prodVer) syncProducts();
        if (dev.expires !== (r.deviceExpires || '')) { dev.expires = r.deviceExpires || ''; LS.set('device', dev); }
        netResult(true);
      } catch (e) {
        if (e instanceof NetError) netResult(false);
        else if (!handleDeviceError(e)) netResult(true);
      } finally { polling = null; updateHours(); }
    })();
    return polling;
  }
  // หน้าต่าง "กำลังส่ง…" ปิดไม่ได้จนกว่างานเสร็จ (สูงสุด 30 วินาที)
  async function busy(title, fn) {
    Swal.fire({ title, html: '<span class="small muted">รอสักครู่ อย่าปิดหน้านี้</span>', allowOutsideClick: false, allowEscapeKey: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
    try { return await Promise.race([fn(), new Promise(r => setTimeout(r, 30000))]); }
    finally { if (Swal.isLoading()) Swal.close(); }
  }
  // พร้อมขายจริงไหม: ส่งบิลค้างให้หมด + มีเน็ต
  function online() { return navigator.onLine && !netBad; }
  async function ensureReady() {
    if (!queue.length && online()) return true;
    await busy(queue.length ? 'กำลังส่งบิลที่ค้าง…' : 'กำลังเช็กอินเทอร์เน็ต…', async () => { if (queue.length) await flush(); if (!queue.length) await pollShop(); });
    return !queue.length && online();
  }
  function blockedReason() {
    if (training) return '';
    const why = closedReason();
    if (why) return 'ร้านปิด';
    if (queue.length) return 'รอส่งบิลค้าง ' + queue.length;
    if (!online()) return 'ไม่มีเน็ต';
    return '';
  }

  // โหมดฝึก: เตือนทันทีที่เปิดแอป และทุก 20 นาที ต้องกดรับทราบ
  async function trainRemind() {
    trainAsking = true;
    const r = await Swal.fire({
      icon: 'warning', title: '🎓 นี่คือโหมดฝึกขาย',
      html: 'บิลที่กดบันทึก <b>จะไม่เข้าระบบ</b> สต็อกไม่ลด ยอดขายไม่นับ<br><br>ถ้ากำลัง<b>ขายของจริง</b> ให้กด "ปิดโหมดฝึก" ทันที',
      showCancelButton: true, confirmButtonText: 'รับทราบ ฝึกต่อ', cancelButtonText: '🛒 ปิดโหมดฝึก ขายจริง',
      confirmButtonColor: '#ef6c00', cancelButtonColor: '#2e7d32', allowOutsideClick: false, allowEscapeKey: false,
    });
    trainAsking = false; trainAck = Date.now();
    if (!r.isConfirmed) { training = false; LS.set('training', false); tick(); toast('ปิดโหมดฝึกแล้ว บิลต่อจากนี้เข้าระบบจริง', 'success'); }
  }

  /* ---------------- สถานะอินเทอร์เน็ต ----------------
     navigator.onLine บอกแค่ว่าต่อ Wi-Fi อยู่ ไม่ได้บอกว่ามีเน็ตจริง จึงเช็กด้วยการติดต่อเซิร์ฟเวอร์จริง (ping) ทุก 1 นาที */
  var netBad = false, badSince = 0, lastOk = 0, lastNag = 0, pinging = false;
  function netResult(ok) {
    const was = netBad;
    if (ok) { lastOk = Date.now(); netBad = false; badSince = 0; }
    else { if (!netBad) badSince = Date.now(); netBad = true; }
    if (was && !netBad) toast(queue.length ? 'เน็ตกลับมาแล้ว กำลังส่งบิลที่ค้าง' : 'เน็ตกลับมาแล้ว ✅', 'success');
    setStatus();
  }
  async function ping() {
    if (pinging || !dev) return;
    if (!navigator.onLine) return netResult(false);
    pinging = true;
    try { await Promise.race([api('ping'), new Promise((_, rj) => setTimeout(() => rj(new NetError('timeout')), 15000))]); netResult(true); }
    catch (e) { netResult(!(e instanceof NetError)); }
    finally { pinging = false; }
  }
  const mins = ms => Math.max(1, Math.round(ms / 60000));
  function setStatus() {
    const el = $('status'), n = queue.length, bad = !navigator.onLine || netBad;
    el.className = 'pill';
    if (bad) { el.textContent = '🔴 ไม่มีเน็ต' + (n ? ' · ค้าง ' + n : ''); el.classList.add('bad'); }
    else if (n) { el.textContent = '🟡 กำลังส่ง ' + n; el.classList.add('warn'); }
    else el.textContent = lastOk ? '🟢 ออนไลน์' : 'ออนไลน์';
    el.title = lastOk ? 'ติดต่อเซิร์ฟเวอร์ได้ล่าสุด ' + new Date(lastOk).toLocaleTimeString('th-TH') : '';
    const nb = $('netBanner');
    if (nb) {
      nb.classList.toggle('hidden', !bad);
      if (bad) nb.innerHTML = `⚠️ ${navigator.onLine ? 'ต่อ Wi-Fi อยู่ แต่<b>ไม่มีอินเทอร์เน็ต</b>' : '<b>ไม่ได้ต่ออินเทอร์เน็ต</b>'}${badSince ? ' (' + mins(Date.now() - badSince) + ' นาที)' : ''}<br>
        <small><b>หยุดขายไว้ก่อน</b> จนกว่าเน็ตจะกลับมา${n ? ` · บิลค้างในเครื่องนี้ <b>${n} รายการ</b> (ไม่หาย) จะส่งเองเมื่อเน็ตกลับมา · <b>ห้ามล้างข้อมูลเบราว์เซอร์</b>` : ''}</small>`;
    }
  }
  // ไม่มีเน็ตนานเกิน 10 นาทีและมีบิลค้าง: เด้งเตือนทุก 15 นาที
  async function netNag() {
    const bad = !navigator.onLine || netBad;
    if (!bad || !queue.length || !badSince || Date.now() - badSince < 10 * 60000 || Date.now() - lastNag < 15 * 60000 || Swal.isVisible()) return;
    lastNag = Date.now();
    const r = await Swal.fire({ icon: 'warning', title: 'ส่งข้อมูลไม่ได้ ' + mins(Date.now() - badSince) + ' นาทีแล้ว',
      html: `มีบิลค้างในเครื่องนี้ <b>${queue.length} รายการ</b><br><br>• บิลยังไม่หาย แต่<b>หยุดขายไว้ก่อน</b><br>• ลองเปลี่ยน Wi-Fi หรือเปิดฮอตสปอตจากมือถือครู<br>• <b>แจ้งครู</b> และอย่าล้างข้อมูลเบราว์เซอร์`,
      showCancelButton: true, confirmButtonText: '🔄 ลองส่งอีกครั้ง', cancelButtonText: 'รับทราบ', confirmButtonColor: '#2e7d32', allowOutsideClick: false });
    if (r.isConfirmed) { await flush(); if (queue.length) toast('ยังส่งไม่ได้', 'warning'); }
  }

  /* ---------------- ลงทะเบียนเครื่อง ---------------- */
  async function doPair(code) {
    show('scrPair');
    code = String(code).trim();
    const duty = /^\d{6}$/.test(code);   // รหัสเวร 6 หลัก = เครื่องชั่วคราวใช้ได้วันนี้
    let name = '';
    if (duty) {
      const r = await Swal.fire({ title: 'เครื่องชั่วคราว (ใช้ได้เฉพาะวันนี้)', input: 'text', inputLabel: 'นี่คือเครื่องของใคร', inputPlaceholder: 'เช่น มือถือแม่ ด.ช.สมชาย', showCancelButton: true, confirmButtonText: 'ลงทะเบียน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
        inputValidator: v => (String(v || '').trim().length < 2 ? 'พิมพ์ชื่อเจ้าของเครื่อง' : undefined) });
      if (!r.isConfirmed) return;
      name = String(r.value).trim();
    }
    $('pairMsg').textContent = 'กำลังลงทะเบียน…';
    try {
      const r = duty ? await api('pairDuty', { code, name }) : await api('pair', { code });
      dev = { token: r.token, id: r.deviceId, name: r.deviceName, expires: r.expires || '' };
      LS.set('device', dev);
      toast('ลงทะเบียนเครื่องแล้ว: ' + r.deviceName + (r.expires ? ' (ใช้ได้ถึงสิ้นวันนี้)' : ''));
      data = null; start();
    } catch (e) {
      $('pairMsg').textContent = 'ลงทะเบียนไม่สำเร็จ: ' + (e instanceof NetError ? 'ไม่มีอินเทอร์เน็ต' : e.message);
    }
  }
  $('btnPairCode').onclick = () => { const c = $('pairCode').value.trim(); if (c) doPair(c); };
  $('btnPairScan').onclick = () => startCam('pairReader', text => {
    const m = String(text).match(/pair=([A-Za-z0-9]+)/);
    stopCam();
    doPair(m ? m[1] : text);
  });

  function handleDeviceError(e) {
    if (e && (e.code === 'DEVICE_NOT_PAIRED' || e.code === 'DEVICE_REVOKED' || e.code === 'DEVICE_EXPIRED')) {
      dev = null; LS.del('device');
      show('scrPair');
      $('pairMsg').textContent = e.code === 'DEVICE_EXPIRED' ? 'เครื่องชั่วคราวหมดอายุแล้ว (ใช้ได้เฉพาะวันที่ลงทะเบียน) ใส่รหัสเวรของวันนี้เพื่อใช้ต่อ'
        : e.code === 'DEVICE_REVOKED' ? 'ครูยกเลิกการใช้งานเครื่องนี้แล้ว ต้องลงทะเบียนใหม่' : 'เครื่องนี้ต้องลงทะเบียนใหม่ ให้ครูสร้าง QR ลงทะเบียน หรือใส่รหัสเวร 6 หลัก';
      return true;
    }
    return false;
  }

  /* ---------------- เปิดร้าน ---------------- */
  let pickSellers = [], rosterIds = [], extraIds = [];
  function showOpen() {
    show('scrOpen');
    $('openDate').textContent = thaiDate(now(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const r = (data.roster || []).find(x => Number(x.weekday) === weekday(now()));
    rosterIds = r ? String(r.memberIds).split(',').filter(Boolean) : [];
    pickSellers = []; extraIds = [];   // ให้นักเรียนติ๊กเองว่าใครมาจริง
    renderSellerChips();
    pollShop();
    const sel = $('selTreasurer');
    const offs = data.officers || [];
    sel.innerHTML = '<option value="">— เลือก —</option>' + offs.map(o => `<option value="${esc(o.name)}">${esc(o.name)} (${esc(o.position)})</option>`).join('');
    const t = offs.find(o => /เหรัญญิก/.test(o.position));
    if (t) sel.value = t.name;
    const tn = data.settings && data.settings.teacherName;
    $('teacherLine').textContent = tn ? 'ครูผู้ดูแลสหกรณ์: ' + tn : 'ยังไม่ได้ตั้งชื่อครูผู้ดูแลในหน้าครู';
  }
  const sellerName = id => (members.get(id) || (data.officers || []).find(o => o.memberId === id) || { name: id }).name;
  function renderSellerChips() {
    const chip = id => `<button class="chip ${pickSellers.includes(id) ? 'on' : ''}" data-id="${esc(id)}">${pickSellers.includes(id) ? '✅' : '⬜'} ${esc(sellerName(id))}</button>`;
    const others = [...new Set((data.officers || []).map(o => o.memberId).concat(extraIds))].filter(id => !rosterIds.includes(id));
    $('sellerChips').innerHTML = rosterIds.map(chip).join('') || '<span class="muted small">วันนี้ไม่มีเวรในตาราง ให้เลือกจากรายชื่อด้านล่าง หรือเพิ่มด้วยเลขที่สมาชิก</span>';
    $('otherChips').innerHTML = others.map(chip).join('') || '<span class="muted small">—</span>';
    $('pickCount').textContent = pickSellers.length ? 'เลือกแล้ว ' + pickSellers.length + ' คน' : 'ยังไม่ได้ติ๊ก';
    document.querySelectorAll('#sellerChips .chip, #otherChips .chip').forEach(b => b.onclick = () => {
      const id = b.dataset.id;
      pickSellers = pickSellers.includes(id) ? pickSellers.filter(x => x !== id) : pickSellers.concat(id);
      renderSellerChips();
    });
  }
  $('btnAddSeller').onclick = () => {
    const id = $('addSeller').value.trim();
    if (!members.has(id)) return toast('ไม่พบเลขที่สมาชิก ' + id, 'error');
    if (!pickSellers.includes(id)) pickSellers.push(id);
    if (!rosterIds.includes(id) && !extraIds.includes(id)) extraIds.push(id);
    $('addSeller').value = '';
    renderSellerChips();
  };
  function updateOpenBtn() {
    const why = training ? '' : closedReason(), b = $('btnOpen');
    $('openHoursMsg').innerHTML = why ? '<div class="banner red" style="margin:0 0 10px">🔒 ' + esc(why) + '</div>' : '';
    b.disabled = !!why;
    b.textContent = why ? 'ร้านปิดอยู่' : 'ยืนยันเวรและเปิดร้าน';
  }
  $('btnOpen').onclick = async () => {
    if (!pickSellers.length) return toast('ติ๊กนักเรียนเวรที่มาวันนี้อย่างน้อย 1 คน', 'warning');
    const names = pickSellers.map(sellerName), absent = rosterIds.filter(id => !pickSellers.includes(id)).map(sellerName);
    const c = await Swal.fire({ title: 'ยืนยันเวรวันนี้', icon: 'question',
      html: `<div style="text-align:left">มาวันนี้ ${names.length} คน:<ul style="margin:4px 0 8px;padding-left:20px">${names.map(n => '<li>' + esc(n) + '</li>').join('')}</ul>${absent.length ? '<span class="small muted">ไม่มา: ' + absent.map(esc).join(', ') + '</span>' : ''}</div>`,
      showCancelButton: true, confirmButtonText: 'ยืนยัน เปิดร้าน', cancelButtonText: 'แก้ไข', confirmButtonColor: '#2e7d32' });
    if (!c.isConfirmed) return;
    const d = { date: ymd(now()), sellerIds: pickSellers.slice(), sellers: names.join(', '), treasurer: $('selTreasurer').value, closed: false };
    if (!training) {
      let err = null;
      await busy('กำลังเปิดร้าน…', async () => {
        try { await api('openDay', { device: dev.token, date: d.date, sellers: d.sellers, treasurer: d.treasurer, clientTime: srvNow() }); netResult(true); }
        catch (e) { err = e; }
      });
      if (err) {
        if (err instanceof NetError) { netResult(false); return Swal.fire({ icon: 'error', title: 'ไม่มีอินเทอร์เน็ต', text: 'เปิดร้านไม่ได้ ต้องมีเน็ตก่อนจึงจะขายได้ ลองเปลี่ยน Wi-Fi หรือแจ้งครู' }); }
        if (handleDeviceError(err)) return;
        if (/SHOP_CLOSED/.test(err.message)) { pollShop(); return Swal.fire({ icon: 'info', title: '🔒 ร้านปิดอยู่', text: err.message.replace(/^SHOP_CLOSED:\s*/, '') }); }
        return alertErr(err);
      }
    }
    day = d; LS.set('day', day);
    show('scrSell');
  };

  /* ---------------- กล้องสแกน ---------------- */
  let scanner = null, scanEl = null, lastScan = { t: '', at: 0 };
  async function startCam(elId, onCode) {
    if (typeof Html5Qrcode === 'undefined') return toast('โหลดตัวสแกนไม่ได้ ใช้ปุ่มพิมพ์รหัสแทน', 'error');
    await stopCam();
    const el = $(elId);
    el.classList.remove('hidden');
    const F = Html5QrcodeSupportedFormats;
    scanner = new Html5Qrcode(elId, { verbose: false, formatsToSupport: [F.QR_CODE, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39], experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
    scanEl = elId;
    try {
      await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, h) => ({ width: Math.floor(Math.min(w * 0.8, 300)), height: Math.floor(Math.min(h * 0.6, 200)) }) }, text => {
        const t = String(text).trim(), n = Date.now();
        if (t === lastScan.t && n - lastScan.at < 1500) return;
        lastScan = { t, at: n };
        onCode(t);
      }, () => {});
      if (elId === 'reader') $('btnCam').textContent = '⏹ ปิดกล้อง';
    } catch (e) {
      el.classList.add('hidden'); scanner = null;
      Swal.fire({ icon: 'error', title: 'เปิดกล้องไม่ได้', text: 'ตรวจว่าอนุญาตให้เว็บใช้กล้องแล้ว (iPhone: ตั้งค่า > Safari > กล้อง)' });
    }
  }
  async function stopCam() {
    if (scanner) { try { await scanner.stop(); scanner.clear(); } catch (e) { /* ignore */ } }
    scanner = null;
    if (scanEl) $(scanEl).classList.add('hidden');
    scanEl = null;
    $('btnCam').textContent = '📷 เปิดกล้องสแกน';
  }
  // สแกน 1 ครั้ง = 1 ชนิด: สแกนติดแล้วปิดกล้องเอง ไม่ให้เผลอสแกนตัวอื่น
  let scanLock = false;
  function scanProduct() {
    scanLock = false;
    startCam('reader', text => {
      if (scanLock) return;
      const kind = codeKind(text);
      if (kind === 'none' || kind === 'paused') return addByCode(text);   // ไม่พบ/พักขาย: กล้องเปิดค้างไว้ให้ลองใหม่
      scanLock = true;
      if (navigator.vibrate) try { navigator.vibrate(120); } catch (e) { /* ignore */ }
      stopCam().then(() => addByCode(text));
    });
  }
  function codeKind(text) {
    const t = String(text).trim();
    if (/^M:(.+)$/.test(t)) return 'member';
    const hit = byKey.get(t.toUpperCase());
    return !hit ? 'none' : hit.p.paused ? 'paused' : 'product';
  }
  $('btnCam').onclick = () => (scanner && scanEl === 'reader' ? stopCam() : scanProduct());

  /* ---------------- ตะกร้า ---------------- */
  function addByCode(text) {
    const mm = String(text).trim().match(/^M:(.+)$/);   // QR บัตรสมาชิก
    if (mm) {
      const m = members.get(mm[1]);
      if (!m) { beep(false); return toast('ไม่พบสมาชิก ' + mm[1], 'error'); }
      beep(true);
      cust = { type: 'สมาชิก', memberId: m.id, memberName: m.name };
      $('memberCode').value = m.id;
      return renderCust();
    }
    const hit = byKey.get(String(text).trim().toUpperCase());
    if (!hit) { beep(false); return Swal.fire({ toast: true, position: 'top', timer: 3000, showConfirmButton: false, icon: 'error', title: 'ไม่พบสินค้ารหัส ' + text }); }
    if (hit.p.paused) { beep(false); return Swal.fire({ toast: true, position: 'top', timer: 3500, showConfirmButton: false, icon: 'warning', title: hit.p.name + ' พักขายชั่วคราว (ของหมด)' }); }
    beep(true);
    qtyDialog(hit.p, hit.pack);
  }
  // หน้าต่างระบุจำนวน: ให้นักเรียนเห็นว่าสแกนถูกตัวไหม แล้วกำหนดจำนวน
  async function qtyDialog(p, pack) {
    const key = p.code + (pack ? '.L' : ''), inCart = (cart.find(c => c.key === key) || {}).qty || 0;
    const price = pack ? num(p.packPrice) : num(p.price), unit = pack ? p.packName : p.unit;
    let qty = 1;
    const r = await Swal.fire({
      title: esc(p.name) + (pack ? ' (' + esc(p.packName) + ')' : ''), focusConfirm: false, allowOutsideClick: false,
      html: `${p.photo ? `<img src="${p.photo}" style="width:150px;height:150px;object-fit:cover;border-radius:12px;display:block;margin:0 auto 6px">` : '<div style="font-size:60px">🛒</div>'}
        <div style="font-size:18px">${baht(price)} / ${esc(unit)}</div>
        ${inCart ? `<div style="margin-top:6px;padding:6px;border-radius:8px;background:#fff3e0;color:#e65100"><b>มีในตะกร้าแล้ว ${inCart} ${esc(unit)}</b> · ใส่จำนวนที่จะ<b>เพิ่ม</b></div>` : ''}
        <div style="display:flex;align-items:center;justify-content:center;gap:12px;margin:12px 0 4px">
          <button type="button" id="qMinus" class="btn" style="font-size:30px;width:64px;height:64px;padding:0">−</button>
          <input type="number" id="qVal" value="1" min="1" inputmode="numeric" style="width:90px;font-size:30px;text-align:center;padding:6px">
          <button type="button" id="qPlus" class="btn" style="font-size:30px;width:64px;height:64px;padding:0">+</button></div>
        <div id="qSum" style="font-size:20px;font-weight:700;color:#2e7d32"></div>`,
      showDenyButton: true, showCancelButton: true,
      confirmButtonText: '✅ ใส่ตะกร้า', denyButtonText: '📷 ใส่ตะกร้า แล้วสแกนต่อ', cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#2e7d32', denyButtonColor: '#6a1b9a',
      didOpen: () => {
        const v = $('qVal'), sum = () => { qty = Math.max(1, Math.floor(num(v.value)) || 1); $('qSum').textContent = p.name + ' × ' + qty + ' = ' + baht(qty * price); };
        $('qMinus').onclick = () => { v.value = Math.max(1, (Math.floor(num(v.value)) || 1) - 1); sum(); };
        $('qPlus').onclick = () => { v.value = (Math.floor(num(v.value)) || 0) + 1; sum(); };
        v.oninput = sum; v.onfocus = () => v.select(); sum();
      },
    });
    if (!r.isConfirmed && !r.isDenied) return;
    addItem(p, pack, qty);
    toast(p.name + ' × ' + qty + ' ใส่ตะกร้าแล้ว');
    if (r.isDenied) scanProduct();
  }
  function addItem(p, pack, qty) {
    qty = qty || 1;
    const key = p.code + (pack ? '.L' : '');
    const line = cart.find(c => c.key === key);
    if (line) line.qty += qty;
    else cart.push({ key, code: p.code, pack, qty, price: pack ? p.packPrice : p.price, name: p.name, unit: pack ? p.packName : p.unit });
    renderCart();
  }
  function cartTotal() { return cart.reduce((a, c) => a + c.qty * c.price, 0); }
  function renderCart() {
    const box = $('cart');
    if (!cart.length) box.innerHTML = '<div class="cart-empty">ยังไม่มีสินค้า · สแกน พิมพ์รหัส หรือค้นหา</div>';
    else box.innerHTML = cart.map((c, i) => `<div class="item"><div class="nm"><b>${esc(c.name)}</b><small>${baht(c.price)} / ${esc(c.unit)}</small></div>
      <div class="qty"><button data-i="${i}" data-d="-1">−</button><span>${c.qty}</span><button data-i="${i}" data-d="1">+</button></div>
      <div class="amt">${baht(c.qty * c.price)}</div></div>`).join('');
    box.querySelectorAll('.qty button').forEach(b => b.onclick = () => {
      const c = cart[b.dataset.i];
      c.qty += Number(b.dataset.d);
      if (c.qty <= 0) cart.splice(b.dataset.i, 1);
      renderCart();
    });
    $('total').textContent = baht(cartTotal());
    updateSave();
  }

  $('btnType').onclick = async () => {
    const { value } = await Swal.fire({ title: 'พิมพ์รหัสสินค้า', input: 'text', inputPlaceholder: 'เช่น P001 หรือเลขบาร์โค้ด', showCancelButton: true, confirmButtonText: 'เพิ่ม', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32', inputAttributes: { autocapitalize: 'characters' } });
    if (value) addByCode(value);
  };

  $('btnSearch').onclick = () => {
    const items = [];
    data.products.filter(p => !p.paused).forEach(p => {
      items.push({ p, pack: false });
      if (p.packSize > 1) items.push({ p, pack: true });
    });
    const rowHtml = it => `<div class="list-row" data-k="${esc(it.p.code + (it.pack ? '.L' : ''))}">
      ${it.p.photo ? `<img class="thumb" src="${it.p.photo}">` : '<div class="thumb">🛒</div>'}
      <div class="grow" style="text-align:left"><b>${esc(it.p.name)}${it.pack ? ' (' + esc(it.p.packName) + ')' : ''}</b><div class="small muted">${esc(it.p.code)} · ${baht(it.pack ? it.p.packPrice : it.p.price)}</div></div></div>`;
    Swal.fire({
      title: 'ค้นหาสินค้า', showConfirmButton: false, showCloseButton: true,
      html: '<input type="search" id="sq" placeholder="พิมพ์ชื่อหรือรหัส"><div id="sl" style="max-height:55vh;overflow:auto;margin-top:8px"></div>',
      didOpen: () => {
        const draw = () => {
          const q = $('sq').value.trim().toLowerCase();
          const list = items.filter(it => !q || it.p.name.toLowerCase().includes(q) || String(it.p.code).toLowerCase().includes(q) || String(it.p.barcode || '').includes(q)).slice(0, 80);
          $('sl').innerHTML = list.map(rowHtml).join('') || '<p class="muted">ไม่พบสินค้า</p>';
          $('sl').querySelectorAll('.list-row').forEach(r => r.onclick = () => { const k = r.dataset.k; Swal.close(); setTimeout(() => addByCode(k), 50); });
        };
        $('sq').oninput = draw; draw();
      },
    });
  };

  /* ---------------- ผู้ซื้อ ---------------- */
  $('memberCode').oninput = () => {
    const id = $('memberCode').value.trim();
    const m = members.get(id);
    cust = m ? { type: 'สมาชิก', memberId: m.id, memberName: m.name } : { type: null, memberId: id, memberName: '' };
    renderCust();
  };
  $('custBtns').querySelectorAll('button').forEach(b => b.onclick = async () => {
    const c = b.dataset.c;
    if (cust.type === c) cust = { type: null, memberId: '', memberName: '' };
    else if (c === 'ทั่วไป') {   // อื่นๆ: ให้พิมพ์ว่าเป็นใคร (ไม่บังคับ)
      const r = await Swal.fire({ title: 'ผู้ซื้ออื่นๆ', input: 'text', inputPlaceholder: 'เช่น ผู้ปกครอง, ร้านค้า (เว้นว่างได้)', showCancelButton: true, confirmButtonText: 'ตกลง', cancelButtonText: 'ยกเลิก' });
      if (!r.isConfirmed) return;
      const nm = String(r.value || '').trim();
      cust = { type: c, memberId: c, memberName: nm || 'อื่นๆ' };
    } else cust = { type: c, memberId: c, memberName: c };
    $('memberCode').value = '';
    renderCust();
  });
  function renderCust() {
    const box = $('memberBox');
    if (cust.type === 'สมาชิก') {
      const m = members.get(cust.memberId);
      box.innerHTML = (m.photo ? `<img class="avatar" src="${m.photo}">` : '<div class="avatar">👤</div>') + `<div><div class="ok">${esc(m.name)}</div><div class="small muted">${esc(m.class || '')} · เลขที่สมาชิก ${esc(m.id)}</div></div>`;
    } else if (CUST.includes(cust.type)) box.innerHTML = `<div class="avatar">🧾</div><div class="ok">${esc(Coop.custLabel(cust.type))}${cust.type === 'ทั่วไป' && cust.memberName !== 'อื่นๆ' ? ': ' + esc(cust.memberName) : ''}</div>`;
    else if (cust.memberId) box.innerHTML = '<div class="bad">ไม่พบเลขที่สมาชิกนี้</div>';
    else box.innerHTML = '<div class="muted small">นักเรียนกรอกเลขที่สมาชิก หรือเลือกผู้ซื้อแบบอื่นด้านล่าง</div>';
    $('custBtns').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === cust.type));
    updateSave();
  }
  function updateSave() {
    const block = blockedReason();
    const ok = cart.length && cust.type && block !== 'ร้านปิด';   // ไม่มีเน็ต/บิลค้าง: กดได้เพื่อให้ลองส่งก่อน
    $('btnSave').disabled = !ok;
    $('btnSave').textContent = block ? '⛔ ' + block : cart.length ? 'บันทึก ' + baht(cartTotal()) : 'บันทึกการขาย';
  }

  /* ---------------- บันทึกการขาย ---------------- */
  const isPending = id => queue.some(q => q.kind === 'sales' && q.body.sales.some(s => s.id === id));
  async function stuckMsg(extra) {
    const r = await Swal.fire({ icon: 'error', title: 'ส่งเข้าระบบไม่สำเร็จ',
      html: (extra || '') + `บิลค้างในเครื่องนี้ <b>${queue.length} รายการ</b> (ไม่หาย)<br><br><b>⛔ หยุดขายไว้ก่อน</b> จนกว่าจะส่งได้<br><span class="small">ระบบลองส่งเองทุก 15 วินาที · ลองเปลี่ยน Wi-Fi/เปิดฮอตสปอต · แจ้งครู · ห้ามล้างข้อมูลเบราว์เซอร์</span>`,
      showCancelButton: true, confirmButtonText: '🔄 ลองส่งอีกครั้ง', cancelButtonText: 'รับทราบ', confirmButtonColor: '#2e7d32', allowOutsideClick: false });
    if (r.isConfirmed) { await busy('กำลังส่ง…', flush); if (queue.length) return stuckMsg(); toast('ส่งครบแล้ว ขายต่อได้ ✅', 'success'); }
  }
  $('btnSave').onclick = async () => {
    if (!cart.length || !cust.type) return;
    if (!training) {
      const why = closedReason();
      if (why) return Swal.fire({ icon: 'info', title: '🔒 ร้านปิดแล้ว', text: why + ' · ปิดร้านและนับเงินได้ที่ ☰ เมนู' });
      if (!(await ensureReady())) return queue.length ? stuckMsg() : Swal.fire({ icon: 'error', title: 'ไม่มีอินเทอร์เน็ต', html: 'ยังไม่ได้บันทึกบิลนี้ (ของในตะกร้ายังอยู่)<br><b>หยุดขายไว้ก่อน</b> ลองเปลี่ยน Wi-Fi หรือแจ้งครู' });
    }
    const total = cartTotal();
    const sale = {
      id: 'B' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase(),
      clientTime: srvNow(), custType: cust.type, memberId: cust.memberId, memberName: cust.memberName,
      items: cart.map(c => ({ code: c.code, pack: c.pack, qty: c.qty, price: c.price, name: c.name })),
    };
    const who = cust.type === 'สมาชิก' || cust.type === 'ทั่วไป' ? cust.memberName : Coop.custLabel(cust.type);
    if (!training) {
      const d = ymd(now());
      (localSales[d] = localSales[d] || []).push({ id: sale.id, total, time: now().toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }), who, items: cart.map(c => c.name + ' ×' + c.qty).join(', ') });
      Object.keys(localSales).sort().slice(0, -7).forEach(k => delete localSales[k]);   // เก็บแค่ 7 วันล่าสุด
      LS.set('localSales', localSales);
      // ตัดสต็อกในเครื่องเพื่อให้หน้าค้นหาแสดงตรง
      cart.forEach(c => { const p = data.products.find(x => x.code === c.code); if (p) p.stock -= c.qty * (c.pack ? p.packSize : 1); });
      queue.push({ kind: 'sales', body: { sales: [sale] } });
      LS.set('queue', queue);
    }
    cart = []; cust = { type: null, memberId: '', memberName: '' }; $('memberCode').value = '';
    renderCart(); renderCust();
    if (!training) {
      await busy('กำลังส่ง… ' + baht(total), flush);
      if (isPending(sale.id)) return stuckMsg('บิล ' + baht(total) + ' (' + esc(who) + ')<br>');
      if (LS.get('rejected', []).some(x => x.item && x.item.body && (x.item.body.sales || []).some(s => s.id === sale.id))) return;   // flush แจ้งเตือนแล้ว
    }
    Swal.fire({ icon: 'success', title: (training ? '[ฝึก] ' : '✅ ') + 'บันทึก ' + baht(total), text: who + (training ? '' : ' · เข้าระบบแล้ว'), timer: 1300, showConfirmButton: false });
  };

  /* ---------------- คิวส่งข้อมูล ---------------- */
  function enqueue(kind, body) {
    queue.push({ kind, body });
    LS.set('queue', queue);
    setStatus();
    flush();
  }
  let flushing = false, flushP = null;
  function flush() {
    if (flushP) return flushP;   // กำลังส่งอยู่: รอรอบเดิม (รอบเดิมจะส่งบิลใหม่ต่อให้ด้วย)
    flushP = doFlush().finally(() => { flushP = null; updateSave(); });
    return flushP;
  }
  async function doFlush() {
    if (!navigator.onLine) netResult(false);
    if (flushing || !dev || !queue.length || !navigator.onLine) return setStatus();
    flushing = true;
    try {
      while (queue.length) {
        const head = queue[0];
        let n = 1, body = head.body;
        if (head.kind === 'sales') {   // รวมบิลที่ติดกันส่งทีเดียว
          const sales = [];
          for (let i = 0; i < queue.length && queue[i].kind === 'sales' && sales.length < 40; i++) { sales.push(...queue[i].body.sales); n = i + 1; }
          body = { sales };
        }
        try {
          await api(head.kind, Object.assign({ device: dev.token }, body));
          netResult(true);
        } catch (e) {
          if (e instanceof NetError) { netResult(false); break; }
          if (handleDeviceError(e)) break;
          const bad = LS.get('rejected', []); bad.push({ item: head, error: e.message, at: Date.now() }); LS.set('rejected', bad);
          Swal.fire({ icon: 'warning', title: 'มีรายการส่งไม่สำเร็จ', text: e.message + ' (เก็บไว้ในเครื่องแล้ว แจ้งครู)' });
        }
        queue.splice(0, n);
        LS.set('queue', queue);
      }
    } finally { flushing = false; setStatus(); }
  }

  /* ---------------- ปิดร้าน ---------------- */
  async function closeShop() {
    if (!training && queue.length) {
      await busy('กำลังส่งบิลที่ค้าง…', flush);
      if (queue.length) {
        const r = await Swal.fire({ icon: 'warning', title: 'ยังปิดร้านไม่ได้', html: `มีบิลค้างส่ง <b>${queue.length} รายการ</b><br>ต้องส่งเข้าระบบให้ครบก่อนจึงจะปิดร้านได้ (ยอดจะได้ตรง)<br><span class="small">ลองเปลี่ยน Wi-Fi/เปิดฮอตสปอต หรือแจ้งครู · ห้ามล้างข้อมูลเบราว์เซอร์</span>`,
          showCancelButton: true, confirmButtonText: '🔄 ลองส่งอีกครั้ง', cancelButtonText: 'ปิดหน้าต่าง', confirmButtonColor: '#2e7d32' });
        if (r.isConfirmed) return closeShop();
        return;
      }
    }
    const d = ymd(now());
    const all = localSales[d] || [];
    const total = all.reduce((a, s) => a + s.total, 0), wrong = all.filter(s => s.reported), wrongSum = wrong.reduce((a, s) => a + s.total, 0), expect = total - wrongSum;
    const sellers = (day && day.sellers ? day.sellers.split(', ') : []);
    const { value } = await Swal.fire({
      title: 'ปิดร้าน',
      html: `<div style="text-align:left">
        <div class="muted small">ยอดขายวันนี้ในเครื่องนี้</div><div class="big-total">${baht(total)}</div>
        ${wrong.length ? `<div class="small" style="background:#fff8e1;border-radius:8px;padding:6px 8px;margin:4px 0">⚠️ แจ้งบิลผิด ${wrong.length} บิล (รอครูยกเลิก) −${baht(wrongSum)}<br><b>เงินที่ควรมี ${baht(expect)}</b></div>` : ''}
        <label class="f">เงินที่นับได้จริง (บาท)</label><input type="number" id="cCash" inputmode="decimal" min="0" step="any">
        <div id="cDiff" class="small" style="margin-top:4px"></div>
        <label class="f">ผู้ส่งเงิน (กรรมการขายสินค้า)</label>
        <select id="cSender">${sellers.map(s => `<option>${esc(s)}</option>`).join('')}</select>
        <label class="f">ผู้รับเงิน (เหรัญญิก)</label><input type="text" id="cTreas" value="${esc((day && day.treasurer) || '')}">
        <label style="display:flex;gap:8px;margin-top:10px;align-items:center"><input type="checkbox" id="cOk"> เหรัญญิกได้รับเงินแล้ว</label>
      </div>`,
      showCancelButton: true, confirmButtonText: 'ปิดร้าน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
      didOpen: () => { $('cCash').oninput = () => { const v = num($('cCash').value) - expect; $('cDiff').innerHTML = $('cCash').value === '' ? '' : (v === 0 ? '<span class="ok">ตรงกับยอดขาย' + (wrong.length ? ' (หักบิลที่แจ้งผิดแล้ว)' : '') + '</span>' : `<span class="bad">${v > 0 ? 'เงินเกิน' : 'เงินขาด'} ${baht(Math.abs(v))}</span>`); }; },
      preConfirm: () => {
        if ($('cCash').value === '') { Swal.showValidationMessage('กรอกเงินที่นับได้'); return false; }
        if (!$('cTreas').value.trim()) { Swal.showValidationMessage('กรอกชื่อเหรัญญิก'); return false; }
        return { cash: num($('cCash').value), sender: $('cSender').value, treasurer: $('cTreas').value.trim(), treasurerOk: $('cOk').checked };
      },
    });
    if (!value) return;
    await stopCam();
    day = Object.assign(day || { date: d }, { closed: true, closeInfo: { salesTotal: total, cash: value.cash, diff: value.cash - total, sender: value.sender, treasurer: value.treasurer } });
    LS.set('day', day);
    if (!training) {
      queue.push({ kind: 'closeDay', body: Object.assign({ date: d, clientTime: srvNow() }, value) });
      LS.set('queue', queue);
      await busy('กำลังส่งยอดปิดร้าน…', flush);
    }
    showClosed();
    if (!training && queue.length) Swal.fire({ icon: 'warning', title: 'ยอดปิดร้านยังไม่ถึงระบบ', html: 'บันทึกไว้ในเครื่องนี้แล้ว ระบบจะส่งเองเมื่อมีเน็ต<br><b>เปิดหน้านี้ทิ้งไว้ หรือเปิดอีกครั้งเมื่อมีเน็ต · แจ้งครู</b>' });
  }
  function showClosed() {
    show('scrClosed');
    const ci = (day && day.closeInfo) || {};
    $('closedSummary').innerHTML = `<p>ยอดขาย <b>${baht(ci.salesTotal)}</b> · เงินที่นับได้ <b>${baht(ci.cash)}</b><br>
      ${num(ci.diff) === 0 ? '<span class="ok">เงินตรงกับยอดขาย</span>' : `<span class="bad">${num(ci.diff) > 0 ? 'เงินเกิน' : 'เงินขาด'} ${baht(Math.abs(num(ci.diff)))}</span>`}</p>
      <p class="small muted">${queue.length ? '<span class="bad">⏳ ยังส่งเข้าระบบไม่ครบ (' + queue.length + ')</span>' : 'ส่งเข้าระบบแล้ว · รอครูตรวจในหน้าครู'}</p>`;
  }
  $('btnReopen').onclick = async () => {
    if (!training) { await pollShop(); const why = closedReason(); if (why) return Swal.fire({ icon: 'info', title: '🔒 ร้านปิดอยู่', text: why }); }
    day.closed = false; LS.set('day', day); show('scrSell');
  };

  /* ---------------- บิลวันนี้ / แจ้งบิลผิด ---------------- */
  const WRONG_WHY = ['สแกนผิดสินค้า', 'กดจำนวนผิด', 'เลือกผู้ซื้อผิด', 'ลูกค้าคืนของ / ไม่เอาแล้ว', 'บันทึกซ้ำ'];
  async function billsDialog() {
    const d = ymd(now()), list = (localSales[d] || []).slice().reverse();
    if (training) return Swal.fire({ icon: 'info', title: 'โหมดฝึกขาย', text: 'บิลในโหมดฝึกไม่เข้าระบบ ไม่ต้องแจ้ง' });
    const r = await Swal.fire({
      title: '🧾 บิลวันนี้ (เครื่องนี้)', showConfirmButton: false, showCloseButton: true,
      html: list.length ? `<p class="small muted" style="margin:0 0 6px">บิลผิด: ขายบิลที่ถูกใหม่ก่อน แล้วกด "แจ้งบิลผิด" ที่บิลเดิม · ครูเป็นผู้ยกเลิก</p>
        <div style="max-height:60vh;overflow:auto;text-align:left">${list.map(s => `<div style="border-bottom:1px solid #eee;padding:6px 0;display:flex;gap:8px;align-items:center">
          <div style="flex:1"><b>${esc(s.time || '')}</b> ${esc(s.who || '')} · <b>${baht(s.total)}</b><div class="small muted">${esc(s.items || '')}</div>
          ${s.reported ? `<div class="small" style="color:#e65100">⚠️ แจ้งแล้ว: ${esc(s.reported)} · รอครูยกเลิก</div>` : ''}</div>
          ${isPending(s.id) ? '<span class="small muted">⏳ ยังส่งไม่ถึง</span>' : `<button class="btn sm ${s.reported ? '' : 'red'}" data-w="${esc(s.id)}">${s.reported ? 'แก้เหตุผล' : 'แจ้งบิลผิด'}</button>`}</div>`).join('')}</div>`
        : '<p class="muted">วันนี้เครื่องนี้ยังไม่มีบิล</p>',
      didOpen: el => el.querySelectorAll('[data-w]').forEach(b => b.onclick = () => Swal.close({ isConfirmed: true, value: b.dataset.w })),
    });
    const id = r && r.value;
    if (!id) return;
    const s = list.find(x => x.id === id);
    const w = await Swal.fire({
      title: 'แจ้งบิลผิด', showCancelButton: true, confirmButtonText: 'แจ้งครู', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828',
      html: `<div style="text-align:left"><p>${esc(s.time || '')} ${esc(s.who || '')} · <b>${baht(s.total)}</b><br><span class="small muted">${esc(s.items || '')}</span></p>
        ${WRONG_WHY.map((t, i) => `<label style="display:flex;gap:8px;padding:6px 0"><input type="radio" name="ww" value="${esc(t)}" ${i === 0 ? 'checked' : ''}> ${esc(t)}</label>`).join('')}
        <input type="text" id="wwNote" placeholder="รายละเอียดเพิ่ม เช่น ที่ถูกคือ น้ำ 5 บาท" style="width:100%;margin-top:6px"></div>`,
      preConfirm: () => { const v = document.querySelector('[name=ww]:checked').value, n = $('wwNote').value.trim(); return v + (n ? ': ' + n : ''); },
    });
    if (!w.isConfirmed) return billsDialog();
    try {
      await busy('กำลังแจ้งครู…', () => api('reportBill', { device: dev.token, billId: id, reason: w.value }));
      s.reported = w.value; const orig = (localSales[d] || []).find(x => x.id === id); if (orig) orig.reported = w.value; LS.set('localSales', localSales);
      await Swal.fire({ icon: 'success', title: 'แจ้งครูแล้ว', html: 'ครูจะยกเลิกบิลนี้ในหน้าครู<br><b>ถ้ายังไม่ได้ขายบิลที่ถูก ให้ขายใหม่ได้เลย</b>', timer: 2500, showConfirmButton: false });
    } catch (e) {
      await Swal.fire({ icon: 'error', title: 'แจ้งไม่สำเร็จ', text: e instanceof NetError ? 'ไม่มีอินเทอร์เน็ต ลองใหม่อีกครั้ง หรือบอกครูโดยตรง' : e.message });
    }
    billsDialog();
  }

  /* ---------------- เมนู ---------------- */
  $('btnMenu').onclick = async () => {
    const isSell = !$('scrSell').classList.contains('hidden');
    const res = await Swal.fire({
      title: 'เมนู', showConfirmButton: false, showCloseButton: true,
      html: `<div style="display:grid;gap:8px">
        ${isSell ? '<button class="btn green" data-a="close">🔒 ปิดร้าน</button>' : ''}
        <button class="btn" data-a="reload">🔄 โหลดรายการสินค้า/สมาชิกใหม่</button>
        <button class="btn" data-a="bills">🧾 บิลวันนี้ / แจ้งบิลผิด</button>
        <button class="btn" data-a="sync">📤 ส่งข้อมูลที่ค้าง (${queue.length})</button>
        <button class="btn ${training ? 'on' : ''}" data-a="train">🎓 โหมดฝึกขาย: ${training ? 'เปิดอยู่' : 'ปิดอยู่'}</button>
        <p class="small muted">${dev ? 'เครื่อง: ' + esc(dev.name) + (dev.expires ? ' · ใช้ได้ถึง ' + esc(dev.expires.slice(0, 16)) : '') : ''}</p></div>`,
      didOpen: el => el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => Swal.close({ isConfirmed: true, value: b.dataset.a })),
    });
    const a = res && res.value;
    if (a === 'close') closeShop();
    if (a === 'reload') { await refresh(); toast(netBad ? 'โหลดไม่ได้ (ไม่มีเน็ต)' : 'โหลดข้อมูลแล้ว', netBad ? 'warning' : 'success'); }
    if (a === 'bills') billsDialog();
    if (a === 'sync') { await flush(); toast(queue.length ? 'ยังส่งไม่ได้ (ไม่มีเน็ต)' : 'ส่งครบแล้ว', queue.length ? 'warning' : 'success'); }
    if (a === 'train') {
      const r = await Swal.fire({ title: training ? 'ปิดโหมดฝึก?' : 'เปิดโหมดฝึกขาย?', text: training ? 'กลับไปบันทึกการขายจริง' : 'รายการที่บันทึกระหว่างฝึกจะไม่เข้าระบบ', showCancelButton: true, confirmButtonText: 'ตกลง', cancelButtonText: 'ยกเลิก' });
      if (r.isConfirmed) { training = !training; LS.set('training', training); trainAck = Date.now(); tick(); }
    }
  };

  /* ---------------- เริ่มทำงาน (ท้ายไฟล์ เพื่อให้ตัวแปรทั้งหมดพร้อมก่อน) ---------------- */
  const hashPair = (location.hash.match(/pair=([A-Za-z0-9]+)/) || [])[1];
  if (hashPair) { history.replaceState(null, '', location.pathname); doPair(hashPair); }
  else start();
})();
