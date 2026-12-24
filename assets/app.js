/* =========================================================
   SistersLabStock — หน้าเว็บ (ไม่ใช้ framework)
   ========================================================= */
'use strict';

// ---------------------------------------------------------------- utils
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => (v === null || v === undefined ? '' : String(v)).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const fmt = n => (Math.round(num(n) * 100) / 100).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const pad = n => String(n).padStart(2, '0');
const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return isoDate(d); };
const fmtDate = s => { if (!s) return '-'; const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? s : d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }); };
const fmtDateLong = (d = new Date()) => d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtTs = s => { if (!s) return '-'; const [d, t] = String(s).split(' '); return `${fmtDate(d)} ${t ? t.slice(0, 5) : ''}`; };
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const store = {
  get(k, def = null) { try { const v = localStorage.getItem(k); return v === null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const STATUS = {
  'Normal': { th: 'ปกติ', cls: 'st-Normal', color: 'var(--ok)', desc: '> 180 วัน' },
  'Warning': { th: 'เฝ้าระวัง', cls: 'st-Warning', color: 'var(--warn)', desc: '91–180 วัน' },
  'Near Expiry': { th: 'ใกล้หมดอายุ', cls: 'st-NearExpiry', color: 'var(--near)', desc: '31–90 วัน' },
  'Critical': { th: 'วิกฤต', cls: 'st-Critical', color: 'var(--crit)', desc: '≤ 30 วัน' },
  'Expired': { th: 'หมดอายุ', cls: 'st-Expired', color: 'var(--exp)', desc: 'เลยวันหมดอายุ' },
};
const STATUS_KEYS = Object.keys(STATUS);
// สถานะพิเศษของ Lot ที่ของหมดแล้ว (คงเหลือ 0) ใช้ในหน้าสินค้าคงคลัง
const DEPLETED = 'Depleted', DEPLETED_TH = 'หมดสต็อก';
const stTh = s => s === DEPLETED ? DEPLETED_TH : STATUS[s] ? STATUS[s].th : s;
const badge = s => s === DEPLETED ? `<span class="badge" style="background:var(--surface-2);color:var(--muted);border:1px solid var(--line)">${DEPLETED_TH}</span>`
  : `<span class="badge ${STATUS[s] ? STATUS[s].cls : ''}">${esc(STATUS[s] ? STATUS[s].th : s)}</span>`;
const typeBadge = t => t === 'TRF' ? '<span class="badge plain t-TRF"><i class="bi bi-arrow-left-right"></i> โอนย้าย</span>'
  : `<span class="badge plain t-${t}">${t === 'IN' ? '<i class="bi bi-arrow-down"></i> รับเข้า' : '<i class="bi bi-arrow-up"></i> เบิกออก'}</span>`;
const daysText = d => d === null || d === undefined || d > 90000 ? '-' : d < 0 ? `<span class="days-neg">เลย ${fmt(-d)} วัน</span>` : `${fmt(d)} วัน`;
// ป้ายนับถอยหลังวันหมดอายุ เช่น "อีก 170 วัน" / "หมดวันนี้" / "เลย 5 วัน" (สีตามสถานะ)
const cdText = d => d < 0 ? `เลย ${fmt(-d)} วัน` : d === 0 ? 'หมดวันนี้' : `อีก ${fmt(d)} วัน`;
const countdown = (d, status) => d === null || d === undefined || d > 90000 ? ''
  : `<span class="cd ${STATUS[status || statusOf(d)].cls}"><i class="bi bi-hourglass-split"></i>${cdText(d)}</span>`;
const empty = (text, icon = 'inbox') => `<div class="empty"><i class="bi bi-${icon}"></i>${esc(text)}</div>`;
const statusOf = days => days < 0 ? 'Expired' : days <= 30 ? 'Critical' : days <= 90 ? 'Near Expiry' : days <= 180 ? 'Warning' : 'Normal';

// ---------------------------------------------------------------- API
const CLIENT_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
const API_BASE = (() => { const b = ((window.STOCK_CONFIG || {}).apiBase || '').replace(/\/+$/, ''); return b ? b + '/' : 'api/'; })();
let sessionExpiredShown = false;
// iOS ตัดการเชื่อมต่อเมื่อพับแอป ทำให้คำขอค้างไม่มีวันจบ → จำกัดเวลารอ (อ่านข้อมูล 25 วิ · บันทึก 60 วิ)
const isRead = fn => /^(get|vendorGet|vendorDashboard|resolveTenant)/.test(fn);
const API_WAIT = { read: 25000, write: 60000 };

async function api(fn, ...args) {
  const token = (S.session || {}).token || '';
  let res, body, timedOut = false;
  const ctl = new AbortController();
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, isRead(fn) ? API_WAIT.read : API_WAIT.write);
  const slow = () => new Error(isRead(fn) ? 'เซิร์ฟเวอร์ตอบช้าเกินไป กรุณาลองใหม่' : 'รอเซิร์ฟเวอร์นานเกินไป — รายการอาจบันทึกแล้ว กรุณาตรวจสอบประวัติก่อนทำซ้ำ');
  try {
    res = await fetch(API_BASE + fn, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': token, 'X-Client-Id': CLIENT_ID, ...(TENANT ? { 'X-Tenant': TENANT } : curSection() ? { 'X-Section': curSection() } : {}) },
      body: JSON.stringify(args),
    });
  } catch (e) {
    clearTimeout(timer);
    if (timedOut) throw slow();
    throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบอินเทอร์เน็ต');
  }
  try { body = await res.json(); } catch (e) { if (timedOut) throw slow(); body = { error: `เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (${res.status})` }; }
  finally { clearTimeout(timer); }
  if (res.status === 401 && token && !sessionExpiredShown) {
    sessionExpiredShown = true;
    store.del('stock_session');
    Swal.fire({ icon: 'warning', title: 'เซสชันหมดอายุ', text: 'กรุณาเข้าสู่ระบบใหม่อีกครั้ง' }).then(() => location.reload());
  }
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body.result;
}

// กล่องแจ้งเตือนแบบซ้อนกันแล้วหายไปเอง (assets/pro.js) — ถ้าไม่มีใช้ toast ของ SweetAlert
const toast = (title, icon = 'success') => window.notify ? window.notify(title, icon)
  : Swal.fire({ toast: true, position: 'top-end', icon, title, showConfirmButton: false, timer: 2200, timerProgressBar: true });
// รหัสร้าน (โหมดหลายร้านค้า): จาก ?shop= ในลิงก์ หรือที่จำไว้ตอนเข้าสู่ระบบ · ว่าง = ระบบหลัก
const TENANT = (() => {
  const q = (new URLSearchParams(location.search).get('shop') || '').trim().toLowerCase();
  if (q === 'main') { try { localStorage.removeItem('stock_tenant'); } catch (e) {} return ''; }
  if (q) { try { localStorage.setItem('stock_tenant', JSON.stringify(q)); } catch (e) {} return q; }
  try { return JSON.parse(localStorage.getItem('stock_tenant') || '""') || ''; } catch (e) { return ''; }
})();
const fail = e => Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: e.message || String(e) });
// บันทึกไฟล์ลงเครื่อง — iPhone/iPad เปิดไฟล์ทับหน้าแอปจนกดกลับไม่ได้ จึงส่งผ่านแผ่นแชร์ของระบบแทน
async function saveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (isIOS() && navigator.canShare && navigator.canShare({ files: [file] })) {
    await Swal.fire({ icon: 'success', title: 'ไฟล์พร้อมแล้ว', text: name, showCancelButton: true, cancelButtonText: 'ปิด', confirmButtonText: '<i class="bi bi-box-arrow-up"></i> เปิด / แชร์ไฟล์',
      preConfirm: () => { navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') fail(e); }); } });
    return;
  }
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const saveCanvas = (canvas, name) => canvas.toBlob(b => saveFile(b, name), 'image/png');
const saveXlsx = (wb, name) => saveFile(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name);
// สั่งหมุนทันที ไม่รอ didOpen — ถ้าหน้าต่างถัดไปเปิดเร็วมาก ตัวหมุนจะไปทับหน้าต่างนั้นจนไม่มีปุ่มปิด
const loading = title => { const p = Swal.fire({ title, allowOutsideClick: false, showConfirmButton: false }); Swal.showLoading(); return p; };

// ---------------------------------------------------------------- state
const S = {
  session: store.get('stock_session') || (() => {           // ย้ายเซสชันจากเวอร์ชันก่อน
    const old = store.get('sistersLab_session');
    if (old && old.token) { store.set('stock_session', old); store.del('sistersLab_session'); return old; }
    return null;
  })(),
  inventory: [], trends: null, txs: [], reorderPoints: [], stats: {},
  warehouses: [], categories: [], products: [],
  docs: [], lastLoad: 0, loaded: false,
};
const RANK = { Viewer: 1, User: 1.5, Staff: 2, Manager: 3, Admin: 4 };
const can = role => S.session && RANK[S.session.role] >= RANK[role];
// บทบาท User (รับเข้า/เบิกออกอย่างเดียว): เปิดได้เฉพาะหน้าเหล่านี้ — เซิร์ฟเวอร์ตรวจสิทธิ์ซ้ำทุกครั้ง
const USER_PAGES = new Set(['move', 'docs', 'approvals', 'system', 'appearance', 'share', 'support', 'guide']);
const isUserRole = () => !!S.session && S.session.role === 'User';
const pageOk = page => !isUserRole() || USER_PAGES.has(page);

// ---------------------------------------------------------------- ส่วนงาน (แต่ละส่วนมีสินค้า/เอกสาร/รายงานแยกกัน)
const mySections = () => (S.session && S.session.sections) || [];
// ส่วนงานที่กำลังใช้: ที่เลือกไว้ล่าสุด ถ้าบัญชีนี้ไม่มีสิทธิ์ให้ใช้ส่วนแรกที่ทำได้ · ว่าง = ระบบยังไม่แยกส่วน
function curSection() { const l = mySections(), v = store.get('stock_section', ''); return l.includes(v) ? v : l[0] || ''; }
const secDefs = () => store.get('stock_sec_defs', []) || [];
const secName = code => (secDefs().find(s => s.code === code) || {}).name || '';
const BOOT_SECTION = curSection() || 'main';
// เปลี่ยนส่วนงาน = โหลดแอปใหม่ เพื่อไม่ให้ข้อมูลสองส่วนปนกัน
function switchSection(code, hash) {
  store.set('stock_section', code);
  if (hash) history.replaceState(null, '', location.pathname + location.search + hash);
  location.reload();
}
function pickSection() {
  const cur = curSection();
  Swal.fire({ title: 'เลือกส่วนงาน', showConfirmButton: false, showCloseButton: true, width: 380,
    html: `<div style="display:grid;gap:8px">${mySections().map(c => `<button class="btn ${c === cur ? 'btn-primary' : 'btn-ghost'} btn-block" style="justify-content:flex-start" data-sec="${esc(c)}"><i class="bi bi-${c === cur ? 'check-circle-fill' : 'circle'}"></i> ${esc(secName(c) || c)}</button>`).join('')}
      ${pageOk('sections') ? '<button class="btn btn-ghost btn-block" style="justify-content:flex-start" data-sec="*"><i class="bi bi-collection"></i> ดูรวมทุกส่วนงาน</button>' : ''}</div>`,
    didOpen: b => $$('[data-sec]', b).forEach(x => x.onclick = () => {
      Swal.close();
      if (x.dataset.sec === '*') location.hash = '#/sections';
      else if (x.dataset.sec !== cur) switchSection(x.dataset.sec, isUserRole() ? '#/move' : '#/dashboard');
    }) });
}
function renderSecChip() {
  const b = $('#tb-sec'); if (!b) return;
  const cur = curSection(), name = secName(cur), many = mySections().length > 1;
  b.classList.toggle('hidden', !name);
  b.disabled = !many; b.dataset.sec = cur;
  b.innerHTML = `<i class="bi bi-layers"></i><span>${esc(name)}</span>${many ? '<i class="bi bi-chevron-down"></i>' : ''}`;
  b.title = many ? 'เปลี่ยนส่วนงาน' : 'ส่วนงานของคุณ';
}
// แสดง/ซ่อนเมนูตามบทบาท
function applyRoles() {
  document.body.classList.toggle('role-user', isUserRole());
  $$('[data-role]').forEach(el => el.classList.toggle('hidden', !can(el.dataset.role)));
  $$('[data-only]').forEach(el => el.classList.toggle('hidden', !S.session || S.session.role !== el.dataset.only));
  $$('a[data-page]:not([data-only])').forEach(el => el.classList.toggle('hidden', !pageOk(el.dataset.page) || !!(el.dataset.role && !can(el.dataset.role))));
  // หัวข้อกลุ่มที่ไม่มีเมนูเหลือให้ซ่อนไปด้วย
  $$('#sb-nav .sb-group').forEach(g => {
    let e = g.nextElementSibling, any = false;
    for (; e && !e.classList.contains('sb-group'); e = e.nextElementSibling) if (e.matches('a') && !e.classList.contains('hidden')) any = true;
    g.classList.toggle('hidden', !any);
  });
  const t = isUserRole() ? 'เอกสารของฉัน' : 'ประวัติเอกสาร';
  PAGES.docs.title = t; PAGES.docs.sub = isUserRole() ? 'เอกสารที่คุณบันทึก — กดเพื่อดูหรือแก้ไข' : 'เอกสารรับเข้า–เบิกออกที่บันทึกแล้ว';
  const sp = $('#sb-nav [data-page="docs"] span'); if (sp) sp.textContent = t;
  renderSecChip();
}

async function loadAll(silent = true) {
  const btn = $('#btn-refresh i');
  btn && btn.classList.add('spin');
  S.loading = (S.loading || 0) + 1;
  try {
    const [dash, lookups, products, docs] = await Promise.all([
      api('getFullDashboardData'), api('getWarehousesAndCategories'), api('getAllProducts'), api('getDocuments', { limit: 8 }),
    ]);
    S.inventory = dash.inventory; S.trends = dash.trends; S.txs = dash.rawTransactions; S.stats = dash.stats;
    S.reorderPoints = dash.reorderPoints || [];
    S.depleted = dash.depleted || []; // Lot ที่ของหมดแล้ว (คงเหลือ 0) — แสดงเฉพาะหน้าสินค้าคงคลัง
    S.warehouses = lookups.warehouses; S.categories = lookups.categories; S.products = products; S.docs = docs;
    S.lastLoad = Date.now(); S.loaded = true;
    updateBadges();
    renderPage(true);
  } catch (e) {
    if (!silent) fail(e); else console.warn(e);
  } finally {
    S.loading--;
    btn && !S.loading && btn.classList.remove('spin');
  }
}

// ---------------------------------------------------------------- derived data
const pendingAlerts = () => S.inventory.filter(i => i.days <= 180 && !i.managedType);
function productTotals() {
  const map = new Map();
  for (const i of S.inventory) {
    let p = map.get(i.barcode);
    if (!p) { p = { barcode: i.barcode, name: i.name, category: i.category, qty: 0, lots: 0, warehouses: new Set(), nearestExp: null, nearestDays: null, status: 'Normal', reorderPoint: i.reorderPoint || 0 }; map.set(i.barcode, p); }
    p.qty += i.qty; p.lots++; p.warehouses.add(i.warehouse);
    if (i.exp && (p.nearestDays === null || i.days < p.nearestDays)) { p.nearestDays = i.days; p.nearestExp = i.exp; p.status = i.status; }
  }
  return [...map.values()].map(p => ({ ...p, qty: Math.round(p.qty * 100) / 100, warehouses: [...p.warehouses] }));
}
// สินค้าที่ต้องสั่งซื้อ: รวมยอดตาม "ชื่อสินค้า" (สินค้าเดียวกันอาจมีหลาย Lot / หลายบาร์โค้ด)
function reorderList() {
  const key = s => String(s || '').trim().toLowerCase();
  const totals = new Map(), lots = new Map(), codes = new Map();
  const addCode = (n, bc, q) => { if (!bc) return; const m = codes.get(n) || new Map(); m.set(bc, (m.get(bc) || 0) + q); codes.set(n, m); };
  for (const p of S.products) addCode(key(p.name), p.barcode, 0);
  for (const i of S.inventory) { const n = key(i.name); totals.set(n, (totals.get(n) || 0) + i.qty); if (i.qty > 0) lots.set(n, (lots.get(n) || 0) + 1); addCode(n, i.barcode, i.qty); }
  return S.reorderPoints
    .filter(r => codes.has(key(r.name)))   // ข้ามจุดสั่งซื้อที่ไม่มีสินค้าชื่อนั้นแล้ว (เช่น ชื่อเก่าที่ถูกแก้ไป)
    .map(r => { const n = key(r.name), bcs = [...(codes.get(n) || new Map())].map(([barcode, qty]) => ({ barcode, qty: Math.round(qty * 100) / 100 }));
      return { ...r, barcodes: bcs, barcode: (bcs[0] || {}).barcode || '', lots: lots.get(n) || 0, qty: Math.round((totals.get(n) || 0) * 100) / 100 }; })
    .filter(r => r.qty <= r.reorderPoint)
    .map(r => ({ ...r, shortage: Math.round((r.reorderPoint - r.qty) * 100) / 100 }))
    .sort((a, b) => (a.qty / a.reorderPoint) - (b.qty / b.reorderPoint));
}
function stockOf(barcode) { return S.inventory.filter(i => i.barcode === barcode).reduce((s, i) => s + i.qty, 0); }

function updateBadges() {
  const n = pendingAlerts().length, r = reorderList().length;
  const set = (id, v) => { const el = $(id); if (!el) return; el.textContent = v; el.classList.toggle('hidden', !v); };
  set('#sb-alert-count', n); set('#tb-bell-count', n); set('#bn-alert-count', n); set('#sb-reorder-count', r);
}

// ---------------------------------------------------------------- router
const PAGES = {
  dashboard: { title: 'ภาพรวม', sub: 'สรุปสถานะสต็อกล่าสุด', render: renderDashboard },
  move: { title: 'รับเข้า / เบิกออก', sub: 'ทำรายการได้หลายสินค้าในเอกสารเดียว', role: 'User', render: renderMove },
  docs: { title: 'ประวัติเอกสาร', sub: 'เอกสารรับเข้า–เบิกออกที่บันทึกแล้ว', render: renderDocs },
  inventory: { title: 'สินค้าคงคลัง', sub: 'ยอดคงเหลือแยกตาม Lot และคลัง', render: renderInventory },
  alerts: { title: 'แจ้งเตือนอายุสินค้า', sub: 'สินค้าที่ใกล้หมดอายุและต้องดำเนินการ', render: renderAlerts },
  reorder: { title: 'สินค้าที่ต้องสั่งซื้อ', sub: 'ยอดคงเหลือต่ำกว่าจุดสั่งซื้อ (Reorder Point)', render: renderReorder },
  count: { title: 'ตรวจนับสต็อก', sub: 'หลักฐานการนับพร้อมรูปถ่าย · ใบนับสต็อก · Stock Card', render: renderCount },
  report: { title: 'รายงานความเคลื่อนไหว', sub: 'รับเข้า–เบิกออกตามช่วงเวลา', render: renderReport },
  settings: { title: 'ตั้งค่า Stock', sub: 'อัตราการใช้, จุดสั่งซื้อ, คลังและหมวดหมู่', role: 'Manager', render: renderSettings },
  users: { title: 'ผู้ใช้งาน', sub: 'บัญชีผู้ใช้และประวัติการใช้งาน', role: 'Admin', render: renderUsers },
};
let currentPage = null;
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, query] = h.split('?');
  return { name: PAGES[name] ? name : 'dashboard', params: new URLSearchParams(query || '') };
}
function renderPage(fromData = false) {
  if (!S.session) return;
  let { name, params } = parseHash();
  // ลิงก์จากการแจ้งเตือน/อีเมลระบุส่วนงานไว้ → เปิดในส่วนงานนั้น
  const sec = params.get('section');
  if (sec) {
    params.delete('section');
    const h = '#/' + name + (params.toString() ? '?' + params : '');
    history.replaceState(null, '', location.pathname + location.search + h);
    if (mySections().includes(sec) && sec !== curSection()) return switchSection(sec, h);
  }
  if (!pageOk(name)) { location.hash = '#/move'; return; }
  if (PAGES[name].role && !can(PAGES[name].role)) { location.hash = '#/dashboard'; return; }
  const changed = currentPage !== name;
  currentPage = name;
  $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
  $$('[data-page]').forEach(a => a.classList.toggle('active', a.dataset.page === name));
  $('#page-title').textContent = PAGES[name].title;
  $('#page-sub').textContent = PAGES[name].sub;
  if (changed) window.scrollTo(0, 0);
  PAGES[name].render({ params, fromData, changed });
}
window.addEventListener('hashchange', () => { closeDrawer(); renderPage(); });

// ---------------------------------------------------------------- auth / shell
// รูปโปรไฟล์: ถ้ามีรูปใช้รูป ไม่มีใช้อักษรตัวแรกของชื่อ
const avatarInner = (name, avatar) => avatar
  ? `<img src="${esc(avatar)}" alt="">`
  : esc(String(name || '?').trim().charAt(0).toUpperCase() || '?');
const avatarHtml = (name, avatar, size) =>
  `<span class="avatar"${size ? ` style="width:${size}px;height:${size}px;font-size:${(size / 40).toFixed(2)}rem"` : ''}>${avatarInner(name, avatar)}</span>`;

function renderUserChip() {
  const s = S.session;
  $('#sb-name').textContent = s.displayName || s.username;
  $('#sb-role').textContent = `${s.email || s.username} · ${s.role}`;
  $('#sb-avatar').innerHTML = avatarInner(s.displayName || s.username, s.avatar);
}
function saveSession(patch) {
  S.session = { ...S.session, ...patch };
  store.set('stock_session', S.session);
  renderUserChip();
}
async function refreshMe() {
  try {
    const me = await api('getMe');
    const roleChanged = me.role !== S.session.role, had = mySections().length, sec = curSection() || 'main';
    saveSession(me);
    if ((curSection() || 'main') !== sec) return location.reload();   // Admin ย้ายบัญชีนี้ไปส่วนงานอื่น
    if (had !== mySections().length) renderSecChip();
    if (me.fontSize && String(me.fontSize) !== document.documentElement.dataset.fs) applyFontSize(me.fontSize);
    if (roleChanged) { applyRoles(); renderPage(); }
  } catch (e) {}
}

function showApp() {
  $('#login-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  loadMyFontSize();
  renderUserChip();
  applyRoles();
  renderPage();
  loadAll(false);
  startAutoRefresh();
  refreshMe();
  // บันทึกที่อยู่เว็บจริง ให้ลิงก์ในอีเมลตั้งรหัสผ่านใหม่ชี้กลับมาที่นี่ (เฉพาะ https)
  if (S.session.role === 'Admin' && location.protocol === 'https:') api('setAppUrl', location.origin + location.pathname + (TENANT ? '?shop=' + encodeURIComponent(TENANT) : '')).catch(() => {});
}
function showLogin() {
  if (!S.session) applyFontSize(3);
  $('#app-view').classList.add('hidden');
  $('#login-view').classList.remove('hidden');
  setTimeout(() => $('#login-user').focus(), 50);
}

$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const u = $('#login-user').value.trim(), p = $('#login-pass').value;
  const btn = $('#login-submit'), err = $('#login-error');
  err.textContent = '';
  if (!u || !p) { err.textContent = 'กรุณากรอกอีเมลและรหัสผ่าน'; return; }
  btn.disabled = true; btn.textContent = 'กำลังตรวจสอบ...';
  try {
    const r = await api('checkLogin', u, p);
    if (!r.success) { err.textContent = r.message; return; }
    S.session = { token: r.token, username: r.username, displayName: r.displayName, role: r.role, email: r.email || '', avatar: r.avatar || '', sections: r.sections || [] };
    store.set('stock_session', S.session);
    $('#login-pass').value = '';
    if ((curSection() || 'main') !== BOOT_SECTION) return location.reload();   // บัญชีนี้อยู่คนละส่วนงานกับที่เปิดค้างไว้
    showApp();
  } catch (e2) { err.textContent = e2.message; }
  finally { btn.disabled = false; btn.textContent = 'เข้าสู่ระบบ'; }
});
$('#login-toggle-pass').addEventListener('click', () => {
  const i = $('#login-pass'); i.type = i.type === 'password' ? 'text' : 'password';
  $('#login-toggle-pass i').className = i.type === 'password' ? 'bi bi-eye' : 'bi bi-eye-slash';
});

// ลืมรหัสผ่าน → ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมล
const looksEmail = s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
$('#login-forgot').addEventListener('click', async () => {
  const typed = $('#login-user').value.trim();
  const r = await Swal.fire({
    title: 'ลืมรหัสผ่าน',
    text: 'กรอกอีเมลของบัญชี ระบบจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปให้ (ลิงก์ใช้ได้ 30 นาที)',
    input: 'email', inputValue: looksEmail(typed) ? typed : '', inputPlaceholder: 'name@example.com',
    inputAttributes: { autocapitalize: 'none', autocomplete: 'email' },
    showCancelButton: true, confirmButtonText: 'ส่งลิงก์', cancelButtonText: 'ยกเลิก', showLoaderOnConfirm: true,
    validationMessage: 'รูปแบบอีเมลไม่ถูกต้อง',
    preConfirm: async email => {
      try {
        const res = await api('requestPasswordReset', email);
        if (!res.success) return Swal.showValidationMessage(res.message);
        return res;
      } catch (e) { return Swal.showValidationMessage(e.message); }
    },
    allowOutsideClick: () => !Swal.isLoading(),
  });
  if (r.isConfirmed && r.value) Swal.fire({ icon: 'success', title: 'ส่งคำขอแล้ว', text: r.value.message });
});

