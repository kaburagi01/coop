/* ตัวช่วยที่ใช้ร่วมกันทั้งหน้าร้านและหน้าครู */
(function () {
  'use strict';
  const C = window.COOP_CONFIG || {};

  const LS = {
    get(k, d) { try { const v = localStorage.getItem('coop_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('coop_' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem('coop_' + k); } catch (e) { /* ignore */ } },
  };

  class NetError extends Error {}

  async function api(action, data) {
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(C.API_URL || '')) throw new Error('ยังไม่ได้ตั้งค่า API_URL ในไฟล์ config.js');
    let res;
    try {
      res = await fetch(C.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action }, data || {})),
      });
    } catch (e) { throw new NetError('เชื่อมต่อไม่ได้ (ไม่มีอินเทอร์เน็ต?)'); }
    let out;
    try { out = await res.json(); } catch (e) { throw new NetError('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง'); }
    if (!out.ok) { const err = new Error(out.error || 'เกิดข้อผิดพลาด'); err.code = out.error; throw err; }
    return out;
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const baht = n => '฿' + Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };

  // วันที่แบบ yyyy-mm-dd ตามเวลาไทย
  function ymd(d) {
    const t = new Date((d || new Date()).getTime() + 7 * 3600000);
    return t.toISOString().slice(0, 10);
  }
  function thaiDate(s, opts) {
    const d = typeof s === 'string' ? new Date(s + 'T00:00:00+07:00') : s;
    return d.toLocaleDateString('th-TH', Object.assign({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }, opts || {}));
  }
  function thaiClock(d) {
    const date = d.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
    const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Bangkok' });
    return date + ' · ' + time;
  }
  // 1 = จันทร์ ... 7 = อาทิตย์ (เวลาไทย)
  function weekday(d) { const w = new Date((d || new Date()).getTime() + 7 * 3600000).getUTCDay(); return w === 0 ? 7 : w; }
  const WEEKDAYS = ['', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];

  // ลำดับชั้น: อนุบาล → ประถม → มัธยม แล้วตามเลขชั้น
  function classRank(c) {
    const s = String(c || '');
    const lvl = /^อ/.test(s) ? 0 : /^ป/.test(s) ? 1 : /^ม/.test(s) ? 2 : 3;
    const m = s.match(/(\d+)/);
    return lvl * 100 + (m ? Number(m[1]) : 99);
  }
  function sortMembers(list) {
    return list.slice().sort((a, b) => classRank(a.class) - classRank(b.class) || String(a.id).localeCompare(String(b.id), 'th', { numeric: true }));
  }

  // ย่อรูปเป็น JPEG สี่เหลี่ยมจัตุรัส (เก็บใน Sheet ได้ ไม่ต้องเปิดลิงก์สาธารณะ)
  function resizeImage(file, size) {
    size = size || 160;
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const s = Math.min(img.width, img.height);
        const cv = document.createElement('canvas');
        let out = '';
        // รูปใหญ่ชัด แต่ต้องไม่เกิน ~42,000 ตัวอักษร (ช่องใน Google Sheets รับได้ 50,000) ถ้าเกินให้ลดขนาดลงทีละขั้น
        for (let px = size; ; px = Math.round(px * 0.85)) {
          cv.width = cv.height = px;
          cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, px, px);
          let q = 0.75; out = cv.toDataURL('image/jpeg', q);
          while (out.length > 42000 && q > 0.45) { q -= 0.1; out = cv.toDataURL('image/jpeg', q); }
          if (out.length <= 42000 || px < 120) break;
        }
        URL.revokeObjectURL(url);
        resolve(out);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('เปิดรูปไม่ได้')); };
      img.src = url;
    });
  }

  function qrSvg(text, cell) {
    if (typeof qrcode === 'undefined') return '<div style="font-size:10px">[QR โหลดไม่ได้]</div>';
    const qr = qrcode(0, 'M');
    qr.addData(String(text));
    qr.make();
    return qr.createSvgTag({ cellSize: cell || 3, margin: 0, scalable: true });
  }

  function toast(msg, icon) {
    if (window.Swal) Swal.fire({ toast: true, position: 'top', timer: 2200, showConfirmButton: false, icon: icon || 'success', title: msg });
    else alert(msg);
  }
  function alertErr(err) {
    const msg = (err && err.message) || String(err);
    if (window.Swal) Swal.fire({ icon: 'error', title: 'ไม่สำเร็จ', text: msg, confirmButtonColor: '#6a1b9a' });
    else alert(msg);
  }

  function beep(ok) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      beep.ctx = beep.ctx || new AC();
      const o = beep.ctx.createOscillator(), g = beep.ctx.createGain();
      o.frequency.value = ok ? 1250 : 300; g.gain.value = 0.15;
      o.connect(g); g.connect(beep.ctx.destination); o.start(); o.stop(beep.ctx.currentTime + (ok ? 0.08 : 0.3));
    } catch (e) { /* ignore */ }
    if (navigator.vibrate) navigator.vibrate(ok ? 50 : [80, 60, 80]);
  }

  function registerSW() {
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // ชื่อที่แสดงของประเภทผู้ซื้อ (ค่าที่เก็บในชีตยังเป็นแบบเดิม)
  const CUST_LABEL = { 'สมาชิก': 'นักเรียน', 'ครู': 'ครูและบุคลากร', 'ชุมชน': 'ชุมชน', 'อาหารกลางวัน': 'อาหารกลางวัน', 'ทั่วไป': 'อื่นๆ' };
  const custLabel = t => CUST_LABEL[t] || t;
  window.Coop = { C, LS, api, CUST_LABEL, custLabel, NetError, esc, baht, num, ymd, thaiDate, thaiClock, weekday, WEEKDAYS, classRank, sortMembers, resizeImage, qrSvg, toast, alertErr, beep, registerSW };
})();
