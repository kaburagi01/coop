/* หน้าครู (แอดมิน) — ชุดที่ 1 */
(function () {
  'use strict';
  const { C, LS, api, esc, baht, num, ymd, thaiDate, thaiClock, WEEKDAYS, sortMembers, resizeImage, qrSvg, toast, alertErr } = Coop;
  const $ = id => document.getElementById(id);
  const POSITIONS = ['ประธาน', 'รองประธาน', 'เหรัญญิก', 'เลขานุการ', 'กรรมการขายสินค้า', 'ฝ่ายบัญชี', 'กรรมการ'];
  const WRITEOFF_REASONS = ['หมดอายุ', 'เสียหาย', 'สูญหาย', 'อื่น ๆ'];

  let session = LS.get('session', null);   // { id, exp }
  let S = null;                              // ข้อมูลจาก adminInit
  let tab = 'dash';
  const can = () => S && S.me.role !== 'viewer';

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
      $('who').textContent = S.me.name + (S.me.role === 'viewer' ? ' (ดูอย่างเดียว)' : '');
      $('who').classList.remove('hidden');
      $('btnLogout').classList.remove('hidden');
      $('title').textContent = 'สหกรณ์ ' + (S.settings.schoolName || 'โรงเรียน') + ' · หน้าครู';
      $('navWipe').classList.toggle('hidden', S.me.role !== 'owner');
      if (tab === 'wipe' && S.me.role !== 'owner') tab = 'dash';
      go(tab);
    } catch (e) { if (e.code !== 'SESSION_EXPIRED') alertErr(e); }
  }
  async function reload() { S = await call('adminInit'); }

  function go(t) {
    tab = t;
    $('nav').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    const fn = { dash, days, reports, products, receive, writeoff, members, staff, settings, wipe }[t];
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
    const slices = d.byCust.map((x, i) => { const a0 = ang, a1 = ang + (x.amount / tot) * Math.PI * 2 * 0.9999; ang = a1; return `<path d="${arc(a0, a1)}" fill="${CUST_COLORS[x.key] || PALETTE[i % 8]}"><title>${x.key} ${baht(x.amount)}</title></path>`; }).join('');
    const donut = tot ? `<div class="donut"><svg viewBox="0 0 180 180" width="170">${slices}<text x="90" y="86" text-anchor="middle" class="dv">${baht(tot)}</text><text x="90" y="104" text-anchor="middle" class="dl">เดือนนี้</text></svg>
      <div class="legend">${d.byCust.map((x, i) => `<div><i style="background:${CUST_COLORS[x.key] || PALETTE[i % 8]}"></i>${esc(x.key)}<b>${Math.round((x.amount / tot) * 100)}%</b></div>`).join('')}</div></div>` : '<p class="muted">ยังไม่มีการขายเดือนนี้</p>';

    const hbars = (list, valKey, fmt, colorFn) => {
      const mx = Math.max(1, ...list.map(x => x[valKey]));
      return list.map((x, i) => `<div class="hb"><span class="hn">${esc(x.name || x.key)}</span><span class="ht"><span style="width:${(x[valKey] / mx) * 100}%;background:${colorFn(i)}"></span></span><span class="hv">${fmt(x)}</span></div>`).join('');
    };

    $('content').innerHTML = `
      <div class="hero"><div><div class="hh">${hello} ${esc(S.me.name)} 👋</div><div class="hs">${thaiDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · สหกรณ์${esc(S.settings.schoolName || '')}</div></div>
        <div class="qa"><button class="btn" data-go="receive">📥 รับสินค้าเข้า</button><button class="btn" data-go="reports">📄 พิมพ์เอกสาร</button><button class="btn" data-go="products">📦 สินค้า</button></div></div>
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

  /* ---------------- รายงาน ---------------- */
  function reports() { CoopReports.render($('content'), S, call); }

  /* ---------------- วันขาย ---------------- */
  async function days() {
    await reload();
    const tag = s => s === 'ตรวจแล้ว' ? '<span class="tag green">ตรวจแล้ว</span>' : s === 'รอครูตรวจ' ? '<span class="tag yellow">รอครูตรวจ</span>' : `<span class="tag">${esc(s || '-')}</span>`;
    $('content').innerHTML = `<h2 class="page">วันขาย / ตรวจปิดร้าน</h2>
      <div class="tablebox"><table class="t"><tr><th>วันที่</th><th>นักเรียนเวร</th><th>เหรัญญิก</th><th class="n">ยอดขาย</th><th class="n">เงินที่นับได้</th><th class="n">ส่วนต่าง</th><th>สถานะ</th><th></th></tr>
      ${S.days.map(d => `<tr><td>${thaiDate(d.date)}</td><td>${esc(d.sellers)}</td><td>${esc(d.treasurer)}${d.treasurerOk === 'ใช่' ? ' ✓' : ''}</td>
        <td class="n">${d.closedAt ? baht(d.salesTotal) : '-'}</td><td class="n">${d.closedAt ? baht(d.cash) : '-'}</td>
        <td class="n ${num(d.diff) ? 'bad' : ''}">${d.closedAt ? baht(d.diff) : '-'}</td><td>${tag(d.status)}${d.verifiedBy ? `<div class="small muted">${esc(d.verifiedBy)}</div>` : ''}</td>
        <td>${d.status === 'รอครูตรวจ' && can() ? `<button class="btn sm green" data-v="${esc(d.date)}">ยืนยัน</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">ยังไม่มีวันขาย</td></tr>'}
      </table></div>`;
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

  /* ---------------- สินค้า ---------------- */
  let prodFilter = '';
  async function products() {
    const list = S.products.filter(p => !prodFilter || (p.name + ' ' + p.code + ' ' + p.barcode).toLowerCase().includes(prodFilter.toLowerCase()));
    $('content').innerHTML = `<h2 class="page">สินค้า</h2>
      <div class="toolbar">
        <input type="search" id="pq" placeholder="ค้นหาชื่อ/รหัส" value="${esc(prodFilter)}">
        <button class="btn green" id="pAdd" ${ro()}>+ เพิ่มสินค้า</button>
        <button class="btn blue" id="pQR">🏷️ พิมพ์สติกเกอร์ QR</button>
        <button class="btn yellow" id="pShelf">🪧 พิมพ์ป้ายราคาชั้นวาง</button>
      </div>
      <div class="tablebox"><table class="t"><tr><th></th><th>รหัส</th><th>ชื่อสินค้า</th><th>หมวด</th><th class="n">ราคาขาย</th><th class="n">ต้นทุนเฉลี่ย</th><th class="n">คงเหลือ</th><th>สถานะ</th><th></th></tr>
      ${list.map(p => `<tr><td>${photoEl(p.photo)}</td><td>${esc(p.code)}${p.barcode ? `<div class="small muted">${esc(p.barcode)}</div>` : ''}</td>
        <td><b>${esc(p.name)}</b>${p.packSize > 1 ? `<div class="small muted">${esc(p.packName)} ละ ${p.packSize} ${esc(p.unit)} · ${baht(p.packPrice)}</div>` : ''}</td>
        <td>${esc(p.category)}${p.group ? `<div class="small muted">${esc(p.group)}</div>` : ''}</td>
        <td class="n">${baht(p.price)}</td><td class="n">${num(p.avgCost).toFixed(2)}</td>
        <td class="n ${num(p.stock) <= num(p.reorder) ? 'bad' : ''}">${num(p.stock)} ${esc(p.unit)}</td>
        <td>${p.active === 'ใช่' ? '<span class="tag green">เปิดขาย</span>' : '<span class="tag">พักขาย</span>'}</td>
        <td style="white-space:nowrap"><button class="btn sm" data-e="${esc(p.code)}" ${ro()}>แก้ไข</button> <button class="btn sm" data-c="${esc(p.code)}">บัตรคุม</button> <button class="btn sm" data-a="${esc(p.code)}" ${ro()}>${p.active === 'ใช่' ? 'พักขาย' : 'เปิดขาย'}</button></td></tr>`).join('') || '<tr><td colspan="9" class="muted">ยังไม่มีสินค้า</td></tr>'}
      </table></div>`;
    $('pq').oninput = e => { prodFilter = e.target.value; const pos = e.target.selectionStart; products(); $('pq').focus(); $('pq').setSelectionRange(pos, pos); };
    $('pAdd').onclick = () => productForm(null);
    $('pQR').onclick = printQR;
    $('pShelf').onclick = printShelf;
    $('content').querySelectorAll('[data-e]').forEach(b => b.onclick = () => productForm(S.products.find(p => p.code === b.dataset.e)));
    $('content').querySelectorAll('[data-c]').forEach(b => b.onclick = () => productCard(b.dataset.c));
    $('content').querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
      const p = S.products.find(x => x.code === b.dataset.a);
      await save('setProductActive', { code: p.code, active: p.active !== 'ใช่' }, 'บันทึกแล้ว');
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
        <div><label class="f">หมวดสินค้า (เลือกหรือพิมพ์ใหม่)</label><input type="text" id="fCat" list="catList" value="${esc(p.category || '')}" placeholder="ขนม / นม / น้ำ / ไข่ …"><datalist id="catList">${S.categories.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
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
        $('fPhoto').onchange = async e => {
          const f = e.target.files[0]; if (!f) return;
          try { photo = await resizeImage(f, 160); $('fPhotoPrev').innerHTML = photoEl(photo, 'avatar'); } catch (er) { alertErr(er); }
        };
        $('fPhotoDel').onclick = () => { photo = ''; $('fPhotoPrev').innerHTML = photoEl('', 'avatar'); };
      },
      preConfirm: () => {
        const name = $('fName').value.trim(), price = $('fPrice').value;
        if (!name) return Swal.showValidationMessage('กรอกชื่อสินค้า');
        if (price === '' || num(price) < 0) return Swal.showValidationMessage('กรอกราคาขาย');
        const ps = num($('fPackSize').value);
        if (ps > 1 && (!$('fPackName').value.trim() || !(num($('fPackPrice').value) > 0))) return Swal.showValidationMessage('หน่วยใหญ่: กรอกชื่อและราคาให้ครบ');
        return {
          code: p.code, name, price: num(price), unit: $('fUnit').value.trim(), category: $('fCat').value.trim() || 'ทั่วไป', group: $('fGroup').value.trim(),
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

  async function pickProducts(title, withQty) {
    const list = S.products.filter(p => p.active === 'ใช่');
    const { isConfirmed, value } = await Swal.fire({
      title, width: 640,
      html: `<div class="toolbar"><button type="button" class="btn sm" id="selAll">เลือกทั้งหมด</button><button type="button" class="btn sm" id="selNone">ไม่เลือก</button></div>
        <div class="tablebox" style="max-height:55vh"><table class="t"><tr><th></th><th>สินค้า</th>${withQty ? '<th class="n">จำนวนดวง</th>' : ''}</tr>
        ${list.map(p => `<tr><td><input type="checkbox" class="pk" value="${esc(p.code)}"></td><td>${esc(p.name)} <span class="small muted">${esc(p.code)}</span></td>
          ${withQty ? `<td class="n"><input type="number" class="pq" data-c="${esc(p.code)}" min="1" value="${Math.max(1, Math.min(60, num(p.stock) || 1))}" style="width:80px"></td>` : ''}</tr>
          ${withQty && p.packSize > 1 ? `<tr><td><input type="checkbox" class="pk" value="${esc(p.code)}.L"></td><td>${esc(p.name)} (${esc(p.packName)})</td><td class="n"><input type="number" class="pq" data-c="${esc(p.code)}.L" min="1" value="5" style="width:80px"></td></tr>` : ''}`).join('')}
        </table></div>`,
      showCancelButton: true, confirmButtonText: 'พิมพ์', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#1565c0',
      didOpen: () => {
        $('selAll').onclick = () => document.querySelectorAll('.pk').forEach(c => { c.checked = true; });
        $('selNone').onclick = () => document.querySelectorAll('.pk').forEach(c => { c.checked = false; });
      },
      preConfirm: () => {
        const picked = [...document.querySelectorAll('.pk:checked')].map(c => {
          const q = document.querySelector(`.pq[data-c="${CSS.escape(c.value)}"]`);
          return { key: c.value, qty: q ? Math.max(1, Math.min(500, num(q.value))) : 1 };
        });
        if (!picked.length) return Swal.showValidationMessage('เลือกสินค้าอย่างน้อย 1 รายการ');
        return picked;
      },
    });
    return isConfirmed ? value : null;
  }

  async function printQR() {
    const picked = await pickProducts('พิมพ์สติกเกอร์ QR สินค้า', true);
    if (!picked) return;
    let html = '';
    picked.forEach(({ key, qty }) => {
      const pack = key.endsWith('.L');
      const p = S.products.find(x => x.code === key.replace(/\.L$/, ''));
      const svg = qrSvg(key, 3);
      for (let i = 0; i < qty; i++) html += `<div class="lb"><div class="q">${svg}</div><div class="n">${esc(p.name)}${pack ? ' (' + esc(p.packName) + ')' : ''}</div><div class="c">${esc(key)}</div></div>`;
    });
    openPrint('สติกเกอร์ QR', `<div class="grid">${html}</div>`,
      `.lb { width: 38mm; height: 34mm; border: 1px dashed #999; padding: 2mm; text-align: center; overflow: hidden; page-break-inside: avoid; }
       .q svg { width: 20mm; height: 20mm; margin: 0 auto; } .n { font-size: 9pt; line-height: 1.1; max-height: 2.3em; overflow: hidden; } .c { font-size: 8pt; color: #444; }`);
  }

  async function printShelf() {
    const picked = await pickProducts('พิมพ์ป้ายราคาชั้นวาง', false);
    if (!picked) return;
    const html = picked.map(({ key }) => {
      const p = S.products.find(x => x.code === key);
      return `<div class="tag"><div class="n">${esc(p.name)}</div><div class="pr">${num(p.price).toLocaleString('th-TH')} <small>บาท/${esc(p.unit)}</small></div>
        ${p.packSize > 1 ? `<div class="pk">${esc(p.packName)}ละ ${num(p.packPrice).toLocaleString('th-TH')} บาท</div>` : ''}</div>`;
    }).join('');
    openPrint('ป้ายราคา', `<div class="grid">${html}</div>`,
      `.tag { width: 63mm; height: 38mm; border: 1px dashed #999; padding: 3mm; display: flex; flex-direction: column; justify-content: center; text-align: center; page-break-inside: avoid; }
       .n { font-size: 15pt; font-weight: 700; line-height: 1.15; } .pr { font-size: 30pt; font-weight: 800; color: #4a148c; } .pr small { font-size: 11pt; font-weight: 400; } .pk { font-size: 11pt; }`);
  }

  /* ---------------- รับสินค้าเข้า ---------------- */
  let recv = [];
  function productPicker(id) {
    return `<input list="${id}List" id="${id}" placeholder="พิมพ์ชื่อหรือรหัสสินค้า แล้วเลือก"><datalist id="${id}List">${S.products.map(p => `<option value="${esc(p.code)} · ${esc(p.name)}">`).join('')}</datalist>`;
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
        <button class="btn green block" id="rSave" style="margin-top:12px" ${recv.length ? '' : 'disabled'}>ตรวจสอบและบันทึก</button></div>`;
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
    recv = [];
    await reload();
    Swal.fire({ icon: 'success', title: 'บันทึกรับเข้า ' + r.count + ' รายการ', text: 'รวม ' + baht(r.total), confirmButtonColor: '#6a1b9a' });
    receive();
  }

  /* ---------------- ตัดสต็อก ---------------- */
  let wo = [];
  function writeoff() {
    if (!can()) { $('content').innerHTML = '<p class="muted">บัญชีนี้ดูข้อมูลได้อย่างเดียว</p>'; return; }
    const total = wo.reduce((a, l) => a + num(l.qty) * num(S.products.find(x => x.code === l.code).avgCost), 0);
    $('content').innerHTML = `<h2 class="page">ตัดสต็อก (สินค้าหมดอายุ / เสียหาย / สูญหาย)</h2>
      <div class="card"><div class="row wrap"><div class="grow" style="min-width:240px">${productPicker('wp')}</div><button class="btn purple" id="wAdd">+ เพิ่มรายการ</button></div>
        <p class="small muted">มูลค่าที่ตัดคิดจากต้นทุนเฉลี่ย และบันทึกเป็นขาดทุน ไม่ลงสมุดเงินสด</p></div>
      <div class="tablebox"><table class="t"><tr><th>สินค้า</th><th class="n">จำนวน *</th><th>เหตุผล *</th><th>รายละเอียด</th><th class="n">มูลค่า</th><th></th></tr>
      ${wo.map((l, i) => { const p = S.products.find(x => x.code === l.code); return `<tr><td><b>${esc(p.name)}</b><div class="small muted">คงเหลือ ${num(p.stock)} ${esc(p.unit)}</div></td>
        <td class="n"><input type="number" min="0" step="any" data-i="${i}" data-k="qty" value="${l.qty}" style="width:80px"></td>
        <td><select data-i="${i}" data-k="reason">${WRITEOFF_REASONS.map(r => `<option ${r === l.reason ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
        <td><input type="text" data-i="${i}" data-k="detail" value="${esc(l.detail)}" placeholder="${l.reason === 'อื่น ๆ' ? 'ต้องระบุ' : 'ไม่บังคับ'}"></td>
        <td class="n">${baht(num(l.qty) * num(p.avgCost))}</td><td><button class="btn sm red" data-x="${i}">ลบ</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">ยังไม่มีรายการ</td></tr>'}
      <tr><td colspan="4" class="n"><b>มูลค่าขาดทุนรวม</b></td><td class="n"><b>${baht(total)}</b></td><td></td></tr></table></div>
      <button class="btn green block" id="wSave" style="margin-top:12px" ${wo.length ? '' : 'disabled'}>บันทึกตัดสต็อก</button>`;
    $('wAdd').onclick = () => {
      const code = codeFromPicker($('wp').value);
      if (!S.products.some(x => x.code === code)) return toast('เลือกสินค้าจากรายการ', 'warning');
      wo.push({ code, qty: '', reason: 'หมดอายุ', detail: '' });
      writeoff();
    };
    $('content').querySelectorAll('[data-i]').forEach(inp => inp.onchange = () => { wo[inp.dataset.i][inp.dataset.k] = inp.value; writeoff(); });
    $('content').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { wo.splice(b.dataset.x, 1); writeoff(); });
    $('wSave').onclick = async () => {
      if (wo.some(l => !(num(l.qty) > 0))) return toast('กรอกจำนวนทุกรายการ', 'warning');
      if (wo.some(l => l.reason === 'อื่น ๆ' && !l.detail.trim())) return toast('เหตุผล "อื่น ๆ" ต้องระบุรายละเอียด', 'warning');
      const over = wo.find(l => num(l.qty) > num(S.products.find(x => x.code === l.code).stock));
      const c = await Swal.fire({ icon: 'warning', title: 'ยืนยันตัดสต็อก?', text: (over ? 'มีรายการที่ตัดมากกว่าคงเหลือในระบบ · ' : '') + 'มูลค่าขาดทุน ' + baht(total), showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c62828' });
      if (!c.isConfirmed) return;
      const r = await save('writeOff', { lines: wo.map(l => ({ code: l.code, qty: num(l.qty), reason: l.reason + (l.detail.trim() ? ': ' + l.detail.trim() : '') })) });
      wo = []; await reload();
      Swal.fire({ icon: 'success', title: 'ตัดสต็อก ' + r.count + ' รายการ', text: 'ขาดทุน ' + baht(r.lossValue), confirmButtonColor: '#6a1b9a' });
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
        <span class="muted small">${list.length} คน</span>
      </div>
      <div class="tablebox"><table class="t"><tr><th></th><th>เลขที่สมาชิก</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>เลขที่</th><th>สถานะ</th><th></th></tr>
      ${list.map(m => `<tr><td>${m.photo ? `<img class="thumb" src="${m.photo}">` : '<div class="thumb">👤</div>'}</td><td>${esc(m.id)}</td><td>${esc(m.name)}</td><td>${esc(m.class)}</td><td>${esc(m.no)}</td>
        <td>${(m.status || 'ปกติ') === 'ปกติ' ? '<span class="tag green">ปกติ</span>' : `<span class="tag">${esc(m.status)}</span>`}</td>
        <td><button class="btn sm" data-e="${esc(m.id)}" ${ro()}>แก้ไข</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">ยังไม่มีสมาชิก</td></tr>'}</table></div>`;
    $('mq').oninput = e => { memFilter = e.target.value; const pos = e.target.selectionStart; members(); $('mq').focus(); $('mq').setSelectionRange(pos, pos); };
    $('ms').onchange = e => { memStatus = e.target.value; members(); };
    $('mAdd').onclick = () => memberForm(null);
    $('mImp').onclick = importMembers;
    $('mBook').onclick = () => printMembers('book', list);
    $('mCard').onclick = () => printMembers('card', list);
    $('content').querySelectorAll('[data-e]').forEach(b => b.onclick = () => memberForm(S.members.find(m => m.id === b.dataset.e)));
  }

  async function memberForm(m) {
    const isNew = !m;
    m = m || { status: 'ปกติ' };
    let photo;
    const { isConfirmed, value } = await Swal.fire({
      title: isNew ? 'เพิ่มสมาชิก' : 'แก้ไขสมาชิก ' + m.id, width: 600,
      html: `<div class="formgrid">
        <div class="full" style="display:flex;gap:10px;align-items:center"><span id="mPrev">${m.photo ? `<img class="avatar" src="${m.photo}">` : '<div class="avatar">👤</div>'}</span>
          <label class="btn sm">📷 ถ่าย/เลือกรูป<input type="file" id="mPhoto" accept="image/*" capture="user" hidden></label><button type="button" class="btn sm red" id="mPhotoDel">ลบรูป</button></div>
        <div><label class="f">เลขที่สมาชิก *</label><input type="text" id="mId" inputmode="numeric" value="${esc(m.id || '')}"></div>
        <div><label class="f">ชั้น</label><input type="text" id="mClass" value="${esc(m.class || '')}" placeholder="ป.5"></div>
        <div class="full"><label class="f">ชื่อ-สกุล *</label><input type="text" id="mName" value="${esc(m.name || '')}" placeholder="เด็กชาย..."></div>
        <div><label class="f">เลขที่ในห้อง</label><input type="text" id="mNo" value="${esc(m.no || '')}"></div>
        <div><label class="f">สถานะ</label><select id="mStatus">${S.memberStatuses.map(s => `<option ${s === (m.status || 'ปกติ') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="full"><label class="f">หมายเหตุ</label><input type="text" id="mNote" value="${esc(m.note || '')}"></div>
        <p class="full small muted">การจ่ายคืนหุ้น/ปันผลตอนจบการศึกษาจะมาในชุดที่ 2 · ใช้รูปนักเรียนเมื่อผู้ปกครองยินยอมแล้ว</p></div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
      didOpen: () => {
        $('mPhoto').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { photo = await resizeImage(f, 160); $('mPrev').innerHTML = `<img class="avatar" src="${photo}">`; } catch (er) { alertErr(er); } };
        $('mPhotoDel').onclick = () => { photo = ''; $('mPrev').innerHTML = '<div class="avatar">👤</div>'; };
      },
      preConfirm: () => {
        const id = $('mId').value.trim(), name = $('mName').value.trim();
        if (!id || !name) return Swal.showValidationMessage('กรอกเลขที่สมาชิกและชื่อ');
        return { originalId: m.id, id, name, class: $('mClass').value.trim(), no: $('mNo').value.trim(), status: $('mStatus').value, note: $('mNote').value.trim(), photo };
      },
    });
    if (!isConfirmed) return;
    await save('saveMember', { member: value }, 'บันทึกสมาชิกแล้ว');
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

  async function importMembers() {
    const { isConfirmed, value } = await Swal.fire({
      title: 'นำเข้ารายชื่อสมาชิก', width: 680,
      html: `<p class="small" style="text-align:left">วางรายชื่อ 1 คนต่อบรรทัด ใช้ได้ 2 แบบ<br>• จาก Excel: <code>เลขที่สมาชิก [แท็บ] ชื่อ-สกุล [แท็บ] ชั้น [แท็บ] เลขที่</code><br>• จาก Word: <code>1043 เด็กชายธีรวัฒน์ ยานิตย์ (ป.5)</code><br>เลขที่สมาชิกที่มีอยู่แล้วจะถูกอัปเดตชื่อและชั้น</p>
        <textarea id="impText" rows="10" placeholder="1043\tเด็กชาย...\tป.5"></textarea><div id="impPrev" class="small muted" style="text-align:left;margin-top:6px"></div>`,
      showCancelButton: true, confirmButtonText: 'นำเข้า', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#2e7d32',
      didOpen: () => { $('impText').oninput = () => { const r = parseMembers($('impText').value); $('impPrev').innerHTML = `อ่านได้ ${r.length} คน` + (r[0] ? ` · ตัวอย่าง: ${esc(r[0].id)} / ${esc(r[0].name)} / ${esc(r[0].class)}` : ''); }; },
      preConfirm: () => { const r = parseMembers($('impText').value); if (!r.length) return Swal.showValidationMessage('ยังอ่านรายชื่อไม่ได้'); return r; },
    });
    if (!isConfirmed) return;
    const r = await save('importMembers', { rows: value });
    await reload(); members();
    Swal.fire({ icon: 'success', title: 'นำเข้าแล้ว', text: `เพิ่มใหม่ ${r.added} คน · อัปเดต ${r.updated} คน`, confirmButtonColor: '#6a1b9a' });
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
      $('content').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { const id = officers[b.dataset.x].memberId; officers.splice(b.dataset.x, 1); Object.keys(roster).forEach(k => { roster[k] = roster[k].filter(x => x !== id); }); draw(); });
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
  function settings() {
    const st = S.settings;
    const field = (k, label, ph) => `<div><label class="f">${label}</label><input type="text" id="s_${k}" value="${esc(st[k] || '')}" placeholder="${ph || ''}" ${ro()}></div>`;
    $('content').innerHTML = `<h2 class="page">ตั้งค่า</h2>
      <div class="card"><h2>ข้อมูลสหกรณ์</h2><div class="formgrid">
        ${field('schoolName', 'ชื่อโรงเรียน')}${field('coopName', 'ชื่อกลุ่มกิจกรรม')}
        ${field('teacherName', 'ครูผู้ดูแลสหกรณ์ (ลงนามในเอกสาร)')}${field('directorName', 'ผู้อำนวยการ')}
        ${field('sharePrice', 'ราคาหุ้นละ (บาท)', 'เช่น 10')}<div></div>
        ${field('yearStart', 'วันเปิดปีการศึกษา (เดือน-วัน)', '05-16')}${field('yearEnd', 'วันปิดปีการศึกษา (เดือน-วัน)', '03-31')}
      </div><button class="btn green" id="stSave" style="margin-top:12px" ${ro()}>บันทึก</button></div>
      <div class="card"><h2>เครื่องหน้าร้าน</h2>
        <button class="btn purple" id="dvAdd" ${ro()}>+ ลงทะเบียนมือถือหน้าร้าน (สร้าง QR)</button>
        <table class="t" style="margin-top:10px"><tr><th>ชื่อเครื่อง</th><th>ลงทะเบียนเมื่อ</th><th>ใช้ล่าสุด</th><th>สถานะ</th><th></th></tr>
        ${S.devices.map(d => `<tr><td>${esc(d.name)}</td><td>${esc(d.createdAt)}</td><td>${esc(d.lastSeen)}</td><td>${d.active === 'ใช่' ? '<span class="tag green">ใช้งาน</span>' : '<span class="tag red">ยกเลิกแล้ว</span>'}</td>
          <td>${d.active === 'ใช่' && can() ? `<button class="btn sm red" data-rv="${esc(d.id)}">ยกเลิกเครื่อง</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ยังไม่มีเครื่อง</td></tr>'}</table></div>
      ${S.me.role === 'owner' ? `<div class="card"><h2>ผู้เข้าหน้าครู (Gmail)</h2>
        <div class="row wrap"><input type="email" id="adEmail" placeholder="อีเมล Gmail" style="max-width:260px"><input type="text" id="adName" placeholder="ชื่อ" style="max-width:200px">
          <select id="adRole" style="max-width:200px"><option value="admin">แอดมิน (แก้ไขได้)</option><option value="viewer">ดูอย่างเดียว</option></select><button class="btn purple" id="adAdd">+ เพิ่ม</button></div>
        <table class="t" style="margin-top:10px"><tr><th>อีเมล</th><th>ชื่อ</th><th>สิทธิ์</th><th></th></tr>
        ${S.admins.map(a => `<tr><td>${esc(a.email)}</td><td>${esc(a.name)}</td><td>${a.role === 'owner' ? 'แอดมินหลัก' : a.role === 'viewer' ? 'ดูอย่างเดียว' : 'แอดมิน'}</td>
          <td>${a.role === 'owner' ? '' : `<button class="btn sm red" data-ad="${esc(a.email)}">ลบ</button>`}</td></tr>`).join('')}</table></div>` : ''}`;
    $('stSave').onclick = async () => {
      const v = {};
      ['schoolName', 'coopName', 'teacherName', 'directorName', 'sharePrice', 'yearStart', 'yearEnd'].forEach(k => { v[k] = $('s_' + k).value.trim(); });
      if (v.sharePrice && !(num(v.sharePrice) > 0)) return toast('ราคาหุ้นต้องเป็นตัวเลข', 'warning');
      if (![v.yearStart, v.yearEnd].every(x => /^\d{2}-\d{2}$/.test(x))) return toast('วันเปิด/ปิดปีการศึกษาใช้รูปแบบ เดือน-วัน เช่น 05-16', 'warning');
      await save('saveSettings', { settings: v }, 'บันทึกแล้ว');
      await reload(); settings();
    };
    $('dvAdd').onclick = pairDevice;
    $('content').querySelectorAll('[data-rv]').forEach(b => b.onclick = async () => {
      const c = await Swal.fire({ icon: 'warning', title: 'ยกเลิกเครื่องนี้?', text: 'เครื่องนี้จะใช้ขายไม่ได้ทันที ต้องลงทะเบียนใหม่ถ้าจะใช้อีก', showCancelButton: true, confirmButtonText: 'ยกเลิกเครื่อง', cancelButtonText: 'ไม่', confirmButtonColor: '#c62828' });
      if (!c.isConfirmed) return;
      await save('revokeDevice', { id: b.dataset.rv }, 'ยกเลิกแล้ว');
      await reload(); settings();
    });
    if ($('adAdd')) {
      $('adAdd').onclick = async () => { await save('saveAdmin', { email: $('adEmail').value, name: $('adName').value, role: $('adRole').value }, 'เพิ่มแล้ว'); await reload(); settings(); };
      $('content').querySelectorAll('[data-ad]').forEach(b => b.onclick = async () => {
        const c = await Swal.fire({ title: 'ลบสิทธิ์ ' + b.dataset.ad + '?', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ไม่', confirmButtonColor: '#c62828' });
        if (!c.isConfirmed) return;
        await save('removeAdmin', { email: b.dataset.ad }, 'ลบแล้ว'); await reload(); settings();
      });
    }
  }

  /* ---------------- ล้างข้อมูล (แอดมินหลัก) ---------------- */
  function wipe() {
    if (S.me.role !== 'owner') { $('content').innerHTML = '<p class="muted">เฉพาะแอดมินหลักเท่านั้น</p>'; return; }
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
        <p class="small muted" style="margin:8px 0 0">ล้างข้อมูลทดลอง = ลบบิลขาย รับเข้า/ตัดสต็อก วันขาย ทุกวัน และตั้งสต็อกสินค้าเป็น 0 (เก็บรายชื่อสินค้าและสมาชิกไว้)</p></div>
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
        ${chk('wOfficers', 'เจ้าหน้าที่สหกรณ์และตารางเวร', 'ลบรายชื่อเจ้าหน้าที่และเวรรายวัน')}</div>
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
      ['wSales', 'wMoves', 'wDays', 'wMembers', 'wOfficers'].forEach(id => { $(id).checked = !!o[id]; });
      document.querySelector(`input[name="wProd"][value="${o.prod || 'keep'}"]`).checked = true;
    };
    $('pzTest').onclick = () => { setRange('', ''); setAll({ wSales: 1, wMoves: 1, wDays: 1, prod: 'reset' }); };
    $('pzAll').onclick = () => { setRange('', ''); setAll({ wSales: 1, wMoves: 1, wDays: 1, wMembers: 1, wOfficers: 1, prod: 'delete' }); };
    $('pzClear').onclick = () => { setRange(today, today); setAll({}); };
    setRange(today, today);

    $('wGo').onclick = async () => {
      const req = {
        from: $('wFrom').value, to: $('wTo').value,
        targets: {
          sales: $('wSales').checked, moves: $('wMoves').checked, days: $('wDays').checked,
          products: document.querySelector('input[name="wProd"]:checked').value,
          members: $('wMembers').checked, officers: $('wOfficers').checked,
        },
      };
      if (req.from && req.to && req.from > req.to) return toast('วันเริ่มต้องไม่หลังวันสิ้นสุด', 'warning');
      const t = req.targets;
      if (!t.sales && !t.moves && !t.days && t.products === 'keep' && !t.members && !t.officers) return toast('ยังไม่ได้เลือกข้อมูลที่จะล้าง', 'warning');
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
      const total = c.sales + c.moves + c.days + c.products + c.members + c.officers + c.roster;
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