// เปิดจากลิงก์ในอีเมล: #/reset?token=...
async function handleResetLink() {
  const m = /^#\/reset\?token=([0-9a-f]{64})$/.exec(location.hash);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);   // ลบโทเคนออกจากแถบที่อยู่
  showLogin();
  const r = await Swal.fire({
    title: 'ตั้งรหัสผ่านใหม่',
    html: `<div class="form-grid swal-left">
      <label class="field"><span>รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)</span><input type="password" id="rp-pass" class="input" autocomplete="new-password"></label>
      <label class="field"><span>ยืนยันรหัสผ่านใหม่</span><input type="password" id="rp-pass2" class="input" autocomplete="new-password"></label></div>`,
    showCancelButton: true, confirmButtonText: 'บันทึกรหัสผ่านใหม่', cancelButtonText: 'ยกเลิก', focusConfirm: false, showLoaderOnConfirm: true,
    didOpen: () => $('#rp-pass').focus(),
    preConfirm: async () => {
      const p = $('#rp-pass').value;
      if (p.length < 6) return Swal.showValidationMessage('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
      if (p !== $('#rp-pass2').value) return Swal.showValidationMessage('รหัสผ่านไม่ตรงกัน');
      try {
        const res = await api('resetPassword', m[1], p);
        if (!res.success) return Swal.showValidationMessage(res.message);
        return res;
      } catch (e) { return Swal.showValidationMessage(e.message); }
    },
    allowOutsideClick: () => !Swal.isLoading(),
  });
  if (r.isConfirmed && r.value) {
    S.session = null; store.del('stock_session');
    if (r.value.email) $('#login-user').value = r.value.email;
    await Swal.fire({ icon: 'success', title: 'สำเร็จ', text: r.value.message });
    $('#login-pass').focus();
  }
  if (S.session && S.session.token) showApp();
  return true;
}

async function logout() {
  try { await api('logout'); } catch (e) {}
  stopRealtime();
  clearInterval(autoTimer);
  S.session = null; store.del('stock_session');
  location.hash = '';
  showLogin();
}

function openAccountMenu() {
  const s = S.session;
  Swal.fire({
    html: `<div class="swal-left" style="display:flex;gap:14px;align-items:center;margin-bottom:16px">
        <label class="avatar-edit" title="เปลี่ยนรูปโปรไฟล์">${avatarHtml(s.displayName || s.username, s.avatar, 64)}
          <span class="avatar-cam"><i class="bi bi-camera-fill"></i></span>
          <input type="file" id="am-file" accept="image/png,image/jpeg,image/webp" hidden></label>
        <div><strong>${esc(s.displayName || s.username)}</strong><div class="muted small">${esc(s.username)} · ${esc(s.role)}</div>
          ${s.email ? `<div class="muted small">${esc(s.email)}</div>` : ''}</div></div>
      <div style="display:grid;gap:8px">
        <button class="btn btn-ghost btn-block" id="am-photo"><i class="bi bi-person-bounding-box"></i> ${s.avatar ? 'เปลี่ยนรูปโปรไฟล์' : 'เพิ่มรูปโปรไฟล์'}</button>
        ${s.avatar ? '<button class="btn btn-ghost btn-block" id="am-photo-del"><i class="bi bi-trash3"></i> ลบรูปโปรไฟล์</button>' : ''}
        <button class="btn btn-ghost btn-block" id="am-mail"><i class="bi bi-envelope"></i> อีเมล & การแจ้งเตือน</button>
        <button class="btn btn-ghost btn-block" id="am-fs"><i class="bi bi-fonts"></i> ขนาดตัวอักษร: ${FS_LEVELS[(+document.documentElement.dataset.fs || 3) - 1]}</button>
        <button class="btn btn-ghost btn-block" id="am-pass"><i class="bi bi-key"></i> เปลี่ยนรหัสผ่าน</button>
        <button class="btn btn-danger-ghost btn-block" id="am-logout"><i class="bi bi-box-arrow-right"></i> ออกจากระบบ</button>
      </div>`,
    showConfirmButton: false, showCloseButton: true, width: 360,
    didOpen: () => {
      $('#am-photo').onclick = () => $('#am-file').click();
      $('#am-file').onchange = e => { const f = e.target.files[0]; if (f) { Swal.close(); uploadAvatar(f); } };
      if ($('#am-photo-del')) $('#am-photo-del').onclick = () => { Swal.close(); saveAvatar('', 'ลบรูปโปรไฟล์แล้ว'); };
      $('#am-pass').onclick = () => { Swal.close(); changePassword(); };
      $('#am-fs').onclick = () => { Swal.close(); pickFontSize(); };
      $('#am-mail').onclick = () => { Swal.close(); editMyEmail(); };
      $('#am-logout').onclick = () => { Swal.close(); logout(); };
    },
  });
}

// อีเมลเข้าสู่ระบบ (เปลี่ยนต้องใส่รหัสผ่าน) + อีเมลรับแจ้งเตือนแยกต่างหาก
async function editMyEmail() {
  let me; try { me = await api('getMe'); } catch (e) { return fail(e); }
  const r = await Swal.fire({
    title: 'อีเมล & การแจ้งเตือน',
    html: `<div class="form-grid swal-left">
      <label class="field"><span>อีเมลเข้าสู่ระบบ</span><input id="me-email" type="email" class="input" value="${esc(me.email)}" autocomplete="off"></label>
      <label class="field" id="me-pw-wrap" hidden><span>รหัสผ่านปัจจุบัน (ยืนยันการเปลี่ยนอีเมลเข้าสู่ระบบ)</span><input id="me-pw" type="password" class="input" autocomplete="current-password"></label>
      <label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" id="me-alert"${me.emailAlert ? ' checked' : ''}> รับอีเมลแจ้งเตือนสต็อก</label>
      <label class="field"><span>อีเมลรับแจ้งเตือน (เว้นว่าง = ใช้อีเมลเข้าสู่ระบบ)</span><input id="me-aemail" type="email" class="input" value="${esc(me.alertEmail)}" placeholder="${esc(me.email)}" autocomplete="off"></label></div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', focusConfirm: false,
    didOpen: () => { $('#me-email').oninput = () => { $('#me-pw-wrap').hidden = $('#me-email').value.trim().toLowerCase() === me.email; }; },
    preConfirm: () => {
      const d = { email: $('#me-email').value.trim().toLowerCase(), password: $('#me-pw').value, emailAlert: $('#me-alert').checked, alertEmail: $('#me-aemail').value.trim().toLowerCase() };
      if (!looksEmail(d.email)) return Swal.showValidationMessage('รูปแบบอีเมลเข้าสู่ระบบไม่ถูกต้อง');
      if (d.alertEmail && !looksEmail(d.alertEmail)) return Swal.showValidationMessage('รูปแบบอีเมลรับแจ้งเตือนไม่ถูกต้อง');
      if (d.email !== me.email && !d.password) return Swal.showValidationMessage('กรุณาใส่รหัสผ่านเพื่อยืนยันการเปลี่ยนอีเมลเข้าสู่ระบบ');
      return d;
    },
  });
  if (!r.isConfirmed) return;
  try {
    const res = await api('updateMyProfile', r.value);
    if (!res.success) return Swal.fire({ icon: 'error', title: res.message });
    saveSession({ email: res.profile.email });
    toast('บันทึกแล้ว');
    if (currentPage === 'users') renderUsers();
  } catch (e) { fail(e); }
}

// ย่อรูปเป็นสี่เหลี่ยมจัตุรัส 256px (ครอปตรงกลาง) แล้วเก็บเป็น JPEG
function resizeImage(file, size = 256) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP'));
    if (file.size > 15 * 1024 * 1024) return reject(new Error('ไฟล์ใหญ่เกิน 15 MB'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas'); c.width = c.height = size;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('เปิดไฟล์รูปไม่ได้')); };
    img.src = url;
  });
}
async function saveAvatar(avatar, msg) {
  try {
    const r = await api('updateMyProfile', { avatar });
    if (!r.success) return Swal.fire({ icon: 'error', title: r.message });
    saveSession({ avatar: r.profile.avatar });
    toast(msg);
    if (currentPage === 'users') renderUsers();
  } catch (e) { fail(e); }
}
async function uploadAvatar(file) {
  let data;
  try { data = await resizeImage(file); } catch (e) { return Swal.fire({ icon: 'error', title: e.message }); }
  const r = await Swal.fire({
    title: 'ใช้รูปนี้เป็นรูปโปรไฟล์?',
    html: `<div style="display:flex;justify-content:center">${avatarHtml('', data, 128)}</div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก',
  });
  if (r.isConfirmed) saveAvatar(data, 'อัปเดตรูปโปรไฟล์แล้ว');
}
if ($('#tb-sec')) $('#tb-sec').addEventListener('click', pickSection);
$('#sb-user').addEventListener('click', openAccountMenu);
$('#btn-mobile-user').addEventListener('click', openAccountMenu);

async function changePassword() {
  const r = await Swal.fire({
    title: 'เปลี่ยนรหัสผ่าน',
    html: `<div class="form-grid swal-left">
      <label class="field"><span>รหัสผ่านเดิม</span><input type="password" id="cp-old" class="input" autocomplete="current-password"></label>
      <label class="field"><span>รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)</span><input type="password" id="cp-new" class="input" autocomplete="new-password"></label>
      <label class="field"><span>ยืนยันรหัสผ่านใหม่</span><input type="password" id="cp-new2" class="input" autocomplete="new-password"></label></div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', focusConfirm: false,
    preConfirm: () => {
      const o = $('#cp-old').value, n = $('#cp-new').value;
      if (!o || !n) return Swal.showValidationMessage('กรุณากรอกข้อมูลให้ครบ');
      if (n.length < 6) return Swal.showValidationMessage('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
      if (n !== $('#cp-new2').value) return Swal.showValidationMessage('รหัสผ่านใหม่ไม่ตรงกัน');
      return { o, n };
    },
  });
  if (!r.isConfirmed) return;
  try {
    const res = await api('changePassword', r.value.o, r.value.n);
    Swal.fire({ icon: res.success ? 'success' : 'error', title: res.message });
  } catch (e) { fail(e); }
}

$('#bn-more').addEventListener('click', () => {
  const items = [
    ['docs', 'journal-text', 'ประวัติเอกสาร'], ['reorder', 'cart3', 'สินค้าที่ต้องสั่งซื้อ'], ['count', 'clipboard-check', 'ตรวจนับสต็อก'], ['report', 'bar-chart-line', 'รายงานความเคลื่อนไหว'],
    ...(window.PRO_MENU ? window.PRO_MENU() : []),
    ['system', 'gear', 'ตั้งค่าระบบ'],
  ].filter(i => pageOk(i[0]) && (!i[3] || can(i[3]))).map(i => i[0] === 'docs' ? [i[0], i[1], PAGES.docs.title] : i);
  Swal.fire({
    title: 'เมนู',
    html: `<div style="display:grid;gap:8px">${items.map(i => `<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/${i[0]}" onclick="Swal.close()"><i class="bi bi-${i[1]}"></i> ${i[2]}</a>`).join('')}
      <button class="btn btn-ghost btn-block" style="justify-content:flex-start" onclick="Swal.close();changePassword()"><i class="bi bi-key"></i> เปลี่ยนรหัสผ่าน</button>
      <button class="btn btn-danger-ghost btn-block" style="justify-content:flex-start" onclick="Swal.close();logout()"><i class="bi bi-box-arrow-right"></i> ออกจากระบบ</button></div>`,
    showConfirmButton: false, showCloseButton: true, width: 380,
  });
});

// ขนาดตัวอักษร 5 ระดับ — ตั้งแยกแต่ละบัญชี (เก็บที่เซิร์ฟเวอร์ + จำในเครื่องเพื่อเปิดแอปได้ทันที)
const FS_LEVELS = ['เล็กมาก', 'เล็ก', 'ปกติ', 'ใหญ่', 'ใหญ่มาก'];
const fsKey = () => S.session ? `stock_fs_${TENANT || 'main'}_${S.session.username}` : '';
function applyFontSize(n, save) {
  n = Math.min(5, Math.max(1, +n || 3));
  document.documentElement.dataset.fs = String(n);
  try { localStorage.setItem('stock_fs', String(n)); if (fsKey()) localStorage.setItem(fsKey(), String(n)); } catch (e) {}
  if (S.session) S.session.fontSize = n;
  if (save && S.session) { saveSession({ fontSize: n }); api('updateMyProfile', { fontSize: n }).catch(() => {}); }
  if (currentPage === 'dashboard') renderChart();
}
function loadMyFontSize() {
  let n = S.session && S.session.fontSize;
  if (!n) try { n = localStorage.getItem(fsKey()); } catch (e) {}
  applyFontSize(n || 3);
}
function pickFontSize() {
  const before = document.documentElement.dataset.fs || '3';
  Swal.fire({
    title: 'ขนาดตัวอักษร',
    html: `<div class="fs-opts swal-left">${FS_LEVELS.map((t, i) => `<button class="btn btn-ghost btn-block${String(i + 1) === before ? ' active' : ''}" data-fs="${i + 1}">
      <span style="font-size:${[0.875, 0.9375, 1, 1.125, 1.25][i]}em">ก</span> ${t}</button>`).join('')}</div>
      <div class="small muted" style="margin-top:10px">ตั้งเฉพาะบัญชีของคุณ · ใช้ได้ทุกเครื่องที่เข้าบัญชีนี้</div>`,
    showCancelButton: true, confirmButtonText: 'ใช้ขนาดนี้', cancelButtonText: 'ยกเลิก', width: 360,
    didOpen: () => $$('.fs-opts [data-fs]').forEach(b => b.onclick = () => {
      $$('.fs-opts [data-fs]').forEach(x => x.classList.toggle('active', x === b));
      document.documentElement.dataset.fs = b.dataset.fs;
    }),
  }).then(r => r.isConfirmed ? applyFontSize(document.documentElement.dataset.fs, true) : applyFontSize(before));
}

// theme
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('stock_theme', t); } catch (e) {}
  $('#btn-theme i').className = t === 'dark' ? 'bi bi-sun' : 'bi bi-moon';
  if (currentPage === 'dashboard') renderChart();
}
$('#btn-theme').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
$('#btn-refresh').addEventListener('click', () => loadAll(false));

// auto refresh (สำรอง ถ้าเรียลไทม์ใช้ไม่ได้)
let autoTimer = null;
function startAutoRefresh() {
  clearInterval(autoTimer);
  autoTimer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (RT.connected && Date.now() - S.lastLoad < 300000) return;
    if (!S.loading) loadAll(true);
  }, 30000);
  startRealtime();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.session && !S.loading && Date.now() - S.lastLoad > 30000) loadAll(true);
});

// ---------------------------------------------------------------- global search
(() => {
  const input = $('#global-search'), box = $('#global-search-results');
  const run = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { box.classList.add('hidden'); return; }
    const prods = productTotals();
    const seen = new Set();
    const hits = [];
    for (const p of S.products) {
      if (hits.length >= 8) break;
      if (p.name.toLowerCase().includes(q) || String(p.barcode).toLowerCase().includes(q)) { hits.push(p); seen.add(p.barcode); }
    }
    for (const i of S.inventory) {
      if (hits.length >= 8) break;
      if (!seen.has(i.barcode) && String(i.lot).toLowerCase().includes(q)) { hits.push({ barcode: i.barcode, name: i.name, lot: i.lot }); seen.add(i.barcode); }
    }
    box.innerHTML = hits.length ? hits.map(h => {
      const t = prods.find(p => p.barcode === h.barcode);
      return `<div class="dd-item" data-bc="${esc(h.barcode)}"><div class="dd-main"><strong>${esc(h.name)}</strong><small class="mono">${esc(h.barcode)}${h.lot ? ' · Lot ' + esc(h.lot) : ''}</small></div><span class="dd-qty">${t ? fmt(t.qty) : '<span class="muted">หมด</span>'}</span></div>`;
    }).join('') : '<div class="dd-empty">ไม่พบสินค้า</div>';
    box.classList.remove('hidden');
  };
  input.addEventListener('input', debounce(run, 120));
  input.addEventListener('focus', run);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const f = $('.dd-item', box); if (f) f.click(); }
    if (e.key === 'Escape') { box.classList.add('hidden'); input.blur(); }
  });
  box.addEventListener('mousedown', e => {
    const it = e.target.closest('.dd-item');
    if (!it) return;
    e.preventDefault();
    box.classList.add('hidden'); input.value = '';
    openStockCard(it.dataset.bc);
  });
  document.addEventListener('click', e => { if (!e.target.closest('.tb-search')) box.classList.add('hidden'); });
})();

// ---------------------------------------------------------------- drawer
function openDrawer(title, sub, html) {
  $('#drawer-title').textContent = title;
  $('#drawer-sub').innerHTML = sub || '';
  $('#drawer-body').innerHTML = html;
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#drawer-backdrop').classList.remove('hidden');
  $('#drawer-body').scrollTop = 0;
}
function closeDrawer() {
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#drawer-backdrop').classList.add('hidden');
}
$('#drawer-close').addEventListener('click', closeDrawer);
$('#drawer-backdrop').addEventListener('click', closeDrawer);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#drawer').classList.contains('open') && !Swal.isVisible()) closeDrawer(); });

async function openStockCard(barcode) {
  openDrawer('กำลังโหลด...', '', '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลดข้อมูล</div>');
  try {
    const c = await api('getStockCard', barcode);
    if (!c) { openDrawer('ไม่พบข้อมูล', '', empty('ยังไม่มีการเคลื่อนไหวของสินค้านี้')); return; }
    const active = c.lots.filter(l => l.qty > 0).sort((a, b) => String(a.exp).localeCompare(String(b.exp)));
    const gone = c.lots.filter(l => !(l.qty > 0)).sort((a, b) => String(b.exp).localeCompare(String(a.exp))); // Lot ที่หมดแล้ว (ซ่อนไว้ กดเลือกดูได้)
    const ropState = c.reorderPoint > 0 ? (c.total <= c.reorderPoint ? `<b style="color:var(--crit)">${fmt(c.reorderPoint)}</b> <small class="muted">(ต่ำกว่าแล้ว)</small>` : `<b>${fmt(c.reorderPoint)}</b>`) : '<b class="muted">-</b>';
    openDrawer(c.name, `<span class="mono">${esc(c.barcode)}</span> · ${esc(c.category || '-')}`, `
      <div class="dl">
        <div><span>คงเหลือรวม</span><b>${fmt(c.total)}</b></div>
        <div><span>Lot ที่มีของ</span><b>${active.length}</b></div>
        <div><span>จุดสั่งซื้อ</span>${ropState}</div>
      </div>
      <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div><span class="muted small">ตรวจนับล่าสุด</span><div>${c.lastCount ? `${lastCountHtml(c.lastCount)}` : lastCountHtml(null)}</div></div>
        <div class="row-gap">${c.lastCount ? `<button class="btn btn-ghost btn-sm" id="sc-count"><i class="bi bi-clipboard-check"></i> ${esc(c.lastCount.countNo)}</button>` : ''}
          <button class="btn btn-ghost btn-sm" id="sc-print"><i class="bi bi-printer"></i> พิมพ์ Stock Card</button></div>
      </div>
      <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <svg id="sc-barcode"></svg>
        <div class="row-gap">
          <button class="btn btn-ghost btn-sm" id="sc-dl"><i class="bi bi-download"></i> บาร์โค้ด</button>
          ${can('Staff') ? `<a class="btn btn-primary btn-sm" href="#/move?mode=IN&bc=${encodeURIComponent(c.barcode)}">รับเข้า</a>
          <a class="btn btn-out btn-sm" href="#/move?mode=OUT&bc=${encodeURIComponent(c.barcode)}">เบิกออก</a>` : ''}
        </div>
      </div>
      <div class="card p0"><div class="card-head pad" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3>Lot คงเหลือ</h3>
        ${gone.length ? `<label class="check small"><input type="checkbox" id="sc-gone"> แสดง Lot ที่หมดแล้ว (${gone.length})</label>` : ''}</div>
        <div class="table-wrap">${active.length || gone.length ? `<table class="tbl"><thead><tr><th>Lot</th><th>วันหมดอายุ</th><th>คลัง</th><th>สถานะ</th><th class="num">คงเหลือ</th></tr></thead><tbody>
          ${active.map(l => `<tr><td class="mono">${esc(l.lot)}</td><td class="nowrap">${fmtDate(l.exp)}${countdown(l.days, l.status)}</td><td><span class="tag-wh">${esc(l.warehouse || '-')}</span></td><td>${badge(l.status)}</td><td class="num qty-strong">${fmt(l.qty)}</td></tr>`).join('')}
          ${active.length ? '' : `<tr><td colspan="5" class="muted" style="text-align:center">ไม่มีของคงเหลือ</td></tr>`}
          ${gone.map(l => `<tr class="sc-gone hidden" style="opacity:.6"><td class="mono">${esc(l.lot)}</td><td class="nowrap">${fmtDate(l.exp)}</td><td><span class="tag-wh">${esc(l.warehouse || '-')}</span></td><td>${badge(DEPLETED)}</td><td class="num">0</td></tr>`).join('')}
        </tbody></table>` : empty('ไม่มีของคงเหลือ')}</div></div>
      <div class="card p0"><div class="card-head pad"><h3>ประวัติการเคลื่อนไหว (บัตรคุมสินค้า)</h3></div>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>วันที่</th><th>ประเภท</th><th>Lot</th><th>วันหมดอายุ</th><th>คลัง</th><th class="num">จำนวน</th><th class="num">คงเหลือ</th><th>ผู้ทำ</th></tr></thead><tbody>
          ${c.moves.slice(0, 200).map(m => `<tr><td class="nowrap">${fmtDate(m.date)}${m.docNo ? `<div class="small"><a href="#" data-doc="${esc(m.docNo)}">${esc(m.docNo)}</a></div>` : ''}</td><td>${typeBadge(m.type)}</td>
            <td class="mono">${esc(m.lot)}</td><td class="nowrap">${fmtDate(m.exp)}</td><td><span class="tag-wh">${esc(m.warehouse || '-')}</span></td>
            <td class="num qty-strong" style="color:${m.type === 'IN' ? 'var(--blue)' : 'var(--out)'}">${m.type === 'IN' ? '+' : '−'}${fmt(m.qty)}</td><td class="num">${fmt(m.balance)}</td>
            <td class="small">${esc(m.user)}${m.note ? `<div class="muted">${esc(m.note)}</div>` : ''}</td></tr>`).join('')}
        </tbody></table></div></div>`);
    try { JsBarcode('#sc-barcode', c.barcode, { format: 'CODE128', height: 46, fontSize: 13, margin: 0, background: 'transparent', lineColor: getComputedStyle(document.body).color }); } catch (e) { $('#sc-barcode').remove(); }
    $('#sc-dl').onclick = () => downloadBarcode(c.barcode, c.name);
    $('#sc-print').onclick = () => askStockCards(c.barcode);
    if ($('#sc-gone')) $('#sc-gone').onchange = e => $$('.sc-gone').forEach(tr => tr.classList.toggle('hidden', !e.target.checked));
    if ($('#sc-count')) $('#sc-count').onclick = () => openCount(c.lastCount.countNo);
    $$('#drawer-body [data-doc]').forEach(a => a.onclick = ev => { ev.preventDefault(); openDocument(a.dataset.doc); });
    $$('#drawer-body a[href^="#/move"]').forEach(a => a.addEventListener('click', closeDrawer));
  } catch (e) { closeDrawer(); fail(e); }
}

// ตัดชื่อสินค้าเป็นหลายบรรทัด — ภาษาไทยไม่มีเว้นวรรคระหว่างคำ จึงใช้ตัวแบ่งคำของเบราว์เซอร์ (ไม่มีก็แบ่งตามช่องว่าง)
function wrapName(cx, name, width) {
  const seg = window.Intl && Intl.Segmenter;
  const words = seg ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(name)].map(x => x.segment) : name.split(/(\s+)/);
  const fits = t => cx.measureText(t.trim()).width <= width, lines = []; let cur = '';
  for (const w of words) for (const part of fits(w) ? [w] : nameChars(w)) {
    if (cur.trim() && !fits(cur + part)) { lines.push(cur.trim()); cur = ''; }
    cur += part;
  }
  if (cur.trim()) lines.push(cur.trim());
  return lines;
}
const nameChars = w => window.Intl && Intl.Segmenter ? [...new Intl.Segmenter('th').segment(w)].map(x => x.segment) : [...w];
const nameFont = px => `600 ${px}px "IBM Plex Sans Thai", sans-serif`;
// รูปบาร์โค้ด (PNG) พร้อมชื่อสินค้ากำกับด้านบน — ชื่อยาวตัดขึ้นบรรทัดใหม่ ไม่ย่อหรือตัดทิ้ง
async function barcodeImage(bc, name) {
  const bars = document.createElement('canvas');
  JsBarcode(bars, bc, { format: 'CODE128', displayValue: true, fontSize: 18, margin: 12 });
  name = String(name || '').trim();
  if (!name) return bars;
  const font = nameFont(20), W = Math.max(bars.width, 320), LH = 30;
  try { await document.fonts.load(font, name); } catch (e) {}
  const cv = document.createElement('canvas'); let cx = cv.getContext('2d'); cx.font = font;
  const lines = wrapName(cx, name, W - 24), top = 12 + lines.length * LH;
  cv.width = W; cv.height = top + bars.height;
  cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.fillStyle = '#000'; cx.font = font; cx.textAlign = 'center'; cx.textBaseline = 'middle';
  lines.forEach((t, i) => cx.fillText(t, W / 2, 12 + LH * i + LH / 2));
  cx.drawImage(bars, Math.round((W - bars.width) / 2), top);
  return cv;
}
// สติกเกอร์ 50 × 30 มม. (1 หน้า = 1 ดวง): ชื่อสินค้าเป็นรูป (ฟอนต์ใน PDF ไม่มีภาษาไทย) ส่วนแถบบาร์โค้ดวาดเป็นเส้นเวกเตอร์ พิมพ์คมทุกความละเอียด
const STICKER = { w: 50, h: 30 };
async function drawStickers(pdf, p, copies) {
  const enc = {}; JsBarcode(enc, p.barcode, { format: 'CODE128' });
  const bits = enc.encodings.map(e => e.data).join(''), name = String(p.name || '').trim(), px = 24;   // 24 จุด/มม. ≈ 600 dpi
  // ความกว้างแถบ: เผื่อขอบขาวข้างละ 10 หน่วย และปัดลงให้ลงตัวกับหัวพิมพ์ 203 dpi (0.125 มม./จุด)
  let m = Math.min(0.5, (STICKER.w - 0.4) / (bits.length + 20)); if (m >= 0.25) m = Math.floor(m / 0.125 + 1e-6) * 0.125;
  let img = '', nameH = 0;
  if (name) {
    try { await document.fonts.load(nameFont(20), name); } catch (e) {}
    const cv = document.createElement('canvas'), W = (STICKER.w - 4) * px; let cx = cv.getContext('2d'), size = 3.3, max = 2;
    cx.font = nameFont(size * px); let lines = wrapName(cx, name, W);
    if (lines.length > 2) { size = 2.7; max = 3; cx.font = nameFont(size * px); lines = wrapName(cx, name, W); }
    if (lines.length > max) { lines.length = max; let t = nameChars(lines[max - 1]); while (t.length && cx.measureText(t.join('') + '…').width > W) t.pop(); lines[max - 1] = t.join('') + '…'; }
    const LH = size * 1.4; nameH = lines.length * LH;
    cv.width = W; cv.height = Math.round(nameH * px); cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.fillStyle = '#000'; cx.font = nameFont(size * px); cx.textAlign = 'center'; cx.textBaseline = 'middle';
    lines.forEach((t, i) => cx.fillText(t, W / 2, (i + 0.5) * LH * px));
    img = cv.toDataURL('image/jpeg', 0.95); cv.width = cv.height = 0;
  }
  const x0 = (STICKER.w - bits.length * m) / 2, y0 = 1.5 + nameH + 0.8, y1 = STICKER.h - 5;
  for (let c = 0; c < copies; c++) {
    pdf.addPage([STICKER.w, STICKER.h], 'landscape');
    if (img) pdf.addImage(img, 'JPEG', 2, 1.5, STICKER.w - 4, nameH, 'n_' + p.barcode, 'FAST');
    pdf.setFillColor(0, 0, 0);
    for (const b of bits.matchAll(/1+/g)) pdf.rect(x0 + b.index * m, y0, b[0].length * m, y1 - y0, 'F');
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(0);
    pdf.text(String(p.barcode), STICKER.w / 2, STICKER.h - 1.8, { align: 'center', maxWidth: STICKER.w - 3 });
  }
}
const barcodeFile = (bc, name) => { const safe = String(name || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60); return `barcode_${safe ? safe + '_' : ''}${String(bc).replace(/[\\/:*?"<>|\s]+/g, '_')}.png`; };
async function downloadBarcode(bc, name) {
  try { saveCanvas(await barcodeImage(bc, name), barcodeFile(bc, name)); } catch (e) { fail(new Error('สร้างบาร์โค้ดไม่ได้: ' + e.message)); }
}
// รวมไฟล์เป็น .zip แบบไม่บีบอัด (PNG บีบมาแล้ว) — ชื่อไฟล์ภาษาไทยใช้ธง UTF-8
function makeZip(files) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
  const rec = list => { const v = new DataView(new ArrayBuffer(list.reduce((s, x) => s + x[0], 0))); let p = 0; for (const [n, x] of list) { n === 4 ? v.setUint32(p, x, true) : v.setUint16(p, x, true); p += n; } return new Uint8Array(v.buffer); };
  const body = [], dir = []; let pos = 0, dirSize = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), n = f.data.length, common = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, day], [4, crc(f.data)], [4, n], [4, n], [2, name.length], [2, 0]];
    body.push(rec([[4, 0x04034b50], ...common]), name, f.data);
    dir.push(rec([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]), name);
    pos += 30 + name.length + n; dirSize += 46 + name.length;
  }
  return new Blob([...body, ...dir, rec([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, dirSize], [4, pos], [2, 0]])], { type: 'application/zip' });
}
// kind: 'pdf' = สติกเกอร์ 50 × 30 มม. หน้าละ 1 ดวง · 'zip' = รูป PNG แยกไฟล์ต่อสินค้า
async function saveBarcodes(list, kind, copies = 1) {
  loading('กำลังสร้างบาร์โค้ด...');
  const step = n => { const t = Swal.getTitle(); if (t) t.textContent = `กำลังสร้างบาร์โค้ด ${n}/${list.length}`; return new Promise(r => setTimeout(r)); };
  const bad = [], files = []; let pdf = null;
  try {
    if (kind === 'pdf') {   // ขอเอกสาร jsPDF จาก html2pdf (ไม่ได้เปิดให้เรียกตรง ๆ) แล้ววางรูปเอง จึงทำได้หลายร้อยรายการโดยไม่กินหน่วยความจำ
      const el = document.createElement('div'); el.style.height = '10px';
      pdf = await html2pdf().set({ jsPDF: { unit: 'mm', format: [STICKER.w, STICKER.h], orientation: 'landscape' } }).from(el).toPdf().get('pdf');
    }
    for (let i = 0; i < list.length; i++) {
      if (i % 10 === 0) await step(i + 1);
      const p = list[i]; let cv;
      try { if (pdf) await drawStickers(pdf, p, copies); else cv = await barcodeImage(p.barcode, p.name); } catch (e) { bad.push(p); continue; }   // รหัสที่มีอักษรไทย ฯลฯ ทำเป็นแถบไม่ได้
      if (cv) { files.push({ name: barcodeFile(p.barcode, p.name), data: new Uint8Array(await (await new Promise(r => cv.toBlob(r, 'image/png'))).arrayBuffer()) }); cv.width = cv.height = 0; }
    }
    if (bad.length === list.length) throw new Error('รหัสของสินค้าที่เลือกทำเป็นบาร์โค้ดไม่ได้');
    if (pdf) pdf.deletePage(1);
    Swal.close();
    await saveFile(pdf ? pdf.output('blob') : makeZip(files), `บาร์โค้ดสินค้า_${isoDate()}.${kind}`);
    if (bad.length) await Swal.fire({ icon: 'warning', title: `ข้ามไป ${bad.length} รายการ`, html: `รหัสมีตัวอักษรที่ทำเป็นบาร์โค้ดไม่ได้<br><small>${bad.slice(0, 10).map(p => `${esc(p.name)} (${esc(p.barcode)})`).join('<br>')}${bad.length > 10 ? '<br>…' : ''}</small>` });
  } catch (e) { fail(e); }
}
// หน้าต่างเลือกสินค้าที่จะดาวน์โหลดบาร์โค้ด (ทั้งหมด หรือบางรายการ)
async function askBarcodes() {
  const have = new Set(S.inventory.filter(i => i.qty > 0).map(i => i.barcode)), picked = new Set();
  const prods = S.products.filter(p => p.barcode).sort((a, b) => a.name.localeCompare(b.name, 'th'));
  if (!prods.length) return toast('ยังไม่มีสินค้าในระบบ', 'warning');
  let shown = [];
  const chosen = () => { if (picked.size) return true; Swal.showValidationMessage('กรุณาเลือกสินค้าอย่างน้อย 1 รายการ'); return false; };
  const done = () => { if (!chosen()) return false; return { list: prods.filter(p => picked.has(p.barcode)), copies: Math.min(50, Math.max(1, Math.round(num($('#bc-copies').value)) || 1)) }; };
  const r = await Swal.fire({
    title: 'ดาวน์โหลดบาร์โค้ดสินค้า', width: 560, focusConfirm: false,
    html: `<div class="swal-left bc-pick">
      <input class="input" id="bc-q" placeholder="ค้นหาชื่อสินค้า หรือบาร์โค้ด" aria-label="ค้นหาสินค้า" autocomplete="off">
      <div class="bc-bar"><label class="check"><input type="checkbox" id="bc-all"> <span id="bc-all-t"></span></label><label class="check"><input type="checkbox" id="bc-have"> เฉพาะที่มีของ</label></div>
      <div class="bc-list" id="bc-list"></div>
      <div class="bc-bar"><b id="bc-n" role="status"></b><label class="bc-copies">พิมพ์สินค้าละ <input class="input input-sm" id="bc-copies" type="number" inputmode="numeric" min="1" max="50" value="1"> ดวง</label></div>
      <p class="hint"><i class="bi bi-printer"></i> สติกเกอร์ 50 × 30 มม. หน้าละ 1 ดวง ตอนพิมพ์ให้เลือกกระดาษ 50 × 30 มม. และขนาดจริง (100%)</p></div>`,
    showCancelButton: true, showDenyButton: true, cancelButtonText: 'ยกเลิก', confirmButtonText: '<i class="bi bi-file-earmark-pdf"></i> PDF สติกเกอร์', denyButtonText: '<i class="bi bi-file-earmark-zip"></i> รูปแยกไฟล์ (ZIP)',
    customClass: { denyButton: 'swal-deny-dark' }, preConfirm: done, preDeny: done,
    didOpen: () => {
      const count = () => {
        const n = shown.filter(p => picked.has(p.barcode)).length, all = $('#bc-all');
        all.checked = !!shown.length && n === shown.length; all.indeterminate = n > 0 && n < shown.length; all.disabled = !shown.length;
        $('#bc-n').textContent = `เลือกแล้ว ${picked.size} รายการ`; if (picked.size) Swal.resetValidationMessage();
      };
      const draw = () => {
        const q = $('#bc-q').value.trim().toLowerCase(), only = $('#bc-have').checked;
        shown = prods.filter(p => (!only || have.has(p.barcode)) && (!q || p.name.toLowerCase().includes(q) || String(p.barcode).toLowerCase().includes(q)));
        $('#bc-all-t').textContent = `เลือกทั้งหมด${q || only ? 'ที่แสดง' : ''} (${shown.length})`;
        $('#bc-list').innerHTML = shown.map((p, i) => `<label class="check"><input type="checkbox" data-i="${i}" ${picked.has(p.barcode) ? 'checked' : ''}><span><b>${esc(p.name)}</b><small class="mono">${esc(p.barcode)}</small></span></label>`).join('') || '<div class="dd-empty">ไม่พบสินค้า</div>';
        count();
      };
      $('#bc-q').addEventListener('input', draw); $('#bc-have').addEventListener('change', draw);
      $('#bc-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } });
      $('#bc-all').addEventListener('change', e => { shown.forEach(p => e.target.checked ? picked.add(p.barcode) : picked.delete(p.barcode)); draw(); });
      $('#bc-list').addEventListener('change', e => { const p = shown[+e.target.dataset.i]; if (!p) return; e.target.checked ? picked.add(p.barcode) : picked.delete(p.barcode); count(); });
      draw();
    },
  });
  if (r.isConfirmed || r.isDenied) await saveBarcodes(r.value.list, r.isConfirmed ? 'pdf' : 'zip', r.value.copies);
}
if ($('#inv-barcodes')) $('#inv-barcodes').addEventListener('click', askBarcodes);

async function openDocument(docNo) {
  if (/^CNT-/.test(docNo)) return openCount(docNo);          // เอกสารปรับยอดจากการตรวจนับ
  try {
    const d = await api('getDocument', docNo);
    if (!d) return fail(new Error('ไม่พบเอกสาร'));
    const total = d.items.reduce((s, i) => s + i.qty, 0);
    openDrawer(d.docNo, `${typeBadge(d.type)} &nbsp;${fmtDate(d.date)} · โดย ${esc(d.user)}`, `
      <div class="dl">
        <div><span>ประเภท</span><b>${d.type === 'IN' ? 'รับเข้า' : 'เบิกออก'}</b></div>
        <div><span>จำนวนรายการ</span><b>${d.items.length}</b></div>
        <div><span>รวมจำนวน</span><b>${fmt(total)}</b></div>
      </div>
      ${d.items[0].note ? `<div class="card"><span class="muted small">หมายเหตุ</span><div>${esc(d.items[0].note)}</div></div>` : ''}
      <div class="card p0"><div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>สินค้า</th><th>Lot</th><th>วันหมดอายุ</th><th>คลัง</th><th class="num">จำนวน</th></tr></thead><tbody>
        ${d.items.map((i, n) => `<tr><td class="muted">${n + 1}</td><td class="prod-cell"><strong>${esc(i.name)}</strong><small class="mono">${esc(i.barcode)}</small></td>
          <td class="mono">${esc(i.lot)}</td><td class="nowrap">${fmtDate(i.exp)}</td><td><span class="tag-wh">${esc(i.warehouse || '-')}</span></td><td class="num qty-strong">${fmt(i.qty)}</td></tr>`).join('')}
      </tbody></table></div></div>
      <button class="btn btn-dark btn-block" id="doc-print"><i class="bi bi-printer"></i> พิมพ์ใบ${d.type === 'IN' ? 'รับ' : 'เบิก'}สินค้า (PDF)</button>
      ${(can('Admin') || (isUserRole() && d.user === S.session.username)) && d.type !== 'TRF' ? '<button class="btn btn-ghost btn-block" id="doc-edit"><i class="bi bi-pencil-square"></i> แก้ไขเอกสารนี้ (ย้อนหลัง)</button>' : ''}`);
    $('#doc-print').onclick = () => printDocSlip(d);
    if ($('#doc-edit')) $('#doc-edit').onclick = () => editDocument(d);
  } catch (e) { fail(e); }
}

// แก้ไขเอกสารรับเข้า/เบิกออกที่บันทึกแล้ว (Admin) — แก้วันที่ จำนวน Lot วันหมดอายุ คลัง หมายเหตุ หรือลบบางบรรทัด
function editDocument(d) {
  const rows = d.items.map(i => ({ ...i, removed: false }));
  const whOpts = v => [...new Set([...S.warehouses, v].filter(Boolean))].map(w => `<option ${w === v ? 'selected' : ''}>${esc(w)}</option>`).join('');
  openDrawer(`แก้ไข ${d.docNo}`, `${typeBadge(d.type)} &nbsp;บันทึกเดิม ${fmtDate(d.date)} · โดย ${esc(d.user)}`, `
    <div class="card">
      <label class="field"><span>วันที่เอกสาร</span><input class="input" type="date" id="de-date" value="${esc(d.date)}" max="${isoDate()}"></label>
      <p class="hint"><i class="bi bi-info-circle"></i> แก้แล้วยอดคงเหลือและ Stock Card จะคำนวณใหม่ตามวันที่ ระบบจะไม่ยอมให้แก้ถ้าทำให้ Lot ใดติดลบ · ทุกการแก้ไขถูกบันทึกในประวัติการใช้งาน</p>
    </div>
    <div id="de-rows"></div>
    <button class="btn btn-primary btn-block" id="de-save"><i class="bi bi-check2-circle"></i> บันทึกการแก้ไข</button>
    <button class="btn btn-ghost btn-block" id="de-cancel">ยกเลิก กลับไปดูเอกสาร</button>
    <button class="btn btn-danger-ghost btn-block" id="de-void"><i class="bi bi-x-octagon"></i> ยกเลิกทั้งเอกสาร (ลบทุกรายการ)</button>`);
  const draw = () => {
    $('#de-rows').innerHTML = rows.map((r, n) => `<div class="card" data-n="${n}"${r.removed ? ' style="opacity:.6"' : ''}>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px"><div class="prod-cell"><strong>${n + 1}. ${esc(r.name)}</strong><small class="mono">${esc(r.barcode)}</small></div>
        <button class="btn btn-ghost btn-sm" data-de-del="${n}">${r.removed ? '<i class="bi bi-arrow-counterclockwise"></i> เอากลับ' : '<i class="bi bi-trash3"></i> ลบบรรทัด'}</button></div>
      ${r.removed ? '<div class="small diff-neg">บรรทัดนี้จะถูกลบเมื่อกดบันทึก</div>' : `<div class="form-grid">
        <label class="field"><span>จำนวน</span><input class="input" type="number" inputmode="decimal" min="0" step="any" data-f="qty" value="${esc(r.qty)}"></label>
        <label class="field"><span>Lot</span><input class="input mono" data-f="lot" value="${esc(r.lot)}"></label>
        <label class="field"><span>วันหมดอายุ</span><input class="input" type="date" data-f="exp" value="${esc(r.exp || '')}"></label>
        <label class="field"><span>คลัง</span><select class="select" data-f="warehouse">${whOpts(r.warehouse)}</select></label>
        <label class="field" style="grid-column:1/-1"><span>หมายเหตุ</span><input class="input" data-f="note" value="${esc(r.note || '')}"></label></div>`}</div>`).join('');
    $$('#de-rows [data-f]').forEach(inp => inp.addEventListener('input', () => { rows[inp.closest('[data-n]').dataset.n][inp.dataset.f] = inp.value; }));
    $$('#de-rows [data-de-del]').forEach(b => b.onclick = () => { const r = rows[b.dataset.deDel]; r.removed = !r.removed; draw(); });
  };
  draw();
  const submit = async (items, confirmHtml, confirmText) => {
    const ok = await Swal.fire({ icon: 'warning', title: confirmText, html: confirmHtml, showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'กลับไปแก้ไข' });
    if (!ok.isConfirmed) return;
    loading('กำลังบันทึก...');
    try {
      const r = await api('updateDocument', { docNo: d.docNo, date: $('#de-date').value, items });
      if (!r.success) return Swal.fire({ icon: 'error', title: 'แก้ไขไม่สำเร็จ', text: r.message });
      docsCache = null;
      await loadAll(true);
      Swal.close(); toast(r.message);
      if (currentPage === 'docs') renderDocs({});
      if (r.cancelled) closeDrawer(); else openDocument(d.docNo);
    } catch (e) { fail(e); }
  };
  $('#de-cancel').onclick = () => openDocument(d.docNo);
  $('#de-save').onclick = () => {
    const keep = rows.filter(r => !r.removed);
    if (!keep.length) return $('#de-void').click();
    const bad = keep.find(r => !(num(r.qty) > 0) || !String(r.lot).trim() || (d.type === 'IN' && !r.exp));
    if (bad) return Swal.fire({ icon: 'warning', title: 'ข้อมูลไม่ครบ', text: `${bad.name}: ต้องมีจำนวนมากกว่า 0 และ Lot${d.type === 'IN' ? ' และวันหมดอายุ' : ''}` });
    const before = d.items.reduce((s, i) => s + i.qty, 0), after = keep.reduce((s, r) => s + num(r.qty), 0);
    const removed = rows.length - keep.length;
    submit(keep.map(r => ({ id: r.id, qty: num(r.qty), lot: String(r.lot).trim(), exp: r.exp || '', warehouse: r.warehouse, note: r.note || '' })),
      `<div class="swal-left">${$('#de-date').value !== d.date ? `วันที่: ${fmtDate(d.date)} → <b>${fmtDate($('#de-date').value)}</b><br>` : ''}
        รวมจำนวน: ${fmt(before)} → <b>${fmt(after)}</b>${removed ? `<br><span class="diff-neg">ลบ ${removed} บรรทัด</span>` : ''}
        <br><span class="muted small">ยอดคงเหลือจะถูกคำนวณใหม่ทันที</span></div>`, `บันทึกการแก้ไข ${d.docNo}?`);
  };
  $('#de-void').onclick = () => submit([], `<div class="swal-left">ลบทุกรายการในเอกสารนี้ (${d.items.length} บรรทัด) ยอด${d.type === 'IN' ? 'รับเข้า' : 'เบิกออก'}จะถูกย้อนกลับ<br><b class="diff-neg">กู้คืนไม่ได้</b> (มีบันทึกในประวัติการใช้งาน)</div>`, `ยกเลิกเอกสาร ${d.docNo}?`);
}

// ---------------------------------------------------------------- DASHBOARD
let dashUrgentTab = 'expiry';
let chartInstance = null;
function renderDashboard() {
  const s = S.session;
  $('#dash-greet').textContent = `สวัสดี, ${s.displayName || s.username}`;
  $('#dash-date').textContent = fmtDateLong();
  if (!S.loaded) { $('#dash-kpis').innerHTML = '<div class="kpi"><span class="muted">กำลังโหลดข้อมูล...</span></div>'; return; }

  const prods = productTotals();
  const lots = S.inventory.length;
  const totalQty = S.inventory.reduce((a, i) => a + i.qty, 0);
  const counts = Object.fromEntries(STATUS_KEYS.map(k => [k, 0]));
  S.inventory.forEach(i => { if (counts[i.status] !== undefined) counts[i.status]++; });
  const nearCrit = counts['Near Expiry'] + counts['Critical'];
  const unmanagedNear = S.inventory.filter(i => i.days <= 90 && i.days >= 0 && !i.managedType).length;
  const ro = reorderList();

  $('#dash-kpis').innerHTML = `
    <a class="kpi k-blue" href="#/inventory"><span class="kpi-label"><i class="bi bi-box-seam"></i> สินค้าคงคลัง</span>
      <span class="kpi-value">${fmt(prods.length)}<small>รายการ</small></span><span class="kpi-foot">${fmt(lots)} Lot · รวม ${fmt(totalQty)} ชิ้น</span></a>
    <a class="kpi k-warn" href="#/alerts"><span class="kpi-label"><i class="bi bi-hourglass-split"></i> ใกล้หมดอายุ (≤ 90 วัน)</span>
      <span class="kpi-value">${fmt(nearCrit)}<small>Lot</small></span><span class="kpi-foot">${unmanagedNear ? `ยังไม่ได้จัดการ ${unmanagedNear} Lot` : 'จัดการครบแล้ว'}</span></a>
    <a class="kpi k-crit" href="#/inventory?status=Expired"><span class="kpi-label"><i class="bi bi-x-octagon"></i> หมดอายุแล้ว</span>
      <span class="kpi-value">${fmt(counts['Expired'])}<small>Lot</small></span><span class="kpi-foot">${counts['Expired'] ? 'ควรนำออกจากคลัง' : 'ไม่มีสินค้าหมดอายุ'}</span></a>
    <a class="kpi k-beige" href="#/reorder"><span class="kpi-label"><i class="bi bi-cart3"></i> ต้องสั่งซื้อ</span>
      <span class="kpi-value">${fmt(ro.length)}<small>รายการ</small></span><span class="kpi-foot">ต่ำกว่าจุดสั่งซื้อ</span></a>`;

  // status distribution
  const period = $('#dash-trend-period').value;
  const past = (S.trends && S.trends[period]) || {};
  const word = { daily: 'เมื่อวาน', weekly: 'สัปดาห์ก่อน', monthly: 'เดือนก่อน' }[period];
  $('#dash-status-bar').innerHTML = lots ? STATUS_KEYS.map(k => counts[k] ? `<span title="${STATUS[k].th} ${counts[k]}" style="width:${counts[k] / lots * 100}%;background:${STATUS[k].color}"></span>` : '').join('') : '';
  $('#dash-status-legend').innerHTML = STATUS_KEYS.map(k => {
    const d = counts[k] - (past[k] || 0);
    const good = k === 'Normal' ? d > 0 : d < 0;
    const cls = d === 0 ? '' : (d > 0 ? (good ? 'up-good' : 'up-bad') : (good ? 'down-good' : 'down-bad'));
    return `<div class="legend-item" data-status="${k}">
      <span class="lg-top"><span class="lg-dot" style="background:${STATUS[k].color}"></span>${STATUS[k].th} <span class="muted small">${STATUS[k].desc}</span></span>
      <span class="lg-num">${counts[k]}</span>
      <span class="lg-delta ${cls}">${d === 0 ? 'ไม่เปลี่ยนแปลง' : `${d > 0 ? '▲ +' : '▼ '}${d} จาก${word}`}</span></div>`;
  }).join('');
  $$('#dash-status-legend .legend-item').forEach(el => el.onclick = () => { location.hash = `#/inventory?status=${encodeURIComponent(el.dataset.status)}`; });

  renderDashUrgent();
  // chart product list
  const sel = $('#dash-chart-product'), cur = sel.value;
  const names = [...new Set(S.txs.map(t => t.name))].sort((a, b) => a.localeCompare(b, 'th'));
  sel.innerHTML = '<option value="ALL">ทุกสินค้า</option>' + names.map(n => `<option>${esc(n)}</option>`).join('');
  if (names.includes(cur)) sel.value = cur;
  renderChart();

  $('#dash-docs').innerHTML = S.docs.length ? `<div class="mini-list">${S.docs.slice(0, 6).map(d => `
    <div class="mini-row" data-doc="${esc(d.docNo)}">${typeBadge(d.type)}
      <div class="mr-main"><strong class="mono">${esc(d.docNo)}</strong><small>${d.items} รายการ · ${fmt(d.totalQty)} ชิ้น${d.note ? ' · ' + esc(d.note) : ''}</small></div>
      <div class="mr-side"><div>${esc(d.user)}</div><small class="muted">${fmtTs(d.ts)}</small></div></div>`).join('')}</div>`
    : empty('ยังไม่มีเอกสาร — เอกสารจะแสดงที่นี่หลังบันทึกรับเข้า/เบิกออก', 'journal');
  $$('#dash-docs [data-doc]').forEach(el => el.onclick = () => openDocument(el.dataset.doc));
}
function renderDashUrgent() {
  $$('#dash-urgent-tabs button').forEach(b => b.classList.toggle('active', b.dataset.v === dashUrgentTab));
  const box = $('#dash-urgent');
  if (dashUrgentTab === 'expiry') {
    const list = S.inventory.filter(i => i.days <= 180 && !i.managedType).sort((a, b) => a.days - b.days).slice(0, 6);
    box.innerHTML = list.length ? `<div class="mini-list">${list.map(i => `
      <div class="mini-row" data-bc="${esc(i.barcode)}"><div class="mr-main"><strong>${esc(i.name)}</strong><small>Lot ${esc(i.lot)} · Exp ${fmtDate(i.exp)} · ${esc(i.warehouse)} · คงเหลือ ${fmt(i.qty)}</small></div>
        <div class="mr-side">${badge(i.status)}<div>${countdown(i.days, i.status).replace('class="cd ', 'class="cd cd-block ')}</div></div></div>`).join('')}</div>
      <a class="link" href="#/alerts" style="display:block;margin-top:12px">ดูทั้งหมด (${pendingAlerts().length}) <i class="bi bi-arrow-right"></i></a>`
      : empty('ไม่มีสินค้าที่ต้องดำเนินการ', 'check2-circle');
  } else {
    const list = reorderList().slice(0, 6);
    box.innerHTML = list.length ? `<div class="mini-list">${list.map(r => `
      <div class="mini-row" data-bc="${esc(r.barcode)}"><div class="mr-main"><strong>${esc(r.name)}</strong><small>จุดสั่งซื้อ ${fmt(r.reorderPoint)}</small></div>
        <div class="mr-side"><b style="color:var(--crit)">${fmt(r.qty)}</b><div class="small muted">ขาด ${fmt(r.shortage)}</div></div></div>`).join('')}</div>
      <a class="link" href="#/reorder" style="display:block;margin-top:12px">ดูทั้งหมด (${reorderList().length}) <i class="bi bi-arrow-right"></i></a>`
      : empty(S.reorderPoints.length ? 'สต็อกเพียงพอทุกรายการ' : 'ยังไม่ได้ตั้งค่าจุดสั่งซื้อ (เมนู ตั้งค่า Stock)', 'check2-circle');
  }
  $$('#dash-urgent [data-bc]').forEach(el => el.onclick = () => el.dataset.bc && openStockCard(el.dataset.bc));
}
$('#dash-urgent-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { dashUrgentTab = b.dataset.v; renderDashUrgent(); } });
$('#dash-trend-period').addEventListener('change', () => renderDashboard());
$('#dash-chart-product').addEventListener('change', () => renderChart());
$('#dash-chart-range').addEventListener('change', () => renderChart());

function renderChart() {
  if (!window.Chart || !$('#dash-chart')) return;
  const prod = $('#dash-chart-product').value, range = $('#dash-chart-range').value;
  const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const g = new Map();
  for (const t of S.txs) {
    if (prod !== 'ALL' && t.name !== prod) continue;
    const d = new Date(t.date + 'T00:00:00');
    let key, label;
    if (range === 'daily') { key = t.date; label = `${d.getDate()} ${TH_M[d.getMonth()]}`; }
    else if (range === 'weekly') { const m = new Date(d); m.setDate(d.getDate() - ((d.getDay() + 6) % 7)); key = isoDate(m); label = `สัปดาห์ ${m.getDate()} ${TH_M[m.getMonth()]}`; }
    else if (range === 'monthly') { key = t.date.slice(0, 7); label = `${TH_M[d.getMonth()]} ${String(d.getFullYear() + 543).slice(-2)}`; }
    else { key = t.date.slice(0, 4); label = String(d.getFullYear() + 543); }
    if (!g.has(key)) g.set(key, { label, IN: 0, OUT: 0 });
    g.get(key)[t.type] += t.qty;
  }
  const keys = [...g.keys()].sort().slice(-14);
  const css = getComputedStyle(document.documentElement);
  const c = v => css.getPropertyValue(v).trim();
  if (chartInstance) chartInstance.destroy();
  chartInstance = new Chart($('#dash-chart'), {
    type: 'bar',
    data: {
      labels: keys.length ? keys.map(k => g.get(k).label) : ['ไม่มีข้อมูล'],
      datasets: [
        { label: 'รับเข้า', data: keys.map(k => g.get(k).IN), backgroundColor: c('--blue'), borderRadius: 4, maxBarThickness: 22 },
        { label: 'เบิกออก', data: keys.map(k => g.get(k).OUT), backgroundColor: c('--out'), borderRadius: 4, maxBarThickness: 22 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'top', align: 'end', labels: { color: c('--ink-2'), boxWidth: 10, boxHeight: 10, font: { family: c('--font') } } },
        tooltip: { mode: 'index', intersect: false } },
      scales: {
        x: { grid: { display: false }, ticks: { color: c('--muted'), font: { family: c('--font') } } },
        y: { beginAtZero: true, grid: { color: c('--line') }, ticks: { color: c('--muted'), font: { family: c('--font') } } },
      },
    },
  });
}

// ---------------------------------------------------------------- MOVE (IN / OUT)
const draftKey = () => 'stock_move_draft_v2' + (BOOT_SECTION === 'main' ? '' : '_' + BOOT_SECTION);   // รายการค้างแยกตามส่วนงาน
const MV = Object.assign({ mode: 'IN', carts: { IN: [], OUT: [] }, warehouse: { IN: '', OUT: '' }, note: { IN: '', OUT: '' } }, store.get(draftKey()) || {});
if (!MV.auto) { MV.auto = 1; MV.warehouse.IN = ''; }   // เดิมระบบจำคลังของสินค้าตัวแรกไว้เอง → เริ่มใหม่เป็น "อัตโนมัติ"
MV.picked = null; MV.searchIdx = 0;
const saveDraft = () => store.set(draftKey(), { mode: MV.mode, carts: MV.carts, warehouse: MV.warehouse, note: MV.note, auto: 1 });
const cart = () => MV.carts[MV.mode];
const lineKey = l => `${l.barcode || 'ใหม่:' + String(l.productName).toLowerCase()}\u0000${l.lotNo}\u0000${l.warehouse}`;
const inCartQty = (barcode, lot, wh, exceptIdx = -1) => cart().reduce((s, l, i) => i !== exceptIdx && l.barcode === barcode && l.lotNo === lot && l.warehouse === wh ? s + num(l.qty) : s, 0);
const lotStock = (barcode, lot, wh) => { const it = S.inventory.find(i => i.barcode === barcode && i.lot === lot && i.warehouse === wh); return it ? it.qty : 0; };

// คลังของเอกสาร: ไม่บังคับ — รับเข้า = ใช้คลังประจำของสินค้า · เบิกออก = ใช้คลังของ Lot ที่เลือก
const whOptions = v => `<option value="">${MV.mode === 'IN' ? 'อัตโนมัติ (ตามสินค้า)' : 'ทุกคลัง'}</option>` + S.warehouses.map(w => `<option ${w === v ? 'selected' : ''}>${esc(w)}</option>`).join('');
function renderMove({ params, changed, fromData }) {
  // ข้อมูลรีเฟรชเบื้องหลัง (เช่น เรียลไทม์): อย่าวาดฟอร์มใหม่ เพื่อไม่ให้สิ่งที่ผู้ใช้กำลังพิมพ์หาย
  if (fromData && !changed) {
    const whSel = $('#mv-warehouse');
    if (document.activeElement !== whSel) {
      whSel.innerHTML = whOptions(MV.warehouse[MV.mode]);
    }
    if (cart().length) renderCartTotalsOnly();
    return;
  }
  if (changed) {
    const m = params.get('mode');
    if (m === 'IN' || m === 'OUT') MV.mode = m;
    if (!$('#mv-date').value) $('#mv-date').value = isoDate();
  }
  $('#page-move').classList.toggle('mode-OUT', MV.mode === 'OUT');
  $$('#mode-switch button').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === MV.mode);
    const n = MV.carts[b.dataset.mode].length, em = $('.mode-count', b);
    em.textContent = n ? `${n} รายการค้าง` : ''; em.classList.toggle('hidden', !n || b.dataset.mode === MV.mode);
  });
  // warehouses
  $('#mv-warehouse').innerHTML = whOptions(MV.warehouse[MV.mode]);
  $('#mv-note').value = MV.note[MV.mode] || '';
  $('#mv-search').placeholder = MV.mode === 'IN' ? 'สแกนบาร์โค้ด หรือพิมพ์ชื่อสินค้าที่จะรับเข้า แล้วกด Enter' : 'สแกนบาร์โค้ด หรือพิมพ์ชื่อสินค้าที่จะเบิก แล้วกด Enter';
  const bc = changed && params.get('bc');
  if (bc) { const p = S.products.find(x => x.barcode === bc); if (p) pickProduct(p); history.replaceState(null, '', `#/move?mode=${MV.mode}`); }
  else if (MV.picked && MV.picked.mode !== MV.mode) closePicker();
  else if (MV.picked) renderPicker();
  renderCart();
  if (changed && !bc && window.innerWidth > 991) setTimeout(() => $('#mv-search').focus(), 60);
}

