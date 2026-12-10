/* รายงานและเอกสารพิมพ์ (PDF / Word / Excel) ตามแบบฟอร์มของสหกรณ์ */
(function () {
  'use strict';
  const { esc, num, ymd, sortMembers, alertErr } = Coop;
  const $ = id => document.getElementById(id);
  const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const MONTHS_S = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const be = y => Number(y) + 543;
  const dParts = s => ({ y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)), d: Number(s.slice(8, 10)) });
  const longDate = s => { const p = dParts(s); return `วันที่ ${p.d} เดือน ${MONTHS[p.m - 1]} พ.ศ. ${be(p.y)}`; };
  const shortDate = s => { const p = dParts(s); return `${p.d} ${MONTHS_S[p.m - 1]} ${String(be(p.y)).slice(2)}`; };
  const addDays = (s, n) => { const t = new Date(s + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const money = v => (num(v) ? num(v).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
  const int = v => (num(v) ? num(v).toLocaleString('th-TH', { maximumFractionDigits: 2 }) : '');
  const splitBaht = v => { v = Math.round(num(v) * 100); if (!v) return ['', '']; return [Math.floor(v / 100).toLocaleString('th-TH'), String(v % 100).padStart(2, '0')]; };
  const CS_ROWS = 32, SUM_ROWS = 36;
  const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out.length ? out : [[]]; };

  const DOC_CSS = `
    .doc { font-family: "TH Sarabun New", "Sarabun", "Leelawadee UI", sans-serif; color: #000; font-size: 15pt; line-height: 1.15; }
    .doc h1 { font-size: 19pt; text-align: center; margin: 0 0 2pt; font-weight: bold; }
    .doc .c { text-align: center; } .doc .r { text-align: right; } .doc .b { font-weight: bold; }
    .doc table.g { border-collapse: collapse; width: 100%; }
    .doc table.g th, .doc table.g td { border: 1px solid #000; padding: 0 4pt; font-size: 14pt; height: 19pt; vertical-align: middle; }
    .doc table.g th { font-weight: bold; text-align: center; background: #f3eef8; }
    .doc table.g td.n { text-align: right; white-space: nowrap; }
    .doc table.g td.sep, .doc table.g th.sep { border-left: 3px double #000; }
    .doc table.g.cs th, .doc table.g.cs td { font-size: 13pt; height: 16pt; padding: 0 3pt; line-height: 1.05; }
    .doc table.g.cs td.sm { font-size: 11pt; }
    .doc table.g.cs td.it { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 0; }
    .doc table.g.small th, .doc table.g.small td { font-size: 11pt; height: 15pt; padding: 0 2pt; }
    .doc table.sig { width: 100%; margin-top: 14pt; border: 0; border-collapse: collapse; table-layout: fixed; }
    .doc table.sig > tbody > tr > td, .doc table.sig > tr > td { border: 0; padding: 0 9pt; vertical-align: top; }
    .doc table.sl { width: 100%; border-collapse: collapse; }
    .doc table.sl td { border: 0; font-size: 14pt; padding: 0; white-space: nowrap; }
    .doc table.sl td.k { width: 1%; padding: 0 3pt 0 0; vertical-align: bottom; }
    .doc table.sl td.k2 { width: 1%; padding: 0 0 0 3pt; vertical-align: bottom; }
    .doc table.sl td.d { border-bottom: 1px dotted #000; height: 28pt; vertical-align: bottom; text-align: center; }
    .doc table.sl td.d.nm { height: 22pt; white-space: normal; font-size: 13pt; line-height: 1.1; }
    .doc table.sl td.rl { text-align: center; padding-top: 3pt; }
    .doc .note { font-size: 12pt; color: #444; margin-top: 4pt; }
    .doc .page { page-break-after: always; margin-bottom: 18pt; }
    .doc .page:last-child { page-break-after: auto; }`;

  // เหรัญญิกมีคนเดียว: ถ้าวันนั้นไม่ได้ระบุ ใช้ชื่อจากตำแหน่งเหรัญญิกในหน้าเจ้าหน้าที่
  const treasurerName = () => {
    const o = ((S && S.officers) || []).find(x => /เหรัญญิก/.test(x.position || ''));
    if (!o) return '';
    const m = ((S && S.members) || []).find(x => String(x.id) === String(o.memberId));
    return (m && m.name) || o.name || '';
  };
  // ช่องลงชื่อ: เส้นยาวเต็มช่อง เซ็นชื่อ-นามสกุลได้ครบ (เส้นจุดเป็นเส้นขอบตาราง ใช้ได้ทั้งพิมพ์และ Word)
  const sigBlock = list => `<table class="sig"><tr>${list.map(([name, role]) => `<td><table class="sl">
    <tr><td class="k">ลงชื่อ</td><td class="d" colspan="2"></td></tr>
    <tr><td class="k">(</td><td class="d nm">${name ? esc(name) : ''}</td><td class="k2">)</td></tr>
    <tr><td colspan="3" class="rl">${esc(role)}</td></tr></table></td>`).join('')}</tr></table>`;
  const head = (st, title, sub) => `<div class="c">${esc(st.coopName || 'กลุ่มกิจกรรมสหกรณ์')}<br>โรงเรียน${esc(String(st.schoolName || '').replace(/^โรงเรียน/, ''))}</div><h1>${esc(title)}</h1>${sub ? `<div class="c">${sub}</div>` : ''}`;

  let S, call, state = { type: 'cashsale' };

  const TYPES = [
    { id: 'cashsale', icon: '🧾', title: 'ใบขายสดประจำวัน', desc: 'ขายอะไร ให้ใคร กี่บาท ทุกรายการของวัน', pick: 'day' },
    { id: 'summary', icon: '📋', title: 'ใบสรุปการขายสินค้า', desc: 'แต่ละสินค้าขายได้กี่ชิ้น กี่บาท', pick: 'day' },
    { id: 'income', icon: '💰', title: 'สรุปรับ–จ่าย', desc: 'รายวัน รายสัปดาห์ รายเดือน รายปี', pick: 'period' },
    { id: 'matrix', icon: '📅', title: 'ตารางยอดซื้อสมาชิกรายเดือน', desc: 'สมาชิกแต่ละคน ซื้อวันไหน กี่บาท', pick: 'month' },
    { id: 'ledger', icon: '📒', title: 'บัญชีย่อยสะสมยอดซื้อของสมาชิก', desc: 'ยกมา · รายวัน · ยกไป', pick: 'month' },
    { id: 'stock', icon: '📦', title: 'บัญชีคุมสินค้ารายหน่วย', desc: 'รับ · จ่าย · คงเหลือ ของสินค้าแต่ละตัว', pick: 'monthProduct' },
    { id: 'register', icon: '🏦', title: 'ทะเบียนหุ้นและเงินออม', desc: 'หุ้น เงินออม ปันผลค้างจ่าย ของสมาชิกทุกคน', pick: 'none', own: true },
    { id: 'dividend', icon: '🎁', title: 'ตารางปันผลประจำปี', desc: 'สมาชิกแต่ละคนได้ปันผลกี่บาท', pick: 'divyear', own: true },
  ];

  function render(container, s, callFn) {
    S = s; call = callFn;
    const today = ymd();
    state = Object.assign({ date: today, month: today.slice(0, 7), period: 'day', product: '' }, state);
    const t = TYPES.find(x => x.id === state.type);
    container.innerHTML = `<h2 class="page">รายงาน / พิมพ์เอกสาร</h2>
      <div class="rtypes">${TYPES.map(x => `<button class="rtype ${x.id === state.type ? 'on' : ''}" data-r="${x.id}"><span class="ri">${x.icon}</span><b>${x.title}</b><small>${x.desc}</small></button>`).join('')}</div>
      <div class="card rctl">
        ${t.pick === 'day' ? `<label>วันที่ <input type="date" id="rDate" value="${state.date}"></label>` : ''}
        ${t.pick === 'period' ? `<div class="seg">${[['day', 'รายวัน'], ['week', 'รายสัปดาห์'], ['month', 'รายเดือน'], ['year', 'รายปี']].map(([k, l]) => `<button class="${state.period === k ? 'on' : ''}" data-p="${k}">${l}</button>`).join('')}</div>
          ${state.period === 'month' ? `<label>เดือน <input type="month" id="rMonth" value="${state.month}"></label>` : state.period === 'year' ? `<label>ปี พ.ศ. <input type="number" id="rYear" value="${be(state.date.slice(0, 4))}" style="width:110px"></label>` : `<label>${state.period === 'week' ? 'วันใดก็ได้ในสัปดาห์' : 'วันที่'} <input type="date" id="rDate" value="${state.date}"></label>`}` : ''}
        ${t.pick === 'month' || t.pick === 'monthProduct' ? `<label>เดือน <input type="month" id="rMonth" value="${state.month}"></label>` : ''}
        ${t.pick === 'divyear' ? `<label>ปีบัญชี <select id="rDiv">${(S.dividends || []).map(d => `<option value="${esc(d.year)}" ${String(d.year) === state.divYear ? 'selected' : ''}>${esc(d.year)} (${d.rate}%)</option>`).join('') || '<option value="">ยังไม่ได้คิดปันผล</option>'}</select></label>` : ''}
        ${t.pick === 'none' ? '<span class="muted">ยอด ณ ปัจจุบัน</span>' : ''}
        ${t.pick === 'monthProduct' ? `<label>สินค้า <select id="rProd"><option value="">ทุกสินค้าที่มีความเคลื่อนไหว</option>${S.products.map(p => `<option value="${esc(p.code)}" ${p.code === state.product ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
        <button class="btn purple" id="rShow">👁️ แสดงตัวอย่าง</button>
      </div>
      <div id="rOut"></div>`;
    container.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { state.type = b.dataset.r; render(container, S, call); });
    container.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { readCtl(); state.period = b.dataset.p; render(container, S, call); });
    $('rShow').onclick = () => { readCtl(); show(); };
  }

  function readCtl() {
    if ($('rDate')) state.date = $('rDate').value || state.date;
    if ($('rMonth')) state.month = $('rMonth').value || state.month;
    if ($('rYear')) state.date = (Number($('rYear').value) - 543) + state.date.slice(4);
    if ($('rProd')) state.product = $('rProd').value;
    if ($('rDiv')) state.divYear = $('rDiv').value;
  }

  function range() {
    const t = TYPES.find(x => x.id === state.type);
    if (t.pick === 'day') return [state.date, state.date];
    if (t.pick === 'month' || t.pick === 'monthProduct') { const [y, m] = state.month.split('-').map(Number); return [state.month + '-01', state.month + '-' + String(daysIn(y, m)).padStart(2, '0')]; }
    if (state.period === 'day') return [state.date, state.date];
    if (state.period === 'week') { const w = new Date(state.date + 'T00:00:00Z').getUTCDay() || 7; const mon = addDays(state.date, 1 - w); return [mon, addDays(mon, 6)]; }
    if (state.period === 'month') { const [y, m] = state.month.split('-').map(Number); return [state.month + '-01', state.month + '-' + String(daysIn(y, m)).padStart(2, '0')]; }
    const y = state.date.slice(0, 4); return [y + '-01-01', y + '-12-31'];
  }

  async function show() {
    const out = $('rOut');
    out.innerHTML = '<div class="card muted">กำลังสร้างเอกสาร…</div>';
    try {
      const tt = TYPES.find(x => x.id === state.type);
      let doc;
      if (tt.own) doc = await BUILD[state.type]();
      else {
      const [from, to] = range();
      const R = await call('reportData', { from, to });
      R.salesObj = R.sales.map(a => ({ billId: a[0], date: a[1], time: a[2], custType: a[3], memberId: a[4], memberName: a[5], code: a[6], name: a[7], unit: a[8], qty: a[9], baseQty: a[10], price: a[11], amount: a[12], cost: a[13], profit: a[14], category: a[15], group: a[16] }));
      R.movesObj = R.moves.map(a => ({ date: a[0], type: a[1], code: a[2], name: a[3], qty: a[4], unitCost: a[5], total: a[6], reason: a[7], price: a[8] || 0 }));
      doc = BUILD[state.type](R);
      }
      out.innerHTML = `<div class="rbar"><b>${esc(doc.title)}</b><span class="grow"></span>
          <button class="btn green" id="xPdf">🖨️ พิมพ์ / บันทึก PDF</button>
          <button class="btn blue" id="xWord">📝 ดาวน์โหลด Word</button>
          ${doc.xls ? '<button class="btn yellow" id="xXls">📊 ดาวน์โหลด Excel</button>' : ''}</div>
        <div class="paper ${doc.landscape ? 'land' : ''}"><style>${DOC_CSS}</style><div class="doc">${doc.html}</div></div>
        ${doc.empty ? '<p class="muted">ไม่มีข้อมูลในช่วงที่เลือก (เอกสารว่างไว้ให้กรอกมือได้)</p>' : ''}`;
      $('xPdf').onclick = () => printDoc(doc);
      $('xWord').onclick = () => wordDoc(doc);
      if ($('xXls')) $('xXls').onclick = () => excelDoc(doc);
    } catch (e) { out.innerHTML = ''; alertErr(e); }
  }

  /* ---------------- เอกสารแต่ละแบบ ---------------- */
  const BUILD = {
    async register() {
      const F = await call('finInit');
      const st = S.settings;
      const rows = sortMembers(F.rows.filter(r => r.shares || r.savings || r.dividend || r.status === 'ปกติ'));
      const t = { shares: 0, shareValue: 0, savings: 0, dividend: 0 };
      const body = rows.map((r, i) => { Object.keys(t).forEach(k => { t[k] += num(r[k]); });
        return `<tr><td class="c">${i + 1}</td><td class="c">${esc(r.id)}</td><td>${esc(r.name)}</td><td class="c">${esc(r.class || '')}</td><td class="n">${int(r.shares)}</td><td class="n">${money(r.shareValue)}</td><td class="n">${money(r.savings)}</td><td class="n">${money(r.dividend)}</td><td class="c">${r.status === 'ปกติ' ? '' : esc(r.status)}</td></tr>`; }).join('');
      const html = `<div class="page">${head(st, 'ทะเบียนหุ้นและเงินออมของสมาชิก', longDate(ymd()) + (F.sharePrice ? ` · ราคาหุ้นละ ${money(F.sharePrice)} บาท` : ''))}
        <table class="g small"><tr><th>ที่</th><th>เลขที่สมาชิก</th><th>ชื่อ–สกุล</th><th>ชั้น</th><th>จำนวนหุ้น</th><th>มูลค่าหุ้น (บาท)</th><th>เงินออม (บาท)</th><th>ปันผลค้างจ่าย</th><th>หมายเหตุ</th></tr>${body}
        <tr><td colspan="4" class="b c">รวม</td><td class="n b">${int(t.shares)}</td><td class="n b">${money(t.shareValue)}</td><td class="n b">${money(t.savings)}</td><td class="n b">${money(t.dividend)}</td><td></td></tr></table>
        ${sigBlock([['', 'เหรัญญิก'], [st.teacherName, 'ครูผู้ดูแลสหกรณ์'], [st.directorName, 'ผู้อำนวยการโรงเรียน']])}</div>`;
      return { title: 'ทะเบียนหุ้นและเงินออม ' + shortDate(ymd()), html, empty: !rows.length, file: 'ทะเบียนหุ้นเงินออม_' + ymd(), xls: html };
    },
    async dividend() {
      const dv = (S.dividends || []).find(d => String(d.year) === (state.divYear || String((S.dividends[0] || {}).year)));
      if (!dv) throw new Error('ยังไม่ได้คิดปันผล ไปที่เมนู หุ้นและเงินออม > ปันผล');
      const P = await call('divPreview', { year: dv.year, rate: dv.rate, cutoff: dv.cutoff });
      const st = S.settings;
      const lines = sortMembers(P.lines.map(l => Object.assign({ id: l.memberId }, l)));
      const body = lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td class="c">${esc(l.memberId)}</td><td>${esc(l.name)}</td><td class="c">${esc(l.class || '')}</td><td class="n">${int(l.shares)}</td><td class="n">${money(l.value)}</td><td class="n b">${int(l.amount) || '0'}</td><td></td></tr>`).join('');
      const html = `<div class="page">${head(st, 'ตารางการจ่ายเงินปันผลตามหุ้น ปีบัญชี ' + dv.year, `อัตราร้อยละ ${dv.rate} ของมูลค่าหุ้น ณ ${longDate(dv.cutoff).replace('วันที่ ', 'วันที่ ')} · ปัดเศษสตางค์ทิ้ง`)}
        <table class="g small"><tr><th>ที่</th><th>เลขที่สมาชิก</th><th>ชื่อ–สกุล</th><th>ชั้น</th><th>จำนวนหุ้น</th><th>มูลค่าหุ้น (บาท)</th><th>ปันผล (บาท)</th><th>ลายมือชื่อผู้รับ</th></tr>${body}
        <tr><td colspan="4" class="b c">รวม</td><td class="n b">${int(P.totalShares)}</td><td class="n b">${money(P.totalValue)}</td><td class="n b">${int(P.total)}</td><td></td></tr></table>
        <div class="note">ปันผลสะสมเป็นยอดค้างจ่าย และจ่ายเป็นเงินสดเมื่อสมาชิกจบชั้น ป.6 หรือย้ายโรงเรียน</div>
        ${sigBlock([['', 'เหรัญญิก'], [st.teacherName, 'ครูผู้ดูแลสหกรณ์'], [st.directorName, 'ผู้อำนวยการโรงเรียน']])}</div>`;
      return { title: 'ตารางปันผล ปี ' + dv.year, html, empty: !lines.length, file: 'ปันผล_' + dv.year, xls: html };
    },
    cashsale(R) {
      const st = R.settings, d = R.from;
      const day = R.days.find(x => x.date === d) || {};
      const lines = R.salesObj.slice().sort((a, b) => (a.time < b.time ? -1 : 1)).map(s => ({
        id: s.custType === 'สมาชิก' ? s.memberId : s.custType === 'ทั่วไป' && s.memberName && s.memberName !== 'ทั่วไป' ? s.memberName : ({ 'ครู': 'ครู', 'อาหารกลางวัน': 'อ.กลางวัน' }[s.custType] || Coop.custLabel(s.custType)), item: s.name + (s.unit ? ` (${s.unit})` : ''), qty: s.qty, amt: s.amount,
      }));
      const N = CS_ROWS;   // แถวต่อฝั่ง (2 ฝั่งต่อแผ่น) ให้เต็มหน้า A4 พอดี
      const pages = chunk(lines, N * 2);
      const total = lines.reduce((a, l) => a + num(l.amt), 0);
      const cell = (l, sep) => { const c0 = (sep ? 'c sep' : 'c') + ' it' + (l && !/^\d+$/.test(String(l.id)) ? ' sm' : ''); if (!l) return `<td class="${c0}"></td><td></td><td></td><td></td><td></td>`; const [b, s] = splitBaht(l.amt); return `<td class="${c0}">${esc(l.id)}</td><td class="it">${esc(l.item)}</td><td class="c">${int(l.qty)}</td><td class="n">${b}</td><td class="c">${s}</td>`; };
      const html = pages.map((pg, pi) => {
        let rows = '';
        for (let i = 0; i < N; i++) rows += `<tr>${cell(pg[i])}${cell(pg[i + N], true)}</tr>`;
        const pageSum = pg.reduce((a, l) => a + num(l.amt), 0);
        const last = pi === pages.length - 1;
        const [tb, ts] = splitBaht(last ? total : pageSum);
        return `<div class="page">${head(st, 'ใบขายสดประจำวัน')}<div class="r">${longDate(d)}${pages.length > 1 ? ` · แผ่นที่ ${pi + 1}/${pages.length}` : ''}</div>
          <table class="g cs"><colgroup><col style="width:9%"><col style="width:25%"><col style="width:6%"><col style="width:6.5%"><col style="width:3.5%"><col style="width:9%"><col style="width:25%"><col style="width:6%"><col style="width:6.5%"><col style="width:3.5%"></colgroup>
          <tr><th rowspan="2">เลขที่<br>สมาชิก</th><th rowspan="2">รายการ</th><th rowspan="2" style="font-size:11pt;white-space:nowrap">จำนวน</th><th colspan="2">จำนวนเงิน</th><th rowspan="2" class="sep">เลขที่<br>สมาชิก</th><th rowspan="2">รายการ</th><th rowspan="2" style="font-size:11pt;white-space:nowrap">จำนวน</th><th colspan="2">จำนวนเงิน</th></tr>
          <tr><th>บาท</th><th>สต.</th><th>บาท</th><th>สต.</th></tr>${rows}
          <tr><td colspan="7" style="border:0"></td><td class="b c" style="white-space:nowrap">${last ? 'รวม' : 'รวมแผ่น'}</td><td class="n b">${tb}</td><td class="c b">${ts}</td></tr></table>
          ${last ? sigBlock([[day.treasurer || treasurerName(), 'ผู้รับเงิน (เหรัญญิก)'], [day.sender, 'ผู้ส่งเงิน (กรรมการขายสินค้า)'], [day.teacher || st.teacherName, 'ครูผู้ดูแลสหกรณ์']]) : ''}</div>`;
      }).join('');
      return { title: 'ใบขายสดประจำวัน ' + shortDate(d), html, empty: !lines.length, file: 'ใบขายสด_' + d };
    },

    summary(R) {
      const st = R.settings, d = R.from;
      const day = R.days.find(x => x.date === d) || {};
      const g = {};
      R.salesObj.forEach(s => {
        const label = s.group || s.name, key = label + '|' + s.price + '|' + s.unit;
        const r = g[key] || (g[key] = { label, unit: s.unit, price: s.price, qty: 0, amt: 0 });
        r.qty += num(s.qty); r.amt += num(s.amount);
      });
      let rows = Object.values(g).sort((a, b) => a.label.localeCompare(b.label, 'th') || a.price - b.price);
      const units = {};
      rows.forEach(r => { (units[r.label] = units[r.label] || new Set()).add(r.unit); });
      rows = rows.map(r => Object.assign(r, { text: r.label + (units[r.label].size > 1 && r.unit ? '/' + r.unit : '') }));
      const total = rows.reduce((a, r) => a + r.amt, 0);
      const N = SUM_ROWS, pages = chunk(rows, N * 2);
      const cell = (r, i, sep) => { const c0 = sep ? 'c sep' : 'c'; return r ? `<td class="${c0}">${i}</td><td class="it">${esc(r.text)}</td><td class="n">${int(r.price)} บาท</td><td class="c">${int(r.qty)}</td><td class="n">${money(r.amt)}</td>` : `<td class="${c0}">${i}</td><td></td><td></td><td></td><td></td>`; };
      const html = pages.map((pg, pi) => {
        let body = '';
        for (let i = 0; i < N; i++) body += `<tr>${cell(pg[i], pi * N * 2 + i + 1)}${cell(pg[i + N], pi * N * 2 + i + N + 1, true)}</tr>`;
        const last = pi === pages.length - 1;
        return `<div class="page"><h1>ใบสรุปการขายสินค้า</h1><div class="c">${longDate(d)}</div><div class="c">สหกรณ์โรงเรียน${esc(String(st.schoolName || '').replace(/^โรงเรียน/, ''))}</div>
          <table class="g cs"><colgroup><col style="width:5%"><col style="width:23%"><col style="width:8%"><col style="width:6%"><col style="width:8%"><col style="width:5%"><col style="width:23%"><col style="width:8%"><col style="width:6%"><col style="width:8%"></colgroup><tr><th>ลำดับ</th><th>รายการ</th><th>ราคาขาย</th><th>จำนวน</th><th>เป็นเงิน</th><th class="sep">ลำดับ</th><th>รายการ</th><th>ราคาขาย</th><th>จำนวน</th><th>เป็นเงิน</th></tr>${body}
          ${last ? `<tr><td colspan="5" class="c b">รวมเป็นเงิน</td><td colspan="5" class="c b sep">${money(total)} บาท</td></tr>` : ''}</table>
          ${last ? sigBlock([[day.sender, 'ผู้ส่งเงิน (คณะกรรมการขายสินค้า)'], [day.teacher || st.teacherName, 'ครูผู้ดูแลสหกรณ์']]) : ''}</div>`;
      }).join('');
      return { title: 'ใบสรุปการขายสินค้า ' + shortDate(d), html, empty: !rows.length, file: 'ใบสรุปการขาย_' + d };
    },

    income(R) {
      const st = R.settings, yearMode = state.period === 'year';
      const buy = {}, loss = {};
      R.movesObj.forEach(m => {
        const k = yearMode ? m.date.slice(0, 7) : m.date;
        if (m.type === 'รับเข้า') buy[k] = (buy[k] || 0) + num(m.total);
        if (m.type === 'ตัดสต็อก') loss[k] = (loss[k] || 0) - num(m.total);
        if (m.type === 'คืนผู้ขาย') { buy[k] = (buy[k] || 0) - num(m.price); loss[k] = (loss[k] || 0) - num(m.total) - num(m.price); }
      });
      const agg = {};
      R.daily.forEach(d => {
        const k = yearMode ? d.date.slice(0, 7) : d.date;
        const a = agg[k] || (agg[k] = { k, amount: 0, cost: 0, profit: 0, byCat: {} });
        a.amount += d.amount; a.cost += d.cost; a.profit += d.profit;
        Object.keys(d.byCat).forEach(c => { a.byCat[c] = (a.byCat[c] || 0) + d.byCat[c]; });
      });
      const keys = [...new Set(Object.keys(agg).concat(Object.keys(buy), Object.keys(loss)))].sort();
      const CATS = ['ทั่วไป', 'ไข่', 'ปลา', 'ผัก'];
      const tot = { M: {}, L: {}, amount: 0, buy: 0, cost: 0, profit: 0, loss: 0 };
      const rows = keys.map(k => {
        const a = agg[k] || { amount: 0, cost: 0, profit: 0, byCat: {} };
        CATS.forEach(c => { tot.M[c] = (tot.M[c] || 0) + (a.byCat['M_' + c] || 0); tot.L[c] = (tot.L[c] || 0) + (a.byCat['L_' + c] || 0); });
        tot.amount += a.amount; tot.buy += buy[k] || 0; tot.cost += a.cost; tot.profit += a.profit; tot.loss += loss[k] || 0;
        const lbl = yearMode ? MONTHS[Number(k.slice(5)) - 1] + ' ' + be(k.slice(0, 4)) : shortDate(k);
        return `<tr><td>${lbl}</td>${CATS.map(c => `<td class="n">${money(a.byCat['M_' + c])}</td>`).join('')}${CATS.map(c => `<td class="n">${money(a.byCat['L_' + c])}</td>`).join('')}
          <td class="n b">${money(a.amount)}</td><td class="n">${money(buy[k])}</td><td class="n">${money(a.cost)}</td><td class="n b">${money(a.profit - (loss[k] || 0))}</td></tr>`;
      }).join('');
      const label = { day: 'ประจำวัน', week: 'ประจำสัปดาห์', month: 'ประจำเดือน', year: 'ประจำปี' }[state.period];
      const sub = state.period === 'day' ? longDate(R.from) : state.period === 'year' ? `ปี พ.ศ. ${be(R.from.slice(0, 4))}` : state.period === 'month' ? `เดือน ${MONTHS[dParts(R.from).m - 1]} พ.ศ. ${be(R.from.slice(0, 4))}` : `ระหว่างวันที่ ${shortDate(R.from)} ถึง ${shortDate(R.to)}`;
      const html = `<div class="page">${head(st, 'สรุปรายรับ–รายจ่าย' + label, sub)}
        <table class="g small"><tr><th rowspan="2">${yearMode ? 'เดือน' : 'วันที่'}</th><th colspan="4">รับ: ขายสมาชิก/บุคคล</th><th colspan="4">รับ: ขายอาหารกลางวัน</th><th rowspan="2">รวมรับ</th><th rowspan="2">จ่าย: ซื้อ<br>สินค้าเข้า</th><th rowspan="2">ต้นทุนขาย</th><th rowspan="2">กำไร<br>ขั้นต้น*</th></tr>
        <tr>${CATS.map(c => `<th>${c}</th>`).join('')}${CATS.map(c => `<th>${c}</th>`).join('')}</tr>
        ${rows || '<tr><td colspan="13" class="c">ไม่มีรายการ</td></tr>'}
        <tr><td class="b">รวม</td>${CATS.map(c => `<td class="n b">${money(tot.M[c])}</td>`).join('')}${CATS.map(c => `<td class="n b">${money(tot.L[c])}</td>`).join('')}<td class="n b">${money(tot.amount)}</td><td class="n b">${money(tot.buy)}</td><td class="n b">${money(tot.cost)}</td><td class="n b">${money(tot.profit - tot.loss)}</td></tr></table>
        <div class="note">* กำไรขั้นต้น = ยอดขาย − ต้นทุนขาย − มูลค่าของเสียหาย (${money(tot.loss) || '0.00'} บาท)</div>
        ${finTable(R, yearMode)}
        ${sigBlock([['', 'ผู้จัดทำ'], [st.teacherName, 'ครูผู้ดูแลสหกรณ์'], [st.directorName, 'ผู้อำนวยการโรงเรียน']])}</div>`;
      return { title: 'สรุปรับ–จ่าย' + label + ' ' + sub.replace(/^วันที่ /, ''), html, landscape: true, empty: !keys.length, file: 'สรุปรับจ่าย_' + R.from, xls: html };
    },

    matrix(R) {
      const st = R.settings, [y, m] = state.month.split('-').map(Number), n = daysIn(y, m);
      const by = {};
      R.salesObj.filter(s => s.custType === 'สมาชิก').forEach(s => { const r = by[s.memberId] || (by[s.memberId] = {}); const dd = Number(s.date.slice(8)); r[dd] = (r[dd] || 0) + num(s.amount); });
      const list = sortMembers(S.members.filter(x => (x.status || 'ปกติ') === 'ปกติ' || by[x.id]));
      const dayTot = {};
      let grand = 0;
      const rows = list.map((mm, i) => {
        const r = by[mm.id] || {};
        let sum = 0, cells = '';
        for (let dd = 1; dd <= n; dd++) { const v = r[dd] || 0; sum += v; dayTot[dd] = (dayTot[dd] || 0) + v; cells += `<td class="n">${int(v)}</td>`; }
        grand += sum;
        return `<tr><td class="c">${i + 1}</td><td style="white-space:nowrap">${esc(mm.name)}</td><td class="c">${esc(mm.id)}</td>${cells}<td class="n b">${int(sum)}</td></tr>`;
      }).join('');
      let hd = '', ft = '';
      for (let dd = 1; dd <= n; dd++) { hd += `<th>${dd}</th>`; ft += `<td class="n b">${int(dayTot[dd])}</td>`; }
      const html = `<div class="page">${head(st, 'ตารางยอดซื้อของสมาชิกรายวัน', `เดือน ${MONTHS[m - 1]} พ.ศ. ${be(y)}`)}
        <table class="g small"><tr><th>ที่</th><th>ชื่อ - นามสกุล</th><th>เลขสมาชิก</th>${hd}<th>รวม</th></tr>${rows}
        <tr><td colspan="3" class="c b">รวมรายวัน</td>${ft}<td class="n b">${int(grand)}</td></tr></table></div>`;
      return { title: `ตารางยอดซื้อสมาชิก ${MONTHS[m - 1]} ${be(y)}`, html, landscape: true, empty: !Object.keys(by).length, file: 'ยอดซื้อสมาชิก_' + state.month, xls: html };
    },

    ledger(R) {
      const st = R.settings, [y, m] = state.month.split('-').map(Number);
      const by = {};
      R.salesObj.filter(s => s.custType === 'สมาชิก').forEach(s => { const r = by[s.memberId] || (by[s.memberId] = {}); r[s.date] = (r[s.date] || 0) + num(s.amount); });
      let dates = [...new Set(R.salesObj.filter(s => s.custType === 'สมาชิก').map(s => s.date))].sort();
      const dateChunks = chunk(dates, 24);
      const list = sortMembers(S.members.filter(x => (x.status || 'ปกติ') === 'ปกติ' || by[x.id]));
      const html = dateChunks.map((dc, ci) => chunk(list, 18).map(pg => {
        while (dc.length < 24) dc.push('');
        const rows = pg.map(mm => {
          const r = by[mm.id] || {}, prior = num(R.memberPrior[mm.id]);
          const before = dates.filter(d => d < (dc.find(Boolean) || '9999')).reduce((a, d) => a + (r[d] || 0), 0);
          const carryIn = prior + before;
          const inChunk = dc.reduce((a, d) => a + (d ? r[d] || 0 : 0), 0);
          return `<tr><td class="c">${esc(mm.id)}</td><td style="white-space:nowrap">${esc(mm.name)}${mm.class ? ` (${esc(mm.class)})` : ''}</td><td class="n">${int(carryIn)}</td>${dc.map(d => `<td class="n">${d ? int(r[d]) : ''}</td>`).join('')}<td class="n b">${int(carryIn + inChunk)}</td></tr>`;
        }).join('');
        return `<div class="page">${head(st, 'บัญชีย่อยสะสมยอดซื้อของสมาชิก', `เดือน ${MONTHS[m - 1]} ปี พ.ศ. ${be(y)}${dateChunks.length > 1 ? ` (ช่วงที่ ${ci + 1})` : ''}`)}
          <table class="g small"><tr><th rowspan="2">เลขที่<br>สมาชิก</th><th rowspan="2">ชื่อ-สกุล</th><th rowspan="2">ยกมา</th><th colspan="24">วันที่</th><th rowspan="2">ยกไป</th></tr>
          <tr>${dc.map(d => `<th>${d ? Number(d.slice(8)) : ''}</th>`).join('')}</tr>${rows}</table>
          <div class="note">ยกมา = ยอดซื้อสะสมตั้งแต่เปิดปีการศึกษา (${shortDate(R.yearStart)})</div></div>`;
      }).join('')).join('');
      return { title: `บัญชีย่อยสะสมยอดซื้อ ${MONTHS[m - 1]} ${be(y)}`, html, landscape: true, empty: !dates.length, file: 'บัญชีย่อยสมาชิก_' + state.month, xls: html };
    },

    stock(R) {
      const [y, m] = state.month.split('-').map(Number);
      const codes = state.product ? [state.product] : S.products.map(p => p.code);
      const pages = codes.map(code => {
        const p = S.products.find(x => x.code === code);
        const ev = {};
        const get = d => ev[d] || (ev[d] = { in: 0, out: 0, notes: [] });
        R.movesObj.filter(x => x.code === code).forEach(x => { const e = get(x.date); if (x.type === 'เปลี่ยนสินค้า') e.notes.push(`ผู้ขายเปลี่ยนของใหม่ให้ ${x.price}: ${x.reason}`); else if (x.qty >= 0) { e.in += x.qty; e.notes.push(x.type === 'โอนเข้า' ? `${x.reason} ทุน ${x.unitCost}` : `${x.type} ทุน ${x.unitCost}`); } else { e.out += -x.qty; e.notes.push((x.type === 'คืนผู้ขาย' ? `คืนผู้ขาย ได้เงินคืน ${x.price}: ` : '') + x.reason); } });
        R.salesObj.filter(x => x.code === code).forEach(x => { get(x.date).out += num(x.baseQty); });
        const open = num(R.openingStock[code]);
        const ds = Object.keys(ev).sort();
        if (!state.product && !ds.length && !open) return '';
        let bal = open;
        const rows = [`<tr><td>${shortDate(R.from)}</td><td class="n"></td><td class="n"></td><td class="n b">${int(open) || '0'}</td><td>ยกมา</td></tr>`].concat(ds.map(d => {
          const e = ev[d]; bal = Math.round((bal + e.in - e.out) * 100) / 100;
          return `<tr><td>${shortDate(d)}</td><td class="n">${int(e.in)}</td><td class="n">${int(e.out)}</td><td class="n b">${int(bal) || '0'}</td><td>${esc(e.notes.join(' · '))}</td></tr>`;
        })).join('');
        return `<div class="page"><h1>บัญชีคุมสินค้ารายหน่วย</h1>
          <table style="width:100%;margin-bottom:4pt"><tr><td>ชื่อสินค้า <b>${esc(p.name)}</b></td><td>หน่วยนับเป็น <b>${esc(p.unit)}</b></td><td>ราคาซื้อหน่วยละ (เฉลี่ย) <b>${num(p.avgCost).toFixed(2)}</b> บาท</td></tr></table>
          <div class="c">เดือน ${MONTHS[m - 1]} พ.ศ. ${be(y)}</div>
          <table class="g"><tr><th style="width:18%">วัน เดือน ปี</th><th style="width:12%">รับ<br>หน่วย</th><th style="width:12%">จ่าย<br>หน่วย</th><th style="width:14%">คงเหลือ<br>หน่วย</th><th>หมายเหตุ</th></tr>${rows}</table></div>`;
      }).filter(Boolean);
      return { title: `บัญชีคุมสินค้า ${MONTHS[m - 1]} ${be(y)}`, html: pages.join('') || '<p>ไม่มีสินค้าที่มีความเคลื่อนไหวในเดือนนี้</p>', empty: !pages.length, file: 'บัญชีคุมสินค้า_' + state.month };
    },
  };

  /* ---------------- ส่งออก ---------------- */
  // ตารางเงินสดจากหุ้น เงินออม ปันผล ในรายงานรับ–จ่าย
  function finTable(R, yearMode) {
    const g = {};
    (R.fin || []).forEach(d => {
      const k = yearMode ? d.date.slice(0, 7) : d.date;
      const a = g[k] || (g[k] = { shareIn: 0, shareOut: 0, savIn: 0, savOut: 0, divPaid: 0 });
      Object.keys(a).forEach(x => { a[x] += num(d[x]); });
    });
    const keys = Object.keys(g).sort();
    const t = { shareIn: 0, shareOut: 0, savIn: 0, savOut: 0, divPaid: 0 };
    const rows = keys.map(k => {
      const a = g[k]; Object.keys(t).forEach(x => { t[x] += a[x]; });
      const lbl = yearMode ? MONTHS[Number(k.slice(5)) - 1] + ' ' + be(k.slice(0, 4)) : shortDate(k);
      return `<tr><td>${lbl}</td><td class="n">${money(a.shareIn)}</td><td class="n">${money(a.savIn)}</td><td class="n">${money(a.shareOut)}</td><td class="n">${money(a.savOut)}</td><td class="n">${money(a.divPaid)}</td><td class="n b">${money(a.shareIn + a.savIn - a.shareOut - a.savOut - a.divPaid)}</td></tr>`;
    }).join('');
    return `<div class="b" style="margin-top:10pt">เงินสดจากหุ้น เงินออม และปันผล</div>
      <table class="g small"><tr><th>${yearMode ? 'เดือน' : 'วันที่'}</th><th>รับ: ค่าหุ้น</th><th>รับ: เงินฝาก</th><th>จ่าย: คืนค่าหุ้น</th><th>จ่าย: ถอนเงินฝาก</th><th>จ่าย: ปันผล</th><th>รับ(จ่าย) สุทธิ</th></tr>
      ${rows || '<tr><td colspan="7" class="c">ไม่มีรายการ</td></tr>'}
      <tr><td class="b">รวม</td><td class="n b">${money(t.shareIn)}</td><td class="n b">${money(t.savIn)}</td><td class="n b">${money(t.shareOut)}</td><td class="n b">${money(t.savOut)}</td><td class="n b">${money(t.divPaid)}</td><td class="n b">${money(t.shareIn + t.savIn - t.shareOut - t.savOut - t.divPaid)}</td></tr></table>`;
  }

  function printDoc(doc) {
    const w = window.open('', '_blank');
    if (!w) return alertErr(new Error('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ ให้อนุญาตป๊อปอัปของเว็บนี้'));
    w.document.write(`<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"><title>${esc(doc.file)}</title>
      <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet">
      <style>@page { size: A4 ${doc.landscape ? 'landscape' : 'portrait'}; margin: 10mm; } body { margin: 0; } ${DOC_CSS}</style></head>
      <body><div class="doc">${doc.html}</div><script>document.fonts && document.fonts.ready.then(function(){setTimeout(function(){window.print()},300)});<\/script></body></html>`);
    w.document.close();
  }
  function download(name, mime, content) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿', content], { type: mime }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function wordDoc(doc) {
    const land = doc.landscape;
    download(doc.file + '.doc', 'application/msword', `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8">
      <style>@page Section1 { size: ${land ? '841.9pt 595.3pt; mso-page-orientation: landscape' : '595.3pt 841.9pt'}; margin: 28pt 28pt 28pt 28pt; } div.Section1 { page: Section1; } ${DOC_CSS} .doc .page { page-break-after: always; }</style></head>
      <body><div class="Section1"><div class="doc">${doc.html}</div></div></body></html>`);
  }
  function excelDoc(doc) {
    download(doc.file + '.xls', 'application/vnd.ms-excel', `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>${DOC_CSS}</style></head><body><div class="doc">${doc.xls}</div></body></html>`);
  }

  window.CoopReports = { render, BUILD, _state: () => state, printDoc, excelDoc, wordDoc, head, sigBlock, longDate, shortDate, money, int };
})();
