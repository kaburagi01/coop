/* หน้าครู (แอดมิน) — ชุดที่ 1 */
(function () {
  'use strict';
  const { C, LS, api, esc, baht, num, ymd, thaiDate, thaiClock, WEEKDAYS, sortMembers, resizeImage, qrSvg, toast, alertErr } = Coop;
  const $ = id => document.getElementById(id);
  const POSITIONS = ['ประธาน', 'รองประธาน', 'เหรัญญิก', 'เลขานุการ', 'กรรมการขายสินค้า', 'ฝ่ายบัญชี', 'กรรมการ'];
  const WRITEOFF_REASONS = ['หมดอายุ', 'เสียหาย', 'ละลาย/ไฟตก', 'สูญหาย', 'ไม่มีคนซื้อ', 'อื่น ๆ'];

  let session = LS.get('session', null);   // { id, exp }
  let S = null;                              // ข้อมูลจาก adminInit
  let tab = 'dash';
  const can = () => S && S.me.role !== 'viewer';
  const isOwner = () => !!S && (S.me.role === 'owner' || S.me.role === 'coowner');   // เจ้าของระบบ หรือ แอดมินหลัก
  const ROLE_TH = { owner: '👑 เจ้าของระบบ', coowner: '⭐ แอดมินหลัก', admin: '✏️ แอดมินแก้ไขได้', viewer: '👁️ ดูอย่างเดียว' };

  setInterval(() => { $('clock').textContent = thaiClock(new Date()); }, 1000);
  $('nav').querySelectorAll('button').forEach(b => b.onclick = () => go(b.dataset.t));
  $('btnLogout').onclick = () => { LS.del('session'); location.reload(); };

  /* ---------------- ล็อกอิน ---------------- */
  async function call(action, data) {
    try { return await api(action, Object.assign({ session: session && session.id }, data || {})); }
    catch (e) {
      if (e.code === 'SESSION_EXPIRED') { LS.del('session'); session = null; showLogin('หมดเวลาการเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่'); }
      throw e;
    }
  }

  function showLogin(msg) {
    $('appView').classList.add('hidden');
    $('loginView').classList.remove('hidden');
    $('loginErr').textContent = msg || '';
    const init = () => {
      if (!window.google || !google.accounts) return setTimeout(init, 300);
      google.accounts.id.initialize({ client_id: C.GOOGLE_CLIENT_ID, callback: onCredential });
      google.accounts.id.renderButton($('gbtn'), { theme: 'filled_blue', size: 'large', text: 'signin_with', locale: 'th' });
    };
    init();
  }

  async function onCredential(resp) {
    $('loginErr').textContent = 'กำลังตรวจสอบ…';
    try {
      const r = await api('login', { idToken: resp.credential });
      session = { id: r.session, exp: Date.now() + 5.5 * 3600000 };
      LS.set('session', session);
      $('loginErr').textContent = '';
      load();
    } catch (e) { $('loginErr').textContent = e.message; }
  }

  async function load() {
    try {
      const r = await call('adminInit');
      S = r;
      $('loginView').classList.add('hidden');
      $('appView').classList.remove('hidden');
      $('who').textContent = S.me.name + (S.me.role === 'viewer' ? ' (ดูอย่างเดียว)' : S.me.role === 'coowner' ? ' ⭐' : '');
      $('who').classList.remove('hidden');
      $('btnLogout').classList.remove('hidden');
      $('title').textContent = 'สหกรณ์ ' + (S.settings.schoolName || 'โรงเรียน') + ' · หน้าครู';
      $('navWipe').classList.toggle('hidden', !isOwner());
      if (tab === 'wipe' && !isOwner()) tab = 'dash';
      applyHidden(); badge();
      if (hidden().includes(tab)) tab = 'dash';
      go(tab);
    } catch (e) { if (e.code !== 'SESSION_EXPIRED') alertErr(e); }
  }
  async function reload() { S = await call('adminInit'); applyHidden(); badge(); }
  // ป้ายตัวเลขบนเมนูวันขาย: บิลที่เวรแจ้งผิดรอครูยกเลิก
  function badge() {
    const b = $('nav').querySelector('[data-t=days]'); if (!b) return;
    const n = (S.billReports || []).length, soon = (S.billReports || []).some(r => r.daysLeft <= 3);
    b.innerHTML = '🗓️ วันขาย / ตรวจปิดร้าน' + (n ? ` <span class="tag ${soon ? 'red' : 'yellow'}" style="margin-left:4px">${n}</span>` : '');
  }
  // เมนูที่ซ่อน (ตั้งในหน้าตั้งค่า) · ตั้งค่าซ่อนไม่ได้
  function hidden() { try { const a = JSON.parse((S && S.settings.hiddenMenus) || '[]'); return Array.isArray(a) ? a.filter(x => x !== 'settings') : []; } catch (e) { return []; } }
  function applyHidden() {
    const h = hidden();
    $('nav').querySelectorAll('button[data-t]').forEach(b => { if (b.id !== 'navWipe') b.classList.toggle('hidden', h.includes(b.dataset.t)); });
  }

  function go(t) {
    tab = t;
    $('nav').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    const fn = { dash, days, reports, products, receive, writeoff, members, staff, finance, settings, wipe, book, receipts, hours }[t];
    $('content').innerHTML = '<p class="muted">กำลังโหลด…</p>';
    Promise.resolve(fn()).catch(alertErr);
  }

  const busy = (title) => Swal.fire({ title: title || 'กำลังบันทึก…', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  async function save(action, data, okMsg) {
    busy();
    try { const r = await call(action, data); Swal.close(); if (okMsg) toast(okMsg); return r; }
    catch (e) { Swal.close(); alertErr(e); throw e; }
  }
  const ro = () => (can() ? '' : 'disabled');
  const prodName = code => { const p = S.products.find(x => x.code === code); return p ? p.name : code; };
  const photoEl = (src, cls) => (src ? `<img class="${cls || 'thumb'}" src="${src}">` : `<div class="${cls || 'thumb'}">🛒</div>`);

  /* ---------------- แดชบอร์ด ---------------- */
  async function dash() {
    const d = await call('dashboard');
    const CUST_COLORS = { 'สมาชิก': '#8e24aa', 'ครู': '#1565c0', 'อาหารกลางวัน': '#2e7d32', 'ชุมชน': '#ef6c00', 'ทั่วไป': '#78909c' };
    const PALETTE = ['#8e24aa', '#26a69a', '#ffa726', '#42a5f5', '#ec407a', '#7e57c2', '#9ccc65', '#8d6e63'];
    const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Bangkok' }));
    const hello = hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
    const todayStr = ymd();
    const stat = (icon, cls, k, v, s) => `<div class="kpi ${cls}"><div class="ki">${icon}</div><div><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div></div>`;
    const margin = b => (b.sales ? Math.round((b.profit / b.sales) * 100) + '%' : '-');

    // กราฟแท่ง 14 วัน (SVG)
    const W = 640, H = 190, pad = 24, bw = (W - pad * 2) / 14;
    const max = Math.max(1, ...d.last14.map(x => x.sales));
    const bars = d.last14.map((x, i) => {
      const h = (x.sales / max) * (H - 60), bx = pad + i * bw + 4, by = H - 28 - h, isT = x.date === todayStr;
      return `<rect x="${bx}" y="${by}" width="${bw - 8}" height="${Math.max(h, 1.5)}" rx="5" fill="${isT ? 'url(#gT)' : 'url(#gB)'}"><title>${thaiDate(x.date)} ${baht(x.sales)}</title></rect>
        ${x.sales ? `<text x="${bx + (bw - 8) / 2}" y="${by - 5}" text-anchor="middle" class="bv">${Math.round(x.sales).toLocaleString('th-TH')}</text>` : ''}
        <text x="${bx + (bw - 8) / 2}" y="${H - 10}" text-anchor="middle" class="bl ${isT ? 'bt' : ''}">${Number(x.date.slice(8))}</text>`;
    }).join('');
    const barSvg = `<svg viewBox="0 0 ${W} ${H}" class="chart"><defs>
      <linearGradient id="gB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ab47bc"/><stop offset="1" stop-color="#6a1b9a"/></linearGradient>
      <linearGradient id="gT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#66bb6a"/><stop offset="1" stop-color="#2e7d32"/></linearGradient></defs>
      <line x1="${pad}" y1="${H - 28}" x2="${W - pad}" y2="${H - 28}" stroke="#e3dcec"/>${bars}</svg>`;

    // โดนัทสัดส่วนผู้ซื้อ
    const tot = d.byCust.reduce((a, x) => a + x.amount, 0);
    let ang = -Math.PI / 2;
    const R = 70, r = 44, cx = 90, cy = 90;
    const arc = (a0, a1) => { const big = a1 - a0 > Math.PI ? 1 : 0, p = (rad, a) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
      const [x0, y0] = p(R, a0), [x1, y1] = p(R, a1), [x2, y2] = p(r, a1), [x3, y3] = p(r, a0);
      return `M${x0},${y0} A${R},${R} 0 ${big} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${big} 0 ${x3},${y3} Z`; };
    const slices = d.byCust.map((x, i) => { const a0 = ang, a1 = ang + (x.amount / tot) * Math.PI * 2 * 0.9999; ang = a1; return `<path d="${arc(a0, a1)}" fill="${CUST_COLORS[x.key] || PALETTE[i % 8]}"><title>${Coop.custLabel(x.key)} ${baht(x.amount)}</title></path>`; }).join('');
    const donut = tot ? `<div class="donut"><svg viewBox="0 0 180 180" width="170">${slices}<text x="90" y="86" text-anchor="middle" class="dv">${baht(tot)}</text><text x="90" y="104" text-anchor="middle" class="dl">เดือนนี้</text></svg>
      <div class="legend">${d.byCust.map((x, i) => `<div><i style="background:${CUST_COLORS[x.key] || PALETTE[i % 8]}"></i>${esc(Coop.custLabel(x.key))}<b>${Math.round((x.amount / tot) * 100)}%</b></div>`).join('')}</div></div>` : '<p class="muted">ยังไม่มีการขายเดือนนี้</p>';

    const hbars = (list, valKey, fmt, colorFn) => {
      const mx = Math.max(1, ...list.map(x => x[valKey]));
      return list.map((x, i) => `<div class="hb"><span class="hn">${esc(x.name || x.key)}</span><span class="ht"><span style="width:${(x[valKey] / mx) * 100}%;background:${colorFn(i)}"></span></span><span class="hv">${fmt(x)}</span></div>`).join('');
    };

    $('content').innerHTML = `
      <div class="hero"><div><div class="hh">${hello} ${esc(S.me.name)} 👋</div><div class="hs">${thaiDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · สหกรณ์${esc(S.settings.schoolName || '')}</div></div>
        <div class="qa"><button class="btn" data-go="receive">📥 รับสินค้าเข้า</button><button class="btn" data-go="reports">📄 พิมพ์เอกสาร</button><button class="btn" data-go="products">📦 สินค้า</button></div></div>
      ${shopLine(d.shop, d.unclosedDays)}
      ${reportAlert()}
      ${d.pendingDays.length ? `<div class="alert yellow">🔔 มี <b>${d.pendingDays.length} วัน</b>ที่ปิดร้านแล้วรอครูตรวจ <button class="btn sm yellow" data-go="days">ไปตรวจ</button></div>` : ''}
      <div class="kpis">
        ${stat('💵', 'k1', 'ยอดขายวันนี้', baht(d.today.sales), `${d.today.bills} บิล · กำไร ${baht(d.today.profit)}`)}
        ${stat('📆', 'k2', 'สัปดาห์นี้', baht(d.week.sales), `กำไร ${baht(d.week.profit)} (${margin(d.week)})`)}
        ${stat('🗓️', 'k3', 'เดือนนี้', baht(d.month.sales), `กำไร ${baht(d.month.profit)} · ${d.month.bills} บิล`)}
        ${stat('👥', 'k4', 'สมาชิก', d.memberCount + ' คน', `ทุนสินค้าคงเหลือ ${baht(d.stockValue)}`)}
      </div>
      <div class="dgrid">
        <div class="card span2"><h2>📈 ยอดขาย 14 วันล่าสุด</h2>${barSvg}</div>
        <div class="card"><h2>🧑‍🤝‍🧑 ใครซื้อมากที่สุด (เดือนนี้)</h2>${donut}</div>
        <div class="card"><h2>🏆 สินค้าขายดีเดือนนี้</h2>${d.top.length ? hbars(d.top.slice(0, 6), 'amount', x => baht(x.amount), i => PALETTE[i % 8]) : '<p class="muted">ยังไม่มีการขาย</p>'}</div>
        <div class="card"><h2>🗂️ ยอดขายตามหมวด</h2>${d.byCat.length ? hbars(d.byCat.slice(0, 6), 'amount', x => baht(x.amount), i => PALETTE[(i + 3) % 8]) : '<p class="muted">ยังไม่มีการขาย</p>'}</div>
        <div class="card"><h2>⚠️ ควรสั่งเพิ่ม</h2>${d.lowStock.length ? `<div class="chips">${d.lowStock.map(t => `<span class="chip warnchip">${esc(t.name)} <b>${t.stock}</b></span>`).join('')}</div>` : '<p class="ok">✓ สินค้ายังพอ</p>'}
          <p class="small muted" style="margin-top:10px">ของเสียหาย/หมดอายุเดือนนี้ ${baht(d.lossMonth)}</p></div>
      </div>`;
    $('content').querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  }

  // เตือนบิลที่เวรแจ้งผิด (กันครูลืม) · ใกล้ครบ 14 วันขึ้นสีแดง
  function reportAlert() {
    const L = (S.billReports || []).filter(r => !r.expired);
    if (!L.length) return '';
    const soon = L.filter(r => r.daysLeft <= 3), sum = L.reduce((a, r) => a + num(r.total), 0);
    return `<div class="alert ${soon.length ? '' : 'yellow'}" style="${soon.length ? 'background:#ffebee;color:#b71c1c;border:1px solid #ef9a9a' : ''}">📣 เวรแจ้งบิลผิด <b>${L.length} บิล</b> (${baht(sum)}) รอครูยกเลิก
      ${soon.length ? `<br><b>⏰ ${soon.length} บิลใกล้หมดเวลา</b> (ยกเลิกได้ภายใน 14 วันหลังวันขาย เหลือ ${Math.min(...soon.map(r => r.daysLeft))} วัน)` : ''}
      <button class="btn sm ${soon.length ? 'red' : 'yellow'}" data-go="days">ไปจัดการ</button></div>`;
  }

  // แถบสถานะร้าน + เตือนวันที่เปิดร้านแล้วไม่ได้ปิด
  function shopLine(st, unclosed) {
    if (!st) return '';
    const today = ymd(), bad = (unclosed || []).filter(x => x < today || (x === today && !st.open));
    return `<div class="alert ${st.open ? 'green' : ''}" style="${st.open ? 'background:#e8f5e9;color:#1b5e20' : 'background:#eceff1;color:#37474f'}">${st.open ? '🟢 <b>ร้านเปิดอยู่</b>' : '🔴 <b>ร้านปิดอยู่</b>'} · ${esc(st.reason || '')}${st.open && st.closes ? ' · ปิด ' + esc(st.closes) + ' น.' : ''}${!st.open && st.next ? ' · เปิดครั้งถัดไป ' + esc(st.next) : ''}
        <button class="btn sm" data-go="hours">🕐 จัดการเวลาเปิดร้าน</button></div>
      ${bad.length ? `<div class="alert" style="background:#ffebee;color:#b71c1c;border:1px solid #ef9a9a">🚨 <b>เปิดร้านแล้วไม่ได้ปิดร้าน ${bad.length} วัน:</b> ${bad.map(x => esc(thaiDate(x))).join(', ')}<br><span class="small">นักเรียนไม่ได้กดปิดร้าน/ส่งยอดเงิน · ตามนักเรียนเวรวันนั้น หรือดูในเมนูวันขาย</span> <button class="btn sm red" data-go="days">ไปดูวันขาย</button></div>` : ''}`;
  }

  /* ---------------- เวลาเปิดร้าน ---------------- */
  async function hours() {
    const d = await call('shopInfo'), st = d.shop, ov = d.override, today = ymd(), ed = can();
    const DOW = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
    const dt = s => s ? thaiDate(s.slice(0, 10)) + (s.length > 10 ? ' ' + s.slice(11, 16) + ' น.' : '') : '';
    const ovOn = ov && ov.mode && (!ov.until || ov.until > new Date(Date.now()).toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 16));
    const unc = (d.unclosed || []).filter(x => x < today || (x === today && !st.open));
    $('content').innerHTML = `<h2 class="page">🕐 เวลาเปิดร้าน</h2>
      ${unc.length ? `<div class="alert" style="background:#ffebee;color:#b71c1c;border:1px solid #ef9a9a">🚨 เปิดร้านแล้วไม่ได้ปิด: ${unc.map(x => esc(thaiDate(x))).join(', ')}</div>` : ''}
      <div class="card" style="border-left:6px solid ${st.open ? '#2e7d32' : '#c62828'}">
        <div style="font-size:22px;font-weight:700">${st.open ? '🟢 ร้านเปิดอยู่' : '🔴 ร้านปิดอยู่'}</div>
        <div>${esc(st.reason || '')}${st.open && st.closes ? ' · ปิด ' + esc(st.closes) + ' น.' : ''}${!st.open && st.next ? ' · เปิดครั้งถัดไป <b>' + esc(st.next) + '</b>' : ''}</div>
        ${ovOn ? `<div class="alert yellow" style="margin-top:8px">⚡ คำสั่งฉุกเฉิน: <b>${ov.mode === 'close' ? 'สั่งปิด' : 'เปิดพิเศษ'}</b> ${ov.until ? 'ถึง ' + esc(dt(ov.until)) : '(จนกว่าจะสั่งเปิด)'} · ${esc(ov.reason)} · โดย ${esc(ov.by)}</div>` : ''}
        ${ed ? `<div class="row wrap" style="margin-top:10px;gap:8px">
          <button class="btn red" id="hCloseDay">⛔ ปิดทันที ถึงสิ้นวันนี้</button>
          <button class="btn red" id="hCloseInf">⛔ ปิดจนกว่าจะสั่งเปิด</button>
          <button class="btn green" id="hOpen">🔓 เปิดพิเศษถึงเวลา…</button>
          ${ovOn ? '<button class="btn" id="hClear">↩️ ยกเลิกคำสั่ง กลับไปตามตาราง</button>' : ''}</div>
          <p class="small muted">ใช้ได้เฉพาะผู้มีสิทธิ์แก้ไข · ทุกคำสั่งถูกบันทึกในประวัติด้านล่าง · ร้านที่ถูกสั่งปิด นักเรียนยังปิดร้านนับเงินได้ แต่ขายเพิ่มไม่ได้</p>` : ''}
      </div>
      <div class="card"><h2>📅 เวลาทำการประจำสัปดาห์</h2>
        <table class="t" style="max-width:520px"><tr><th>วัน</th><th>เปิดร้าน</th><th>เวลาเปิด</th><th>เวลาปิด</th></tr>
        ${[1, 2, 3, 4, 5, 6, 0].map(w => { const h = d.hours[w] || d.hours[String(w)]; return `<tr><td>${DOW[w]}</td><td class="c"><input type="checkbox" id="hw${w}" ${h ? 'checked' : ''} ${ro()}></td>
          <td><input type="time" id="ha${w}" value="${h ? h[0] : '07:00'}" ${ro()}></td><td><input type="time" id="hz${w}" value="${h ? h[1] : '15:30'}" ${ro()}></td></tr>`; }).join('')}</table>
        <button class="btn green" id="hSave" style="margin-top:8px" ${ro()}>บันทึกเวลาทำการ</button>
        <p class="small muted">นอกเวลานี้ หน้าร้านจะขึ้นว่า "ร้านปิด" เปิดร้านไม่ได้ และขายเพิ่มไม่ได้ (แต่ปิดร้าน/นับเงินได้เสมอ)</p></div>
      <div class="card"><h2>🗓️ ปฏิทินวันหยุด / เปิดพิเศษ</h2>
        ${ed ? `<div class="formgrid">
          <div><label class="f">ตั้งแต่วันที่</label><input type="date" id="cFrom" value="${today}"></div><div><label class="f">ถึงวันที่</label><input type="date" id="cTo" value="${today}"></div>
          <div><label class="f">ประเภท</label><select id="cMode"><option value="ปิด">ปิดร้าน (วันหยุด/ปิดเทอม/กิจกรรม)</option><option value="เปิดพิเศษ">เปิดพิเศษ (เช่น เสาร์ที่มีเรียนชดเชย)</option></select></div>
          <div id="cTimes" hidden><label class="f">เวลาเปิด–ปิด</label><div class="row"><input type="time" id="cStart" value="08:00"><input type="time" id="cEnd" value="12:00"></div></div>
          <div class="full"><label class="f">หมายเหตุ *</label><input type="text" id="cNote" placeholder="เช่น ปิดภาคเรียน / วันหยุดชดเชย / กีฬาสี"></div></div>
          <button class="btn purple" id="cAdd" style="margin-top:8px">+ เพิ่มในปฏิทิน</button>` : ''}
        <table class="t" style="margin-top:10px"><tr><th>วันที่</th><th>ประเภท</th><th>หมายเหตุ</th><th>โดย</th><th></th></tr>
        ${d.calendar.map(c => `<tr><td>${esc(thaiDate(c.from))}${c.to !== c.from ? ' – ' + esc(thaiDate(c.to)) : ''}</td><td>${c.mode === 'ปิด' ? '<span class="tag red">ปิด</span>' : '<span class="tag green">เปิดพิเศษ ' + esc(c.start) + '–' + esc(c.end) + '</span>'}</td>
          <td>${esc(c.note)}</td><td class="small">${esc(c.by)}</td><td>${ed ? `<button class="btn sm red" data-cd="${esc(c.id)}">ลบ</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ไม่มีรายการ</td></tr>'}</table></div>
      <div class="card"><h2>🔑 รหัสเวร (เครื่องชั่วคราว)</h2>
        <p class="small muted">ใช้เมื่อนักเรียนเวรยืมมือถือเครื่องใหม่ที่ยังไม่ได้ลงทะเบียน · นักเรียนเปิดหน้าร้าน แล้วพิมพ์รหัส 6 หลักนี้ในช่องลงทะเบียน · เครื่องนั้นขายได้ถึง 23:59 น. ของวันนั้นเท่านั้น · 1 วันมี 1 รหัส (สร้างใหม่ = รหัสเดิมใช้ไม่ได้)</p>
        ${ed ? `<div class="row wrap"><input type="date" id="dcDate" value="${today}" min="${today}" style="max-width:180px"><button class="btn purple" id="dcAdd">+ สร้างรหัสเวร</button></div>` : ''}
        <table class="t" style="margin-top:10px"><tr><th>วันที่</th><th>รหัส</th><th>ใช้ไปแล้ว</th><th>สร้างโดย</th><th></th></tr>
        ${d.dutycodes.map(c => `<tr><td>${esc(thaiDate(c.date))}${c.date === today ? ' <span class="tag green">วันนี้</span>' : ''}</td><td><b style="font-size:24px;letter-spacing:4px;font-family:monospace">${esc(c.code)}</b></td><td class="c">${num(c.used)} เครื่อง</td><td class="small">${esc(c.by)}</td>
          <td class="nowrap"><button class="btn sm blue" data-dp="${esc(c.date)}">🖨️ พิมพ์</button> ${ed ? `<button class="btn sm red" data-dd="${esc(c.date)}">ลบ</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ยังไม่มีรหัส</td></tr>'}</table></div>
      <div class="card"><h2>📜 ประวัติคำสั่ง (30 รายการล่าสุด)</h2>
        <table class="t"><tr><th>เวลา</th><th>ผู้สั่ง</th><th>คำสั่ง</th><th>รายละเอียด</th></tr>
        ${d.log.map(l => `<tr><td class="nowrap small">${esc(String(l.at).slice(0, 16))}</td><td class="small">${esc(l.by)}</td><td>${esc(l.action)}</td><td class="small">${esc(l.detail)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">ยังไม่มี</td></tr>'}</table></div>`;
    const again = () => hours();
    const askReason = async (title, extraHtml) => {
      const r = await Swal.fire({ title, html: (extraHtml || '') + '<label class="f" style="text-align:left">เหตุผล *</label><input type="text" id="ovR" class="swal2-input" style="margin:0;width:100%" placeholder="เช่น ไฟดับ / ประชุมผู้ปกครอง / ครูไม่อยู่">',
        showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก', focusConfirm: false,
        preConfirm: () => { const v = $('ovR').value.trim(); if (!v) { Swal.showValidationMessage('ระบุเหตุผล'); return false; } return { reason: v, t: $('ovT') ? $('ovT').value : '' }; } });
      return r.isConfirmed ? r.value : null;
    };
    if (ed) {
      $('hCloseDay').onclick = async () => { const v = await askReason('ปิดร้านทันที ถึงสิ้นวันนี้'); if (!v) return; await save('shopOverride', { mode: 'close', until: today + ' 23:59', reason: v.reason }, 'สั่งปิดร้านแล้ว'); again(); };
      $('hCloseInf').onclick = async () => { const v = await askReason('ปิดร้านจนกว่าจะสั่งเปิด', '<p class="small">ร้านจะปิดทุกวันจนกว่าครูจะกด "ยกเลิกคำสั่ง"</p>'); if (!v) return; await save('shopOverride', { mode: 'close', until: '', reason: v.reason }, 'สั่งปิดร้านแล้ว'); again(); };
      $('hOpen').onclick = async () => {
        const v = await askReason('เปิดร้านพิเศษ (วันนี้)', '<label class="f" style="text-align:left">เปิดได้ถึงเวลา *</label><input type="time" id="ovT" class="swal2-input" style="margin:0;width:100%" value="16:30">');
        if (!v) return; if (!/^\d{2}:\d{2}$/.test(v.t)) return toast('ระบุเวลา', 'warning');
        await save('shopOverride', { mode: 'open', until: today + ' ' + v.t, reason: v.reason }, 'เปิดพิเศษแล้ว'); again();
      };
      if ($('hClear')) $('hClear').onclick = async () => { await save('shopOverride', { mode: 'clear' }, 'กลับไปใช้ตารางเวลาแล้ว'); again(); };
      $('hSave').onclick = async () => {
        const h = {};
        for (let w = 0; w <= 6; w++) if ($('hw' + w).checked) { const a = $('ha' + w).value, z = $('hz' + w).value; if (!a || !z || a >= z) return toast('เวลาวัน' + DOW[w] + 'ไม่ถูกต้อง', 'warning'); h[w] = [a, z]; }
        await save('hoursSave', { hours: h }, 'บันทึกเวลาทำการแล้ว'); again();
      };
      $('cMode').onchange = () => { $('cTimes').hidden = $('cMode').value !== 'เปิดพิเศษ'; };
      $('cAdd').onclick = async () => {
        const b = { from: $('cFrom').value, to: $('cTo').value || $('cFrom').value, mode: $('cMode').value, start: $('cStart').value, end: $('cEnd').value, note: $('cNote').value.trim() };
        if (!b.note) return toast('ระบุหมายเหตุ', 'warning');
        await save('calendarAdd', b, 'เพิ่มในปฏิทินแล้ว'); again();
      };
      $('content').querySelectorAll('[data-cd]').forEach(b => b.onclick = async () => { const c = await Swal.fire({ title: 'ลบรายการปฏิทินนี้?', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828' }); if (!c.isConfirmed) return; await save('calendarDel', { id: b.dataset.cd }, 'ลบแล้ว'); again(); });
      $('dcAdd').onclick = async () => {
        const date = $('dcDate').value || today;
        if (d.dutycodes.some(c => c.date === date)) { const c = await Swal.fire({ icon: 'warning', title: 'มีรหัสของวันนี้แล้ว', text: 'สร้างใหม่แล้วรหัสเดิมจะใช้ลงทะเบียนเครื่องใหม่ไม่ได้ (เครื่องที่ลงทะเบียนไปแล้วยังใช้ได้ถึงสิ้นวัน)', showCancelButton: true, confirmButtonText: 'สร้างใหม่', cancelButtonText: 'ยกเลิก' }); if (!c.isConfirmed) return; }
        const r = await save('dutyCodeCreate', { date });
        await Swal.fire({ icon: 'success', title: 'รหัสเวร ' + thaiDate(date), html: `<div style="font-size:44px;font-weight:700;letter-spacing:8px;font-family:monospace">${esc(r.row.code)}</div><p class="small">ให้นักเรียนพิมพ์ในช่องลงทะเบียนของหน้าร้าน · ใช้ได้เฉพาะ ${esc(thaiDate(date))}</p>` });
        again();
      };
      $('content').querySelectorAll('[data-dd]').forEach(b => b.onclick = async () => { const c = await Swal.fire({ title: 'ลบรหัสเวรวันนี้?', text: 'เครื่องที่ลงทะเบียนไปแล้วยังใช้ได้ถึงสิ้นวัน ถ้าต้องการหยุดเครื่องนั้น ให้ยกเลิกเครื่องในหน้าตั้งค่า', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828' }); if (!c.isConfirmed) return; await save('dutyCodeDel', { date: b.dataset.dd }, 'ลบแล้ว'); again(); });
    }
    $('content').querySelectorAll('[data-dp]').forEach(b => b.onclick = () => {
      const c = d.dutycodes.find(x => x.date === b.dataset.dp), url = new URL('index.html', location.href).href.replace(/index\.html$/, '');
      const slip = `<div class="sl"><div class="h">🔑 รหัสเวรหน้าร้านสหกรณ์</div><div class="d">ใช้ได้เฉพาะ ${esc(thaiDate(c.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</div>
        <div class="c">${esc(c.code)}</div><div class="s">ใช้เมื่อมือถือเครื่องนี้ยังไม่ได้ลงทะเบียน: เปิด ${esc(url)} → พิมพ์รหัสนี้ในช่องลงทะเบียน → ใส่ชื่อเจ้าของเครื่อง<br>เครื่องจะขายได้ถึง 23:59 น. ของวันนี้เท่านั้น · ห้ามให้คนนอกเห็นรหัส</div></div>`;
      openPrint('รหัสเวร ' + c.date, slip + slip, `.sl{border:2px dashed #555;border-radius:10px;padding:14px 18px;margin:0 0 14mm;text-align:center}.h{font-size:22px;font-weight:700}.d{font-size:16px}.c{font-size:64px;font-weight:700;letter-spacing:14px;font-family:monospace;margin:6px 0}.s{font-size:13px;color:#333}`);
    });
  }

  /* ---------------- รายงาน ---------------- */
  function reports() { CoopReports.render($('content'), S, call); }

  /* ---------------- วันขาย ---------------- */
  async function days() {
    await reload();
    const tag = s => s === 'ตรวจแล้ว' ? '<span class="tag green">ตรวจแล้ว</span>' : s === 'รอครูตรวจ' ? '<span class="tag yellow">รอครูตรวจ</span>' : `<span class="tag">${esc(s || '-')}</span>`;
    const RP = S.billReports || [];
    $('content').innerHTML = `<h2 class="page">วันขาย / ตรวจปิดร้าน</h2>
      ${RP.length ? `<div class="card" style="border-left:6px solid #ef6c00"><h2>📣 บิลที่เวรแจ้งผิด รอครูจัดการ (${RP.length})</h2>
        <p class="small muted">ยกเลิกบิล = คืนของเข้าสต็อก ยอดขายไม่นับบิลนี้ (บิลเดิมเก็บไว้เป็นหลักฐาน) · ยกเลิกได้ภายใน 14 วันหลังวันขาย</p>
        <div class="tablebox"><table class="t"><tr><th>วันที่บิล</th><th>ผู้ซื้อ</th><th>รายการ</th><th class="n">ยอด</th><th>เหตุผลที่แจ้ง</th><th>เหลือเวลา</th><th></th></tr>
        ${RP.map(r => `<tr><td>${thaiDate(r.billDate)} ${esc(String(r.billTime).slice(0, 5))}</td><td>${esc(r.who)}</td><td class="small">${esc(r.items)}</td><td class="n">${baht(r.total)}</td>
          <td class="small">${esc(r.reason)}<div class="muted">${esc(r.device)} · ${esc(String(r.at).slice(5, 16))}</div></td>
          <td>${r.expired ? '<span class="tag red">หมดเวลา</span>' : `<span class="tag ${r.daysLeft <= 3 ? 'red' : 'yellow'}">${r.daysLeft} วัน</span>`}</td>
          <td style="white-space:nowrap">${can() ? `${r.expired ? '' : `<button class="btn sm red" data-vb="${esc(r.billId)}" data-why="${esc(r.reason)}">🚫 ยกเลิกบิล</button>`} <button class="btn sm" data-dm="${esc(r.id)}">ไม่ต้องยกเลิก</button>` : ''}</td></tr>`).join('')}
        </table></div>${RP.some(r => r.expired) ? '<p class="small bad">บิลที่หมดเวลา ยกเลิกไม่ได้แล้ว ให้ใช้ตัดสต็อก/รับเข้าปรับยอด แล้วกด "ไม่ต้องยกเลิก"</p>' : ''}</div>` : ''}
      <div class="tablebox"><table class="t"><tr><th>วันที่</th><th>นักเรียนเวร</th><th>เหรัญญิก</th><th class="n">ยอดขาย</th><th class="n">เงินที่นับได้</th><th class="n">ส่วนต่าง</th><th>สถานะ</th><th></th></tr>
      ${S.days.map(d => `<tr><td>${thaiDate(d.date)}</td><td>${esc(d.sellers)}</td><td>${esc(d.treasurer)}${d.treasurerOk === 'ใช่' ? ' ✓' : ''}</td>
        <td class="n">${d.closedAt ? baht(d.salesTotal) : '-'}</td><td class="n">${d.closedAt ? baht(d.cash) : '-'}</td>
        <td class="n ${num(d.diff) ? 'bad' : ''}">${d.closedAt ? baht(d.diff) : '-'}</td><td>${tag(d.status)}${d.verifiedBy ? `<div class="small muted">${esc(d.verifiedBy)}</div>` : ''}${d.closeHistory ? `<div class="small" style="color:#6a1b9a" title="${esc(d.closeHistory)}">🔁 ปิดร้าน ${d.closeHistory.split(' | ').length + 1} รอบ<div class="muted">${d.closeHistory.split(' | ').map(esc).join('<br>')}</div></div>` : ''}${d.flagged ? `<div class="small" style="color:#e65100">⚠️ บิลมีป้ายเตือน ${d.flagged} บิล (กด 🧾 บิล)</div>` : ''}</td>
        <td style="white-space:nowrap"><button class="btn sm" data-bl="${esc(d.date)}">🧾 บิล</button> ${d.status === 'รอครูตรวจ' && can() ? `<button class="btn sm green" data-v="${esc(d.date)}">ยืนยัน</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">ยังไม่มีวันขาย</td></tr>'}
      </table></div>`;
    $('content').querySelectorAll('[data-vb]').forEach(b => b.onclick = async () => { if (await voidBill(b.dataset.vb, b.dataset.why)) days(); });
    $('content').querySelectorAll('[data-bl]').forEach(b => b.onclick = () => billsOfDay(b.dataset.bl));
    $('content').querySelectorAll('[data-dm]').forEach(b => b.onclick = async () => {
      const r = RP.find(x => x.id === b.dataset.dm);
      const c = await Swal.fire({ title: 'ไม่ต้องยกเลิกบิลนี้?', html: `${esc(r.who)} · ${baht(r.total)}<br><span class="small">${esc(r.items)}</span><br><br>ใช้เมื่อตรวจแล้วบิลถูกต้อง หรือแก้ยอดด้วยวิธีอื่นแล้ว`, showCancelButton: true, confirmButtonText: 'ไม่ต้องยกเลิก', cancelButtonText: 'กลับ' });
      if (!c.isConfirmed) return;
      try { await save('dismissReport', { id: r.id }, 'บันทึกแล้ว'); } catch (e) { return; }
      days();
    });
    $('content').querySelectorAll('[data-v]').forEach(b => b.onclick = async () => {
      const d = S.days.find(x => x.date === b.dataset.v);
      const { value, isConfirmed } = await Swal.fire({
        title: 'ยืนยันตรวจวันที่ ' + thaiDate(d.date),
        html: `<p>ยอดขาย ${baht(d.salesTotal)} · เงินที่นับได้ ${baht(d.cash)}<br><b class="${num(d.diff) ? 'bad' : 'ok'}">ส่วนต่าง ${baht(d.diff)}</b></p>`,
        input: 'text', inputPlaceholder: num(d.diff) ? 'หมายเหตุ (เช่น สาเหตุเงินขาด/เกิน)' : 'หมายเหตุ (ถ้ามี)',
        showCancelButton: true, confirmButtonText: 'ยืนยันตรวจแล้ว', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
      });
      if (!isConfirmed) return;
      await save('verifyDay', { date: d.date, note: value }, 'ยืนยันแล้ว');
      days();
    });
  }

  // ยกเลิกบิล (ครู) · คืน true ถ้ายกเลิกสำเร็จ
  async function voidBill(billId, why, info) {
    const { value, isConfirmed } = await Swal.fire({
      icon: 'warning', title: '🚫 ยกเลิกบิลนี้?',
      html: `${info ? `<p>${info}</p>` : ''}<p class="small" style="text-align:left">• ของในบิลคืนเข้าสต็อก<br>• ยอดขาย ใบขายสด ใบสรุป จะไม่นับบิลนี้<br>• วันที่ครูตรวจแล้ว จะกลับเป็น "รอครูตรวจ" (ยอดเปลี่ยน)<br>• บิลเดิมเก็บไว้เป็นหลักฐาน ดูได้ที่ปุ่ม 🧾 บิล</p>`,
      input: 'text', inputValue: why || '', inputPlaceholder: 'เหตุผล เช่น เวรสแกนผิดสินค้า',
      inputValidator: v => (!v || !v.trim() ? 'ต้องใส่เหตุผล' : null),
      showCancelButton: true, confirmButtonText: 'ยกเลิกบิล', cancelButtonText: 'กลับ', confirmButtonColor: '#c62828',
    });
    if (!isConfirmed) return false;
    let r; try { r = await save('voidBill', { billId, reason: value.trim() }); } catch (e) { return false; }
    await reload();
    await Swal.fire({ icon: 'success', title: 'ยกเลิกบิลแล้ว', html: `คืนของเข้าสต็อก · ยอดขายวันที่ ${esc(thaiDate(r.date))} ลดลง ${baht(r.total)}${r.reopened ? '<br><b>วันนี้กลับเป็น "รอครูตรวจ" กรุณายืนยันใหม่</b>' : ''}` });
    return true;
  }
  // รายการบิลของวัน + ปุ่มยกเลิก + บิลที่ยกเลิกแล้ว
  async function billsOfDay(date) {
    busy('กำลังโหลดบิล…');
    let D; try { D = await call('dayBills', { date }); Swal.close(); } catch (e) { Swal.close(); return alertErr(e); }
    const who = b => b.custType === 'สมาชิก' ? esc(b.memberName) + ' <span class="muted">' + esc(b.memberId) + '</span>' : esc(Coop.custLabel(b.custType)) + (b.custType === 'ทั่วไป' && b.memberName && b.memberName !== 'อื่นๆ' ? ': ' + esc(b.memberName) : '');
    const r = await Swal.fire({
      title: '🧾 บิลวันที่ ' + thaiDate(date), width: 900, showConfirmButton: false, showCloseButton: true,
      html: `<div style="max-height:65vh;overflow:auto;text-align:left">
        <p class="small muted">${D.bills.length} บิล · ${baht(D.bills.reduce((a, b) => a + b.total, 0))}${D.canVoid ? '' : ' · <b>เกิน 14 วัน ยกเลิกบิลไม่ได้แล้ว</b>'}</p>
        <table class="t"><tr><th>เวลา</th><th>ผู้ซื้อ</th><th>รายการ</th><th class="n">ยอด</th><th></th></tr>
        ${D.bills.slice().reverse().map(b => `<tr><td>${esc(String(b.time).slice(0, 5))}</td><td>${who(b)}</td>
          <td class="small">${esc(b.items)}${b.flags.length ? `<div style="color:#e65100">⚠️ ${esc(b.flags.join(' · '))}</div>` : ''}${b.report ? `<div style="color:#c62828">📣 เวรแจ้ง: ${esc(b.report)}</div>` : ''}${b.receipt ? `<div class="muted">ใบเสร็จ ${esc(b.receipt)}</div>` : ''}</td>
          <td class="n">${baht(b.total)}</td><td>${can() && D.canVoid && !b.receipt ? `<button class="btn sm ${b.report ? 'red' : ''}" data-x="${esc(b.billId)}">🚫 ยกเลิก</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ไม่มีบิล</td></tr>'}</table>
        ${D.voided.length ? `<h3 style="margin-top:14px">บิลที่ยกเลิกแล้ว (${D.voided.length})</h3><table class="t">
          ${D.voided.map(b => `<tr style="color:#888"><td><s>${esc(String(b.time).slice(0, 5))}</s></td><td><s>${esc(b.memberName)}</s></td><td class="small"><s>${esc(b.items)}</s><div>เหตุผล: ${esc(b.voidReason)} · โดย ${esc(b.voidBy)} ${esc(String(b.voidAt).slice(5, 16))}</div></td><td class="n"><s>${baht(b.total)}</s></td></tr>`).join('')}</table>` : ''}</div>`,
      didOpen: el => el.querySelectorAll('[data-x]').forEach(b => b.onclick = () => Swal.close({ isConfirmed: true, value: b.dataset.x })),
    });
    const id = r && r.value;
    if (!id) return;
    const b = D.bills.find(x => x.billId === id);
    if (await voidBill(id, b.report, `${esc(String(b.time).slice(0, 5))} ${who(b)} · <b>${baht(b.total)}</b><br><span class="small">${esc(b.items)}</span>`)) { if (tab === 'days') days(); billsOfDay(date); }
    else billsOfDay(date);
  }

  /* ---------------- สินค้า ---------------- */
  const CAT_MAIN = [
    ['ทั่วไป', '🍬', 'ขนม นม น้ำ ไอติม ลูกอม'],
    ['สินค้าทางการเกษตร', '🥚', 'ไข่ ปลา ผัก ที่โรงเรียนผลิตหรือนำมาขาย'],
    ['อาหารกลางวัน', '🍲', 'เครื่องปรุง น้ำตาล วัตถุดิบให้แม่ครัว'],
    ['สินค้าสำนักงาน', '✏️', 'ปากกา ดินสอ สี อุปกรณ์การเรียน'],
  ];
  const CAT_ICON = { 'ทั่วไป': '🍬', 'สินค้าทางการเกษตร': '🥚', 'อาหารกลางวัน': '🍲', 'สินค้าสำนักงาน': '✏️' };
  const catLabel = p => `${CAT_ICON[p.category] || '🏷️'} ${esc(p.category || 'ทั่วไป')}${p.category === 'สินค้าทางการเกษตร' && p.agri ? ' · ' + esc(p.agri) : ''}`;
  let prodFilter = '', prodCat = '', showGone = false;
  const ST_TAG = { 'ใช่': '<span class="tag green">✅ เปิดขาย</span>', 'พักขาย': '<span class="tag yellow">⏸️ พักขาย</span>', 'เลิกขาย': '<span class="tag red">⛔ เลิกขาย</span>' };
  const sellable = p => p.active === 'ใช่' || p.active === 'พักขาย';
  async function products() {
    const goneCount = S.products.filter(p => p.active === 'เลิกขาย').length;
    const list = S.products.filter(p => (showGone ? p.active === 'เลิกขาย' : p.active !== 'เลิกขาย') && (!prodCat || p.category === prodCat) && (!prodFilter || (p.name + ' ' + p.code + ' ' + p.barcode).toLowerCase().includes(prodFilter.toLowerCase())));
    const owner = isOwner();
    const actBtns = p => {
      if (!can()) return '';
      const c = esc(p.code), b = [];
      if (p.active === 'ใช่') b.push(`<button class="btn sm yellow" data-st="${c}" data-to="พักขาย" title="ของขาด หามาเติมไม่ได้ชั่วคราว">⏸️ พักขาย</button>`);
      if (p.active === 'พักขาย') b.push(`<button class="btn sm green" data-st="${c}" data-to="ใช่">▶️ เริ่มขาย</button>`);
      if (p.active !== 'เลิกขาย' && num(p.stock) > 0) b.push(`<button class="btn sm" data-tf="${c}" title="แยกเป็นหลายชนิด หรือย้ายไปสินค้าอื่น ไม่มีเงินเข้าออก">🔀 แยก/โอน</button>`);
      if (p.active !== 'เลิกขาย') b.push(`<button class="btn sm red" data-gone="${c}" title="ไม่นำมาขายอีก ประวัติยังอยู่">⛔ เลิกขาย</button>`);
      if (p.active === 'เลิกขาย' && owner) b.push(`<button class="btn sm" data-st="${c}" data-to="พักขาย">↩️ นำกลับมา</button>`);
      if (!p.used) b.push(`<button class="btn sm" data-del="${c}" title="ยังไม่เคยรับเข้า/ขาย ลบได้">🗑️ ลบ</button>`);
      return b.join(' ');
    };
    const cats = [...new Set(S.categories.concat(S.products.map(p => p.category)).filter(Boolean))];
    $('content').innerHTML = `<h2 class="page">สินค้า</h2>
      <div class="toolbar">
        <input type="search" id="pq" placeholder="ค้นหาชื่อ/รหัส" value="${esc(prodFilter)}">
        <button class="btn green" id="pAdd" ${ro()}>+ เพิ่มสินค้า</button>
        <button class="btn blue" id="pQR">🏷️ พิมพ์สติกเกอร์ QR</button>
        <button class="btn yellow" id="pShelf">🪧 พิมพ์ป้ายราคาชั้นวาง</button>
        <button class="btn purple" id="pCat">📖 พิมพ์แคตตาล็อกสแกน</button>
        <button class="btn" id="pList">🖨️ พิมพ์รายการสินค้า</button>
        <button class="btn" id="pCheck" title="เทียบยอดคงเหลือกับบัตรคุมทุกสินค้า">🔍 ตรวจยอดคงเหลือ</button>
      </div>
      <div class="chips" style="margin:-4px 0 10px"><button class="chip ${prodCat ? '' : 'on'}" data-pc="">ทั้งหมด (${S.products.filter(p => p.active !== 'เลิกขาย').length})</button>${cats.map(c => `<button class="chip ${prodCat === c ? 'on' : ''}" data-pc="${esc(c)}">${CAT_ICON[c] || '🏷️'} ${esc(c)} (${S.products.filter(p => p.category === c && p.active !== 'เลิกขาย').length})</button>`).join('')}
        <button class="chip ${showGone ? 'on' : ''}" id="pGone" style="margin-left:auto">⛔ ที่เลิกขาย (${goneCount})</button></div>
      ${showGone ? '<p class="small muted">สินค้าที่เลิกขาย: ไม่แสดงที่หน้าร้าน ประวัติการขายและเอกสารย้อนหลังยังอยู่ครบ</p>' : ''}
      <div class="tablebox"><table class="t"><tr><th></th><th>รหัส</th><th>ชื่อสินค้า</th><th>หมวด</th><th class="n">ราคาขาย</th><th class="n">ต้นทุนเฉลี่ย</th><th class="n">คงเหลือ</th><th>สถานะ</th><th></th></tr>
      ${list.map(p => `<tr><td>${photoEl(p.photo)}</td><td>${esc(p.code)}${p.barcode ? `<div class="small muted">${esc(p.barcode)}</div>` : ''}</td>
        <td><b>${esc(p.name)}</b>${p.packSize > 1 ? `<div class="small muted">${esc(p.packName)} ละ ${p.packSize} ${esc(p.unit)} · ${baht(p.packPrice)}</div>` : ''}</td>
        <td class="nowrap">${catLabel(p)}${p.group ? `<div class="small muted">${esc(p.group)}</div>` : ''}</td>
        <td class="n">${baht(p.price)}</td><td class="n">${num(p.avgCost).toFixed(2)}</td>
        <td class="n ${num(p.stock) <= num(p.reorder) ? 'bad' : ''}">${num(p.stock)} ${esc(p.unit)}</td>
        <td class="nowrap">${ST_TAG[p.active] || ST_TAG['พักขาย']}</td>
        <td style="white-space:nowrap"><button class="btn sm" data-e="${esc(p.code)}" ${ro()}>แก้ไข</button> <button class="btn sm" data-c="${esc(p.code)}">บัตรคุม</button> ${actBtns(p)}</td></tr>`).join('') || `<tr><td colspan="9" class="muted">${showGone ? 'ไม่มีสินค้าที่เลิกขาย' : 'ยังไม่มีสินค้า'}</td></tr>`}
      </table></div>`;
    $('pq').oninput = e => { prodFilter = e.target.value; const pos = e.target.selectionStart; products(); $('pq').focus(); $('pq').setSelectionRange(pos, pos); };
    $('content').querySelectorAll('[data-pc]').forEach(b => b.onclick = () => { prodCat = b.dataset.pc; products(); });
    $('pAdd').onclick = () => productForm(null);
    $('pQR').onclick = printQR;
    $('pCheck').onclick = stockCheck;
    $('pList').onclick = () => printProdList(list, showGone ? 'สินค้าที่เลิกขาย' : prodCat ? 'หมวด' + prodCat : 'ทุกหมวด', prodFilter);
    $('pShelf').onclick = printShelf;
    $('pCat').onclick = printCatalog;
    $('content').querySelectorAll('[data-e]').forEach(b => b.onclick = () => productForm(S.products.find(p => p.code === b.dataset.e)));
    $('content').querySelectorAll('[data-c]').forEach(b => b.onclick = () => productCard(b.dataset.c));
    $('pGone').onclick = () => { showGone = !showGone; products(); };
    $('content').querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
      const p = S.products.find(x => x.code === b.dataset.st), to = b.dataset.to;
      const msg = { 'ใช่': 'เริ่มขาย: กลับมาแสดงที่หน้าร้าน', 'พักขาย': 'พักขาย: ซ่อนจากหน้าร้านชั่วคราว (ของขาด) กด "เริ่มขาย" ได้เมื่อมีของ' }[to];
      const c = await Swal.fire({ icon: 'question', title: p.name, text: msg, showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#6a1b9a' });
      if (!c.isConfirmed) return;
      await save('setProductActive', { code: p.code, status: to }, 'บันทึกแล้ว');
      await reload(); products();
    });
    $('content').querySelectorAll('[data-tf]').forEach(b => b.onclick = () => transferDlg(S.products.find(x => x.code === b.dataset.tf)));
    $('content').querySelectorAll('[data-gone]').forEach(b => b.onclick = () => discontinue(S.products.find(x => x.code === b.dataset.gone)));
    $('content').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const p = S.products.find(x => x.code === b.dataset.del);
      const c = await Swal.fire({ icon: 'warning', title: 'ลบ ' + p.name + '?', text: 'สินค้านี้ยังไม่เคยรับเข้าหรือขาย ลบแล้วหายจากระบบ (ใช้กรณีสร้างผิดหรือสร้างซ้ำ)', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828' });
      if (!c.isConfirmed) return;
      await save('deleteProduct', { code: p.code }, 'ลบแล้ว');
      await reload(); products();
    });
  }

  async function productForm(p) {
    const isNew = !p;
    p = p || { category: '', unit: 'ชิ้น', reorder: 5 };
    let photo;   // undefined = ไม่เปลี่ยน
    const { isConfirmed, value } = await Swal.fire({
      title: isNew ? 'เพิ่มสินค้า' : 'แก้ไข ' + p.code, width: 640,
      html: `<div class="formgrid">
        <div class="full" style="display:flex;gap:10px;align-items:center"><span id="fPhotoPrev">${photoEl(p.photo, 'avatar')}</span>
          <label class="btn sm">📷 ถ่าย/เลือกรูป<input type="file" id="fPhoto" accept="image/*" capture="environment" hidden></label>
          <button type="button" class="btn sm red" id="fPhotoDel">ลบรูป</button><span class="small muted">ไม่บังคับ</span></div>
        <div class="full"><label class="f">ชื่อสินค้า *</label><input type="text" id="fName" value="${esc(p.name || '')}"></div>
        <div><label class="f">หน่วยนับ</label><input type="text" id="fUnit" value="${esc(p.unit || '')}" placeholder="ห่อ / กล่อง / ฟอง"></div>
        <div><label class="f">ราคาขาย (บาท) *</label><input type="number" id="fPrice" min="0" step="any" value="${p.price === undefined ? '' : p.price}"></div>
        <div class="full"><label class="f">หมวดสินค้า *</label><div class="catpick">${CAT_MAIN.map(([c, ic, d]) => `<button type="button" class="catopt" data-cat="${esc(c)}"><span>${ic}</span><b>${esc(c)}</b><small>${esc(d)}</small></button>`).join('')}
          <button type="button" class="catopt" data-cat="__other"><span>➕</span><b>อื่นๆ (ระบุเอง)</b><small>ไม่เข้าหมวดไหนเลย</small></button></div></div>
        <div class="full" id="fAgriBox" hidden><label class="f">ชนิดสินค้าเกษตร (แยกช่องในสมุดเงินสด)</label><div class="chips">${(S.agriTypes || ['ไข่', 'ปลา', 'ผัก', 'อื่นๆ']).map(a => `<button type="button" class="chip" data-agri="${esc(a)}">${esc(a)}</button>`).join('')}</div></div>
        <div class="full" id="fCatOtherBox" hidden><label class="f">ชื่อหมวด</label><input type="text" id="fCatOther" list="catList" placeholder="พิมพ์ชื่อหมวดเอง"><datalist id="catList">${S.categories.filter(c => !CAT_ICON[c]).map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <div><label class="f">กลุ่มในใบสรุปการขาย</label><input type="text" id="fGroup" value="${esc(p.group || '')}" placeholder="เช่น ขนม, น้ำ, ไอติม"></div>
        <div><label class="f">บาร์โค้ดจากโรงงาน (ถ้ามี)</label><input type="text" id="fBarcode" value="${esc(p.barcode || '')}"></div>
        <div><label class="f">จุดเตือนสั่งซื้อ (เหลือไม่เกิน)</label><input type="number" id="fReorder" min="0" value="${num(p.reorder)}"></div>
        <div class="full"><label class="f">คำอธิบาย</label><input type="text" id="fDesc" value="${esc(p.desc || '')}"></div>
        <div class="full" style="margin-top:8px"><b class="small">ขายเป็นหน่วยใหญ่ได้ด้วย (ไม่บังคับ) เช่น ไข่ขายเป็นแผง</b></div>
        <div><label class="f">ชื่อหน่วยใหญ่</label><input type="text" id="fPackName" value="${esc(p.packName || '')}" placeholder="แผง"></div>
        <div><label class="f">1 หน่วยใหญ่ = กี่หน่วยนับ</label><input type="number" id="fPackSize" min="0" value="${p.packSize || ''}" placeholder="30"></div>
        <div><label class="f">ราคาหน่วยใหญ่</label><input type="number" id="fPackPrice" min="0" step="any" value="${p.packPrice || ''}" placeholder="120"></div>
        ${isNew ? '<p class="full small muted">ต้นทุนและจำนวน กรอกตอน "รับสินค้าเข้า"</p>' : ''}
      </div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
      didOpen: () => {
        let cat = p.category || '', agri = p.agri || '';
        const paint = () => {
          const main = !!CAT_ICON[cat];
          document.querySelectorAll('.catopt').forEach(b => b.classList.toggle('on', b.dataset.cat === (main || !cat ? cat : '__other')));
          $('fAgriBox').hidden = cat !== 'สินค้าทางการเกษตร';
          $('fCatOtherBox').hidden = main || !cat;
          document.querySelectorAll('[data-agri]').forEach(b => b.classList.toggle('on', b.dataset.agri === agri));
        };
        document.querySelectorAll('.catopt').forEach(b => b.onclick = () => {
          if (b.dataset.cat === '__other') { cat = $('fCatOther').value.trim() || ' '; $('fCatOtherBox').hidden = false; paint(); $('fCatOther').focus(); }
          else { cat = b.dataset.cat; if (cat === 'สินค้าทางการเกษตร' && !agri) agri = ''; paint(); }
        });
        $('fCatOther').oninput = e => { cat = e.target.value.trim() || ' '; };
        document.querySelectorAll('[data-agri]').forEach(b => b.onclick = () => { agri = b.dataset.agri; paint(); });
        if (cat && !CAT_ICON[cat]) $('fCatOther').value = cat;
        paint();
        window.__pf = () => ({ cat: cat.trim(), agri });
        $('fPhoto').onchange = async e => {
          const f = e.target.files[0]; if (!f) return;
          try { photo = await resizeImage(f, 480); $('fPhotoPrev').innerHTML = photoEl(photo, 'avatar'); } catch (er) { alertErr(er); }
        };
        $('fPhotoDel').onclick = () => { photo = ''; $('fPhotoPrev').innerHTML = photoEl('', 'avatar'); };
      },
      preConfirm: () => {
        const name = $('fName').value.trim(), price = $('fPrice').value;
        if (!name) return Swal.showValidationMessage('กรอกชื่อสินค้า');
        if (price === '' || num(price) < 0) return Swal.showValidationMessage('กรอกราคาขาย');
        const ps = num($('fPackSize').value);
        if (ps > 1 && (!$('fPackName').value.trim() || !(num($('fPackPrice').value) > 0))) return Swal.showValidationMessage('หน่วยใหญ่: กรอกชื่อและราคาให้ครบ');
        const pf = window.__pf();
        if (!pf.cat) return Swal.showValidationMessage('เลือกหมวดสินค้า');
        if (pf.cat === 'สินค้าทางการเกษตร' && !pf.agri) return Swal.showValidationMessage('เลือกชนิดสินค้าเกษตร (ไข่ / ปลา / ผัก / อื่นๆ)');
        return {
          code: p.code, name, price: num(price), unit: $('fUnit').value.trim(), category: pf.cat, agri: pf.agri, group: $('fGroup').value.trim(),
          barcode: $('fBarcode').value.trim(), reorder: num($('fReorder').value), desc: $('fDesc').value.trim(),
          packName: $('fPackName').value.trim(), packSize: ps, packPrice: num($('fPackPrice').value), photo,
        };
      },
    });
    if (!isConfirmed) return;
    const r = await save('saveProduct', { product: value }, 'บันทึกสินค้าแล้ว');
    await reload(); products();
    if (isNew) toast('เพิ่มแล้ว รหัส ' + r.code + ' · ไปที่ "รับสินค้าเข้า" เพื่อใส่จำนวนและต้นทุน');
  }

  async function productCard(code) {
    busy('กำลังโหลด…');
    let r;
    try { r = await call('productCard', { code }); Swal.close(); } catch (e) { Swal.close(); return alertErr(e); }
    const p = r.product;
    Swal.fire({
      title: 'บัญชีคุมสินค้า', width: 720,
      html: `<div style="text-align:left"><b>${esc(p.name)}</b> · หน่วยนับ ${esc(p.unit)} · ต้นทุนเฉลี่ย ${num(p.avgCost).toFixed(2)} บาท</div>
        <div class="tablebox" style="margin-top:8px;max-height:55vh"><table class="t"><tr><th>วัน เดือน ปี</th><th class="n">รับ</th><th class="n">จ่าย</th><th class="n">คงเหลือ</th><th>หมายเหตุ</th></tr>
        ${r.rows.map(x => `<tr><td>${thaiDate(x.date)}</td><td class="n">${x.in || ''}</td><td class="n">${x.out || ''}</td><td class="n"><b>${x.balance}</b></td><td class="small">${esc(x.note)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ยังไม่มีความเคลื่อนไหว</td></tr>'}</table></div>`,
      confirmButtonText: 'ปิด', confirmButtonColor: '#6a1b9a',
    });
  }

  function openPrint(title, body, css) {
    const w = window.open('', '_blank');
    if (!w) return alertErr(new Error('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ ให้อนุญาตป๊อปอัปของเว็บนี้'));
    w.document.write(`<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"><title>${esc(title)}</title><style>
      @page { size: A4; margin: 8mm; } body { font-family: "Sarabun","TH Sarabun New","Leelawadee UI",sans-serif; margin: 0; }
      .grid { display: flex; flex-wrap: wrap; } svg { display: block; } ${css}</style></head><body>${body}
      <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
    w.document.close();
  }

  // ---- ลำดับสินค้า: รหัส / ชื่อ / ราคา / จัดเอง (จัดเองจำไว้ในตั้งค่า) ----
  const natCode = (a, b) => String(a.code).localeCompare(String(b.code), 'th', { numeric: true });
  function prodOrder() { try { const a = JSON.parse((S.settings && S.settings.prodOrder) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  // ลำดับจัดเองฉบับเต็ม: ที่จัดไว้ก่อน แล้วต่อด้วยสินค้าที่ยังไม่ได้จัด (ตามรหัส)
  function customOrder(list) {
    const ord = prodOrder().filter(c => list.some(p => p.code === c));
    return ord.concat(list.filter(p => !ord.includes(p.code)).sort(natCode).map(p => p.code));
  }
  function sortProducts(list, mode, order) {
    const a = list.slice();
    if (mode === 'name') return a.sort((x, y) => x.name.localeCompare(y.name, 'th') || natCode(x, y));
    if (mode === 'price') return a.sort((x, y) => num(x.price) - num(y.price) || x.name.localeCompare(y.name, 'th'));
    if (mode === 'custom') { const o = order || customOrder(list); return a.sort((x, y) => o.indexOf(x.code) - o.indexOf(y.code)); }
    return a.sort(natCode);
  }
  const SORTS = [['code', 'ตามรหัส'], ['name', 'ตามชื่อ ก–ฮ'], ['price', 'ตามราคา'], ['custom', 'จัดเอง ↑↓']];
  const PRINTED_COL = { cat: 'printedCat', qr: 'printedQR', shelf: 'printedShelf' };
  const shortDate = d => d ? thaiDate(d, { day: 'numeric', month: 'short' }) : '';

  // หน้าต่างเลือกสินค้าสำหรับพิมพ์: ค้นหา · หมวด · เฉพาะที่ยังไม่เคยพิมพ์ · เรียงลำดับ (จัดเองได้)
  // opts: { qty: true = ระบุจำนวนดวง, kind: 'cat'|'qr'|'shelf', extraHtml, readExtra() }
  async function pickProducts(title, opts) {
    opts = typeof opts === 'object' ? opts : { qty: !!opts };
    const withQty = !!opts.qty, col = PRINTED_COL[opts.kind];
    const list = S.products.filter(sellable);
    const cats = [...new Set(list.map(p => p.category || 'ทั่วไป'))];
    const rows = [];   // แถวที่เลือกได้ (สติกเกอร์แยกหน่วยใหญ่เป็นอีกแถว)
    list.forEach(p => { rows.push({ key: p.code, p, pack: false }); if (withQty && p.packSize > 1) rows.push({ key: p.code + '.L', p, pack: true }); });
    const sel = new Set(), qty = {};
    rows.forEach(r => { qty[r.key] = r.pack ? 5 : Math.max(1, Math.min(60, num(r.p.stock) || 1)); });
    let q = '', cat = '', mode = LS.get('pickSort', 'code'), order = customOrder(list), orderChanged = false;
    if (!SORTS.some(x => x[0] === mode)) mode = 'code';
    const visible = () => sortProducts(list, mode, order).filter(p => (!cat || (p.category || 'ทั่วไป') === cat) && (!q || (p.name + ' ' + p.code).toLowerCase().includes(q.toLowerCase())));
    const render = () => {
      const vis = visible(), canMove = mode === 'custom';
      $('pkBody').innerHTML = vis.map((p, i) => rows.filter(r => r.p === p).map(r => {
        const pr = col && !r.pack ? (p[col] ? `<span class="tag">พิมพ์ล่าสุด ${esc(shortDate(p[col]))}</span>` : '<span class="tag green">🆕 ยังไม่เคยพิมพ์</span>') : '';
        return `<tr><td><input type="checkbox" class="pk" data-k="${esc(r.key)}" ${sel.has(r.key) ? 'checked' : ''}></td>
          <td style="text-align:left">${esc(p.name)}${r.pack ? ' (' + esc(p.packName) + ')' : ''} <span class="small muted">${esc(r.key)} · ${num(r.pack ? p.packPrice : p.price)} บาท</span> ${pr}</td>
          ${withQty ? `<td class="n"><input type="number" class="pq" data-k="${esc(r.key)}" min="1" value="${qty[r.key]}" style="width:70px"></td>` : ''}
          ${canMove ? `<td class="nowrap">${r.pack ? '' : `<button type="button" class="btn sm" data-up="${esc(p.code)}" ${i ? '' : 'disabled'}>↑</button><button type="button" class="btn sm" data-dn="${esc(p.code)}" ${i < vis.length - 1 ? '' : 'disabled'}>↓</button>`}</td>` : ''}</tr>`;
      }).join('')).join('') || `<tr><td colspan="4" class="muted">ไม่พบสินค้า</td></tr>`;
      $('pkHead').innerHTML = `<th></th><th>สินค้า</th>${withQty ? '<th class="n">จำนวนดวง</th>' : ''}${canMove ? '<th>เลื่อน</th>' : ''}`;
      $('pkCount').textContent = 'เลือกแล้ว ' + sel.size + ' รายการ';
      $('pkHint').hidden = !canMove;
      document.querySelectorAll('#pkBody .pk').forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.k) : sel.delete(c.dataset.k); $('pkCount').textContent = 'เลือกแล้ว ' + sel.size + ' รายการ'; });
      document.querySelectorAll('#pkBody .pq').forEach(c => c.oninput = () => { qty[c.dataset.k] = Math.max(1, Math.min(500, num(c.value) || 1)); });
      const move = (code, d) => {   // เลื่อนข้ามสินค้าที่เห็นอยู่ตัวถัดไป
        const vc = vis.map(p => p.code), i = vc.indexOf(code), t = vc[i + d];
        if (t === undefined) return;
        order.splice(order.indexOf(code), 1);
        order.splice(order.indexOf(t) + (d > 0 ? 1 : 0), 0, code);
        orderChanged = true; render();
      };
      document.querySelectorAll('#pkBody [data-up]').forEach(b => b.onclick = () => move(b.dataset.up, -1));
      document.querySelectorAll('#pkBody [data-dn]').forEach(b => b.onclick = () => move(b.dataset.dn, 1));
    };
    const { isConfirmed, value } = await Swal.fire({
      title, width: 720, focusConfirm: false,
      html: `<div style="text-align:left">
        <div class="row wrap" style="gap:6px;margin-bottom:6px"><input type="text" id="pkQ" placeholder="🔍 ค้นหาชื่อ/รหัส" style="flex:1;min-width:160px">
          <select id="pkSort" style="width:auto">${SORTS.map(([k, l]) => `<option value="${k}" ${k === mode ? 'selected' : ''}>เรียง${l}</option>`).join('')}</select></div>
        <div class="chips" style="margin-bottom:6px"><button type="button" class="chip on" data-pkc="">ทั้งหมด (${list.length})</button>${cats.map(c => `<button type="button" class="chip" data-pkc="${esc(c)}">${CAT_ICON[c] || '🏷️'} ${esc(c)} (${list.filter(p => (p.category || 'ทั่วไป') === c).length})</button>`).join('')}</div>
        <div class="toolbar" style="margin-bottom:6px"><button type="button" class="btn sm" id="selAll">✅ เลือกที่เห็นทั้งหมด</button><button type="button" class="btn sm" id="selNone">⬜ ไม่เลือกเลย</button>
          ${col ? '<button type="button" class="btn sm green" id="selNew">🆕 เลือกเฉพาะที่ยังไม่เคยพิมพ์</button>' : ''}<span class="small muted" id="pkCount"></span></div>
        <p class="small muted" id="pkHint" hidden style="margin:0 0 4px">กด ↑ ↓ เพื่อจัดลำดับ · ลำดับนี้จะถูกจำไว้ใช้ครั้งต่อไป (แก้ได้ในหน้าตั้งค่า)</p>
        <div class="tablebox" style="max-height:46vh"><table class="t"><thead><tr id="pkHead"></tr></thead><tbody id="pkBody"></tbody></table></div>
        ${opts.extraHtml || ''}</div>`,
      showCancelButton: true, confirmButtonText: '🖨️ พิมพ์', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#1565c0',
      didOpen: () => {
        render();
        $('pkQ').oninput = () => { q = $('pkQ').value.trim(); render(); };
        $('pkSort').onchange = () => { mode = $('pkSort').value; LS.set('pickSort', mode); render(); };
        document.querySelectorAll('[data-pkc]').forEach(b => b.onclick = () => { cat = b.dataset.pkc; document.querySelectorAll('[data-pkc]').forEach(x => x.classList.toggle('on', x === b)); render(); });
        $('selAll').onclick = () => { visible().forEach(p => rows.filter(r => r.p === p).forEach(r => sel.add(r.key))); render(); };
        $('selNone').onclick = () => { sel.clear(); render(); };
        if ($('selNew')) $('selNew').onclick = () => { sel.clear(); rows.forEach(r => { if (!r.p[col]) sel.add(r.key); }); render(); toast(sel.size ? 'เลือกสินค้าที่ยังไม่เคยพิมพ์ ' + sel.size + ' รายการ (ติ๊กเพิ่มตัวเก่าได้)' : 'พิมพ์ครบทุกรายการแล้ว', sel.size ? 'success' : 'info'); };
      },
      preConfirm: () => {
        if (!sel.size) return Swal.showValidationMessage('เลือกสินค้าอย่างน้อย 1 รายการ');
        const sorted = sortProducts(list, mode, order);
        const picked = [];
        sorted.forEach(p => rows.filter(r => r.p === p && sel.has(r.key)).forEach(r => picked.push({ key: r.key, qty: withQty ? qty[r.key] : 1, p })));
        return { picked, extra: opts.readExtra ? opts.readExtra() : null };
      },
    });
    if (!isConfirmed) return null;
    if (orderChanged) call('saveProdOrder', { list: order }).then(r => { S.settings.prodOrder = JSON.stringify(r.prodOrder); }).catch(() => toast('บันทึกลำดับไม่สำเร็จ', 'warning'));
    return value;
  }
  // จำวันที่พิมพ์ (ไม่ต้องรอ ไม่กวนผู้ใช้)
  function markPrinted(kind, picked) {
    const codes = [...new Set(picked.map(x => x.p.code))], col = PRINTED_COL[kind], d = ymd();
    S.products.forEach(p => { if (codes.includes(p.code)) p[col] = d; });
    call('markPrinted', { kind, codes }).catch(() => {});
  }

  async function transferDlg(src) {
    const avg = num(src.avgCost), stock = num(src.stock);
    const r2 = n => Math.round(n * 100) / 100, r4 = n => Math.round(n * 10000) / 10000;
    const rows = [{ t: '', sq: '', q: '', c: '', cEdit: false, price: '' }, { t: '', sq: '', q: '', c: '', cEdit: false, price: '' }];
    const opts = S.products.filter(p => sellable(p) && p.code !== src.code).map(p => `<option value="${esc(p.code)} · ${esc(p.name)}">`).join('');
    const known = v => S.products.find(p => p.code === codeFromPicker(v) && p.code !== src.code && sellable(p));
    const fill = r => { const q = num(r.q), sq = num(r.sq) || q; if (!r.cEdit) r.c = q > 0 ? r4(sq * avg / q) : ''; };
    const sums = () => { let sq = 0, v = 0; rows.forEach(r => { const q = num(r.q); if (q > 0) { sq += num(r.sq) || q; v += q * num(r.c); } }); return { sq: r2(sq), v: r2(v), out: r2(r2(sq) * avg) }; };
    const draw = () => {
      const t = sums(), okQ = t.sq <= stock + 0.0001, okV = Math.abs(t.v - t.out) <= 0.05 * rows.length + 0.01;
      $('tfRows').innerHTML = rows.map((r, i) => { const k = known(r.t), isNew = r.t.trim() && !k; return `<tr>
        <td><input list="tfList" data-i="${i}" data-k="t" value="${esc(r.t)}" placeholder="เลือกสินค้า หรือพิมพ์ชื่อใหม่" style="min-width:170px">
          ${isNew ? `<div class="small" style="color:#2e7d32">🆕 สร้างใหม่ · ราคาขาย <input type="number" min="0" step="any" data-i="${i}" data-k="price" value="${esc(r.price)}" style="width:70px"> บาท/${esc(src.unit)}</div>` : k ? `<div class="small muted">คงเหลือ ${num(k.stock)} ${esc(k.unit)} · ทุนเดิม ${num(k.avgCost)}</div>` : ''}</td>
        <td><input type="number" min="0" step="any" data-i="${i}" data-k="sq" value="${esc(r.sq)}" placeholder="${esc(r.q) || ''}" style="width:70px"></td>
        <td><input type="number" min="0" step="any" data-i="${i}" data-k="q" value="${esc(r.q)}" style="width:70px"></td>
        <td><input type="number" min="0" step="any" data-i="${i}" data-k="c" value="${esc(r.c)}" style="width:80px"></td>
        <td class="n">${baht(num(r.q) * num(r.c))}</td></tr>`; }).join('');
      $('tfSum').innerHTML = `ตัดจาก ${esc(src.name)} <b style="color:${okQ ? 'inherit' : '#c62828'}">${t.sq}</b> / ${stock} ${esc(src.unit)} · มูลค่าที่โอนออก <b>${baht(t.out)}</b> · มูลค่ารับเข้ารวม <b style="color:${okV ? '#2e7d32' : '#c62828'}">${baht(t.v)}</b> ${okV ? '✅' : '❌ ต้องเท่ากัน'}`;
      $('tfRows').querySelectorAll('[data-i]').forEach(inp => inp.onchange = () => {
        const r = rows[inp.dataset.i], k = inp.dataset.k; r[k] = inp.value;
        if (k === 'c') r.cEdit = inp.value !== ''; else fill(r);
        draw();
      });
    };
    const res = await Swal.fire({
      title: '🔀 แยก/โอนสินค้า', width: 820,
      html: `<div style="text-align:left"><p class="small" style="margin-top:0"><b>${esc(src.code)} ${esc(src.name)}</b> คงเหลือ ${stock} ${esc(src.unit)} · ทุนเฉลี่ย ${avg} บาท/${esc(src.unit)}</p>
        <p class="small muted">ย้ายของไปสินค้าอื่น <b>ไม่ลงสมุดเงินสด ไม่เกิดขาดทุน</b> มูลค่าทุนรวมเท่าเดิม · ช่อง "ตัดจากต้นทาง" เว้นว่างได้ถ้าเท่ากับจำนวนที่ได้ (ใช้ตอนแยกหน่วย เช่น ไข่ 1 แผง → 30 ฟอง) · ทุน/หน่วยคิดจากทุนเฉลี่ยเดิมให้ แก้เองได้ถ้ารู้ทุนจริง แต่รวมแล้วต้องเท่าเดิม</p>
        <datalist id="tfList">${opts}</datalist>
        <div class="tablebox"><table class="t"><tr><th>ไปเป็นสินค้า</th><th>ตัดจากต้นทาง</th><th>จำนวนที่ได้</th><th>ทุน/หน่วย</th><th class="n">มูลค่า</th></tr><tbody id="tfRows"></tbody></table></div>
        <button type="button" class="btn sm" id="tfAdd" style="margin-top:6px">+ เพิ่มแถว</button>
        <p id="tfSum" class="small" style="margin:10px 0 4px"></p>
        <label class="f">หมายเหตุ</label><input type="text" id="tfNote" placeholder="เช่น แยกลิขวิดแบบน้ำกับแบบเทป"></div>`,
      showCancelButton: true, confirmButtonText: 'บันทึกการโอน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#6a1b9a',
      didOpen: () => { draw(); $('tfAdd').onclick = () => { rows.push({ t: '', sq: '', q: '', c: '', cEdit: false, price: '' }); draw(); }; },
      preConfirm: () => {
        const use = rows.filter(r => r.t.trim() && num(r.q) > 0);
        if (!use.length) return Swal.showValidationMessage('ระบุสินค้าปลายทางและจำนวนอย่างน้อย 1 แถว');
        if (rows.some(r => num(r.q) > 0 && !r.t.trim())) return Swal.showValidationMessage('มีแถวที่ใส่จำนวนแต่ยังไม่เลือกสินค้า');
        for (const r of use) if (!known(r.t) && !(r.price !== '' && num(r.price) >= 0)) return Swal.showValidationMessage('ใส่ราคาขายของสินค้าใหม่ "' + r.t.trim() + '"');
        const names = use.map(r => known(r.t) ? known(r.t).code : r.t.trim().toLowerCase());
        if (new Set(names).size !== names.length) return Swal.showValidationMessage('มีสินค้าปลายทางซ้ำกัน');
        const t = sums();
        if (t.sq > stock + 0.0001) return Swal.showValidationMessage('ตัดจากต้นทางเกินคงเหลือ');
        if (Math.abs(t.v - t.out) > 0.05 * rows.length + 0.01) return Swal.showValidationMessage('มูลค่ารับเข้ารวมต้องเท่ากับมูลค่าที่โอนออก ' + baht(t.out));
        return { use, note: $('tfNote').value.trim() };
      },
    });
    if (!res.isConfirmed) return;
    const lines = [];
    for (const r of res.value.use) {
      let code = known(r.t) && known(r.t).code;
      if (!code) code = (await save('saveProduct', { product: { name: r.t.trim(), price: num(r.price), unit: src.unit, category: src.category, agri: src.agri, group: src.group } })).code;
      lines.push({ code, qty: num(r.q), srcQty: num(r.sq) || num(r.q), unitCost: num(r.c) });
    }
    const out = await save('transferStock', { from: src.code, lines, note: res.value.note });
    await reload();
    const left = num((S.products.find(x => x.code === src.code) || {}).stock);
    if (Math.abs(left) < 0.0001 && src.active !== 'เลิกขาย') {
      const c = await Swal.fire({ icon: 'success', title: 'โอนแล้ว ' + out.qty + ' ' + src.unit, html: `${esc(src.name)} เหลือ 0 แล้ว<br>ต้องการ <b>เลิกขาย</b> ${esc(src.name)} เลยไหม? (ประวัติยังอยู่ครบ)`, showCancelButton: true, confirmButtonText: '⛔ เลิกขาย', cancelButtonText: 'ยังไม่', confirmButtonColor: '#c62828' });
      if (c.isConfirmed) { await save('setProductActive', { code: src.code, status: 'เลิกขาย' }, 'เลิกขายแล้ว'); await reload(); }
    } else toast('โอนแล้ว ' + out.qty + ' ' + src.unit + ' (มูลค่า ' + baht(out.value) + ')', 'success');
    products();
  }

  async function discontinue(p) {
    const stock = num(p.stock), val = Math.round(stock * num(p.avgCost) * 100) / 100;
    const intro = `<p style="text-align:left">เลิกขายแล้ว สินค้าจะ<b>ไม่แสดงที่หน้าร้าน</b> และไม่ให้เลือกตอนรับสินค้าเข้า · <b>ประวัติการขาย บัญชีคุม สมุดเงินสด และเอกสารย้อนหลังยังอยู่ครบ</b></p>`;
    if (Math.abs(stock) < 0.0001) {
      const c = await Swal.fire({ icon: 'warning', title: 'เลิกขาย ' + p.name + '?', html: intro, showCancelButton: true, confirmButtonText: 'เลิกขาย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828' });
      if (!c.isConfirmed) return;
    } else if (stock < 0) {
      return Swal.fire({ icon: 'info', title: 'คงเหลือติดลบ ' + stock, text: 'ยอดคงเหลือในระบบติดลบ ให้ตรวจนับและรับสินค้าเข้า (ยกมา) ปรับยอดให้เป็น 0 ก่อนเลิกขาย', confirmButtonColor: '#6a1b9a' });
    } else {
      const { isConfirmed, value } = await Swal.fire({
        icon: 'warning', title: 'เลิกขาย ' + p.name, width: 600,
        html: `${intro}<div class="card" style="text-align:left;margin:0">ยังเหลือ <b>${stock} ${esc(p.unit)}</b> (ต้นทุน ${baht(val)}) จัดการของที่เหลืออย่างไร?
          <label style="display:flex;gap:8px;margin:10px 0 4px"><input type="radio" name="dk" value="ตัดสต็อก" checked> 🗑️ ทิ้ง/เสียหาย → บันทึกเป็นขาดทุน ${baht(val)}</label>
          <label style="display:flex;gap:8px;margin:4px 0"><input type="radio" name="dk" value="คืนผู้ขาย"> 🔁 คืนให้ร้านที่ซื้อมา ได้เงินคืน</label>
          <div id="dkRef" style="display:none;margin-left:26px"><label class="f">เงินที่ได้คืน (บาท)</label><input type="number" id="dkAmt" min="0" step="any" value="${val}"></div>
          <label class="f">หมายเหตุ</label><input type="text" id="dkNote" placeholder="เช่น ไม่ค่อยมีคนซื้อ / ใกล้หมดอายุ"></div>
          <p class="small muted" style="text-align:left">ถ้าอยากขายลดราคาให้หมดก่อน กด "ยกเลิก" แล้วแก้ราคาที่ปุ่ม "แก้ไข" · ขายหมดแล้วค่อยกดเลิกขาย</p>`,
        showCancelButton: true, confirmButtonText: 'บันทึกและเลิกขาย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828',
        didOpen: () => document.querySelectorAll('[name=dk]').forEach(r => r.onchange = () => { $('dkRef').style.display = document.querySelector('[name=dk]:checked').value === 'คืนผู้ขาย' ? '' : 'none'; }),
        preConfirm: () => {
          const kind = document.querySelector('[name=dk]:checked').value, refund = num($('dkAmt').value);
          if (kind === 'คืนผู้ขาย' && !($('dkAmt').value !== '' && refund >= 0)) return Swal.showValidationMessage('ระบุเงินที่ได้คืน');
          return { kind, refund, note: $('dkNote').value.trim() };
        },
      });
      if (!isConfirmed) return;
      await save('writeOff', { lines: [{ code: p.code, qty: stock, kind: value.kind, refund: value.refund, reason: (value.kind === 'คืนผู้ขาย' ? 'คืนผู้ขายตอนเลิกขาย' : 'ตัดของที่เหลือตอนเลิกขาย') + (value.note ? ': ' + value.note : '') }] });
    }
    await save('setProductActive', { code: p.code, status: 'เลิกขาย' }, 'เลิกขาย ' + p.name + ' แล้ว');
    await reload(); products();
  }

  async function printQR() {
    const r = await pickProducts('พิมพ์สติกเกอร์ QR สินค้า', { qty: true, kind: 'qr' });
    if (!r) return;
    const picked = r.picked;
    markPrinted('qr', picked);
    let html = '';
    picked.forEach(({ key, qty, p }) => {
      const pack = key.endsWith('.L');
      const svg = qrSvg(key, 3);
      for (let i = 0; i < qty; i++) html += `<div class="lb"><div class="q">${svg}</div><div class="n">${esc(p.name)}${pack ? ' (' + esc(p.packName) + ')' : ''}</div><div class="c">${esc(key)}</div></div>`;
    });
    openPrint('สติกเกอร์ QR', `<div class="grid">${html}</div>`,
      `.lb { width: 38mm; height: 34mm; border: 1px dashed #999; padding: 2mm; text-align: center; overflow: hidden; page-break-inside: avoid; }
       .q svg { width: 20mm; height: 20mm; margin: 0 auto; } .n { font-size: 9pt; line-height: 1.1; max-height: 2.3em; overflow: hidden; } .c { font-size: 8pt; color: #444; }`);
  }

  async function printShelf() {
    const r = await pickProducts('พิมพ์ป้ายราคาชั้นวาง', { kind: 'shelf' });
    if (!r) return;
    const picked = r.picked;
    markPrinted('shelf', picked);
    const html = picked.map(({ p }) => {
      return `<div class="tag"><div class="q">${qrSvg(p.code, 3)}</div><div class="n">${esc(p.name)}</div><div class="pr">${num(p.price).toLocaleString('th-TH')} <small>บาท/${esc(p.unit)}</small></div>
        ${p.packSize > 1 ? `<div class="pk">${esc(p.packName)}ละ ${num(p.packPrice).toLocaleString('th-TH')} บาท</div>` : ''}</div>`;
    }).join('');
    openPrint('ป้ายราคา', `<div class="grid">${html}</div>`,
      `.tag { position: relative; width: 63mm; height: 38mm; border: 1px dashed #999; padding: 3mm 3mm 3mm 3mm; display: flex; flex-direction: column; justify-content: center; text-align: center; page-break-inside: avoid; box-sizing: border-box; }
       .tag .q { position: absolute; right: 2mm; bottom: 2mm; } .tag .q svg { width: 13mm; height: 13mm; }
       .n { font-size: 15pt; font-weight: 700; line-height: 1.15; padding-right: 2mm; } .pr { font-size: 28pt; font-weight: 800; color: #4a148c; } .pr small { font-size: 11pt; font-weight: 400; } .pk { font-size: 11pt; }`);
  }

  // ป้ายติดโต๊ะขาย: QR ของ "ลิงก์หน้าร้าน" (ไม่ใช่ QR ลงทะเบียน) พิมพ์ทิ้งไว้ถาวรได้
  // ตรวจยอดคงเหลือเทียบบัตรคุม แล้วปรับให้ตรง (ไม่ลงขาดทุน ไม่กระทบเงินสด)
  async function stockCheck() {
    busy('กำลังตรวจสินค้าทุกรายการ…');
    let d; try { d = await call('stockCheck'); Swal.close(); } catch (e) { Swal.close(); return alertErr(e); }
    if (!d.list.length) return Swal.fire({ icon: 'success', title: 'ยอดคงเหลือถูกต้องทุกรายการ', text: 'ตรวจ ' + d.checked + ' รายการ ตรงกับบัตรคุมทั้งหมด' });
    const r = await Swal.fire({ icon: 'warning', title: 'ยอดคงเหลือไม่ตรงบัตรคุม ' + d.list.length + ' รายการ', width: 680, focusConfirm: false,
      html: `<div style="text-align:left"><p class="small muted">บัตรคุมคิดจากรายการจริงทุกรายการ (รับเข้า/ยกมา − ขาย − ตัดสต็อก ± โอน) จึงเชื่อถือได้มากกว่า</p>
        <table class="t"><tr><th></th><th>สินค้า</th><th class="n">หน้าสินค้า</th><th class="n">บัตรคุม</th><th class="n">ต่าง</th></tr>
        ${d.list.map(x => `<tr><td><input type="checkbox" data-sk="${esc(x.code)}" checked ${ro()}></td><td>${esc(x.code)} ${esc(x.name)}</td><td class="n">${x.stock}</td><td class="n b">${x.card}</td>
          <td class="n ${x.diff > 0 ? 'bad' : ''}">${x.diff > 0 ? '+' : ''}${x.diff} ${esc(x.unit)}</td></tr>`).join('')}</table>
        <p class="small" style="margin-top:8px">กด "ปรับให้ตรงบัตรคุม" = แก้ตัวเลขคงเหลือให้เท่าบัตรคุม <b>ไม่ลงเป็นขาดทุน ไม่กระทบสมุดเงินสด</b> และบันทึกประวัติว่าใครปรับ<br>
        <span class="muted">ถ้าตรวจนับของจริงแล้วไม่ตรงกับบัตรคุมอีก ให้ใช้เมนูตัดสต็อก (ของหาย/เสีย) หรือรับเข้า (ของเกิน) ตามปกติ</span></p></div>`,
      showCancelButton: true, showConfirmButton: can(), confirmButtonText: 'ปรับให้ตรงบัตรคุม', cancelButtonText: 'ปิด', confirmButtonColor: '#6a1b9a',
      preConfirm: () => { const codes = [...document.querySelectorAll('[data-sk]:checked')].map(x => x.dataset.sk); if (!codes.length) { Swal.showValidationMessage('เลือกอย่างน้อย 1 รายการ'); return false; } return codes; } });
    if (!r.isConfirmed) return;
    const s2 = await save('stockSync', { codes: r.value }, 'ปรับยอดคงเหลือแล้ว');
    await reload(); products();
    return s2;
  }

  // พิมพ์รายการสินค้า (ตามที่กรองบนจอ) · แบบครู มีต้นทุน / แบบหน้าร้าน ไม่มีต้นทุน · ช่องนับได้จริงสำหรับตรวจนับ
  async function printProdList(list, scope, q) {
    if (!list.length) return toast('ไม่มีสินค้าให้พิมพ์', 'warning');
    const r = await Swal.fire({ title: '🖨️ พิมพ์รายการสินค้า', focusConfirm: false, confirmButtonText: 'พิมพ์', showCancelButton: true, cancelButtonText: 'ยกเลิก',
      html: `<div style="text-align:left"><p class="small muted">พิมพ์ ${list.length} รายการ (${esc(scope)}${q ? ' · ค้นหา "' + esc(q) + '"' : ''}) ตามที่แสดงบนจอ</p>
        <label class="f">แบบเอกสาร</label>
        <label style="display:block;margin:4px 0"><input type="radio" name="plM" value="t" checked> 👩‍🏫 แบบครู — มีต้นทุนเฉลี่ยและมูลค่าทุน</label>
        <label style="display:block;margin:4px 0"><input type="radio" name="plM" value="s"> 🛒 แบบหน้าร้าน — มีแค่ราคาขายและคงเหลือ (ให้นักเรียนดูได้)</label>
        <label style="display:block;margin-top:10px"><input type="checkbox" id="plPh" checked> ใส่รูปสินค้า</label></div>`,
      preConfirm: () => ({ teacher: document.querySelector('[name=plM]:checked').value === 't', photo: $('plPh').checked }) });
    if (!r.isConfirmed) return;
    const { teacher, photo } = r.value, st = S.settings;
    const m2 = v => num(v).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const groups = {};
    list.slice().sort((a, b) => String(a.code).localeCompare(String(b.code), 'th', { numeric: true })).forEach(p => { (groups[p.category || 'ไม่ระบุหมวด'] = groups[p.category || 'ไม่ระบุหมวด'] || []).push(p); });
    const cols = 6 + (photo ? 1 : 0) + (teacher ? 2 : 0);
    let n = 0, grand = 0, grandQty = 0;
    const rows = Object.keys(groups).map(cat => {
      let sub = 0;
      const body = groups[cat].map(p => {
        const val = num(p.stock) * num(p.avgCost); sub += val; grandQty += num(p.stock);
        return `<tr><td class="c">${++n}</td>${photo ? `<td class="c">${p.photo ? `<img src="${p.photo}">` : ''}</td>` : ''}<td class="c">${esc(p.code)}</td>
          <td><b>${esc(p.name)}</b>${p.packSize > 1 ? `<div class="sm">${esc(p.packName)} ละ ${p.packSize} ${esc(p.unit)} · ${m2(p.packPrice)} บาท</div>` : ''}${p.group ? `<div class="sm">${esc(p.group)}</div>` : ''}</td>
          <td class="r">${m2(p.price)}</td>${teacher ? `<td class="r">${m2(p.avgCost)}</td>` : ''}
          <td class="r b">${num(p.stock).toLocaleString('th-TH')} ${esc(p.unit)}</td>${teacher ? `<td class="r">${m2(val)}</td>` : ''}
          <td class="c">${p.active === 'ใช่' ? 'เปิดขาย' : esc(p.active)}</td><td></td><td></td></tr>`;
      }).join('');
      grand += sub;
      return `<tr class="cat"><td colspan="${cols + 2}">${CAT_ICON[cat] || '🏷️'} ${esc(cat)} (${groups[cat].length} รายการ)</td></tr>${body}
        ${teacher ? `<tr class="sub"><td colspan="${cols - 2}" class="r">รวมมูลค่าทุนหมวด${esc(cat)}</td><td class="r b">${m2(sub)}</td><td colspan="3"></td></tr>` : ''}`;
    }).join('');
    const now = new Date().toLocaleString('th-TH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
    openPrint('รายการสินค้า', `<div class="hd"><div class="t1">รายการสินค้าคงเหลือ${teacher ? '' : ' (แบบหน้าร้าน)'}</div>
        <div>${esc(st.coopName || 'สหกรณ์')} ${esc(st.schoolName || '')} · ${esc(scope)}${q ? ' · ค้นหา "' + esc(q) + '"' : ''}</div>
        <div class="sm">ข้อมูล ณ ${esc(now)} น. · ยอดคงเหลือเปลี่ยนทุกครั้งที่ขาย/รับเข้า</div></div>
      <table><thead><tr><th>ที่</th>${photo ? '<th>รูป</th>' : ''}<th>รหัส</th><th>ชื่อสินค้า</th><th>ราคาขาย<br>(บาท)</th>${teacher ? '<th>ทุนเฉลี่ย<br>(บาท)</th>' : ''}<th>คงเหลือ<br>ในระบบ</th>${teacher ? '<th>มูลค่าทุน<br>(บาท)</th>' : ''}<th>สถานะ</th><th class="w">นับได้จริง</th><th class="w">หมายเหตุ</th></tr></thead>
      <tbody>${rows}${teacher ? `<tr class="tot"><td colspan="${cols - 2}" class="r">รวมมูลค่าทุนสินค้าคงเหลือทั้งสิ้น (${n} รายการ)</td><td class="r">${m2(grand)}</td><td colspan="3"></td></tr>` : ''}</tbody></table>
      <div class="sg"><div>ลงชื่อ ................................................ ผู้ตรวจนับ<br>(................................................)</div>
        <div>ลงชื่อ ................................................ ครูผู้ดูแลสหกรณ์<br>(${esc(st.teacherName || '................................................')})</div>
        <div>วันที่ตรวจนับ ......../......../........</div></div>`,
      `@page { size: A4 landscape; margin: 9mm; } body { font-size: 14px; }
      .hd { text-align: center; margin-bottom: 8px; } .t1 { font-size: 22px; font-weight: 700; } .sm { font-size: 12px; color: #444; }
      table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #555; padding: 4px 6px; vertical-align: middle; }
      thead { display: table-header-group; } th { background: #eee; font-size: 13px; } tr { page-break-inside: avoid; }
      td img { width: 44px; height: 44px; object-fit: cover; border-radius: 4px; display: block; margin: auto; }
      .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .b { font-weight: 700; } th.w { width: 82px; }
      tr.cat td { background: #f3e5f5; font-weight: 700; font-size: 15px; } tr.sub td { background: #fafafa; } tr.tot td { font-weight: 700; font-size: 15px; background: #eee; }
      .sg { display: flex; justify-content: space-between; margin-top: 26px; text-align: center; page-break-inside: avoid; line-height: 2; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`);
  }

  function printShopSign() {
    const url = new URL('index.html', location.href).href.replace(/index\.html$/, '');
    const st = S.settings;
    openPrint('ป้ายเข้าหน้าร้าน', `<div class="sg">
        <div class="t1">🛒 หน้าร้านสหกรณ์</div><div class="t2">${esc(st.coopName || '')} ${esc(st.schoolName || '')}</div>
        <div class="q">${qrSvg(url, 8)}</div>
        <div class="u">${esc(url)}</div>
        <ol><li>เปิดกล้องมือถือ<b>ประจำร้าน</b> สแกน QR นี้ (หรือแตะไอคอนสหกรณ์บนหน้าจอโฮม)</li>
          <li>เปิดด้วย <b>Chrome</b> (ไม่เปิดใน LINE / Facebook)</li>
          <li>ถ้าขึ้นหน้า "ลงทะเบียนเครื่อง" แปลว่าเครื่องนี้ยังไม่ได้ลงทะเบียน <b>ให้แจ้งครู</b></li></ol>
        <div class="nt">ป้ายนี้เป็นแค่ลิงก์เข้าหน้าร้าน ปลอดภัย เครื่องที่ไม่ได้ลงทะเบียนจะบันทึกการขายไม่ได้</div></div>`,
      `.sg { text-align: center; padding: 10mm 12mm; border: 3px solid #6a1b9a; border-radius: 6mm; margin: 10mm auto; max-width: 170mm; }
       .t1 { font-size: 30pt; font-weight: 800; color: #4a148c; } .t2 { font-size: 16pt; margin-bottom: 6mm; }
       .q svg { width: 110mm; height: 110mm; margin: 0 auto; } .u { font-size: 11pt; color: #555; margin: 3mm 0 6mm; word-break: break-all; }
       ol { text-align: left; font-size: 15pt; line-height: 1.6; margin: 0 auto; max-width: 150mm; }
       .nt { margin-top: 6mm; font-size: 10pt; color: #777; }`);
  }

  async function printCatalog() {
    if (!S.products.some(sellable)) return toast('ยังไม่มีสินค้าที่ขายอยู่', 'warning');
    const lb = 'style="display:flex;gap:8px;align-items:center;margin:5px 0"';
    const r = await pickProducts('📖 พิมพ์แคตตาล็อกสแกน', {
      kind: 'cat',
      extraHtml: `<hr><div class="formgrid" style="text-align:left">
        <div><label class="f" style="margin-top:0">ขนาด</label>
          <label ${lb}><input type="radio" name="ckSize" value="big" checked> <b>ใหญ่</b> 4 สินค้า/หน้า (รูป · ชื่อ · ราคา · QR)</label>
          <label ${lb}><input type="radio" name="ckSize" value="small"> เล็ก 3 คอลัมน์ (ประหยัดกระดาษ เหมาะกับพิมพ์เพิ่มทีละน้อย)</label></div>
        <div><label class="f" style="margin-top:0">การจัดหน้า</label>
          <label ${lb}><input type="radio" name="ckGroup" value="cat" checked> แยกตามหมวด</label>
          <label ${lb}><input type="radio" name="ckGroup" value="all"> รวมกัน (เรียงตามลำดับที่เลือกด้านบน)</label>
          <label ${lb}><input type="checkbox" id="ckBreak"> ขึ้นหน้าใหม่ทุกหมวด</label></div>
        <div class="full"><label ${lb}><input type="checkbox" id="ckPhoto" checked> แสดงรูปสินค้า (ถ้ามี)</label>
          <label ${lb}><input type="checkbox" id="ckPrice" checked> แสดงราคา</label></div></div>`,
      readExtra: () => ({ photo: $('ckPhoto').checked, price: $('ckPrice').checked, group: document.querySelector('[name=ckGroup]:checked').value, brk: $('ckBreak').checked, size: document.querySelector('[name=ckSize]:checked').value }),
    });
    if (!r) return;
    const value = r.extra, items = r.picked.map(x => x.p);
    markPrinted('cat', r.picked);
    const order = c => { const i = CAT_MAIN.findIndex(x => x[0] === c); return i < 0 ? 99 : i; };
    // กลุ่มที่จะพิมพ์: แยกหมวด (ตามลำดับหมวด ข้างในตามลำดับที่เลือก) หรือรวมเป็นกลุ่มเดียว
    const groupList = value.group === 'all' ? [['', items]]
      : [...new Set(items.map(p => p.category || 'ทั่วไป'))].sort((a, b) => order(a) - order(b) || a.localeCompare(b, 'th'))
        .map(c => [c, items.filter(p => (p.category || 'ทั่วไป') === c)]);
    if (value.group === 'all') value.brk = false;
    const fmt = n => num(n).toLocaleString('th-TH', { maximumFractionDigits: 2 });
    const cell = (p, pack) => `<div class="it"><div class="q">${qrSvg(pack ? p.code + '.L' : p.code, 3)}</div><div class="tx">
        ${value.photo && p.photo ? `<img class="ph" src="${p.photo}">` : ''}
        <div class="n">${esc(p.name)}${pack ? ` <span class="pkn">(${esc(p.packName)})</span>` : ''}</div>
        ${value.price ? `<div class="pr">${pack ? fmt(p.packPrice) + ' บาท/' + esc(p.packName) : fmt(p.price) + ' บาท/' + esc(p.unit || 'หน่วย')}</div>` : ''}
        <div class="c">${esc(pack ? p.code + '.L' : p.code)}</div></div></div>`;
    const now = new Date();
    const stamp = `พิมพ์เมื่อ ${thaiDate(now, { day: 'numeric', month: 'short', year: 'numeric' })} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} น.`;
    const title = `แคตตาล็อกสินค้าสำหรับสแกน · สหกรณ์${esc(S.settings.schoolName || '')}`;
    if (value.size === 'big') {
      // แบบใหญ่: 4 สินค้าต่อหน้า แถวละ 1 สินค้า [รูป | ชื่อ | ราคา | QR] QR อยู่ขวาสุด เว้นระยะห่างแถวชัดเจน กันสแกนผิด
      const groups = groupList.map(([, ps]) => ps.flatMap(p => [[p, false, p.category || 'ทั่วไป']].concat(p.packSize > 1 ? [[p, true, p.category || 'ทั่วไป']] : [])));
      const flat = value.brk ? null : [].concat(...groups);
      const chunks = [];
      (flat ? [flat] : groups).forEach(g => { for (let i = 0; i < g.length; i += 4) chunks.push(g.slice(i, i + 4)); });
      const row = ([p, pack, c]) => `<div class="bi">
          <div class="bp">${value.photo && p.photo ? `<img src="${p.photo}">` : `<span>${CAT_ICON[c] || '🏷️'}</span>`}</div>
          <div class="bn"><div class="bc">${CAT_ICON[c] || '🏷️'} ${esc(c)}</div><div class="nm">${esc(p.name)}</div>${pack ? `<div class="pk">ขายเป็น${esc(p.packName)} (${num(p.packSize)} ${esc(p.unit)})</div>` : ''}<div class="cd">รหัส ${esc(pack ? p.code + '.L' : p.code)}</div></div>
          <div class="bpr">${value.price ? `<b>${pack ? fmt(p.packPrice) : fmt(p.price)}</b><span>บาท/${esc(pack ? p.packName : (p.unit || 'หน่วย'))}</span>` : ''}</div>
          <div class="bq">${qrSvg(pack ? p.code + '.L' : p.code, 4)}<div>สแกนตรงนี้</div></div></div>`;
      const pages = chunks.map((ch, i) => `<div class="pg${i ? ' brk' : ''}"><div class="hd"><b>${title}</b><span>หน้า ${i + 1}/${chunks.length} · ${stamp}</span></div>${ch.map(row).join('')}</div>`).join('');
      return openPrint('แคตตาล็อกสินค้า', pages,
        `.hd { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #6a1b9a; padding-bottom: 1.5mm; margin-bottom: 3mm; font-size: 12pt; }
         .hd span { font-size: 8pt; color: #666; } .brk { break-before: page; page-break-before: always; }
         .bi { display: grid; grid-template-columns: 52mm 1fr 34mm 56mm; align-items: center; gap: 4mm; height: 60mm; box-sizing: border-box; border: 1.5px solid #9e9e9e; border-radius: 3mm; padding: 3mm 4mm; margin-bottom: 4.5mm; break-inside: avoid; }
         .bp { width: 52mm; height: 52mm; border-radius: 2mm; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #f6f0fa; }
         .bp img { width: 100%; height: 100%; object-fit: cover; } .bp span { font-size: 30mm; line-height: 1; }
         .bc { font-size: 10pt; color: #6a1b9a; } .nm { font-size: 22pt; font-weight: 700; line-height: 1.15; word-break: break-word; margin: 1mm 0; }
         .pk { font-size: 12pt; } .cd { font-size: 9pt; color: #888; margin-top: 1mm; }
         .bpr { text-align: center; color: #4a148c; } .bpr b { display: block; font-size: 30pt; line-height: 1; } .bpr span { font-size: 11pt; }
         .bq { text-align: center; border-left: 2px dashed #bbb; padding-left: 4mm; } .bq svg { width: 48mm; height: 48mm; margin: 0 auto; } .bq div { font-size: 8pt; color: #888; }`);
    }
    const body = groupList.map(([c, ps], i) => {
      const cells = ps.map(p => cell(p, false) + (p.packSize > 1 ? cell(p, true) : '')).join('');
      return `<section class="${value.brk && i ? 'brk' : ''}">${c ? `<h2>${CAT_ICON[c] || '🏷️'} ${esc(c)}</h2>` : ''}<div class="cg">${cells}</div></section>`;
    }).join('');
    openPrint('แคตตาล็อกสินค้า', `<div class="hd"><b>${title}</b><span>${stamp}</span></div>${body}
      <div class="ft">สแกนทีละช่อง · ราคาในระบบคือราคาที่ใช้จริง ถ้าราคาบนแผ่นไม่ตรง ให้พิมพ์แผ่นใหม่</div>`,
      `.hd { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #6a1b9a; padding-bottom: 2mm; margin-bottom: 2mm; font-size: 13pt; }
       .hd span { font-size: 8pt; color: #666; }
       h2 { font-size: 14pt; margin: 4mm 0 2mm; color: #4a148c; break-after: avoid; }
       .brk { break-before: page; }
       .cg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; }
       .it { display: flex; gap: 3mm; align-items: center; border: 1px solid #bbb; border-radius: 2mm; padding: 3mm; break-inside: avoid; min-height: 30mm; box-sizing: border-box; }
       .q svg { width: 24mm; height: 24mm; } .tx { flex: 1; min-width: 0; }
       .ph { width: 12mm; height: 12mm; object-fit: cover; border-radius: 1.5mm; float: right; margin-left: 1mm; }
       .n { font-size: 12.5pt; font-weight: 700; line-height: 1.15; word-break: break-word; } .pkn { font-weight: 400; }
       .pr { font-size: 12pt; color: #4a148c; font-weight: 700; margin-top: 1mm; } .c { font-size: 7.5pt; color: #777; margin-top: 1mm; }
       .ft { margin-top: 4mm; font-size: 8pt; color: #666; text-align: center; }`);
  }

  /* ---------------- รับสินค้าเข้า ---------------- */
  let recv = [];
  function productPicker(id) {
    return `<input list="${id}List" id="${id}" placeholder="พิมพ์ชื่อหรือรหัสสินค้า แล้วเลือก"><datalist id="${id}List">${S.products.filter(sellable).map(p => `<option value="${esc(p.code)} · ${esc(p.name)}">`).join('')}</datalist>`;
  }
  const codeFromPicker = v => String(v || '').split(' · ')[0].trim().toUpperCase();

  function receive() {
    if (!can()) { $('content').innerHTML = '<p class="muted">บัญชีนี้ดูข้อมูลได้อย่างเดียว</p>'; return; }
    const total = recv.reduce((a, l) => a + num(l.qty) * num(l.unitCost), 0);
    $('content').innerHTML = `<h2 class="page">รับสินค้าเข้า</h2>
      <div class="card"><div class="row wrap"><div class="grow" style="min-width:240px">${productPicker('rp')}</div><button class="btn purple" id="rAdd">+ เพิ่มรายการ</button></div>
        <p class="small muted">ระบบเติมต้นทุนและราคาขายครั้งก่อนให้ แก้ตัวเลขที่เปลี่ยนตามใบเสร็จ</p></div>
      <div class="tablebox"><table class="t"><tr><th>สินค้า</th><th class="n">จำนวน</th><th class="n">ต้นทุน/หน่วย</th><th class="n">ราคาขาย/หน่วย</th><th class="n">รวมเงิน</th><th></th></tr>
      ${recv.map((l, i) => { const p = S.products.find(x => x.code === l.code); return `<tr><td><b>${esc(p.name)}</b><div class="small muted">คงเหลือ ${num(p.stock)} ${esc(p.unit)} · ครั้งก่อน ทุน ${l.prevCost == null ? '-' : l.prevCost} / ขาย ${l.prevPrice}</div></td>
        <td class="n"><input type="number" min="0" step="any" data-i="${i}" data-k="qty" value="${l.qty}" style="width:90px"></td>
        <td class="n"><input type="number" min="0" step="any" data-i="${i}" data-k="unitCost" value="${l.unitCost}" style="width:100px"></td>
        <td class="n"><input type="number" min="0" step="any" data-i="${i}" data-k="price" value="${l.price}" style="width:100px"></td>
        <td class="n">${baht(num(l.qty) * num(l.unitCost))}</td><td><button class="btn sm red" data-x="${i}">ลบ</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">ยังไม่มีรายการ</td></tr>'}
      <tr><td colspan="4" class="n"><b>รวมเงินที่จ่าย</b></td><td class="n"><b>${baht(total)}</b></td><td></td></tr></table></div>
      <div class="card" style="margin-top:12px">
        <label class="f">หมายเหตุ (เช่น ซื้อจากร้านไหน เลขที่ใบเสร็จ)</label><input type="text" id="rNote">
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="rOpening"> เป็น<b>ยอดยกมา</b> (สินค้าที่มีอยู่แล้วตอนเริ่มใช้ระบบ ไม่ได้จ่ายเงินซื้อวันนี้)</label>
        <button class="btn green block" id="rSave" style="margin-top:12px" ${recv.length ? '' : 'disabled'}>ตรวจสอบและบันทึก</button></div>
      <div class="card"><div class="row wrap" style="align-items:center"><h2 class="grow" style="margin:0">📋 รายการรับเข้าล่าสุด</h2><button class="btn sm" id="rHist">โหลดรายการ</button></div>
        <p class="small muted" style="margin:6px 0 0">กรอกจำนวนหรือต้นทุนผิด? กด ✏️ แก้ไข ระบบสร้างรายการหักล้างของเดิมและบันทึกตัวเลขที่ถูกต้องให้ (สต็อก ทุนเฉลี่ย และสมุดเงินสดปรับตาม ไม่เกิดขาดทุน) รายการเดิมยังอยู่เป็นหลักฐาน</p>
        <div id="rHistBox"></div></div>`;
    $('rHist').onclick = recvHistory;
    $('rAdd').onclick = () => {
      const code = codeFromPicker($('rp').value);
      const p = S.products.find(x => x.code === code);
      if (!p) return toast('เลือกสินค้าจากรายการ', 'warning');
      if (recv.some(l => l.code === code)) return toast('มีสินค้านี้ในรายการแล้ว', 'warning');
      const prevCost = p.lastCost == null ? null : num(p.lastCost);
      recv.push({ code, qty: '', unitCost: prevCost == null ? '' : prevCost, price: num(p.price), prevCost, prevPrice: num(p.price) });
      receive();
    };
    $('content').querySelectorAll('input[data-i]').forEach(inp => inp.onchange = () => { recv[inp.dataset.i][inp.dataset.k] = inp.value; receive(); });
    $('content').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { recv.splice(b.dataset.x, 1); receive(); });
    $('rSave').onclick = confirmReceive;
  }

  async function recvHistory() {
    $('rHistBox').innerHTML = '<p class="small muted">กำลังโหลด…</p>';
    let r; try { r = await call('recentReceives', { limit: 60 }); } catch (e) { $('rHistBox').innerHTML = ''; return alertErr(e); }
    const L = r.list;
    $('rHistBox').innerHTML = L.length ? `<div class="tablebox" style="margin-top:8px"><table class="t"><tr><th>วันที่</th><th>สินค้า</th><th class="n">จำนวน</th><th class="n">ทุน/หน่วย</th><th class="n">รวม</th><th>หมายเหตุ</th><th></th></tr>
      ${L.map((m, i) => `<tr${m.fixed ? ' style="opacity:.55"' : ''}><td class="nowrap">${esc(m.date)}<div class="small muted">${esc(String(m.time || '').slice(0, 5))}${m.type === 'ยกมา' ? ' · ยกมา' : ''}</div></td><td>${esc(m.name)}<div class="small muted">${esc(m.code)}</div></td>
        <td class="n">${m.qty}</td><td class="n">${m.unitCost}</td><td class="n">${baht(m.total)}</td><td class="small">${esc(m.reason || '')}</td>
        <td>${m.fixed ? '<span class="tag">แก้แล้ว</span>' : `<button class="btn sm" data-fx="${i}">✏️ แก้ไข</button>`}</td></tr>`).join('')}</table></div>` : '<p class="small muted">ยังไม่มีรายการรับเข้า</p>';
    $('rHistBox').querySelectorAll('[data-fx]').forEach(b => b.onclick = () => fixReceive(L[b.dataset.fx]));
  }

  async function fixReceive(m) {
    const p = S.products.find(x => x.code === m.code) || { unit: '', stock: 0 };
    const { isConfirmed, value } = await Swal.fire({
      title: '✏️ แก้ไขรายการรับเข้า', width: 560,
      html: `<div style="text-align:left"><p style="margin-top:0"><b>${esc(m.name)}</b> · ${esc(m.date)} · ${esc(m.id)}<br><span class="small muted">บันทึกไว้: ${m.qty} ${esc(p.unit)} × ${m.unitCost} = ${baht(m.total)} · คงเหลือตอนนี้ ${num(p.stock)} ${esc(p.unit)}</span></p>
        <div class="formgrid"><div><label class="f">จำนวนที่ถูกต้อง</label><input type="number" id="fxQ" min="0" step="any" value="${m.qty}"></div>
        <div><label class="f">ต้นทุน/หน่วยที่ถูกต้อง</label><input type="number" id="fxC" min="0" step="any" value="${m.unitCost}"></div>
        <div class="full"><label class="f">เหตุผล *</label><input type="text" id="fxR" value="กรอกจำนวนผิด"></div></div>
        <div id="fxSum" class="small" style="margin-top:8px"></div>
        <p class="small muted">ใส่จำนวน 0 = ยกเลิกรายการนี้ทั้งหมด (เช่น บันทึกซ้ำ)</p></div>`,
      showCancelButton: true, confirmButtonText: 'บันทึกการแก้ไข', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#6a1b9a',
      didOpen: () => {
        const upd = () => { const q = num($('fxQ').value), c = num($('fxC').value), dq = q - m.qty, dm = q * c - m.total;
          $('fxSum').innerHTML = `สต็อก ${dq >= 0 ? '+' : ''}${Math.round(dq * 100) / 100} ${esc(p.unit)} → คงเหลือ ${Math.round((num(p.stock) + dq) * 100) / 100} · ยอดซื้อในสมุดเงินสด ${dm >= 0 ? '+' : ''}${baht(dm)}` + (num(p.stock) + dq < 0 ? '<br><b style="color:#c62828">คงเหลือจะติดลบ แก้ไม่ได้</b>' : ''); };
        $('fxQ').oninput = $('fxC').oninput = upd; upd();
      },
      preConfirm: () => {
        const q = $('fxQ').value, c = $('fxC').value, rs = $('fxR').value.trim();
        if (q === '' || num(q) < 0 || c === '' || num(c) < 0) return Swal.showValidationMessage('กรอกจำนวนและต้นทุนให้ถูกต้อง');
        if (!rs) return Swal.showValidationMessage('ระบุเหตุผล');
        if (num(q) === m.qty && num(c) === m.unitCost) return Swal.showValidationMessage('ตัวเลขเหมือนเดิม');
        return { qty: num(q), unitCost: num(c), reason: rs };
      },
    });
    if (!isConfirmed) return;
    const r = await save('correctReceive', Object.assign({ id: m.id }, value));
    await reload();
    Swal.fire({ icon: 'success', title: 'แก้ไขแล้ว', html: `${esc(m.name)} คงเหลือ ${r.stock} ${esc(p.unit)} · ทุนเฉลี่ย ${r.avgCost}<br>ยอดซื้อปรับ ${r.diffMoney >= 0 ? '+' : ''}${baht(r.diffMoney)} (ลงสมุดเงินสดวันนี้)`, confirmButtonColor: '#6a1b9a' });
    receive(); recvHistory();
  }

  async function confirmReceive() {
    const bad = recv.find(l => !(num(l.qty) > 0) || l.unitCost === '' || num(l.unitCost) < 0 || l.price === '' || num(l.price) < 0);
    if (bad) return toast('กรอกจำนวน ต้นทุน และราคาขายให้ครบทุกรายการ', 'warning');
    let needTick = false;
    const rows = recv.map(l => {
      const p = S.products.find(x => x.code === l.code);
      const cost = num(l.unitCost), price = num(l.price);
      const costChanged = l.prevCost != null && cost !== l.prevCost, priceChanged = price !== l.prevPrice;
      const red = price < cost || (l.prevCost > 0 && Math.abs(cost - l.prevCost) / l.prevCost > 0.3);
      const same = l.prevCost != null && !costChanged && !priceChanged;
      if (red) needTick = true;
      const arrow = (a, b) => (b == null || a === b ? '' : `<span class="warn-orange">${a > b ? '⬆' : '⬇'} (เดิม ${b})</span>`);
      return `<tr class="${red ? 'warn-red' : same ? 'warn-yellow' : ''}"><td>${esc(p.name)}</td><td class="n">${num(l.qty)}</td><td class="n">${cost} ${arrow(cost, l.prevCost)}</td><td class="n">${price} ${arrow(price, l.prevPrice)}</td>
        <td>${red ? (price < cost ? '🔴 ขายต่ำกว่าทุน' : '🔴 ต้นทุนเปลี่ยนเกิน 30%') : same ? '⚠️ ราคาเดิมทุกช่อง' : ''}</td></tr>`;
    }).join('');
    const total = recv.reduce((a, l) => a + num(l.qty) * num(l.unitCost), 0);
    const opening = $('rOpening').checked;
    const { isConfirmed } = await Swal.fire({
      title: 'ตรวจสอบก่อนบันทึก' + (opening ? ' (ยอดยกมา)' : ''), width: 760,
      html: `<div class="tablebox"><table class="t"><tr><th>สินค้า</th><th class="n">จำนวน</th><th class="n">ต้นทุน</th><th class="n">ราคาขาย</th><th></th></tr>${rows}</table></div>
        <p style="font-size:18px;margin:12px 0 4px"><b>รวมเงินที่จ่าย ${baht(total)}</b></p><p class="small muted">${opening ? 'ยอดยกมาไม่ลงเป็นรายจ่าย' : 'ตรงกับใบเสร็จร้านค้าไหม?'}</p>
        ${needTick ? '<label style="display:flex;gap:8px;justify-content:center;align-items:center" class="bad"><input type="checkbox" id="rTick"> ยืนยันว่าตัวเลขสีแดงถูกต้อง</label>' : ''}`,
      showCancelButton: true, confirmButtonText: 'ยืนยันบันทึก', cancelButtonText: 'กลับไปแก้', confirmButtonColor: '#2e7d32',
      preConfirm: () => { if (needTick && !$('rTick').checked) { Swal.showValidationMessage('ติ๊กยืนยันรายการสีแดงก่อน'); return false; } return true; },
    });
    if (!isConfirmed) return;
    const r = await save('receiveStock', { type: opening ? 'ยกมา' : 'รับเข้า', note: $('rNote').value, lines: recv.map(l => ({ code: l.code, qty: num(l.qty), unitCost: num(l.unitCost), price: num(l.price) })) });
    const paused = recv.map(l => S.products.find(x => x.code === l.code)).filter(p => p && p.active === 'พักขาย');
    recv = [];
    await reload();
    await Swal.fire({ icon: 'success', title: 'บันทึกรับเข้า ' + r.count + ' รายการ', text: 'รวม ' + baht(r.total), confirmButtonColor: '#6a1b9a' });
    if (paused.length) {
      const c = await Swal.fire({ icon: 'question', title: 'เริ่มขายเลยไหม?', html: `สินค้านี้ <b>พักขาย</b> อยู่: ${paused.map(p => esc(p.name)).join(', ')}<br>มีของเข้าแล้ว ให้กลับมาแสดงที่หน้าร้านเลยไหม`, showCancelButton: true, confirmButtonText: '▶️ เริ่มขาย', cancelButtonText: 'ยังไม่ขาย', confirmButtonColor: '#2e7d32' });
      if (c.isConfirmed) { for (const p of paused) await save('setProductActive', { code: p.code, status: 'ใช่' }); await reload(); toast('เริ่มขายแล้ว', 'success'); }
    }
    receive();
  }

  /* ---------------- ตัดสต็อก ---------------- */
  let wo = [];
  const WO_KIND = { 'ตัดสต็อก': '🗑️ ทิ้ง/เสียหาย (ขาดทุน)', 'คืนผู้ขาย': '🔁 คืนร้าน ได้เงินคืน', 'เปลี่ยนสินค้า': '🔄 ร้านเปลี่ยนของใหม่ให้' };
  const woLoss = l => { const p = S.products.find(x => x.code === l.code), v = num(l.qty) * num(p.avgCost); return l.kind === 'เปลี่ยนสินค้า' ? 0 : l.kind === 'คืนผู้ขาย' ? v - num(l.refund) : v; };
  function writeoff() {
    if (!can()) { $('content').innerHTML = '<p class="muted">บัญชีนี้ดูข้อมูลได้อย่างเดียว</p>'; return; }
    const total = wo.reduce((a, l) => a + woLoss(l), 0);
    $('content').innerHTML = `<h2 class="page">ตัดสต็อก (สินค้าหมดอายุ / เสียหาย / สูญหาย / คืนร้าน)</h2>
      <div class="card"><div class="row wrap"><div class="grow" style="min-width:240px">${productPicker('wp')}</div><button class="btn purple" id="wAdd">+ เพิ่มรายการ</button></div>
        <p class="small muted">🗑️ ทิ้ง = ขาดทุนเต็มต้นทุนเฉลี่ย · 🔁 คืนร้านได้เงินคืน = ของออก เงินเข้า (ลดยอดซื้อในสมุดเงินสด) ส่วนที่ได้คืนไม่ครบนับเป็นขาดทุน · 🔄 ร้านเปลี่ยนของใหม่ให้ = จำนวนในสต็อกเท่าเดิม บันทึกไว้เป็นหลักฐาน</p></div>
      <div class="tablebox"><table class="t"><tr><th>สินค้า</th><th class="n">จำนวน *</th><th>จัดการแบบ</th><th>เหตุผล *</th><th>รายละเอียด</th><th class="n">ได้เงินคืน</th><th class="n">ขาดทุน</th><th></th></tr>
      ${wo.map((l, i) => { const p = S.products.find(x => x.code === l.code); return `<tr><td><b>${esc(p.name)}</b><div class="small muted">คงเหลือ ${num(p.stock)} ${esc(p.unit)}</div></td>
        <td class="n"><input type="number" min="0" step="any" data-i="${i}" data-k="qty" value="${l.qty}" style="width:80px"></td>
        <td><select data-i="${i}" data-k="kind">${Object.keys(WO_KIND).map(k => `<option value="${k}" ${k === l.kind ? 'selected' : ''}>${WO_KIND[k]}</option>`).join('')}</select></td>
        <td><select data-i="${i}" data-k="reason">${WRITEOFF_REASONS.map(r => `<option ${r === l.reason ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
        <td><input type="text" data-i="${i}" data-k="detail" value="${esc(l.detail)}" placeholder="${l.reason === 'อื่น ๆ' ? 'ต้องระบุ' : 'ไม่บังคับ'}"></td>
        <td class="n">${l.kind === 'คืนผู้ขาย' ? `<input type="number" min="0" step="any" data-i="${i}" data-k="refund" value="${l.refund}" style="width:90px">` : '-'}</td>
        <td class="n">${baht(woLoss(l))}</td><td><button class="btn sm red" data-x="${i}">ลบ</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">ยังไม่มีรายการ</td></tr>'}
      <tr><td colspan="6" class="n"><b>มูลค่าขาดทุนรวม</b></td><td class="n"><b>${baht(total)}</b></td><td></td></tr></table></div>
      <button class="btn green block" id="wSave" style="margin-top:12px" ${wo.length ? '' : 'disabled'}>บันทึก</button>`;
    $('wAdd').onclick = () => {
      const code = codeFromPicker($('wp').value);
      if (!S.products.some(x => x.code === code)) return toast('เลือกสินค้าจากรายการ', 'warning');
      wo.push({ code, qty: '', kind: 'ตัดสต็อก', reason: 'หมดอายุ', detail: '', refund: '' });
      writeoff();
    };
    $('content').querySelectorAll('[data-i]').forEach(inp => inp.onchange = () => {
      const l = wo[inp.dataset.i]; l[inp.dataset.k] = inp.value;
      if (inp.dataset.k === 'kind' && l.kind === 'คืนผู้ขาย' && l.refund === '') { const p = S.products.find(x => x.code === l.code); l.refund = Math.round(num(l.qty) * num(p.avgCost) * 100) / 100 || ''; }
      writeoff();
    });
    $('content').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { wo.splice(b.dataset.x, 1); writeoff(); });
    $('wSave').onclick = async () => {
      if (wo.some(l => !(num(l.qty) > 0))) return toast('กรอกจำนวนทุกรายการ', 'warning');
      if (wo.some(l => l.reason === 'อื่น ๆ' && !String(l.detail).trim())) return toast('เหตุผล "อื่น ๆ" ต้องระบุรายละเอียด', 'warning');
      if (wo.some(l => l.kind === 'คืนผู้ขาย' && (l.refund === '' || num(l.refund) < 0))) return toast('ระบุเงินที่ได้คืน', 'warning');
      const over = wo.find(l => l.kind !== 'เปลี่ยนสินค้า' && num(l.qty) > num(S.products.find(x => x.code === l.code).stock));
      const refund = wo.reduce((a, l) => a + (l.kind === 'คืนผู้ขาย' ? num(l.refund) : 0), 0);
      const c = await Swal.fire({ icon: 'warning', title: 'ยืนยันบันทึก?', text: (over ? 'มีรายการที่ตัดมากกว่าคงเหลือในระบบ · ' : '') + 'ขาดทุน ' + baht(total) + (refund ? ' · ได้เงินคืน ' + baht(refund) : ''), showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828' });
      if (!c.isConfirmed) return;
      const r = await save('writeOff', { lines: wo.map(l => ({ code: l.code, qty: num(l.qty), kind: l.kind, refund: num(l.refund), reason: l.reason + (String(l.detail).trim() ? ': ' + String(l.detail).trim() : '') })) });
      wo = []; await reload();
      Swal.fire({ icon: 'success', title: 'บันทึก ' + r.count + ' รายการ', text: 'ขาดทุน ' + baht(r.lossValue) + (refund ? ' · ได้เงินคืน ' + baht(refund) + ' (ลงสมุดเงินสดแล้ว)' : ''), confirmButtonColor: '#6a1b9a' });
      writeoff();
    };
  }


  /* ---------------- สมาชิก ---------------- */
  let memFilter = '', memStatus = 'ปกติ';
  function members() {
    const list = sortMembers(S.members.filter(m => (memStatus === 'ทั้งหมด' || (m.status || 'ปกติ') === memStatus) && (!memFilter || (m.id + ' ' + m.name + ' ' + m.class).includes(memFilter))));
    $('content').innerHTML = `<h2 class="page">สมาชิก</h2>
      <div class="toolbar">
        <input type="search" id="mq" placeholder="ค้นหาเลขที่/ชื่อ/ชั้น" value="${esc(memFilter)}">
        <select id="ms" style="width:auto">${['ปกติ', 'ทั้งหมด'].concat(S.memberStatuses.slice(1)).map(s => `<option ${s === memStatus ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <button class="btn green" id="mAdd" ${ro()}>+ เพิ่มสมาชิก</button>
        <button class="btn" id="mImp" ${ro()}>📋 นำเข้ารายชื่อ</button>
        <button class="btn blue" id="mBook">📒 พิมพ์สมุดภาพสมาชิก</button>
        <button class="btn blue" id="mCard">🪪 พิมพ์บัตร QR</button>
        ${isOwner() && list.some(m => (m.status || 'ปกติ') !== 'ปกติ') ? '<button class="btn red" id="mPurge" title="แอดมินหลัก: ลบคนที่ย้ายออก/ลาออก/จบ ที่ติ๊กไว้">🗑️ ลบที่ติ๊ก (ย้าย/ลาออก/จบ)</button>' : ''}
        <span class="muted small">${list.length} คน</span>
      </div>
      <div class="tablebox"><table class="t"><tr><th></th><th>เลขที่สมาชิก</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>เลขที่</th><th>สถานะ</th><th></th></tr>
      ${list.map(m => `<tr><td>${isOwner() && (m.status || 'ปกติ') !== 'ปกติ' ? `<input type="checkbox" data-pg="${esc(m.id)}" style="margin-right:6px">` : ''}${m.photo ? `<img class="thumb" src="${m.photo}">` : '<div class="thumb">👤</div>'}</td><td>${esc(m.id)}</td><td>${esc(m.name)}</td><td>${esc(m.class)}</td><td>${esc(m.no)}</td>
        <td>${(m.status || 'ปกติ') === 'ปกติ' ? '<span class="tag green">ปกติ</span>' : `<span class="tag">${esc(m.status)}</span>`}</td>
        <td class="nowrap"><button class="btn sm" data-e="${esc(m.id)}" ${ro()}>แก้ไข</button> ${can() ? `<button class="btn sm red" data-del="${esc(m.id)}" title="ลบจริง ได้เฉพาะคนที่ไม่มีประวัติเลย (พิมพ์ผิด/เพิ่มซ้ำ)">🗑️</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">ยังไม่มีสมาชิก</td></tr>'}</table></div>`;
    $('mq').oninput = e => { memFilter = e.target.value; const pos = e.target.selectionStart; members(); $('mq').focus(); $('mq').setSelectionRange(pos, pos); };
    $('ms').onchange = e => { memStatus = e.target.value; members(); };
    $('mAdd').onclick = () => memberForm(null);
    $('mImp').onclick = importMembers;
    $('mBook').onclick = () => printMembers('book', list);
    $('mCard').onclick = () => printMembers('card', list);
    $('content').querySelectorAll('[data-e]').forEach(b => b.onclick = () => memberForm(S.members.find(m => m.id === b.dataset.e)));
    if ($('mPurge')) $('mPurge').onclick = async () => {
      const ids = [...document.querySelectorAll('[data-pg]:checked')].map(x => x.dataset.pg);
      if (!ids.length) return toast('ติ๊กเลือกคนที่จะลบก่อน (ติ๊กได้เฉพาะคนที่ย้าย/ลาออก/จบ)', 'warning');
      let pv; try { busy('กำลังตรวจสอบ…'); pv = await call('purgeMembers', { ids, preview: true }); Swal.close(); } catch (e) { Swal.close(); return alertErr(e); }
      const withBills = pv.list.filter(x => x.bills);
      const c = await Swal.fire({ icon: 'warning', title: 'ลบสมาชิก ' + ids.length + ' คน?', width: 560,
        html: `<div style="text-align:left"><ul style="padding-left:20px;margin:6px 0">${pv.list.map(x => `<li>${esc(x.id)} ${esc(x.name)} <span class="small muted">(${esc(x.status)}${x.bills ? ' · เคยซื้อจริง ' + x.bills + ' บิล' : ''})</span></li>`).join('')}</ul>
          <span class="small">• หายจากหน้าครูและหน้าร้าน เอาออกจากเวร/เจ้าหน้าที่ให้ด้วย · เพิ่มเลขเดิมกลับมาใหม่ได้<br>• เก็บสำเนาไว้ในชีต "สมาชิกที่ลบแล้ว" (เผื่อตรวจย้อนหลัง)</span>
          ${withBills.length ? `<div class="small" style="margin-top:8px;padding:6px 8px;background:#fff3e0;border-radius:6px">⚠️ บิลขายจริงของคนนี้ยังอยู่ในรายงาน ถ้าเพิ่มเลขเดิมกลับมา ยอดซื้อสะสมเก่าจะติดมาด้วย ถ้าเป็นบิลทดสอบ ให้ใช้เมนูล้างข้อมูลก่อนเปิดใช้จริง</div>` : ''}</div>`,
        showCancelButton: true, confirmButtonText: '🗑️ ลบ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828', reverseButtons: true });
      if (!c.isConfirmed) return;
      try { await save('purgeMembers', { ids }, 'ลบสมาชิกแล้ว'); } catch (e) { return; }
      await reload(); members();
    };
    $('content').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const m = S.members.find(x => x.id === b.dataset.del);
      const c = await Swal.fire({ icon: 'warning', title: 'ลบสมาชิกถาวร?', html: `<b>${esc(m.id)} ${esc(m.name)}</b><br><br><span class="small">ใช้สำหรับ<b>พิมพ์ผิด/เพิ่มซ้ำ</b>เท่านั้น · ลบได้เฉพาะคนที่ไม่เคยซื้อ ไม่มีหุ้น/เงินออม ไม่เคยเป็นเวร<br>ถ้าคนนี้ย้ายออกหรือจบ ให้กด "แก้ไข" แล้วเปลี่ยนสถานะแทน (ประวัติยังอยู่)</span>`,
        showCancelButton: true, confirmButtonText: '🗑️ ลบถาวร', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828', reverseButtons: true });
      if (!c.isConfirmed) return;
      try { await save('deleteMember', { id: m.id }, 'ลบสมาชิกแล้ว'); } catch (e) { return; }
      await reload(); members();
    });
  }
  // เปลี่ยนสถานะเป็นย้ายออก/จบ: ถ้ายังอยู่ในตารางเวร/เจ้าหน้าที่ ถามว่าเอาออกด้วยไหม
  async function offerRemoveDuty(id) {
    const inOff = S.officers.filter(o => o.memberId === id), inRos = S.roster.filter(r => String(r.memberIds || '').split(',').includes(id));
    if (!inOff.length && !inRos.length) return;
    const m = S.members.find(x => x.id === id) || { name: id };
    const what = [inOff.length ? 'เจ้าหน้าที่ (' + inOff.map(o => o.position).join(', ') + ')' : '', inRos.length ? 'เวรวัน' + inRos.map(r => WEEKDAYS[r.weekday]).join(', ') : ''].filter(Boolean).join(' และ ');
    const c = await Swal.fire({ icon: 'question', title: 'คนนี้ยังอยู่ในตารางเวร', html: `<b>${esc(m.name)}</b> ยังเป็น ${esc(what)}<br>เอาออกด้วยไหม?`, showCancelButton: true, confirmButtonText: 'เอาออก', cancelButtonText: 'ไม่ต้อง' });
    if (!c.isConfirmed) return;
    if (inOff.length) await save('saveOfficers', { list: S.officers.filter(o => o.memberId !== id).map(o => ({ memberId: o.memberId, position: o.position })) });
    if (inRos.length) {
      const roster = {};
      S.roster.forEach(r => { roster[r.weekday] = String(r.memberIds || '').split(',').filter(x => x && x !== id); });
      await save('saveRoster', { days: roster });
    }
    toast('เอาออกจากเวร/เจ้าหน้าที่แล้ว');
  }

  // เทียบชื่อแบบตัดคำนำหน้าและช่องว่าง: "ด.ช. สมชาย  ใจดี" = "เด็กชายสมชาย ใจดี"
  const NAME_PREFIX = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|ดช\.?|ดญ\.?|นาย|นางสาว|น\.ส\.|นส\.?|นาง|ครู|mr\.?|mrs\.?|miss|ms\.?)\s*/i;
  const normName = n => String(n || '').trim().replace(NAME_PREFIX, '').replace(/\s+/g, '').toLowerCase();
  const nextMemberId = () => {
    const ids = S.members.map(x => String(x.id)).filter(x => /^\d+$/.test(x));
    if (!ids.length) return '1';
    const max = ids.reduce((a, x) => Math.max(a, Number(x)), 0), w = Math.max(...ids.map(x => x.length));
    return String(max + 1).padStart(w, '0');
  };
  const memLine = x => `${esc(x.id)} ${esc(x.name)}${x.class ? ' · ' + esc(x.class) : ''} (${esc(x.status || 'ปกติ')})`;

  async function memberForm(m) {
    const isNew = !m;
    m = m || { status: 'ปกติ' };
    let photo;
    const { isConfirmed, value } = await Swal.fire({
      title: isNew ? 'เพิ่มสมาชิก' : 'แก้ไขสมาชิก ' + m.id, width: 600,
      html: `<div class="formgrid">
        <div class="full" style="display:flex;gap:10px;align-items:center"><span id="mPrev">${m.photo ? `<img class="avatar" src="${m.photo}">` : '<div class="avatar">👤</div>'}</span>
          <label class="btn sm">📷 ถ่าย/เลือกรูป<input type="file" id="mPhoto" accept="image/*" capture="user" hidden></label><button type="button" class="btn sm red" id="mPhotoDel">ลบรูป</button></div>
        <div><label class="f">เลขที่สมาชิก *</label><div style="display:flex;gap:6px"><input type="text" id="mId" inputmode="numeric" value="${esc(m.id || '')}">${isNew ? '<button type="button" class="btn sm" id="mNext" title="ใช้เลขที่ว่างถัดไป" style="white-space:nowrap">ถัดไป</button>' : ''}</div><div id="mIdWarn" class="small" style="color:#c62828"></div></div>
        <div><label class="f">ชั้น</label><input type="text" id="mClass" value="${esc(m.class || '')}" placeholder="ป.5"></div>
        <div class="full"><label class="f">ชื่อ-สกุล *</label><input type="text" id="mName" value="${esc(m.name || '')}" placeholder="เด็กชาย..."><div id="mNameWarn" class="small" style="color:#e65100"></div></div>
        <div><label class="f">เลขที่ในห้อง</label><input type="text" id="mNo" value="${esc(m.no || '')}"></div>
        <div><label class="f">สถานะ</label><select id="mStatus">${S.memberStatuses.map(s => `<option ${s === (m.status || 'ปกติ') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="full"><label class="f">หมายเหตุ</label><input type="text" id="mNote" value="${esc(m.note || '')}"></div>
        <p class="full small muted">การจ่ายคืนหุ้น/ปันผลตอนจบการศึกษาจะมาในชุดที่ 2 · ใช้รูปนักเรียนเมื่อผู้ปกครองยินยอมแล้ว</p></div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
      didOpen: () => {
        $('mPhoto').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { photo = await resizeImage(f, 160); $('mPrev').innerHTML = `<img class="avatar" src="${photo}">`; } catch (er) { alertErr(er); } };
        $('mPhotoDel').onclick = () => { photo = ''; $('mPrev').innerHTML = '<div class="avatar">👤</div>'; };
        const chkId = () => { const v = $('mId').value.trim(), o = S.members.find(x => String(x.id) === v && x.id !== m.id); $('mIdWarn').innerHTML = o ? '❌ เลขที่นี้ใช้แล้ว: ' + memLine(o) : ''; };
        const chkName = () => { const n = normName($('mName').value), d = n ? S.members.filter(x => x.id !== m.id && normName(x.name) === n) : []; $('mNameWarn').innerHTML = d.length ? '⚠️ มีชื่อนี้แล้ว: ' + d.map(memLine).join(', ') : ''; };
        $('mId').oninput = chkId; $('mName').oninput = chkName;
        if ($('mNext')) $('mNext').onclick = () => { $('mId').value = nextMemberId(); chkId(); };
        if (isNew && !m.id) { $('mId').value = nextMemberId(); chkId(); }
      },
      preConfirm: () => {
        const id = $('mId').value.trim(), name = $('mName').value.trim();
        if (!id || !name) return Swal.showValidationMessage('กรอกเลขที่สมาชิกและชื่อ');
        const usedBy = S.members.find(x => String(x.id) === id && x.id !== m.id);
        if (usedBy) return Swal.showValidationMessage('เลขที่สมาชิก ' + id + ' ใช้แล้ว (' + usedBy.name + ') กด "ถัดไป" เพื่อใช้เลขที่ว่าง');
        return { originalId: m.id, id, name, class: $('mClass').value.trim(), no: $('mNo').value.trim(), status: $('mStatus').value, note: $('mNote').value.trim(), photo };
      },
    });
    if (!isConfirmed) return;
    const dups = S.members.filter(x => x.id !== m.id && normName(x.name) === normName(value.name));
    if (dups.length) {
      const c = await Swal.fire({ icon: 'warning', title: 'ชื่อนี้มีอยู่แล้ว', html: `<div style="text-align:left">กำลังบันทึก: <b>${esc(value.id)} ${esc(value.name)}</b><br><br>ชื่อเดียวกันที่มีอยู่:<ul style="margin:6px 0;padding-left:20px">${dups.map(x => '<li>' + memLine(x) + '</li>').join('')}</ul>
        <span class="small muted">ถ้าเป็นคนเดียวกัน ให้ยกเลิก (ไม่งั้นยอดซื้อ หุ้น เงินออมจะแยกเป็น 2 บัญชี) · ถ้าเป็นคนละคนที่ชื่อซ้ำกันจริง กดบันทึกต่อได้</span></div>`,
        showCancelButton: true, confirmButtonText: 'คนละคน บันทึกต่อ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#e65100', reverseButtons: true });
      if (!c.isConfirmed) return;
    }
    await save('saveMember', { member: value }, 'บันทึกสมาชิกแล้ว');
    await reload();
    if ((value.status || 'ปกติ') !== 'ปกติ') await offerRemoveDuty(value.id);
    await reload(); members();
  }

  // รับได้ทั้ง "เลขที่<TAB>ชื่อ<TAB>ชั้น" (วางจาก Excel) และ "1043 เด็กชาย... (ป.5)" (คัดลอกจาก Word)
  function parseMembers(text) {
    const rows = [];
    String(text).split(/\r?\n/).forEach(line => {
      const s = line.trim();
      if (!s) return;
      let m = s.match(/^(\d{1,6})\s*[\t,|]\s*([^\t,|]+?)\s*(?:[\t,|]\s*([^\t,|]*))?(?:[\t,|]\s*([^\t,|]*))?$/);
      if (m) { rows.push({ id: m[1], name: m[2].replace(/\s*\((.+)\)\s*$/, ''), class: (m[3] || (m[2].match(/\(([^)]+)\)\s*$/) || [])[1] || '').trim(), no: (m[4] || '').trim() }); return; }
      m = s.match(/^(\d{1,6})\s+(.+?)\s*(?:\(([^)]+)\))?$/);
      if (m) rows.push({ id: m[1], name: m[2].trim(), class: (m[3] || '').trim(), no: '' });
    });
    return rows;
  }

  function importPlan(rows) {
    const byId = {}, cnt = {}, P = { add: [], upd: [], same: [], dupName: [], dupId: [] };
    S.members.forEach(x => { byId[String(x.id)] = x; });
    rows.forEach(r => { cnt[r.id] = (cnt[r.id] || 0) + 1; });
    const fileNames = {};
    rows.forEach(r => { const n = normName(r.name); (fileNames[n] = fileNames[n] || []).push(r); });
    rows.forEach(r => {
      if (cnt[r.id] > 1) { if (!P.dupId.some(x => x.id === r.id)) P.dupId.push({ id: r.id, rows: rows.filter(x => x.id === r.id) }); return; }
      const ex = byId[r.id];
      if (ex) { (normName(ex.name) === normName(r.name) && (ex.class || '') === (r.class || '') ? P.same : P.upd).push({ r, ex, diff: normName(ex.name) !== normName(r.name) }); return; }
      const others = S.members.filter(x => normName(x.name) === normName(r.name)).concat(fileNames[normName(r.name)].filter(x => x !== r).map(x => ({ id: x.id, name: x.name, class: x.class, status: 'ในไฟล์' })));
      (others.length ? P.dupName : P.add).push({ r, others });
    });
    return P;
  }

  async function importMembers() {
    const sec = (icon, title, color, items, fmt) => items.length ? `<div style="margin-top:8px"><b style="color:${color}">${icon} ${title} (${items.length})</b><ul style="margin:4px 0;padding-left:20px;max-height:150px;overflow:auto">${items.slice(0, 200).map(x => '<li>' + fmt(x) + '</li>').join('')}</ul></div>` : '';
    const rl = r => `${esc(r.id)} ${esc(r.name)}${r.class ? ' · ' + esc(r.class) : ''}`;
    const s1 = await Swal.fire({
      title: 'นำเข้ารายชื่อสมาชิก', width: 680,
      html: `<p class="small" style="text-align:left">วางรายชื่อ 1 คนต่อบรรทัด ใช้ได้ 2 แบบ<br>• จาก Excel: <code>เลขที่สมาชิก [แท็บ] ชื่อ-สกุล [แท็บ] ชั้น [แท็บ] เลขที่</code><br>• จาก Word: <code>1043 เด็กชายธีรวัฒน์ ยานิตย์ (ป.5)</code><br>ขั้นถัดไประบบจะแสดงตัวอย่างให้ตรวจก่อนบันทึก</p>
        <textarea id="impText" rows="10" placeholder="1043\tเด็กชาย...\tป.5"></textarea><div id="impPrev" class="small muted" style="text-align:left;margin-top:6px"></div>`,
      showCancelButton: true, confirmButtonText: 'ตรวจรายชื่อ →', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#6a1b9a',
      didOpen: () => { $('impText').oninput = () => { const r = parseMembers($('impText').value); $('impPrev').innerHTML = `อ่านได้ ${r.length} คน` + (r[0] ? ` · ตัวอย่าง: ${esc(r[0].id)} / ${esc(r[0].name)} / ${esc(r[0].class)}` : ''); }; },
      preConfirm: () => { const r = parseMembers($('impText').value); if (!r.length) return Swal.showValidationMessage('ยังอ่านรายชื่อไม่ได้'); return r; },
    });
    if (!s1.isConfirmed) return;
    const P = importPlan(s1.value);
    const html = `<div style="text-align:left;font-size:14px">
      ${P.dupId.length ? '<p style="color:#c62828;margin:0"><b>มีเลขที่สมาชิกซ้ำกันในไฟล์ ระบบจะไม่นำเข้าแถวเหล่านี้ ให้แก้ในไฟล์แล้วนำเข้าใหม่</b></p>' : ''}
      ${sec('❌', 'เลขที่ซ้ำกันเองในไฟล์ (ข้าม)', '#c62828', P.dupId, x => x.rows.map(rl).join(' / '))}
      ${sec('⚠️', 'ชื่อซ้ำกับคนที่มีอยู่แล้ว แต่เลขที่ใหม่', '#e65100', P.dupName, x => `${rl(x.r)} <span class="small muted">↔ ${x.others.map(memLine).join(', ')}</span>`)}
      ${sec('✏️', 'จะแก้ข้อมูลคนเดิม (เลขที่ตรงกัน)', '#1565c0', P.upd, x => `${esc(x.r.id)}: ${esc(x.ex.name)} ${esc(x.ex.class || '')} → <b style="${x.diff ? 'color:#c62828' : ''}">${esc(x.r.name)} ${esc(x.r.class || '')}</b>${x.diff ? ' <span class="small" style="color:#c62828">(ชื่อต่างกัน ตรวจเลขที่ให้ดี)</span>' : ''}`)}
      ${sec('🆕', 'เพิ่มใหม่', '#2e7d32', P.add, x => rl(x.r))}
      ${P.same.length ? `<p class="small muted">ข้อมูลเหมือนเดิม ไม่เปลี่ยน ${P.same.length} คน</p>` : ''}
      ${P.dupName.length ? '<label style="display:flex;gap:8px;margin-top:10px"><input type="checkbox" id="impDupOk"> นำเข้ากลุ่ม ⚠️ ชื่อซ้ำ ด้วย (ติ๊กเฉพาะเมื่อแน่ใจว่าเป็นคนละคน)</label>' : ''}</div>`;
    const doable = P.add.length + P.upd.length + P.dupName.length;
    if (!doable) return Swal.fire({ icon: 'info', title: 'ไม่มีรายการที่ต้องนำเข้า', html, confirmButtonColor: '#6a1b9a', width: 720 });
    const s2 = await Swal.fire({ title: 'ตรวจก่อนนำเข้า', html, width: 720, showCancelButton: true, confirmButtonText: 'ยืนยันนำเข้า', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
      preConfirm: () => ({ dupOk: !!($('impDupOk') && $('impDupOk').checked) }) });
    if (!s2.isConfirmed) return;
    const rows = P.add.concat(P.upd).map(x => x.r).concat(s2.value.dupOk ? P.dupName.map(x => x.r) : []);
    if (!rows.length) return toast('ไม่มีรายการที่เลือกนำเข้า', 'info');
    const r = await save('importMembers', { rows });
    await reload(); members();
    const skipped = P.dupId.reduce((a, x) => a + x.rows.length, 0) + (s2.value.dupOk ? 0 : P.dupName.length);
    Swal.fire({ icon: 'success', title: 'นำเข้าแล้ว', text: `เพิ่มใหม่ ${r.added} คน · อัปเดต ${r.updated} คน` + (skipped ? ` · ข้าม ${skipped} แถว` : ''), confirmButtonColor: '#6a1b9a' });
  }

  function printMembers(kind, list) {
    const school = S.settings.schoolName || '';
    if (kind === 'book') {
      const byClass = {};
      list.forEach(m => { (byClass[m.class || '-'] = byClass[m.class || '-'] || []).push(m); });
      const html = Object.keys(byClass).map(c => `<h2>ชั้น ${esc(c)}</h2><div class="grid">${byClass[c].map(m => `<div class="m">${m.photo ? `<img src="${m.photo}">` : '<div class="ph">ไม่มีรูป</div>'}<div class="id">${esc(m.id)}</div><div class="nm">${esc(m.name)}</div></div>`).join('')}</div>`).join('');
      openPrint('สมุดภาพสมาชิก', `<h1>สมุดภาพสมาชิกสหกรณ์ ${esc(school)}</h1>${html}`,
        `h1 { font-size: 16pt; text-align: center; } h2 { font-size: 13pt; margin: 8px 0 4px; border-bottom: 1px solid #999; }
         .m { width: 36mm; padding: 2mm; text-align: center; page-break-inside: avoid; } .m img, .ph { width: 28mm; height: 28mm; object-fit: cover; border-radius: 3mm; margin: 0 auto; display: block; }
         .ph { background: #eee; font-size: 8pt; display: grid; place-items: center; } .id { font-size: 16pt; font-weight: 800; } .nm { font-size: 9.5pt; line-height: 1.15; }`);
    } else {
      const html = list.map(m => `<div class="cd"><div class="hd">สหกรณ์ ${esc(school)}</div><div class="bd">${m.photo ? `<img src="${m.photo}">` : '<div class="ph"></div>'}
        <div class="tx"><div class="nm">${esc(m.name)}</div><div>ชั้น ${esc(m.class)}</div><div class="id">${esc(m.id)}</div></div><div class="q">${qrSvg('M:' + m.id, 2)}</div></div></div>`).join('');
      openPrint('บัตรสมาชิก', `<div class="grid">${html}</div>`,
        `.cd { width: 85mm; height: 54mm; border: 1px dashed #999; margin: 1mm; overflow: hidden; page-break-inside: avoid; }
         .hd { background: #6a1b9a; color: #fff; font-size: 10pt; padding: 1.5mm 3mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
         .bd { display: flex; gap: 2mm; padding: 3mm; align-items: center; } .bd img, .ph { width: 22mm; height: 22mm; object-fit: cover; border-radius: 2mm; background: #eee; }
         .tx { flex: 1; font-size: 9.5pt; } .nm { font-weight: 700; font-size: 10.5pt; } .id { font-size: 18pt; font-weight: 800; color: #4a148c; } .q svg { width: 24mm; height: 24mm; }`);
    }
  }

  /* ---------------- เจ้าหน้าที่และเวร ---------------- */
  function staff() {
    let officers = S.officers.map(o => ({ memberId: o.memberId, position: o.position }));
    const roster = {};
    S.roster.forEach(r => { roster[r.weekday] = String(r.memberIds || '').split(',').filter(Boolean); });
    const mName = id => (S.members.find(m => m.id === id) || {}).name || id;
    const draw = () => {
      $('content').innerHTML = `<h2 class="page">เจ้าหน้าที่สหกรณ์และตารางเวร</h2>
        <div class="card"><h2>เจ้าหน้าที่ (นักเรียน)</h2>
          <div class="row wrap"><input type="text" id="oId" inputmode="numeric" placeholder="เลขที่สมาชิก" style="max-width:160px">
            <select id="oPos" style="max-width:200px">${POSITIONS.map(p => `<option>${p}</option>`).join('')}</select><button class="btn purple" id="oAdd" ${ro()}>+ เพิ่ม</button></div>
          <table class="t" style="margin-top:10px"><tr><th>เลขที่สมาชิก</th><th>ชื่อ-สกุล</th><th>ตำแหน่ง</th><th></th></tr>
          ${officers.map((o, i) => `<tr><td>${esc(o.memberId)}</td><td>${esc(mName(o.memberId))}</td><td>${esc(o.position)}</td><td><button class="btn sm red" data-x="${i}" ${ro()}>ลบ</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">ยังไม่มี</td></tr>'}</table></div>
        <div class="card"><h2>ตารางเวรขายของ (ใช้ซ้ำทุกสัปดาห์)</h2><p class="small muted">แตะชื่อเพื่อเลือก · วันขายจริงปรับเปลี่ยนได้ที่มือถือหน้าร้านตอนเปิดร้าน</p>
          ${[1, 2, 3, 4, 5].map(wd => `<div style="margin:10px 0"><b>${WEEKDAYS[wd]}</b><div class="chips" style="margin-top:4px">${officers.map(o => `<button class="chip ${(roster[wd] || []).includes(o.memberId) ? 'on' : ''}" data-wd="${wd}" data-id="${esc(o.memberId)}" ${ro()}>${esc(mName(o.memberId))}</button>`).join('') || '<span class="muted small">เพิ่มเจ้าหน้าที่ก่อน</span>'}</div></div>`).join('')}
        </div>
        <button class="btn green block" id="sSave" ${ro()}>บันทึกเจ้าหน้าที่และตารางเวร</button>`;
      $('oAdd').onclick = () => {
        const id = $('oId').value.trim();
        if (!S.members.some(m => m.id === id)) return toast('ไม่พบเลขที่สมาชิก ' + id, 'error');
        officers.push({ memberId: id, position: $('oPos').value });
        draw();
      };
      $('content').querySelectorAll('[data-x]').forEach(b => b.onclick = async () => {
        const o = officers[b.dataset.x], id = o.memberId;
        const c = await Swal.fire({ icon: 'warning', title: 'ลบ ' + mName(id) + '?', html: `ออกจากตำแหน่ง <b>${esc(o.position)}</b> และตารางเวรทุกวัน<br><span class="small muted">ประวัติวันขาย ใบส่งเงิน และเอกสารที่เคยลงชื่อไว้ <b>ยังอยู่ครบ</b> · ข้อมูลสมาชิก หุ้น เงินออม ไม่ถูกลบ</span>`, showCancelButton: true, confirmButtonText: 'ลบออก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828' });
        if (!c.isConfirmed) return;
        officers.splice(b.dataset.x, 1); Object.keys(roster).forEach(k => { roster[k] = roster[k].filter(x => x !== id); });
        await save('saveOfficers', { list: officers });
        await save('saveRoster', { days: roster }, 'ลบ ' + mName(id) + ' แล้ว');
        await reload(); staff();
      });
      $('content').querySelectorAll('[data-wd]').forEach(b => b.onclick = () => {
        const wd = b.dataset.wd, id = b.dataset.id, l = roster[wd] || (roster[wd] = []);
        roster[wd] = l.includes(id) ? l.filter(x => x !== id) : l.concat(id);
        draw();
      });
      $('sSave').onclick = async () => {
        await save('saveOfficers', { list: officers });
        await save('saveRoster', { days: roster }, 'บันทึกแล้ว');
        await reload(); staff();
      };
    };
    draw();
  }

  /* ---------------- ตั้งค่า ---------------- */
  const MENUS = [['dash', '📊 แดชบอร์ด'], ['reports', '📄 รายงาน'], ['days', '🗓️ วันขาย'], ['hours', '🕐 เวลาเปิดร้าน'], ['book', '📒 สมุดเงินสด'], ['receipts', '🧾 ใบเสร็จ'], ['products', '📦 สินค้า'], ['receive', '📥 รับสินค้าเข้า'], ['writeoff', '🗑️ ตัดสต็อก'], ['members', '👥 สมาชิก'], ['finance', '🏦 หุ้นและเงินออม'], ['staff', '🧑‍💼 เจ้าหน้าที่และเวร']];
  function settings() {
    const st = S.settings;
    const field = (k, label, ph) => `<div><label class="f">${label}</label><input type="text" id="s_${k}" value="${esc(st[k] || '')}" placeholder="${ph || ''}" ${ro()}></div>`;
    $('content').innerHTML = `<h2 class="page">ตั้งค่า</h2>
      <div class="card"><h2>ข้อมูลสหกรณ์</h2><div class="formgrid">
        ${field('schoolName', 'ชื่อโรงเรียน')}${field('coopName', 'ชื่อกลุ่มกิจกรรม')}
        ${field('teacherName', 'ครูผู้ดูแลสหกรณ์ (ลงนามในเอกสาร)')}${field('directorName', 'ผู้อำนวยการ')}
        ${field('sharePrice', 'ราคาหุ้นละ (บาท)', 'เช่น 10')}<div></div>
        <div class="full"><label class="f">ที่อยู่สหกรณ์ (พิมพ์ในหัวใบเสร็จ)</label><input type="text" id="s_coopAddress" value="${esc(st.coopAddress || '')}" placeholder="เช่น ม.1 ต.… อ.… จ.… รหัสไปรษณีย์" ${ro()}></div>
        ${field('yearStart', 'รอบยอดซื้อสะสมสมาชิก: เริ่ม (เดือน-วัน)', '05-16')}${field('yearEnd', 'รอบยอดซื้อสะสมสมาชิก: สิ้นสุด (เดือน-วัน)', '03-31')}
      </div>
      <h2 style="margin-top:14px">ใบเสร็จรับเงิน</h2><div class="formgrid">
        ${field('rcptBook', 'เล่มที่ปัจจุบัน', 'เช่น 267')}${field('rcptNext', 'เลขที่ถัดไป', 'เช่น 15')}
        ${field('rcptPerBook', 'จำนวนใบต่อเล่ม', '50')}<div class="small muted" style="align-self:end">ครบจำนวนใบแล้วระบบขึ้นเล่มใหม่ให้เอง · ตั้งค่าต่อจากใบเสร็จกระดาษเล่มเดิมได้</div>
      </div><button class="btn green" id="stSave" style="margin-top:12px" ${ro()}>บันทึก</button></div>
      <div class="card"><h2>เครื่องหน้าร้าน</h2>
        <button class="btn purple" id="dvAdd" ${ro()}>+ ลงทะเบียนมือถือหน้าร้าน (สร้าง QR)</button>
        <button class="btn" id="dvSign">🖨️ พิมพ์ป้าย QR เข้าหน้าร้าน</button>
        ${isOwner() && S.devices.some(d => d.active !== 'ใช่' || (d.expires && d.expires < ymd())) ? '<button class="btn red" id="dvPurgeAll">🗑️ ลบเครื่องที่ยกเลิก/หมดอายุทั้งหมด</button>' : ''}
        <table class="t" style="margin-top:10px"><tr><th>ชื่อเครื่อง</th><th>ลงทะเบียนเมื่อ</th><th>ใช้ล่าสุด</th><th>สถานะ</th><th></th></tr>
        ${S.devices.filter(d => !d.expires || d.expires >= ymd()).map(d => `<tr><td>${esc(d.name)}${d.expires ? '<br><span class="small muted">ชั่วคราว ใช้ได้ถึง ' + esc(String(d.expires).slice(0, 16)) + '</span>' : ''}</td><td>${esc(d.createdAt)}</td><td>${esc(d.lastSeen)}</td><td>${d.active === 'ใช่' ? '<span class="tag green">ใช้งาน</span>' : '<span class="tag red">ยกเลิกแล้ว</span>'}</td>
          <td class="nowrap">${d.active === 'ใช่' && can() ? `<button class="btn sm red" data-rv="${esc(d.id)}">ยกเลิกเครื่อง</button> ` : ''}${isOwner() ? `<button class="btn sm" data-dvdel="${esc(d.id)}" title="ลบออกจากรายการ (แอดมินหลัก)">🗑️ ลบ</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ยังไม่มีเครื่อง</td></tr>'}</table></div>
      ${(() => { let b = null; try { b = JSON.parse(st.lastBackup || 'null'); } catch (e) { /* ignore */ }
        const old = b && (Date.now() - new Date(String(b.at).replace(' ', 'T') + '+07:00').getTime()) > 8 * 864e5;
        return `<div class="card"><h2>💾 สำรองข้อมูล</h2>
        ${b ? `<p>สำรองล่าสุด: <b>${esc(String(b.at).slice(0, 16))}</b> (${esc(b.why || '')}) ${old ? '<span class="tag red">เกิน 1 สัปดาห์ ตรวจสอบระบบสำรอง</span>' : '<span class="tag green">ปกติ</span>'}<br>
          <a href="${esc(b.folderUrl)}" target="_blank" rel="noopener">📁 เปิดโฟลเดอร์ "สำรองข้อมูลสหกรณ์" ใน Google Drive</a></p>`
          : '<p class="muted">ยังไม่เคยสำรองข้อมูล</p>'}
        <p class="small muted">ระบบสำรองทั้งไฟล์ทุกวันศุกร์ 18:00 น. เก็บไว้ 12 ชุดล่าสุด (ประมาณ 3 เดือน) · ถ้าข้อมูลเสีย ให้เปิดไฟล์สำรองชุดที่ต้องการแล้วแจ้งผู้ดูแลระบบ</p>
        ${isOwner() ? '<button class="btn blue" id="bkNow">💾 สำรองตอนนี้</button>' : ''}</div>`; })()}
      <div class="card"><h2>↕️ ลำดับสินค้าแบบ "จัดเอง"</h2>
        <p class="small muted">ใช้ตอนพิมพ์แคตตาล็อก สติกเกอร์ QR และป้ายราคา เมื่อเลือก "เรียงจัดเอง" · สินค้าใหม่ที่ยังไม่ได้จัดจะต่อท้ายตามรหัส</p>
        <div class="tablebox" style="max-height:320px"><table class="t" id="poTable"></table></div>
        <div class="row wrap" style="margin-top:8px;gap:8px"><button class="btn green" id="poSave" ${ro()}>บันทึกลำดับ</button><button class="btn" id="poReset" ${ro()}>เรียงใหม่ตามรหัส</button><span class="small muted" id="poMsg"></span></div></div>
      <div class="card"><h2>👁️ เมนูที่แสดง</h2>
        <p class="small muted">ปิดเมนูที่ยังไม่ใช้ เพื่อไม่ให้สับสน (ข้อมูลไม่หาย เปิดกลับมาได้ทุกเมื่อ) · ตอนนี้ระยะที่ 1 ยังไม่ใช้ หุ้น/เงินออม จึงซ่อนไว้</p>
        <div class="chips" id="hmList">${MENUS.map(([k, l]) => `<label class="chip" style="cursor:pointer"><input type="checkbox" data-hm="${k}" ${hidden().includes(k) ? '' : 'checked'} ${ro()}> ${l}</label>`).join('')}</div>
        <button class="btn green" id="hmSave" style="margin-top:8px" ${ro()}>บันทึกเมนูที่แสดง</button></div>
      ${isOwner() ? (() => { const nCo = S.admins.filter(a => a.role === 'coowner').length, mx = S.coownerMax || 3, left = mx - nCo;
        return `<div class="card"><h2>ผู้เข้าหน้าครู (Gmail)</h2>
        <div class="alert ${left > 0 ? 'green' : 'yellow'}" style="margin:0 0 8px">⭐ แอดมินหลัก: ใช้ไป <b>${nCo}/${mx}</b> คน · ${left > 0 ? 'เพิ่มได้อีก <b>' + left + '</b> คน' : '<b>เต็มแล้ว</b> ต้องลบหรือลดสิทธิ์คนเดิมก่อน'} · แอดมินแก้ไขได้ / ดูอย่างเดียว เพิ่มได้ไม่จำกัด</div>
        <div class="row wrap"><input type="email" id="adEmail" placeholder="อีเมล Gmail" style="max-width:260px"><input type="text" id="adName" placeholder="ชื่อ" style="max-width:200px">
          <select id="adRole" style="max-width:240px"><option value="admin">✏️ แอดมินแก้ไขได้</option><option value="viewer">👁️ ดูอย่างเดียว</option><option value="coowner" ${left > 0 ? '' : 'disabled'}>⭐ แอดมินหลัก (เหลือ ${Math.max(0, left)} ที่)</option></select><button class="btn purple" id="adAdd">+ เพิ่ม</button></div>
        <details style="margin-top:6px"><summary class="small">สิทธิ์แต่ละระดับทำอะไรได้บ้าง</summary><div class="small" style="line-height:1.7;margin-top:4px">
          👁️ <b>ดูอย่างเดียว</b> ดูทุกหน้า พิมพ์รายงานได้ แก้ไขไม่ได้<br>
          ✏️ <b>แอดมินแก้ไขได้</b> งานประจำวันทั้งหมด: สินค้า รับเข้า ตรวจปิดร้าน ใบเสร็จ เวร เวลาเปิดร้าน<br>
          ⭐ <b>แอดมินหลัก</b> ทำได้ทุกอย่างเหมือนเจ้าของระบบ: เพิ่ม/ลบแอดมิน ล้างข้อมูล ลบสมาชิก ลบเครื่อง สำรองข้อมูล · แตะบัญชีเจ้าของระบบไม่ได้ และเปลี่ยนสิทธิ์/ลบตัวเองไม่ได้<br>
          👑 <b>เจ้าของระบบ</b> ${esc(S.admins.find(a => a.role === 'owner')?.email || '')} ลบไม่ได้ · งานหลังบ้านของ Google (อัปเดตโค้ด ให้สิทธิ์ใหม่) ต้องใช้บัญชีนี้</div></details>
        <table class="t" style="margin-top:10px"><tr><th>อีเมล</th><th>ชื่อ</th><th>สิทธิ์</th><th></th></tr>
        ${S.admins.slice().sort((x, y) => ['owner', 'coowner', 'admin', 'viewer'].indexOf(x.role) - ['owner', 'coowner', 'admin', 'viewer'].indexOf(y.role)).map(a => { const me = a.email.toLowerCase() === String(S.me.email || '').toLowerCase(), fixed = a.role === 'owner' || me;
          return `<tr><td>${esc(a.email)}${me ? ' <span class="tag">คุณ</span>' : ''}</td><td>${esc(a.name)}</td>
          <td>${fixed ? ROLE_TH[a.role] || a.role : `<select data-adr="${esc(a.email)}" data-nm="${esc(a.name)}">${['coowner', 'admin', 'viewer'].map(r => `<option value="${r}" ${a.role === r ? 'selected' : ''} ${r === 'coowner' && a.role !== 'coowner' && left <= 0 ? 'disabled' : ''}>${ROLE_TH[r]}</option>`).join('')}</select>`}</td>
          <td>${fixed ? '' : `<button class="btn sm red" data-ad="${esc(a.email)}">ลบ</button>`}</td></tr>`; }).join('')}</table></div>`; })() : ''}`;
    $('stSave').onclick = async () => {
      const v = {};
      ['schoolName', 'coopName', 'teacherName', 'directorName', 'sharePrice', 'yearStart', 'yearEnd', 'coopAddress', 'rcptBook', 'rcptNext', 'rcptPerBook'].forEach(k => { v[k] = $('s_' + k).value.trim(); });
      if (!['rcptBook', 'rcptNext', 'rcptPerBook'].every(k => /^\d+$/.test(v[k]) && Number(v[k]) > 0)) return toast('เล่มที่ เลขที่ และจำนวนใบต่อเล่ม ต้องเป็นตัวเลข', 'warning');
      if (Number(v.rcptNext) > Number(v.rcptPerBook)) return toast('เลขที่ถัดไปต้องไม่เกินจำนวนใบต่อเล่ม', 'warning');
      if (v.sharePrice && !(num(v.sharePrice) > 0)) return toast('ราคาหุ้นต้องเป็นตัวเลข', 'warning');
      if (![v.yearStart, v.yearEnd].every(x => /^\d{2}-\d{2}$/.test(x))) return toast('วันเปิด/ปิดปีการศึกษาใช้รูปแบบ เดือน-วัน เช่น 05-16', 'warning');
      await save('saveSettings', { settings: v }, 'บันทึกแล้ว');
      await reload(); settings();
    };
    $('dvAdd').onclick = pairDevice;
    $('dvSign').onclick = printShopSign;
    { // ลำดับจัดเอง
      const plist = S.products.filter(sellable);
      let ord = customOrder(plist), dirty = false;
      const draw = () => {
        $('poTable').innerHTML = '<tr><th>ลำดับ</th><th>สินค้า</th><th>หมวด</th><th></th></tr>' + ord.map((c, i) => { const p = plist.find(x => x.code === c);
          return `<tr><td class="c">${i + 1}</td><td>${esc(p.name)} <span class="small muted">${esc(c)}</span></td><td class="small">${esc(p.category || '')}</td>
            <td class="nowrap">${can() ? `<button class="btn sm" data-pu="${i}" ${i ? '' : 'disabled'}>↑</button><button class="btn sm" data-pd="${i}" ${i < ord.length - 1 ? '' : 'disabled'}>↓</button>` : ''}</td></tr>`; }).join('');
        $('poMsg').textContent = dirty ? 'ยังไม่ได้บันทึก' : '';
        const sw = (i, j) => { [ord[i], ord[j]] = [ord[j], ord[i]]; dirty = true; draw(); };
        document.querySelectorAll('[data-pu]').forEach(b => b.onclick = () => sw(+b.dataset.pu, +b.dataset.pu - 1));
        document.querySelectorAll('[data-pd]').forEach(b => b.onclick = () => sw(+b.dataset.pd, +b.dataset.pd + 1));
      };
      draw();
      $('poReset').onclick = () => { ord = plist.slice().sort(natCode).map(p => p.code); dirty = true; draw(); };
      $('poSave').onclick = async () => { const r = await save('saveProdOrder', { list: ord }, 'บันทึกลำดับแล้ว'); S.settings.prodOrder = JSON.stringify(r.prodOrder); dirty = false; draw(); };
    }
    if ($('bkNow')) $('bkNow').onclick = async () => {
      busy('กำลังสำรองข้อมูล…');
      try { const r = await call('backupNow'); Swal.close(); await Swal.fire({ icon: 'success', title: 'สำรองแล้ว', html: `${esc(r.name)}<br><a href="${esc(r.folderUrl)}" target="_blank" rel="noopener">เปิดโฟลเดอร์สำรอง</a>` }); await reload(); settings(); }
      catch (e) { Swal.close(); alertErr(e); }
    };
    $('hmSave').onclick = async () => {
      const list = [...document.querySelectorAll('[data-hm]')].filter(x => !x.checked).map(x => x.dataset.hm);
      await save('saveHiddenMenus', { list }, 'บันทึกแล้ว');
      await reload(); settings();
    };
    const purgeDev = async (ids) => {
      const names = S.devices.filter(d => ids.includes(d.id)).map(d => d.name + (d.active === 'ใช่' ? ' (ยังใช้งานอยู่ จะขายต่อไม่ได้ทันที)' : ''));
      const c = await Swal.fire({ icon: 'warning', title: 'ลบเครื่อง ' + ids.length + ' เครื่อง?', html: `<div style="text-align:left"><ul style="padding-left:20px;margin:6px 0">${names.map(n => '<li>' + esc(n) + '</li>').join('')}</ul><span class="small muted">ลบออกจากรายการถาวร · บิลที่เคยขายจากเครื่องนี้ยังอยู่ครบ · ถ้าจะใช้เครื่องนี้อีกต้องลงทะเบียนใหม่</span></div>`,
        showCancelButton: true, confirmButtonText: '🗑️ ลบ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828', reverseButtons: true });
      if (!c.isConfirmed) return;
      try { await save('purgeDevices', { ids }, 'ลบเครื่องแล้ว'); } catch (e) { return; }
      await reload(); settings();
    };
    $('content').querySelectorAll('[data-dvdel]').forEach(b => b.onclick = () => purgeDev([b.dataset.dvdel]));
    if ($('dvPurgeAll')) $('dvPurgeAll').onclick = () => purgeDev(S.devices.filter(d => d.active !== 'ใช่' || (d.expires && d.expires < ymd())).map(d => d.id));
    $('content').querySelectorAll('[data-rv]').forEach(b => b.onclick = async () => {
      const c = await Swal.fire({ icon: 'warning', title: 'ยกเลิกเครื่องนี้?', text: 'เครื่องนี้จะใช้ขายไม่ได้ทันที ต้องลงทะเบียนใหม่ถ้าจะใช้อีก', showCancelButton: true, confirmButtonText: 'ยกเลิกเครื่อง', cancelButtonText: 'ไม่', confirmButtonColor: '#c62828' });
      if (!c.isConfirmed) return;
      await save('revokeDevice', { id: b.dataset.rv }, 'ยกเลิกแล้ว');
      await reload(); settings();
    });
    if ($('adAdd')) {
      $('adAdd').onclick = async () => {
        const role = $('adRole').value;
        if (role === 'coowner') { const c = await Swal.fire({ icon: 'warning', title: 'เพิ่มแอดมินหลัก?', html: `<b>${esc($('adEmail').value)}</b> จะทำได้ทุกอย่างเหมือนเจ้าของระบบ รวมถึงล้างข้อมูลและเพิ่ม/ลบแอดมิน`, showCancelButton: true, confirmButtonText: 'เพิ่ม', cancelButtonText: 'ยกเลิก' }); if (!c.isConfirmed) return; }
        try { await save('saveAdmin', { email: $('adEmail').value, name: $('adName').value, role }, 'เพิ่มแล้ว'); } catch (e) { return; }
        await reload(); settings();
      };
      $('content').querySelectorAll('[data-adr]').forEach(sel => sel.onchange = async () => {
        try { await save('saveAdmin', { email: sel.dataset.adr, name: sel.dataset.nm, role: sel.value }, 'เปลี่ยนสิทธิ์แล้ว'); } catch (e) { /* แจ้งแล้ว */ }
        await reload(); settings();
      });
      $('content').querySelectorAll('[data-ad]').forEach(b => b.onclick = async () => {
        const c = await Swal.fire({ title: 'ลบสิทธิ์ ' + b.dataset.ad + '?', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ไม่', confirmButtonColor: '#c62828' });
        if (!c.isConfirmed) return;
        await save('removeAdmin', { email: b.dataset.ad }, 'ลบแล้ว'); await reload(); settings();
      });
    }
  }

  /* ---------------- หุ้น เงินออม ปันผล ---------------- */
  let F = null, finTab = 'members', finQ = '', finClass = '';
  const R$ = () => window.CoopReports;
  const money2 = v => Number(v || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ACC_ICON = { 'หุ้น': '📈', 'เงินออม': '🐷', 'ปันผล': '🎁' };

  function bahtText(n) {
    n = Math.round(Number(n || 0) * 100) / 100;
    if (!n) return 'ศูนย์บาทถ้วน';
    const D = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'], P = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
    const read = x => {
      if (!x) return '';
      if (x >= 1000000) return read(Math.floor(x / 1000000)) + 'ล้าน' + read(x % 1000000);
      const s = String(x); let out = '';
      for (let i = 0; i < s.length; i++) {
        const d = Number(s[i]), pos = s.length - i - 1;
        if (!d) continue;
        if (pos === 0 && d === 1 && s.length > 1) out += 'เอ็ด';
        else if (pos === 1 && d === 2) out += 'ยี่';
        else if (pos === 1 && d === 1) out += '';
        else out += D[d];
        out += P[pos];
      }
      return out;
    };
    const b = Math.floor(n), st = Math.round((n - b) * 100);
    return (b ? read(b) + 'บาท' : '') + (st ? read(st) + 'สตางค์' : 'ถ้วน');
  }

  async function finance() {
    F = await call('finInit');
    const T = F.rows.reduce((a, r) => { a.shares += r.shares; a.value += r.shareValue; a.sav += r.savings; a.div += r.dividend; if (r.shares || r.savings) a.n++; return a; }, { shares: 0, value: 0, sav: 0, div: 0, n: 0 });
    const kpi = (icon, cls, k, v, s) => `<div class="kpi ${cls}"><div class="ki">${icon}</div><div><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div></div>`;
    $('content').innerHTML = `<h2 class="page">🏦 หุ้นและเงินออม</h2>
      ${F.sharePrice ? '' : `<div class="card wbanner">⚠️ ยังไม่ได้ตั้ง<b>ราคาหุ้น</b> ไปที่ ⚙️ ตั้งค่า > ราคาหุ้นละ (บาท) ก่อนบันทึกหุ้น</div>`}
      <div class="kpis">
        ${kpi('📈', 'k1', 'หุ้นทั้งหมด', T.shares.toLocaleString('th-TH') + ' หุ้น', baht(T.value) + (F.sharePrice ? ` · หุ้นละ ${baht(F.sharePrice)}` : ''))}
        ${kpi('🐷', 'k2', 'เงินออมทั้งหมด', baht(T.sav), T.n + ' คนมีบัญชี')}
        ${kpi('🎁', 'k3', 'ปันผลค้างจ่าย', baht(T.div), 'จ่ายเมื่อจบ ป.6 / ย้าย')}
        ${kpi('💵', 'k4', 'เงินสดวันนี้', baht(F.today.in - F.today.out), `รับ ${baht(F.today.in)} · จ่าย ${baht(F.today.out)}`)}
      </div>
      <div class="seg" style="margin:4px 0 12px">${[['members', '👥 สมาชิก'], ['recent', '🧾 รายการล่าสุด'], ['dividend', '🎁 ปันผล'], ['import', '📥 นำเข้ายอดยกมา']].map(([k, l]) => `<button data-ft="${k}" class="${finTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="finBody"></div>`;
    $('content').querySelectorAll('[data-ft]').forEach(b => b.onclick = () => { finTab = b.dataset.ft; finance(); });
    ({ members: finMembers, recent: finRecent, dividend: finDividend, import: finImport })[finTab]();
  }

  function finMembers() {
    const classes = [...new Set(F.rows.map(r => r.class).filter(Boolean))].sort((a, b) => Coop.classRank(a) - Coop.classRank(b));
    const draw = () => {
      const q = finQ.trim().toLowerCase();
      const list = sortMembers(F.rows.filter(r => (!finClass || r.class === finClass) && (!q || r.id.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)) && (r.status === 'ปกติ' || r.shares || r.savings || r.dividend)));
      $('finTbl').innerHTML = `<tr><th>เลขที่</th><th>ชื่อ–สกุล</th><th>ชั้น</th><th class="r">หุ้น</th><th class="r">เงินออม</th><th class="r">ปันผลค้าง</th><th></th></tr>` +
        (list.map(r => `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}${r.status !== 'ปกติ' ? ` <span class="tag yellow">${esc(r.status)}</span>` : ''}</td><td>${esc(r.class || '')}</td>
          <td class="r">${r.shares ? r.shares.toLocaleString('th-TH') + ' <span class="small muted">(' + money2(r.shareValue) + ')</span>' : '-'}</td>
          <td class="r">${r.savings ? money2(r.savings) : '-'}</td><td class="r">${r.dividend ? money2(r.dividend) : '-'}</td>
          <td class="r nowrap">${can() && r.status === 'ปกติ' ? `<button class="btn sm green" data-q="ฝาก" data-m="${esc(r.id)}">ฝาก</button> <button class="btn sm purple" data-q="ซื้อหุ้น" data-m="${esc(r.id)}">หุ้น</button> ` : ''}<button class="btn sm" data-open="${esc(r.id)}">📒 บัญชี</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">ไม่พบสมาชิก</td></tr>');
      $('finTbl').querySelectorAll('[data-open]').forEach(b => b.onclick = () => finMember(b.dataset.open));
      $('finTbl').querySelectorAll('[data-q]').forEach(b => b.onclick = () => finDo(b.dataset.m, b.dataset.q === 'ฝาก' ? 'เงินออม' : 'หุ้น', b.dataset.q));
    };
    $('finBody').innerHTML = `<div class="card"><div class="row wrap">
        <input type="search" id="finQ" placeholder="🔍 ค้นหาเลขที่หรือชื่อ" value="${esc(finQ)}" style="max-width:280px">
        <select id="finClass" style="max-width:160px"><option value="">ทุกชั้น</option>${classes.map(c => `<option ${c === finClass ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <span class="grow"></span><button class="btn" id="finPrintReg">🖨️ พิมพ์ทะเบียน</button></div>
      <div style="overflow:auto"><table class="t" id="finTbl" style="margin-top:10px"></table></div></div>`;
    $('finQ').oninput = e => { finQ = e.target.value; draw(); };
    $('finClass').onchange = e => { finClass = e.target.value; draw(); };
    $('finPrintReg').onclick = async () => { try { const d = await R$().BUILD.register(); R$().printDoc(d); } catch (e) { alertErr(e); } };
    draw();
  }

  async function finDo(memberId, account, type) {
    const r = F.rows.find(x => x.id === memberId) || {};
    const isShare = account === 'หุ้น';
    if (isShare && !F.sharePrice) return toast('ตั้งราคาหุ้นในหน้าตั้งค่าก่อน', 'warning');
    const bal = isShare ? `มีอยู่ ${r.shares || 0} หุ้น (${money2(r.shareValue)} บาท)` : account === 'เงินออม' ? `คงเหลือ ${money2(r.savings)} บาท` : `ค้างจ่าย ${money2(r.dividend)} บาท`;
    const { value, isConfirmed } = await Swal.fire({
      title: `${ACC_ICON[account]} ${type}`,
      html: `<div style="text-align:left"><b>${esc(r.id)} ${esc(r.name)}</b> <span class="muted">${esc(r.class || '')}</span><br><span class="small muted">${bal}</span>
        <label class="f" style="margin-top:10px">${isShare ? 'จำนวนหุ้น' : 'จำนวนเงิน (บาท)'}</label>
        <input type="number" id="fdAmt" class="swal2-input" style="margin:0;width:100%" min="0" step="${isShare ? 1 : 'any'}" inputmode="decimal">
        <div id="fdCalc" class="small" style="margin-top:6px;min-height:18px"></div>
        <label class="f" style="margin-top:8px">หมายเหตุ (ถ้ามี)</label><input type="text" id="fdNote" class="swal2-input" style="margin:0;width:100%"></div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', focusConfirm: false,
      didOpen: () => {
        const el = document.getElementById('fdAmt'); el.focus();
        el.oninput = () => { const v = Number(el.value || 0); document.getElementById('fdCalc').textContent = isShare ? (v ? `= ${money2(v * F.sharePrice)} บาท (${bahtText(v * F.sharePrice)})` : '') : (v ? bahtText(v) : ''); };
      },
      preConfirm: () => {
        const v = Number(document.getElementById('fdAmt').value || 0);
        if (!(v > 0)) return Swal.showValidationMessage('กรอกจำนวนให้ถูกต้อง');
        if (isShare && Math.floor(v) !== v) return Swal.showValidationMessage('จำนวนหุ้นต้องเป็นจำนวนเต็ม');
        return { v, note: document.getElementById('fdNote').value };
      },
    });
    if (!isConfirmed) return;
    let res; try { res = await save('finTx', { memberId, account, type, shares: isShare ? value.v : 0, amount: isShare ? 0 : value.v, note: value.note }); } catch (e) { return; }
    await finReceiptAsk([res.tx]);
    if ($('finStmt')) finMember(memberId); else finance();
  }

  async function finReceiptAsk(txs, title) {
    const sum = txs.reduce((a, t) => a + Math.abs(Number(t.amount)), 0);
    const c = await Swal.fire({ icon: 'success', title: title || 'บันทึกแล้ว', html: `เลขที่ ${txs.map(t => '<b>' + esc(t.id) + '</b>').join(', ')}<br>จำนวนเงิน ${money2(sum)} บาท`, showCancelButton: true, confirmButtonText: '🖨️ พิมพ์ใบเสร็จ', cancelButtonText: 'ปิด' });
    if (c.isConfirmed) finReceipt(txs);
  }

  function finReceipt(txs) {
    // ใช้แบบฟอร์มเดียวกับใบเสร็จรับเงินของสหกรณ์
    const net = txs.reduce((a, t) => a + Number(t.amount), 0), pay = net < 0;
    const rc = {
      id: txs.map(t => t.id).join(', '), book: '', no: txs.map(t => t.id).join(', '), date: txs[0].date, payer: txs[0].memberName, memberNo: txs[0].memberId,
      address: 'โรงเรียน' + String(S.settings.schoolName || '').replace(/^โรงเรียน/, ''), total: Math.abs(net), status: '',
      items: txs.map(t => ({ name: `${t.account === 'เงินออม' ? 'เงินฝากออมทรัพย์' : t.account}: ${t.type}${Number(t.amount) < 0 ? ' (จ่าย)' : ''}${t.note ? ' – ' + t.note : ''}`, unit: '', qty: t.account === 'หุ้น' ? Math.abs(t.shares) : '', price: t.account === 'หุ้น' && t.shares ? Math.abs(t.amount / t.shares) : '', amount: Math.abs(Number(t.amount)) })),
    };
    const opt = { title: txs.length > 1 ? 'ใบสำคัญรับ–จ่ายเงิน (ปิดบัญชีสมาชิก)' : pay ? 'ใบสำคัญจ่ายเงิน' : 'ใบเสร็จรับเงิน', payLabel: pay ? 'จ่ายให้' : 'รับจาก', signLabel: pay ? 'ผู้รับเงิน (สมาชิก)' : 'ผู้รับเงิน' };
    R$().printDoc({ file: 'ใบเสร็จ_' + txs[0].id, html: `<style>${RC_CSS}</style>` + receiptHtml(rc, Object.assign({ copy: 'ต้นฉบับ (สมาชิก)' }, opt)) + receiptHtml(rc, Object.assign({ copy: 'สำเนา (สหกรณ์)' }, opt)) });
  }

  async function finMember(id) {
    const d = await call('finStatement', { memberId: id });
    const m = d.member, s = d.sum, active = (m.status || 'ปกติ') === 'ปกติ';
    const btn = (acc, type, cls, label) => `<button class="btn ${cls}" data-do="${type}" data-acc="${acc}">${label}</button>`;
    $('content').innerHTML = `<div class="row"><button class="btn" id="fmBack">← กลับ</button><span class="grow"></span><button class="btn" id="fmPrint">🖨️ พิมพ์สมุดบัญชี</button></div>
      <h2 class="page" style="margin-top:10px">📒 ${esc(m.id)} ${esc(m.name)} <span class="muted small">${esc(m.class || '')}${active ? '' : ' · ' + esc(m.status)}</span></h2>
      <div class="kpis">
        <div class="kpi k1"><div class="ki">📈</div><div><div class="k">หุ้น</div><div class="v">${s.shares.toLocaleString('th-TH')} หุ้น</div><div class="s">${baht(s.shareValue)}</div></div></div>
        <div class="kpi k2"><div class="ki">🐷</div><div><div class="k">เงินออม</div><div class="v">${baht(s.savings)}</div><div class="s">ถอนได้ไม่เกินยอดนี้</div></div></div>
        <div class="kpi k3"><div class="ki">🎁</div><div><div class="k">ปันผลค้างจ่าย</div><div class="v">${baht(s.dividend)}</div><div class="s">&nbsp;</div></div></div>
      </div>
      ${can() && active ? `<div class="card"><div class="row wrap">
        ${btn('เงินออม', 'ฝาก', 'green', '🐷 ฝากเงิน')}${btn('เงินออม', 'ถอน', 'red', '💸 ถอนเงิน')}
        ${btn('หุ้น', 'ซื้อหุ้น', 'purple', '📈 ซื้อหุ้น')}${btn('หุ้น', 'คืนหุ้น', '', '↩️ คืนหุ้น')}${btn('ปันผล', 'จ่ายปันผล', '', '🎁 จ่ายปันผล')}
        <span class="grow"></span><button class="btn red" id="fmClose">🎓 ปิดบัญชี (จบ ป.6 / ย้าย / ลาออก)</button></div></div>` : ''}
      <div class="card"><h2>รายการเคลื่อนไหว</h2><div style="overflow:auto"><table class="t" id="finStmt">
        <tr><th>วันที่</th><th>เลขที่</th><th>บัญชี</th><th>รายการ</th><th class="r">รับ</th><th class="r">จ่าย</th><th class="r">คงเหลือ</th><th>ผู้บันทึก</th><th></th></tr>
        ${d.tx.slice().reverse().map(t => `<tr class="${t.status ? 'muted' : ''}"><td class="nowrap">${thaiDate(t.date)}</td><td class="nowrap">${esc(t.id)}</td><td>${ACC_ICON[t.account] || ''} ${esc(t.account)}</td>
          <td>${esc(t.type)}${t.account === 'หุ้น' && t.shares ? ` ${Math.abs(t.shares)} หุ้น` : ''}${t.note ? `<br><span class="small muted">${esc(t.note)}</span>` : ''}${t.status ? ` <span class="tag red">${esc(t.status)}</span>` : ''}</td>
          <td class="r">${Number(t.amount) > 0 ? money2(t.amount) : ''}</td><td class="r">${Number(t.amount) < 0 ? money2(-t.amount) : ''}</td>
          <td class="r nowrap">${t.account === 'หุ้น' ? t.sharesBal + ' หุ้น' : money2(t.balance)}</td><td class="small">${esc(String(t.by).split('@')[0])}</td>
          <td class="nowrap"><button class="btn sm" data-rc="${esc(t.id)}">🧾</button>${can() && !t.status && t.type !== 'กลับรายการ' ? ` <button class="btn sm red" data-rv="${esc(t.id)}">กลับรายการ</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">ยังไม่มีรายการ</td></tr>'}
      </table></div><p class="small muted">รายการที่บันทึกแล้วลบไม่ได้ ถ้าบันทึกผิดให้กด "กลับรายการ" พร้อมเหตุผล ระบบจะสร้างรายการหักล้างให้</p></div>`;
    $('fmBack').onclick = () => finance();
    $('fmPrint').onclick = () => finPassbook(d);
    $('content').querySelectorAll('[data-do]').forEach(b => b.onclick = () => finDo(m.id, b.dataset.acc, b.dataset.do));
    $('content').querySelectorAll('[data-rc]').forEach(b => b.onclick = () => finReceipt([d.tx.find(t => t.id === b.dataset.rc)]));
    $('content').querySelectorAll('[data-rv]').forEach(b => b.onclick = async () => {
      const t = d.tx.find(x => x.id === b.dataset.rv);
      const { value: reason } = await Swal.fire({ icon: 'warning', title: 'กลับรายการ ' + t.id, html: `${esc(t.account)}: ${esc(t.type)} ${money2(Math.abs(t.amount))} บาท<br><span class="small muted">ระบบจะสร้างรายการหักล้าง รายการเดิมยังอยู่เป็นหลักฐาน</span>`, input: 'text', inputPlaceholder: 'เหตุผล เช่น กรอกจำนวนผิด', showCancelButton: true, confirmButtonText: 'กลับรายการ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828', preConfirm: v => (String(v || '').trim() ? v : Swal.showValidationMessage('ต้องระบุเหตุผล')) });
      if (!reason) return;
      try { await save('finReverse', { id: t.id, reason }, 'กลับรายการแล้ว'); } catch (e) { return; }
      finMember(m.id);
    });
    if ($('fmClose')) $('fmClose').onclick = async () => {
      const pay = s.shareValue + s.savings + s.dividend;
      const { value: status } = await Swal.fire({
        icon: 'warning', title: 'ปิดบัญชีสมาชิก', html: `<div style="text-align:left"><b>${esc(m.id)} ${esc(m.name)}</b><ul style="margin:8px 0;padding-left:20px">
          <li>คืนค่าหุ้น ${s.shares} หุ้น = ${money2(s.shareValue)} บาท</li><li>ถอนเงินออมทั้งหมด ${money2(s.savings)} บาท</li><li>จ่ายปันผลค้างจ่าย ${money2(s.dividend)} บาท</li></ul>
          <b>รวมจ่ายเงินสดให้สมาชิก ${money2(pay)} บาท</b><br><span class="small muted">(${bahtText(pay)})</span><label class="f" style="margin-top:10px">สถานะหลังปิดบัญชี</label></div>`,
        input: 'select', inputOptions: { 'จบการศึกษา': 'จบการศึกษา', 'ย้ายโรงเรียน': 'ย้ายโรงเรียน', 'ลาออก': 'ลาออก' }, showCancelButton: true, confirmButtonText: 'ยืนยันปิดบัญชี', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828',
      });
      if (!status) return;
      let r; try { r = await save('finClose', { memberId: m.id, status }); } catch (e) { return; }
      if (r.tx.length) await finReceiptAsk(r.tx, 'ปิดบัญชีแล้ว จ่ายเงิน ' + money2(r.pay) + ' บาท');
      await reload(); await offerRemoveDuty(m.id);
      await reload(); finMember(m.id);
    };
  }

  function finPassbook(d) {
    const st = S.settings, R = R$(), m = d.member;
    const rows = d.tx.map(t => `<tr><td class="c">${R.shortDate(t.date)}</td><td class="c">${esc(t.id)}</td><td>${esc(t.account)}: ${esc(t.type)}${t.account === 'หุ้น' && t.shares ? ' ' + Math.abs(t.shares) + ' หุ้น' : ''}${t.status ? ' (ถูกกลับรายการ)' : ''}</td>
      <td class="n">${Number(t.amount) > 0 ? money2(t.amount) : ''}</td><td class="n">${Number(t.amount) < 0 ? money2(-t.amount) : ''}</td><td class="n">${t.account === 'หุ้น' ? t.sharesBal + ' หุ้น / ' + money2(t.balance) : money2(t.balance)}</td><td></td></tr>`).join('');
    R.printDoc({ file: 'สมุดบัญชี_' + m.id, html: `<div class="page">${R.head(st, 'สมุดบัญชีหุ้นและเงินออมของสมาชิก', `เลขที่สมาชิก ${esc(m.id)} · ${esc(m.name)} · ชั้น ${esc(m.class || '-')}`)}
      <table class="g small"><tr><th>วันที่</th><th>เลขที่</th><th>รายการ</th><th>รับ (บาท)</th><th>จ่าย (บาท)</th><th>คงเหลือ</th><th>ผู้รับรอง</th></tr>${rows || '<tr><td colspan="7" class="c">ยังไม่มีรายการ</td></tr>'}</table>
      <div style="margin-top:8pt">ยอดคงเหลือ ณ ${R.longDate(ymd()).replace('วันที่ ', '')}: หุ้น ${d.sum.shares} หุ้น (${money2(d.sum.shareValue)} บาท) · เงินออม ${money2(d.sum.savings)} บาท · ปันผลค้างจ่าย ${money2(d.sum.dividend)} บาท</div>
      ${R.sigBlock([['', 'เหรัญญิก'], [st.teacherName, 'ครูผู้ดูแลสหกรณ์']])}</div>` });
  }

  function finRecent() {
    $('finBody').innerHTML = `<div class="card"><h2>150 รายการล่าสุด</h2><div style="overflow:auto"><table class="t">
      <tr><th>วันที่ เวลา</th><th>เลขที่</th><th>สมาชิก</th><th>รายการ</th><th class="r">รับ</th><th class="r">จ่าย</th><th>ผู้บันทึก</th></tr>
      ${F.recent.map(t => `<tr class="${t.status ? 'muted' : ''}"><td class="nowrap">${thaiDate(t.date)} ${esc(String(t.time).slice(0, 5))}</td><td>${esc(t.id)}</td>
        <td><a href="#" data-open="${esc(t.memberId)}">${esc(t.memberId)} ${esc(t.memberName)}</a></td><td>${ACC_ICON[t.account] || ''} ${esc(t.type)}${t.status ? ' <span class="tag red">ถูกกลับ</span>' : ''}</td>
        <td class="r">${Number(t.amount) > 0 ? money2(t.amount) : ''}</td><td class="r">${Number(t.amount) < 0 ? money2(-t.amount) : ''}</td><td class="small">${esc(String(t.by).split('@')[0])}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">ยังไม่มีรายการ</td></tr>'}
      </table></div></div>`;
    $('finBody').querySelectorAll('[data-open]').forEach(a => a.onclick = e => { e.preventDefault(); finMember(a.dataset.open); });
  }

  function finDividend() {
    const st = S.settings, today = ymd();
    const ye = /^\d{2}-\d{2}$/.test(st.yearEnd || '') ? st.yearEnd : '03-31';
    let endY = Number(today.slice(0, 4)); if (today.slice(5) > ye) endY++;
    const lastEnd = (today.slice(5) > ye ? endY - 1 : endY - 1) + '-' + ye;   // วันปิดปีบัญชีที่ผ่านมาล่าสุด
    const defCut = today >= endY + '-' + ye ? endY + '-' + ye : lastEnd;
    const defYear = Number(defCut.slice(0, 4)) + 543;
    const owner = isOwner();
    $('finBody').innerHTML = `<div class="card"><h2>คิดปันผลประจำปี</h2>
        <p class="small muted" style="margin-top:0">ปันผลคิดจากมูลค่าหุ้นของสมาชิก ณ วันปิดปีบัญชี × อัตราร้อยละ แล้วปัดเศษสตางค์ทิ้ง ยอดปันผลจะสะสมเป็น "ค้างจ่าย" และจ่ายเป็นเงินสดตอนปิดบัญชี (จบ ป.6 / ย้าย)</p>
        <div class="row wrap">
          <div><label class="f">ปีบัญชี (พ.ศ.)</label><input type="number" id="dvYear" value="${defYear}" style="width:120px"></div>
          <div><label class="f">อัตราปันผล (%)</label><input type="number" id="dvRate" step="any" min="0" placeholder="เช่น 5" style="width:120px"></div>
          <div><label class="f">ยอดหุ้น ณ วันที่</label><input type="date" id="dvCut" value="${defCut}"></div>
          <div style="align-self:flex-end"><button class="btn purple" id="dvCalc">🧮 คำนวณ</button></div></div>
        <div id="dvOut"></div></div>
      <div class="card"><h2>ปันผลที่คิดไปแล้ว</h2><table class="t"><tr><th>ปีบัญชี</th><th class="r">อัตรา</th><th>ยอดหุ้น ณ</th><th class="r">สมาชิก</th><th class="r">ปันผลรวม</th><th>ผู้บันทึก</th></tr>
        ${F.dividends.map(x => `<tr><td>${esc(x.year)}</td><td class="r">${x.rate}%</td><td>${thaiDate(x.cutoff)}</td><td class="r">${x.members}</td><td class="r">${baht(x.total)}</td><td class="small">${esc(String(x.by).split('@')[0])} · ${esc(x.at)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">ยังไม่มี</td></tr>'}</table></div>`;
    $('dvCalc').onclick = async () => {
      const req = { year: $('dvYear').value, rate: $('dvRate').value, cutoff: $('dvCut').value };
      let P; try { busy('กำลังคำนวณ…'); P = await call('divPreview', req); Swal.close(); } catch (e) { Swal.close(); return alertErr(e); }
      const lines = sortMembers(P.lines.map(l => Object.assign({ id: l.memberId }, l)));
      $('dvOut').innerHTML = `<div class="rbar" style="margin-top:12px"><b>ปี ${esc(P.year)} · ${P.rate}% · สมาชิก ${lines.length} คน · หุ้นรวม ${P.totalShares.toLocaleString('th-TH')} หุ้น · ปันผลรวม ${baht(P.total)}</b><span class="grow"></span>
          ${P.done ? '<span class="tag green">ปีนี้คิดแล้ว</span>' : !lines.length ? '' : owner ? '<button class="btn green" id="dvSave">✅ บันทึกปันผลปีนี้</button>' : '<span class="small muted">แอดมินหลักเป็นผู้บันทึก</span>'}</div>
        <div style="overflow:auto;max-height:420px"><table class="t"><tr><th>เลขที่</th><th>ชื่อ</th><th>ชั้น</th><th class="r">หุ้น</th><th class="r">มูลค่าหุ้น</th><th class="r">ปันผล (บาท)</th></tr>
        ${lines.map(l => `<tr><td>${esc(l.memberId)}</td><td>${esc(l.name)}</td><td>${esc(l.class || '')}</td><td class="r">${l.shares}</td><td class="r">${money2(l.value)}</td><td class="r b">${l.amount}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">ไม่มีสมาชิกที่ถือหุ้น ณ วันที่นี้</td></tr>'}</table></div>`;
      if ($('dvSave')) $('dvSave').onclick = async () => {
        const c = await Swal.fire({ icon: 'question', title: `บันทึกปันผลปี ${P.year}?`, html: `อัตรา ${P.rate}% · รวม ${baht(P.total)} ให้สมาชิก ${lines.length} คน<br><span class="small muted">บันทึกได้ปีละครั้ง ยอดจะเข้าเป็นปันผลค้างจ่ายของแต่ละคน</span>`, showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก' });
        if (!c.isConfirmed) return;
        try { await save('divSave', req, 'บันทึกปันผลแล้ว'); } catch (e) { return; }
        await reload(); finance();
      };
    };
  }

  function finImport() {
    $('finBody').innerHTML = `<div class="card"><h2>นำเข้ายอดยกมา (หุ้น · เงินออม · ปันผลค้างจ่าย)</h2>
      <ol class="small" style="margin-top:0;padding-left:20px;line-height:1.8">
        <li>กด <b>ดาวน์โหลดแบบฟอร์ม</b> จะได้ไฟล์ Excel ที่มีรายชื่อสมาชิกครบทุกคนแล้ว</li>
        <li>ส่งให้ครูผู้ดูแลกรอกช่อง <b>จำนวนหุ้น</b> · <b>เงินออม (บาท)</b> · <b>ปันผลค้างจ่าย (บาท)</b> คนไหนไม่มีเว้นว่าง</li>
        <li>เปิดไฟล์ที่กรอกแล้ว เลือกตั้งแต่หัวตารางจนแถวสุดท้าย กด Ctrl+C แล้ววางในช่องด้านล่าง (Ctrl+V)</li>
        <li>กด <b>ตรวจสอบ</b> ดูยอดรวมให้ตรงกับเอกสารเดิม แล้วกด <b>นำเข้า</b> · นำเข้าซ้ำคนเดิมไม่ได้ (กันยอดเบิ้ล)</li></ol>
      <div class="row wrap"><button class="btn blue" id="imTpl">📊 ดาวน์โหลดแบบฟอร์ม Excel</button></div>
      <textarea id="imText" rows="8" style="width:100%;margin-top:10px;font-family:monospace" placeholder="วางข้อมูลจาก Excel ที่นี่"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn purple" id="imCheck">🔍 ตรวจสอบ</button></div>
      <div id="imOut"></div></div>`;
    $('imTpl').onclick = () => {
      const rows = sortMembers(S.members.filter(m => (m.status || 'ปกติ') === 'ปกติ'));
      const html = `<table border="1"><tr><th>เลขที่สมาชิก</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>จำนวนหุ้น</th><th>เงินออม (บาท)</th><th>ปันผลค้างจ่าย (บาท)</th></tr>
        ${rows.map(m => `<tr><td style="mso-number-format:'\\@'">${esc(m.id)}</td><td>${esc(m.name)}</td><td>${esc(m.class || '')}</td><td></td><td></td><td></td></tr>`).join('')}</table>`;
      R$().excelDoc({ file: 'แบบฟอร์มยอดยกมา_หุ้น_เงินออม', xls: html });
    };
    $('imCheck').onclick = () => {
      const ids = {}; S.members.forEach(m => { ids[m.id] = m; });
      const lines = $('imText').value.split(/\r?\n/).map(l => l.split('\t').map(x => x.trim())).filter(c => c.length > 1);
      const pn = v => { const n = Number(String(v || '').replace(/[,\s฿]/g, '')); return isFinite(n) ? n : NaN; };
      const ok = [], bad = [];
      lines.forEach((c, i) => {
        const id = c[0];
        if (!ids[id]) { if (i && /\d/.test(id)) bad.push(`แถว ${i + 1}: ไม่พบสมาชิกเลขที่ ${id}`); return; }
        const sh = pn(c[3]), sv = pn(c[4]), dv = pn(c[5]);
        if ([sh, sv, dv].some(Number.isNaN)) return bad.push(`แถว ${i + 1} (${id}): ตัวเลขไม่ถูกต้อง`);
        if (sh && Math.floor(sh) !== sh) return bad.push(`แถว ${i + 1} (${id}): จำนวนหุ้นต้องเป็นจำนวนเต็ม`);
        if (sh < 0 || sv < 0 || dv < 0) return bad.push(`แถว ${i + 1} (${id}): ติดลบไม่ได้`);
        if (sh || sv || dv) ok.push({ memberId: id, name: ids[id].name, shares: sh || 0, savings: sv || 0, dividend: dv || 0 });
      });
      const T = ok.reduce((a, r) => { a.sh += r.shares; a.sv += r.savings; a.dv += r.dividend; return a; }, { sh: 0, sv: 0, dv: 0 });
      $('imOut').innerHTML = `<div class="rbar" style="margin-top:12px"><b>พร้อมนำเข้า ${ok.length} คน · หุ้น ${T.sh.toLocaleString('th-TH')} หุ้น${F.sharePrice ? ' (' + baht(T.sh * F.sharePrice) + ')' : ''} · เงินออม ${baht(T.sv)} · ปันผลค้าง ${baht(T.dv)}</b><span class="grow"></span>
        ${ok.length && can() ? '<button class="btn green" id="imGo">📥 นำเข้า</button>' : ''}</div>
        ${bad.length ? `<div class="card wbanner small">${bad.map(esc).join('<br>')}</div>` : ''}
        <div style="overflow:auto;max-height:360px"><table class="t"><tr><th>เลขที่</th><th>ชื่อ</th><th class="r">หุ้น</th><th class="r">เงินออม</th><th class="r">ปันผลค้าง</th></tr>
        ${ok.map(r => `<tr><td>${esc(r.memberId)}</td><td>${esc(r.name)}</td><td class="r">${r.shares || ''}</td><td class="r">${r.savings ? money2(r.savings) : ''}</td><td class="r">${r.dividend ? money2(r.dividend) : ''}</td></tr>`).join('')}</table></div>`;
      if ($('imGo')) $('imGo').onclick = async () => {
        const c = await Swal.fire({ icon: 'question', title: 'นำเข้ายอดยกมา?', html: `${ok.length} คน · ยอดรวมตามที่แสดง<br><span class="small muted">ถ้านำเข้าผิด แก้ได้ด้วยการกลับรายการในสมุดบัญชีของสมาชิกคนนั้น</span>`, showCancelButton: true, confirmButtonText: 'นำเข้า', cancelButtonText: 'ยกเลิก' });
        if (!c.isConfirmed) return;
        let r; try { r = await save('finImport', { rows: ok }); } catch (e) { return; }
        await Swal.fire({ icon: 'success', title: `นำเข้าแล้ว ${r.count} รายการ`, html: r.skipped.length ? 'ข้ามไป:<br>' + r.skipped.map(esc).join('<br>') : '' });
        finTab = 'members'; finance();
      };
    };
  }

  /* ---------------- สมุดเงินสด ---------------- */
  const MONTHS_S = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const MONTHS_L = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const ymLabel = ym => MONTHS_S[Number(ym.slice(5, 7)) - 1] + ' ' + String(Number(ym.slice(0, 4)) + 543).slice(2);
  const lastDay = ym => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
  const m2 = v => (Number(v) ? Number(v).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
  const IN_COLS = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
  const OUT_COLS = ['N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'AA'];
  let BK = null, bookMonth = '';

  async function book() {
    BK = await call('bookInit');
    if (!BK.current) return bookSetup();
    const cur = BK.current, bal = BK.balance || { cash: 0, bank: 0 };
    const today = ymd();
    if (!bookMonth) bookMonth = (today >= cur.start && today <= cur.end ? today : cur.start).slice(0, 7);
    const left = Math.round((new Date(cur.end) - new Date(today)) / 86400000);
    $('content').innerHTML = `<h2 class="page">📒 สมุดเงินสด</h2>
      <div class="kpis">
        <div class="kpi k1"><div class="ki">💵</div><div><div class="k">เงินสดคงเหลือ (ตามสมุด)</div><div class="v">${baht(bal.cash)}</div><div class="s">ณ ${thaiDate(today)}</div></div></div>
        <div class="kpi k2"><div class="ki">🏦</div><div><div class="k">เงินฝากธนาคาร</div><div class="v">${baht(bal.bank)}</div><div class="s">รวมดอกเบี้ยที่บันทึกแล้ว</div></div></div>
        <div class="kpi k3"><div class="ki">📅</div><div><div class="k">${esc(cur.name)}</div><div class="v" style="font-size:18px">${thaiDate(cur.start)} – ${thaiDate(cur.end)}</div><div class="s">${left >= 0 ? 'เหลืออีก ' + left + ' วัน' : 'เลยวันสิ้นสุดแล้ว ' + (-left) + ' วัน'}</div></div></div>
      </div>
      ${left < 0 ? '<div class="card wbanner">⚠️ เลยวันสิ้นสุดปีบัญชีแล้ว รายการใหม่จะไม่อยู่ในปีใด ให้กด "ปิดปีและเริ่มปีใหม่" หรือ "แก้ไขปีบัญชี" เพื่อเลื่อนวันสิ้นสุด</div>' : ''}
      <div class="card"><div class="row wrap">
        ${can() ? '<button class="btn green" id="bkAdd">➕ บันทึกรับ–จ่ายอื่น</button>' : ''}
        <button class="btn" id="bkCount">🧮 ตรวจนับเงินสด</button>
        <button class="btn yellow" id="bkXls">📥 ดาวน์โหลด Excel แบบ กพด.</button>
        <span class="grow"></span>
        ${can() ? '<button class="btn" id="bkEdit">⚙️ แก้ไขปีบัญชี</button><button class="btn red" id="bkClose">🔒 ปิดปีและเริ่มปีใหม่</button>' : ''}
      </div></div>
      <div class="card"><div class="row wrap"><h2 style="margin:0">รายวัน</h2><span class="grow"></span><label>เดือน <input type="month" id="bkMonth" value="${bookMonth}"></label></div>
        <div id="bkTable" style="overflow:auto;margin-top:10px"><p class="muted">กำลังโหลด…</p></div></div>
      <div class="card"><h2>รายการรับ–จ่ายอื่นล่าสุด</h2><div style="overflow:auto"><table class="t">
        <tr><th>วันที่</th><th>เลขที่</th><th>รายการ</th><th>รายละเอียด</th><th class="r">จำนวนเงิน</th><th>ผู้บันทึก</th><th></th></tr>
        ${BK.recent.map(t => `<tr class="${t.status ? 'muted' : ''}"><td class="nowrap">${thaiDate(t.date)} ${esc(String(t.time).slice(0, 5))}</td><td>${esc(t.id)}</td><td>${esc(t.kind)}${t.status ? ' <span class="tag red">ยกเลิก</span>' : ''}</td>
          <td>${t.cat ? `<span class="small">${EXP_ICON[t.cat] || ''} ${esc(t.cat)}</span><br>` : ''}${esc(t.note)}${t.approver ? `<div class="small muted">อนุมัติ: ${esc(t.approver)}${t.payMode === 'เบิกคืนผู้สำรองจ่าย' ? ' · เบิกคืน ' + esc(t.advancer) : ''}${t.evidence ? ' · ' + esc(t.evidence) : ''}</div>` : ''}${t.voidReason ? `<br><span class="small">เหตุผลยกเลิก: ${esc(t.voidReason)}</span>` : ''}</td><td class="r">${m2(t.amount)}</td><td class="small">${esc(String(t.by).split('@')[0])}</td>
          <td class="nowrap">${t.kind === 'จ่ายอื่นๆ' && !t.status ? `<button class="btn sm" data-pv="${esc(t.id)}" title="ใบสำคัญจ่าย + แบบแนบหลักฐาน">🖨️</button> ${can() ? `<button class="btn sm" data-at="${esc(t.id)}" title="แนบรูปหลักฐาน">📷${t.hasPhoto ? ' ' + t.hasPhoto : ''}</button>` : ''} ` : ''}${can() && !t.status ? `<button class="btn sm red" data-cv="${esc(t.id)}">ยกเลิก</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">ยังไม่มี · รายการหุ้นและเงินออมดูได้ที่เมนู หุ้นและเงินออม</td></tr>'}
      </table></div><p class="small muted">ยอดขายและการรับสินค้าเข้าลงสมุดให้อัตโนมัติ ไม่ต้องบันทึกที่นี่</p></div>`;
    $('bkMonth').onchange = e => { bookMonth = e.target.value; bookTable(); };
    if ($('bkAdd')) $('bkAdd').onclick = bookAddTx;
    $('bkCount').onclick = bookCount;
    $('bkXls').onclick = bookExport;
    if ($('bkEdit')) $('bkEdit').onclick = bookEditPeriod;
    if ($('bkClose')) $('bkClose').onclick = bookClosePeriod;
    $('content').querySelectorAll('[data-pv]').forEach(b => b.onclick = () => printVoucher(b.dataset.pv));
    $('content').querySelectorAll('[data-at]').forEach(b => b.onclick = () => cashAttachDlg(b.dataset.at));
    $('content').querySelectorAll('[data-cv]').forEach(b => b.onclick = async () => {
      const { value: reason } = await Swal.fire({ icon: 'warning', title: 'ยกเลิกรายการ ' + b.dataset.cv, input: 'text', inputPlaceholder: 'เหตุผล เช่น บันทึกซ้ำ', showCancelButton: true, confirmButtonText: 'ยกเลิกรายการ', cancelButtonText: 'ปิด', confirmButtonColor: '#c62828', preConfirm: v => (String(v || '').trim() ? v : Swal.showValidationMessage('ต้องระบุเหตุผล')) });
      if (!reason) return;
      try { await save('cashVoid', { id: b.dataset.cv, reason }, 'ยกเลิกแล้ว'); } catch (e) { return; }
      book();
    });
    bookTable();
  }

  function bookSetup() {
    const today = ymd();
    $('content').innerHTML = `<h2 class="page">📒 สมุดเงินสด · เริ่มใช้งาน</h2>
      <div class="card"><p style="margin-top:0">กรอกครั้งเดียวในวันที่เริ่มใช้ระบบ ใช้ยอด <b>ต่อจากสมุดเงินสด Excel เดิม</b> (เงินสดคงเหลือวันสุดท้ายที่จดใน Excel)</p>
        <div class="formgrid">
          <div class="full"><label class="f">ชื่อปีบัญชี</label><input type="text" id="psName" placeholder="เช่น ปีการศึกษา 2569"></div>
          <div><label class="f">วันเริ่มใช้ระบบ (วันแรกของปีในระบบ)</label><input type="date" id="psStart" value="${today}"></div>
          <div><label class="f">วันสิ้นสุดปีบัญชี (วันสุดท้ายที่ขาย/ส่งยอด กพด.)</label><input type="date" id="psEnd"></div>
          <div><label class="f">เงินสดยกมา (บาท)</label><input type="number" id="psCash" min="0" step="any" placeholder="0.00"></div>
          <div><label class="f">เงินฝากธนาคารยกมา (บาท)</label><input type="number" id="psBank" min="0" step="any" placeholder="0.00"></div>
        </div>
        <p class="small muted">สต็อกสินค้ายกมา บันทึกที่เมนู 📥 รับสินค้าเข้า (เลือก "ยอดยกมา") · หุ้นและเงินออมยกมา นำเข้าที่เมนู 🏦 หุ้นและเงินออม · ปีถัดไประบบจะต่อจากปีนี้ให้อัตโนมัติ</p>
        ${can() ? '<button class="btn green" id="psSave">✅ เริ่มใช้งานสมุดเงินสด</button>' : '<p class="muted">รอแอดมินตั้งค่า</p>'}</div>`;
    if (!$('psSave')) return;
    $('psSave').onclick = async () => {
      const v = { name: $('psName').value.trim(), start: $('psStart').value, end: $('psEnd').value, openCash: $('psCash').value || 0, openBank: $('psBank').value || 0 };
      if (!v.start || !v.end) return toast('กรอกวันเริ่มและวันสิ้นสุด', 'warning');
      if (v.end < v.start) return toast('วันสิ้นสุดต้องไม่ก่อนวันเริ่ม', 'warning');
      const c = await Swal.fire({ icon: 'question', title: 'ยืนยันยอดยกมา', html: `${esc(v.name || '')}<br>${thaiDate(v.start)} – ${thaiDate(v.end)}<br>เงินสด <b>${baht(num(v.openCash))}</b> · ธนาคาร <b>${baht(num(v.openBank))}</b><br><span class="small muted">แก้ยอดยกมาได้ภายหลังในปีแรก ถ้ากรอกผิด</span>`, showCancelButton: true, confirmButtonText: 'เริ่มใช้งาน', cancelButtonText: 'แก้ไข' });
      if (!c.isConfirmed) return;
      try { await save('periodOpen', v, 'เริ่มใช้งานแล้ว'); } catch (e) { return; }
      book();
    };
  }

  async function bookTable() {
    const ym = bookMonth, from = ym + '-01', to = ym + '-' + String(lastDay(ym)).padStart(2, '0');
    let R; try { R = await call('cashBook', { from, to }); } catch (e) { $('bkTable').innerHTML = ''; return alertErr(e); }
    const sum = (x, cols) => cols.reduce((a, c) => a + (x.c[c] || 0), 0);
    const row = (lbl, x, bal, bold) => `<tr class="${bold ? 'b' : ''}"><td class="nowrap">${lbl}</td><td class="r">${m2(sum(x, ['B', 'C', 'D', 'E']))}</td><td class="r">${m2(sum(x, ['F', 'G', 'H', 'I']))}</td><td class="r">${m2(sum(x, ['J', 'K', 'L']))}</td><td class="r b">${m2(sum(x, IN_COLS))}</td>
      <td class="r">${m2(sum(x, ['N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U']))}</td><td class="r">${m2(sum(x, ['V', 'W', 'X', 'Y', 'AA']))}${x.notes && x.notes.length ? `<div class="small muted">${esc(x.notes.join(', '))}</div>` : ''}</td><td class="r b">${m2(sum(x, OUT_COLS))}</td><td class="r b">${bal === '' ? '' : Number(bal).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</td></tr>`;
    $('bkTable').innerHTML = `<table class="t"><tr><th>วันที่</th><th class="r">ขาย นร./ครู/ชุมชน</th><th class="r">ขายอาหารกลางวัน</th><th class="r">หุ้น/รับฝาก/ถอนธ.</th><th class="r">รวมรับ</th><th class="r">ซื้อสินค้า</th><th class="r">คืนหุ้น/ถอนออม/ฝากธ./อื่นๆ</th><th class="r">รวมจ่าย</th><th class="r">คงเหลือ</th></tr>
      <tr><td>ยอดยกมา</td><td colspan="7"></td><td class="r b">${Number(R.openCash).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</td></tr>
      ${R.days.map(x => row(thaiDate(x.date), x, x.cashBal)).join('') || '<tr><td colspan="9" class="muted">ไม่มีรายการในเดือนนี้</td></tr>'}
      ${row('รวมเดือนนี้', { c: R.totals }, R.closeCash, true)}</table>
      <p class="small muted">เงินฝากธนาคารสิ้นเดือน ${baht(R.closeBank)}${R.interest ? ' · ดอกเบี้ยเดือนนี้ ' + baht(R.interest) : ''}</p>
      ${R.expByCat && Object.keys(R.expByCat).length ? `<div style="margin-top:8px"><b>สรุปรายจ่ายอื่นเดือนนี้ตามหมวด</b><table class="t" style="max-width:480px;margin-top:4px">${Object.entries(R.expByCat).map(([k, v]) => `<tr><td>${EXP_ICON[k] || '📝'} ${esc(k)}</td><td class="r">${m2(v)}</td></tr>`).join('')}<tr class="b"><td>รวม</td><td class="r">${m2(Object.values(R.expByCat).reduce((a, b) => a + b, 0))}</td></tr></table></div>` : ''}`;
  }

  const EXP_ICON = { 'บำรุงรักษา/ปรับปรุงร้าน': '🔧', 'ค่าสาธารณูปโภค': '💡', 'วัสดุใช้ในร้าน': '📎', 'สวัสดิการเจ้าหน้าที่': '🍬', 'อื่นๆ': '📝' };
  // ย่อรูปหลักฐาน (คงสัดส่วน) ให้เก็บในชีตได้ (< 44,000 ตัวอักษร)
  function shrinkPhoto(file) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let side = 900, out = '';
        for (let k = 0; k < 6 && (!out || out.length > 44000); k++, side = Math.round(side * 0.8)) {
          const sc = Math.min(1, side / Math.max(img.width, img.height)), cv = document.createElement('canvas');
          cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
          const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
          for (let q = 0.6; q >= 0.3; q -= 0.1) { out = cv.toDataURL('image/jpeg', q); if (out.length <= 44000) break; }
        }
        out.length <= 44000 ? resolve(out) : reject(new Error('รูปใหญ่เกินไป'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('เปิดรูปไม่ได้')); };
      img.src = url;
    });
  }
  const photoPick = (id, label) => `<div class="evph"><div id="${id}Prev" class="evprev">📷</div><label class="btn sm">${label}<input type="file" id="${id}" accept="image/*" hidden></label><button type="button" class="btn sm" id="${id}Del" hidden>ลบ</button></div>`;
  function wirePhoto(id, store) {
    $(id).onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { store[id] = await shrinkPhoto(f); $(id + 'Prev').innerHTML = `<img src="${store[id]}">`; $(id + 'Del').hidden = false; } catch (er) { alertErr(er); }
    };
    $(id + 'Del').onclick = () => { store[id] = ''; $(id + 'Prev').innerHTML = '📷'; $(id + 'Del').hidden = true; };
  }

  async function cashAttachDlg(id) {
    let t; try { t = (await call('cashDoc', { id })).tx; } catch (e) { return alertErr(e); }
    const ph = { atP1: t.photo1 || '', atP2: t.photo2 || '' };
    const r = await Swal.fire({ title: '📷 แนบหลักฐาน ' + id, width: 560,
      html: `<div style="text-align:left"><p class="small" style="margin-top:0">${esc(t.note)} · ${m2(t.amount)} บาท</p>
        <label class="f">หลักฐาน</label><input type="text" id="atEv" value="${esc(t.evidence || '')}" placeholder="เช่น บิลร้าน… เลขที่ …">
        <label class="f">รูปหลักฐาน</label><div style="display:flex;gap:10px;flex-wrap:wrap">${photoPick('atP1', 'รูปที่ 1')}${photoPick('atP2', 'รูปที่ 2')}</div></div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
      didOpen: () => { wirePhoto('atP1', ph); wirePhoto('atP2', ph);
        ['atP1', 'atP2'].forEach(k => { if (ph[k]) { $(k + 'Prev').innerHTML = `<img src="${ph[k]}">`; $(k + 'Del').hidden = false; } }); },
      preConfirm: () => ({ evidence: $('atEv').value.trim(), photo1: ph.atP1 || '', photo2: ph.atP2 || '' }) });
    if (!r.isConfirmed) return;
    try { await save('cashAttach', Object.assign({ id }, r.value), 'บันทึกหลักฐานแล้ว'); } catch (e) { return; }
    book();
  }

  // ใบสำคัญจ่าย (หน้า 1) + แบบแนบหลักฐาน/ใบรับรองแทนใบเสร็จรับเงิน (หน้า 2)
  async function printVoucher(id) {
    let t; try { t = (await call('cashDoc', { id })).tx; } catch (e) { return alertErr(e); }
    const st = S.settings, now = new Date(), amt = num(t.amount);
    const org = esc(st.coopName || 'สหกรณ์โรงเรียน') + ' ' + esc(st.schoolName || '');
    const stamp = `พิมพ์เมื่อ ${thaiDate(now, { day: 'numeric', month: 'short', year: 'numeric' })} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} น.`;
    const reimb = t.payMode === 'เบิกคืนผู้สำรองจ่าย';
    const sign = (role, name) => `<div class="sg"><div>ลงชื่อ ........................................ ${role}</div><div>( ${name ? esc(name) : '........................................'} )</div><div>วันที่ ......../......../........</div></div>`;
    const photos = [t.photo1, t.photo2].filter(Boolean);
    const box = (label, h) => `<div class="glue" style="height:${h}mm"><span>${label}</span></div>`;
    const page1 = `<div class="vp"><div class="corner">${stamp}</div>
      <div class="hd"><div class="t1">ใบสำคัญจ่าย</div><div>${org}</div><div class="small">${esc(st.coopAddress || '')}</div></div>
      <div class="meta"><span>เลขที่ <b>${esc(t.id)}</b></span><span>วันที่ <b>${thaiDate(t.date, { day: 'numeric', month: 'long', year: 'numeric' })}</b></span></div>
      <p>จ่ายให้ <b>${reimb ? esc(t.advancer) + ' (เบิกคืนเงินที่สำรองจ่าย)' : '..........................................................................................'}</b></p>
      <table class="vt"><tr><th style="width:8%">ที่</th><th>รายการ</th><th style="width:26%">หมวด</th><th style="width:18%">จำนวนเงิน (บาท)</th></tr>
        <tr><td class="c">1</td><td>${esc(t.note)}</td><td>${esc(t.cat || '')}</td><td class="r">${m2(amt)}</td></tr>
        <tr><td></td><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td><td></td></tr>
        <tr><td colspan="3" class="r"><b>รวมเงิน</b> (${bahtText(amt)})</td><td class="r"><b>${m2(amt)}</b></td></tr></table>
      <p>จ่ายจาก <b>เงินสดของสหกรณ์</b> · วิธีจ่าย <b>${esc(t.payMode || 'จ่ายร้านโดยตรง')}</b></p>
      <p>หลักฐานประกอบ: ${esc(t.evidence || '') || '.......................................................................'} (แนบหน้าถัดไป)</p>
      <div class="sgs">${sign('ผู้รับเงิน', reimb ? t.advancer : '')}${sign('ผู้จ่ายเงิน', '')}</div>
      <div class="sgs">${sign('ผู้อนุมัติ', t.approver)}<div class="sg"></div></div>
      <p class="small" style="margin-top:6mm">หมายเหตุ: ผู้บันทึกในระบบ ${esc(String(t.by || '').split('@')[0])} · ${esc(t.date)} ${esc(String(t.time || '').slice(0, 5))}</p></div>`;
    const page2 = `<div class="vp brk"><div class="corner">${stamp}</div>
      <div class="hd"><div class="t1" style="font-size:16pt">แบบแนบหลักฐานการจ่ายเงิน</div><div>ประกอบใบสำคัญจ่ายเลขที่ <b>${esc(t.id)}</b> · ${esc(t.note)} · ${m2(amt)} บาท</div></div>
      <div class="sec">ส่วนที่ 1 ติดใบเสร็จรับเงิน / บิลเงินสด หรือภาพถ่ายสิ่งของที่ซื้อ</div>
      ${photos.length ? `<div class="phs">${photos.map(p => `<img src="${p}">`).join('')}</div>${box('ติดใบเสร็จตัวจริงที่นี่ (ถ้ามี)', 40)}` : `<div class="two">${box('ติดใบเสร็จ / บิลเงินสด ที่นี่', 95)}${box('ติดภาพถ่ายสิ่งของที่ซื้อ ที่นี่', 95)}</div>`}
      <div class="sec">ส่วนที่ 2 ใบรับรองแทนใบเสร็จรับเงิน (ใช้เมื่อไม่ได้รับใบเสร็จจากผู้ขาย) กรอกด้วยลายมือ</div>
      <table class="vt hw"><tr><th style="width:18%">วัน เดือน ปี</th><th>รายละเอียดรายจ่าย</th><th style="width:18%">จำนวนเงิน (บาท)</th><th style="width:20%">หมายเหตุ</th></tr>
        ${'<tr><td></td><td></td><td></td><td></td></tr>'.repeat(5)}
        <tr><td colspan="2" class="r">รวมทั้งสิ้น (ตัวอักษร ........................................................)</td><td></td><td></td></tr></table>
      <p class="cert">ข้าพเจ้า ............................................................ ตำแหน่ง ........................................ ขอรับรองว่า
        รายจ่ายข้างต้นนี้ไม่อาจเรียกใบเสร็จรับเงินจากผู้รับได้ และข้าพเจ้าได้จ่ายไปเพื่อใช้ในกิจการของ${org}โดยแท้</p>
      <div class="sgs">${sign('ผู้รับรอง', '')}${sign('ผู้อนุมัติ', t.approver)}</div></div>`;
    const css = `.vp { position: relative; font-size: 14pt; line-height: 1.45; } .brk { break-before: page; page-break-before: always; }
      .corner { position: absolute; right: 0; top: -2mm; font-size: 8pt; color: #777; }
      .hd { text-align: center; margin-bottom: 4mm; } .hd .t1 { font-size: 20pt; font-weight: 700; } .small { font-size: 10pt; }
      .meta { display: flex; justify-content: space-between; margin: 2mm 0 3mm; }
      .vt { width: 100%; border-collapse: collapse; margin: 2mm 0 3mm; } .vt th, .vt td { border: 1px solid #333; padding: 2mm; height: 7mm; }
      .vt.hw td { height: 10mm; } .r { text-align: right; } .c { text-align: center; }
      .sgs { display: flex; gap: 10mm; margin-top: 8mm; } .sg { flex: 1; text-align: center; line-height: 1.9; font-size: 12.5pt; }
      .sec { font-weight: 700; margin: 4mm 0 2mm; border-bottom: 1px solid #999; }
      .glue { border: 1.5px dashed #777; display: flex; align-items: center; justify-content: center; color: #999; font-size: 12pt; flex: 1; margin-bottom: 2mm; }
      .two { display: flex; gap: 4mm; } .phs { display: flex; gap: 4mm; justify-content: center; margin-bottom: 2mm; } .phs img { max-height: 85mm; max-width: 48%; object-fit: contain; border: 1px solid #ccc; }
      .cert { text-indent: 12mm; margin-top: 4mm; }`;
    R$().printDoc({ file: 'ใบสำคัญจ่าย_' + t.id, html: `<style>${css}</style>${page1}${page2}` });
  }

  const FIN_KIND = { 'รับค่าหุ้น': ['หุ้น', 'ซื้อหุ้น'], 'รับฝากเงินออม': ['เงินออม', 'ฝาก'], 'ถอนเงินออม': ['เงินออม', 'ถอน'], 'คืนค่าหุ้น': ['หุ้น', 'คืนหุ้น'] };
  async function bookAddTx() {
    const groups = [
      ['👦 นักเรียน (เลือกชื่อ)', ['รับค่าหุ้น', 'รับฝากเงินออม', 'ถอนเงินออม', 'คืนค่าหุ้น']],
      ['🏦 ธนาคาร', ['ฝากธนาคาร', 'ถอนเงินธนาคาร', 'ดอกเบี้ยธนาคาร']],
      ['🧾 รายจ่าย', ['ค่าหีบห่อ', 'จ่ายอื่นๆ']],
    ].filter(g => !(hidden().includes('finance') && g[1].some(k => FIN_KIND[k])));
    const hint = { 'ดอกเบี้ยธนาคาร': 'เข้าบัญชีธนาคาร ไม่กระทบเงินสด', 'จ่ายอื่นๆ': 'เช่น ค่าหลอดไฟ แฟ้มเอกสาร (ระบุรายละเอียด)', 'ฝากธนาคาร': 'เงินสดลด เงินฝากเพิ่ม', 'ถอนเงินธนาคาร': 'เงินฝากลด เงินสดเพิ่ม' };
    const members = sortMembers(S.members.filter(m => (m.status || 'ปกติ') === 'ปกติ'));
    let kind = '', cat = '';
    const ph = {};
    const r = await Swal.fire({
      title: 'บันทึกรับ–จ่ายอื่น', width: 620, focusConfirm: false,
      html: `<div style="text-align:left">${groups.map(([g, ks]) => `<div class="small muted" style="margin:8px 0 4px">${g}</div><div class="chips">${ks.map(k => `<button type="button" class="chip" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>`).join('')}
        <div id="btHint" class="small" style="margin-top:8px;min-height:18px;color:#6a1b9a"></div>
        <div id="btMemBox" hidden><label class="f">นักเรียน</label><input type="text" id="btMem" list="btMemList" placeholder="พิมพ์เลขที่หรือชื่อ"><datalist id="btMemList">${members.map(m => `<option value="${esc(m.id)} ${esc(m.name)}">`).join('')}</datalist></div>
        <label class="f" id="btAmtLbl">จำนวนเงิน (บาท)</label><input type="number" id="btAmt" min="0" step="any" inputmode="decimal">
        <div id="btCalc" class="small muted" style="min-height:16px"></div>
        <label class="f">รายละเอียด</label><input type="text" id="btNote" placeholder="ไม่บังคับ (ยกเว้น จ่ายอื่นๆ)">
        <div id="btExp" hidden>
          <label class="f">หมวดรายจ่าย *</label><div class="chips">${(BK.expenseCats || Object.keys(EXP_ICON)).map(c => `<button type="button" class="chip" data-cat="${esc(c)}">${EXP_ICON[c] || '📝'} ${esc(c)}</button>`).join('')}</div>
          <label class="f">วิธีจ่าย (จ่ายจากเงินสดสหกรณ์)</label>
          <div class="wradio" style="display:flex;gap:14px;flex-wrap:wrap"><label><input type="radio" name="btPay" value="จ่ายร้านโดยตรง" checked> จ่ายร้านโดยตรง</label><label><input type="radio" name="btPay" value="เบิกคืนผู้สำรองจ่าย"> เบิกคืนผู้สำรองจ่าย</label></div>
          <div id="btAdvBox" hidden><label class="f">ผู้สำรองจ่าย (ผู้รับเงินคืน) *</label><input type="text" id="btAdv" placeholder="เช่น ครูสมศรี"></div>
          <label class="f">ผู้อนุมัติ *</label><input type="text" id="btAppr" value="${esc(LS.get('lastApprover', '') || S.settings.teacherName || '')}" placeholder="ชื่อครูผู้อนุมัติ">
          <label class="f">หลักฐาน</label><input type="text" id="btEvid" placeholder="เช่น บิลร้านเจริญพาณิชย์ เลขที่ 0123 / สลิปโอน / ไม่มีใบเสร็จ">
          <label class="f">รูปหลักฐาน (ใบเสร็จ / ของที่ซื้อ) ไม่บังคับ แนบทีหลังได้</label>
          <div style="display:flex;gap:10px;flex-wrap:wrap">${photoPick('btP1', 'รูปที่ 1')}${photoPick('btP2', 'รูปที่ 2')}</div>
        </div></div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก',
      didOpen: () => {
        wirePhoto('btP1', ph); wirePhoto('btP2', ph);
        document.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; document.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b)); });
        document.querySelectorAll('[name=btPay]').forEach(r => r.onchange = () => { $('btAdvBox').hidden = document.querySelector('[name=btPay]:checked').value !== 'เบิกคืนผู้สำรองจ่าย'; });
        document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
          kind = b.dataset.k;
          document.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b));
          $('btMemBox').hidden = !FIN_KIND[kind];
          $('btExp').hidden = kind !== 'จ่ายอื่นๆ';
          const isShare = FIN_KIND[kind] && FIN_KIND[kind][0] === 'หุ้น';
          $('btAmtLbl').textContent = isShare ? 'จำนวนหุ้น' : 'จำนวนเงิน (บาท)';
          $('btHint').textContent = hint[kind] || (isShare ? `หุ้นละ ${S.settings.sharePrice || '?'} บาท` : '');
          $('btAmt').oninput();
        });
        $('btAmt').oninput = () => {
          const v = Number($('btAmt').value || 0), isShare = FIN_KIND[kind] && FIN_KIND[kind][0] === 'หุ้น';
          $('btCalc').textContent = !v ? '' : isShare ? `= ${m2(v * num(S.settings.sharePrice))} บาท` : bahtText(v);
        };
      },
      preConfirm: () => {
        if (!kind) return Swal.showValidationMessage('เลือกประเภทรายการ');
        const v = Number($('btAmt').value || 0);
        if (!(v > 0)) return Swal.showValidationMessage('กรอกจำนวนให้ถูกต้อง');
        let memberId = '';
        if (FIN_KIND[kind]) {
          memberId = String($('btMem').value || '').trim().split(' ')[0];
          if (!S.members.some(m => m.id === memberId)) return Swal.showValidationMessage('เลือกนักเรียนจากรายชื่อ');
          if (FIN_KIND[kind][0] === 'หุ้น' && Math.floor(v) !== v) return Swal.showValidationMessage('จำนวนหุ้นต้องเป็นจำนวนเต็ม');
        }
        const note = $('btNote').value.trim();
        if (kind === 'จ่ายอื่นๆ' && !note) return Swal.showValidationMessage('ระบุรายละเอียดของรายจ่าย');
        let exp = null;
        if (kind === 'จ่ายอื่นๆ') {
          if (!cat) return Swal.showValidationMessage('เลือกหมวดรายจ่าย');
          const payMode = document.querySelector('[name=btPay]:checked').value, advancer = $('btAdv').value.trim(), approver = $('btAppr').value.trim();
          if (payMode === 'เบิกคืนผู้สำรองจ่าย' && !advancer) return Swal.showValidationMessage('ระบุชื่อผู้สำรองจ่าย');
          if (!approver) return Swal.showValidationMessage('ระบุผู้อนุมัติ');
          exp = { cat, payMode, advancer, approver, evidence: $('btEvid').value.trim(), photo1: ph.btP1 || '', photo2: ph.btP2 || '' };
        }
        return { v, memberId, note, exp };
      },
    });
    if (!r.isConfirmed) return;
    const { v, memberId, note, exp } = r.value;
    try {
      if (FIN_KIND[kind]) {
        const [account, type] = FIN_KIND[kind];
        const res = await save('finTx', { memberId, account, type, shares: account === 'หุ้น' ? v : 0, amount: account === 'หุ้น' ? 0 : v, note });
        await finReceiptAsk([res.tx]);
      } else {
        const res = await save('cashTx', Object.assign({ kind, amount: v, note }, exp || {}), 'บันทึกแล้ว');
        if (exp) {
          LS.set('lastApprover', exp.approver);
          const c = await Swal.fire({ icon: 'success', title: 'บันทึกรายจ่าย ' + res.tx.id, html: 'พิมพ์ <b>ใบสำคัญจ่าย</b> พร้อมแบบแนบหลักฐาน เพื่อให้ผู้รับเงินเซ็นและแนบบิลเก็บเข้าแฟ้มเลยไหม?', showCancelButton: true, confirmButtonText: '🖨️ พิมพ์', cancelButtonText: 'ภายหลัง', confirmButtonColor: '#6a1b9a' });
          if (c.isConfirmed) await printVoucher(res.tx.id);
        }
      }
    } catch (e) { return; }
    book();
  }

  async function bookCount() {
    const bal = (BK.balance || {}).cash || 0;
    const { value } = await Swal.fire({ title: '🧮 ตรวจนับเงินสด', html: `เงินสดตามสมุด <b>${baht(bal)}</b><br><span class="small muted">นับเงินสดที่มีอยู่จริงทั้งหมด แล้วกรอกด้านล่าง</span>`, input: 'number', inputAttributes: { step: 'any', min: 0 }, showCancelButton: true, confirmButtonText: 'ตรวจ', cancelButtonText: 'ปิด' });
    if (value === undefined || value === null || value === '') return;
    const diff = Math.round((num(value) - bal) * 100) / 100;
    Swal.fire({ icon: diff === 0 ? 'success' : 'warning', title: diff === 0 ? 'ตรงกับสมุด ✓' : diff > 0 ? `เงินเกิน ${baht(diff)}` : `เงินขาด ${baht(-diff)}`, html: diff === 0 ? '' : 'ตรวจว่ามีรายการที่ยังไม่ได้บันทึกหรือไม่ เช่น รับสินค้าเข้า ค่าใช้จ่ายอื่น ฝาก/ถอนธนาคาร', confirmButtonText: 'ตกลง' });
  }

  async function bookEditPeriod() {
    const cur = BK.current, first = BK.periods[0] && BK.periods[0].id === cur.id;
    const r = await Swal.fire({ title: 'แก้ไขปีบัญชี', focusConfirm: false, html: `<div style="text-align:left"><label class="f">ชื่อปีบัญชี</label><input type="text" id="peName" value="${esc(cur.name)}">
        <label class="f">วันสิ้นสุด</label><input type="date" id="peEnd" value="${cur.end}">
        ${first ? `<label class="f">เงินสดยกมา</label><input type="number" id="peCash" step="any" value="${num(cur.openCash)}"><label class="f">เงินฝากธนาคารยกมา</label><input type="number" id="peBank" step="any" value="${num(cur.openBank)}">` : '<p class="small muted">ยอดยกมาของปีนี้มาจากการปิดปีก่อน แก้ไม่ได้</p>'}</div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก',
      preConfirm: () => ({ id: cur.id, name: $('peName').value.trim(), end: $('peEnd').value, ...(first ? { openCash: $('peCash').value || 0, openBank: $('peBank').value || 0 } : {}) }) });
    if (!r.isConfirmed) return;
    try { await save('periodUpdate', r.value, 'บันทึกแล้ว'); } catch (e) { return; }
    book();
  }

  async function bookClosePeriod() {
    const cur = BK.current;
    const next = new Date(cur.end + 'T00:00:00Z'); next.setUTCDate(next.getUTCDate() + 1);
    const ns = next.toISOString().slice(0, 10);
    const r = await Swal.fire({ icon: 'warning', title: 'ปิด ' + cur.name + ' และเริ่มปีใหม่', focusConfirm: false,
      html: `<div style="text-align:left">ปิดปีถึงวันที่ <b>${thaiDate(cur.end)}</b> ระบบจะยกเงินสดและเงินฝากธนาคารคงเหลือไปเป็นยอดยกมาของปีใหม่ให้เอง <b>ปีที่ปิดแล้วแก้ไขไม่ได้</b> (ควรดาวน์โหลด Excel ส่ง กพด. ก่อน)
        <label class="f" style="margin-top:10px">ชื่อปีใหม่</label><input type="text" id="pcName" placeholder="เช่น ปีการศึกษา 2570">
        <label class="f">ปีใหม่เริ่ม</label><input type="date" value="${ns}" disabled>
        <label class="f">ปีใหม่สิ้นสุด</label><input type="date" id="pcEnd"></div>`,
      showCancelButton: true, confirmButtonText: 'ปิดปี', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828',
      preConfirm: () => { const e = $('pcEnd').value; if (!e || e < ns) return Swal.showValidationMessage('กรอกวันสิ้นสุดของปีใหม่ (หลัง ' + thaiDate(cur.end) + ')'); return { id: cur.id, newEnd: e, newName: $('pcName').value.trim() }; } });
    if (!r.isConfirmed) return;
    let res; try { res = await save('periodClose', r.value); } catch (e) { return; }
    await Swal.fire({ icon: 'success', title: 'ปิดปีแล้ว', html: `ยกไปปีใหม่: เงินสด <b>${baht(res.opened.openCash)}</b> · ธนาคาร <b>${baht(res.opened.openBank)}</b>` });
    bookMonth = ''; book();
  }

  /* ---- Excel แบบสมุดเงินสด กพด. ---- */
  async function bookExport() {
    const opts = {}; BK.periods.forEach(p => { opts[p.id] = `${p.name} (${thaiDate(p.start)} – ${thaiDate(p.end)})`; });
    opts.month = 'เฉพาะเดือนที่เลือกในตาราง (' + ymLabel(bookMonth) + ')';
    const { value: pick } = await Swal.fire({ title: 'ดาวน์โหลดสมุดเงินสด', input: 'select', inputOptions: opts, inputValue: BK.current.id, showCancelButton: true, confirmButtonText: 'ดาวน์โหลด', cancelButtonText: 'ยกเลิก' });
    if (!pick) return;
    let from, to, title;
    if (pick === 'month') { from = bookMonth + '-01'; to = bookMonth + '-' + String(lastDay(bookMonth)).padStart(2, '0'); title = ymLabel(bookMonth); }
    else { const p = BK.periods.find(x => x.id === pick); from = p.start; to = p.end; title = p.name; }
    busy('กำลังสร้างไฟล์ Excel…');
    try {
      const R = await call('cashBook', { from, to });
      const blob = XLSX.build(cashBookSheets(R, from, to, title));
      Swal.close();
      XLSX.download(blob, 'สมุดเงินสด_' + title.replace(/[\\/:*?"<>|\s]+/g, '_') + '.xlsx');
    } catch (e) { Swal.close(); alertErr(e); }
  }

  function cashBookSheets(R, from, to, title) {
    const st = R.settings || S.settings;
    const byDate = {}; R.days.forEach(d => { byDate[d.date] = d; });
    // เดือนที่มีรายการ (ข้ามเดือนที่ไม่มีความเคลื่อนไหว เช่น ปิดเทอม)
    const months = [...new Set(R.days.map(d => d.date.slice(0, 7)))].sort();
    if (!months.length) months.push(from.slice(0, 7));
    const COLS = IN_COLS.concat(['M'], OUT_COLS.slice(0, 12), ['Z', 'AA', 'AB', 'AC']);
    const all = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB'];
    const sheets = [];
    let bal = R.openCash, prevName = null;
    const cum = {};
    months.forEach(ym => {
      const name = ymLabel(ym), cells = [], put = (ref, v, s, f) => cells.push({ ref, v, s, f });
      put('A1', 'รับ', 1); put('N1', 'จ่าย', 1);
      put('A2', 'ว/ด/ป', 1); put('B2', 'สมาชิก', 1); put('F2', 'อาหารกลางวัน', 1); put('J2', 'อื่นๆ', 1); put('M2', 'รวมรับ', 1);
      put('N2', 'สมาชิก', 1); put('R2', 'อาหารกลางวัน', 1); put('V2', 'อื่นๆ', 1); put('Y2', '', 1); put('Z2', 'ค่าใช้จ่ายอื่น', 1); put('AB2', 'รวมจ่าย', 1); put('AC2', 'คงเหลือ', 1);
      const L3 = { A: name, B: 'ทั่วไป', C: 'ไข่', D: 'ปลา', E: 'ผัก', F: 'ทั่วไป', G: 'ไข่', H: 'ปลา', I: 'ผัก', J: 'หุ้น', K: 'รับฝาก', L: 'ถอนธนาคาร', M: '', N: 'ทั่วไป', O: 'ไข่', P: 'ปลา', Q: 'ผัก', R: 'ทั่วไป', S: 'ไข่', T: 'ปลา', U: 'ผัก', V: 'หุ้น', W: 'ฝากออม', X: 'ฝากธนาคาร', Y: 'หีบห่อ', Z: 'อื่นๆ', AA: 'บาท', AB: '', AC: '' };
      Object.keys(L3).forEach(c => put(c + '3', L3[c], 1));
      put('A4', 'ยอดยกมา', 5);
      for (const c of all) if (c !== 'M' && c !== 'AB') put(c + '4', '', 2);
      put('M4', '', 2); put('AB4', '', 2);
      if (prevName) put('AC4', bal, 3, `='${prevName}'!AC35`); else put('AC4', bal, 3);
      const nDays = lastDay(ym), tot = {};
      for (let d = 1; d <= 31; d++) {
        const r = 4 + d, date = ym + '-' + String(d).padStart(2, '0'), x = d <= nDays ? byDate[date] : null;
        put('A' + r, d <= nDays ? d : '', 5);
        let inn = 0, out = 0;
        all.forEach(c => {
          if (c === 'M' || c === 'AB' || c === 'Z') return;
          const v = x && x.c[c] ? x.c[c] : '';
          if (v) { tot[c] = (tot[c] || 0) + v; if (IN_COLS.includes(c)) inn += v; else out += v; }
          put(c + r, v, 2);
        });
        put('Z' + r, x && x.notes.length ? x.notes.join(', ') : '', 4);
        inn = Math.round(inn * 100) / 100; out = Math.round(out * 100) / 100;
        bal = Math.round((bal + inn - out) * 100) / 100;
        put('M' + r, inn, 3, `=SUM(B${r}:L${r})`); put('AB' + r, out, 3, `=SUM(N${r}:AA${r})`);
        put('AC' + r, bal, 3, `=(AC${r - 1}+M${r})-AB${r}`);
      }
      put('A36', 'รวม', 5); put('A37', 'ยกมา', 5); put('A38', 'ยกไป', 5);
      const sumIn = IN_COLS.reduce((a, c) => a + (tot[c] || 0), 0), sumOut = OUT_COLS.reduce((a, c) => a + (tot[c] || 0), 0);
      all.forEach(c => {
        if (c === 'Z') { put('Z36', '', 4); put('Z37', '', 4); put('Z38', '', 4); return; }
        const t = c === 'M' ? sumIn : c === 'AB' ? sumOut : (tot[c] || 0);
        const prev = cum[c] || 0;
        put(c + '36', Math.round(t * 100) / 100, 3, c === 'M' ? '=SUM(B36:L36)' : c === 'AB' ? '=SUM(N36:AA36)' : `=SUM(${c}5:${c}35)`);
        if (prevName) put(c + '37', Math.round(prev * 100) / 100, 3, `='${prevName}'!${c}38`); else put(c + '37', 0, 3);
        cum[c] = Math.round((prev + t) * 100) / 100;
        put(c + '38', cum[c], 3, `=SUM(${c}36:${c}37)`);
      });
      put('AC36', '', 3); put('AC37', '', 3); put('AC38', bal, 3, '=AC35');
      const widths = [7].concat(Array(25).fill(9)); widths[25] = 16; widths[26] = 9; widths[27] = 10; widths[28] = 11;
      sheets.push({ name, cells, cols: widths, freeze: 4, landscape: true,
        merges: ['A1:L1', 'N1:AA1', 'B2:E2', 'F2:I2', 'J2:L2', 'N2:Q2', 'R2:U2', 'V2:Y2', 'Z2:AA2', 'M2:M3', 'AB2:AB3', 'AC2:AC3'] });
      prevName = name;
    });
    sheets.push(cashSummarySheet(R, from, to, title, st));
    return sheets;
  }

  function cashSummarySheet(R, from, to, title, st) {
    const T = R.totals, g = c => T[c] || 0, cells = [], put = (ref, v, s) => cells.push({ ref, v, s });
    put('A1', (st.coopName || 'สหกรณ์นักเรียน') + ' ' + (st.schoolName || ''), 6);
    put('A2', 'สรุปรายรับ – รายจ่าย ' + title, 6);
    put('A3', `ตั้งแต่วันที่ ${thaiDate(from, { month: 'long' })} ถึงวันที่ ${thaiDate(to, { month: 'long' })}`, 6);
    put('A5', 'รายรับ', 1); put('B5', 'จำนวนเงิน', 1); put('D5', 'รายจ่าย', 1); put('E5', 'จำนวนเงิน', 1);
    const inc = [['ขายสินค้าสมาชิกและอื่นๆ', null], ['   สินค้าทั่วไป', g('B')], ['   ไข่ไก่', g('C')], ['   ปลา', g('D')], ['   พืชผัก', g('E')],
      ['ขายสินค้าอาหารกลางวัน', null], ['   สินค้าทั่วไป', g('F')], ['   ไข่ไก่', g('G')], ['   ปลา', g('H')], ['   พืชผัก', g('I')],
      ['รับค่าหุ้น', g('J')], ['รับเงินฝากออมทรัพย์', g('K')], ['ถอนเงินฝากธนาคาร', g('L')]];
    const exp = [['ซื้อสินค้าทั่วไป', g('N') + g('R')], ['ซื้อไข่ไก่', g('O') + g('S')], ['ซื้อปลา', g('P') + g('T')], ['ซื้อพืชผัก', g('Q') + g('U')],
      ['จ่ายคืนค่าหุ้น', g('V')], ['จ่ายเงินฝากออมทรัพย์', g('W')], ['นำเงินฝากธนาคาร', g('X')], ['ค่าหีบห่อ', g('Y')], ['ค่าใช้จ่ายอื่น', g('AA')]];
    const n = Math.max(inc.length, exp.length);
    for (let i = 0; i < n; i++) {
      const r = 6 + i;
      if (inc[i]) { put('A' + r, inc[i][0], inc[i][1] === null ? 5 : 4); put('B' + r, inc[i][1] === null ? '' : Math.round(inc[i][1] * 100) / 100, 2); } else { put('A' + r, '', 4); put('B' + r, '', 2); }
      if (exp[i]) { put('D' + r, exp[i][0], 4); put('E' + r, Math.round(exp[i][1] * 100) / 100, 2); } else { put('D' + r, '', 4); put('E' + r, '', 2); }
    }
    const tin = IN_COLS.reduce((a, c) => a + g(c), 0), tout = OUT_COLS.reduce((a, c) => a + g(c), 0), r = 6 + n;
    put('A' + r, 'รวมรับ', 5); put('B' + r, Math.round(tin * 100) / 100, 3); put('D' + r, 'รวมจ่าย', 5); put('E' + r, Math.round(tout * 100) / 100, 3);
    put('A' + (r + 1), 'เงินสดคงเหลือยกมา', 5); put('B' + (r + 1), R.openCash, 3); put('D' + (r + 1), 'เงินสดคงเหลือยกไป', 5); put('E' + (r + 1), R.closeCash, 3);
    put('A' + (r + 2), 'รวม', 5); put('B' + (r + 2), Math.round((tin + R.openCash) * 100) / 100, 3); put('D' + (r + 2), 'รวม', 5); put('E' + (r + 2), Math.round((tout + R.closeCash) * 100) / 100, 3);
    put('A' + (r + 4), `เงินฝากธนาคาร: ยกมา ${m2(R.openBank) || '0.00'} บาท · ดอกเบี้ยรับ ${m2(R.interest) || '0.00'} บาท · ยกไป ${m2(R.closeBank) || '0.00'} บาท`);
    put('A' + (r + 6), 'ลงชื่อ ............................................ ผู้จัดทำ'); put('D' + (r + 6), 'ลงชื่อ ............................................ ครูผู้ดูแลสหกรณ์');
    put('D' + (r + 7), '(' + (st.teacherName || '............................................') + ')');
    return { name: 'สรุปรับ-จ่าย', cells, cols: [30, 14, 3, 30, 14], merges: ['A1:E1', 'A2:E2', 'A3:E3'] };
  }

  /* ---------------- ใบเสร็จรับเงิน ---------------- */
  let rcDate = '';
  async function receipts() {
    if (!rcDate) rcDate = ymd();
    const D = await call('dayBills', { date: rcDate });
    const mStart = rcDate.slice(0, 8) + '01', mEnd = rcDate.slice(0, 8) + String(lastDay(rcDate.slice(0, 7))).padStart(2, '0');
    const L = await call('receiptList', { from: mStart, to: mEnd });
    const who = b => b.custType === 'สมาชิก' ? `${esc(b.memberId)} ${esc(b.memberName)}` : b.custType === 'ทั่วไป' && b.memberName !== 'ทั่วไป' ? 'อื่นๆ: ' + esc(b.memberName) : esc(Coop.custLabel(b.custType));
    $('content').innerHTML = `<h2 class="page">🧾 ใบเสร็จรับเงิน</h2>
      <div class="card"><div class="row wrap"><label>วันที่ขาย <input type="date" id="rcDate" value="${rcDate}"></label>
        <button class="btn sm" id="rcLunch">เลือกบิลอาหารกลางวันทั้งหมด</button><span class="grow"></span>
        <span class="small muted">ใบถัดไป: เล่ม ${esc(D.next.book)} เลขที่ ${String(D.next.no).padStart(3, '0')}</span>
        ${can() ? '<button class="btn green" id="rcIssue" disabled>🧾 ออกใบเสร็จจากบิลที่เลือก</button>' : ''}</div>
        <div style="overflow:auto;margin-top:10px"><table class="t"><tr><th></th><th>เวลา</th><th>บิล</th><th>ผู้ซื้อ</th><th class="r">รายการ</th><th class="r">ยอดเงิน</th><th>ใบเสร็จ</th></tr>
        ${D.bills.map(b => `<tr><td>${b.receipt ? '' : `<input type="checkbox" class="rcChk" value="${esc(b.billId)}" data-ct="${esc(b.custType)}">`}</td><td>${esc(String(b.time).slice(0, 5))}</td><td class="small">${esc(b.billId)}</td><td>${who(b)}</td><td class="r">${b.lines}</td><td class="r">${m2(b.total)}</td><td class="small">${b.receipt ? '✓ ' + esc(b.receipt) : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">ไม่มีบิลในวันนี้</td></tr>'}
        </table></div><div id="rcSel" class="small muted" style="margin-top:6px"></div></div>
      <div class="card"><h2>ใบเสร็จเดือน${MONTHS_L[Number(rcDate.slice(5, 7)) - 1]}</h2><div style="overflow:auto"><table class="t">
        <tr><th>เล่ม/เลขที่</th><th>วันที่</th><th>รับจาก</th><th class="r">จำนวนเงิน</th><th>พิมพ์</th><th></th></tr>
        ${L.receipts.map(r => `<tr class="${r.status ? 'muted' : ''}"><td>${esc(r.book)}/${esc(r.no)}</td><td>${thaiDate(r.date)}</td><td>${esc(r.payer)}${r.status ? ` <span class="tag red">ยกเลิก</span><div class="small">${esc(r.voidReason)}</div>` : ''}</td><td class="r">${m2(r.total)}</td><td class="small">${num(r.prints)} ครั้ง</td>
          <td class="nowrap"><button class="btn sm" data-rp="${esc(r.id)}">🖨️ พิมพ์</button>${can() && !r.status ? ` <button class="btn sm red" data-rx="${esc(r.id)}">ยกเลิก</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">ยังไม่มีใบเสร็จเดือนนี้</td></tr>'}
      </table></div><p class="small muted">ใบเสร็จลบไม่ได้ ถ้าออกผิดให้กด "ยกเลิก" พร้อมเหตุผล เลขที่นั้นยังอยู่ในประวัติเพื่อการตรวจสอบ</p></div>`;
    $('rcDate').onchange = e => { rcDate = e.target.value || ymd(); receipts(); };
    const sel = () => [...document.querySelectorAll('.rcChk:checked')];
    const upd = () => {
      const s = sel(), t = s.reduce((a, c) => a + num((D.bills.find(b => b.billId === c.value) || {}).total), 0);
      if ($('rcIssue')) $('rcIssue').disabled = !s.length;
      $('rcSel').textContent = s.length ? `เลือก ${s.length} บิล รวม ${baht(t)}` : '';
    };
    document.querySelectorAll('.rcChk').forEach(c => c.onchange = upd);
    $('rcLunch').onclick = () => { document.querySelectorAll('.rcChk').forEach(c => { c.checked = c.dataset.ct === 'อาหารกลางวัน'; }); upd(); };
    if ($('rcIssue')) $('rcIssue').onclick = () => receiptIssueDlg(sel().map(c => c.value), D);
    $('content').querySelectorAll('[data-rp]').forEach(b => b.onclick = () => receiptPrint(L.receipts.find(r => r.id === b.dataset.rp)));
    $('content').querySelectorAll('[data-rx]').forEach(b => b.onclick = async () => {
      const { value: reason } = await Swal.fire({ icon: 'warning', title: 'ยกเลิกใบเสร็จ', input: 'text', inputPlaceholder: 'เหตุผล เช่น เขียนชื่อผิด', showCancelButton: true, confirmButtonText: 'ยกเลิกใบเสร็จ', cancelButtonText: 'ปิด', confirmButtonColor: '#c62828', preConfirm: v => (String(v || '').trim() ? v : Swal.showValidationMessage('ต้องระบุเหตุผล')) });
      if (!reason) return;
      try { await save('receiptVoid', { id: b.dataset.rx, reason }, 'ยกเลิกแล้ว'); } catch (e) { return; }
      receipts();
    });
    upd();
  }

  async function receiptIssueDlg(ids, D) {
    const bills = D.bills.filter(b => ids.includes(b.billId)), f = bills[0];
    const school = 'โรงเรียน' + String(S.settings.schoolName || '').replace(/^โรงเรียน/, '');
    const payer = f.custType === 'อาหารกลางวัน' ? 'โครงการอาหารกลางวัน' : f.custType === 'สมาชิก' ? f.memberName : f.custType === 'ทั่วไป' && f.memberName !== 'อื่นๆ' && f.memberName !== 'ทั่วไป' ? f.memberName : '';
    const addr = ['อาหารกลางวัน', 'ครู'].includes(f.custType) ? school : '';
    const total = bills.reduce((a, b) => a + num(b.total), 0);
    const r = await Swal.fire({ title: 'ออกใบเสร็จรับเงิน', width: 560, focusConfirm: false,
      html: `<div style="text-align:left"><div class="small muted">${bills.length} บิล · รวม <b>${baht(total)}</b> (${bahtText(total)})</div>
        <label class="f">รับจาก</label><input type="text" id="riPayer" value="${esc(payer)}">
        <label class="f">เลขที่สมาชิก</label><input type="text" id="riMem" value="${f.custType === 'สมาชิก' ? esc(f.memberId) : ''}">
        <label class="f">ที่อยู่</label><input type="text" id="riAddr" value="${esc(addr)}">
        <label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" id="riManual" style="width:auto"> ระบุเล่มที่/เลขที่เอง <span class="small muted">(ไม่ติ๊ก = เล่ม ${esc(D.next.book)} เลขที่ ${String(D.next.no).padStart(3, '0')})</span></label>
        <div class="row" id="riNums" hidden><input type="number" id="riBook" min="1" placeholder="เล่มที่" value="${esc(D.next.book)}"><input type="number" id="riNo" min="1" placeholder="เลขที่" value="${D.next.no}"></div></div>`,
      showCancelButton: true, confirmButtonText: '🧾 ออกและพิมพ์', cancelButtonText: 'ยกเลิก',
      didOpen: () => { $('riManual').onchange = e => { $('riNums').hidden = !e.target.checked; }; },
      preConfirm: () => {
        const o = { billIds: ids, payer: $('riPayer').value.trim(), memberNo: $('riMem').value.trim(), address: $('riAddr').value.trim() };
        if (!o.payer) return Swal.showValidationMessage('กรอก "รับจาก"');
        if ($('riManual').checked) { o.book = $('riBook').value; o.no = $('riNo').value; if (!(num(o.book) > 0) || !(num(o.no) > 0)) return Swal.showValidationMessage('กรอกเล่มที่และเลขที่'); }
        return o;
      } });
    if (!r.isConfirmed) return;
    let res; try { res = await save('receiptIssue', r.value, 'ออกใบเสร็จแล้ว'); } catch (e) { return; }
    await receiptPrint(res.receipt);
    receipts();
  }

  function receiptHtml(rc, opt) {
    const st = S.settings, items = typeof rc.items === 'string' ? JSON.parse(rc.items || '[]') : rc.items;
    const d = rc.date, dd = Number(d.slice(8)), mm = MONTHS_L[Number(d.slice(5, 7)) - 1], yy = Number(d.slice(0, 4)) + 543;
    const split = v => { v = Math.round(num(v) * 100); return v ? [Math.floor(Math.abs(v) / 100).toLocaleString('th-TH'), String(Math.abs(v) % 100).padStart(2, '0')] : ['', '']; };
    const rows = items.map((it, i) => { const [pb, ps] = it.price !== '' && it.price !== undefined ? split(it.price) : ['', '']; const [ab, as] = split(it.amount);
      return `<tr><td class="c">${i + 1}</td><td>${esc(it.name)}${it.unit ? ' <span class="u">(' + esc(it.unit) + ')</span>' : ''}</td><td class="c">${it.qty === '' || it.qty === undefined ? '' : Number(it.qty).toLocaleString('th-TH')}</td><td class="n">${pb}</td><td class="s">${ps}</td><td class="n">${ab}</td><td class="s">${as}</td></tr>`; });
    for (let i = items.length; i < 7; i++) rows.push('<tr><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>');
    const [tb, ts] = split(rc.total);
    const now = new Date(), stamp = `พิมพ์เมื่อ ${thaiDate(now, { day: 'numeric', month: 'short', year: 'numeric' })} เวลา ${now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })} น.`;
    return `<div class="rc ${items.length > 10 ? 'dense' : ''}">
      ${rc.status ? '<div class="void">ยกเลิก</div>' : ''}
      <div class="corner">${opt.copy}${opt.reprint ? ' · พิมพ์ซ้ำครั้งที่ ' + opt.reprint : ''} · ${stamp}</div>
      <div class="hd">${esc(st.coopName || 'กลุ่มกิจกรรมสหกรณ์นักเรียน')}<br>โรงเรียน<u>${esc(String(st.schoolName || '').replace(/^โรงเรียน/, ''))}</u> ${esc(st.coopAddress || '')}</div>
      <div class="tt">${opt.title || 'ใบเสร็จรับเงิน'}</div>
      <div class="ln"><span>${rc.book ? 'เล่มที่ <u>' + esc(rc.book) + '</u>' : ''}</span><span>วันที่ <u>&nbsp;${dd}&nbsp;</u> เดือน <u>&nbsp;${mm}&nbsp;</u> พ.ศ. <u>&nbsp;${yy}&nbsp;</u></span><span>เลขที่ <u>${esc(rc.no || rc.id)}</u></span></div>
      <div class="ln"><span>${opt.payLabel || 'รับจาก'} <u>&nbsp;${esc(rc.payer || '')}&nbsp;</u></span><span>เลขที่สมาชิก <u>&nbsp;${esc(rc.memberNo || '')}&nbsp;</u></span></div>
      <div class="ln"><span>ที่อยู่ <u>&nbsp;${esc(rc.address || '')}&nbsp;</u></span><span>ตามรายการ ดังนี้</span></div>
      <table class="it"><colgroup><col style="width:8%"><col><col style="width:12%"><col style="width:11%"><col style="width:5%"><col style="width:13%"><col style="width:5%"></colgroup>
        <tr><th>ลำดับที่</th><th>รายการ</th><th>จำนวนหน่วย</th><th colspan="2">ราคาต่อหน่วย</th><th colspan="2">จำนวนเงิน</th></tr>${rows.join('')}
        <tr><td colspan="5" class="wd">(${bahtText(rc.total)})&nbsp;&nbsp;<b>รวมทั้งสิ้น (บาท)</b></td><td class="n b">${tb}</td><td class="s b">${ts}</td></tr></table>
      <div class="foot"><div class="pay"><b>ชำระโดย</b><br>[&nbsp;&nbsp;&nbsp;] เงินสด<br>[&nbsp;&nbsp;&nbsp;] เงินฝากธนาคาร ชื่อธนาคาร .................. ชื่อบัญชี ..................<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;เลขที่บัญชี .................. วันที่ ..............<br>[&nbsp;&nbsp;&nbsp;] อื่นๆ ..................................................</div>
      <div class="sig">${opt.signLabel || 'ผู้รับเงิน'} ........................................<br>(........................................)</div></div></div>`;
  }
  const RC_CSS = `@page { size: A4 portrait; margin: 8mm; }
    .rc { position: relative; height: 138mm; box-sizing: border-box; border: 1px solid #000; padding: 5mm 7mm 4mm; margin-bottom: 6mm; font-family: "TH Sarabun New","Sarabun",sans-serif; font-size: 13pt; line-height: 1.2; overflow: hidden; page-break-inside: avoid; }
    .rc + .rc { margin-bottom: 0; } .rc .hd { text-align: center; font-weight: bold; } .rc .tt { text-align: center; font-size: 18pt; font-weight: bold; margin: 0; line-height: 1.15; }
    .rc .ln { display: flex; justify-content: space-between; gap: 10px; } .rc .ln.r { justify-content: flex-end; } .rc u { text-decoration: none; border-bottom: 1px dotted #000; padding: 0 2px; }
    .rc table.it { width: 100%; border-collapse: collapse; margin-top: 1mm; } .rc table.it th, .rc table.it td { border: 1px solid #000; padding: 0 4px; height: 5.6mm; font-size: 12.5pt; }
    .rc table.it th { text-align: center; font-weight: bold; } .rc .c { text-align: center; } .rc .n { text-align: right; border-right: 0 !important; } .rc .s { text-align: center; width: 5%; } .rc .u { color: #444; font-size: 11pt; }
    .rc .wd { text-align: right; } .rc .b { font-weight: bold; } .rc .foot { display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; margin-top: 1.5mm; }
    .rc .pay { font-size: 11.5pt; line-height: 1.28; } .rc .sig { text-align: center; white-space: nowrap; padding-bottom: 1mm; }
    .rc .corner { position: absolute; top: 1.5mm; right: 3mm; font-size: 8.5pt; color: #555; } .rc.dense table.it td { height: 4.6mm; font-size: 11pt; }
    .rc .void { position: absolute; top: 40%; left: 20%; font-size: 64pt; color: rgba(198,40,40,.25); transform: rotate(-18deg); font-weight: bold; }`;

  async function receiptPrint(rc) {
    let prints = num(rc.prints);
    try { prints = (await call('receiptPrinted', { id: rc.id })).prints; } catch (e) { /* พิมพ์ต่อได้แม้นับครั้งไม่สำเร็จ */ }
    const reprint = prints > 1 ? prints - 1 : 0;
    R$().printDoc({ file: 'ใบเสร็จ_' + rc.book + '-' + rc.no, html: `<style>${RC_CSS}</style>` + receiptHtml(rc, { copy: 'ต้นฉบับ', reprint }) + receiptHtml(rc, { copy: 'สำเนา', reprint }) });
  }

  /* ---------------- ล้างข้อมูล (แอดมินหลัก) ---------------- */
  function wipe() {
    if (!isOwner()) { $('content').innerHTML = '<p class="muted">เฉพาะแอดมินหลักเท่านั้น</p>'; return; }
    const today = ymd(), d = new Date();
    const monthStart = today.slice(0, 8) + '01';
    const ys = S.settings.yearStart || '05-16';
    const yStartYear = today.slice(5) >= ys ? d.getFullYear() : d.getFullYear() - 1;
    const yearStart = yStartYear + '-' + ys;
    const chk = (id, label, sub, on) => `<label class="wchk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span><b>${label}</b><br><span class="small muted">${sub}</span></span></label>`;
    $('content').innerHTML = `<h2 class="page">🧹 ล้างข้อมูล</h2>
      <div class="card wbanner">⚠️ ระบบจะ<b>สำรองข้อมูลทั้งไฟล์</b>ไว้ใน Google Drive ของแอดมินหลักทุกครั้งก่อนล้าง ·
        ข้อมูลที่<b>ไม่ถูกลบ</b>เลย: การตั้งค่า, รายชื่อผู้เข้าหน้าครู, มือถือหน้าร้าน</div>
      <div class="card"><h2>ทางลัด</h2><div class="row wrap">
        <button class="btn" id="pzTest">🧪 ล้างข้อมูลทดลอง เริ่มใช้จริง</button>
        <button class="btn" id="pzAll">🗑️ ล้างทุกอย่าง (เริ่มจากศูนย์)</button>
        <button class="btn" id="pzClear">↺ ล้างตัวเลือก</button></div>
        <p class="small muted" style="margin:8px 0 0">ล้างข้อมูลทดลอง = ลบบิลขาย รับเข้า/ตัดสต็อก วันขาย สมุดเงินสดและใบเสร็จ ทุกวัน และตั้งสต็อกสินค้าเป็น 0 (เก็บรายชื่อสินค้าและสมาชิกไว้)</p></div>
      <div class="card"><h2>1. ช่วงวันที่ (ใช้กับข้อ 2)</h2>
        <div class="row wrap">
          <div><label class="f">ตั้งแต่</label><input type="date" id="wFrom"></div>
          <div><label class="f">ถึง</label><input type="date" id="wTo"></div></div>
        <div class="row wrap" style="margin-top:8px">
          <button class="btn sm" data-rg="today">วันนี้</button><button class="btn sm" data-rg="month">เดือนนี้</button>
          <button class="btn sm" data-rg="year">ปีการศึกษานี้</button><button class="btn sm" data-rg="all">ทุกวันที่</button></div>
        <p class="small muted" id="wRangeTxt" style="margin:8px 0 0"></p></div>
      <div class="card"><h2>2. ข้อมูลตามวันที่</h2>
        ${chk('wSales', 'บิลขาย', 'ลบรายการขาย และ<b>คืนของเข้าสต็อก</b>อัตโนมัติ')}
        ${chk('wMoves', 'รับสินค้าเข้า / ตัดสต็อก / ยอดยกมา', 'ลบรายการ และปรับสต็อกกลับเหมือนไม่เคยเกิด')}
        ${chk('wDays', 'วันขาย / ตรวจปิดร้าน', 'ลบบันทึกเปิด-ปิดร้าน เงินที่นับได้ และการตรวจของครู')}</div>
      <div class="card"><h2>3. ข้อมูลหลัก (ไม่ขึ้นกับวันที่)</h2>
        <label class="f">สินค้า</label>
        <div class="wradio">
          <label><input type="radio" name="wProd" value="keep" checked> ไม่ล้างสินค้า</label>
          <label><input type="radio" name="wProd" value="reset"> เก็บรายชื่อสินค้า ตั้งสต็อกและต้นทุนเป็น 0 <span class="small muted">(QR เดิมใช้ต่อได้)</span></label>
          <label><input type="radio" name="wProd" value="delete"> ลบสินค้าทั้งหมด <span class="small muted">(ต้องสร้างและพิมพ์ QR ใหม่)</span></label></div>
        ${chk('wMembers', 'สมาชิกทั้งหมด', 'ลบรายชื่อ รูป และเลขที่สมาชิกทั้งหมด')}
        ${chk('wOfficers', 'เจ้าหน้าที่สหกรณ์และตารางเวร', 'ลบรายชื่อเจ้าหน้าที่และเวรรายวัน')}
        ${chk('wFinance', 'หุ้น เงินออม ปันผล (ทั้งหมด)', '⚠️ เงินจริงของนักเรียน ลบทุกรายการฝาก–ถอน หุ้น และปันผล ใช้เฉพาะล้างข้อมูลทดลอง')}
        ${chk('wBook', 'สมุดเงินสด: ปีบัญชี ยอดยกมา รับ–จ่ายอื่น และใบเสร็จ', 'เริ่มตั้งยอดยกมาใหม่ · เลขที่ใบเสร็จกลับไปเริ่มที่เล่ม 1')}</div>
      <button class="btn red block" id="wGo" style="font-weight:700;padding:14px">ตรวจดูก่อนล้างข้อมูล</button>`;
    const setRange = (f, t) => { $('wFrom').value = f; $('wTo').value = t; rangeTxt(); };
    const rangeTxt = () => {
      const f = $('wFrom').value, t = $('wTo').value;
      $('wRangeTxt').textContent = !f && !t ? 'ทุกวันที่ (ข้อมูลทั้งหมด)' : `${f ? thaiDate(f) : 'เริ่มต้น'} ถึง ${t ? thaiDate(t) : 'ล่าสุด'}`;
    };
    $('wFrom').onchange = $('wTo').onchange = rangeTxt;
    $('content').querySelectorAll('[data-rg]').forEach(b => b.onclick = () => {
      const k = b.dataset.rg;
      if (k === 'today') setRange(today, today);
      else if (k === 'month') setRange(monthStart, today);
      else if (k === 'year') setRange(yearStart, today);
      else setRange('', '');
    });
    const setAll = (o) => {
      ['wSales', 'wMoves', 'wDays', 'wMembers', 'wOfficers', 'wFinance', 'wBook'].forEach(id => { $(id).checked = !!o[id]; });
      document.querySelector(`input[name="wProd"][value="${o.prod || 'keep'}"]`).checked = true;
    };
    $('pzTest').onclick = () => { setRange('', ''); setAll({ wSales: 1, wMoves: 1, wDays: 1, wBook: 1, prod: 'reset' }); };
    $('pzAll').onclick = () => { setRange('', ''); setAll({ wSales: 1, wMoves: 1, wDays: 1, wMembers: 1, wOfficers: 1, wFinance: 1, wBook: 1, prod: 'delete' }); };
    $('pzClear').onclick = () => { setRange(today, today); setAll({}); };
    setRange(today, today);

    $('wGo').onclick = async () => {
      const req = {
        from: $('wFrom').value, to: $('wTo').value,
        targets: {
          sales: $('wSales').checked, moves: $('wMoves').checked, days: $('wDays').checked,
          products: document.querySelector('input[name="wProd"]:checked').value,
          members: $('wMembers').checked, officers: $('wOfficers').checked, finance: $('wFinance').checked, book: $('wBook').checked,
        },
      };
      if (req.from && req.to && req.from > req.to) return toast('วันเริ่มต้องไม่หลังวันสิ้นสุด', 'warning');
      const t = req.targets;
      if (!t.sales && !t.moves && !t.days && t.products === 'keep' && !t.members && !t.officers && !t.finance && !t.book) return toast('ยังไม่ได้เลือกข้อมูลที่จะล้าง', 'warning');
      busy('กำลังตรวจนับข้อมูล…');
      let c;
      try { c = await call('wipePreview', req); Swal.close(); } catch (e) { Swal.close(); return alertErr(e); }
      const lines = [];
      const range = !c.from && !c.to ? 'ทุกวันที่' : `${c.from ? thaiDate(c.from) : 'เริ่มต้น'} – ${c.to ? thaiDate(c.to) : 'ล่าสุด'}`;
      if (t.sales) lines.push(`บิลขาย <b>${c.bills}</b> บิล (${c.sales} รายการ · ${baht(c.salesAmount)})`);
      if (t.moves) lines.push(`รับเข้า/ตัดสต็อก/ยกมา <b>${c.moves}</b> รายการ`);
      if (t.days) lines.push(`วันขาย <b>${c.days}</b> วัน`);
      if (c.productMode === 'reset') lines.push(`สินค้า <b>${c.products}</b> รายการ → ตั้งสต็อกเป็น 0`);
      if (c.productMode === 'delete') lines.push(`ลบสินค้า <b>${c.products}</b> รายการ`);
      if (t.members) lines.push(`สมาชิก <b>${c.members}</b> คน`);
      if (t.officers) lines.push(`เจ้าหน้าที่ <b>${c.officers}</b> คน และตารางเวร`);
      if (t.book) lines.push(`สมุดเงินสด ปีบัญชี และใบเสร็จ <b>${c.book}</b> รายการ`);
      if (t.finance) lines.push(`หุ้น/เงินออม/ปันผล <b>${c.finance}</b> รายการ (เงินจริงของนักเรียน)`);
      const total = c.sales + c.moves + c.days + c.products + c.members + c.officers + c.roster + (c.finance || 0) + (c.book || 0);
      if (!total) return Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลที่ตรงกับเงื่อนไข', text: 'ช่วง ' + range, confirmButtonText: 'ตกลง' });
      const ok = await Swal.fire({
        icon: 'warning', title: 'ยืนยันล้างข้อมูล',
        html: `<div style="text-align:left">ช่วงวันที่: <b>${range}</b><ul style="margin:8px 0 10px;padding-left:20px">${lines.map(x => `<li>${x}</li>`).join('')}</ul>
          <div class="small muted">ระบบจะสำรองข้อมูลทั้งไฟล์ก่อนล้าง${t.sales && c.productMode === 'keep' ? ' · ของในบิลที่ลบจะคืนเข้าสต็อก' : ''}</div>
          <p style="margin:10px 0 4px">พิมพ์คำว่า <b>ล้างข้อมูล</b> เพื่อยืนยัน</p></div>`,
        input: 'text', inputPlaceholder: 'ล้างข้อมูล', showCancelButton: true,
        confirmButtonText: 'ล้างข้อมูล', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828',
        preConfirm: v => (String(v || '').trim() === 'ล้างข้อมูล' ? v.trim() : Swal.showValidationMessage('พิมพ์คำว่า ล้างข้อมูล ให้ตรง')),
      });
      if (!ok.isConfirmed) return;
      busy('กำลังสำรองและล้างข้อมูล…');
      let r;
      try { r = await call('wipeData', Object.assign({ confirm: ok.value }, req)); Swal.close(); } catch (e) { Swal.close(); return alertErr(e); }
      await Swal.fire({ icon: 'success', title: 'ล้างข้อมูลเรียบร้อย',
        html: `ไฟล์สำรอง: <b>${esc(r.backupName)}</b><br><a href="${esc(r.backupUrl)}" target="_blank" rel="noopener">เปิดไฟล์สำรองใน Google Sheets ↗</a>`,
        confirmButtonText: 'ตกลง' });
      await reload(); wipe();
    };
  }

  async function pairDevice() {
    const { value: name } = await Swal.fire({ title: 'ตั้งชื่อเครื่อง', input: 'text', inputValue: 'มือถือหน้าร้าน ' + (S.devices.length + 1), showCancelButton: true, confirmButtonText: 'สร้าง QR', cancelButtonText: 'ยกเลิก' });
    if (!name) return;
    const r = await save('createPairCode', { name });
    const url = new URL('index.html', location.href).href + '#pair=' + r.code;
    let left = r.expiresInSec, timer;
    await Swal.fire({
      title: 'สแกนด้วยมือถือหน้าร้าน', width: 460,
      html: `<div style="width:220px;margin:0 auto">${qrSvg(url, 5)}</div>
        <p>หรือพิมพ์รหัส <b style="font-size:22px;letter-spacing:3px">${esc(r.code)}</b> ในหน้าลงทะเบียน</p>
        <p class="small muted">ใช้ได้ครั้งเดียว · หมดอายุใน <span id="pl"></span><br>ส่งรูป QR นี้ทาง LINE ให้คนที่อยู่โรงเรียนได้</p>`,
      confirmButtonText: 'เสร็จแล้ว', confirmButtonColor: '#6a1b9a',
      didOpen: () => { const t = () => { $('pl').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'); if (left-- <= 0) Swal.close(); }; t(); timer = setInterval(t, 1000); },
      willClose: () => clearInterval(timer),
    });
    await reload(); if (tab === 'settings') settings();
  }

  /* ---------------- เริ่ม ---------------- */
  if (session && session.exp > Date.now()) load();
  else { LS.del('session'); showLogin(); }
})();