$('#mode-switch').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.dataset.mode === MV.mode) return;
  MV.mode = b.dataset.mode; saveDraft(); closePicker();
  history.replaceState(null, '', `#/move?mode=${MV.mode}`);
  renderMove({ params: new URLSearchParams(), changed: false });
  $('#mv-search').focus();
});
$('#mv-warehouse').addEventListener('change', e => { MV.warehouse[MV.mode] = e.target.value; saveDraft(); if (MV.picked) { if (MV.mode === 'IN') MV.picked.warehouse = e.target.value || MV.picked.autoWh || ''; renderPicker(); } });
$('#mv-note').addEventListener('input', e => { MV.note[MV.mode] = e.target.value; saveDraft(); });

// --- product search
function searchProducts(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const totals = new Map();
  S.inventory.forEach(i => totals.set(i.barcode, (totals.get(i.barcode) || 0) + i.qty));
  const res = S.products.map(p => {
    const bc = String(p.barcode).toLowerCase(), name = p.name.toLowerCase();
    let score = bc === q ? 100 : bc.startsWith(q) ? 60 : name.startsWith(q) ? 50 : name.includes(q) ? 30 : bc.includes(q) ? 20 : 0;
    return { ...p, score, stock: totals.get(p.barcode) || 0 };
  }).filter(p => p.score > 0);
  res.sort((a, b) => b.score - a.score || (b.stock > 0) - (a.stock > 0) || a.name.localeCompare(b.name, 'th'));
  return res.slice(0, 8);
}
function renderSearchResults() {
  const q = $('#mv-search').value, box = $('#mv-search-results');
  if (!q.trim()) { box.classList.add('hidden'); return; }
  const list = searchProducts(q);
  MV.results = list;
  MV.searchIdx = Math.min(MV.searchIdx, Math.max(list.length - 1, 0));
  let html = list.map((p, i) => {
    const out = MV.mode === 'OUT' && p.stock <= 0;
    return `<div class="dd-item ${i === MV.searchIdx ? 'active' : ''}" data-i="${i}" ${out ? 'style="opacity:.5"' : ''}>
      <div class="dd-main"><strong>${esc(p.name)}</strong><small class="mono">${esc(p.barcode)}</small></div>
      <span class="dd-qty">${p.stock > 0 ? `คงเหลือ ${fmt(p.stock)}` : '<span class="muted">ไม่มีในคลัง</span>'}</span></div>`;
  }).join('');
  if (!list.length) html = `<div class="dd-empty">ไม่พบสินค้า "${esc(q)}"</div>`;
  if (MV.mode === 'IN' && !isUserRole()) html += `<div class="dd-item dd-new" data-new="1"><i class="bi bi-plus-circle"></i> เพิ่มเป็นสินค้าใหม่ "${esc(q.trim())}"</div>`;
  box.innerHTML = html;
  box.classList.remove('hidden');
}
$('#mv-search').addEventListener('input', () => { MV.searchIdx = 0; renderSearchResults(); });
$('#mv-search').addEventListener('keydown', e => {
  const box = $('#mv-search-results');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = (MV.results || []).length; if (!n) return;
    MV.searchIdx = (MV.searchIdx + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    renderSearchResults();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const q = $('#mv-search').value.trim(); if (!q) return;
    const list = searchProducts(q);
    const exact = list.find(p => String(p.barcode).toLowerCase() === q.toLowerCase());
    const p = exact || list[MV.searchIdx] || null;
    if (p) pickProduct(p);
    else if (MV.mode === 'IN') pickNewProduct(q);
    else { box.innerHTML = `<div class="dd-empty">ไม่พบสินค้า "${esc(q)}" ในระบบ</div>`; box.classList.remove('hidden'); }
  } else if (e.key === 'Escape') { box.classList.add('hidden'); }
});
$('#mv-search-results').addEventListener('mousedown', e => {
  const it = e.target.closest('.dd-item'); if (!it) return;
  e.preventDefault();
  if (it.dataset.new) pickNewProduct($('#mv-search').value.trim());
  else pickProduct(MV.results[+it.dataset.i]);
});
$('#mv-search').addEventListener('blur', () => setTimeout(() => $('#mv-search-results').classList.add('hidden'), 150));
// --- สแกนบาร์โค้ดด้วยกล้อง (โหลดตัวอ่านเมื่อกดใช้ครั้งแรก)
const SCAN_LIB = { src: 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.6/dist/iife/ponyfill.js', integrity: 'sha384-SC+eeXw6D/wcY+7WXZ/FOrAewXC8KjstorLGl/wE/i/pnh5n3WzfaIuDyOHylAof', wasm: 'https://cdn.jsdelivr.net/npm/zxing-wasm@3.1.9/dist/reader/' };
const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code', 'data_matrix'];
let scanDetector = null;
function loadScanDetector() {
  if (!scanDetector) {
    scanDetector = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = SCAN_LIB.src; s.integrity = SCAN_LIB.integrity; s.crossOrigin = 'anonymous';
      s.onload = () => {
        try {
          const B = window.BarcodeDetectionAPI;
          B.setZXingModuleOverrides({ locateFile: f => SCAN_LIB.wasm + f });
          ok(new B.BarcodeDetector({ formats: SCAN_FORMATS }));
        } catch (e) { no(e); }
      };
      s.onerror = () => { s.remove(); no(new Error('โหลดตัวอ่านบาร์โค้ดไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต')); };
      document.head.appendChild(s);
    });
    scanDetector.catch(() => { scanDetector = null; });   // ให้กดลองใหม่ได้
  }
  return scanDetector;
}
// รหัสที่อ่านได้ → รหัสที่อาจบันทึกไว้ในระบบ (UPC-A กับ EAN-13 ต่างกันแค่ 0 นำหน้า · GS1 บนกล่องยามี GTIN อยู่หลัง 01)
function scanCandidates(raw) {
  const code = String(raw).replace(/^\x1d+/, '').trim(), list = [code];
  const gs1 = code.length > 16 && /^01(\d{14})/.exec(code);
  if (gs1) list.push(gs1[1].replace(/^0/, ''), gs1[1], gs1[1].replace(/^00/, ''));
  else if (/^\d{12}$/.test(code)) list.push('0' + code);
  else if (/^0\d{12}$/.test(code)) list.push(code.slice(1));
  return { list, code: gs1 ? list[1] : code };
}
function useScannedCode(raw) {
  const { list, code } = scanCandidates(raw), P = MV.picked;
  for (const c of list) {
    const p = S.products.find(x => String(x.barcode).toLowerCase() === c.toLowerCase());
    if (p) { toast(`สแกนแล้ว: ${p.name}`); return pickProduct(p); }
  }
  // กำลังกรอกสินค้าใหม่ที่ยังไม่มีบาร์โค้ด: เติมรหัสลงฟอร์มเดิม ไม่ล้างชื่อที่พิมพ์ไว้
  if (MV.mode === 'IN' && P && P.isNew && (!P.barcode || scanFill)) { P.barcode = code; toast(`ใส่บาร์โค้ด ${code} แล้ว`); return renderPicker(); }
  if (MV.mode === 'IN' && !isUserRole()) { toast(`ไม่พบ ${code} ในระบบ — กรอกเป็นสินค้าใหม่`, 'info'); pickNewProduct(code, true); }
  else { closePicker(); toast(`ไม่พบบาร์โค้ด ${code} ในระบบ`, 'warning'); }
}
let scanFill = false;   // true = กดสแกนจากช่องบาร์โค้ดในฟอร์มสินค้าใหม่
function openScanner(e) {
  if ($('#scan-dlg')) return;
  scanFill = e === true;
  const dlg = document.createElement('dialog');
  dlg.id = 'scan-dlg'; dlg.className = 'scan-dlg'; dlg.setAttribute('aria-label', 'สแกนบาร์โค้ด');
  dlg.innerHTML = `<div class="scan-top"><strong>สแกนบาร์โค้ด</strong><button type="button" class="btn btn-ghost btn-sm btn-icon" id="scan-close" aria-label="ปิด"><i class="bi bi-x-lg"></i></button></div>
    <div class="scan-view"><video id="scan-video" playsinline muted></video><div class="scan-frame"></div></div>
    <p class="scan-msg" id="scan-msg" role="status">กำลังเปิดกล้อง…</p>
    <div class="scan-actions"><button type="button" class="btn btn-ghost hidden" id="scan-torch"><i class="bi bi-lightning-charge"></i> ไฟฉาย</button>
      <label class="btn btn-ghost"><i class="bi bi-image"></i> ใช้รูปถ่าย<input type="file" id="scan-file" accept="image/*" class="hidden"></label></div>`;
  document.body.appendChild(dlg);
  const video = $('#scan-video', dlg), say = t => { $('#scan-msg', dlg).textContent = t; };
  let stream = null, closed = false, timer = 0, last = '';
  const close = () => {
    if (closed) return; closed = true;
    clearTimeout(timer);
    if (stream) stream.getTracks().forEach(t => t.stop());
    video.srcObject = null;
    window.removeEventListener('hashchange', close); document.removeEventListener('visibilitychange', onHide);
    if (dlg.open) dlg.close(); dlg.remove();
  };
  const onHide = () => { if (document.hidden && stream) close(); };   // พับจอ/สลับแอพ: ปิดกล้อง
  const found = code => { close(); if (navigator.vibrate) navigator.vibrate(80); useScannedCode(code); };
  window.addEventListener('hashchange', close); document.addEventListener('visibilitychange', onHide);
  dlg.addEventListener('close', close);
  $('#scan-close', dlg).onclick = close;
  $('#scan-file', dlg).onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    say('กำลังอ่านรูป…');
    try {
      const hits = await (await loadScanDetector()).detect(f);
      if (closed) return;
      if (hits.length) found(hits[0].rawValue); else say('ไม่พบบาร์โค้ดในรูป ลองถ่ายให้ชัดและใกล้ขึ้น');
    } catch (err) { if (!closed) say(err.message || 'อ่านรูปไม่สำเร็จ'); }
  };
  dlg.showModal();
  const camError = e => ({ NotAllowedError: 'ยังไม่ได้อนุญาตให้ใช้กล้อง — เปิดสิทธิ์กล้องในการตั้งค่าเบราว์เซอร์ หรือกด "ใช้รูปถ่าย"',
    NotFoundError: 'ไม่พบกล้องในเครื่องนี้ — กด "ใช้รูปถ่าย" หรือใช้เครื่องสแกน', NotReadableError: 'กล้องกำลังถูกแอพอื่นใช้อยู่ ปิดแอพนั้นแล้วลองใหม่' }[e.name] || 'เปิดกล้องไม่สำเร็จ — กด "ใช้รูปถ่าย" แทนได้');
  (async () => {
    try {
      if (!navigator.mediaDevices) throw new Error('no camera api');
      const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (closed) return st.getTracks().forEach(t => t.stop());
      stream = st; video.srcObject = st; await video.play();
    } catch (e) { if (!closed) { dlg.classList.add('no-cam'); say(camError(e)); } return; }
    const track = stream.getVideoTracks()[0], caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.torch) {
      let on = false; const b = $('#scan-torch', dlg); b.classList.remove('hidden');
      b.onclick = async () => { try { await track.applyConstraints({ advanced: [{ torch: !on }] }); on = !on; b.classList.toggle('active', on); } catch (e) { b.classList.add('hidden'); } };
    }
    let det; say('กำลังเตรียมตัวอ่าน…');
    try { det = await loadScanDetector(); } catch (e) { if (!closed) say(e.message); return; }
    if (closed) return;
    say('เล็งบาร์โค้ดให้อยู่ในกรอบ');
    let fails = 0;
    // อ่านเฉพาะบริเวณกรอบและย่อภาพ (ผืนผ้าใบเดียวใช้ซ้ำ) เพื่อไม่ให้มือถือค้าง/หน่วยความจำเต็ม
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    const grab = () => {
      const vw = video.videoWidth, vh = video.videoHeight, view = Math.min(vw, vh * 4 / 3), sw = view * 0.9, sh = Math.min(vh, view * 0.45);
      const k = Math.min(1, 800 / sw), w = Math.round(sw * k), h = Math.round(sh * k);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      cx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
      return cx.getImageData(0, 0, w, h);
    };
    const tick = async () => {
      if (closed) { cv.width = cv.height = 0; return; }
      const t0 = performance.now();
      try {
        const hits = video.readyState >= 2 && video.videoWidth ? await det.detect(grab()) : [];
        fails = 0;
        if (closed) return;
        if (hits.length) {
          const code = hits[0].rawValue;
          if (code && code === last) return found(code);     // ต้องอ่านได้ตรงกัน 2 ครั้ง กันอ่านผิด
          last = code;
        }
      } catch (e) { if (++fails === 5 && !closed) say('ตัวอ่านบาร์โค้ดขัดข้อง กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'); }
      timer = setTimeout(tick, Math.max(120, (performance.now() - t0) * 2));
    };
    tick();
  })();
}
if ($('#mv-scan-btn')) $('#mv-scan-btn').addEventListener('click', openScanner);


function closePicker() { MV.picked = null; $('#mv-picker').classList.add('hidden'); $('#mv-picker').innerHTML = ''; $('#mv-hint').classList.remove('hidden'); }

async function pickProduct(p) {
  $('#mv-search-results').classList.add('hidden');
  $('#mv-search').value = '';
  MV.picked = { mode: MV.mode, barcode: p.barcode, name: p.name, isNew: false, lots: null, sel: null, qty: 1, lot: '', exp: '', category: '', warehouse: MV.warehouse[MV.mode] || '' };
  if (MV.mode === 'OUT') {
    const lots = S.inventory.filter(i => i.barcode === p.barcode && i.qty > 0).sort((a, b) => String(a.exp).localeCompare(String(b.exp)));
    MV.picked.lots = lots;
    const avail = l => l.qty - inCartQty(l.barcode, l.lot, l.warehouse);
    const docWh = MV.warehouse.OUT;
    const first = lots.find(l => avail(l) > 0 && (!docWh || l.warehouse === docWh)) || lots.find(l => avail(l) > 0);
    MV.picked.sel = first ? lots.indexOf(first) : null;
    renderPicker();
  } else {
    renderPicker(true);
    try {
      const d = await api('getProductDetails', p.barcode);
      if (!MV.picked || MV.picked.barcode !== p.barcode) return;
      MV.picked.lots = d.lots || [];
      applyPlace(MV.picked, d);
      // ราคาทุนล่าสุด/ราคาตั้งต้นของสินค้า (ใช้เป็นค่าเริ่มต้นของช่องราคาทุน)
      if (MV.picked.cost === undefined || MV.picked.cost === '') MV.picked.cost = d.lastCost || d.defaultCost || '';
      MV.picked.unit = d.unit || '';
      renderPicker();
    } catch (e) { MV.picked.lots = []; renderPicker(); }
  }
}
// คลัง/หมวดหมู่ที่ระบบเสนอ — ใช้เฉพาะช่องที่ผู้ใช้ยังไม่ได้เลือกเอง
function applyPlace(P, d) {
  P.autoWh = d.warehouse || ''; P.guessed = !!d.guessed;
  if (!P.whSet) P.warehouse = MV.warehouse.IN || P.autoWh;
  if (!P.catSet) P.category = d.category || '';
}
// สินค้าใหม่: ถามเซิร์ฟเวอร์จากชื่อ (ถ้าชื่อตรงกับสินค้าที่มีอยู่แล้ว จะได้สินค้านั้นกลับมา)
async function suggestPlace(P) {
  const name = P.name.trim(); if (!name || P.askedFor === name) return P.asking;
  P.askedFor = name;
  return P.asking = (async () => {
    try {
      const d = await api('getProductDetails', name);
      if (P.askedFor !== name) return;
      P.found = d.barcode ? { barcode: d.barcode, name: d.name } : null;
      applyPlace(P, d);
      if (MV.picked === P) drawPlace();
    } catch (e) { P.askedFor = ''; }   // ไม่สำเร็จ: ปล่อยว่างไว้ เซิร์ฟเวอร์เติมให้ตอนบันทึก
  })();
}
function drawPlace() {
  const P = MV.picked, el = $('#pk-place'); if (!P || !el) return;
  if (P.editPlace) {
    el.innerHTML = `<div class="form-grid g2">
        <label class="field"><span>คลังที่จัดเก็บ</span><select class="select" id="pk-wh"><option value="">อัตโนมัติ</option>${S.warehouses.map(w => `<option ${w === P.warehouse ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label>
        <label class="field"><span>หมวดหมู่</span><select class="select" id="pk-cat"><option value="">อัตโนมัติ</option>${S.categories.map(c => `<option ${c === P.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>`;
    $('#pk-wh').onchange = e => { P.warehouse = e.target.value; P.whSet = !!e.target.value; };
    $('#pk-cat').onchange = e => { P.category = e.target.value; P.catSet = !!e.target.value; };
  } else {
    const show = v => v ? `<b>${esc(v)}</b>` : '<span class="muted">ระบบเลือกให้</span>';
    el.innerHTML = `<div class="auto-place"><i class="bi bi-magic"></i><div>คลัง ${show(P.warehouse)} · หมวดหมู่ ${show(P.category)}${P.guessed && P.category ? '<small>เลือกให้จากชื่อสินค้า ตรวจดูก่อนเพิ่ม</small>' : ''}</div>
      <button type="button" class="btn btn-ghost btn-sm" id="pk-place-edit">เปลี่ยน</button></div>`;
    $('#pk-place-edit').onclick = () => { P.editPlace = true; drawPlace(); $('#pk-wh').focus(); };
  }
  const dup = $('#pk-dup');
  if (dup) dup.textContent = !P.found ? '' : P.barcode.trim() && P.barcode.trim() !== P.found.barcode ? `มีชื่อ "${P.found.name}" แล้ว (${P.found.barcode}) ถ้าบันทึก จะเป็นอีกบาร์โค้ดของชื่อนี้` : `มี "${P.found.name}" ในระบบแล้ว (${P.found.barcode}) ระบบจะรับเข้าเป็นสินค้าเดิม`;
}
function pickNewProduct(q, isCode = false) {
  $('#mv-search-results').classList.add('hidden');
  if (isUserRole()) return toast(`ยังไม่มี "${q}" ในระบบ — ให้ Staff หรือผู้จัดการเพิ่มสินค้าก่อน`, 'warning');
  $('#mv-search').value = '';
  const looksBarcode = isCode || /^[0-9A-Za-z-]{4,}$/.test(q) && !/\s/.test(q) && /\d/.test(q);
  MV.picked = { mode: 'IN', isNew: true, barcode: looksBarcode ? q : '', name: looksBarcode ? '' : q, lots: [], qty: 1, lot: '', exp: '', category: '', warehouse: MV.warehouse.IN || '' };
  renderPicker();
}

function stepperHtml(id, val, cls = '') {
  return `<div class="stepper ${cls}"><button type="button" data-step="-1" tabindex="-1">−</button><input id="${id}" type="number" inputmode="decimal" min="0" step="any" value="${esc(val)}"><button type="button" data-step="1" tabindex="-1">+</button></div>`;
}
function bindStepper(root, onChange) {
  $$('.stepper', root).forEach(st => {
    const inp = $('input', st);
    $$('button', st).forEach(b => b.onclick = () => { inp.value = Math.max(0, num(inp.value) + +b.dataset.step); inp.dispatchEvent(new Event('input')); inp.focus(); });
    inp.addEventListener('input', () => onChange && onChange(inp));
  });
}

function renderPicker(loadingLots = false) {
  const P = MV.picked, box = $('#mv-picker');
  if (!P) return closePicker();
  $('#mv-hint').classList.add('hidden');
  box.classList.remove('hidden');
  const head = `<div class="picker-head"><div>${P.isNew ? '<strong>สินค้าใหม่</strong><small>กรอกชื่อสินค้า ถ้าไม่มีบาร์โค้ด ระบบสร้างให้</small>' : `<strong>${esc(P.name)}</strong><small class="mono">${esc(P.barcode)}</small>`}</div>
    <button class="btn btn-ghost btn-sm btn-icon" id="pk-close" title="ยกเลิก"><i class="bi bi-x-lg"></i></button></div>`;
  let body = '';
  if (MV.mode === 'OUT') {
    const lots = P.lots || [];
    if (!lots.length) body = `<div class="picker-error">สินค้านี้ไม่มียอดคงเหลือในคลัง</div>`;
    else {
      const docWh = MV.warehouse.OUT;
      body = `<div class="picker-section-label"><span>เลือก Lot ที่จะเบิก</span><span class="muted">เรียงตามวันหมดอายุ (ควรเบิก Lot ที่หมดก่อน)</span></div>
        <div class="lot-options">${lots.map((l, i) => {
          const avail = Math.round((l.qty - inCartQty(l.barcode, l.lot, l.warehouse)) * 100) / 100;
          const other = docWh && l.warehouse !== docWh;
          return `<label class="lot-opt ${P.sel === i ? 'selected' : ''} ${avail <= 0 ? 'disabled' : ''}">
            <input type="radio" name="pk-lot" value="${i}" ${P.sel === i ? 'checked' : ''} ${avail <= 0 ? 'disabled' : ''}>
            <div class="lo-main"><strong class="mono">${esc(l.lot)}</strong>${i === 0 ? '<span class="fefo-tag">หมดอายุก่อน</span>' : ''}
              <small>หมดอายุ ${fmtDate(l.exp)} · ${daysText(l.days)} · <span class="tag-wh" ${other ? 'style="border-color:var(--warn)"' : ''}>${esc(l.warehouse)}</span></small></div>
            ${badge(l.status)}
            <div class="lo-qty"><b>${fmt(avail)}</b>${avail !== l.qty ? `<small class="muted">จาก ${fmt(l.qty)}</small>` : '<small class="muted">คงเหลือ</small>'}</div></label>`;
        }).join('')}</div>
        <div class="qty-row"><label class="field"><span>จำนวนที่เบิก</span>${stepperHtml('pk-qty', P.qty)}</label>
          <button class="btn btn-primary btn-lg" id="pk-add"><i class="bi bi-plus-lg"></i> เพิ่มลงรายการ</button></div>`;
    }
  } else {
    const lotOptions = (P.lots || []).map(l => `<option value="${esc(l.lot)}">${l.exp ? 'Exp ' + esc(l.exp) : ''}${l.qty ? ' · คงเหลือ ' + fmt(l.qty) : ''}</option>`).join('');
    body = `${P.isNew ? `<div class="form-grid g2">
        <label class="field"><span>ชื่อสินค้า <em class="req">*</em></span><input class="input" id="pk-name" value="${esc(P.name)}" autocomplete="off"><small class="pk-dup" id="pk-dup" role="status"></small></label>
        <div class="field"><label for="pk-barcode">บาร์โค้ด</label><div class="bc-field"><input class="input mono" id="pk-barcode" value="${esc(P.barcode)}" placeholder="เว้นว่าง = ระบบสร้างให้" autocomplete="off"><button type="button" class="btn btn-ghost" id="pk-scan" title="สแกนบาร์โค้ดของสินค้า" aria-label="สแกนบาร์โค้ดของสินค้า"><i class="bi bi-upc-scan"></i></button></div></div></div>` : ''}
      <div class="form-grid g2">
        <label class="field"><span>Lot No. <em class="req">*</em> ${loadingLots ? '<small class="muted">กำลังโหลด Lot เดิม...</small>' : (P.lots && P.lots.length ? `<small class="muted">มี ${P.lots.length} Lot เดิม</small>` : '')}</span>
          <input class="input mono" id="pk-lot" list="pk-lots" value="${esc(P.lot)}" placeholder="พิมพ์หรือเลือก Lot" autocomplete="off"><datalist id="pk-lots">${lotOptions}</datalist></label>
        <label class="field"><span>วันหมดอายุ <em class="req">*</em></span><input class="input" type="date" id="pk-exp" value="${esc(P.exp)}"></label>
      </div>
      <div id="pk-place"></div>
      <div class="qty-row"><label class="field"><span>จำนวนที่รับเข้า${P.unit ? ` (${esc(P.unit)})` : ''}</span>${stepperHtml('pk-qty', P.qty)}</label>
        <label class="field"><span>ราคาทุน/หน่วย (บาท)</span><input class="input" id="pk-cost" type="number" inputmode="decimal" min="0" step="any" value="${esc(P.cost === undefined ? '' : P.cost)}" placeholder="ไม่บังคับ" style="max-width:140px"></label>
        <button class="btn btn-primary btn-lg" id="pk-add"><i class="bi bi-plus-lg"></i> เพิ่มลงรายการ</button></div>`;
  }
  box.innerHTML = head + body + '<div class="picker-error" id="pk-error"></div>';
  $('#pk-close').onclick = () => { closePicker(); $('#mv-search').focus(); };
  bindStepper(box, inp => { P.qty = inp.value; });
  $$('input[name="pk-lot"]', box).forEach(r => r.onchange = () => { P.sel = +r.value; renderPicker(); $('#pk-qty').focus(); });
  const bindVal = (id, key, ev = 'input') => { const el = $('#' + id); if (el) el.addEventListener(ev, () => { P[key] = el.value; }); };
  bindVal('pk-barcode', 'barcode'); bindVal('pk-name', 'name'); bindVal('pk-cost', 'cost'); bindVal('pk-exp', 'exp', 'change');
  if (MV.mode === 'IN') drawPlace();
  if (P.isNew) {
    $('#pk-scan').onclick = () => openScanner(true);
    let tm; $('#pk-name').addEventListener('input', () => { clearTimeout(tm); P.found = null; tm = setTimeout(() => { if (MV.picked === P) suggestPlace(P); }, 500); });
    $('#pk-barcode').addEventListener('change', drawPlace);
    suggestPlace(P);
  }
  const lotEl = $('#pk-lot');
  if (lotEl) lotEl.addEventListener('input', () => {
    P.lot = lotEl.value;
    const ex = (P.lots || []).find(l => l.lot.toLowerCase() === lotEl.value.trim().toLowerCase());
    if (ex && ex.exp) { P.exp = ex.exp; $('#pk-exp').value = ex.exp; }
  });
  $('#pk-add') && ($('#pk-add').onclick = addPicked);
  $$('input', box).forEach(i => i.addEventListener('keydown', e => { if (e.key !== 'Enter' || i.id === 'pk-lot') return;
    e.preventDefault();
    // เครื่องสแกนส่ง Enter ต่อท้ายรหัส → ไปช่องถัดไปแทนการเพิ่มทันที
    if (i.id === 'pk-barcode' || i.id === 'pk-name') { const n = !$('#pk-name').value.trim() ? $('#pk-name') : $('#pk-lot'); return n.focus(); }
    addPicked();
  }));
  if (lotEl && !P.lot) setTimeout(() => {
    const t = P.isNew && !P.name.trim() ? $('#pk-name') : $('#pk-lot');
    if (t) t.focus();
  }, 30);
  else if (MV.mode === 'OUT') setTimeout(() => { const q = $('#pk-qty'); if (q) { q.focus(); q.select(); } }, 30);
}

async function addPicked() {
  const P = MV.picked; if (!P || P.adding) return;
  if (P.isNew && P.name.trim()) {   // รอคำตอบคลัง/หมวดหมู่ของชื่อล่าสุดก่อน (ไม่เกิน 3 วินาที)
    P.adding = true;
    await Promise.race([suggestPlace(P), new Promise(r => setTimeout(r, 3000))]);
    P.adding = false;
    if (MV.picked !== P || !$('#pk-name')) return;
  }
  const err = m => { const el = $('#pk-error'); el.textContent = m; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); return false; };
  const qty = num($('#pk-qty') ? $('#pk-qty').value : P.qty);
  if (!(qty > 0)) return err('กรุณาใส่จำนวนมากกว่า 0');
  let line;
  if (MV.mode === 'OUT') {
    if (P.sel === null || !P.lots[P.sel]) return err('กรุณาเลือก Lot');
    const l = P.lots[P.sel];
    const avail = l.qty - inCartQty(l.barcode, l.lot, l.warehouse);
    if (qty > avail + 1e-9) return err(`จำนวนเกินยอดคงเหลือของ Lot นี้ (เหลือ ${fmt(avail)})`);
    line = { barcode: l.barcode, productName: l.name, lotNo: l.lot, expDate: l.exp, warehouse: l.warehouse, category: l.category, qty };
  } else {
    let barcode = (P.isNew ? $('#pk-barcode').value : P.barcode).trim(), isNew = P.isNew;
    let name = (P.isNew ? $('#pk-name').value : P.name).trim();
    const lot = $('#pk-lot').value.trim(), exp = $('#pk-exp').value, wh = P.warehouse || '', cat = P.category || '';
    if (!name) return err('กรุณากรอกชื่อสินค้า');
    if (isNew && !barcode) {   // ไม่มีบาร์โค้ด: ชื่อซ้ำของเดิมให้ใช้สินค้าเดิม ไม่งั้นเซิร์ฟเวอร์ออกรหัสให้ตอนบันทึก
      const same = S.products.find(p => p.name.trim().toLowerCase() === name.toLowerCase());
      if (same) { barcode = same.barcode; name = same.name; isNew = false; }
    }
    if (isNew && barcode) { const dup = S.products.find(p => p.barcode === barcode); if (dup) return err(`บาร์โค้ดนี้เป็นของ "${dup.name}" อยู่แล้ว — ค้นหาสินค้านั้นแทน`); }
    if (!lot) return err('กรุณาระบุ Lot No.');
    if (!exp) return err('กรุณาระบุวันหมดอายุ');
    const ex = (P.lots || []).find(l => l.lot === lot);
    if (ex && ex.exp && ex.exp !== exp && !confirm(`Lot ${lot} เดิมมีวันหมดอายุ ${ex.exp}\nแต่คุณกรอก ${exp}\n\nยืนยันใช้วันที่ใหม่?`)) return false;
    const costRaw = $('#pk-cost') ? $('#pk-cost').value.trim() : '';
    if (costRaw !== '' && !(num(costRaw) >= 0)) return err('ราคาทุนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
    line = { barcode, productName: name, lotNo: lot, expDate: exp, warehouse: wh, category: cat, qty, isNew, unitCost: costRaw === '' ? '' : num(costRaw) };
  }
  const idx = cart().findIndex(l => lineKey(l) === lineKey(line));
  if (idx >= 0) cart()[idx].qty = Math.round((num(cart()[idx].qty) + qty) * 100) / 100;
  else cart().push(line);
  MV.flash = lineKey(line);
  saveDraft(); closePicker(); renderCart(); renderMoveCounts();
  toast(`เพิ่ม ${line.productName} × ${fmt(qty)}`);
  $('#mv-search').focus();
}
function renderMoveCounts() { renderMove({ params: new URLSearchParams(), changed: false }); }

function renderCart() {
  const list = cart(), box = $('#mv-cart');
  const total = list.reduce((s, l) => s + num(l.qty), 0);
  $('#mv-cart-count').textContent = `${list.length} รายการ`;
  const word = MV.mode === 'IN' ? 'รับเข้า' : 'เบิกออก';
  $('#mv-bar-type').textContent = word;
  $('#mv-bar-summary').innerHTML = list.length ? `<b>${list.length}</b> รายการ · รวม <b>${fmt(total)}</b> ชิ้น` : 'ยังไม่มีรายการ';
  $('#mv-save span').textContent = list.length ? `บันทึก${word} ${list.length} รายการ` : `บันทึก${word}`;
  $('#mv-save').disabled = !list.length;
  if (!list.length) {
    box.innerHTML = `<div class="cart-empty"><i class="bi bi-${MV.mode === 'IN' ? 'box-arrow-in-down' : 'box-arrow-up'}"></i>
      <strong>ยังไม่มีสินค้าในเอกสาร${word}</strong><div class="small">สแกนบาร์โค้ดหรือค้นหาสินค้าในช่องที่ 2 เพื่อเริ่ม</div></div>`;
    return;
  }
  box.innerHTML = `<div class="cart-list">${list.map((l, i) => {
    const cur = lotStock(l.barcode, l.lotNo, l.warehouse);
    const after = MV.mode === 'IN' ? cur + num(l.qty) : cur - inCartQty(l.barcode, l.lotNo, l.warehouse);
    const st = l.expDate ? statusOf(Math.round((new Date(l.expDate + 'T00:00:00') - new Date(isoDate() + 'T00:00:00')) / 864e5)) : null;
    return `<div class="cart-item ${MV.flash === lineKey(l) ? 'flash' : ''}" data-i="${i}">
      <span class="ci-no">${i + 1}</span>
      <div class="ci-main"><strong>${esc(l.productName)}${l.isNew ? ' <span class="pill">ใหม่</span>' : ''}</strong>
        <div class="ci-meta"><span>Lot <b class="mono">${esc(l.lotNo)}</b></span><span>Exp <b>${fmtDate(l.expDate)}</b></span><span class="tag-wh">${esc(l.warehouse || 'คลังอัตโนมัติ')}</span>${l.barcode ? '' : '<span><i class="bi bi-upc"></i> ระบบสร้างบาร์โค้ดให้</span>'}${MV.mode === 'IN' && l.unitCost !== '' && l.unitCost !== undefined ? `<span>ทุน <b>฿${fmt(l.unitCost)}</b></span>` : ''}${st && st !== 'Normal' ? badge(st) : ''}</div></div>
      <div class="ci-qty">${stepperHtml('ci-q-' + i, l.qty, 'sm')}<div class="ci-after ${after < 0 ? 'warn' : ''}">คงเหลือหลังบันทึก <b>${fmt(after)}</b></div></div>
      <button class="btn btn-ghost btn-sm btn-icon" data-del="${i}" title="ลบรายการนี้"><i class="bi bi-trash3"></i></button></div>`;
  }).join('')}</div>
  <div class="cart-total"><span>${list.length} รายการ</span><span>รวมทั้งหมด <b>${fmt(total)}</b> ชิ้น</span></div>`;
  MV.flash = null;
  $$('.cart-item', box).forEach(row => {
    const i = +row.dataset.i;
    bindStepper(row, inp => {
      const l = list[i]; let v = num(inp.value);
      if (MV.mode === 'OUT') { const max = lotStock(l.barcode, l.lotNo, l.warehouse) - inCartQty(l.barcode, l.lotNo, l.warehouse, i); if (v > max) { v = max; inp.value = max; toast(`เบิกได้สูงสุด ${fmt(max)}`, 'warning'); } }
      l.qty = v; saveDraft(); renderCartTotalsOnly();
    });
  });
  $$('[data-del]', box).forEach(b => b.onclick = () => { list.splice(+b.dataset.del, 1); saveDraft(); renderCart(); renderMoveCounts(); });
}
function renderCartTotalsOnly() {
  const list = cart(), total = list.reduce((s, l) => s + num(l.qty), 0);
  $('#mv-bar-summary').innerHTML = `<b>${list.length}</b> รายการ · รวม <b>${fmt(total)}</b> ชิ้น`;
  const t = $('.cart-total span:last-child'); if (t) t.innerHTML = `รวมทั้งหมด <b>${fmt(total)}</b> ชิ้น`;
  $$('.cart-item').forEach(row => {
    const l = list[+row.dataset.i]; if (!l) return;
    const cur = lotStock(l.barcode, l.lotNo, l.warehouse);
    const after = MV.mode === 'IN' ? cur + num(l.qty) : cur - inCartQty(l.barcode, l.lotNo, l.warehouse);
    const el = $('.ci-after', row); el.classList.toggle('warn', after < 0); $('b', el).textContent = fmt(after);
  });
}

$('#mv-clear').addEventListener('click', async () => {
  if (!cart().length) return;
  const r = await Swal.fire({ icon: 'warning', title: 'ล้างรายการทั้งหมด?', text: `รายการ${MV.mode === 'IN' ? 'รับเข้า' : 'เบิกออก'} ${cart().length} รายการที่ยังไม่บันทึกจะถูกลบ`, showCancelButton: true, confirmButtonText: 'ล้างรายการ', cancelButtonText: 'ยกเลิก' });
  if (!r.isConfirmed) return;
  MV.carts[MV.mode] = []; saveDraft(); renderCart(); renderMoveCounts();
});

$('#mv-save').addEventListener('click', async () => {
  const list = cart().filter(l => num(l.qty) > 0);
  if (!list.length) return toast('ยังไม่มีรายการ', 'warning');
  const date = $('#mv-date').value || isoDate();
  const word = MV.mode === 'IN' ? 'รับเข้า' : 'เบิกออก';
  const total = list.reduce((s, l) => s + num(l.qty), 0);
  const isIn = MV.mode === 'IN';
  const hasCost = l => l.unitCost !== '' && l.unitCost !== undefined;
  const value = list.reduce((s, l) => s + (hasCost(l) ? num(l.qty) * num(l.unitCost) : 0), 0);
  // รับเข้า: ผู้จำหน่าย · เบิกออก: เหตุผลการเบิก (ใช้แยกต้นทุนที่ใช้ไป / ความสูญเสีย ในรายงานต้นทุน)
  const sups = (window.PRO && PRO.suppliers) || [];
  const extra = isIn
    ? `<label class="field swal-left" style="margin-bottom:10px"><span>ผู้จำหน่าย (ไม่บังคับ)</span><input class="input" id="mv-sup" list="mv-sup-list" value="${esc(MV.supplier || '')}" placeholder="ชื่อผู้จำหน่าย"><datalist id="mv-sup-list">${sups.filter(s => s.active).map(s => `<option value="${esc(s.name)}">`).join('')}</datalist></label>`
    : `<label class="field swal-left" style="margin-bottom:10px"><span>เหตุผลการเบิก</span><select class="select" id="mv-reason">
        <option value="use">ใช้งาน / จ่ายให้ผู้ป่วย-ลูกค้า</option><option value="expired">ทิ้ง — หมดอายุ</option><option value="damaged">ทิ้ง — ชำรุด/เสียหาย</option>
        <option value="lost">สูญหาย</option><option value="return">คืนผู้จำหน่าย</option><option value="other">อื่น ๆ</option></select></label>`;
  const r = await Swal.fire({
    title: `ยืนยันบันทึก${word}`,
    html: `${mySections().length > 1 ? `<p class="swal-left" style="margin-bottom:6px"><i class="bi bi-layers"></i> ส่วนงาน <b>${esc(secName(curSection()))}</b></p>` : ''}<p class="swal-left" style="margin-bottom:10px">วันที่ <b>${fmtDate(date)}</b> · <b>${list.length}</b> รายการ · รวม <b>${fmt(total)}</b> ชิ้น${isIn && value ? ` · มูลค่า <b>฿${fmt(value)}</b>` : ''}${MV.note[MV.mode] ? `<br>หมายเหตุ: ${esc(MV.note[MV.mode])}` : ''}</p>
      ${extra}
      <div class="swal-summary"><table class="tbl"><thead><tr><th>สินค้า</th><th>Lot</th><th>วันหมดอายุ</th><th>คลัง</th><th class="num">จำนวน</th>${isIn ? '<th class="num">ทุน/หน่วย</th>' : ''}</tr></thead><tbody>
      ${list.map(l => `<tr><td>${esc(l.productName)}</td><td class="mono">${esc(l.lotNo)}</td><td class="nowrap">${fmtDate(l.expDate)}</td><td>${esc(l.warehouse || 'อัตโนมัติ')}</td><td class="num"><b>${fmt(l.qty)}</b></td>${isIn ? `<td class="num">${hasCost(l) ? fmt(l.unitCost) : '<span class="muted">-</span>'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`,
    width: 680, showCancelButton: true, confirmButtonText: `<i class="bi bi-check2"></i> ยืนยันบันทึก`, cancelButtonText: 'กลับไปแก้ไข',
    confirmButtonColor: getComputedStyle(document.documentElement).getPropertyValue(MV.mode === 'IN' ? '--blue' : '--out'),
    preConfirm: () => ({ supplier: $('#mv-sup') ? $('#mv-sup').value.trim() : '', reason: $('#mv-reason') ? $('#mv-reason').value : '' }),
  });
  if (!r.isConfirmed) return;
  if (isIn) MV.supplier = r.value.supplier;
  loading('กำลังบันทึก...');
  try {
    const res = await api('saveBatch', { type: MV.mode, date, note: MV.note[MV.mode], supplier: r.value.supplier, reason: r.value.reason,
      items: list.map(l => ({ barcode: l.barcode, productName: l.productName, lotNo: l.lotNo, expDate: l.expDate, qty: num(l.qty), warehouse: l.warehouse, category: l.category,
        ...(isIn && hasCost(l) ? { unitCost: num(l.unitCost) } : {}) })) });
    if (!res.success) { Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: res.message }); return; }
    const mode = MV.mode;
    MV.carts[mode] = []; MV.note[mode] = ''; saveDraft();
    closePicker();
    renderMove({ params: new URLSearchParams(), changed: false });
    // มูลค่าเกินวงเงิน → ส่งคำขออนุมัติแล้ว (ยังไม่ตัดสต็อก)
    if (res.pending) { Swal.fire({ icon: 'info', title: 'ส่งคำขออนุมัติแล้ว', html: `${esc(res.message)}<br><a href="#/approvals">ดูสถานะคำขอ</a>` }); return; }
    await loadAll(true);
    const done = await Swal.fire({
      icon: 'success', title: 'บันทึกเรียบร้อย',
      html: `เลขที่เอกสาร <b class="mono">${esc(res.docNo)}</b><br><span class="muted">${res.count} รายการ</span>${newCodesHtml(res.newCodes)}`,
      didOpen: el => { const b = $('#nc-print', el); if (b) b.onclick = () => printLabels(res.newCodes).catch(fail); },
      showDenyButton: true, confirmButtonText: 'ทำรายการต่อ', denyButtonText: '<i class="bi bi-printer"></i> พิมพ์เอกสาร',
      customClass: { denyButton: 'swal-deny-dark' },
    });
    if (done.isDenied) { const d = await api('getDocument', res.docNo); if (d) printDocSlip(d); }
    $('#mv-search').focus();
  } catch (e) { fail(e); }
});

// สินค้าที่ระบบออกบาร์โค้ดให้ตอนรับเข้า: แสดงรหัส + พิมพ์ฉลากไปติดสินค้า
const newCodesHtml = list => !list || !list.length ? '' : `<div class="new-codes"><strong>สร้างบาร์โค้ดใหม่ ${list.length} รายการ</strong>
  ${list.map(c => `<div><span>${esc(c.name)}</span><b class="mono">${esc(c.barcode)}</b></div>`).join('')}
  <button type="button" class="btn btn-ghost btn-sm" id="nc-print"><i class="bi bi-printer"></i> พิมพ์ฉลากบาร์โค้ด</button></div>`;
const printLabels = list => saveBarcodes(list, 'pdf', 1);

// --- Excel import / template
$('#mv-template-btn').addEventListener('click', () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['วันที่', 'ประเภท', 'บาร์โค้ด', 'ชื่อสินค้า', 'Lot. No.', 'Exp. Date', 'จำนวน', 'คงเหลือ', 'ผู้ทำรายการ', 'คลังสินค้า', 'หมวดหมู่'],
    [isoDate(), 'IN', '8858939600462', 'needle 22G', '23D22', '2028-03-31', 100, '', '', S.warehouses[0] || 'คลังสินค้าหลัก', S.categories[0] || 'เวชภัณฑ์'],
  ]);
  ws['!cols'] = [12, 8, 16, 28, 14, 12, 8, 8, 12, 16, 14].map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'รายการ');
  saveXlsx(wb, 'แบบฟอร์มนำเข้า_รับเข้า-เบิกออก.xlsx');
});
$('#mv-import-btn').addEventListener('click', () => $('#mv-import-file').click());
$('#mv-import-file').addEventListener('change', e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async ev => {
    let rows = [];
    try {
      const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
      const toDate = v => { if (typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); return `${d.y}-${pad(d.m)}-${pad(d.d)}`; } return v ? String(v).trim().slice(0, 10) : ''; };
      // หาคอลัมน์จากหัวตาราง (รองรับทั้งแบบฟอร์มใหม่ และไฟล์ Excel จากระบบเดิม)
      const KEYS = { date: ['วันที่', 'date'], type: ['ประเภท', 'type'], barcode: ['บาร์โค้ด', 'barcode'], name: ['ชื่อสินค้า', 'productname', 'สินค้า'],
        lot: ['lotno', 'lot'], exp: ['expdate', 'exp', 'วันหมดอายุ'], qty: ['จำนวน', 'qty'], user: ['ผู้ทำรายการ', 'user'],
        warehouse: ['คลังสินค้า', 'คลัง', 'warehouse'], category: ['หมวดหมู่', 'category'] };
      const OLD = { date: 0, type: 1, barcode: 2, name: 3, lot: 4, qty: 5, user: 7, warehouse: 8, category: 9, exp: 10 };
      const norm = v => String(v || '').toLowerCase().replace(/[\s.]/g, '');
      wb.SheetNames.forEach(n => {
        const all = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1 });
        const head = (all[0] || []).map(norm);
        const C = {};
        for (const k in KEYS) { const i = head.findIndex(h => KEYS[k].includes(h)); C[k] = i >= 0 ? i : OLD[k]; }
        all.slice(1).forEach(r => {
          if (!r) return;
          // เว้นบาร์โค้ด/คลัง/หมวดหมู่ได้ ระบบเติมให้ (แถวที่ไม่มีบาร์โค้ดต้องมีชื่อและจำนวน กันแถวหัวข้อ/ยอดรวมหลุดเข้ามา)
          const code = String(r[C.barcode] || '').trim(), known = S.products.find(p => code ? p.barcode === code : r[C.name] && p.name.trim().toLowerCase() === String(r[C.name]).trim().toLowerCase());
          const pname = String(r[C.name] || (known && known.name) || '').trim();
          if (!pname || (!code && !(num(r[C.qty]) > 0))) return;
          rows.push({ date: toDate(r[C.date]) || isoDate(), type: String(r[C.type] || 'IN').trim().toUpperCase() === 'OUT' ? 'OUT' : 'IN',
            barcode: code || (known ? known.barcode : ''), productName: pname, isNew: !known, lotNo: String(r[C.lot] || 'DEFAULT').trim(), qty: num(r[C.qty]) || 1,
            user: r[C.user] ? String(r[C.user]) : '', warehouse: String(r[C.warehouse] || '').trim(),
            category: String(r[C.category] || '').trim(), expDate: toDate(r[C.exp]) });
        });
      });
    } catch (err) { return fail(new Error('อ่านไฟล์ไม่ได้: ' + err.message)); }
    if (!rows.length) return Swal.fire({ icon: 'warning', title: 'ไม่พบข้อมูล', text: 'ตรวจสอบว่าคอลัมน์ตรงกับแบบฟอร์ม (ดาวน์โหลดได้จากปุ่ม "แบบฟอร์ม")' });
    const nIn = rows.filter(r => r.type === 'IN').length, nOut = rows.length - nIn;
    const r = await Swal.fire({
      title: `พบ ${rows.length} รายการ`, icon: 'question',
      html: `<p class="swal-left">รับเข้า ${nIn} · เบิกออก ${nOut}</p>
        <div class="swal-left" style="display:grid;gap:10px;margin-top:12px">
        <div class="card" style="padding:12px"><b>เพิ่มลงรายการเพื่อตรวจสอบก่อนบันทึก</b><div class="small muted">ใช้วันที่ของเอกสารปัจจุบัน แยกเข้าตะกร้ารับเข้า/เบิกออก</div></div>
        ${can('Admin') ? '<div class="card" style="padding:12px"><b>นำเข้าเป็นประวัติตามวันที่ในไฟล์</b><div class="small muted">สำหรับย้ายข้อมูลจากระบบเดิม — บันทึกทันที (Admin)</div></div>' : ''}</div>`,
      showCancelButton: true, showDenyButton: can('Admin'), confirmButtonText: 'เพิ่มลงรายการ', denyButtonText: 'นำเข้าประวัติ', cancelButtonText: 'ยกเลิก', width: 560,
      customClass: { denyButton: 'swal-deny-dark' },
    });
    if (r.isConfirmed) {
      rows.forEach(x => {
        const line = { barcode: x.barcode, productName: x.productName, lotNo: x.lotNo, expDate: x.expDate, warehouse: x.warehouse, category: x.category, qty: x.qty, ...(x.type === 'IN' && x.isNew ? { isNew: true } : {}) };
        if (x.type === 'OUT' && !x.warehouse) { const lot = S.inventory.filter(l => l.barcode === x.barcode && l.lot === x.lotNo).sort((a, b) => b.qty - a.qty)[0]; if (lot) Object.assign(line, { warehouse: lot.warehouse, category: line.category || lot.category }); }
        const c = MV.carts[x.type], i = c.findIndex(l => lineKey(l) === lineKey(line));
        if (i >= 0) c[i].qty = num(c[i].qty) + x.qty; else c.push(line);
      });
      MV.mode = nIn >= nOut ? 'IN' : 'OUT';
      saveDraft(); renderMove({ params: new URLSearchParams(), changed: false });
      toast(`เพิ่ม ${rows.length} รายการลงตะกร้าแล้ว — ตรวจสอบแล้วกดบันทึก`);
    } else if (r.isDenied) {
      loading('กำลังนำเข้าข้อมูล...');
      try {
        const res = await api('saveBulkTransactions', rows);
        if (!res.success) return Swal.fire({ icon: 'error', title: 'นำเข้าไม่สำเร็จ', text: res.message });
        await loadAll(true);
        Swal.fire({ icon: 'success', title: `นำเข้า ${rows.length} รายการเรียบร้อย` });
      } catch (err) { fail(err); }
    }
  };
  reader.readAsArrayBuffer(file);
});

// ---------------------------------------------------------------- DOCUMENTS
let docsCache = null;
async function renderDocs({ changed }) {
  if (changed) {
    if (!$('#doc-start').value) { $('#doc-start').value = addDays(isoDate(), -30); $('#doc-end').value = isoDate(); }
    docsCache = null;
  }
  if (!docsCache) {
    $('#doc-table').innerHTML = empty('กำลังโหลด...', 'hourglass');
    try { docsCache = await api('getDocuments', { start: $('#doc-start').value, end: $('#doc-end').value, limit: 1000 }); }
    catch (e) { $('#doc-table').innerHTML = empty(e.message, 'exclamation-circle'); return; }
  }
  const type = $('#doc-type').value, q = $('#doc-q').value.trim().toLowerCase();
  const list = docsCache.filter(d => (!type || d.type === type) && (!q || [d.docNo, d.user, d.note].join(' ').toLowerCase().includes(q)));
  $('#doc-table').innerHTML = list.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>เลขที่เอกสาร</th><th>วันที่</th><th>ประเภท</th><th class="num">รายการ</th><th class="num">รวมจำนวน</th><th>ผู้ทำรายการ</th><th>หมายเหตุ</th><th></th></tr></thead><tbody>
    ${list.map(d => `<tr class="clickable" data-doc="${esc(d.docNo)}"><td class="mono strong">${esc(d.docNo)}</td><td class="nowrap">${fmtDate(d.date)}<div class="small muted">${fmtTs(d.ts).split(' ').pop()}</div></td>
      <td>${typeBadge(d.type)}</td><td class="num">${d.items}</td><td class="num qty-strong">${fmt(d.totalQty)}</td><td>${esc(d.user)}</td><td class="muted small">${esc(d.note || '')}</td>
      <td class="num"><i class="bi bi-chevron-right muted"></i></td></tr>`).join('')}</tbody></table></div>`
    : empty('ไม่พบเอกสารในช่วงเวลานี้', 'journal');
  $$('#doc-table [data-doc]').forEach(r => r.onclick = () => openDocument(r.dataset.doc));
}
['#doc-start', '#doc-end'].forEach(id => $(id).addEventListener('change', () => { docsCache = null; renderDocs({}); }));
$('#doc-type').addEventListener('change', () => renderDocs({}));
$('#doc-q').addEventListener('input', debounce(() => renderDocs({}), 150));

// ---------------------------------------------------------------- INVENTORY
const INV = { view: 'lot', status: '', sort: { key: 'days', asc: true } };
function fillSelect(sel, list, allText) {
  const v = sel.value;
  sel.innerHTML = `<option value="">${allText}</option>` + list.map(x => `<option>${esc(x)}</option>`).join('');
  if (list.includes(v)) sel.value = v;
}
function inventoryRows() {
  const wh = $('#inv-wh').value, cat = $('#inv-cat').value, q = $('#inv-q').value.trim().toLowerCase();
  // แสดงครบทุกรายการในระบบ: Lot ที่มีของ + Lot ที่ของหมดแล้ว (คงเหลือ 0 · สถานะ "หมดสต็อก")
  // ตัวเลือก "รายการ": all = ทั้งหมด · in = เฉพาะที่มีของ · out = เฉพาะที่หมดแล้ว
  const mode = $('#inv-stock') ? $('#inv-stock').value : 'all';
  const zeroLots = (S.depleted || []).map(i => ({ ...i, qty: 0, days: null, status: DEPLETED, zero: true }));
  const all = mode === 'in' ? S.inventory : mode === 'out' ? zeroLots : S.inventory.concat(zeroLots);
  let rows = all.filter(i => (!wh || i.warehouse === wh) && (!cat || i.category === cat)
    && (!q || [i.name, i.barcode, i.lot].join(' ').toLowerCase().includes(q)));
  const base = rows;
  if (INV.status) rows = rows.filter(i => i.status === INV.status);
  if (INV.view === 'product') {
    const map = new Map();
    for (const i of rows) {
      let p = map.get(i.barcode);
      if (!p) { p = { barcode: i.barcode, name: i.name, category: i.category, qty: 0, lots: 0, wh: new Set(), exp: null, days: null, status: 'Normal', reorderPoint: i.reorderPoint }; map.set(i.barcode, p); }
      if (i.zero) continue; // Lot ที่หมดแล้ว ไม่นับจำนวน Lot / วันหมดอายุ
      p.qty += i.qty; p.lots++; p.wh.add(i.warehouse);
      if (i.exp && (p.days === null || i.days < p.days)) { p.days = i.days; p.exp = i.exp; p.status = i.status; }
    }
    rows = [...map.values()].map(p => ({ ...p, qty: Math.round(p.qty * 100) / 100, warehouse: [...p.wh].join(', ') || '-', ...(p.lots ? {} : { status: DEPLETED, zero: true }) }));
  }
  const { key, asc } = INV.sort, dir = asc ? 1 : -1;
  // เรียงตามวันหมดอายุ: รายการที่หมดสต็อกไว้ท้ายสุดเสมอ
  rows.sort((a, b) => key === 'name' ? dir * a.name.localeCompare(b.name, 'th') : key === 'qty' ? dir * (a.qty - b.qty)
    : (!!a.zero - !!b.zero) || dir * ((a.days ?? 1e9) - (b.days ?? 1e9)));
  return { rows, base };
}
function renderInventory({ params, changed }) {
  if (changed) { INV.status = params.get('status') || ''; if (params.get('q')) $('#inv-q').value = params.get('q'); }
  fillSelect($('#inv-wh'), S.warehouses, 'ทุกคลัง');
  fillSelect($('#inv-cat'), S.categories, 'ทุกหมวด');
  $$('#inv-view button').forEach(b => b.classList.toggle('active', b.dataset.v === INV.view));
  const { rows, base } = inventoryRows();
  const counts = Object.fromEntries(STATUS_KEYS.map(k => [k, base.filter(i => i.status === k).length]));
  $('#inv-status-chips').innerHTML = `<button class="chip ${!INV.status ? 'active' : ''}" data-s="">ทั้งหมด <b>${base.length}</b></button>` +
    STATUS_KEYS.map(k => `<button class="chip ${INV.status === k ? 'active' : ''}" data-s="${k}"><span class="lg-dot" style="width:8px;height:8px;border-radius:50%;background:${STATUS[k].color}"></span>${STATUS[k].th} <b>${counts[k]}</b></button>`).join('')
    + (($('#inv-stock') || {}).value === 'in' ? '' : `<button class="chip ${INV.status === DEPLETED ? 'active' : ''}" data-s="${DEPLETED}"><span class="lg-dot" style="width:8px;height:8px;border-radius:50%;background:var(--muted)"></span>${DEPLETED_TH} <b>${base.filter(i => i.zero).length}</b></button>`);
  $$('#inv-status-chips .chip').forEach(c => c.onclick = () => { INV.status = c.dataset.s; renderInventory({ params: new URLSearchParams() }); });
  const totalQty = rows.reduce((s, r) => s + r.qty, 0);
  const zeroN = rows.filter(r => r.zero).length;
  $('#inv-summary').textContent = `${rows.length} ${INV.view === 'lot' ? 'Lot' : 'รายการสินค้า'}${zeroN ? ` (มีของ ${rows.length - zeroN} · หมดสต็อก ${zeroN})` : ''} · รวม ${fmt(totalQty)} ชิ้น`;
  const sortTh = (k, label, cls = '') => `<th class="sortable ${cls} ${INV.sort.key === k ? 'sorted' : ''}" data-sort="${k}">${label}<i class="bi bi-${INV.sort.key === k ? (INV.sort.asc ? 'sort-down-alt' : 'sort-down') : 'arrow-down-up'}"></i></th>`;
  const admin = can('Admin');
  if (!rows.length) { $('#inv-table').innerHTML = empty(S.loaded ? 'ไม่พบสินค้าตามเงื่อนไข' : 'กำลังโหลด...', 'search'); return; }
  if (INV.view === 'lot') {
    $('#inv-table').innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr>${sortTh('name', 'สินค้า')}<th>Lot</th>${sortTh('days', 'วันหมดอายุ')}<th>คลัง</th><th>สถานะ</th>${sortTh('qty', 'คงเหลือ', 'num')}${admin ? '<th></th>' : ''}</tr></thead><tbody>
      ${rows.map((i, n) => `<tr class="clickable" data-bc="${esc(i.barcode)}"${i.zero ? ' style="opacity:.6"' : ''}><td class="prod-cell"><strong>${esc(i.name)}</strong><small class="mono">${esc(i.barcode)} · ${esc(i.category || '-')}</small></td>
        <td class="mono">${esc(i.lot)}</td>
        <td class="nowrap">${fmtDate(i.exp)}<div class="small muted">${daysText(i.days)}</div></td><td><span class="tag-wh">${esc(i.warehouse || '-')}</span></td>
        <td>${badge(i.status)}${i.managedType ? `<div class="small muted"><i class="bi bi-check2"></i> ${esc(i.managedType)}</div>` : ''}</td>
        <td class="num qty-strong">${fmt(i.qty)}</td>
        ${admin ? `<td><div class="actions"><button class="btn btn-ghost btn-sm btn-icon" data-edit="${n}" title="แก้ไข"><i class="bi bi-pencil"></i></button><button class="btn btn-danger-ghost btn-sm btn-icon" data-delete="${n}" title="ลบ"><i class="bi bi-trash3"></i></button></div></td>` : ''}</tr>`).join('')}
      </tbody></table></div>`;
  } else {
    $('#inv-table').innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr>${sortTh('name', 'สินค้า')}<th>หมวดหมู่</th><th>คลัง</th><th class="num">จำนวน Lot</th>${sortTh('days', 'หมดอายุเร็วสุด')}${sortTh('qty', 'คงเหลือรวม', 'num')}<th class="num">จุดสั่งซื้อ</th></tr></thead><tbody>
      ${rows.map(p => `<tr class="clickable" data-bc="${esc(p.barcode)}"${p.zero ? ' style="opacity:.6"' : ''}><td class="prod-cell"><strong>${esc(p.name)}</strong><small class="mono">${esc(p.barcode)}</small></td>
        <td>${esc(p.category || '-')}</td><td class="small">${esc(p.warehouse)}</td><td class="num">${p.lots}</td>
        <td class="nowrap">${fmtDate(p.exp)} ${badge(p.status)}<div class="small muted">${daysText(p.days)}</div></td>
        <td class="num qty-strong" ${p.reorderPoint && p.qty <= p.reorderPoint ? 'style="color:var(--crit)"' : ''}>${fmt(p.qty)}</td>
        <td class="num muted">${p.reorderPoint ? fmt(p.reorderPoint) : '-'}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
  $$('#inv-table th[data-sort]').forEach(th => th.onclick = () => { const k = th.dataset.sort; INV.sort = { key: k, asc: INV.sort.key === k ? !INV.sort.asc : true }; renderInventory({ params: new URLSearchParams() }); });
  $$('#inv-table tr[data-bc]').forEach(tr => tr.onclick = e => { if (!e.target.closest('button')) openStockCard(tr.dataset.bc); });
  $$('#inv-table [data-edit]').forEach(b => b.onclick = () => editInventoryItem(rows[+b.dataset.edit]));
  $$('#inv-table [data-delete]').forEach(b => b.onclick = () => deleteInventoryItem(rows[+b.dataset.delete]));
}
['#inv-wh', '#inv-cat'].forEach(id => $(id).addEventListener('change', () => renderInventory({ params: new URLSearchParams() })));
// ตัวเลือก "รายการ" (มีของ / หมดแล้ว / ทั้งหมด) — จำค่าไว้ในเครื่อง · ถ้าเลือกสถานะ "หมดสต็อก" อยู่แล้วเปลี่ยนเป็น "เฉพาะที่มีของ" ให้ล้างตัวกรองสถานะ
if ($('#inv-stock')) {
  try { const v = localStorage.getItem('inv-stock'); if (v && [...$('#inv-stock').options].some(o => o.value === v)) $('#inv-stock').value = v; } catch (e) { /* ไม่มี storage */ }
  $('#inv-stock').addEventListener('change', () => {
    try { localStorage.setItem('inv-stock', $('#inv-stock').value); } catch (e) { /* ไม่มี storage */ }
    if ($('#inv-stock').value === 'in' && INV.status === DEPLETED) INV.status = '';
    renderInventory({ params: new URLSearchParams() });
  });
}
$('#inv-q').addEventListener('input', debounce(() => renderInventory({ params: new URLSearchParams() }), 120));
$('#inv-view').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { INV.view = b.dataset.v; renderInventory({ params: new URLSearchParams() }); } });

async function editInventoryItem(item) {
  const opts = (list, v) => [...new Set([v, ...list].filter(Boolean))].map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const r = await Swal.fire({
    title: 'แก้ไขรายการ', width: 640, focusConfirm: false,
    html: `<div class="form-grid g2 swal-left">
      <label class="field"><span>บาร์โค้ด</span><input class="input mono" id="ed-bc" value="${esc(item.barcode)}"></label>
      <label class="field"><span>ชื่อสินค้า</span><input class="input" id="ed-name" value="${esc(item.name)}"></label>
      <label class="field"><span>Lot No.</span><input class="input mono" id="ed-lot" value="${esc(item.lot)}"></label>
      <label class="field"><span>วันหมดอายุ</span><input class="input" type="date" id="ed-exp" value="${esc(item.exp)}"></label>
      <label class="field"><span>คลังสินค้า</span><select class="select" id="ed-wh">${opts(S.warehouses, item.warehouse)}</select></label>
      <label class="field"><span>หมวดหมู่</span><select class="select" id="ed-cat">${opts(S.categories, item.category)}</select></label>
      <label class="field"><span>คงเหลือจริง</span><input class="input" type="number" min="0" step="any" id="ed-qty" value="${item.qty}"></label></div>
      <p class="hint swal-left" style="margin-top:14px"><i class="bi bi-info-circle"></i> แก้ไขทุกรายการเคลื่อนไหวของ บาร์โค้ด + Lot + คลัง นี้ · ถ้าเปลี่ยนยอดคงเหลือ ระบบจะบันทึกรายการ "ปรับยอด" ให้อัตโนมัติ</p>`,
    showCancelButton: true, confirmButtonText: 'บันทึกการแก้ไข', cancelButtonText: 'ยกเลิก',
    preConfirm: () => {
      const v = { warehouse: $('#ed-wh').value, category: $('#ed-cat').value, barcode: $('#ed-bc').value.trim(), name: $('#ed-name').value.trim(), lot: $('#ed-lot').value.trim(), exp: $('#ed-exp').value, qty: $('#ed-qty').value };
      if (!v.warehouse || !v.category || !v.barcode || !v.name || !v.lot || !v.exp || v.qty === '') return Swal.showValidationMessage('กรุณากรอกข้อมูลให้ครบถ้วน');
      if (num(v.qty) < 0) return Swal.showValidationMessage('จำนวนต้องไม่ติดลบ');
      return v;
    },
  });
  if (!r.isConfirmed) return;
  loading('กำลังบันทึก...');
  try {
    const res = await api('updateInventoryItem', { barcode: item.barcode, lot: item.lot, warehouse: item.warehouse }, r.value);
    if (!res.success) return Swal.fire({ icon: 'error', title: res.message });
    await loadAll(true); Swal.fire({ icon: 'success', title: res.message, timer: 1600, showConfirmButton: false });
  } catch (e) { fail(e); }
}
async function deleteInventoryItem(item) {
  const r = await Swal.fire({
    icon: 'warning', title: 'ลบรายการนี้?', focusCancel: true,
    html: `<div class="swal-left card" style="padding:12px"><b>${esc(item.name)}</b><div class="small muted">Lot ${esc(item.lot)} · Exp ${fmtDate(item.exp)} · ${esc(item.warehouse)} · คงเหลือ ${fmt(item.qty)}</div></div>
      <p class="swal-left" style="margin-top:12px;color:var(--crit)">ลบประวัติรับเข้า/เบิกออกทั้งหมดของ Lot นี้ในคลังนี้ — ย้อนกลับไม่ได้</p>`,
    showCancelButton: true, confirmButtonText: 'ลบรายการ', cancelButtonText: 'ยกเลิก', confirmButtonColor: getComputedStyle(document.documentElement).getPropertyValue('--crit'),
  });
  if (!r.isConfirmed) return;
  loading('กำลังลบ...');
  try {
    const res = await api('deleteInventoryItem', { barcode: item.barcode, lot: item.lot, warehouse: item.warehouse });
    if (!res.success) return Swal.fire({ icon: 'error', title: res.message });
    await loadAll(true); Swal.fire({ icon: 'success', title: res.message, timer: 1600, showConfirmButton: false });
  } catch (e) { fail(e); }
}
$('#inv-excel').addEventListener('click', () => {
  const { rows } = inventoryRows();
  const data = INV.view === 'lot'
    ? rows.map(i => ({ 'บาร์โค้ด': i.barcode, 'ชื่อสินค้า': i.name, 'Lot': i.lot, 'วันหมดอายุ': i.exp, 'เหลือ (วัน)': i.days, 'สถานะ': stTh(i.status), 'หมวดหมู่': i.category, 'คลัง': i.warehouse, 'คงเหลือ': i.qty }))
    : rows.map(p => ({ 'บาร์โค้ด': p.barcode, 'ชื่อสินค้า': p.name, 'หมวดหมู่': p.category, 'คลัง': p.warehouse, 'จำนวน Lot': p.lots, 'หมดอายุเร็วสุด': p.exp, 'คงเหลือรวม': p.qty, 'จุดสั่งซื้อ': p.reorderPoint || '' }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'สินค้าคงคลัง');
  saveXlsx(wb, `สินค้าคงคลัง_${isoDate()}.xlsx`);
});
$('#inv-pdf').addEventListener('click', () => {
  const { rows } = inventoryRows();
  const filters = [{ in: 'เฉพาะที่มีของ', out: 'เฉพาะที่หมดแล้ว' }[$('#inv-stock').value], $('#inv-wh').value && `คลัง: ${$('#inv-wh').value}`, $('#inv-cat').value && `หมวด: ${$('#inv-cat').value}`, INV.status && `สถานะ: ${STATUS[INV.status].th}`, $('#inv-q').value && `ค้นหา: "${$('#inv-q').value}"`].filter(Boolean);
  if (INV.view === 'lot') {
    printReport({ title: 'รายงานสินค้าคงคลัง', subtitle: filters.join(' · ') || 'สินค้าทั้งหมด', file: 'Inventory_Report',
      kpis: [['จำนวน Lot', rows.length], ['รวมคงเหลือ', fmt(rows.reduce((s, r) => s + r.qty, 0)) + ' ชิ้น'], ['ใกล้หมดอายุ ≤ 90 วัน', rows.filter(r => !r.zero && r.days !== null && r.days <= 90 && r.days >= 0).length], ['หมดอายุแล้ว', rows.filter(r => r.days < 0).length]],
      cols: ['#', 'บาร์โค้ด', 'ชื่อสินค้า', 'Lot', 'วันหมดอายุ', 'เหลือ', 'สถานะ', 'หมวด', 'คลัง', 'คงเหลือ'],
      rows: rows.map((i, n) => [n + 1, i.barcode, `<b>${esc(i.name)}</b>`, esc(i.lot), fmtDate(i.exp), daysText(i.days), pdfBadge(i.status), esc(i.category), esc(i.warehouse), `<b>${fmt(i.qty)}</b>`]),
      align: { 0: 'c', 5: 'r', 9: 'r' } });
  } else {
    printReport({ title: 'รายงานสินค้าคงคลัง (รวมตามสินค้า)', subtitle: filters.join(' · ') || 'สินค้าทั้งหมด', file: 'Inventory_By_Product',
      kpis: [['จำนวนสินค้า', rows.length], ['รวมคงเหลือ', fmt(rows.reduce((s, r) => s + r.qty, 0)) + ' ชิ้น']],
      cols: ['#', 'บาร์โค้ด', 'ชื่อสินค้า', 'หมวด', 'คลัง', 'Lot', 'หมดอายุเร็วสุด', 'คงเหลือรวม', 'จุดสั่งซื้อ'],
      rows: rows.map((p, n) => [n + 1, p.barcode, `<b>${esc(p.name)}</b>`, esc(p.category), esc(p.warehouse), p.lots, fmtDate(p.exp), `<b>${fmt(p.qty)}</b>`, p.reorderPoint ? fmt(p.reorderPoint) : '-']),
      align: { 0: 'c', 5: 'r', 7: 'r', 8: 'r' } });
  }
});

// ---------------------------------------------------------------- ALERTS
let alTab = 'pending';
function alertRows() {
  const q = $('#al-q').value.trim().toLowerCase();
  const list = alTab === 'pending' ? pendingAlerts() : S.inventory.filter(i => i.managedType);
  return list.filter(i => !q || [i.name, i.barcode, i.lot, i.warehouse].join(' ').toLowerCase().includes(q)).sort((a, b) => a.days - b.days);
}
function renderAlerts() {
  $$('#al-tabs button').forEach(b => b.classList.toggle('active', b.dataset.v === alTab));
  $('#al-count-pending').textContent = pendingAlerts().length;
  $('#al-count-history').textContent = S.inventory.filter(i => i.managedType).length;
  const rows = alertRows(), staff = can('Staff');
  $('#al-table').innerHTML = rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>สินค้า</th><th>Lot</th><th>วันหมดอายุ</th><th>คลัง</th><th>สถานะ</th><th class="num">คงเหลือ</th><th>${alTab === 'pending' ? '' : 'การจัดการ'}</th></tr></thead><tbody>
    ${rows.map((i, n) => `<tr class="clickable" data-bc="${esc(i.barcode)}"><td class="prod-cell"><strong>${esc(i.name)}</strong><small class="mono">${esc(i.barcode)}</small></td>
      <td class="mono">${esc(i.lot)}</td><td class="nowrap">${fmtDate(i.exp)}${countdown(i.days, i.status)}</td><td><span class="tag-wh">${esc(i.warehouse)}</span></td>
      <td>${badge(i.status)}</td><td class="num qty-strong">${fmt(i.qty)}</td>
      <td>${alTab === 'pending'
        ? (staff ? `<div class="actions"><button class="btn btn-ghost btn-sm" data-ack="${n}"><i class="bi bi-check2"></i> รับทราบ</button><button class="btn btn-dark btn-sm" data-manage="${n}">จัดการ</button></div>` : '<span class="muted small">รอดำเนินการ</span>')
        : `<b>${esc(i.managedType)}</b>${i.managedNote && i.managedNote !== '-' ? `<div class="small muted">${esc(i.managedNote)}</div>` : ''}`}</td></tr>`).join('')}
    </tbody></table></div>`
    : empty(alTab === 'pending' ? 'ไม่มีรายการรอดำเนินการ — จัดการครบแล้ว' : 'ยังไม่มีประวัติการจัดการ', alTab === 'pending' ? 'check2-circle' : 'clock-history');
  $$('#al-table tr[data-bc]').forEach(tr => tr.onclick = e => { if (!e.target.closest('button')) openStockCard(tr.dataset.bc); });
  $$('#al-table [data-ack]').forEach(b => b.onclick = () => saveAlertAction(rows[+b.dataset.ack], 'รับทราบ', '-'));
  $$('#al-table [data-manage]').forEach(b => b.onclick = () => manageAlert(rows[+b.dataset.manage]));
}
$('#al-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { alTab = b.dataset.v; renderAlerts(); } });
$('#al-q').addEventListener('input', debounce(renderAlerts, 120));
async function manageAlert(i) {
  const reasons = ['นำไปใช้ก่อน', 'ย้ายไปคลังอื่น', 'ส่งคืนบริษัท', 'ทำลายทิ้ง', 'บริจาค'];
  const r = await Swal.fire({
    title: 'จัดการสินค้าใกล้หมดอายุ',
    html: `<div class="swal-left card" style="padding:12px;margin-bottom:12px"><b>${esc(i.name)}</b><div class="small muted">Lot ${esc(i.lot)} · หมดอายุ ${fmtDate(i.exp)} · ${esc(i.warehouse)} · คงเหลือ ${fmt(i.qty)}</div></div>
      <div class="reason-chips">${reasons.map(x => `<button type="button" class="chip" data-r="${x}">${x}</button>`).join('')}</div>
      <textarea id="mg-note" class="input" rows="3" placeholder="รายละเอียดการจัดการ"></textarea>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', focusConfirm: false,
    didOpen: () => $$('.reason-chips .chip').forEach(c => c.onclick = () => { $$('.reason-chips .chip').forEach(x => x.classList.toggle('active', x === c)); $('#mg-note').value = c.dataset.r + ($('#mg-note').value.includes(':') ? '' : ': '); $('#mg-note').focus(); }),
    preConfirm: () => $('#mg-note').value.trim() || Swal.showValidationMessage('กรุณาระบุรายละเอียด'),
  });
  if (r.isConfirmed) saveAlertAction(i, 'จัดการ', r.value);
}
async function saveAlertAction(i, type, note) {
  try {
    await api('saveExpiryAction', { barcode: i.barcode, productName: i.name, lotNo: i.lot, expDate: i.exp, status: i.status, actionType: type, note });
    toast(type === 'รับทราบ' ? 'บันทึกรับทราบแล้ว' : 'บันทึกการจัดการแล้ว');
    await loadAll(true);
  } catch (e) { fail(e); }
}
$('#al-pdf').addEventListener('click', () => {
  const rows = alertRows();
  printReport({ title: 'รายงานสินค้าใกล้หมดอายุ', subtitle: alTab === 'pending' ? 'รายการที่ต้องดำเนินการ (เหลืออายุ ≤ 180 วัน)' : 'ประวัติการจัดการ', file: 'Expiry_Alert_Report',
    kpis: [['ทั้งหมด', rows.length], ['วิกฤต ≤ 30 วัน', rows.filter(r => r.status === 'Critical').length], ['ใกล้หมดอายุ 31–90', rows.filter(r => r.status === 'Near Expiry').length], ['เฝ้าระวัง 91–180', rows.filter(r => r.status === 'Warning').length]],
    cols: ['#', 'บาร์โค้ด', 'ชื่อสินค้า', 'Lot', 'วันหมดอายุ', 'คลัง', 'สถานะ', 'คงเหลือ', 'การจัดการ', 'ลายเซ็น'],
    rows: rows.map((i, n) => [n + 1, i.barcode, `<b>${esc(i.name)}</b>`, esc(i.lot), `${fmtDate(i.exp)}<br>${pdfCountdown(i.days, i.status)}`, esc(i.warehouse), pdfBadge(i.status), `<b>${fmt(i.qty)}</b>`, i.managedType ? esc(i.managedType + (i.managedNote && i.managedNote !== '-' ? ': ' + i.managedNote : '')) : '', '']),
    align: { 0: 'c', 7: 'r' }, widths: { 9: '90px' } });
});

// ---------------------------------------------------------------- REORDER
function renderReorder() {
  const list = reorderList();
  $('#ro-summary').textContent = S.reorderPoints.length ? `${list.length} รายการต่ำกว่าจุดสั่งซื้อ (จากที่ตั้งค่าไว้ ${S.reorderPoints.length} รายการ)` : '';
  if (!S.reorderPoints.length) {
    $('#ro-table').innerHTML = `<div class="empty"><i class="bi bi-sliders"></i>ยังไม่ได้ตั้งค่าจุดสั่งซื้อ${can('Admin') ? '<div style="margin-top:12px"><a class="btn btn-primary btn-sm" href="#/settings">ไปที่ตั้งค่า Stock</a></div>' : ''}</div>`;
    return;
  }
  $('#ro-table').innerHTML = list.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>สินค้า</th><th class="num">คงเหลือรวม</th><th class="num">จุดสั่งซื้อ</th><th style="width:28%">ระดับสต็อก</th><th class="num">ขาดจากจุดสั่งซื้อ</th></tr></thead><tbody>
    ${list.map(r => { const pct = Math.min(100, r.qty / r.reorderPoint * 100); return `<tr class="clickable" data-name="${esc(r.name)}"><td class="prod-cell"><strong>${esc(r.name)}</strong><small>${r.lots} Lot${r.barcodes.length > 1 ? ` · ${r.barcodes.length} บาร์โค้ด` : ''}</small></td>
      <td class="num qty-strong" style="color:${r.qty <= 0 ? 'var(--crit)' : 'inherit'}">${fmt(r.qty)}</td><td class="num">${fmt(r.reorderPoint)}</td>
      <td><div class="status-bar" style="height:8px"><span style="width:${pct}%;background:${pct < 34 ? 'var(--crit)' : pct < 67 ? 'var(--near)' : 'var(--warn)'}"></span></div><small class="muted">${Math.round(pct)}% ของจุดสั่งซื้อ</small></td>
      <td class="num strong">${fmt(r.shortage)}</td></tr>`; }).join('')}</tbody></table></div>`
    : empty('สต็อกเพียงพอทุกรายการ', 'check2-circle');
  $$('#ro-table tr[data-name]').forEach(tr => tr.onclick = async () => {
    const r = list.find(x => x.name === tr.dataset.name); if (!r || !r.barcodes.length) return;
    if (r.barcodes.length === 1) return openStockCard(r.barcode);
    // หลายบาร์โค้ดในชื่อเดียวกัน → ให้เลือกว่าจะดู Stock Card ของบาร์โค้ดไหน
    const c = await Swal.fire({ title: r.name, input: 'select', inputLabel: 'เลือกบาร์โค้ดเพื่อดู Stock Card',
      inputOptions: Object.fromEntries(r.barcodes.map(b => [b.barcode, `${b.barcode} (คงเหลือ ${fmt(b.qty)})`])), showCancelButton: true, confirmButtonText: 'ดู Stock Card', cancelButtonText: 'ปิด' });
    if (c.isConfirmed && c.value) openStockCard(c.value);
  });
}
$('#ro-pdf').addEventListener('click', () => {
  const list = reorderList();
  printReport({ title: 'รายการสินค้าที่ต้องสั่งซื้อ', subtitle: 'ยอดคงเหลือต่ำกว่าหรือเท่ากับจุดสั่งซื้อ', file: 'Reorder_List', orientation: 'portrait',
    kpis: [['จำนวนรายการ', list.length]],
    cols: ['#', 'ชื่อสินค้า', 'คงเหลือรวม', 'จุดสั่งซื้อ', 'ขาด', 'จำนวนที่สั่ง'],
    rows: list.map((r, n) => [n + 1, `<b>${esc(r.name)}</b>`, fmt(r.qty), fmt(r.reorderPoint), `<b>${fmt(r.shortage)}</b>`, '']),
    align: { 0: 'c', 2: 'r', 3: 'r', 4: 'r' }, widths: { 5: '90px' } });
});

// ---------------------------------------------------------------- REPORT
let rpData = null;
function setPreset(v) {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth();
  const map = { thisMonth: [new Date(y, m, 1), t], lastMonth: [new Date(y, m - 1, 1), new Date(y, m, 0)], '3m': [new Date(y, m - 2, 1), t], year: [new Date(y, 0, 1), t] };
  const [a, b] = map[v];
  $('#rp-start').value = isoDate(a); $('#rp-end').value = isoDate(b);
  $$('#rp-presets button').forEach(x => x.classList.toggle('active', x.dataset.v === v));
}
async function renderReport({ changed }) {
  if (changed && !$('#rp-start').value) setPreset('thisMonth');
  if (changed || !rpData) await loadReport();
  else drawReport();
}
async function loadReport() {
  $('#rp-table').innerHTML = empty('กำลังโหลด...', 'hourglass');
  try { rpData = await api('getTransactionsByDate', $('#rp-start').value, $('#rp-end').value); drawReport(); }
  catch (e) { $('#rp-table').innerHTML = empty(e.message, 'exclamation-circle'); }
}
function reportRows() {
  const q = $('#rp-q').value.trim().toLowerCase(), type = $('#rp-type').value;
  return (rpData || []).filter(r => (!type || r.type === type) && (!q || [r.name, r.barcode, r.lot].join(' ').toLowerCase().includes(q)));
}
function drawReport() {
  const rows = reportRows();
  const tin = rows.filter(r => r.type === 'IN').reduce((s, r) => s + r.qty, 0), tout = rows.filter(r => r.type === 'OUT').reduce((s, r) => s + r.qty, 0);
  $('#rp-kpis').innerHTML = `
    <div class="kpi k-blue"><span class="kpi-label"><i class="bi bi-box-arrow-in-down"></i> รับเข้ารวม</span><span class="kpi-value">${fmt(tin)}</span></div>
    <div class="kpi k-warn"><span class="kpi-label"><i class="bi bi-box-arrow-up"></i> เบิกออกรวม</span><span class="kpi-value">${fmt(tout)}</span></div>
    <div class="kpi k-beige"><span class="kpi-label"><i class="bi bi-plus-slash-minus"></i> สุทธิ</span><span class="kpi-value">${tin - tout >= 0 ? '+' : ''}${fmt(tin - tout)}</span></div>
    <div class="kpi"><span class="kpi-label"><i class="bi bi-list-ul"></i> จำนวนรายการ</span><span class="kpi-value">${fmt(rows.length)}</span></div>`;
  $('#rp-summary').textContent = `${fmtDate($('#rp-start').value)} – ${fmtDate($('#rp-end').value)}`;
  const admin = can('Admin');
  const acts = r => !admin || !r.id ? '' : /^CNT-/.test(r.docNo) ? '<td class="muted small nowrap" title="แก้ไขที่เมนูตรวจนับสต็อก">ตรวจนับ</td>'
    : `<td class="nowrap"><button class="btn btn-ghost btn-sm" data-rp-edit="${esc(r.id)}" title="แก้ไขรายการ"><i class="bi bi-pencil-square"></i></button>
      <button class="btn btn-ghost btn-sm" data-rp-del="${esc(r.id)}" title="ลบรายการ" style="color:var(--out)"><i class="bi bi-trash3"></i></button></td>`;
  $('#rp-table').innerHTML = rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>วันที่</th><th>ประเภท</th><th>สินค้า</th><th>Lot</th><th>วันหมดอายุ</th><th>คลัง</th><th class="num">จำนวน</th><th class="num">คงเหลือ</th><th>ผู้ทำรายการ</th>${admin ? '<th></th>' : ''}</tr></thead><tbody>
    ${rows.map(r => `<tr><td class="nowrap">${fmtDate(r.date)}${r.docNo ? `<div class="small"><a href="#" data-doc="${esc(r.docNo)}">${esc(r.docNo)}</a></div>` : ''}</td><td>${typeBadge(r.type)}</td>
      <td class="prod-cell"><strong>${esc(r.name)}</strong><small class="mono">${esc(r.barcode)}</small></td><td class="mono">${esc(r.lot)}</td><td class="nowrap">${fmtDate(r.exp)}</td><td><span class="tag-wh">${esc(r.warehouse || '-')}</span></td>
      <td class="num qty-strong" style="color:${r.type === 'IN' ? 'var(--blue)' : 'var(--out)'}">${r.type === 'IN' ? '+' : '−'}${fmt(r.qty)}</td><td class="num">${fmt(r.balance)}</td><td>${esc(r.user)}${r.note ? `<div class="small muted">${esc(r.note)}</div>` : ''}</td>${admin ? acts(r) || '<td></td>' : ''}</tr>`).join('')}
    </tbody></table></div>` : empty('ไม่มีรายการในช่วงเวลานี้', 'calendar-x');
  $$('#rp-table [data-doc]').forEach(a => a.onclick = e => { e.preventDefault(); openDocument(a.dataset.doc); });
  const byId = id => (rpData || []).find(r => r.id === id);
  $$('#rp-table [data-rp-edit]').forEach(b => b.onclick = () => editTxRow(byId(b.dataset.rpEdit)));
  $$('#rp-table [data-rp-del]').forEach(b => b.onclick = () => deleteTxRow(byId(b.dataset.rpDel)));
}

// แก้ไข / ลบรายการเดียวจากรายงานความเคลื่อนไหว (Admin)
async function saveTxRow(payload, okMsg) {
  loading('กำลังบันทึก...');
  try {
    const r = await api('updateTransaction', payload);
    if (!r.success) return Swal.fire({ icon: 'error', title: okMsg + 'ไม่สำเร็จ', text: r.message });
    docsCache = null;
    await loadAll(true);
    await loadReport();
    Swal.close(); toast(r.message);
  } catch (e) { fail(e); }
}
async function editTxRow(r) {
  if (!r) return;
  const whOpts = [...new Set([...S.warehouses, r.warehouse].filter(Boolean))].map(w => `<option ${w === r.warehouse ? 'selected' : ''}>${esc(w)}</option>`).join('');
  const res = await Swal.fire({
    title: `แก้ไขรายการ${r.type === 'IN' ? 'รับเข้า' : 'เบิกออก'}`,
    html: `<div class="swal-left">
      <div class="prod-cell" style="margin-bottom:10px"><strong>${esc(r.name)}</strong><small class="mono">${esc(r.barcode)}${r.docNo ? ` · ${esc(r.docNo)}` : ''}</small></div>
      <div class="form-grid">
        <label class="field"><span>วันที่</span><input class="input" type="date" id="tx-date" value="${esc(r.date)}" max="${isoDate()}"></label>
        <label class="field"><span>จำนวน</span><input class="input" type="number" inputmode="decimal" min="0" step="any" id="tx-qty" value="${esc(r.qty)}"></label>
        <label class="field"><span>Lot</span><input class="input mono" id="tx-lot" value="${esc(r.lot)}"></label>
        <label class="field"><span>วันหมดอายุ</span><input class="input" type="date" id="tx-exp" value="${esc(r.exp || '')}"></label>
        <label class="field"><span>คลัง</span><select class="select" id="tx-wh">${whOpts}</select></label>
        <label class="field"><span>หมายเหตุ</span><input class="input" id="tx-note" value="${esc(r.note || '')}"></label>
      </div>
      <p class="hint"><i class="bi bi-info-circle"></i> ยอดคงเหลือจะคำนวณใหม่ทันที · ระบบไม่ยอมให้แก้ถ้าทำให้ Lot ใดติดลบ · มีบันทึกในประวัติการใช้งาน</p></div>`,
    showCancelButton: true, confirmButtonText: 'บันทึกการแก้ไข', cancelButtonText: 'ยกเลิก',
    preConfirm: () => {
      const v = { id: r.id, date: $('#tx-date').value, qty: num($('#tx-qty').value), lot: $('#tx-lot').value.trim(), exp: $('#tx-exp').value,
        warehouse: $('#tx-wh').value, note: $('#tx-note').value.trim() };
      if (!v.date) return Swal.showValidationMessage('กรุณาระบุวันที่');
      if (!(v.qty > 0)) return Swal.showValidationMessage('จำนวนต้องมากกว่า 0 (ถ้าไม่ใช้รายการนี้ให้กดลบ)');
      if (!v.lot) return Swal.showValidationMessage('กรุณาระบุ Lot');
      if (r.type === 'IN' && !v.exp) return Swal.showValidationMessage('กรุณาระบุวันหมดอายุ');
      return v;
    },
  });
  if (res.isConfirmed) saveTxRow(res.value, 'แก้ไข');
}
async function deleteTxRow(r) {
  if (!r) return;
  const ok = await Swal.fire({ icon: 'warning', title: 'ลบรายการนี้?',
    html: `<div class="swal-left">${typeBadge(r.type)} ${fmtDate(r.date)}${r.docNo ? ` · ${esc(r.docNo)}` : ''}<br><b>${esc(r.name)}</b> Lot ${esc(r.lot)} · ${r.type === 'IN' ? '+' : '−'}${fmt(r.qty)}
      <br>ยอด${r.type === 'IN' ? 'รับเข้า' : 'เบิกออก'}นี้จะถูกย้อนกลับ <b class="diff-neg">กู้คืนไม่ได้</b> (มีบันทึกในประวัติการใช้งาน)</div>`,
    showCancelButton: true, confirmButtonText: 'ลบรายการ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#c0392b' });
  if (ok.isConfirmed) saveTxRow({ id: r.id, remove: true }, 'ลบ');
}
$('#rp-presets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { setPreset(b.dataset.v); loadReport(); } });
['#rp-start', '#rp-end'].forEach(id => $(id).addEventListener('change', () => { $$('#rp-presets button').forEach(x => x.classList.remove('active')); loadReport(); }));
$('#rp-type').addEventListener('change', drawReport);
$('#rp-q').addEventListener('input', debounce(drawReport, 150));
$('#rp-excel').addEventListener('click', () => {
  const rows = reportRows().slice().sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return toast('ไม่มีข้อมูล', 'info');
  const wb = XLSX.utils.book_new(), groups = new Map();
  rows.forEach(r => { const k = r.name || 'ไม่ระบุ'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  for (const [name, items] of groups) {
    const ws = XLSX.utils.aoa_to_sheet([['วันที่', 'ประเภท', 'บาร์โค้ด', 'ชื่อสินค้า', 'Lot. No.', 'Exp. Date', 'จำนวน', 'คงเหลือ', 'ผู้ทำรายการ', 'คลังสินค้า', 'หมวดหมู่', 'เลขที่เอกสาร'],
      ...items.map(i => [i.date, i.type, i.barcode, i.name, i.lot, i.exp || '', i.qty, i.balance, i.user, i.warehouse, i.category, i.docNo || ''])]);
    let sn = name.replace(/[\\/?*[\]:]/g, '_').slice(0, 30), c = 1;
    while (wb.SheetNames.includes(sn)) sn = name.replace(/[\\/?*[\]:]/g, '_').slice(0, 26) + '_' + c++;
    XLSX.utils.book_append_sheet(wb, ws, sn);
  }
  saveXlsx(wb, `รายงานความเคลื่อนไหว_${$('#rp-start').value}_${$('#rp-end').value}.xlsx`);
});
$('#rp-pdf').addEventListener('click', () => {
  const rows = reportRows();
  if (!rows.length) return toast('ไม่มีข้อมูล', 'info');
  const tin = rows.filter(r => r.type === 'IN').reduce((s, r) => s + r.qty, 0), tout = rows.filter(r => r.type === 'OUT').reduce((s, r) => s + r.qty, 0);
  printReport({ title: 'รายงานความเคลื่อนไหวสต็อก', subtitle: `${fmtDate($('#rp-start').value)} – ${fmtDate($('#rp-end').value)}${$('#rp-q').value ? ` · ค้นหา "${$('#rp-q').value}"` : ''}`, file: 'Stock_Movement_Report',
    kpis: [['รายการ', rows.length], ['รับเข้ารวม', fmt(tin)], ['เบิกออกรวม', fmt(tout)], ['สุทธิ', fmt(tin - tout)]],
    cols: ['#', 'วันที่', 'ประเภท', 'บาร์โค้ด', 'ชื่อสินค้า', 'Lot', 'วันหมดอายุ', 'คลัง', 'จำนวน', 'คงเหลือ', 'ผู้ทำรายการ'],
    rows: rows.map((r, n) => [n + 1, fmtDate(r.date), r.type === 'IN' ? 'รับเข้า' : 'เบิกออก', r.barcode, `<b>${esc(r.name)}</b>`, esc(r.lot), fmtDate(r.exp), esc(r.warehouse), `<b>${r.type === 'IN' ? '+' : '−'}${fmt(r.qty)}</b>`, fmt(r.balance), esc(r.user)]),
    align: { 0: 'c', 8: 'r', 9: 'r' } });
});

// ---------------------------------------------------------------- SETTINGS
const ST = { tab: 'usage', raw: null, list: [], sortAsc: true };
async function renderSettings({ changed }) {
  $$('#st-tabs button').forEach(b => b.classList.toggle('active', b.dataset.v === ST.tab));
  ['usage', 'rop', 'master'].forEach(t => $('#st-' + t).classList.toggle('hidden', t !== ST.tab));
  $('#st-wh-list').innerHTML = S.warehouses.map(w => `<span>${esc(w)}</span>`).join('') || '<span class="muted">ยังไม่มี</span>';
  $('#st-cat-list').innerHTML = S.categories.map(c => `<span>${esc(c)}</span>`).join('') || '<span class="muted">ยังไม่มี</span>';
  if (changed || !ST.raw) {
    $('#st-usage-table').innerHTML = empty('กำลังโหลด...', 'hourglass');
    try { ST.raw = await api('getSettingsData'); computeSettings(); } catch (e) { fail(e); }
  }
}
// คำนวณจุดสั่งซื้ออัตโนมัติ (รวมตามชื่อสินค้า)
//   ใช้ต่อวัน = ยอดเบิกใช้จริง ÷ จำนวนวันในช่วง (นับวันที่ไม่มีการเบิกด้วย; สินค้าใหม่นับตั้งแต่วันแรกที่มีในระบบ)
//   Minimum = ใช้ต่อวัน × Lead Time · Safety = Z × SD(การใช้รายวัน) × √Lead Time · ROP = Minimum + Safety
//   Lead Time: ที่กรอกเอง (บันทึกไว้) → ประวัติใบสั่งซื้อจริง → ระยะส่งของของผู้จำหน่ายหลัก → 7 วัน
function computeSettings() {
  const period = +$('#st-period').value, today = isoDate(), cutoff = addDays(today, -period);
  const key = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const usage = new Map();
  for (const t of ST.raw.transData) {
    if (t.date <= cutoff || t.date > today) continue;
    const k = key(t.name), u = usage.get(k) || { total: 0, byDay: new Map() };
    u.total += t.qty; u.byDay.set(t.date, (u.byDay.get(t.date) || 0) + t.qty); usage.set(k, u);
  }
  const first = {}; for (const [n, d] of Object.entries(ST.raw.firstSeen || {})) { const k = key(n); if (!first[k] || d < first[k]) first[k] = d; }
  const byKey = (obj, n) => { for (const [x, v] of Object.entries(obj || {})) if (key(x) === key(n)) return v; return undefined; };
  const prev = new Map(ST.list.map(s => [s.productName, s]));
  const seen = new Set();
  ST.list = ST.raw.productNames.filter(n => { const k = key(n); if (seen.has(k)) return false; seen.add(k); return true; }).map(name => {
    const k = key(name), u = usage.get(k) || { total: 0, byDay: new Map() };
    const since = first[k] && first[k] > cutoff ? Math.max(1, Math.round((Date.parse(today) - Date.parse(first[k])) / 86400000) + 1) : period;
    const days = Math.min(period, since);
    const avg = u.total / days;
    const daily = [...u.byDay.values()], zeros = Math.max(0, days - daily.length);
    const variance = days > 1 ? (daily.reduce((s, x) => s + (x - avg) ** 2, 0) + zeros * avg * avg) / (days - 1) : 0;
    const saved = ST.raw.settingsMap[name] || byKey(ST.raw.settingsMap, name) || {}, p = prev.get(name);
    const po = byKey(ST.raw.leadPo, name), sup = byKey(ST.raw.leadSupplier, name);
    const auto = po ? [Math.max(1, Math.ceil(po.days)), `ประวัติ PO (${po.n} ครั้ง)`] : sup ? [sup, 'ผู้จำหน่ายหลัก'] : [7, 'ค่าเริ่มต้น'];
    const it = { productName: name, totalOut: Math.round(u.total * 100) / 100, activeDays: u.byDay.size, periodDays: days,
      avgDailyUsage: Math.round(avg * 100) / 100, sdDaily: Math.sqrt(variance), peak: Math.max(0, ...daily),
      // 7 วัน = ค่าเริ่มต้นของระบบเดิม → ถือว่ายังไม่ได้ตั้งเอง ใช้ค่าอัตโนมัติแทน
      leadTime: p ? p.leadTime : (saved.leadTime && saved.leadTime !== 7 ? saved.leadTime : auto[0]),
      leadSrc: p ? p.leadSrc : (saved.leadTime && saved.leadTime !== 7 ? 'ตั้งไว้เดิม' : auto[1]), leadAuto: auto,
      useDaily: p ? p.useDaily : Math.round(avg * 100) / 100, savedRop: saved.reorderPoint || 0 };
    return recalc(it);
  });
  drawSettings();
}
function recalc(it) {
  const z = num(($('#st-sl') || {}).value) || 1.65, L = num(it.leadTime), use = num(it.useDaily);
  // ไม่มีการเบิกในช่วงนี้ → คงจุดสั่งซื้อเดิมไว้ (ไม่ล้างค่าที่ตั้งไว้)
  if (!(use > 0) && !(it.totalOut > 0)) { it.minStock = 0; it.safetyStock = 0; it.reorderPoint = it.savedRop; it.noData = true; return it; }
  it.noData = false;
  const sd = it.avgDailyUsage > 0 ? it.sdDaily * use / it.avgDailyUsage : 0;   // ปรับ SD ตามสัดส่วนถ้าแก้ "ใช้ต่อวัน" เอง
  it.minStock = Math.round(use * L * 100) / 100;
  it.safetyStock = Math.round(z * sd * Math.sqrt(L) * 100) / 100;
  it.reorderPoint = Math.ceil(it.minStock + it.safetyStock);
  it.maxDailyUsage = it.peak;
  return it;
}
function drawSettings() {
  const L = ST.list;
  $('#st-usage-table').innerHTML = L.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>สินค้า</th><th class="num">ยอดเบิกรวม</th><th class="num">วันที่มีการเบิก</th><th class="num">เฉลี่ย/วัน</th><th class="num">สูงสุด/วัน</th><th class="num" style="width:170px">ใช้ต่อวัน (ที่ใช้คำนวณ)</th></tr></thead><tbody>
    ${L.map((s, i) => `<tr><td class="muted">${i + 1}</td><td class="strong">${esc(s.productName)}</td><td class="num">${fmt(s.totalOut)}</td><td class="num">${s.activeDays} <small class="muted">/ ${s.periodDays}</small></td><td class="num" style="color:var(--blue);font-weight:600">${fmt(s.avgDailyUsage)}</td><td class="num">${fmt(s.peak)}</td>
      <td class="num"><input class="input input-sm right" type="number" min="0" step="any" data-k="useDaily" data-i="${i}" value="${s.useDaily}"></td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มีสินค้า');
  const f = $('#st-filter').value;
  const rows = L.map((s, i) => ({ s, i })).filter(({ s }) => f === 'ALL' || (f === 'HAS' ? !s.noData : s.noData));
  $('#st-rop-table').innerHTML = rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th class="sortable" id="st-sort">สินค้า <i class="bi bi-arrow-down-up"></i></th><th class="num" style="width:130px">Lead Time (วัน)</th><th class="num" style="width:130px">ใช้ต่อวัน</th><th class="num">Minimum</th><th class="num">Safety</th><th class="num">Reorder Point</th><th class="num">ค่าเดิม</th></tr></thead><tbody>
    ${rows.map(({ s, i }) => `<tr><td class="strong">${esc(s.productName)}${s.noData ? '<br><small class="muted">ไม่มีการเบิกในช่วงนี้ — คงค่าเดิม</small>' : ''}</td>
      <td><input class="input input-sm right" type="number" min="0" step="any" data-k="leadTime" data-i="${i}" value="${s.leadTime}"><small class="muted" data-c="src" data-i="${i}">${esc(s.leadSrc)}</small></td>
      <td><input class="input input-sm right" type="number" min="0" step="any" data-k="useDaily" data-i="${i}" value="${s.useDaily}"></td>
      <td class="num" data-c="min" data-i="${i}">${fmt(s.minStock)}</td><td class="num" data-c="safety" data-i="${i}">${fmt(s.safetyStock)}</td><td class="num strong" style="color:var(--blue)" data-c="rop" data-i="${i}">${fmt(s.reorderPoint)}</td>
      <td class="num muted">${s.savedRop ? fmt(s.savedRop) : '-'}</td></tr>`).join('')}</tbody></table></div>` : empty('ไม่มีรายการตามตัวกรอง');
  $$('#st-usage-table input, #st-rop-table input').forEach(inp => inp.addEventListener('input', () => {
    const it = ST.list[+inp.dataset.i]; it[inp.dataset.k] = num(inp.value); if (inp.dataset.k === 'leadTime') it.leadSrc = 'กรอกเอง'; recalc(it);
    $$(`[data-i="${inp.dataset.i}"]`).forEach(el => {
      if (el !== inp && el.dataset.k === inp.dataset.k) el.value = inp.value;
      if (el.dataset.c) el.textContent = el.dataset.c === 'src' ? it.leadSrc : fmt({ min: it.minStock, safety: it.safetyStock, rop: it.reorderPoint }[el.dataset.c]);
    });
  }));
  const so = $('#st-sort'); if (so) so.onclick = () => { ST.sortAsc = !ST.sortAsc; ST.list.sort((a, b) => (ST.sortAsc ? 1 : -1) * a.productName.localeCompare(b.productName, 'th')); drawSettings(); };
}
$('#st-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { ST.tab = b.dataset.v; renderSettings({}); } });
$('#st-period').addEventListener('change', () => { ST.list = []; computeSettings(); });
$('#st-sl').addEventListener('change', () => { ST.list.forEach(recalc); drawSettings(); });
$('#st-filter').addEventListener('change', drawSettings);
$('#st-save').addEventListener('click', async () => {
  loading('กำลังบันทึก...');
  try {
    const res = await api('saveSettings', ST.list.filter(s => !s.noData || s.savedRop).map(s => ({ productName: s.productName, leadTime: s.leadTime, avgDailyUsage: s.useDaily, maxDailyUsage: s.peak, minStock: s.minStock, safetyStock: s.safetyStock, reorderPoint: s.reorderPoint })));
    if (!res.success) return Swal.fire({ icon: 'error', title: res.message });
    ST.raw = null; await loadAll(true);
    Swal.fire({ icon: 'success', title: 'บันทึกการตั้งค่าเรียบร้อย', timer: 1500, showConfirmButton: false });
  } catch (e) { fail(e); }
});
const addMaster = (fn, input) => async e => {
  e.preventDefault();
  const v = $(input).value.trim(); if (!v) return;
  try {
    const res = await api(fn, v);
    if (!res.success) return Swal.fire({ icon: 'warning', title: res.message });
    $(input).value = ''; toast(res.message); await loadAll(true);
  } catch (err) { fail(err); }
};
$('#st-wh-form').addEventListener('submit', addMaster('addWarehouse', '#st-wh-name'));
$('#st-cat-form').addEventListener('submit', addMaster('addCategory', '#st-cat-name'));

// ---------------------------------------------------------------- USERS
let usLogTab = 'login';
const AUDIT_TH = { add_warehouses: 'เพิ่มคลัง', add_categories: 'เพิ่มหมวดหมู่', add_product: 'เพิ่มสินค้า', bulk_import: 'นำเข้า Excel', create_user: 'สร้างผู้ใช้',
  save_settings: 'บันทึกตั้งค่า Stock', update_item: 'แก้ไขรายการ', delete_item: 'ลบรายการ', update_user: 'แก้ไขผู้ใช้',
  request_reset: 'ขอลิงก์ตั้งรหัสผ่านใหม่', reset_password: 'ตั้งรหัสผ่านใหม่ทางอีเมล', reset_mail_failed: 'ส่งอีเมลไม่สำเร็จ' };
let usList = [];
// สถานะการส่งอีเมลย้ายไปหน้า "ตั้งค่าแจ้งเตือน" (pro.js) — หน้านี้แสดงแค่ลิงก์
async function renderMailStatus() {
  const box = $('#us-mail');
  if (typeof renderAlertSettings === 'function') {
    box.innerHTML = `<div class="small"><i class="bi bi-envelope"></i> สถานะการส่งอีเมล ผู้รับ และอีเมลสรุปแจ้งเตือน ตั้งค่าได้ที่เมนู <a href="#/alertsettings">ตั้งค่าแจ้งเตือน</a></div>`;
    return;
  }
  try {
    const m = await api('getMailStatus');
    box.innerHTML = `<div class="card-head"><h3><i class="bi bi-envelope"></i> อีเมลรีเซ็ตรหัสผ่าน</h3>
        ${m.configured ? '<button class="btn btn-ghost btn-sm" id="us-mail-test"><i class="bi bi-send"></i> ส่งอีเมลทดสอบถึงฉัน</button>' : ''}</div>
      <div style="display:grid;gap:6px" class="small">
        <div>${m.configured ? `<span class="badge st-Normal">พร้อมใช้งาน</span> ส่งผ่าน ${esc(m.provider)} · ผู้ส่ง ${esc(m.from)}`
          : '<span class="badge st-Critical">ยังไม่ได้ตั้งค่า</span> ต้องเพิ่ม Secret <code>BREVO_API_KEY</code> (หรือ <code>RESEND_API_KEY</code>) และ <code>MAIL_FROM</code> ใน Supabase'}</div>
        <div class="muted">ลิงก์ในอีเมลจะเปิดที่: ${m.appUrl ? esc(m.appUrl) : 'ยังไม่ได้บันทึก — ให้ Admin เข้าสู่ระบบจากลิงก์ออนไลน์ (https) หนึ่งครั้ง'}</div>
        ${S.session.email ? '' : '<div style="color:var(--danger,#a53c33)"><i class="bi bi-exclamation-triangle"></i> บัญชีของคุณยังไม่มีอีเมล — กด แก้ไข ที่บัญชีของคุณด้านล่างเพื่อใส่อีเมล</div>'}
      </div>`;
  } catch (e) { box.innerHTML = empty(e.message); }
}
$('#us-mail').addEventListener('click', async e => {
  const b = e.target.closest('#us-mail-test');
  if (!b) return;
  b.disabled = true;
  try {
    const res = await api('sendTestEmail');
    Swal.fire({ icon: res.success ? 'success' : 'error', title: res.success ? 'ส่งแล้ว' : 'ส่งไม่สำเร็จ', text: res.message });
  } catch (e2) { fail(e2); }
  finally { b.disabled = false; }
});
async function renderUsers() {
  renderMailStatus();
  try {
    const users = usList = await api('getUsersList');
    drawNewUserSections();
    $('#us-table').innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr><th>ผู้ใช้</th><th>บทบาท</th><th>แจ้งเตือน</th><th></th></tr></thead><tbody>
      ${users.map((u, i) => `<tr><td><div style="display:flex;gap:10px;align-items:center">${avatarHtml(u.displayName, u.avatar, 30)}<div><strong>${esc(u.displayName)}</strong><div class="small muted">${u.email ? esc(u.email) : '<span style="color:#a53c33">ยังไม่มีอีเมล</span>'}</div></div></div></td>
        <td><span class="badge plain r-${esc(u.role)}">${esc(u.role)}</span>${secDefs().length > 1 ? `<div class="small muted" style="margin-top:4px">${u.role === 'Admin' || (u.sections || []).length === secDefs().length ? 'ทุกส่วนงาน' : esc((u.sections || []).map(secName).join(', '))}</div>` : ''}</td><td>${u.emailAlert === 'Yes' ? '<i class="bi bi-bell-fill" style="color:var(--ok)"></i>' : '<i class="bi bi-bell-slash muted"></i>'}</td>
        <td class="right nowrap"><button class="btn btn-ghost btn-sm" data-edit-user="${i}" title="แก้ไขผู้ใช้"><i class="bi bi-pencil-square"></i> แก้ไข</button>${u.username === S.session.username ? '' : ` <button class="btn btn-danger-ghost btn-sm btn-icon" data-del-user="${i}" title="ลบผู้ใช้"><i class="bi bi-trash3"></i></button>`}</td></tr>`).join('')}</tbody></table></div>`;
  } catch (e) { $('#us-table').innerHTML = empty(e.message); }
  renderUserLog();
}
$('#us-table').addEventListener('click', e => {
  const b = e.target.closest('[data-edit-user]');
  if (b && usList[b.dataset.editUser]) editUser(usList[b.dataset.editUser]);
  const d = e.target.closest('[data-del-user]');
  if (d && usList[d.dataset.delUser]) deleteUser(usList[d.dataset.delUser]);
});
async function deleteUser(u) {
  const c = await Swal.fire({ icon: 'warning', title: 'ลบผู้ใช้นี้?',
    html: `<b>${esc(u.displayName)}</b> (${esc(u.email || u.username)}) · ${esc(u.role)}<div class="small muted" style="margin-top:8px">บัญชีจะเข้าสู่ระบบไม่ได้อีก และถูกออกจากระบบทันที · ประวัติเอกสารที่ผู้ใช้นี้บันทึกไว้ยังอยู่ครบ · ลบแล้วกู้คืนไม่ได้</div>`,
    showCancelButton: true, confirmButtonText: 'ลบผู้ใช้', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#a53c33', focusCancel: true });
  if (!c.isConfirmed) return;
  try { const res = await api('deleteUser', u.username); if (!res.success) return Swal.fire({ icon: 'error', title: res.message }); toast(res.message); renderUsers(); } catch (e) { fail(e); }
}
// ตัวเลือกส่วนงานของบัญชี (Admin เห็นทุกส่วนเสมอ)
const secChecks = sel => secDefs().map(s => `<label class="check"><input type="checkbox" value="${esc(s.code)}"${sel.includes(s.code) ? ' checked' : ''}> ${esc(s.name)}</label>`).join('');
const readSecChecks = box => $$('input:checked', box).map(x => x.value);
function drawNewUserSections() {
  const w = $('#us-sec-wrap'); if (!w || secDefs().length < 2) return;
  if (!$('#us-sec').children.length) $('#us-sec').innerHTML = secChecks([curSection()]);
  w.classList.toggle('hidden', ($('#us-role input:checked') || {}).value === 'Admin');
}
$('#us-role').addEventListener('change', drawNewUserSections);
async function editUser(u) {
  const isMe = u.username === S.session.username;
  const r = await Swal.fire({
    title: 'แก้ไขผู้ใช้',
    html: `<div class="form-grid swal-left">
      <div style="display:flex;gap:12px;align-items:center">${avatarHtml(u.displayName, u.avatar, 44)}<div class="small muted">${isMe ? 'บัญชีของคุณ' : 'รูปโปรไฟล์ผู้ใช้ตั้งเองได้จากเมนูบัญชี'}</div></div>
      <label class="field"><span>อีเมล (ใช้เข้าสู่ระบบ) *</span><input id="eu-email" type="email" class="input" value="${esc(u.email || '')}" autocomplete="off"></label>
      <label class="field"><span>ชื่อที่แสดง *</span><input id="eu-display" class="input" value="${esc(u.displayName)}"></label>
      <label class="field"><span>บทบาท</span><select id="eu-role" class="select">
        ${[['Admin', 'Admin — ผู้ดูแลระบบ'], ['Manager', 'Manager — ผู้จัดการ (อนุมัติ)'], ['Staff', 'Staff — พนักงาน'], ['User', 'User — รับเข้า/เบิกออกอย่างเดียว'], ['Viewer', 'Viewer — ดูอย่างเดียว']].map(([x, t]) => `<option value="${x}"${x === u.role ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      ${secDefs().length > 1 ? `<div class="field" id="eu-sec-wrap"><span>ส่วนงานที่ทำได้</span><div class="sec-checks" id="eu-sec">${secChecks(u.sections || [])}</div></div>` : ''}
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="eu-alert"${u.emailAlert === 'Yes' ? ' checked' : ''}> ส่งอีเมลแจ้งเตือนสต็อก</label>
      <label class="field"><span>อีเมลรับแจ้งเตือน (เว้นว่าง = ใช้อีเมลเข้าสู่ระบบ)</span><input id="eu-aemail" type="email" class="input" value="${esc(u.alertEmail || '')}" autocomplete="off"></label>
      <div class="small muted" style="margin-top:6px">ตั้งรหัสผ่านใหม่ (เว้นว่างถ้าไม่เปลี่ยน)</div>
      <label class="field"><span>รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)</span><input type="password" id="eu-pass" class="input" autocomplete="new-password"></label>
      <label class="field"><span>ยืนยันรหัสผ่านใหม่</span><input type="password" id="eu-pass2" class="input" autocomplete="new-password"></label></div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', focusConfirm: false,
    didOpen: () => { const w = $('#eu-sec-wrap'), f = () => w && w.classList.toggle('hidden', $('#eu-role').value === 'Admin'); f(); $('#eu-role').addEventListener('change', f); },
    preConfirm: () => {
      const d = { displayName: $('#eu-display').value.trim(), role: $('#eu-role').value,
        email: $('#eu-email').value.trim().toLowerCase(), enableAlert: $('#eu-alert').checked, password: $('#eu-pass').value,
        alertEmail: $('#eu-aemail').value.trim().toLowerCase() };
      if (!d.email || !d.displayName) return Swal.showValidationMessage('กรุณากรอกอีเมลและชื่อที่แสดง');
      if (d.alertEmail && !looksEmail(d.alertEmail)) return Swal.showValidationMessage('รูปแบบอีเมลรับแจ้งเตือนไม่ถูกต้อง');
      if (!looksEmail(d.email)) return Swal.showValidationMessage('รูปแบบอีเมลไม่ถูกต้อง');
      if (d.password && d.password.length < 6) return Swal.showValidationMessage('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
      if (d.password !== $('#eu-pass2').value) return Swal.showValidationMessage('รหัสผ่านใหม่ไม่ตรงกัน');
      if ($('#eu-sec')) { d.sections = readSecChecks($('#eu-sec')); if (d.role !== 'Admin' && !d.sections.length) return Swal.showValidationMessage('กรุณาเลือกส่วนงานอย่างน้อย 1 ส่วน'); }
      return d;
    },
  });
  if (!r.isConfirmed) return;
  try {
    const res = await api('updateUser', u.username, r.value);
    if (!res.success) return Swal.fire({ icon: 'error', title: res.message });
    if (isMe) {
      saveSession(res.profile);
      if (res.profile.role !== 'Admin') return location.reload();
    }
    toast(r.value.password ? `บันทึกแล้ว · ตั้งรหัสผ่านใหม่ให้ ${res.profile.email || res.profile.username} แล้ว` : 'บันทึกข้อมูลผู้ใช้แล้ว');
    renderUsers();
  } catch (e) { fail(e); }
}
async function renderUserLog() {
  $$('#us-log-tabs button').forEach(b => b.classList.toggle('active', b.dataset.v === usLogTab));
  try {
    if (usLogTab === 'login') {
      const h = await api('getLoginHistory');
      $('#us-log').innerHTML = h.length ? `<table class="tbl"><thead><tr><th>วัน/เวลา</th><th>ผู้ใช้</th><th>ผล</th></tr></thead><tbody>
        ${h.map(x => `<tr><td class="nowrap">${fmtTs(x[0])}</td><td>${esc(x[1])}</td><td><span class="badge ${x[2] === 'สำเร็จ' ? 'st-Normal' : 'st-Critical'}">${esc(x[2])}</span></td></tr>`).join('')}</tbody></table>` : empty('ยังไม่มีประวัติ');
    } else {
      const a = await api('getAuditLog');
      $('#us-log').innerHTML = a.length ? `<table class="tbl"><thead><tr><th>วัน/เวลา</th><th>ผู้ใช้</th><th>กิจกรรม</th><th>รายละเอียด</th></tr></thead><tbody>
        ${a.map(x => { let d = ''; try { const o = JSON.parse(x.detail); d = o.name || o.username || (o.count ? `${o.count} รายการ` : '') || (o.orig ? `${o.orig.name || o.orig.barcode} / Lot ${o.orig.lot}` : ''); } catch (e) {}
          return `<tr><td class="nowrap">${fmtTs(x.ts)}</td><td>${esc(x.user)}</td><td>${esc(AUDIT_TH[x.action] || x.action)}</td><td class="small muted">${esc(d)}</td></tr>`; }).join('')}</tbody></table>` : empty('ยังไม่มีกิจกรรม');
    }
  } catch (e) { $('#us-log').innerHTML = empty(e.message); }
}
$('#us-log-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { usLogTab = b.dataset.v; renderUserLog(); } });
$('#us-form').addEventListener('submit', async e => {
  e.preventDefault();
  const d = { password: $('#us-password').value, displayName: $('#us-display').value.trim(), email: $('#us-email').value.trim().toLowerCase(),
    role: ($('#us-role input:checked') || {}).value || 'Staff', enableAlert: $('#us-alert').checked };
  const err = $('#us-error'); err.textContent = '';
  if (!d.email || !d.password || !d.displayName) { err.textContent = 'กรุณากรอกช่องที่มี * ให้ครบ'; return; }
  if (!looksEmail(d.email)) { err.textContent = 'รูปแบบอีเมลไม่ถูกต้อง'; return; }
  if (d.password.length < 6) { err.textContent = 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'; return; }
  if (secDefs().length > 1 && $('#us-sec')) { d.sections = readSecChecks($('#us-sec')); if (d.role !== 'Admin' && !d.sections.length) { err.textContent = 'กรุณาเลือกส่วนงานอย่างน้อย 1 ส่วน'; return; } }
  try {
    const res = await api('createUser', d);
    if (!res.success) { err.textContent = res.message; return; }
    $('#us-form').reset(); if ($('#us-sec')) $('#us-sec').innerHTML = ''; drawNewUserSections(); toast(`สร้างบัญชี ${d.email} แล้ว`); renderUsers();
  } catch (e2) { err.textContent = e2.message; }
});

// ---------------------------------------------------------------- STOCK COUNT (ตรวจนับสต็อก)
const CNT = { tab: 'history', list: null, sheet: null };
const CF = { sheet: null, values: {}, notes: {}, photos: [], loadedWh: null };
const photoCache = new Map();
const cKey = (bc, lot, wh) => [bc, lot, wh || ''].join('|');
const daysSince = d => d ? Math.round((new Date(isoDate() + 'T00:00:00') - new Date(String(d).slice(0, 10) + 'T00:00:00')) / 864e5) : null;
const agoText = n => n === null ? '' : n <= 0 ? 'วันนี้' : n === 1 ? 'เมื่อวาน' : `${fmt(n)} วันก่อน`;
// แสดง "นับล่าสุด" พร้อมสี: ≤ 30 วัน เขียว, ≤ 90 วัน ส้ม, เกิน/ไม่เคยนับ แดง
function lastCountHtml(lc, withNo = false) {
  if (!lc) return '<span class="last-none small"><i class="bi bi-dash-circle"></i> ยังไม่เคยนับ</span>';
  const n = daysSince(lc.date), cls = n <= 30 ? 'last-ok' : n <= 90 ? 'last-old' : 'last-none';
  return `<span class="${cls}">${fmtDate(lc.date)}</span><div class="small muted">${agoText(n)}${withNo && lc.countNo ? ' · ' + esc(lc.countNo) : ''}</div>`;
}

let cntFormOpen = false;
async function renderCount({ params, changed, fromData }) {
  const isForm = params.get('new') === '1' && can('Staff');
  $('#cnt-list-view').classList.toggle('hidden', isForm);
  $('#cnt-form-view').classList.toggle('hidden', !isForm);
  $('#page-title').textContent = isForm ? 'บันทึกการตรวจนับ' : PAGES.count.title;
  if (isForm) {
    if (fromData && cntFormOpen && CF.sheet) return;          // รีเฟรชอัตโนมัติ: ไม่วาดฟอร์มใหม่ (กันช่องที่กำลังพิมพ์หาย)
    const fresh = !cntFormOpen || changed; cntFormOpen = true;
    return renderCountForm(fresh);
  }
  cntFormOpen = false;
  $$('#cnt-tabs button').forEach(b => b.classList.toggle('active', b.dataset.v === CNT.tab));
  if (changed || !CNT.list || !CNT.sheet) {
    $('#cnt-table').innerHTML = empty('กำลังโหลด...', 'hourglass');
    try { [CNT.list, CNT.sheet] = await Promise.all([api('getStockCounts'), api('getCountSheet', {})]); }
    catch (e) { $('#cnt-table').innerHTML = empty(e.message, 'exclamation-circle'); return; }
  }
  const items = CNT.sheet.items, last = CNT.sheet.lastCount;
  const never = items.filter(i => !i.lastCount).length, stale = items.filter(i => i.lastCount && daysSince(i.lastCount.date) > 30).length;
  const month = CNT.list.filter(c => daysSince(c.date) <= 30).length;
  $('#cnt-kpis').innerHTML = `
    <div class="kpi k-blue"><span class="kpi-label"><i class="bi bi-calendar-check"></i> นับสต็อกล่าสุด</span>
      <span class="kpi-value">${last ? fmtDate(last.date) : '-'}</span><span class="kpi-foot">${last ? `${agoText(daysSince(last.date))} · โดย ${esc(last.user)} · ${esc(last.countNo)}` : 'ยังไม่เคยบันทึกการนับ'}</span></div>
    <div class="kpi"><span class="kpi-label"><i class="bi bi-clipboard-data"></i> นับใน 30 วันล่าสุด</span>
      <span class="kpi-value">${fmt(month)}<small>ครั้ง</small></span><span class="kpi-foot">ทั้งหมด ${fmt(CNT.list.length)} ครั้ง</span></div>
    <div class="kpi k-warn"><span class="kpi-label"><i class="bi bi-hourglass-bottom"></i> นับเกิน 30 วันแล้ว</span>
      <span class="kpi-value">${fmt(stale)}<small>Lot</small></span><span class="kpi-foot">ควรนับรอบถัดไป</span></div>
    <div class="kpi k-crit"><span class="kpi-label"><i class="bi bi-question-octagon"></i> ยังไม่เคยนับ</span>
      <span class="kpi-value">${fmt(never)}<small>Lot</small></span><span class="kpi-foot">จาก ${fmt(items.length)} Lot ที่มีของ</span></div>`;
  if (CNT.tab === 'history') {
    $('#cnt-table').innerHTML = CNT.list.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>เลขที่ใบนับ</th><th>วันที่นับ</th><th>คลัง</th><th class="num">รายการ</th><th class="num">ไม่ตรงระบบ</th><th class="num">รูป</th><th>ปรับยอด</th><th>ผู้นับ</th><th></th></tr></thead><tbody>
      ${CNT.list.map(c => `<tr class="clickable" data-cnt="${esc(c.countNo)}"><td class="mono strong">${esc(c.countNo)}</td><td class="nowrap">${fmtDate(c.date)}<div class="small muted">${agoText(daysSince(c.date))}</div></td>
        <td><span class="tag-wh">${esc(c.warehouse || 'ทุกคลัง')}</span></td><td class="num">${c.items}</td>
        <td class="num ${c.diffs ? 'diff-neg' : 'diff-zero'}">${c.diffs ? fmt(c.diffs) : '<i class="bi bi-check2"></i> ตรง'}</td>
        <td class="num">${c.photos ? `<i class="bi bi-image"></i> ${c.photos}` : '<span class="muted">-</span>'}</td>
        <td>${c.adjusted ? '<span class="badge plain t-IN">ปรับแล้ว</span>' : '<span class="muted small">เก็บหลักฐาน</span>'}</td>
        <td>${esc(c.user)}${c.note ? `<div class="small muted">${esc(c.note)}</div>` : ''}</td><td class="num"><i class="bi bi-chevron-right muted"></i></td></tr>`).join('')}
      </tbody></table></div>` : empty('ยังไม่มีการบันทึกการนับ — กด "บันทึกการนับใหม่" เพื่อเริ่ม', 'clipboard-check');
    $$('#cnt-table [data-cnt]').forEach(r => r.onclick = () => openCount(r.dataset.cnt));
  } else {
    const age = i => i.lastCount ? daysSince(i.lastCount.date) : 1e9;   // ยังไม่เคยนับ / นับนานสุด ขึ้นก่อน
    const rows = [...items].sort((a, b) => age(b) - age(a) || a.name.localeCompare(b.name, 'th'));
    $('#cnt-table').innerHTML = rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>สินค้า</th><th>Lot</th><th>วันหมดอายุ</th><th>คลัง</th><th class="num">ยอดในระบบ</th><th>นับล่าสุด</th></tr></thead><tbody>
      ${rows.map(i => `<tr class="clickable" data-bc="${esc(i.barcode)}"><td class="prod-cell"><strong>${esc(i.name)}</strong><small class="mono">${esc(i.barcode)}</small></td>
        <td class="mono">${esc(i.lot)}</td><td class="nowrap">${fmtDate(i.exp)}</td><td><span class="tag-wh">${esc(i.warehouse || '-')}</span></td>
        <td class="num qty-strong">${fmt(i.qty)}</td><td class="nowrap">${lastCountHtml(i.lastCount, true)}</td></tr>`).join('')}
      </tbody></table></div>` : empty('ไม่มีสินค้าคงคลัง', 'box-seam');
    $$('#cnt-table [data-bc]').forEach(r => r.onclick = () => openStockCard(r.dataset.bc));
  }
}
$$('#cnt-tabs button').forEach(b => b.addEventListener('click', () => { CNT.tab = b.dataset.v; renderCount({ params: new URLSearchParams() }); }));

// ----- ฟอร์มบันทึกการนับ
async function renderCountForm(changed) {
  const sel = $('#cf-wh');
  if (changed) {
    if (!Object.keys(CF.values).length) CF.sheet = null;      // เข้าฟอร์มใหม่และยังไม่ได้กรอก → โหลดยอดล่าสุด
    if (!$('#cf-date').value) $('#cf-date').value = isoDate();
    $('#cf-date').max = isoDate();
    const v = sel.value;
    sel.innerHTML = '<option value="">ทุกคลัง</option>' + S.warehouses.map(w => `<option>${esc(w)}</option>`).join('');
    if (S.warehouses.includes(v)) sel.value = v;
  }
  if (!CF.sheet || CF.loadedWh !== sel.value) {
    $('#cf-table').innerHTML = empty('กำลังโหลดรายการสินค้า...', 'hourglass');
    try { CF.sheet = await api('getCountSheet', { warehouse: sel.value }); CF.loadedWh = sel.value; }
    catch (e) { $('#cf-table').innerHTML = empty(e.message, 'exclamation-circle'); return; }
  }
  const last = CF.sheet.lastCount;
  $('#cf-last').innerHTML = `<i class="bi bi-clock-history"></i> <span>นับสต็อกล่าสุด${sel.value ? ` (${esc(sel.value)})` : ''}: ${last
    ? `<b>${fmtDate(last.date)}</b> — ${agoText(daysSince(last.date))} โดย ${esc(last.user)} <a href="#" id="cf-last-open" class="mono">${esc(last.countNo)}</a>`
    : '<b>ยังไม่เคยนับ</b>'}</span>`;
  if ($('#cf-last-open')) $('#cf-last-open').onclick = e => { e.preventDefault(); openCount(last.countNo); };
  const items = CF.sheet.items;
  $('#cf-table').innerHTML = items.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>สินค้า</th><th>Lot / หมดอายุ</th><th>คลัง</th><th>นับล่าสุด</th><th class="num">ยอดในระบบ</th><th class="num">นับได้</th><th class="num">ผลต่าง</th></tr></thead><tbody>
    ${items.map((i, n) => { const k = cKey(i.barcode, i.lot, i.warehouse); return `<tr data-k="${esc(k)}" data-n="${n}" data-search="${esc([i.name, i.barcode, i.lot].join(' ').toLowerCase())}">
      <td class="muted">${n + 1}</td><td class="prod-cell"><strong>${esc(i.name)}</strong><small class="mono">${esc(i.barcode)}</small></td>
      <td class="nowrap"><span class="mono">${esc(i.lot)}</span><div class="small muted">${fmtDate(i.exp)}</div></td><td><span class="tag-wh">${esc(i.warehouse || '-')}</span></td>
      <td class="nowrap">${lastCountHtml(i.lastCount)}</td><td class="num">${fmt(i.qty)}</td>
      <td class="num"><input class="input cnt-input" type="number" inputmode="decimal" min="0" step="any" data-cnt-in="${n}" value="${esc(CF.values[k] ?? '')}"></td>
      <td class="num" data-diff="${n}"></td></tr>`; }).join('')}
    </tbody></table></div>` : empty(sel.value ? 'คลังนี้ไม่มีสินค้าคงเหลือ' : 'ไม่มีสินค้าคงคลัง', 'box-seam');
  $$('#cf-table [data-cnt-in]').forEach(inp => inp.addEventListener('input', () => { const i = items[inp.dataset.cntIn]; CF.values[cKey(i.barcode, i.lot, i.warehouse)] = inp.value; updateCountRow(+inp.dataset.cntIn); updateCountSummary(); }));
  items.forEach((_, n) => updateCountRow(n));
  filterCountRows(); updateCountSummary(); renderCountPhotos();
}
function updateCountRow(n) {
  const i = CF.sheet.items[n], v = CF.values[cKey(i.barcode, i.lot, i.warehouse)], cell = $(`#cf-table [data-diff="${n}"]`);
  if (!cell) return;
  const has = v !== undefined && v !== '';
  cell.closest('tr').classList.toggle('counted', has);
  if (!has) { cell.innerHTML = '<span class="muted">-</span>'; return; }
  const d = Math.round((num(v) - i.qty) * 100) / 100;
  cell.innerHTML = d === 0 ? '<span class="diff-zero"><i class="bi bi-check2"></i> ตรง</span>' : `<span class="${d > 0 ? 'diff-pos' : 'diff-neg'}">${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}</span>`;
}
function countedItems() {
  return CF.sheet ? CF.sheet.items.filter(i => { const v = CF.values[cKey(i.barcode, i.lot, i.warehouse)]; return v !== undefined && v !== ''; }) : [];
}
function updateCountSummary() {
  const done = countedItems(), diffs = done.filter(i => Math.round((num(CF.values[cKey(i.barcode, i.lot, i.warehouse)]) - i.qty) * 100) !== 0).length;
  $('#cf-summary').innerHTML = `นับแล้ว <b>${done.length}</b> / ${CF.sheet ? CF.sheet.items.length : 0} Lot${diffs ? ` · <span class="diff-neg">ไม่ตรงระบบ ${diffs}</span>` : ''}`;
}
function filterCountRows() {
  const q = $('#cf-q').value.trim().toLowerCase();
  $$('#cf-table tr[data-search]').forEach(tr => { tr.style.display = !q || tr.dataset.search.includes(q) ? '' : 'none'; });
}
$('#cf-q').addEventListener('input', debounce(filterCountRows, 120));
$('#cf-wh').addEventListener('change', () => renderCountForm(false));
$('#cf-fill').addEventListener('click', () => {
  let n = 0;
  $$('#cf-table [data-cnt-in]').forEach(inp => {
    if (inp.value !== '' || inp.closest('tr').style.display === 'none') return;
    const i = CF.sheet.items[inp.dataset.cntIn]; inp.value = i.qty; CF.values[cKey(i.barcode, i.lot, i.warehouse)] = String(i.qty); updateCountRow(+inp.dataset.cntIn); n++;
  });
  updateCountSummary(); toast(n ? `เติมยอดตามระบบ ${n} รายการ — แก้เฉพาะรายการที่นับได้ไม่ตรง` : 'ไม่มีช่องว่างให้เติม', n ? 'success' : 'info');
});

// ----- รูปหลักฐาน: ย่อด้านยาวสุด 1600px เป็น JPEG และพิมพ์วันเวลาถ่าย/ผู้แนบลงมุมรูป
function compressPhoto(file, maxSide = 1600) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) return reject(new Error(`${file.name}: ไม่ใช่ไฟล์รูป`));
    if (file.size > 30 * 1024 * 1024) return reject(new Error(`${file.name}: ไฟล์ใหญ่เกิน 30 MB`));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      const when = new Date(file.lastModified || Date.now());
      const stamp = `${when.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} ${when.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} · ${S.session.displayName || S.session.username}`;
      const fs = Math.max(14, Math.round(w / 45));
      ctx.font = `600 ${fs}px 'IBM Plex Sans Thai', sans-serif`;
      const tw = ctx.measureText(stamp).width;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(w - tw - fs * 1.4, h - fs * 2, tw + fs * 1.4, fs * 2);
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(stamp, w - tw - fs * 0.7, h - fs);
      let q = 0.8, data = c.toDataURL('image/jpeg', q);
      while (data.length > 850000 && q > 0.35) { q -= 0.1; data = c.toDataURL('image/jpeg', q); }
      c.width = c.height = 0;   // คืนหน่วยความจำ (iOS จำกัดพื้นที่ canvas รวม)
      if (data.length > 850000) return reject(new Error(`${file.name}: รูปใหญ่เกินไป`));
      resolve(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name}: เปิดไฟล์รูปไม่ได้ (ถ้าเป็น HEIC ให้ตั้งกล้องเป็น JPG)`)); };
    img.src = url;
  });
}
function renderCountPhotos() {
  $('#cf-photos').innerHTML = CF.photos.map((p, n) => `<div class="photo-tile" data-ph="${n}"><img src="${p.data}" alt=""><button class="ph-del" data-ph-del="${n}" title="ลบรูป"><i class="bi bi-x-lg"></i></button>${p.caption ? `<span class="ph-cap">${esc(p.caption)}</span>` : ''}</div>`).join('')
    + (CF.photos.length < 12 ? '<button class="photo-add" id="cf-add-photo" type="button"><i class="bi bi-camera"></i>ถ่าย / เลือกรูป</button>' : '');
  if ($('#cf-add-photo')) $('#cf-add-photo').onclick = () => $('#cf-file').click();
  $$('#cf-photos [data-ph-del]').forEach(b => b.onclick = e => { e.stopPropagation(); CF.photos.splice(+b.dataset.phDel, 1); renderCountPhotos(); });
  $$('#cf-photos [data-ph]').forEach(t => t.onclick = () => viewPhoto(CF.photos[t.dataset.ph].data, CF.photos[t.dataset.ph].caption));
}
async function pickPhotos(files, room) {
  const out = [], errs = [];
  for (const f of [...files].slice(0, room)) { try { out.push({ data: await compressPhoto(f), caption: '' }); } catch (e) { errs.push(e.message); } }
  if (files.length > room) errs.push(`เลือกเกินจำนวนที่แนบได้ — ใช้ ${room} รูปแรก`);
  if (errs.length) Swal.fire({ icon: 'warning', title: 'บางรูปใช้ไม่ได้', html: errs.map(esc).join('<br>') });
  return out;
}
$('#cf-file').addEventListener('change', async e => {
  const files = e.target.files; if (!files.length) return;
  loading('กำลังย่อรูป...');
  const got = await pickPhotos(files, 12 - CF.photos.length);
  if (Swal.isLoading()) Swal.close();
  CF.photos.push(...got); e.target.value = ''; renderCountPhotos();
});
function viewPhoto(data, caption) {
  Swal.fire({ imageUrl: data, imageAlt: caption || 'รูปหลักฐาน', title: caption || '', showCloseButton: true, showConfirmButton: false, width: 'min(920px, 96vw)', padding: '12px' });
}
async function uploadCountPhotos(countNo, photos) {
  let ok = 0;
  for (let n = 0; n < photos.length; n++) {
    Swal.update({ title: `กำลังอัปโหลดรูป ${n + 1} / ${photos.length}` }); Swal.showLoading();
    try { const r = await api('addCountPhoto', countNo, photos[n].data, photos[n].caption); if (r.success) ok++; else throw new Error(r.message); }
    catch (e) { console.warn(e); }
  }
  return ok;
}

$('#cf-save').addEventListener('click', async () => {
  const done = countedItems();
  if (!done.length) return Swal.fire({ icon: 'warning', title: 'ยังไม่ได้กรอกจำนวนที่นับได้', text: 'กรอกจำนวนในช่อง "นับได้" อย่างน้อย 1 รายการ' });
  const bad = done.find(i => !(num(CF.values[cKey(i.barcode, i.lot, i.warehouse)]) >= 0) || CF.values[cKey(i.barcode, i.lot, i.warehouse)] < 0);
  if (bad) return Swal.fire({ icon: 'warning', title: 'จำนวนไม่ถูกต้อง', text: `${bad.name} Lot ${bad.lot}` });
  const adjust = $('#cf-adjust').checked;
  const diffs = done.filter(i => Math.round((num(CF.values[cKey(i.barcode, i.lot, i.warehouse)]) - i.qty) * 100) !== 0);
  const r = await Swal.fire({
    icon: 'question', title: 'บันทึกผลการนับ?',
    html: `<div class="swal-left">นับ <b>${done.length}</b> Lot · ไม่ตรงระบบ <b>${diffs.length}</b> · รูปหลักฐาน <b>${CF.photos.length}</b> รูป<br>
      ${adjust && diffs.length ? `<span class="diff-neg">ระบบจะปรับยอด ${diffs.length} รายการให้เท่ากับที่นับได้</span>` : 'ยอดในระบบจะไม่เปลี่ยน (เก็บเป็นหลักฐาน)'}
      ${!CF.photos.length ? '<br><span class="muted">ยังไม่ได้แนบรูป (แนบเพิ่มทีหลังได้)</span>' : ''}</div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'กลับไปแก้ไข',
  });
  if (!r.isConfirmed) return;
  loading('กำลังบันทึก...');
  try {
    const res = await api('saveStockCount', { date: $('#cf-date').value, warehouse: $('#cf-wh').value, note: $('#cf-note').value.trim(), adjust,
      items: done.map(i => ({ barcode: i.barcode, name: i.name, lot: i.lot, exp: i.exp, warehouse: i.warehouse, countedQty: num(CF.values[cKey(i.barcode, i.lot, i.warehouse)]) })) });
    if (!res.success) return Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: res.message });
    const sent = CF.photos.length ? await uploadCountPhotos(res.countNo, CF.photos) : 0;
    const lost = CF.photos.length - sent;
    Object.assign(CF, { sheet: null, values: {}, notes: {}, photos: [], loadedWh: null });
    $('#cf-note').value = ''; $('#cf-adjust').checked = false; $('#cf-date').value = '';
    CNT.list = null; CNT.sheet = null;
    if (res.adjusted) loadAll(true);
    await Swal.fire({ icon: lost ? 'warning' : 'success', title: `บันทึก ${res.countNo} แล้ว`,
      html: `${res.count} Lot · ไม่ตรงระบบ ${res.diffs}${res.adjusted ? ` · ปรับยอดแล้ว ${res.adjusted} รายการ` : ''}<br>รูปหลักฐาน ${sent} รูป${lost ? ` <span class="diff-neg">(อัปโหลดไม่สำเร็จ ${lost} รูป — แนบใหม่ได้ในหน้ารายละเอียด)</span>` : ''}` });
    location.hash = '#/count';
    await new Promise(ok => setTimeout(ok, 80));             // รอ hashchange (ซึ่งปิด drawer) ก่อนเปิดรายละเอียด
    openCount(res.countNo);
  } catch (e) { fail(e); }
});

// ----- รายละเอียดใบนับ
async function getPhoto(id) {
  if (!photoCache.has(id)) photoCache.set(id, api('getCountPhoto', id).then(p => p ? p.data : '').catch(() => ''));
  return photoCache.get(id);
}
async function openCount(countNo) {
  openDrawer('กำลังโหลด...', '', '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลดข้อมูล</div>');
  let c;
  try { c = await api('getStockCount', countNo); } catch (e) { closeDrawer(); return fail(e); }
  if (!c) { openDrawer('ไม่พบใบนับ', '', empty('ใบนับนี้อาจถูกลบไปแล้ว')); return; }
  const diffs = c.items.filter(i => i.diff !== 0);
  const mine = p => can('Admin') || p.user === S.session.username;
  openDrawer(c.countNo, `<i class="bi bi-clipboard-check"></i> ${fmtDate(c.date)} · ${esc(c.warehouse || 'ทุกคลัง')} · โดย ${esc(c.user)}`, `
    <div class="dl">
      <div><span>วันที่นับ</span><b>${fmtDate(c.date)}</b><div class="small muted">${agoText(daysSince(c.date))}</div></div>
      <div><span>จำนวนที่นับ</span><b>${c.items.length} Lot</b></div>
      <div><span>ไม่ตรงระบบ</span><b class="${diffs.length ? 'diff-neg' : 'diff-zero'}">${diffs.length ? diffs.length + ' Lot' : 'ตรงทั้งหมด'}</b></div>
    </div>
    <div class="card"><div class="small muted">สถานะ</div><div>${c.adjusted ? '<b>ปรับยอดในระบบตามที่นับได้แล้ว</b>' : 'เก็บเป็นหลักฐาน (ไม่ได้ปรับยอด)'}</div>
      ${c.note ? `<div class="small muted" style="margin-top:8px">หมายเหตุ</div><div>${esc(c.note)}</div>` : ''}<div class="small muted" style="margin-top:8px">บันทึกเมื่อ ${fmtTs(c.ts)}</div></div>
    <div class="card"><div class="card-head"><h3><i class="bi bi-images"></i> รูปหลักฐาน (${c.photos.length})</h3></div>
      <div class="photo-grid" id="cd-photos">
        ${c.photos.map(p => `<div class="photo-tile" data-pid="${esc(p.id)}"><img alt="" data-src="${esc(p.id)}">${can('Staff') && mine(p) ? `<button class="ph-del" data-pdel="${esc(p.id)}" title="ลบรูป"><i class="bi bi-x-lg"></i></button>` : ''}<span class="ph-cap">${esc(p.caption || p.user + ' · ' + fmtTs(p.ts))}</span></div>`).join('')}
        ${can('Staff') && c.photos.length < c.maxPhotos ? '<button class="photo-add" id="cd-add" type="button"><i class="bi bi-camera"></i>เพิ่มรูป</button>' : ''}
        ${!c.photos.length && !can('Staff') ? '<span class="muted small">ไม่มีรูปหลักฐาน</span>' : ''}
      </div><input type="file" id="cd-file" accept="image/*" multiple hidden></div>
    <div class="card p0"><div class="card-head pad"><h3>รายการที่นับ</h3></div>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>สินค้า</th><th>Lot</th><th>คลัง</th><th class="num">ระบบ</th><th class="num">นับได้</th><th class="num">ผลต่าง</th></tr></thead><tbody>
        ${c.items.map(i => `<tr><td class="prod-cell"><strong>${esc(i.name)}</strong><small class="mono">${esc(i.barcode)}</small></td><td class="mono">${esc(i.lot)}<div class="small muted">${fmtDate(i.exp)}</div></td>
          <td><span class="tag-wh">${esc(i.warehouse || '-')}</span></td><td class="num">${fmt(i.systemQty)}</td><td class="num qty-strong">${fmt(i.countedQty)}</td>
          <td class="num">${i.diff === 0 ? '<span class="diff-zero"><i class="bi bi-check2"></i></span>' : `<span class="${i.diff > 0 ? 'diff-pos' : 'diff-neg'}">${i.diff > 0 ? '+' : '−'}${fmt(Math.abs(i.diff))}</span>`}</td></tr>`).join('')}
      </tbody></table></div></div>
    <button class="btn btn-dark btn-block" id="cd-print"><i class="bi bi-printer"></i> พิมพ์รายงานผลการตรวจนับ (PDF)</button>
    ${can('Admin') ? `<button class="btn btn-danger-ghost btn-block" id="cd-del"><i class="bi bi-trash3"></i> ลบใบนับนี้</button>` : ''}`);
  $$('#cd-photos img[data-src]').forEach(async img => { img.src = await getPhoto(img.dataset.src) || ''; });
  $$('#cd-photos [data-pid]').forEach(t => t.onclick = async () => { const p = c.photos.find(x => x.id === t.dataset.pid); viewPhoto(await getPhoto(p.id), p.caption || `${p.user} · ${fmtTs(p.ts)}`); });
  $$('#cd-photos [data-pdel]').forEach(b => b.onclick = async e => {
    e.stopPropagation();
    const ok = await Swal.fire({ icon: 'warning', title: 'ลบรูปนี้?', text: 'ลบแล้วกู้คืนไม่ได้', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก' });
    if (!ok.isConfirmed) return;
    try { const r = await api('deleteCountPhoto', b.dataset.pdel); if (!r.success) return Swal.fire({ icon: 'error', title: r.message }); photoCache.delete(b.dataset.pdel); CNT.list = null; toast('ลบรูปแล้ว'); openCount(c.countNo); } catch (er) { fail(er); }
  });
  if ($('#cd-add')) $('#cd-add').onclick = () => $('#cd-file').click();
  if ($('#cd-file')) $('#cd-file').onchange = async e => {
    const files = e.target.files; if (!files.length) return;
    loading('กำลังย่อรูป...');
    const got = await pickPhotos(files, c.maxPhotos - c.photos.length);
    if (!got.length) return;
    loading('กำลังอัปโหลด...');
    const sent = await uploadCountPhotos(c.countNo, got);
    CNT.list = null;
    await Swal.fire({ icon: sent === got.length ? 'success' : 'warning', title: `แนบรูปแล้ว ${sent} / ${got.length} รูป` });
    openCount(c.countNo);
  };
  $('#cd-print').onclick = () => printCountReport(c);
  if ($('#cd-del')) $('#cd-del').onclick = async () => {
    const ok = await Swal.fire({ icon: 'warning', title: `ลบใบนับ ${c.countNo}?`,
      html: `รายการนับและรูปหลักฐาน ${c.photos.length} รูปจะถูกลบถาวร กู้คืนไม่ได้${c.adjusted ? '<br><b class="diff-neg">ใบนี้เคยปรับยอด — การปรับยอดจะถูกยกเลิกด้วย</b>' : ''}`,
      showCancelButton: true, confirmButtonText: 'ลบถาวร', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#a53c33' });
    if (!ok.isConfirmed) return;
    try { const r = await api('deleteStockCount', c.countNo); if (!r.success) return Swal.fire({ icon: 'error', title: r.message });
      closeDrawer(); CNT.list = null; CNT.sheet = null; toast(r.message); if (c.adjusted) loadAll(true); if (currentPage === 'count') renderCount({ params: new URLSearchParams() });
    } catch (er) { fail(er); }
  };
}

// ----- พิมพ์ใบนับสต็อก (แบบฟอร์มสำหรับเดินนับ)
$('#cnt-print-sheet').addEventListener('click', async () => {
  const r = await Swal.fire({
    title: 'พิมพ์ใบนับสต็อก',
    html: `<div class="form-grid swal-left">
      <label class="field"><span>คลังสินค้า</span><select class="select" id="ps-wh"><option value="">ทุกคลัง</option>${S.warehouses.map(w => `<option>${esc(w)}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" id="ps-sys"> แสดงยอดในระบบในใบนับ</label>
      <p class="hint"><i class="bi bi-info-circle"></i> แนะนำให้ไม่แสดงยอดในระบบ (นับแบบไม่เห็นยอด) เพื่อให้ได้จำนวนที่นับจริง แล้วนำผลมากรอกในเมนูนี้</p></div>`,
    showCancelButton: true, confirmButtonText: '<i class="bi bi-printer"></i> สร้าง PDF', cancelButtonText: 'ยกเลิก', focusConfirm: false,
    preConfirm: () => ({ wh: $('#ps-wh').value, sys: $('#ps-sys').checked }),
  });
  if (!r.isConfirmed) return;
  try { loading('กำลังเตรียมข้อมูล...'); printCountSheet(await api('getCountSheet', { warehouse: r.value.wh }), r.value.sys); } catch (e) { fail(e); }
});
const PC = 'font-size:10px;padding:5px 6px;border:1px solid #cfc6b6;vertical-align:middle';
const PH = 'font-size:10px;padding:6px;border:1px solid #cfc6b6;background:#ece4d6;font-weight:700';
const signBlock = labels => `<div style="display:flex;justify-content:space-around;margin-top:34px;font-size:11px;text-align:center">
  ${labels.map(x => `<div><div style="border-bottom:1px dotted #464b53;width:170px;height:28px"></div><div style="margin-top:6px">(${'.'.repeat(44)})</div><div style="margin-top:4px">${x}</div><div style="color:#858a92;margin-top:2px">วันที่ ____/____/______</div></div>`).join('')}</div>`;
function paginate(rows, first, rest) { const out = []; let i = 0, n = first; do { out.push(rows.slice(i, i + n)); i += n; n = rest; } while (i < rows.length); return out; }
function printCountSheet(sheet, showSys) {
  const last = sheet.lastCount;
  const cols = ['#', 'บาร์โค้ด', 'ชื่อสินค้า', 'Lot', 'วันหมดอายุ', 'นับล่าสุด', ...(showSys ? ['ยอดในระบบ'] : []), 'นับได้', 'ผลต่าง', 'หมายเหตุ'];
  const w = ['4%', '13%', showSys ? '22%' : '28%', '10%', '9%', '9%', ...(showSys ? ['8%'] : []), '9%', '7%', '9%'];
  const th = `<tr>${cols.map((c, i) => `<th style="${PH};width:${w[i]};text-align:${i === 0 || i >= cols.length - 3 ? 'center' : 'left'}">${c}</th>`).join('')}</tr>`;
  const rows = sheet.items.map((i, n) => `<tr><td style="${PC};text-align:center">${n + 1}</td><td style="${PC};font-family:monospace">${esc(i.barcode)}</td><td style="${PC}"><b>${esc(i.name)}</b></td>
    <td style="${PC}">${esc(i.lot)}</td><td style="${PC}">${fmtDate(i.exp)}</td><td style="${PC};${!i.lastCount ? 'color:#a53c33' : ''}">${i.lastCount ? fmtDate(i.lastCount.date) : 'ยังไม่เคยนับ'}</td>
    ${showSys ? `<td style="${PC};text-align:right">${fmt(i.qty)}</td>` : ''}<td style="${PC};height:22px"></td><td style="${PC}"></td><td style="${PC}"></td></tr>`);
  for (let k = 0; k < 5; k++) rows.push(`<tr>${cols.map(() => `<td style="${PC};height:22px"></td>`).join('')}</tr>`);
  const info = `<table style="width:100%;border-collapse:collapse;margin-bottom:12px;font-size:11px"><tr>
    <td style="${PC};width:25%"><span style="color:#858a92">คลังสินค้า</span><br><b>${esc(sheet.warehouse || 'ทุกคลัง')}</b></td>
    <td style="${PC};width:25%"><span style="color:#858a92">วันที่นับ</span><br>____/____/______</td>
    <td style="${PC};width:25%"><span style="color:#858a92">เวลาเริ่ม – เสร็จ</span><br>______ : ______ น.</td>
    <td style="${PC};width:25%;background:#faf8f4"><span style="color:#858a92">นับสต็อกล่าสุด</span><br><b>${last ? `${fmtDate(last.date)} (${agoText(daysSince(last.date))})` : 'ยังไม่เคยนับ'}</b>${last ? `<br><span style="font-size:9px;color:#858a92">${esc(last.countNo)} · ${esc(last.user)}</span>` : ''}</td></tr></table>`;
  const pages = paginate(rows, 20, 27);
  const body = pages.map((p, n) => `${n ? '<div class="html2pdf__page-break"></div>' : ''}<table style="width:100%;border-collapse:collapse"><thead>${th}</thead><tbody>${p.join('')}</tbody></table>`).join('');
  const html = pdfHeader('ใบตรวจนับสต็อกสินค้า', `${sheet.warehouse || 'ทุกคลัง'} · ${sheet.items.length} รายการ`) + info + body
    + `<div style="font-size:10px;color:#464b53;margin-top:10px">วิธีนับ: นับของจริงทีละ Lot เขียนจำนวนในช่อง "นับได้" · ถ้าพบ Lot ที่ไม่มีในรายการ ให้เขียนเพิ่มในแถวว่าง · ถ่ายรูปชั้นวาง/ใบนับเก็บเป็นหลักฐาน แล้วบันทึกผลในเมนู ตรวจนับสต็อก</div>`
    + signBlock(['ผู้นับ', 'ผู้ตรวจนับร่วม / ผู้ตรวจสอบ', 'ผู้อนุมัติ']);
  renderPdf(html, `ใบนับสต็อก_${sheet.warehouse || 'ทุกคลัง'}`, 'portrait');
}
// ----- พิมพ์รายงานผลการนับ (พร้อมรูปหลักฐาน)
async function printCountReport(c) {
  loading('กำลังเตรียมรูป...');
  const imgs = await Promise.all(c.photos.map(p => getPhoto(p.id)));
  const diffs = c.items.filter(i => i.diff !== 0);
  const cols = ['#', 'บาร์โค้ด', 'ชื่อสินค้า', 'Lot', 'วันหมดอายุ', 'คลัง', 'ยอดในระบบ', 'นับได้', 'ผลต่าง'];
  const th = `<tr>${cols.map((x, i) => `<th style="${PH};text-align:${i >= 6 ? 'right' : 'left'}">${x}</th>`).join('')}</tr>`;
  const rows = c.items.map((i, n) => `<tr><td style="${PC}">${n + 1}</td><td style="${PC};font-family:monospace">${esc(i.barcode)}</td><td style="${PC}"><b>${esc(i.name)}</b></td><td style="${PC}">${esc(i.lot)}</td>
    <td style="${PC}">${fmtDate(i.exp)}</td><td style="${PC}">${esc(i.warehouse)}</td><td style="${PC};text-align:right">${fmt(i.systemQty)}</td><td style="${PC};text-align:right"><b>${fmt(i.countedQty)}</b></td>
    <td style="${PC};text-align:right;font-weight:700;color:${i.diff > 0 ? '#2b5486' : i.diff < 0 ? '#a53c33' : '#4a7a62'}">${i.diff === 0 ? 'ตรง' : (i.diff > 0 ? '+' : '−') + fmt(Math.abs(i.diff))}</td></tr>`);
  const pages = paginate(rows, 20, 28);
  const kpi = (l, v) => `<div style="flex:1;border:1px solid #e6e0d5;background:#faf8f4;border-radius:6px;padding:8px 10px"><div style="font-size:9px;color:#858a92">${l}</div><div style="font-size:14px;font-weight:700">${v}</div></div>`;
  let html = pdfHeader('รายงานผลการตรวจนับสต็อก', `เลขที่ ${c.countNo}`)
    + `<div style="display:flex;gap:8px;margin-bottom:10px">${kpi('วันที่นับ', fmtDate(c.date))}${kpi('คลัง', esc(c.warehouse || 'ทุกคลัง'))}${kpi('ผู้นับ', esc(c.user))}${kpi('จำนวนที่นับ', c.items.length + ' Lot')}${kpi('ไม่ตรงระบบ', diffs.length + ' Lot')}</div>`
    + `<div style="font-size:11px;margin-bottom:10px"><b>สถานะ:</b> ${c.adjusted ? 'ปรับยอดในระบบตามที่นับได้แล้ว' : 'เก็บเป็นหลักฐาน (ไม่ได้ปรับยอด)'}${c.note ? ` · <b>หมายเหตุ:</b> ${esc(c.note)}` : ''}</div>`
    + pages.map((p, n) => `${n ? '<div class="html2pdf__page-break"></div>' : ''}<table style="width:100%;border-collapse:collapse"><thead>${th}</thead><tbody>${p.join('')}</tbody></table>`).join('')
    + signBlock(['ผู้นับ', 'ผู้ตรวจสอบ', 'ผู้อนุมัติ']);
  if (imgs.some(Boolean)) {
    html += '<div class="html2pdf__page-break"></div><div style="font-size:14px;font-weight:700;margin-bottom:10px">รูปหลักฐานการตรวจนับ</div>';
    const pairs = paginate(c.photos.map((p, n) => ({ p, src: imgs[n] })).filter(x => x.src), 4, 4);
    html += pairs.map((grp, n) => `${n ? '<div class="html2pdf__page-break"></div>' : ''}<div style="display:flex;flex-wrap:wrap;gap:10px">${grp.map(x => `<div style="width:calc(50% - 5px);border:1px solid #e6e0d5;border-radius:6px;padding:6px;box-sizing:border-box">
      <img src="${x.src}" style="width:100%;height:330px;object-fit:contain;background:#f4f1ea;display:block"><div style="font-size:9px;color:#464b53;margin-top:4px">${esc(x.p.caption || '')} แนบโดย ${esc(x.p.user)} · ${fmtTs(x.p.ts)}</div></div>`).join('')}</div>`).join('');
  }
  renderPdf(html, c.countNo, 'portrait');
}

// ----- Stock Card (บัตรคุมสินค้า) — ใบคุมสินค้ารายตัว
$('#cnt-print-cards').addEventListener('click', () => askStockCards());
async function askStockCards(barcode) {
  const prods = [...S.products].sort((a, b) => a.name.localeCompare(b.name, 'th'));
  const inStock = new Set(S.inventory.map(i => i.barcode)); // สินค้าที่ยังมีของ · ที่เหลือ = หมดสต็อก
  const r = await Swal.fire({
    title: 'พิมพ์ Stock Card (บัตรคุมสินค้า)',
    html: `<div class="form-grid swal-left">
      <label class="field"><span>สินค้า</span><select class="select" id="sk-prod">
        ${barcode ? '' : '<option value="__stock">ทุกสินค้าที่มีของคงเหลือ</option><option value="__zero">เฉพาะสินค้าที่หมดแล้ว (คงเหลือ 0)</option><option value="__all">ทุกสินค้าในระบบ (รวมที่หมดแล้ว)</option>'}
        ${prods.map(p => `<option value="${esc(p.barcode)}" ${p.barcode === barcode ? 'selected' : ''}>${esc(p.name)} (${esc(p.barcode)})${inStock.has(p.barcode) ? '' : ' · หมดสต็อก'}</option>`).join('')}</select></label>
      <label class="field"><span>ช่วงเวลา</span><select class="select" id="sk-period">
        <option value="all">ทั้งหมด (ตั้งแต่เริ่มบันทึก)</option><option value="month">รายเดือน</option><option value="range">เลือกช่วงวันที่</option></select></label>
      <label class="field hidden" id="sk-month-wrap"><span>เดือน</span><input class="input" type="month" id="sk-month" value="${isoDate().slice(0, 7)}" max="${isoDate().slice(0, 7)}"></label>
      <div class="field hidden" id="sk-range-wrap"><span>ช่วงวันที่</span>
        <div style="display:flex;gap:8px;align-items:center"><input class="input" type="date" id="sk-from" value="${isoDate().slice(0, 8)}01" max="${isoDate()}"><span>ถึง</span><input class="input" type="date" id="sk-to" value="${isoDate()}" max="${isoDate()}"></div></div>
      <p class="hint"><i class="bi bi-info-circle"></i> เลือกรายเดือน/ช่วงวันที่: บรรทัดแรกเป็นยอดยกมา ณ วันเริ่มต้น แล้วแสดงเฉพาะรายการในช่วงนั้น</p>
      <div class="field"><span>รูปแบบ</span>
        <label class="check"><input type="radio" name="sk-mode" value="history" checked> พร้อมประวัติรับ–จ่ายจากระบบ (+ แถวว่างไว้เขียนต่อ)</label>
        <label class="check"><input type="radio" name="sk-mode" value="blank"> แบบฟอร์มเปล่า สำหรับเขียนมือแขวนที่ชั้นวาง</label></div>
      <div class="field"><span>ผู้ตรวจสอบ (ไม่บังคับ · เว้นว่างไว้ = เว้นช่องให้เซ็นด้วยมือ)</span>
        <div style="display:flex;gap:8px"><input class="input" id="sk-signer" placeholder="ชื่อผู้ตรวจสอบ" style="flex:1"><input class="input" type="date" id="sk-sdate" value="${isoDate()}" style="width:150px"></div>
        <canvas id="sk-sig" width="600" height="170" style="width:100%;height:110px;margin-top:6px;border:1px dashed #b9ae9b;border-radius:8px;background:#fff;touch-action:none;cursor:crosshair"></canvas>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#858a92"><span>เซ็นชื่อในกรอบด้านบน (นิ้ว / เมาส์ / ปากกา)</span><button type="button" class="btn btn-ghost btn-sm" id="sk-sig-clear">ล้างลายเซ็น</button></div></div></div>`,
    showCancelButton: true, confirmButtonText: '<i class="bi bi-printer"></i> สร้าง PDF', cancelButtonText: 'ยกเลิก', focusConfirm: false,
    didOpen: () => {
      const sync = () => { const v = $('#sk-period').value; $('#sk-month-wrap').classList.toggle('hidden', v !== 'month'); $('#sk-range-wrap').classList.toggle('hidden', v !== 'range'); };
      $('#sk-period').addEventListener('change', sync); sync();
      // ช่องเซ็นชื่อ
      const cv = $('#sk-sig'), cx = cv.getContext('2d'); let drawing = false;
      cx.lineWidth = 2.6; cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.strokeStyle = '#1a2b6d';
      const pt = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; };
      cv.addEventListener('pointerdown', e => { drawing = true; cv.setPointerCapture(e.pointerId); const [x, y] = pt(e); cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + 0.1, y); cx.stroke(); cv.dataset.signed = '1'; });
      cv.addEventListener('pointermove', e => { if (!drawing) return; const [x, y] = pt(e); cx.lineTo(x, y); cx.stroke(); });
      const stop = () => { drawing = false; };
      cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop);
      $('#sk-sig-clear').addEventListener('click', () => { cx.clearRect(0, 0, cv.width, cv.height); cv.dataset.signed = ''; });
    },
    preConfirm: () => {
      const v = $('#sk-period').value;
      let period = null;
      if (v === 'month') {
        const m = $('#sk-month').value;
        if (!/^[0-9]{4}-[0-9]{2}$/.test(m)) return Swal.showValidationMessage('กรุณาเลือกเดือน');
        const [y, mo] = m.split('-').map(Number), last = new Date(y, mo, 0).getDate();
        period = { from: `${m}-01`, to: `${m}-${pad(last)}`, label: new Date(y, mo - 1, 1).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' }), tag: m };
      } else if (v === 'range') {
        const from = $('#sk-from').value, to = $('#sk-to').value;
        if (!from || !to) return Swal.showValidationMessage('กรุณาเลือกวันที่เริ่มต้นและวันที่สิ้นสุด');
        if (from > to) return Swal.showValidationMessage('วันที่เริ่มต้นต้องไม่หลังวันที่สิ้นสุด');
        period = { from, to, label: `${fmtDate(from)} – ${fmtDate(to)}`, tag: `${from}_${to}` };
      }
      const cv = $('#sk-sig');
      const sign = { img: cv.dataset.signed ? cv.toDataURL('image/png') : '', name: $('#sk-signer').value.trim(), date: $('#sk-sdate').value };
      return { sel: $('#sk-prod').value, mode: ($('input[name="sk-mode"]:checked') || {}).value || 'history', period, sign };
    },
  });
  if (!r.isConfirmed) return;
  const { sel, mode, period, sign } = r.value;
  let list = sel === '__all' ? prods.map(p => p.barcode) : sel === '__stock' ? [...inStock]
    : sel === '__zero' ? prods.map(p => p.barcode).filter(bc => !inStock.has(bc)) : [sel];
  list = list.filter(Boolean);
  if (!list.length) return Swal.fire({ icon: 'info', title: 'ไม่มีสินค้าให้พิมพ์' });
  if (list.length > 150) return Swal.fire({ icon: 'warning', title: `สินค้า ${list.length} รายการ มากเกินไปสำหรับไฟล์เดียว`, text: 'เลือกเป็นรายสินค้า หรือ "ทุกสินค้าที่มีของคงเหลือ"' });
  const cards = [];
  if (mode === 'blank') {
    const nameOf = new Map(S.products.map(p => [p.barcode, p.name]));
    for (const bc of list) {
      const inv = S.inventory.filter(i => i.barcode === bc);
      const rp = S.reorderPoints.find(x => x.name === nameOf.get(bc));
      cards.push({ barcode: bc, name: nameOf.get(bc) || (inv[0] || {}).name || bc, category: (inv[0] || {}).category || '', lots: inv, moves: [], counts: [],
        reorderPoint: rp ? rp.reorderPoint : 0, minStock: rp ? rp.minStock : 0, safetyStock: rp ? rp.safetyStock : 0, total: null, lastCount: null });
    }
  } else {
    loading(`กำลังโหลดข้อมูล 0 / ${list.length}`);
    let done = 0;
    for (let i = 0; i < list.length; i += 4) {
      const part = await Promise.all(list.slice(i, i + 4).map(bc => api('getStockCard', bc).catch(() => null)));
      part.forEach(c => c && cards.push(c)); done += part.length;
      Swal.update({ title: `กำลังโหลดข้อมูล ${done} / ${list.length}` }); Swal.showLoading();
    }
    if (!cards.length) return Swal.fire({ icon: 'info', title: 'สินค้าที่เลือกยังไม่มีการเคลื่อนไหว', text: 'ลองเลือกแบบฟอร์มเปล่า' });
  }
  cards.sort((a, b) => a.name.localeCompare(b.name, 'th'));
  const html = cards.map((c, n) => (n ? '<div class="html2pdf__page-break"></div>' : '') + stockCardHtml(c, mode === 'blank', period, sign)).join('');
  const tag = period ? `_${period.tag}` : '';
  renderPdf(html, cards.length === 1 ? `StockCard_${cards[0].barcode}${tag}` : `StockCard_${cards.length}รายการ${tag}`, 'portrait', SC_MARGIN);
}
// ขอบกระดาษ Stock Card (นิ้ว: บน ซ้าย ล่าง ขวา) — ขอบบนกว้างกว่ารายงานอื่น ไม่ให้หัวเอกสารชิดขอบกระดาษ
const SC_MARGIN = [0.6, 0.35, 0.45, 0.35];
// period = null (ทั้งหมด) หรือ { from, to, label } — แสดงยอดยกมา ณ วันเริ่มต้น แล้วเฉพาะรายการในช่วงนั้น
// sign = { img (dataURL ลายเซ็น), name, date } — ถ้าไม่มี จะเว้นช่องให้เซ็นด้วยมือ
function stockCardHtml(c, blank, period = null, sign = null) {
  const box = (l, v, wd = '25%') => `<td style="${PC};width:${wd}"><span style="color:#858a92;font-size:9px">${l}</span><br><b>${v}</b></td>`;
  const whs = [...new Set((c.lots || []).filter(l => l.qty > 0).map(l => l.warehouse).filter(Boolean))].join(', ');
  const lc = c.lastCount;
  const headOf = (endBal, pg, pgs) => `<div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1a1c20;padding-bottom:8px;margin-bottom:10px">
      <div style="display:flex;gap:10px;align-items:center"><img src="${PDF_LOGO}" crossorigin="anonymous" style="width:40px;height:40px;object-fit:contain">
        <div><div style="font-size:15px;font-weight:700">บัตรคุมสินค้า (Stock Card)</div><div style="font-size:9.5px;color:#6f604a">คลินิกเทคนิคการแพทย์ซิสเตอร์ ศูนย์ระยอง · SistersLabStock</div></div></div>
      <div style="text-align:right;font-size:9px;color:#858a92">${blank ? 'แบบฟอร์มสำหรับบันทึกด้วยมือ' : `พิมพ์จากระบบ ${new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}`}${period ? `<div style="font-size:11px;color:#1a1c20;font-weight:700;margin:2px 0">งวด ${esc(period.label)}</div>` : '<br>'}แผ่นที่ <b style="color:#1a1c20">${pg} / ${pgs}</b></div></div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:10px"><tr>${box('ชื่อสินค้า', esc(c.name), '40%')}${box('รหัส / บาร์โค้ด', `<span style="font-family:monospace">${esc(c.barcode)}</span>`)}${box('หมวดหมู่', esc(c.category || '-'), '20%')}${box('หน่วยนับ', '__________', '15%')}</tr>
      <tr>${box('สถานที่จัดเก็บ / คลัง', esc(whs || '______________'), '40%')}${box('จุดสั่งซื้อ (ROP)', c.reorderPoint ? fmt(c.reorderPoint) : '______')}${box('สต็อกขั้นต่ำ / Safety', `${c.minStock ? fmt(c.minStock) : '____'} / ${c.safetyStock ? fmt(c.safetyStock) : '____'}`, '20%')}${box('สต็อกสูงสุด', '______', '15%')}</tr>
      ${blank ? '' : `<tr>${period ? box(`คงเหลือ ณ ${fmtDate(period.to)} (สิ้นงวด)`, fmt(endBal), '40%') : box('คงเหลือปัจจุบัน (ตามระบบ)', fmt(c.total), '40%')}<td colspan="3" style="${PC};background:#faf8f4"><span style="color:#858a92;font-size:9px">ตรวจนับล่าสุด</span><br><b>${lc ? `${fmtDate(lc.date)} (${agoText(daysSince(lc.date))}) · ${esc(lc.countNo)} · โดย ${esc(lc.user)}` : 'ยังไม่เคยนับ'}</b></td></tr>`}</table>`;
  const cols = ['วันที่', 'เลขที่เอกสาร', 'รายการ (รับจาก / จ่ายให้)', 'Lot', 'วันหมดอายุ', 'รับ', 'จ่าย', 'คงเหลือ', 'ผู้บันทึก'];
  const wd = ['10%', '14%', '20%', '10%', '10%', '8%', '8%', '9%', '11%'];
  const th = `<tr>${cols.map((x, i) => `<th style="${PH};width:${wd[i]};text-align:${i >= 5 && i <= 7 ? 'right' : 'left'}">${x}</th>`).join('')}</tr>`;
  const td = (v, r) => `<td style="${PC};${r ? 'text-align:right' : ''}">${v}</td>`;
  const rows = [];
  let endBal = c.total;
  if (!blank) {
    // เรียงเก่า → ใหม่ คำนวณยอดคงเหลือรวม · ในวันเดียวกัน: รับ/จ่ายปกติ → แถวตรวจนับ → รายการปรับยอดจากการนับ
    const rank = e => e.kind === 'c' ? 1 : /^CNT-/.test(e.docNo || '') ? 2 : 0;
    const ev = [...c.moves].reverse().map((m, k) => ({ ...m, k, kind: 'm' }))
      .concat((c.counts || []).map((x, k) => ({ ...x, k, kind: 'c' })))
      .sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b) || a.k - b.k);
    let bal = 0, opened = !period, prev = null; // prev = รายการรับ/จ่ายล่าสุดก่อนเริ่มงวด
    // ยอดยกมา = คงเหลือล่าสุด ณ รายการสุดท้ายก่อนวันเริ่มงวด (แสดงวันที่/เลขที่เอกสาร/รายละเอียดของรายการนั้น)
    const openRow = () => { opened = true;
      const how = prev ? `${prev.type === 'IN' ? 'รับ' : 'จ่าย'} ${fmt(prev.qty)}` : '';
      rows.push(`<tr style="background:#faf8f4">${td(fmtDate(prev ? prev.date : period.from))}${td(prev ? `<span style="font-family:monospace;font-size:9px">${esc(prev.docNo || '-')}</span>` : '')}`
        + `<td colspan="3" style="${PC}"><b>ยอดยกมา</b> · ${prev ? `คงเหลือ ณ ${fmtDate(prev.date)} <span style="color:#858a92">(${how})</span>` : `ไม่มีรายการก่อน ${fmtDate(period.from)}`}</td>`
        + `${td('', 1)}${td('', 1)}${td(`<b>${fmt(bal)}</b>`, 1)}${td(prev ? esc(prev.user || '') : '')}</tr>`); };
    for (const e of ev) {
      if (period && e.date > period.to) break;
      const inRange = !period || e.date >= period.from;
      if (inRange && !opened) openRow();
      if (e.kind === 'm') {
        bal = Math.round((bal + (e.type === 'IN' ? e.qty : -e.qty)) * 100) / 100;
        if (!inRange) { prev = e; continue; }
        const what = e.note || (e.type === 'IN' ? 'รับเข้า' : 'เบิกออก') + (e.warehouse ? ` (${e.warehouse})` : '');
        rows.push(`<tr>${td(fmtDate(e.date))}${td(`<span style="font-family:monospace;font-size:9px">${esc(e.docNo || '-')}</span>`)}${td(esc(what))}${td(esc(e.lot))}${td(fmtDate(e.exp))}
          ${td(e.type === 'IN' ? fmt(e.qty) : '', 1)}${td(e.type === 'OUT' ? fmt(e.qty) : '', 1)}${td(`<b>${fmt(bal)}</b>`, 1)}${td(esc(e.user || ''))}</tr>`);
      } else {
        if (!inRange) continue;
        const d = Math.round((e.countedQty - e.systemQty) * 100) / 100;
        rows.push(`<tr style="background:#eef3f9">${td(fmtDate(e.date))}${td(`<span style="font-family:monospace;font-size:9px">${esc(e.countNo)}</span>`)}
          <td colspan="3" style="${PC}"><b>ตรวจนับ</b> Lot ${esc(e.lot)}: ระบบ ${fmt(e.systemQty)} / นับได้ <b>${fmt(e.countedQty)}</b> ${d === 0 ? '✓ ตรง' : `(${d > 0 ? '+' : '−'}${fmt(Math.abs(d))})`}</td>
          ${td('', 1)}${td('', 1)}${td('', 1)}${td(esc(e.user || ''))}</tr>`);
      }
    }
    if (!opened) openRow();
    if (period) endBal = bal;
  } else {
    rows.push(`<tr>${td('')}${td('')}${td('<b>ยอดยกมา</b>')}${td('')}${td('')}${td('', 1)}${td('', 1)}${td('', 1)}${td('')}</tr>`);
  }
  // ทุกหน้า = หัวบัตรเต็ม + ตาราง 25 แถว + ช่องลงชื่อผู้ตรวจสอบ · หน้าละสูง 1,000px
  // (html2pdf จัดหน้า A4 ที่กว้าง 726px · ขอบ SC_MARGIN → พื้นที่พิมพ์สูง ~1,020px) ตารางยืดเต็มพื้นที่ที่เหลือ
  // เติมแถวว่างให้เต็มหน้าสุดท้าย (อย่างน้อย 6 แถวสำหรับเขียนต่อ)
  const cap = 25;
  const blankRow = `<tr>${cols.map(() => `<td style="${PC}">&nbsp;</td>`).join('')}</tr>`;
  const pgs = Math.ceil((rows.length + 6) / cap);
  while (rows.length < pgs * cap) rows.push(blankRow);
  const signed = sign && (sign.img || sign.name);
  const foot = `<div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:8px;font-size:9.5px;color:#464b53">
      <div style="padding-bottom:2px">หมายเหตุ: บันทึกทุกครั้งที่รับ/จ่าย · ตรวจนับและลงชื่อทุกเดือน</div>
      <div style="text-align:center;width:230px">
        <div style="height:40px;display:flex;align-items:flex-end;justify-content:center">${sign && sign.img ? `<img src="${sign.img}" style="max-height:40px;max-width:210px">` : ''}</div>
        <div style="border-top:1px dotted #464b53;padding-top:3px">ลงชื่อ ผู้ตรวจสอบ</div>
        <div style="margin-top:2px;color:#1a1c20">(${signed && sign.name ? esc(sign.name) : '&nbsp;'.repeat(50)})</div>
        <div style="color:#858a92;margin-top:2px">วันที่ ${signed && sign.date ? fmtDate(sign.date) : '____/____/______'}</div></div></div>`;
  return paginate(rows, cap, cap).map((p, n) => `${n ? '<div class="html2pdf__page-break"></div>' : ''}<div style="height:1000px;display:flex;flex-direction:column">
    ${headOf(endBal, n + 1, pgs)}<div style="flex:1;min-height:0"><table style="width:100%;height:100%;border-collapse:collapse"><thead>${th}</thead><tbody>${p.join('')}</tbody></table></div>${foot}</div>`).join('');
}

// ---------------------------------------------------------------- PDF
// โลโก้ใน PDF: ใช้ URL แยก (?cors=1) เพื่อไม่ให้ไปเจอรูปที่ Service Worker แคชไว้แบบ no-cors (ทำให้โลโก้หายใน PDF)
const PDF_LOGO = 'https://i.postimg.cc/ZnZBK2JR/logo.png?cors=1';
const PDF_STATUS = { 'Normal': ['#e7efe9', '#4a7a62'], 'Warning': ['#f5eedb', '#9a7319'], 'Near Expiry': ['#f6e7dc', '#b05f2a'], 'Critical': ['#f5e2df', '#a53c33'], 'Expired': ['#1a1c20', '#ffffff'], [DEPLETED]: ['#eeeeee', '#858a92'] };
const pdfBadge = s => `<span style="background:${PDF_STATUS[s][0]};color:${PDF_STATUS[s][1]};padding:2px 8px;border-radius:10px;font-size:9px;font-weight:600;white-space:nowrap">${stTh(s)}</span>`;
const pdfCountdown = (d, s) => d === null || d === undefined || d > 90000 ? ''
  : `<span style="display:inline-block;margin-top:2px;border:1px solid ${s === 'Expired' ? '#a53c33' : PDF_STATUS[s][1]};color:${s === 'Expired' ? '#a53c33' : PDF_STATUS[s][1]};padding:0 6px;border-radius:10px;font-size:8.5px;font-weight:600;white-space:nowrap">${cdText(d)}</span>`;
function pdfHeader(title, subtitle) {
  const now = new Date();
  return `<div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1a1c20;padding-bottom:12px;margin-bottom:14px">
    <div style="display:flex;gap:12px;align-items:center"><img src="${PDF_LOGO}" crossorigin="anonymous" style="width:52px;height:52px;object-fit:contain">
      <div><div style="font-size:20px;font-weight:700;color:#1a1c20">SistersLabStock</div><div style="font-size:10px;color:#6f604a">คลินิกเทคนิคการแพทย์ซิสเตอร์ ศูนย์ระยอง</div></div></div>
    <div style="text-align:right"><div style="font-size:17px;font-weight:700;color:#2b5486">${esc(title)}</div><div style="font-size:11px;color:#464b53">${esc(subtitle || '')}</div>
      <div style="font-size:10px;color:#858a92">พิมพ์ ${now.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} ${now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น. · โดย ${esc(S.session.displayName || S.session.username)}</div></div></div>`;
}
async function renderPdf(html, file, orientation, margin = [0.35, 0.35, 0.45, 0.35]) {
  const root = $('#pdf-root');
  root.style.width = orientation === 'portrait' ? '760px' : '1100px';
  root.innerHTML = `<div style="font-family:'IBM Plex Sans Thai',sans-serif;color:#1a1c20;padding:8px;background:#fff">${html}</div>`;
  loading('กำลังสร้าง PDF...');
  // iOS สร้างภาพได้ไม่เกินราว 16 ล้านพิกเซล เกินนั้นจะค้างหรือได้หน้าว่าง → ลดความละเอียดตามความยาวเอกสาร
  let scale = 2, blob = null;
  if (isIOS()) {
    scale = Math.min(2, Math.sqrt(15e6 / (root.offsetWidth * root.offsetHeight * 1.15)));
    if (scale < 1) { root.innerHTML = ''; return Swal.fire({ icon: 'info', title: 'เอกสารยาวเกินไปสำหรับ iPhone/iPad', text: 'กรุณาเลือกข้อมูลให้น้อยลง หรือสร้าง PDF จากคอมพิวเตอร์' }); }
  }
  // html2canvas เลื่อนภาพตามตำแหน่งที่เลื่อนหน้าจออยู่ (ทำให้หัวกระดาษตกลงมาเว้นที่ว่างด้านบน) → เลื่อนขึ้นบนสุดก่อน แล้วค่อยคืนตำแหน่งเดิม
  const sx = window.scrollX, sy = window.scrollY;
  window.scrollTo(0, 0);
  try {
    const job = html2pdf().set({ margin, filename: file + '.pdf', image: { type: 'jpeg', quality: 0.96 },
      html2canvas: { scale, useCORS: true, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0 }, jsPDF: { unit: 'in', format: 'a4', orientation }, pagebreak: { mode: ['css', 'legacy'], avoid: 'tr' } })
      .from(root.firstChild).toPdf().get('pdf').then(pdf => {
        const n = pdf.internal.getNumberOfPages(), w = pdf.internal.pageSize.getWidth(), h = pdf.internal.pageSize.getHeight();
        for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(140); pdf.text(`Page ${i} / ${n}`, w - 0.35, h - 0.2, { align: 'right' }); }
        if (isIOS()) blob = pdf.output('blob');
      });
    await (isIOS() ? job : job.save());
    Swal.close();
  } catch (e) { fail(e); }
  finally { root.innerHTML = ''; window.scrollTo(sx, sy); }
  if (blob) await saveFile(blob, file + '.pdf');
}
function printReport({ title, subtitle, file, kpis = [], cols, rows, align = {}, widths = {}, orientation = 'landscape' }) {
  const per = orientation === 'landscape' ? [16, 22] : [26, 32];
  const th = cols.map((c, i) => `<th style="background:#ece4d6;color:#1a1c20;font-size:10px;padding:6px 7px;border:1px solid #d3cbbd;text-align:${align[i] === 'r' ? 'right' : align[i] === 'c' ? 'center' : 'left'};${widths[i] ? 'width:' + widths[i] : ''}">${c}</th>`).join('');
  const td = (v, i, z) => `<td style="font-size:10px;padding:5px 7px;border:1px solid #e6e0d5;background:${z ? '#faf8f4' : '#fff'};text-align:${align[i] === 'r' ? 'right' : align[i] === 'c' ? 'center' : 'left'};vertical-align:middle">${v}</td>`;
  const chunks = []; let i = 0, first = true;
  while (i < rows.length || first) { const n = first ? per[0] : per[1]; chunks.push(rows.slice(i, i + n)); i += n; first = false; if (!rows.length) break; }
  const kpiHtml = kpis.length ? `<div style="display:flex;gap:8px;margin-bottom:12px">${kpis.map(([l, v]) => `<div style="flex:1;border:1px solid #e6e0d5;background:#faf8f4;border-radius:6px;padding:8px 10px"><div style="font-size:9px;color:#858a92">${l}</div><div style="font-size:16px;font-weight:700">${v}</div></div>`).join('')}</div>` : '';
  const body = chunks.map((ch, ci) => `<div ${ci ? 'class="html2pdf__page-break"' : ''}></div><table style="width:100%;border-collapse:collapse"><thead><tr>${th}</tr></thead><tbody>
    ${ch.length ? ch.map((r, ri) => `<tr>${r.map((v, k) => td(v, k, ri % 2)).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" style="text-align:center;padding:20px;color:#858a92;font-size:11px">ไม่มีข้อมูล</td></tr>`}</tbody></table>`).join('');
  renderPdf(pdfHeader(title, subtitle) + kpiHtml + body + `<div style="margin-top:14px;font-size:9px;color:#858a92">Sisters Foundation · ${esc(title)}</div>`, `${file}_${isoDate()}`, orientation);
}
function printDocSlip(d) {
  const word = d.type === 'IN' ? 'ใบรับสินค้าเข้าคลัง' : d.type === 'TRF' ? `ใบโอนย้ายสินค้า → ${d.toWarehouse || ''}` : 'ใบเบิกสินค้าออกจากคลัง';
  const total = d.items.reduce((s, i) => s + i.qty, 0);
  const cell = 'font-size:11px;padding:6px 8px;border:1px solid #e6e0d5';
  const html = pdfHeader(word, `เลขที่ ${d.docNo}`) + `
    <div style="display:flex;gap:24px;font-size:11px;margin-bottom:12px"><div><b>เลขที่เอกสาร:</b> ${esc(d.docNo)}</div><div><b>วันที่:</b> ${fmtDate(d.date)}</div><div><b>ผู้ทำรายการ:</b> ${esc(d.user)}</div></div>
    ${d.items[0].note ? `<div style="font-size:11px;margin-bottom:12px"><b>หมายเหตุ:</b> ${esc(d.items[0].note)}</div>` : ''}
    <table style="width:100%;border-collapse:collapse"><thead><tr>${['#', 'บาร์โค้ด', 'ชื่อสินค้า', 'Lot', 'วันหมดอายุ', 'คลัง', 'จำนวน'].map((c, i) => `<th style="${cell};background:#ece4d6;text-align:${i === 6 ? 'right' : 'left'}">${c}</th>`).join('')}</tr></thead><tbody>
      ${d.items.map((it, n) => `<tr><td style="${cell}">${n + 1}</td><td style="${cell}">${esc(it.barcode)}</td><td style="${cell}"><b>${esc(it.name)}</b></td><td style="${cell}">${esc(it.lot)}</td><td style="${cell}">${fmtDate(it.exp)}</td><td style="${cell}">${esc(it.warehouse)}</td><td style="${cell};text-align:right"><b>${fmt(it.qty)}</b></td></tr>`).join('')}
      <tr><td colspan="6" style="${cell};text-align:right;background:#faf8f4"><b>รวม ${d.items.length} รายการ</b></td><td style="${cell};text-align:right;background:#faf8f4"><b>${fmt(total)}</b></td></tr></tbody></table>
    <div style="display:flex;justify-content:space-around;margin-top:60px;font-size:11px;text-align:center">
      ${[d.type === 'IN' ? 'ผู้รับสินค้า' : 'ผู้เบิก', d.type === 'IN' ? 'ผู้ตรวจรับ' : 'ผู้จ่ายสินค้า', 'ผู้อนุมัติ'].map(x => `<div><div style="border-bottom:1px dotted #464b53;width:170px;height:28px"></div><div style="margin-top:6px">${x}</div><div style="color:#858a92;margin-top:2px">วันที่ ____/____/______</div></div>`).join('')}</div>`;
  renderPdf(html, d.docNo, 'portrait');
}

// ---------------------------------------------------------------- REALTIME
const RT = { started: false, close: null, connected: false, wasOn: false, timer: null };
function setRt(state) {
  const el = $('#rt-status'); if (!el) return;
  const on = state === 'on';
  if (on && RT.wasOn === 'lost') loadAll(true);
  RT.wasOn = on ? true : (RT.wasOn ? 'lost' : false);
  RT.connected = on;
  el.classList.toggle('hidden', state === 'off');
  el.classList.toggle('on', on);
  $('#rt-status-text').textContent = on ? 'เรียลไทม์' : 'กำลังเชื่อมต่อ';
  el.title = on ? 'เชื่อมต่อเรียลไทม์แล้ว — ข้อมูลจากเครื่องอื่นอัปเดตทันที' : 'กำลังเชื่อมต่อเรียลไทม์ (ระหว่างนี้รีเฟรชทุก 30 วินาที)';
}
function liveNotice(text) {
  const n = $('#live-notice'); n.innerHTML = `<i class="bi bi-arrow-repeat"></i> ${esc(text)}`; n.classList.add('show');
  clearTimeout(n._t); n._t = setTimeout(() => n.classList.remove('show'), 2600);
}
function onRemoteChange(p) {
  if (p && p.clientId === CLIENT_ID) return;
  clearTimeout(RT.timer);
  RT.timer = setTimeout(async () => {
    if (!S.session) return;
    docsCache = null; rpData = currentPage === 'report' ? rpData : null;
    CNT.list = null; CNT.sheet = null;
    await loadAll(true);
    if (currentPage === 'docs') renderDocs({});
    if (currentPage === 'report') loadReport();
    liveNotice('ข้อมูลอัปเดตจากเครื่องอื่นแล้ว');
  }, 500);
}
const loadScript = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('load failed')); document.head.appendChild(s); });
async function startRealtime() {
  if (RT.started) return; RT.started = true;
  let cfg = null;
  try { cfg = await api('getRealtimeConfig'); } catch (e) {}
  if (!RT.started) return;
  if (!cfg) return setRt('off');
  setRt('connecting');
  try {
    if (cfg.type === 'sse') {
      const es = new EventSource(API_BASE.replace(/api\/$/, '') + cfg.path);
      es.onopen = () => setRt('on'); es.onerror = () => setRt('connecting');
      es.addEventListener(cfg.event, e => { try { onRemoteChange(JSON.parse(e.data)); } catch (x) {} });
      RT.close = () => es.close();
    } else if (cfg.type === 'supabase') {
      await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js');
      const client = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } });
      const ch = client.channel(cfg.channel).on('broadcast', { event: cfg.event }, m => onRemoteChange(m.payload))
        .subscribe(st => setRt(st === 'SUBSCRIBED' ? 'on' : 'connecting'));
      RT.close = () => client.removeChannel(ch);
    }
  } catch (e) { console.warn('realtime unavailable', e); setRt('connecting'); }
}
function stopRealtime() { if (RT.close) try { RT.close(); } catch (e) {} RT.close = null; RT.started = false; RT.wasOn = false; setRt('off'); }

// ---------------------------------------------------------------- PWA
let installPrompt = null;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const showInstall = v => $$('.install-app-btn').forEach(b => b.classList.toggle('hidden', !v));
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; showInstall(true); });
window.addEventListener('appinstalled', () => { installPrompt = null; showInstall(false); toast('ติดตั้งแอปเรียบร้อย'); });
$$('.install-app-btn').forEach(b => b.addEventListener('click', () => {
  if (installPrompt) { installPrompt.prompt(); installPrompt.userChoice.finally(() => { installPrompt = null; showInstall(false); }); return; }
  Swal.fire({ title: 'ติดตั้งบน iPhone / iPad', icon: 'info', html: `<div class="swal-left">1. เปิดหน้านี้ด้วย <b>Safari</b><br>2. แตะปุ่ม <b>แชร์</b> <i class="bi bi-box-arrow-up"></i><br>3. เลือก <b>เพิ่มไปยังหน้าจอโฮม</b><br>4. แตะ <b>เพิ่ม</b></div>` });
}));
if (isIOS() && !standalone()) showInstall(true);
if ('serviceWorker' in navigator && window.isSecureContext) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

// ---------------------------------------------------------------- start
applyTheme(document.documentElement.dataset.theme || 'light');
handleResetLink().then(handled => { if (!handled) { if (S.session && S.session.token) showApp(); else showLogin(); } });
