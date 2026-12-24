/* =========================================================
   SistersLabStock — ระบบเสริม (โหลดต่อจาก app.js)
   กล่องแจ้งเตือน · ศูนย์แจ้งเตือน + Web Push · ต้นทุน/มูลค่าสต็อก · จัดซื้อ/ผู้จำหน่าย
   โอนย้ายคลัง · คำขออนุมัติ · Audit log · ตั้งค่าธุรกิจ · บริการ/แพ็กเกจ (ร้านลูกค้า) · เมนูผู้ขายระบบ
   ========================================================= */
'use strict';
window.PRO = { info: null, suppliers: [], pendingApprovals: 0 };

// ---------------------------------------------------------------- helpers
const baht = n => '฿' + fmt(n);
const pct = (a, b) => (b > 0 ? Math.min(100, Math.round(a / b * 100)) : 0);
const feat = f => { const fs = PRO.info && PRO.info.features; return !Array.isArray(fs) || fs.includes(f); };
const ago = ts => {
  if (!ts) return '';
  const d = new Date(String(ts).replace(' ', 'T'));
  const s = Math.round((Date.now() - d) / 1000);
  if (!(s >= 0)) return fmtTs(ts);
  if (s < 60) return 'เมื่อสักครู่';
  if (s < 3600) return `${Math.floor(s / 60)} นาทีที่แล้ว`;
  if (s < 86400) return `${Math.floor(s / 3600)} ชั่วโมงที่แล้ว`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} วันที่แล้ว`;
  return fmtTs(ts);
};
const seg = (id, items, active) => `<div class="seg" id="${id}">${items.map(([v, t]) => `<button data-v="${v}" class="${v === active ? 'active' : ''}">${t}</button>`).join('')}</div>`;
const bindSeg = (id, fn) => { const el = $('#' + id); if (el) $$('button', el).forEach(b => b.onclick = () => { $$('button', el).forEach(x => x.classList.toggle('active', x === b)); fn(b.dataset.v); }); };
const kpi = (cls, icon, label, value, foot, href) => `<${href ? `a href="${href}"` : 'div'} class="kpi ${cls}"><span class="kpi-label"><i class="bi bi-${icon}"></i> ${label}</span>
  <span class="kpi-value">${value}</span>${foot ? `<span class="kpi-foot">${foot}</span>` : ''}</${href ? 'a' : 'div'}>`;
const table = (cols, rows, emptyText = 'ไม่มีข้อมูล') => rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr>${cols.map(c => `<th class="${c[1] || ''}">${c[0]}</th>`).join('')}</tr></thead>
  <tbody>${rows.join('')}</tbody></table></div>` : empty(emptyText);
const bar = (v, max, color = 'var(--accent)') => `<div class="pbar"><span style="width:${pct(v, max)}%;background:${color}"></span></div>`;
const val = id => { const el = $('#' + id); return el ? el.value.trim() : ''; };
const okMsg = (r, after) => { if (r && r.success === false) { Swal.fire({ icon: 'error', title: 'ไม่สำเร็จ', text: r.message }); return false; } if (r && r.message) notify(r.message, 'success'); if (after) after(r); return true; };
function monthRange(v) {
  const t = isoDate(), y = +t.slice(0, 4), m = +t.slice(5, 7);
  const first = (yy, mm) => `${yy}-${pad(mm)}-01`;
  const last = (yy, mm) => isoDate(new Date(yy, mm, 0));
  if (v === 'lastMonth') { const d = new Date(y, m - 2, 1); return [first(d.getFullYear(), d.getMonth() + 1), last(d.getFullYear(), d.getMonth() + 1)]; }
  if (v === '3m') { const d = new Date(y, m - 3, 1); return [first(d.getFullYear(), d.getMonth() + 1), t]; }
  if (v === 'year') return [`${y}-01-01`, t];
  return [first(y, m), t];
}
function xlsx(file, sheets) {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name.slice(0, 31));
  saveXlsx(wb, `${file}_${isoDate()}.xlsx`);
}
function addPage(name, title, sub, render, role) {
  if (!$('#page-' + name)) { const s = document.createElement('section'); s.className = 'page'; s.id = 'page-' + name; $('.content').appendChild(s); }
  PAGES[name] = { title, sub, render, role };
}
const pageEl = name => $('#page-' + name);

// ---------------------------------------------------------------- 1) กล่องแจ้งเตือน (toast) ซ้อนกัน แล้วหายไปเอง
const NTF_ICON = { success: 'check-circle-fill', error: 'x-octagon-fill', warning: 'exclamation-triangle-fill', info: 'info-circle-fill', question: 'question-circle-fill' };
function notify(title, icon = 'success', o = {}) {
  let box = $('#ntf-stack');
  if (!box) { box = document.createElement('div'); box.id = 'ntf-stack'; box.className = 'ntf-stack'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const lvl = NTF_ICON[icon] ? (icon === 'question' ? 'info' : icon) : 'info';
  const n = document.createElement('div');
  n.className = `ntf ntf-${lvl}`;
  n.setAttribute('role', lvl === 'error' ? 'alert' : 'status');
  const ms = o.ms || (o.body ? 6500 : lvl === 'error' ? 5000 : 3200);
  n.style.setProperty('--ntf-ms', ms + 'ms');
  n.innerHTML = `<i class="bi bi-${NTF_ICON[lvl]} ntf-ic"></i><div class="ntf-main"><strong>${esc(title)}</strong>${o.body ? `<small>${esc(o.body)}</small>` : ''}
    ${o.link ? '<span class="ntf-link">แตะเพื่อดู <i class="bi bi-arrow-right"></i></span>' : ''}</div>
    <button class="ntf-x" type="button" aria-label="ปิด"><i class="bi bi-x-lg"></i></button><span class="ntf-bar"></span>`;
  let timer = null, left = ms, started = 0;
  const close = () => { clearTimeout(timer); n.classList.add('out'); setTimeout(() => n.remove(), 280); };
  const run = () => { started = Date.now(); clearTimeout(timer); timer = setTimeout(close, left); n.classList.remove('paused'); };
  n.addEventListener('mouseenter', () => { clearTimeout(timer); left = Math.max(800, left - (Date.now() - started)); n.classList.add('paused'); });
  n.addEventListener('mouseleave', run);
  $('.ntf-x', n).onclick = e => { e.stopPropagation(); close(); };
  if (o.link) { n.classList.add('clickable'); n.onclick = () => { location.hash = o.link; close(); }; }
  box.prepend(n);
  while (box.children.length > 4) box.lastElementChild.remove();
  requestAnimationFrame(() => requestAnimationFrame(() => n.classList.add('in')));
  run();
  return { close };
}
window.notify = notify;

// ---------------------------------------------------------------- 2) ศูนย์แจ้งเตือน + Web Push
const NT = { items: [], unread: 0, lastId: 0, timer: null, open: false, key: '' };
const PUSH = { supported: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext, subscribed: false };
const KIND = { lowstock: ['cart3', 'สินค้าใกล้หมด/ต่ำกว่าจุดสั่งซื้อ'], expiry: ['hourglass-split', 'สินค้าใกล้หมดอายุ'], approval: ['patch-check', 'คำขออนุมัติ'],
  po: ['truck', 'ใบสั่งซื้อ / การรับของ'], system: ['megaphone', 'ข่าวสารระบบ / ทดสอบ'] };
const u8 = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };

async function pollNotifications(first) {
  if (!S.session) return;
  try {
    const r = await api('getNotifications', {});
    NT.items = r.items || []; NT.unread = r.unread || 0;
    const newest = NT.items.length ? NT.items[0].id : 0;
    const fresh = NT.items.filter(n => n.id > NT.lastId && !n.read).reverse();
    // ครั้งแรกหลังเปิดแอป: แสดงเฉพาะที่ยังไม่อ่านล่าสุดไม่เกิน 3 รายการ
    (first ? fresh.slice(-3) : fresh).forEach(showIncoming);
    NT.lastId = Math.max(NT.lastId, newest);
    store.set(NT.key, NT.lastId);
    renderBell();
    if (NT.open) renderPanel();
  } catch (e) { /* เงียบไว้ */ }
}
function showIncoming(n) {
  notify(n.title, NTF_ICON[n.level] ? n.level : 'info', { body: n.body, link: n.link, ms: 8000 });
  // แอปเปิดอยู่แต่ซ่อนแท็บ และเครื่องนี้ยังไม่ได้สมัคร Push → ใช้การแจ้งเตือนของระบบแทน
  if (document.hidden && PUSH.supported && Notification.permission === 'granted' && !PUSH.subscribed) {
    navigator.serviceWorker.ready.then(reg => reg.showNotification(n.title, { body: n.body || '', tag: n.kind || 'stock', icon: 'icons/icon-192.png', data: { link: n.link, tenant: TENANT } })).catch(() => {});
  }
}
function renderBell() {
  const el = $('#tb-bell-count'); if (!el) return;
  el.textContent = NT.unread > 99 ? '99+' : NT.unread;
  el.classList.toggle('hidden', !NT.unread);
  const a = $('.tb-bell'); if (a) a.title = NT.unread ? `การแจ้งเตือน (${NT.unread} ใหม่)` : 'การแจ้งเตือน';
}
function togglePanel(force) {
  NT.open = force === undefined ? !NT.open : force;
  let p = $('#ntf-panel');
  if (!p) {
    p = document.createElement('div'); p.id = 'ntf-panel'; p.className = 'ntf-panel'; document.body.appendChild(p);
    document.addEventListener('click', e => { if (NT.open && !p.contains(e.target) && !e.target.closest('.tb-bell')) togglePanel(false); });
  }
  p.classList.toggle('open', NT.open);
  if (NT.open) { renderPanel(); pollNotifications(); }
}
function renderPanel() {
  const p = $('#ntf-panel'); if (!p) return;
  const alerts = pendingAlerts().length, ro = reorderList().length;
  p.innerHTML = `<div class="ntf-p-head"><strong>การแจ้งเตือน</strong><div class="row-gap">
      <button class="btn btn-ghost btn-sm" id="np-read" ${NT.unread ? '' : 'disabled'}><i class="bi bi-check2-all"></i> อ่านทั้งหมด</button>
      <button class="btn btn-ghost btn-sm" id="np-clear" ${NT.items.length ? '' : 'disabled'} title="ลบการแจ้งเตือนทั้งหมดของฉัน"><i class="bi bi-trash3"></i> ล้าง</button>
      <button class="btn btn-ghost btn-sm btn-icon" id="np-set" title="ตั้งค่าการแจ้งเตือน"><i class="bi bi-gear"></i></button></div></div>
    <div class="ntf-p-quick${isUserRole() ? ' hidden' : ''}">
      <a href="#/alerts" class="${alerts ? 'warn' : ''}"><i class="bi bi-hourglass-split"></i> อายุสินค้า <b>${alerts}</b></a>
      <a href="#/reorder" class="${ro ? 'warn' : ''}"><i class="bi bi-cart3"></i> ต้องสั่งซื้อ <b>${ro}</b></a>
      ${feat('approval') && can('Manager') ? `<a href="#/approvals" class="${PRO.pendingApprovals ? 'warn' : ''}"><i class="bi bi-patch-check"></i> รออนุมัติ <b>${PRO.pendingApprovals}</b></a>` : ''}</div>
    <div class="ntf-p-list">${NT.items.length ? NT.items.map(n => `<a class="ntf-item ${n.read ? '' : 'unread'} lv-${esc(n.level)}" href="${esc(n.link || '#/dashboard')}">
        <i class="bi bi-${(KIND[n.kind] || KIND.system)[0]}"></i><div><strong>${esc(n.title)}</strong>${n.body ? `<small>${esc(n.body)}</small>` : ''}<em>${ago(n.ts)}</em></div></a>`).join('')
      : '<div class="empty"><i class="bi bi-bell-slash"></i>ยังไม่มีการแจ้งเตือน</div>'}</div>
    <div class="ntf-p-foot">${PUSH.supported ? (PUSH.subscribed
      ? '<span class="ok"><i class="bi bi-phone-vibrate"></i> เครื่องนี้รับแจ้งเตือนนอกแอปแล้ว</span><button class="btn btn-ghost btn-sm" id="np-test">ทดสอบ</button>'
      : '<span><i class="bi bi-phone"></i> รับแจ้งเตือนแม้ปิดแอป</span><button class="btn btn-primary btn-sm" id="np-push">เปิดใช้งาน</button>')
      : `<span class="muted"><i class="bi bi-info-circle"></i> ${isIOS() && !standalone() ? 'iPhone/iPad: ติดตั้งแอปลงหน้าจอโฮมก่อน จึงรับแจ้งเตือนนอกแอปได้' : 'เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนนอกแอป'}</span>`}</div>`;
  $$('.ntf-item', p).forEach(a => a.addEventListener('click', () => togglePanel(false)));
  $$('.ntf-p-quick a', p).forEach(a => a.addEventListener('click', () => togglePanel(false)));
  const rd = $('#np-read'); if (rd) rd.onclick = async () => { await api('markNotificationsRead').catch(() => {}); NT.items.forEach(n => n.read = true); NT.unread = 0; renderBell(); renderPanel(); };
  const cl = $('#np-clear'); if (cl) cl.onclick = async () => {
    const r = await Swal.fire({ icon: 'question', title: 'ล้างการแจ้งเตือนทั้งหมด?', text: 'ลบรายการในกล่องแจ้งเตือนของคุณ (ไม่กระทบรายการอายุสินค้า/ต้องสั่งซื้อ)',
      showCancelButton: true, confirmButtonText: 'ล้าง', cancelButtonText: 'ยกเลิก' });
    if (!r.isConfirmed) return;
    try { await api('clearNotifications'); NT.items = []; NT.unread = 0; renderBell(); renderPanel(); } catch (e) { fail(e); }
  };
  $('#np-set').onclick = () => { togglePanel(false); notifySettings(); };
  const pb = $('#np-push'); if (pb) pb.onclick = () => enablePush();
  const tb = $('#np-test'); if (tb) tb.onclick = async () => { await api('sendTestPush').catch(fail); notify('ส่งการแจ้งเตือนทดสอบแล้ว', 'info', { body: 'ควรเด้งขึ้นที่เครื่องนี้ภายในไม่กี่วินาที' }); setTimeout(pollNotifications, 2500); };
}
async function pushState() {
  if (!PUSH.supported) return;
  try { const reg = await navigator.serviceWorker.ready; PUSH.sub = await reg.pushManager.getSubscription(); PUSH.subscribed = !!PUSH.sub; } catch (e) { PUSH.subscribed = false; }
}
async function enablePush() {
  if (!PUSH.supported) return Swal.fire({ icon: 'info', title: 'ยังรับแจ้งเตือนนอกแอปไม่ได้', html: isIOS() ? 'บน iPhone/iPad (iOS 16.4 ขึ้นไป) ให้ <b>ติดตั้งแอปลงหน้าจอโฮม</b> ก่อน แล้วเปิดแอปจากไอคอน' : 'เบราว์เซอร์นี้ไม่รองรับ Web Push — ลองใช้ Chrome, Edge หรือ Safari รุ่นใหม่' });
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return notify('ไม่ได้รับอนุญาตให้แจ้งเตือน', 'warning', { body: 'เปิดสิทธิ์ "การแจ้งเตือน" ของเว็บนี้ในการตั้งค่าเบราว์เซอร์ แล้วลองใหม่' });
    const cfg = await api('getPushConfig');
    if (!cfg) return notify('แพ็กเกจปัจจุบันไม่รวมการแจ้งเตือนนอกแอป', 'warning');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && store.get('stock_push_key') !== cfg.publicKey) { await sub.unsubscribe().catch(() => {}); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(cfg.publicKey) });
    store.set('stock_push_key', cfg.publicKey);
    const r = await api('savePushSubscription', sub.toJSON(), navigator.userAgent.slice(0, 200));
    if (!r.success) return okMsg(r);
    PUSH.sub = sub; PUSH.subscribed = true;
    notify('เปิดการแจ้งเตือนนอกแอปแล้ว', 'success', { body: 'ระบบจะแจ้งเตือนสินค้าใกล้หมด หมดอายุ และคำขออนุมัติ แม้ปิดแอปอยู่' });
    renderPanel();
  } catch (e) { fail(new Error('เปิดการแจ้งเตือนไม่สำเร็จ: ' + e.message)); }
}
async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await api('deletePushSubscription', sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
  } catch (e) {}
  PUSH.subscribed = false; PUSH.sub = null;
}
async function notifySettings() {
  let cur;
  try { cur = await api('getNotifyPrefs'); } catch (e) { return fail(e); }
  const r = await Swal.fire({
    title: 'ตั้งค่าการแจ้งเตือน',
    html: `<div class="swal-left form-grid">
      <p class="muted small">เลือกเรื่องที่ต้องการให้แจ้งเตือนนอกแอป (บนมือถือ/คอมพิวเตอร์) — ในแอปจะแสดงทุกเรื่องเสมอ</p>
      ${Object.entries(KIND).map(([k, [ic, t]]) => `<label class="check"><input type="checkbox" data-k="${k}" ${cur.prefs[k] !== false ? 'checked' : ''}> <i class="bi bi-${ic}"></i> ${t}</label>`).join('')}
      <div class="hint"><i class="bi bi-phone"></i> อุปกรณ์ที่สมัครรับแจ้งเตือน: ${cur.devices} เครื่อง ${PUSH.subscribed ? '(รวมเครื่องนี้)' : ''}</div>
      ${PUSH.subscribed ? '<label class="check"><input type="checkbox" id="np-off"> หยุดรับแจ้งเตือนนอกแอปบนเครื่องนี้</label>' : ''}</div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก',
    preConfirm: () => { const p = {}; $$('[data-k]', Swal.getHtmlContainer()).forEach(c => { p[c.dataset.k] = c.checked; }); return { p, off: $('#np-off') && $('#np-off').checked }; },
  });
  if (!r.isConfirmed) return;
  await api('saveNotifyPrefs', r.value.p).catch(fail);
  if (r.value.off) await disablePush();
  notify('บันทึกการตั้งค่าการแจ้งเตือนแล้ว');
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'open-link' && e.data.link) location.hash = e.data.link; });

// ---------------------------------------------------------------- เริ่มทำงานหลังเข้าสู่ระบบ
async function proStart() {
  if (!S.session) return;
  NT.key = `stock_ntf_last_${TENANT || 'main'}_${S.session.username}`;
  NT.lastId = store.get(NT.key, 0) || 0;
  try { PRO.info = await api('getAppInfo'); store.set('stock_sec_defs', PRO.info.sections || []); } catch (e) { PRO.info = PRO.info || { features: null }; }
  applyAccent(PRO.info.accent);
  buildNav();
  applyBrand();
  renderBanner();
  renderPage();
  pushState().then(() => { if (NT.open) renderPanel(); });
  pollNotifications(true);
  clearInterval(NT.timer);
  NT.timer = setInterval(() => { if (!document.hidden) pollNotifications(); }, 45000);
  if (feat('po') && pageOk('purchase')) api('getSuppliers').then(s => { PRO.suppliers = s || []; }).catch(() => {});
  refreshApprovalCount();
}
async function refreshApprovalCount() {
  if (!feat('approval') || !can('User')) return;
  try {
    const a = await api('getApprovals');
    PRO.pendingApprovals = can('Manager') ? a.items.filter(i => i.status === 'pending').length + a.pendingPo.length : a.items.filter(i => i.status === 'pending').length;
  } catch (e) { PRO.pendingApprovals = 0; }
  const el = $('#sb-appr-count'); if (el) { el.textContent = PRO.pendingApprovals; el.classList.toggle('hidden', !PRO.pendingApprovals); }
}
const NAV = [
  // [หน้า, ไอคอน, ชื่อ, สิทธิ์, ฟีเจอร์, วางต่อจาก(selector), กลุ่มใหม่]
  ['sections', 'collection', 'รวมทุกส่วนงาน', 'Viewer', 'sections', '[data-page="dashboard"]'],
  ['products', 'tags', 'รายการสินค้า', 'Viewer', null, '[data-page="inventory"]'],
  ['transfer', 'arrow-left-right', 'โอนย้ายคลัง', 'Staff', 'transfer', '[data-page="count"]'],
  ['purchase', 'truck', 'จัดซื้อ / ผู้จำหน่าย', 'Viewer', 'po', null, 'จัดซื้อและต้นทุน'],
  ['cost', 'cash-coin', 'ต้นทุน & มูลค่าสต็อก', 'Viewer', 'cost'],
  ['approvals', 'patch-check', 'คำขออนุมัติ', 'User', 'approval'],
  ['business', 'building-gear', 'ตั้งค่าธุรกิจ', 'Manager', null, '[data-page="settings"]'],
  ['alertsettings', 'bell', 'ตั้งค่าแจ้งเตือน', 'Admin', null, '[data-page="business"]'],
  ['audit', 'shield-check', 'Audit log', 'Admin', 'audit', '[data-page="users"]'],
  ['appearance', 'palette', 'การแสดงผล', 'Viewer', null, '[data-page="users"]'],
  ['share', 'share', 'แชร์แอป', 'Viewer', null, '[data-page="appearance"]'],
  ['guide', 'book', 'คู่มือใช้งาน', 'Viewer', null, '#sb-sys'],
  ['support', 'life-preserver', 'บริการ & แพ็กเกจ', 'Viewer', 'tenant'],
  ['vendor', 'shop', 'ผู้ขายระบบ', 'Admin', 'vendor', null, 'สำหรับผู้ขาย'],
];
const navVisible = ([page, , , role, f]) => can(role) && pageOk(page) && (f === 'sections' ? mySections().length > 1 : f === 'tenant' ? !!(PRO.info && PRO.info.tenant) : f === 'vendor' ? !!(PRO.info && PRO.info.vendor)
  : f === 'cost' ? feat('cost') && PRO.info && PRO.info.canSeeCost : !f || feat(f));
// หน้าที่อยู่ใต้เมนู "ตั้งค่าระบบ"
const SYS_PAGES = ['settings', 'business', 'alertsettings', 'users', 'appearance', 'share', 'audit'];
window.PRO_MENU = () => NAV.filter(n => navVisible(n) && !SYS_PAGES.includes(n[0])).map(n => [n[0], n[1], n[2]]);
let sysOpen = null; // null = เปิดอัตโนมัติเมื่ออยู่ในหน้าตั้งค่า
function syncSysMenu() {
  const sub = $('#sb-sys'), par = $('.sb-parent'); if (!sub || !par) return;
  const inSys = currentPage === 'system' || SYS_PAGES.includes(currentPage);
  const open = sysOpen === null ? inSys : sysOpen;
  sub.classList.toggle('open', open); par.classList.toggle('open', open);
  par.classList.toggle('active', currentPage === 'system' || (!open && inSys));
}
window.addEventListener('hashchange', () => { sysOpen = null; setTimeout(syncSysMenu, 0); });
document.addEventListener('click', e => {
  if (!e.target.closest('#sb-sys-caret')) return;
  e.preventDefault(); e.stopPropagation();
  sysOpen = !$('#sb-sys').classList.contains('open'); syncSysMenu();
}, true);
function buildNav() {
  const nav = $('#sb-nav'); if (!nav) return;
  $$('[data-pro]', nav).forEach(e => e.remove());
  let tail = $('[data-page="report"]', nav);
  for (const n of NAV) {
    if (!navVisible(n)) continue;
    const [page, icon, label, , , after, group] = n;
    const a = document.createElement('a');
    a.href = '#/' + page; a.dataset.page = page; a.dataset.pro = '1';
    a.innerHTML = `<i class="bi bi-${icon}"></i><span>${label}</span>${page === 'approvals' ? '<em class="sb-count hidden" id="sb-appr-count">0</em>' : ''}`;
    const anchor = after ? $(after, nav) : null;
    if (anchor) { anchor.after(a); continue; }
    if (group) { const g = document.createElement('div'); g.className = 'sb-group'; g.dataset.pro = '1'; g.textContent = group; (page === 'vendor' ? nav.lastElementChild : tail).after(g); tail = g; }
    if (page === 'vendor') nav.appendChild(a); else { tail.after(a); tail = a; }
  }
  if (currentPage) $$('[data-page]').forEach(a => a.classList.toggle('active', a.dataset.page === currentPage));
  applyRoles();
  syncSysMenu();
}
function applyBrand() {
  const t = PRO.info && PRO.info.tenant;
  if (!t) return;
  const b = t.brand || {};
  const strong = $('.sb-brand strong'), small = $('.sb-brand small');
  if (strong) strong.textContent = b.name || t.name || 'SistersLabStock';
  if (small) small.textContent = `แพ็กเกจ ${t.plan || '-'}`;
  if (b.logo) $$('.sb-brand img').forEach(i => { i.src = b.logo; });
  if (/^#[0-9a-f]{6}$/i.test(b.color || '') && (PRO.info.accent || 'blue') === 'blue') document.documentElement.style.setProperty('--blue', b.color);
  document.title = (b.name || t.name) + ' · Stock';
}
function renderBanner() {
  let el = $('#pro-banner');
  if (!el) { el = document.createElement('div'); el.id = 'pro-banner'; $('.content').prepend(el); }
  const t = PRO.info && PRO.info.tenant, out = [];
  if (t) {
    if (t.blocked || t.readOnly) out.push(`<div class="pro-bn bn-error"><i class="bi bi-lock"></i><div><b>${esc(t.message)}</b></div>${can('Admin') ? '<a class="btn btn-sm btn-dark" href="#/support">ดูแพ็กเกจ</a>' : ''}</div>`);
    else if (t.daysLeft !== null && t.daysLeft <= 7) out.push(`<div class="pro-bn bn-warning"><i class="bi bi-clock-history"></i><div>${t.status === 'trial' ? 'ช่วงทดลองใช้' : 'การใช้งาน'}เหลืออีก <b>${t.daysLeft} วัน</b> (ถึง ${fmtDate(t.status === 'trial' ? t.trialEnd : t.expiresAt)})</div>${can('Admin') ? '<a class="btn btn-sm btn-ghost" href="#/support">ต่ออายุ</a>' : ''}</div>`);
    const hidden = store.get('stock_ann_hidden', []);
    for (const a of t.announcements || []) if (!hidden.includes(a.id)) out.push(`<div class="pro-bn bn-${esc(a.level)}"><i class="bi bi-megaphone"></i><div><b>${esc(a.title)}</b>${a.body ? ` — ${esc(a.body)}` : ''}</div><button class="btn btn-ghost btn-sm btn-icon" data-ann="${esc(a.id)}" title="ซ่อน"><i class="bi bi-x"></i></button></div>`);
  }
  el.innerHTML = out.join('');
  $$('[data-ann]', el).forEach(b => b.onclick = () => { store.set('stock_ann_hidden', [...store.get('stock_ann_hidden', []), b.dataset.ann].slice(-50)); renderBanner(); });
}

// เชื่อมกับ app.js
const _showApp = window.showApp, _logout = window.logout, _updateBadges = window.updateBadges, _renderDashboard = window.renderDashboard;
window.showApp = function () { _showApp.apply(this, arguments); proStart(); };
window.logout = async function () {
  clearInterval(NT.timer);
  if (PUSH.subscribed) await disablePush();     // ไม่ให้ผู้ใช้คนถัดไปบนเครื่องนี้ได้รับแจ้งเตือนของคนเดิม
  PRO.info = null; $$('[data-pro]').forEach(e => e.remove()); renderBanner();
  return _logout.apply(this, arguments);
};
window.updateBadges = function () { _updateBadges.apply(this, arguments); renderBell(); };
window.renderDashboard = function () { _renderDashboard.apply(this, arguments); dashStrip(); };
PAGES.dashboard.render = window.renderDashboard;
const _loadAll = window.loadAll;
window.loadAll = async function () { const r = await _loadAll.apply(this, arguments); PRO.valueAt = 0; if (currentPage === 'dashboard') dashStrip(); return r; };
$('.tb-bell').addEventListener('click', e => { e.preventDefault(); togglePanel(); });

// แถบสรุปการเงินบนหน้าภาพรวม (เฉพาะผู้มีสิทธิ์ดูต้นทุน)
async function dashStrip() {
  const host = $('#dash-kpis'); if (!host || !PRO.info) return;
  let el = $('#pro-dash');
  if (!el) { el = document.createElement('div'); el.id = 'pro-dash'; el.className = 'pro-dash'; host.after(el); }
  if (!PRO.info.canSeeCost) { el.innerHTML = ''; return; }
  if (!PRO.value || Date.now() - (PRO.valueAt || 0) > 60000) {
    try { PRO.value = await api('getCostReport', {}); PRO.valueAt = Date.now(); } catch (e) { return; }
  }
  const c = PRO.value; if (!c || c.denied) return;
  const b = c.budget.filter(x => x.budget > 0), bu = b.reduce((s, x) => s + x.used, 0), bb = b.reduce((s, x) => s + x.budget, 0);
  el.innerHTML = `<a href="#/cost"><span>มูลค่าสต็อกคงเหลือ</span><b>${baht(c.valuation.total)}</b></a>
    <a href="#/cost"><span>ต้นทุนที่ใช้ไปเดือนนี้</span><b>${baht(c.period.use)}</b></a>
    <a href="#/cost"><span>ความสูญเสียเดือนนี้</span><b class="${c.period.loss ? 'neg' : ''}">${baht(c.period.loss)}</b></a>
    ${bb ? `<a href="#/cost?tab=budget"><span>ใช้งบประมาณแล้ว</span><b class="${bu > bb ? 'neg' : ''}">${pct(bu, bb)}%</b></a>` : `<a href="#/cost?tab=abc"><span>อัตราหมุนเวียน/ปี</span><b>${fmt(c.kpi.turnover)} รอบ</b></a>`}`;
}

// ---------------------------------------------------------------- 3) ต้นทุน & มูลค่าสต็อก
const CO = { tab: 'overview', preset: 'thisMonth', data: null, master: null, chart: null };
addPage('cost', 'ต้นทุน & มูลค่าสต็อก', 'มูลค่าคงเหลือ · ต้นทุนที่ใช้ไป · ความสูญเสีย · ABC · งบประมาณ', renderCost);
async function renderCost({ params, changed }) {
  const el = pageEl('cost');
  if (changed) {
    if (params.get('tab')) CO.tab = params.get('tab');
    const [s, e] = monthRange(CO.preset);
    el.innerHTML = `<div class="card"><div class="filters">
        <div class="field"><span>ช่วงเวลา</span>${seg('co-pre', [['thisMonth', 'เดือนนี้'], ['lastMonth', 'เดือนก่อน'], ['3m', '3 เดือน'], ['year', 'ปีนี้']], CO.preset)}</div>
        <label class="field"><span>ตั้งแต่</span><input type="date" class="input" id="co-start" value="${s}"></label>
        <label class="field"><span>ถึง</span><input type="date" class="input" id="co-end" value="${e}"></label>
        <div class="field grow"></div>
        <button class="btn btn-ghost" id="co-xlsx"><i class="bi bi-file-earmark-excel"></i> ส่งออก Excel</button></div></div>
      ${seg('co-tabs', [['overview', 'ภาพรวม'], ['abc', 'ABC / หมุนเวียน'], ['dead', 'ค้างสต็อก & พอใช้'], ['budget', 'งบประมาณ'], ['prices', 'ราคาสินค้า']], CO.tab)}
      <div id="co-body"><div class="empty"><i class="bi bi-hourglass"></i>กำลังคำนวณ...</div></div>`;
    bindSeg('co-pre', v => { CO.preset = v; const [a, b] = monthRange(v); $('#co-start').value = a; $('#co-end').value = b; loadCost(); });
    bindSeg('co-tabs', v => { CO.tab = v; drawCost(); });
    ['co-start', 'co-end'].forEach(id => $('#' + id).addEventListener('change', loadCost));
    $('#co-xlsx').onclick = exportCost;
    return loadCost();
  }
}
async function loadCost() {
  try {
    CO.data = await api('getCostReport', { start: val('co-start'), end: val('co-end') });
    if (CO.tab === 'prices' || !CO.master) CO.master = await api('getProductMaster');
  } catch (e) { $('#co-body').innerHTML = empty(e.message, 'exclamation-triangle'); return; }
  drawCost();
}
function drawCost() {
  const c = CO.data, el = $('#co-body'); if (!el || !c) return;
  if (c.denied) { el.innerHTML = empty('บัญชีของคุณไม่มีสิทธิ์ดูข้อมูลต้นทุน (ผู้ดูแลกำหนดได้ที่ ตั้งค่าธุรกิจ)', 'lock'); return; }
  if (CO.chart) { CO.chart.destroy(); CO.chart = null; }
  const v = c.valuation, p = c.period;
  if (CO.tab === 'overview') {
    const maxCat = Math.max(1, ...v.byCategory.map(x => x.value)), maxWh = Math.max(1, ...v.byWarehouse.map(x => x.value));
    el.innerHTML = `<div class="kpis">
        ${kpi('k-blue', 'safe', 'มูลค่าสต็อกคงเหลือ', baht(v.total), `${fmt(v.products)} สินค้า · ${fmt(v.lots)} Lot`)}
        ${kpi('k-beige', 'box-arrow-in-down', 'ซื้อเข้าในช่วงนี้', baht(p.purchase), `${fmtDate(c.start)} – ${fmtDate(c.end)}`)}
        ${kpi('k-warn', 'box-arrow-up', 'ต้นทุนที่ใช้ไป', baht(p.use), 'เบิกใช้งาน (ไม่รวมโอนย้าย)')}
        ${kpi('k-crit', 'trash3', 'ความสูญเสีย', baht(p.loss), `หมดอายุ/ชำรุด/สูญหาย/นับขาด${p.gain ? ` · นับเกิน ${baht(p.gain)}` : ''}`)}</div>
      ${v.uncosted.length ? `<div class="pro-bn bn-warning"><i class="bi bi-exclamation-triangle"></i><div><b>${v.uncosted.length} สินค้ายังไม่มีราคาทุน</b> — มูลค่าสต็อกจะต่ำกว่าความจริง กรอกราคาทุนตั้งต้นที่แท็บ "ราคาสินค้า" (ใส่ย้อนหลังให้รายการเดิมได้)</div><button class="btn btn-sm btn-dark" id="co-goprice">กรอกราคา</button></div>` : ''}
      <div class="card"><div class="card-head"><h3>ซื้อเข้า / ใช้ไป / สูญเสีย รายเดือน</h3><span class="muted small">อัตราหมุนเวียน ${fmt(c.kpi.turnover)} รอบ/ปี${c.kpi.dio ? ` · ของในคลังพอใช้ ~${fmt(c.kpi.dio)} วัน` : ''}</span></div>
        <div class="chart-box" style="height:260px"><canvas id="co-chart"></canvas></div></div>
      <div class="grid-2">
        <div class="card"><div class="card-head"><h3>มูลค่าตามหมวดหมู่</h3></div>${v.byCategory.map(x => `<div class="pro-row"><span>${esc(x.name)}</span><b>${baht(x.value)}</b>${bar(x.value, maxCat)}</div>`).join('') || empty('ไม่มีข้อมูล')}</div>
        <div class="card"><div class="card-head"><h3>มูลค่าตามคลัง</h3></div>${v.byWarehouse.map(x => `<div class="pro-row"><span>${esc(x.name)}</span><b>${baht(x.value)}</b>${bar(x.value, maxWh, 'var(--beige-ink)')}</div>`).join('') || empty('ไม่มีข้อมูล')}</div></div>
      <div class="grid-2">
        <div class="card p0"><div class="card-head pad"><h3>สินค้ามูลค่าคงเหลือสูงสุด</h3></div>${table([['สินค้า'], ['คงเหลือ', 'num'], ['มูลค่า', 'num']],
          v.top.map(x => `<tr class="clickable" data-bc="${esc(x.barcode)}"><td class="prod-cell"><strong>${esc(x.name)}</strong><small>${esc(x.category || '')}</small></td><td class="num">${fmt(x.qty)}</td><td class="num strong">${baht(x.value)}</td></tr>`))}</div>
        <div class="card p0"><div class="card-head pad"><h3>ใช้ไปมากที่สุด (ช่วงที่เลือก)</h3></div>${table([['สินค้า'], ['จำนวน', 'num'], ['ต้นทุน', 'num']],
          p.topUse.map(x => `<tr class="clickable" data-bc="${esc(x.barcode)}"><td class="prod-cell"><strong>${esc(x.name)}</strong></td><td class="num">${fmt(x.qty)}</td><td class="num strong">${baht(x.value)}</td></tr>`), 'ยังไม่มีการเบิกใช้ในช่วงนี้')}</div></div>
      <div class="card p0"><div class="card-head pad"><h3>รายการสูญเสีย (ช่วงที่เลือก)</h3><span class="muted small">รวม ${baht(p.loss)}</span></div>${table([['วันที่'], ['สินค้า'], ['Lot'], ['สาเหตุ'], ['จำนวน', 'num'], ['มูลค่า', 'num']],
        p.losses.map(x => `<tr><td class="nowrap">${fmtDate(x.date)}</td><td>${esc(x.name)}</td><td class="mono">${esc(x.lot)}</td><td>${REASON_TH[x.reason] || esc(x.reason || '-')}${x.docNo ? ` <small class="muted mono">${esc(x.docNo)}</small>` : ''}</td><td class="num">${fmt(x.qty)}</td><td class="num">${baht(x.value)}</td></tr>`), 'ไม่มีความสูญเสียในช่วงนี้ 👍')}</div>`;
    const go = $('#co-goprice'); if (go) go.onclick = () => { CO.tab = 'prices'; $$('#co-tabs button').forEach(b => b.classList.toggle('active', b.dataset.v === 'prices')); drawCost(); };
    const css = getComputedStyle(document.documentElement);
    CO.chart = new Chart($('#co-chart'), { type: 'bar', data: { labels: p.months.map(m => new Date(m.month + '-01T00:00:00').toLocaleDateString('th-TH', { month: 'short', year: '2-digit' })),
      datasets: [{ label: 'ซื้อเข้า', data: p.months.map(m => m.purchase), backgroundColor: css.getPropertyValue('--blue') },
        { label: 'ใช้ไป', data: p.months.map(m => m.use), backgroundColor: css.getPropertyValue('--warn') },
        { label: 'สูญเสีย', data: p.months.map(m => m.loss), backgroundColor: css.getPropertyValue('--crit') }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${baht(x.raw)}` } } },
        scales: { y: { ticks: { callback: x => '฿' + Number(x).toLocaleString('th-TH') } } } } });
  } else if (CO.tab === 'abc') {
    const n = k => c.abc.filter(a => a.cls === k), sum = k => n(k).reduce((s, a) => s + a.value, 0);
    let cum = 0;
    el.innerHTML = `<p class="hint"><i class="bi bi-info-circle"></i> จัดกลุ่มสินค้าตามมูลค่าการใช้ 12 เดือนล่าสุด: <b>A</b> = สินค้าสำคัญ ~80% ของมูลค่า (ควบคุมเข้มงวด นับบ่อย) · <b>B</b> = ~15% · <b>C</b> = ~5% (สั่งทีละมาก ควบคุมแบบง่าย)</p>
      <div class="kpis">${['A', 'B', 'C'].map(k => kpi(k === 'A' ? 'k-crit' : k === 'B' ? 'k-warn' : 'k-blue', 'diagram-3', `กลุ่ม ${k}`, `${n(k).length}<small>สินค้า</small>`, baht(sum(k)))).join('')}
        ${kpi('k-beige', 'arrow-repeat', 'อัตราหมุนเวียน', `${fmt(c.kpi.turnover)}<small>รอบ/ปี</small>`, `ต้นทุนใช้ไป 12 เดือน ${baht(c.kpi.cogs365)}`)}</div>
      <div class="card p0">${table([['#'], ['กลุ่ม'], ['สินค้า'], ['มูลค่าใช้ 12 เดือน', 'num'], ['สัดส่วน', 'num'], ['สะสม', 'num'], ['มูลค่าคงเหลือ', 'num']],
        c.abc.map((a, i) => { cum += a.share; return `<tr class="clickable" data-bc="${esc(a.barcode)}"><td>${i + 1}</td><td><span class="abc abc-${a.cls}">${a.cls}</span></td><td>${esc(a.name)}</td><td class="num strong">${baht(a.value)}</td><td class="num">${fmt(a.share)}%</td><td class="num muted">${fmt(cum)}%</td><td class="num">${baht(a.stockValue)}</td></tr>`; }),
        'ยังไม่มีข้อมูลการเบิกใช้ใน 12 เดือนที่ผ่านมา')}</div>`;
  } else if (CO.tab === 'dead') {
    const dv = c.dead.reduce((s, x) => s + x.value, 0);
    el.innerHTML = `<div class="grid-2">
      <div class="card p0"><div class="card-head pad"><h3>ของค้างสต็อก (ไม่มีการเบิก ≥ ${c.deadDays} วัน)</h3><span class="muted small">มูลค่าจม ${baht(dv)}</span></div>
        ${table([['สินค้า'], ['ไม่เคลื่อนไหว', 'num'], ['คงเหลือ', 'num'], ['มูลค่า', 'num']], c.dead.map(x => `<tr class="clickable" data-bc="${esc(x.barcode)}"><td class="prod-cell"><strong>${esc(x.name)}</strong><small>${x.lastOut ? 'เบิกล่าสุด ' + fmtDate(x.lastOut) : 'ยังไม่เคยเบิก'}</small></td>
          <td class="num">${fmt(x.idleDays)} วัน</td><td class="num">${fmt(x.qty)}</td><td class="num strong">${baht(x.value)}</td></tr>`), 'ไม่มีของค้างสต็อก 👍')}</div>
      <div class="card p0"><div class="card-head pad"><h3>ของในคลังพอใช้อีกกี่วัน</h3><span class="muted small">จากอัตราการใช้ 90 วันล่าสุด</span></div>
        ${table([['สินค้า'], ['ใช้/วัน', 'num'], ['คงเหลือ', 'num'], ['พอใช้', 'num']], c.cover.map(x => `<tr class="clickable" data-bc="${esc(x.barcode)}"><td>${esc(x.name)}</td><td class="num">${fmt(x.dailyUse)}</td><td class="num">${fmt(x.qty)}</td>
          <td class="num"><b class="${x.coverDays <= 14 ? 'neg' : x.coverDays <= 30 ? 'warn-t' : ''}">${fmt(x.coverDays)} วัน</b></td></tr>`), 'ยังไม่มีข้อมูลการใช้')}</div></div>`;
  } else if (CO.tab === 'budget') {
    const m = new Date().toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
    el.innerHTML = `<div class="card"><div class="card-head"><h3>งบประมาณการใช้รายเดือนตามหมวด — ${m}</h3>${can('Manager') ? '<button class="btn btn-ghost btn-sm" id="co-bud"><i class="bi bi-pencil"></i> ตั้งงบประมาณ</button>' : ''}</div>
      ${c.budget.length ? c.budget.map(b => { const over = b.budget > 0 && b.used > b.budget, warnB = b.budget > 0 && b.used > b.budget * 0.8;
        return `<div class="pro-row budget"><span>${esc(b.category)}</span><b class="${over ? 'neg' : ''}">${baht(b.used)} <small class="muted">/ ${b.budget ? baht(b.budget) : 'ไม่ได้ตั้งงบ'}</small></b>
          ${b.budget ? bar(b.used, b.budget, over ? 'var(--crit)' : warnB ? 'var(--warn)' : 'var(--ok)') : '<div class="pbar"></div>'}
          ${over ? `<small class="neg">เกินงบ ${baht(b.used - b.budget)}</small>` : b.budget ? `<small class="muted">คงเหลือ ${baht(b.budget - b.used)} (${pct(b.used, b.budget)}%)</small>` : ''}</div>`; }).join('')
        : empty('ยังไม่มีการเบิกใช้หรือการตั้งงบประมาณในเดือนนี้')}</div>`;
    const bb = $('#co-bud'); if (bb) bb.onclick = editBudgets;
  } else if (CO.tab === 'prices') {
    const M = CO.master || { items: [] };
    el.innerHTML = `<div class="list-head"><span class="muted">${M.items.length} สินค้า · ราคาทุนตั้งต้นใช้กับการรับเข้าที่ไม่ได้กรอกราคา และใช้คำนวณมูลค่าของ Lot ที่ไม่มีราคา</span>
        <input class="input" id="co-q" placeholder="ค้นหาสินค้า" style="max-width:240px"></div>
      <div class="card p0" id="co-ptable"></div>`;
    const draw = () => {
      const q = val('co-q').toLowerCase();
      const rows = M.items.filter(x => !q || x.name.toLowerCase().includes(q) || x.barcode.toLowerCase().includes(q));
      $('#co-ptable').innerHTML = table([['สินค้า'], ['หน่วย'], ['ราคาตั้งต้น', 'num'], ['ราคาล่าสุด', 'num'], ['คงเหลือ', 'num'], ['มูลค่า', 'num'], ['ผู้จำหน่ายหลัก'], ['']],
        rows.map(x => `<tr><td class="prod-cell"><strong>${esc(x.name)}</strong><small class="mono">${esc(x.barcode)}</small></td><td>${esc(x.unit || '-')}</td>
          <td class="num">${x.defaultCost ? baht(x.defaultCost) : '<span class="muted">-</span>'}</td><td class="num">${x.lastCost ? baht(x.lastCost) : '<span class="muted">-</span>'}${x.lastCostDate ? `<br><small class="muted">${fmtDate(x.lastCostDate)}</small>` : ''}</td>
          <td class="num">${fmt(x.qty)}</td><td class="num strong">${x.value ? baht(x.value) : (x.qty > 0 ? '<span class="neg small">ไม่มีราคา</span>' : '-')}</td><td>${esc(x.defaultSupplier || '-')}</td>
          <td class="nowrap"><button class="btn btn-ghost btn-sm btn-icon" data-hist="${esc(x.barcode)}" title="ประวัติราคา"><i class="bi bi-clock-history"></i></button>
            ${can('Manager') ? `<button class="btn btn-ghost btn-sm btn-icon" data-edit="${esc(x.barcode)}" title="แก้ไข"><i class="bi bi-pencil"></i></button>` : ''}</td></tr>`), 'ไม่พบสินค้า');
      $$('[data-edit]', el).forEach(b => b.onclick = () => editProductInfo(M.items.find(x => x.barcode === b.dataset.edit)));
      $$('[data-hist]', el).forEach(b => b.onclick = () => priceHistory(M.items.find(x => x.barcode === b.dataset.hist)));
    };
    $('#co-q').addEventListener('input', debounce(draw, 150));
    draw();
  }
  $$('[data-bc]', el).forEach(r => r.onclick = () => openStockCard(r.dataset.bc));
}
const REASON_TH = { use: 'ใช้งาน', expired: 'หมดอายุ', damaged: 'ชำรุด/เสียหาย', lost: 'สูญหาย', return: 'คืนผู้จำหน่าย', other: 'อื่น ๆ', count: 'นับสต็อกขาด', transfer: 'โอนย้าย' };
async function editProductInfo(x) {
  if (!x) return;
  const sups = PRO.suppliers.filter(s => s.active);
  const r = await Swal.fire({
    title: x.name, width: 520,
    html: `<div class="swal-left form-grid">
      <label class="field"><span>หน่วยนับ</span><input class="input" id="pi-unit" value="${esc(x.unit)}" placeholder="เช่น ชิ้น, กล่อง, ขวด"></label>
      <label class="field"><span>ราคาทุนตั้งต้น/หน่วย (บาท)</span><input class="input" id="pi-cost" type="number" min="0" step="any" value="${x.defaultCost || ''}"></label>
      <label class="field"><span>ราคาล่าสุด/หน่วย (บาท)</span><input class="input" id="pi-last" type="number" min="0" step="any" value="${x.lastCost || ''}" placeholder="ยังไม่มีราคา">
        <small class="muted">แก้ราคาทุนของการรับเข้าครั้งล่าสุด${x.lastCostDate ? ` (${fmtDate(x.lastCostDate)})` : ''} — มีผลกับมูลค่าของ Lot นั้น</small></label>
      <label class="field"><span>ผู้จำหน่ายหลัก</span><input class="input" id="pi-sup" list="pi-sups" value="${esc(x.defaultSupplier)}"><datalist id="pi-sups">${sups.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist></label>
      <label class="check"><input type="checkbox" id="pi-hist" ${x.qty > 0 && !x.value ? 'checked' : ''}> ใส่ราคานี้ให้รายการรับเข้า/เบิกออกเดิมที่ยังไม่มีราคา</label></div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก',
    preConfirm: () => ({ unit: val('pi-unit'), defaultCost: val('pi-cost'), defaultSupplier: val('pi-sup'), applyToHistory: $('#pi-hist').checked,
      lastCost: val('pi-last') && +val('pi-last') !== +(x.lastCost || 0) ? val('pi-last') : undefined }),
  });
  if (!r.isConfirmed) return;
  try { okMsg(await api('saveProductInfo', x.barcode, r.value)) && (CO.master = null, loadCost()); } catch (e) { fail(e); }
}
async function priceHistory(x) {
  if (!x) return;
  openDrawer(x.name, 'ประวัติราคาทุน (รับเข้า)', '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลด</div>');
  try {
    const h = await api('getPriceHistory', x.barcode);
    const costs = h.map(r => r.unitCost);
    $('#drawer-body').innerHTML = (h.length ? `<div class="kpis kpis-sm">${kpi('k-blue', 'graph-down', 'ต่ำสุด', baht(Math.min(...costs)))}${kpi('k-warn', 'graph-up', 'สูงสุด', baht(Math.max(...costs)))}${kpi('k-beige', 'calculator', 'เฉลี่ย', baht(costs.reduce((a, b) => a + b, 0) / costs.length))}</div>` : '')
      + `<div class="card p0">${table([['วันที่'], ['ผู้จำหน่าย'], ['เอกสาร'], ['จำนวน', 'num'], ['ราคา/หน่วย', 'num']],
        h.map(r => `<tr><td class="nowrap">${fmtDate(r.date)}</td><td>${esc(r.supplier || '-')}</td><td class="mono small">${esc(r.docNo)}${r.poNo ? `<br>${esc(r.poNo)}` : ''}</td><td class="num">${fmt(r.qty)}</td><td class="num strong">${baht(r.unitCost)}</td></tr>`), 'ยังไม่มีประวัติราคา')}</div>`;
  } catch (e) { $('#drawer-body').innerHTML = empty(e.message); }
}
async function editBudgets() {
  let cur; try { cur = await api('getProSettings'); } catch (e) { return fail(e); }
  const cats = [...new Set([...S.categories, ...Object.keys(cur.budgets || {})])];
  const r = await Swal.fire({
    title: 'งบประมาณรายเดือนตามหมวด', width: 520,
    html: `<div class="swal-left form-grid"><p class="muted small">ระบบจะเตือนในหน้าต้นทุนเมื่อใช้เกิน 80% และเกินงบ · เว้นว่าง = ไม่ตั้งงบ</p>
      ${cats.map((c, i) => `<label class="field"><span>${esc(c)}</span><input class="input" type="number" min="0" step="any" data-cat="${i}" value="${(cur.budgets || {})[c] || ''}" placeholder="บาท/เดือน"></label>`).join('')}</div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก',
    preConfirm: () => { const b = {}; $$('[data-cat]', Swal.getHtmlContainer()).forEach(i => { if (num(i.value) > 0) b[cats[+i.dataset.cat]] = num(i.value); }); return b; },
  });
  if (!r.isConfirmed) return;
  try { okMsg(await api('saveProSettings', { budgets: r.value })) && loadCost(); } catch (e) { fail(e); }
}
function exportCost() {
  const c = CO.data; if (!c || c.denied) return;
  xlsx('รายงานต้นทุน', [
    ['สรุป', [['รายการ', 'มูลค่า (บาท)'], ['มูลค่าสต็อกคงเหลือ', c.valuation.total], [`ซื้อเข้า ${c.start} ถึง ${c.end}`, c.period.purchase], ['ต้นทุนที่ใช้ไป', c.period.use],
      ['ความสูญเสีย', c.period.loss], ['นับสต็อกเกิน', c.period.gain], ['ต้นทุนใช้ไป 12 เดือน', c.kpi.cogs365], ['อัตราหมุนเวียน (รอบ/ปี)', c.kpi.turnover]]],
    ['มูลค่าตามหมวด', [['หมวด', 'มูลค่า'], ...c.valuation.byCategory.map(x => [x.name, x.value])]],
    ['มูลค่าตามคลัง', [['คลัง', 'มูลค่า'], ...c.valuation.byWarehouse.map(x => [x.name, x.value])]],
    ['รายเดือน', [['เดือน', 'ซื้อเข้า', 'ใช้ไป', 'สูญเสีย'], ...c.period.months.map(m => [m.month, m.purchase, m.use, m.loss])]],
    ['ABC', [['กลุ่ม', 'บาร์โค้ด', 'สินค้า', 'มูลค่าใช้ 12 เดือน', 'สัดส่วน %', 'มูลค่าคงเหลือ'], ...c.abc.map(a => [a.cls, a.barcode, a.name, a.value, a.share, a.stockValue])]],
    ['ค้างสต็อก', [['บาร์โค้ด', 'สินค้า', 'ไม่เคลื่อนไหว (วัน)', 'คงเหลือ', 'มูลค่า'], ...c.dead.map(x => [x.barcode, x.name, x.idleDays, x.qty, x.value])]],
    ['ความสูญเสีย', [['วันที่', 'เอกสาร', 'สินค้า', 'Lot', 'คลัง', 'สาเหตุ', 'จำนวน', 'มูลค่า'], ...c.period.losses.map(x => [x.date, x.docNo, x.name, x.lot, x.warehouse, REASON_TH[x.reason] || x.reason, x.qty, x.value])]],
    ['งบประมาณ', [['หมวด', 'งบ/เดือน', 'ใช้ไป'], ...c.budget.map(b => [b.category, b.budget, b.used])]],
  ]);
}

// ---------------------------------------------------------------- 4) จัดซื้อ / ผู้จำหน่าย
const PO_ST = { Draft: ['ฉบับร่าง', 'muted'], Pending: ['รออนุมัติ', 'warn'], Approved: ['อนุมัติแล้ว', 'blue'], Rejected: ['ถูกตีกลับ', 'crit'], Ordered: ['สั่งซื้อแล้ว', 'blue'],
  Partial: ['รับบางส่วน', 'near'], Received: ['รับครบแล้ว', 'ok'], Closed: ['ปิดแล้ว', 'ok'], Cancelled: ['ยกเลิก', 'muted'] };
const poBadge = s => `<span class="badge pst-${(PO_ST[s] || ['', 'muted'])[1]}">${(PO_ST[s] || [s])[0]}</span>`;
const PU = { tab: 'po', status: '', list: null };
addPage('purchase', 'จัดซื้อ / ผู้จำหน่าย', 'ใบสั่งซื้อ (PO) · อนุมัติ · รับของตาม PO · ทะเบียนผู้จำหน่าย', renderPurchase);
async function renderPurchase({ params, changed }) {
  const el = pageEl('purchase');
  if (changed) {
    el.innerHTML = `<div class="list-head">${seg('pu-tabs', [['po', 'ใบสั่งซื้อ'], ['sup', 'ผู้จำหน่าย']], PU.tab)}
      <div class="row-gap" id="pu-actions"></div></div><div id="pu-body"></div>`;
    bindSeg('pu-tabs', v => { PU.tab = v; drawPurchase(); });
    if (params.get('po')) openPo(params.get('po'));
  }
  await loadPurchase();
}
async function loadPurchase() {
  try {
    const [list, sups] = await Promise.all([api('getPurchaseOrders'), api('getSuppliers')]);
    PU.list = list; PRO.suppliers = sups;
  } catch (e) { $('#pu-body').innerHTML = empty(e.message, 'exclamation-triangle'); return; }
  drawPurchase();
}
function drawPurchase() {
  const el = $('#pu-body'), act = $('#pu-actions'); if (!el) return;
  if (PU.tab === 'po') {
    act.innerHTML = can('Staff') ? `<button class="btn btn-ghost btn-sm" id="pu-fromro"><i class="bi bi-magic"></i> สร้างจากรายการต้องสั่งซื้อ</button>
      <button class="btn btn-primary btn-sm" id="pu-new"><i class="bi bi-plus-lg"></i> สร้างใบสั่งซื้อ</button>` : '';
    const L = PU.list || [], cnt = s => L.filter(p => p.status === s).length;
    const open = L.filter(p => ['Approved', 'Ordered', 'Partial'].includes(p.status));
    const rows = L.filter(p => !PU.status || (PU.status === 'open' ? ['Approved', 'Ordered', 'Partial'].includes(p.status) : p.status === PU.status));
    el.innerHTML = `<div class="kpis kpis-sm">
        ${kpi('k-warn', 'hourglass', 'รออนุมัติ', `${cnt('Pending')}<small>ใบ</small>`)}
        ${kpi('k-blue', 'truck', 'รอรับของ', `${open.length}<small>ใบ</small>`, open.some(p => p.total !== null) ? baht(open.reduce((s, p) => s + (p.total || 0), 0)) : '')}
        ${kpi('k-crit', 'alarm', 'เลยกำหนดรับ', `${L.filter(p => p.overdue).length}<small>ใบ</small>`)}
        ${kpi('k-beige', 'journal-check', 'รับครบเดือนนี้', `${L.filter(p => p.status === 'Received' && String(p.date).slice(0, 7) === isoDate().slice(0, 7)).length}<small>ใบ</small>`)}</div>
      <div class="chips" id="pu-st">${[['', 'ทั้งหมด'], ['Draft', 'ร่าง'], ['Pending', 'รออนุมัติ'], ['open', 'รอรับของ'], ['Received', 'รับครบ'], ['Cancelled', 'ยกเลิก']]
        .map(([v, t]) => `<button class="chip ${PU.status === v ? 'active' : ''}" data-v="${v}">${t}</button>`).join('')}</div>
      <div class="card p0">${table([['เลขที่'], ['วันที่'], ['ผู้จำหน่าย'], ['รายการ', 'num'], ['รับแล้ว', 'num'], ['ยอดรวม', 'num'], ['กำหนดรับ'], ['สถานะ']],
        rows.map(p => `<tr class="clickable" data-po="${esc(p.poNo)}"><td class="mono strong">${esc(p.poNo)}</td><td class="nowrap">${fmtDate(p.date)}</td><td>${esc(p.supplier || '-')}</td>
          <td class="num">${p.lines}</td><td class="num">${fmt(p.received)} / ${fmt(p.qty)}</td><td class="num">${p.total === null ? '-' : baht(p.total)}</td>
          <td class="nowrap ${p.overdue ? 'neg' : ''}">${p.expectedDate ? fmtDate(p.expectedDate) : '-'}${p.overdue ? ' <i class="bi bi-alarm"></i>' : ''}</td><td>${poBadge(p.status)}</td></tr>`), 'ยังไม่มีใบสั่งซื้อ')}</div>`;
    $$('#pu-st .chip').forEach(b => b.onclick = () => { PU.status = b.dataset.v; drawPurchase(); });
    $$('[data-po]', el).forEach(r => r.onclick = () => openPo(r.dataset.po));
    const nb = $('#pu-new'); if (nb) nb.onclick = () => editPo();
    const fr = $('#pu-fromro'); if (fr) fr.onclick = poFromReorder;
  } else {
    act.innerHTML = can('Staff') ? '<button class="btn btn-primary btn-sm" id="su-new"><i class="bi bi-plus-lg"></i> เพิ่มผู้จำหน่าย</button>' : '';
    el.innerHTML = `<div class="card p0">${table([['ชื่อ'], ['ผู้ติดต่อ'], ['โทร'], ['อีเมล'], ['เลขผู้เสียภาษี'], ['ส่งของ (วัน)', 'num'], ['ใบสั่งซื้อ', 'num'], ['']],
      PRO.suppliers.map(s => `<tr class="${s.active ? '' : 'muted'}"><td class="strong">${esc(s.name)}${s.active ? '' : ' <span class="pill">ปิดใช้งาน</span>'}</td><td>${esc(s.contact || '-')}</td>
        <td>${s.phone ? `<a href="tel:${esc(s.phone)}">${esc(s.phone)}</a>` : '-'}</td><td>${esc(s.email || '-')}</td><td class="mono">${esc(s.taxId || '-')}</td><td class="num">${s.leadDays || '-'}</td>
        <td class="num">${(PU.list || []).filter(p => p.supplier === s.name).length}</td>
        <td class="nowrap">${can('Staff') ? `<button class="btn btn-ghost btn-sm btn-icon" data-sedit="${esc(s.id)}"><i class="bi bi-pencil"></i></button>` : ''}
          ${can('Admin') ? `<button class="btn btn-ghost btn-sm btn-icon" data-sdel="${esc(s.id)}"><i class="bi bi-trash3"></i></button>` : ''}</td></tr>`), 'ยังไม่มีผู้จำหน่าย')}</div>`;
    const nb = $('#su-new'); if (nb) nb.onclick = () => editSupplier({});
    $$('[data-sedit]', el).forEach(b => b.onclick = () => editSupplier(PRO.suppliers.find(s => s.id === b.dataset.sedit)));
    $$('[data-sdel]', el).forEach(b => b.onclick = async () => {
      const s = PRO.suppliers.find(x => x.id === b.dataset.sdel);
      const c = await Swal.fire({ icon: 'warning', title: `ลบ ${s.name}?`, text: 'ถ้ามีใบสั่งซื้ออ้างอิง ระบบจะปิดการใช้งานแทนการลบ', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก' });
      if (c.isConfirmed) try { okMsg(await api('deleteSupplier', s.id)) && loadPurchase(); } catch (e) { fail(e); }
    });
  }
}
async function editSupplier(s) {
  const f = (id, label, v, type = 'text') => `<label class="field"><span>${label}</span><input class="input" id="${id}" type="${type}" value="${esc(v || '')}"></label>`;
  const r = await Swal.fire({
    title: s.id ? 'แก้ไขผู้จำหน่าย' : 'เพิ่มผู้จำหน่าย', width: 600,
    html: `<div class="swal-left form-grid g2">${f('su-name', 'ชื่อบริษัท/ร้าน *', s.name)}${f('su-contact', 'ผู้ติดต่อ', s.contact)}${f('su-phone', 'โทรศัพท์', s.phone, 'tel')}${f('su-email', 'อีเมล', s.email, 'email')}
      ${f('su-tax', 'เลขประจำตัวผู้เสียภาษี', s.taxId)}${f('su-lead', 'ระยะเวลาส่งของ (วัน)', s.leadDays || '', 'number')}</div>
      <div class="swal-left form-grid" style="margin-top:12px">${f('su-addr', 'ที่อยู่', s.address)}${f('su-note', 'หมายเหตุ', s.note)}
      ${s.id ? `<label class="check"><input type="checkbox" id="su-active" ${s.active !== false ? 'checked' : ''}> ใช้งานอยู่</label>` : ''}</div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', showLoaderOnConfirm: true,
    preConfirm: async () => {
      const d = { id: s.id, name: val('su-name'), contact: val('su-contact'), phone: val('su-phone'), email: val('su-email'), taxId: val('su-tax'), leadDays: val('su-lead'),
        address: val('su-addr'), note: val('su-note'), active: $('#su-active') ? $('#su-active').checked : true };
      try { const res = await api('saveSupplier', d); if (!res.success) return Swal.showValidationMessage(res.message); return res; } catch (e) { return Swal.showValidationMessage(e.message); }
    },
  });
  if (r.isConfirmed) { notify(r.value.message); loadPurchase(); }
}
const nameKey = s => String(s || '').trim().toLowerCase();
const barcodeByName = n => (S.products.find(p => nameKey(p.name) === nameKey(n)) || {}).barcode || '';
function poFromReorder() {
  const list = reorderList();
  if (!list.length) return notify('ไม่มีสินค้าที่ต่ำกว่าจุดสั่งซื้อ', 'info');
  editPo({ items: list.map(r => ({ barcode: r.barcode, name: r.name, qty: Math.max(1, Math.ceil(r.shortage + (r.safetyStock || 0))), unitCost: '' })), note: 'สร้างจากรายการสินค้าที่ต้องสั่งซื้อ' });
}
async function editPo(po = {}) {
  const lines = (po.items || []).map(i => ({ ...i }));
  const products = S.products;
  const sups = PRO.suppliers.filter(s => s.active || s.name === po.supplier);
  openDrawer(po.poNo ? `แก้ไข ${po.poNo}` : 'สร้างใบสั่งซื้อ', 'กรอกผู้จำหน่ายและรายการสินค้า แล้วบันทึกเป็นฉบับร่างหรือส่งขออนุมัติ', `
    <div class="form-grid g2">
      <label class="field"><span>ผู้จำหน่าย</span><select class="select" id="pe-sup"><option value="">— เลือก —</option>${sups.map(s => `<option ${s.name === po.supplier ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      <label class="field"><span>วันที่</span><input type="date" class="input" id="pe-date" value="${esc(po.date || isoDate())}"></label>
      <label class="field"><span>กำหนดรับของ</span><input type="date" class="input" id="pe-exp" value="${esc(po.expectedDate || '')}"></label>
      <label class="field"><span>หมายเหตุ</span><input class="input" id="pe-note" value="${esc(po.note || '')}"></label></div>
    <div class="card p0" style="margin-top:14px"><div class="card-head pad"><h3>รายการสินค้า</h3>
      <div class="row-gap"><input class="input input-sm" id="pe-add" list="pe-prods" placeholder="+ พิมพ์ชื่อสินค้าเพื่อเพิ่ม" style="width:240px"><datalist id="pe-prods">${[...new Set(products.map(p => String(p.name).trim()))].map(n => `<option value="${esc(n)}">`).join('')}</datalist></div></div>
      <div id="pe-lines"></div></div>
    <div class="form-error" id="pe-err"></div>
    <div class="row-gap" style="margin-top:14px;justify-content:flex-end">
      <button class="btn btn-ghost" id="pe-save"><i class="bi bi-save"></i> บันทึกฉบับร่าง</button>
      <button class="btn btn-primary" id="pe-submit"><i class="bi bi-send"></i> ${can('Manager') ? 'บันทึกและอนุมัติ' : 'บันทึกและส่งขออนุมัติ'}</button></div>`);
  const supCost = async bc => { if (!bc) return ''; try { const d = await api('getProductDetails', bc); return d.lastCost || d.defaultCost || ''; } catch (e) { return ''; } };
  const draw = () => {
    const tot = lines.reduce((s, l) => s + num(l.qty) * num(l.unitCost), 0);
    $('#pe-lines').innerHTML = lines.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>สินค้า</th><th class="num">จำนวน</th><th class="num">ราคา/หน่วย</th><th class="num">รวม</th><th></th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr><td class="prod-cell"><strong>${esc(l.name)}</strong></td>
        <td class="num"><input class="input input-sm" type="number" min="0" step="any" data-q="${i}" value="${esc(l.qty)}" style="width:90px"></td>
        <td class="num"><input class="input input-sm" type="number" min="0" step="any" data-c="${i}" value="${esc(l.unitCost)}" style="width:110px"></td>
        <td class="num strong" data-t="${i}">${baht(num(l.qty) * num(l.unitCost))}</td><td><button class="btn btn-ghost btn-sm btn-icon" data-rm="${i}"><i class="bi bi-x-lg"></i></button></td></tr>`).join('')}
      <tr><td colspan="3" class="num"><b>รวม ${lines.length} รายการ</b></td><td class="num"><b id="pe-total">${baht(tot)}</b></td><td></td></tr></tbody></table></div>` : empty('ยังไม่มีรายการ — พิมพ์ชื่อสินค้าในช่องด้านบน', 'cart-plus');
    const upd = () => { $$('[data-t]').forEach(td => { const l = lines[+td.dataset.t]; td.textContent = baht(num(l.qty) * num(l.unitCost)); }); const t = $('#pe-total'); if (t) t.textContent = baht(lines.reduce((s, l) => s + num(l.qty) * num(l.unitCost), 0)); };
    $$('[data-q]').forEach(i => i.oninput = () => { lines[+i.dataset.q].qty = i.value; upd(); });
    $$('[data-c]').forEach(i => i.oninput = () => { lines[+i.dataset.c].unitCost = i.value; upd(); });
    $$('[data-rm]').forEach(b => b.onclick = () => { lines.splice(+b.dataset.rm, 1); draw(); });
  };
  $('#pe-add').addEventListener('change', async e => {
    const q = e.target.value.trim(); e.target.value = '';
    const p = products.find(x => x.barcode === q) || products.find(x => x.name.toLowerCase() === q.toLowerCase()) || products.find(x => x.name.toLowerCase().includes(q.toLowerCase()));
    if (!p) return notify('ไม่พบสินค้านี้ — เพิ่มสินค้าใหม่ได้จากหน้ารับเข้า', 'warning');
    if (lines.some(l => nameKey(l.name) === nameKey(p.name))) return notify('มีสินค้านี้ในรายการแล้ว', 'info');
    lines.push({ barcode: p.barcode, name: p.name, qty: 1, unitCost: await supCost(p.barcode) }); draw();
  });
  // เติมราคาล่าสุดให้รายการที่ยังไม่มีราคา (เช่น สร้างจากรายการต้องสั่งซื้อ)
  Promise.all(lines.map(async l => { if (l.unitCost === '' || l.unitCost === undefined) l.unitCost = await supCost(l.barcode); })).then(draw);
  draw();
  const save = async submit => {
    const d = { poNo: po.poNo, supplier: val('pe-sup'), date: val('pe-date'), expectedDate: val('pe-exp'), note: val('pe-note'),
      items: lines.map(l => ({ barcode: l.barcode, name: l.name, qty: num(l.qty), unitCost: num(l.unitCost) })) };
    if (!d.supplier) { $('#pe-err').textContent = 'กรุณาเลือกผู้จำหน่าย'; return; }
    loading('กำลังบันทึก...');
    try {
      const r = await api('savePurchaseOrder', d);
      if (!r.success) return Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: r.message });
      if (submit) {
        const next = can('Manager') ? 'Approved' : feat('approval') ? 'Pending' : null;
        if (next) { const s = await api('setPoStatus', r.poNo, next); if (!s.success) notify(s.message, 'warning'); }
        else notify('บันทึกแล้ว — รอผู้ดูแลอนุมัติ', 'info');
      }
      Swal.close(); notify(r.message);
      await loadPurchase(); openPo(r.poNo);
    } catch (e) { fail(e); }
  };
  $('#pe-save').onclick = () => save(false);
  $('#pe-submit').onclick = () => save(true);
}
async function openPo(poNo) {
  openDrawer(poNo, '', '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลด</div>');
  let p;
  try { p = await api('getPurchaseOrder', poNo); } catch (e) { $('#drawer-body').innerHTML = empty(e.message); return; }
  if (!p) { $('#drawer-body').innerHTML = empty('ไม่พบใบสั่งซื้อนี้'); return; }
  const mine = p.user === S.session.username;
  const A = [];
  if (['Draft', 'Rejected'].includes(p.status) && can('Staff')) A.push(['edit', 'pencil', 'แก้ไข', 'ghost']);
  if (['Draft', 'Rejected'].includes(p.status) && can('Staff') && !can('Manager') && feat('approval')) A.push(['Pending', 'send', 'ส่งขออนุมัติ', 'primary']);
  if (['Draft', 'Pending'].includes(p.status) && can('Manager')) A.push(['Approved', 'check2-circle', 'อนุมัติ', 'primary']);
  if (p.status === 'Pending' && can('Manager')) A.push(['Rejected', 'x-circle', 'ตีกลับ', 'ghost']);
  if (p.status === 'Approved' && can('Staff')) A.push(['Ordered', 'telephone-outbound', 'บันทึกว่าสั่งซื้อแล้ว', 'ghost']);
  if (['Approved', 'Ordered', 'Partial'].includes(p.status) && can('Staff')) A.push(['receive', 'box-arrow-in-down', 'รับของตาม PO', 'primary']);
  if (['Ordered', 'Partial'].includes(p.status) && can('Manager')) A.push(['Closed', 'archive', 'ปิดใบสั่งซื้อ', 'ghost']);
  if (['Draft', 'Pending', 'Approved', 'Ordered', 'Rejected'].includes(p.status) && (can('Manager') || (mine && p.status === 'Draft'))) A.push(['Cancelled', 'trash3', 'ยกเลิก', 'danger-ghost']);
  A.push(['print', 'printer', 'พิมพ์ PDF', 'ghost']);
  if (!p.receipts.length && !p.items.some(i => i.received > 0) && (can('Manager') || (mine && p.status === 'Draft'))) A.push(['delete', 'trash3', 'ลบใบสั่งซื้อ', 'danger-ghost']);
  $('#drawer-title').textContent = `ใบสั่งซื้อ ${p.poNo}`;
  $('#drawer-sub').innerHTML = `${poBadge(p.status)} · ${esc(p.supplier || '-')} · สร้างโดย ${esc(p.user)} ${fmtTs(p.ts)}`;
  $('#drawer-body').innerHTML = `
    <div class="dl"><div><span>วันที่</span><b>${fmtDate(p.date)}</b></div><div><span>กำหนดรับ</span><b>${p.expectedDate ? fmtDate(p.expectedDate) : '-'}</b></div>
      <div><span>ยอดรวม</span><b>${p.total === null ? '-' : baht(p.total)}</b></div>${p.approvedBy ? `<div><span>${p.status === 'Rejected' ? 'ตีกลับโดย' : 'อนุมัติโดย'}</span><b>${esc(p.approvedBy)}</b></div>` : ''}</div>
    ${p.note ? `<p class="hint"><i class="bi bi-chat-left-text"></i> ${esc(p.note)}</p>` : ''}
    <div class="card p0">${table([['สินค้า'], ['สั่ง', 'num'], ['รับแล้ว', 'num'], ['ราคา/หน่วย', 'num'], ['รวม', 'num']],
      p.items.map(i => `<tr><td class="prod-cell"><strong>${esc(i.name)}</strong></td><td class="num">${fmt(i.qty)}</td>
        <td class="num ${i.received >= i.qty ? 'ok-t' : i.received ? 'warn-t' : ''}">${fmt(i.received)}</td><td class="num">${i.unitCost === null ? '-' : baht(i.unitCost)}</td><td class="num strong">${i.unitCost === null ? '-' : baht(i.qty * i.unitCost)}</td></tr>`))}</div>
    ${p.receipts.length ? `<div class="card p0"><div class="card-head pad"><h3>การรับของ</h3></div>${table([['เอกสาร'], ['วันที่'], ['จำนวน', 'num']],
      p.receipts.map(r => `<tr class="clickable" data-doc="${esc(r.docNo)}"><td class="mono">${esc(r.docNo)}</td><td>${fmtDate(r.date)}</td><td class="num">${fmt(r.qty)}</td></tr>`))}</div>` : ''}
    ${p.supplierInfo ? `<p class="hint"><i class="bi bi-building"></i> ${esc(p.supplierInfo.name)}${p.supplierInfo.contact ? ' · ' + esc(p.supplierInfo.contact) : ''}${p.supplierInfo.phone ? ' · ' + esc(p.supplierInfo.phone) : ''}</p>` : ''}
    <div class="row-gap" style="margin-top:14px;flex-wrap:wrap">${A.map(([k, ic, t, c]) => `<button class="btn btn-${c}" data-act="${k}"><i class="bi bi-${ic}"></i> ${t}</button>`).join('')}</div>`;
  $$('[data-doc]').forEach(r => r.onclick = () => openDocument(r.dataset.doc));
  $$('[data-act]').forEach(b => b.onclick = async () => {
    const k = b.dataset.act;
    if (k === 'edit') return editPo(p);
    if (k === 'print') return printPo(p);
    if (k === 'receive') return receivePo(p);
    if (k === 'delete') {
      const c = await Swal.fire({ icon: 'warning', title: `ลบใบสั่งซื้อ ${p.poNo}?`, text: 'ลบถาวร กู้คืนไม่ได้ (ถ้าต้องการเก็บประวัติ ให้ใช้ "ยกเลิก" แทน)', showCancelButton: true, confirmButtonText: 'ลบถาวร', cancelButtonText: 'ไม่ลบ', confirmButtonColor: '#a53c33' });
      if (!c.isConfirmed) return;
      try { if (okMsg(await api('deletePurchaseOrder', p.poNo))) { closeDrawer(); await loadPurchase(); } } catch (e) { fail(e); }
      return;
    }
    let note = '';
    if (k === 'Rejected' || k === 'Cancelled') {
      const c = await Swal.fire({ title: k === 'Rejected' ? 'ตีกลับใบสั่งซื้อ' : 'ยกเลิกใบสั่งซื้อ?', input: 'text', inputPlaceholder: 'เหตุผล (ไม่บังคับ)', showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ไม่' });
      if (!c.isConfirmed) return; note = c.value || '';
    }
    try { if (okMsg(await api('setPoStatus', p.poNo, k, note))) { await loadPurchase(); openPo(p.poNo); refreshApprovalCount(); } } catch (e) { fail(e); }
  });
}
async function receivePo(p) {
  const left = p.items.map(i => ({ ...i, left: Math.max(0, Math.round((i.qty - i.received) * 100) / 100) })).filter(i => i.left > 0);
  const lines = left.length ? left : p.items.map(i => ({ ...i, left: 0 }));
  const catOf = bc => (S.inventory.find(i => i.barcode === bc) || S.depleted && S.depleted.find(i => i.barcode === bc) || {}).category || '';
  const whOpts = sel => '<option value="">อัตโนมัติ (ตามสินค้า)</option>' + S.warehouses.map(w => `<option ${w === sel ? 'selected' : ''}>${esc(w)}</option>`).join('');
  const r = await Swal.fire({
    title: `รับของตาม ${p.poNo}`, width: 980,
    html: `<p class="swal-left muted small">กรอก Lot และวันหมดอายุของแต่ละรายการ · จำนวนเริ่มต้น = ยอดที่ยังค้างรับ · ใส่ 0 = ยังไม่รับรายการนั้น</p>
      <div class="swal-left form-grid g2" style="margin-bottom:10px"><label class="field"><span>วันที่รับ</span><input type="date" class="input" id="rv-date" value="${isoDate()}"></label>
        <label class="field"><span>คลังที่รับเข้า</span><select class="select" id="rv-wh">${whOpts(MV.warehouse.IN)}</select></label></div>
      <div class="swal-summary"><table class="tbl"><thead><tr><th>สินค้า</th><th>Lot *</th><th>วันหมดอายุ *</th><th class="num">จำนวน</th><th class="num">ราคา/หน่วย</th></tr></thead><tbody>
      ${lines.map((i, n) => `<tr><td class="prod-cell"><strong>${esc(i.name)}</strong><small>ค้างรับ ${fmt(i.left)}</small></td>
        <td><input class="input input-sm mono" data-lot="${n}" style="width:110px"></td><td><input type="date" class="input input-sm" data-exp="${n}"></td>
        <td class="num"><input type="number" class="input input-sm" min="0" step="any" data-qty="${n}" value="${i.left}" style="width:80px"></td>
        <td class="num"><input type="number" class="input input-sm" min="0" step="any" data-cost="${n}" value="${i.unitCost === null ? '' : i.unitCost}" style="width:90px"></td></tr>`).join('')}</tbody></table></div>`,
    showCancelButton: true, confirmButtonText: '<i class="bi bi-check2"></i> บันทึกรับเข้า', cancelButtonText: 'ยกเลิก', showLoaderOnConfirm: true,
    preConfirm: async () => {
      const wh = val('rv-wh'), items = [];
      for (let n = 0; n < lines.length; n++) {
        const q = num($(`[data-qty="${n}"]`).value); if (!(q > 0)) continue;
        const lot = $(`[data-lot="${n}"]`).value.trim(), exp = $(`[data-exp="${n}"]`).value, cost = $(`[data-cost="${n}"]`).value;
        if (!lot || !exp) return Swal.showValidationMessage(`${lines[n].name}: กรุณากรอก Lot และวันหมดอายุ`);
        const bc = lines[n].barcode || barcodeByName(lines[n].name);
        if (!bc) return Swal.showValidationMessage(`ไม่พบสินค้าชื่อ "${lines[n].name}" ในระบบ — ตรวจชื่อสินค้าให้ตรงกับที่มีอยู่`);
        items.push({ poItemId: lines[n].id, barcode: bc, productName: lines[n].name, lotNo: lot, expDate: exp, qty: q, warehouse: wh, category: catOf(bc), ...(cost !== '' ? { unitCost: num(cost) } : {}) });
      }
      if (!items.length) return Swal.showValidationMessage('ยังไม่มีรายการที่รับ');
      try { const res = await api('saveBatch', { type: 'IN', date: val('rv-date'), poNo: p.poNo, supplier: p.supplier, note: `รับของตาม ${p.poNo}`, items }); if (!res.success) return Swal.showValidationMessage(res.message); return res; }
      catch (e) { return Swal.showValidationMessage(e.message); }
    },
  });
  if (!r.isConfirmed) return;
  notify(`รับของแล้ว — เอกสาร ${r.value.docNo}`, 'success');
  await loadAll(true); await loadPurchase(); openPo(p.poNo);
}
function printPo(p) {
  const co = p.company || {}, s = p.supplierInfo || { name: p.supplier };
  const cell = 'font-size:11px;padding:6px 8px;border:1px solid #e6e0d5';
  const html = pdfHeader('ใบสั่งซื้อ (Purchase Order)', `เลขที่ ${p.poNo}`) + `
    <div style="display:flex;gap:18px;font-size:11px;margin-bottom:12px">
      <div style="flex:1;border:1px solid #e6e0d5;border-radius:6px;padding:8px 10px"><b>ผู้สั่งซื้อ</b><br>${esc(co.name || '-')}<br>${esc(co.address || '')}${co.taxId ? `<br>เลขผู้เสียภาษี ${esc(co.taxId)}` : ''}${co.phone ? `<br>โทร ${esc(co.phone)}` : ''}</div>
      <div style="flex:1;border:1px solid #e6e0d5;border-radius:6px;padding:8px 10px"><b>ผู้จำหน่าย</b><br>${esc(s.name || '-')}<br>${esc(s.address || '')}${s.taxId ? `<br>เลขผู้เสียภาษี ${esc(s.taxId)}` : ''}${s.phone ? `<br>โทร ${esc(s.phone)}` : ''}${s.contact ? `<br>ผู้ติดต่อ ${esc(s.contact)}` : ''}</div>
      <div style="width:170px;border:1px solid #e6e0d5;border-radius:6px;padding:8px 10px"><b>วันที่</b> ${fmtDate(p.date)}<br><b>กำหนดส่ง</b> ${p.expectedDate ? fmtDate(p.expectedDate) : '-'}<br><b>สถานะ</b> ${(PO_ST[p.status] || [p.status])[0]}</div></div>
    <table style="width:100%;border-collapse:collapse"><thead><tr>${['#', 'รายการ', 'จำนวน', 'ราคา/หน่วย', 'จำนวนเงิน'].map((c, i) => `<th style="${cell};background:#ece4d6;text-align:${i >= 2 ? 'right' : 'left'}">${c}</th>`).join('')}</tr></thead><tbody>
      ${p.items.map((i, n) => `<tr><td style="${cell}">${n + 1}</td><td style="${cell}"><b>${esc(i.name)}</b></td><td style="${cell};text-align:right">${fmt(i.qty)}</td>
        <td style="${cell};text-align:right">${i.unitCost === null ? '-' : fmt(i.unitCost)}</td><td style="${cell};text-align:right">${i.unitCost === null ? '-' : fmt(i.qty * i.unitCost)}</td></tr>`).join('')}
      <tr><td colspan="4" style="${cell};text-align:right;background:#faf8f4"><b>รวมทั้งสิ้น</b></td><td style="${cell};text-align:right;background:#faf8f4"><b>${p.total === null ? '-' : fmt(p.total)}</b></td></tr></tbody></table>
    ${p.note ? `<div style="font-size:11px;margin-top:10px"><b>หมายเหตุ:</b> ${esc(p.note)}</div>` : ''}
    <div style="display:flex;justify-content:space-around;margin-top:60px;font-size:11px;text-align:center">
      ${['ผู้จัดทำ', 'ผู้อนุมัติ', 'ผู้รับใบสั่งซื้อ (ผู้จำหน่าย)'].map(x => `<div><div style="border-bottom:1px dotted #464b53;width:170px;height:28px"></div><div style="margin-top:6px">${x}</div><div style="color:#858a92;margin-top:2px">วันที่ ____/____/______</div></div>`).join('')}</div>`;
  renderPdf(html, p.poNo, 'portrait');
}
// ปุ่มสร้างใบสั่งซื้อบนหน้าสินค้าที่ต้องสั่งซื้อ
const _renderReorder = window.renderReorder;
window.renderReorder = function () {
  _renderReorder.apply(this, arguments);
  PAGES.reorder.render = window.renderReorder;
  const head = $('#page-reorder .list-head'); if (!head || $('#ro-po') || !feat('po') || !can('Staff')) return;
  const b = document.createElement('button'); b.className = 'btn btn-primary btn-sm'; b.id = 'ro-po'; b.innerHTML = '<i class="bi bi-truck"></i> สร้างใบสั่งซื้อ (PO)';
  b.onclick = async () => { location.hash = '#/purchase'; setTimeout(poFromReorder, 400); };
  head.appendChild(b);
};
PAGES.reorder.render = window.renderReorder;

// ---------------------------------------------------------------- 5) โอนย้ายระหว่างคลัง
const TR = { from: '', to: '', qty: {}, q: '' };
addPage('transfer', 'โอนย้ายคลัง', 'ย้ายสินค้าระหว่างคลัง/สาขา — ต้นทุนติดไปกับ Lot', renderTransfer, 'Staff');
function renderTransfer({ changed }) {
  const el = pageEl('transfer');
  if (changed || !$('#tr-from')) {
    if (!TR.from) TR.from = S.warehouses[0] || '';
    el.innerHTML = `<div class="card"><div class="filters">
        <label class="field"><span>จากคลัง</span><select class="select" id="tr-from"></select></label>
        <div class="field" style="min-width:auto;align-self:center;padding-top:20px"><i class="bi bi-arrow-right" style="font-size:1.3rem"></i></div>
        <label class="field"><span>ไปคลัง</span><input class="input" id="tr-to" list="tr-whs" placeholder="เลือกหรือพิมพ์ชื่อคลังใหม่"><datalist id="tr-whs"></datalist></label>
        <label class="field"><span>วันที่</span><input type="date" class="input" id="tr-date" value="${isoDate()}" max="${isoDate()}"></label>
        <label class="field grow"><span>หมายเหตุ</span><input class="input" id="tr-note" placeholder="เช่น ส่งไปสาขา 2"></label></div></div>
      <div class="list-head"><input class="input" id="tr-q" placeholder="ค้นหาสินค้า / Lot ในคลังต้นทาง" style="max-width:300px">
        <div class="row-gap"><span class="muted" id="tr-sum"></span><button class="btn btn-primary" id="tr-save" disabled><i class="bi bi-arrow-left-right"></i> บันทึกการโอน</button></div></div>
      <div class="card p0" id="tr-table"></div>`;
    $('#tr-from').onchange = e => { TR.from = e.target.value; TR.qty = {}; drawTransfer(); };
    $('#tr-to').oninput = e => { TR.to = e.target.value.trim(); updTr(); };
    $('#tr-q').oninput = debounce(e => { TR.q = e.target.value.trim().toLowerCase(); drawTransfer(); }, 150);
    $('#tr-save').onclick = saveTransferNow;
  }
  $('#tr-from').innerHTML = S.warehouses.map(w => `<option ${w === TR.from ? 'selected' : ''}>${esc(w)}</option>`).join('');
  $('#tr-whs').innerHTML = S.warehouses.filter(w => w !== TR.from).map(w => `<option value="${esc(w)}">`).join('');
  drawTransfer();
}
const trKey = i => `${i.barcode}|${i.lot}`;
function drawTransfer() {
  const lots = S.inventory.filter(i => i.warehouse === TR.from && i.qty > 0 && (!TR.q || i.name.toLowerCase().includes(TR.q) || i.barcode.toLowerCase().includes(TR.q) || i.lot.toLowerCase().includes(TR.q)))
    .sort((a, b) => a.name.localeCompare(b.name, 'th') || String(a.exp).localeCompare(String(b.exp)));
  $('#tr-table').innerHTML = table([['สินค้า'], ['Lot'], ['วันหมดอายุ'], ['คงเหลือ', 'num'], ['จำนวนที่โอน', 'num']],
    lots.map(i => `<tr><td class="prod-cell"><strong>${esc(i.name)}</strong><small class="mono">${esc(i.barcode)}</small></td><td class="mono">${esc(i.lot)}</td><td class="nowrap">${fmtDate(i.exp)} ${countdown(i.days, i.status)}</td>
      <td class="num">${fmt(i.qty)}</td><td class="num"><div class="row-gap" style="justify-content:flex-end"><input class="input input-sm" type="number" min="0" max="${i.qty}" step="any" data-tk="${esc(trKey(i))}" data-max="${i.qty}" value="${esc(TR.qty[trKey(i)] || '')}" style="width:90px">
        <button class="btn btn-ghost btn-sm" data-all="${esc(trKey(i))}" title="โอนทั้งหมด">ทั้งหมด</button></div></td></tr>`), TR.from ? 'ไม่มีสินค้าคงเหลือในคลังนี้' : 'เลือกคลังต้นทาง');
  $$('[data-tk]').forEach(inp => inp.oninput = () => { let v = num(inp.value); if (v > +inp.dataset.max) { v = +inp.dataset.max; inp.value = v; } TR.qty[inp.dataset.tk] = v || ''; updTr(); });
  $$('[data-all]').forEach(b => b.onclick = () => { const inp = $(`[data-tk="${CSS.escape(b.dataset.all)}"]`); inp.value = inp.dataset.max; inp.oninput(); });
  updTr();
}
function updTr() {
  const n = Object.values(TR.qty).filter(v => num(v) > 0).length;
  $('#tr-sum').textContent = n ? `${n} รายการ` : '';
  $('#tr-save').disabled = !n || !TR.to || TR.to === TR.from;
}
async function saveTransferNow() {
  const items = Object.entries(TR.qty).filter(([, v]) => num(v) > 0).map(([k, v]) => { const [barcode, lotNo] = k.split('|'); return { barcode, lotNo, qty: num(v) }; });
  const c = await Swal.fire({ title: 'ยืนยันการโอนย้าย', html: `<b>${esc(TR.from)}</b> <i class="bi bi-arrow-right"></i> <b>${esc(TR.to)}</b><br>${items.length} รายการ`, showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก' });
  if (!c.isConfirmed) return;
  loading('กำลังบันทึก...');
  try {
    const r = await api('saveTransfer', { from: TR.from, to: TR.to, date: val('tr-date'), note: val('tr-note'), items });
    if (!r.success) return Swal.fire({ icon: 'error', title: 'โอนไม่สำเร็จ', text: r.message });
    TR.qty = {};
    await loadAll(true);
    renderTransfer({ changed: false });
    const d = await Swal.fire({ icon: 'success', title: 'โอนย้ายเรียบร้อย', html: `เลขที่เอกสาร <b class="mono">${esc(r.docNo)}</b>`, showDenyButton: true, confirmButtonText: 'ตกลง', denyButtonText: '<i class="bi bi-printer"></i> พิมพ์ใบโอน', customClass: { denyButton: 'swal-deny-dark' } });
    if (d.isDenied) { const doc = await api('getDocument', r.docNo); if (doc) printDocSlip(doc); }
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- 6) คำขออนุมัติ
// ---------------------------------------------------------------- รายการสินค้า (นับตามชื่อ) + แก้ชื่อ/รวมชื่อที่พิมพ์ผิด
addPage('products', 'รายการสินค้า', 'สินค้าทั้งหมด — ชื่อเดียวกันนับเป็น 1 รายการ (รวมทุกบาร์โค้ด/ทุก Lot) · แก้ชื่อที่พิมพ์ผิดได้', renderProducts);
const PL = { q: '', dupOnly: false };
const normName = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function productGroups() {
  const G = new Map();
  const g = n => { const k = normName(n); if (!G.has(k)) G.set(k, { key: k, name: String(n).trim(), names: new Set(), codes: new Map(), qty: 0, lots: 0, cats: new Set() }); return G.get(k); };
  for (const p of S.products) { const x = g(p.name); x.names.add(p.name); if (!x.codes.has(p.barcode)) x.codes.set(p.barcode, 0); }
  for (const i of [...S.inventory, ...(S.depleted || [])]) {
    const x = g(i.name); x.names.add(i.name); x.codes.set(i.barcode, (x.codes.get(i.barcode) || 0) + (i.qty > 0 ? i.qty : 0));
    if (i.qty > 0) { x.qty += i.qty; x.lots++; } if (i.category) x.cats.add(i.category);
  }
  const rp = new Map((S.reorderPoints || []).map(r => [normName(r.name), r.reorderPoint]));
  const list = [...G.values()].map(x => ({ ...x, qty: Math.round(x.qty * 100) / 100, rop: rp.get(x.key) || 0, codes: [...x.codes].map(([barcode, qty]) => ({ barcode, qty: Math.round(qty * 100) / 100 })) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
  // ชื่อคล้ายกัน (น่าจะพิมพ์ผิด): ต่างกันไม่เกิน 2 ตัวอักษร หรือเหมือนกันเมื่อตัดช่องว่าง/เครื่องหมายออก
  const strip = s => s.replace(/[^\p{L}\p{N}]/gu, '');
  for (const a of list) a.similar = list.filter(b => b !== a && (strip(a.key) === strip(b.key) || (a.key.length >= 5 && lev(a.key, b.key) <= 2))).map(b => b.name);
  return list;
}
function renderProducts({ changed }) {
  const el = pageEl('products');
  if (changed || !$('#pl-body')) {
    el.innerHTML = `<div class="list-head"><input class="input" id="pl-q" placeholder="ค้นหาชื่อสินค้า / บาร์โค้ด" value="${esc(PL.q)}" style="max-width:320px">
      <label class="check"><input type="checkbox" id="pl-dup" ${PL.dupOnly ? 'checked' : ''}> แสดงเฉพาะชื่อที่คล้ายกัน (อาจพิมพ์ผิด)</label></div><div id="pl-sum" class="muted small" style="margin-bottom:8px"></div><div class="card p0" id="pl-body"></div>`;
    $('#pl-q').addEventListener('input', debounce(() => { PL.q = val('pl-q'); drawProducts(); }, 150));
    $('#pl-dup').onchange = e => { PL.dupOnly = e.target.checked; drawProducts(); };
  }
  drawProducts();
}
function drawProducts() {
  const all = productGroups(), q = normName(PL.q);
  const rows = all.filter(x => (!PL.dupOnly || x.similar.length) && (!q || x.key.includes(q) || x.codes.some(c => c.barcode.toLowerCase().includes(q))));
  const dups = all.filter(x => x.similar.length).length;
  const known = new Set(all.map(x => x.key));
  const orphans = (S.reorderPoints || []).filter(r => !known.has(normName(r.name))).map(r => r.name);
  $('#pl-sum').innerHTML = `${all.length} รายการ (ตามชื่อ) · ${S.products.length} บาร์โค้ด${dups ? ` · <span class="warn-t"><i class="bi bi-exclamation-triangle"></i> ${dups} ชื่อที่คล้ายกัน อาจเป็นสินค้าเดียวกัน</span>` : ''}
    ${orphans.length ? `<div class="hint" style="margin-top:8px"><i class="bi bi-info-circle"></i> มีจุดสั่งซื้อที่ตั้งไว้กับชื่อที่ไม่มีสินค้าแล้ว ${orphans.length} รายการ: <b>${orphans.map(esc).join(', ')}</b>
      ${can('Manager') ? ` <button class="btn btn-ghost btn-sm" id="pl-clean"><i class="bi bi-trash3"></i> ลบออก</button>` : ''}</div>` : ''}`;
  const cb = $('#pl-clean');
  if (cb) cb.onclick = async () => {
    const c = await Swal.fire({ icon: 'warning', title: 'ลบจุดสั่งซื้อที่ไม่มีสินค้า?', html: orphans.map(esc).join('<br>'), showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก' });
    if (!c.isConfirmed) return;
    try { if (okMsg(await api('cleanOrphanSettings'))) { await loadAll(); renderProducts({ changed: false }); } } catch (e) { fail(e); }
  };
  $('#pl-body').innerHTML = table([['ชื่อสินค้า'], ['หมวด'], ['บาร์โค้ด', 'num'], ['Lot ที่มีของ', 'num'], ['คงเหลือรวม', 'num'], ['จุดสั่งซื้อ', 'num'], ['']],
    rows.map(x => `<tr><td class="prod-cell"><strong>${esc(x.name)}</strong>${x.names.size > 1 ? `<small class="muted">สะกดต่างกัน ${x.names.size} แบบ: ${[...x.names].map(esc).join(' / ')}</small>` : ''}
        ${x.similar.length ? `<small class="warn-t"><i class="bi bi-exclamation-triangle"></i> คล้ายกับ: ${x.similar.map(esc).join(', ')}</small>` : ''}</td>
      <td>${esc([...x.cats].join(', ') || '-')}</td><td class="num"><button class="link" data-codes="${esc(x.key)}">${x.codes.length}</button></td><td class="num">${x.lots}</td>
      <td class="num strong">${fmt(x.qty)}</td><td class="num">${x.rop ? fmt(x.rop) : '-'}</td>
      <td class="nowrap">${can('Manager') ? `<button class="btn btn-ghost btn-sm" data-ren="${esc(x.key)}"><i class="bi bi-pencil"></i> แก้ชื่อ</button>` : ''}</td></tr>`), 'ไม่พบสินค้า');
  const find = k => rows.find(x => x.key === k);
  $$('[data-codes]', $('#pl-body')).forEach(b => b.onclick = async () => {
    const x = find(b.dataset.codes);
    const c = await Swal.fire({ title: x.name, input: 'select', inputLabel: 'บาร์โค้ดของสินค้านี้ — เลือกเพื่อดู Stock Card',
      inputOptions: Object.fromEntries(x.codes.map(c => [c.barcode, `${c.barcode} (คงเหลือ ${fmt(c.qty)})`])), showCancelButton: true, confirmButtonText: 'ดู Stock Card', cancelButtonText: 'ปิด' });
    if (c.isConfirmed && c.value) openStockCard(c.value);
  });
  $$('[data-ren]', $('#pl-body')).forEach(b => b.onclick = () => renameProduct(find(b.dataset.ren), all));
}
async function renameProduct(x, all) {
  if (!x) return;
  const others = all.filter(o => o !== x).map(o => o.name);
  const r = await Swal.fire({
    title: 'แก้ชื่อสินค้า', width: 560,
    html: `<div class="swal-left form-grid"><p class="muted small" style="margin:0">ชื่อปัจจุบัน: <b>${esc(x.name)}</b> · ${x.codes.length} บาร์โค้ด</p>
      <label class="field"><span>ชื่อใหม่</span><input class="input" id="rn-name" list="rn-names" value="${esc(x.similar[0] || x.name)}"><datalist id="rn-names">${others.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        <small class="muted">ถ้าพิมพ์ชื่อที่มีอยู่แล้ว ระบบจะรวมเป็นสินค้าเดียวกัน</small></label>
      ${x.codes.length > 1 ? `<label class="field"><span>เปลี่ยนชื่อให้</span><select class="select" id="rn-bc"><option value="">ทุกบาร์โค้ด (${x.codes.length})</option>${x.codes.map(c => `<option value="${esc(c.barcode)}">เฉพาะ ${esc(c.barcode)}</option>`).join('')}</select></label>` : ''}
      <p class="hint small" style="margin:0"><i class="bi bi-info-circle"></i> ชื่อในเอกสารรับ/เบิก ใบสั่งซื้อ การตรวจนับ และจุดสั่งซื้อจะเปลี่ยนตามทั้งหมด</p></div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก',
    preConfirm: () => { const n = val('rn-name').trim(); if (!n) return Swal.showValidationMessage('กรุณากรอกชื่อ'); return { name: n, bc: $('#rn-bc') ? val('rn-bc') : '' }; },
  });
  if (!r.isConfirmed) return;
  const target = all.find(o => o !== x && normName(o.name) === normName(r.value.name));
  if (target) {
    const c = await Swal.fire({ icon: 'question', title: 'รวมสินค้า?', html: `<b>${esc(x.name)}</b> จะถูกรวมเข้ากับ <b>${esc(target.name)}</b><br>คงเหลือรวมหลังรวม ${fmt(x.qty + target.qty)}`,
      showCancelButton: true, confirmButtonText: 'รวมเป็นสินค้าเดียวกัน', cancelButtonText: 'ยกเลิก' });
    if (!c.isConfirmed) return;
  }
  loading('กำลังบันทึก...');
  try {
    const res = await api('renameProduct', x.name, r.value.name, r.value.bc);
    Swal.close();
    if (okMsg(res)) { await loadAll(); renderProducts({ changed: false }); }
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- รวมทุกส่วนงาน (บัญชีที่ทำได้มากกว่า 1 ส่วน)
addPage('sections', 'รวมทุกส่วนงาน', 'สรุปและค้นหาสินค้าจากทุกส่วนงานที่คุณดูแล', renderSections);
async function renderSections({ fromData, changed } = {}) {
  const el = pageEl('sections');
  if (mySections().length < 2) { el.innerHTML = empty('บัญชีนี้ทำงานส่วนเดียว'); return; }
  if (changed || !$('#sx-list', el)) el.innerHTML = empty('กำลังโหลด', 'hourglass');
  let L; try { L = await api('getSectionsOverview'); } catch (e) { el.innerHTML = empty(e.message); return; }
  const q0 = $('#sx-q', el) ? $('#sx-q', el).value : '';
  const go = (code, hash) => (code === curSection() ? (location.hash = hash) : switchSection(code, hash));
  const k = (s, cls, ic, t, n, unit, page) => `<button type="button" class="kpi ${n ? cls : ''}" data-go="${esc(s.code)}" data-h="${page}"><span class="kpi-label"><i class="bi bi-${ic}"></i> ${t}</span><span class="kpi-value">${fmt(n)}<small>${unit}</small></span></button>`;
  el.innerHTML = `${L.map(s => `<div class="card sx-card"><div class="card-head"><h3><i class="bi bi-layers"></i> ${esc(s.name)}</h3><button class="btn btn-ghost btn-sm" data-go="${esc(s.code)}" data-h="#/dashboard">เปิดส่วนงานนี้ <i class="bi bi-arrow-right"></i></button></div>
      <div class="kpis kpis-sm">${k(s, 'k-blue', 'box-seam', 'สินค้า', s.products, 'รายการ', '#/inventory')}${k(s, 'k-crit', 'x-octagon', 'หมดอายุแล้ว', s.expired, 'Lot', '#/alerts')}${k(s, 'k-warn', 'hourglass-split', 'ใกล้หมดอายุ (≤ 90 วัน)', s.critical + s.near, 'Lot', '#/alerts')}
        ${k(s, 'k-beige', 'cart3', 'ต้องสั่งซื้อ', s.low, 'รายการ', '#/reorder')}${can('Staff') ? k(s, 'k-warn', 'patch-check', 'รออนุมัติ', s.pending, 'รายการ', '#/approvals') : ''}${k(s, 'k-blue', 'arrow-left-right', 'เอกสารวันนี้', s.inToday + s.outToday, 'ใบ', '#/docs')}</div></div>`).join('')}
    <div class="card"><div class="card-head"><h3>ยอดคงเหลือทุกส่วนงาน</h3></div>
      <input class="input" id="sx-q" placeholder="ค้นหาชื่อสินค้าหรือบาร์โค้ด" value="${esc(q0)}" aria-label="ค้นหาสินค้าทุกส่วนงาน"><div id="sx-list" style="margin-top:12px"></div></div>`;
  $$('[data-go]', el).forEach(b => b.onclick = () => go(b.dataset.go, b.dataset.h));
  const all = L.flatMap(s => s.items.map(i => ({ ...i, sec: s })));
  const draw = () => {
    const q = $('#sx-q', el).value.trim().toLowerCase(), rows = all.filter(i => !q || (i.name + ' ' + i.barcode).toLowerCase().includes(q));
    $('#sx-list', el).innerHTML = table([['สินค้า'], ['ส่วนงาน'], ['หมดอายุเร็วสุด'], ['Lot', 'num'], ['คงเหลือ', 'num']], rows.slice(0, 300).map(i => `<tr><td class="prod-cell"><strong>${esc(i.name)}</strong><small class="mono">${esc(i.barcode)}</small></td>
      <td class="small">${esc(i.sec.name)}</td><td class="nowrap">${i.nearestExp ? fmtDate(i.nearestExp) : '-'}</td><td class="num">${i.lots}</td><td class="num qty-strong">${fmt(i.qty)}</td></tr>`), 'ไม่พบสินค้า') + (rows.length > 300 ? `<p class="muted small">แสดง 300 จาก ${fmt(rows.length)} รายการ — พิมพ์ค้นหาเพื่อกรอง</p>` : '');
  };
  $('#sx-q', el).addEventListener('input', debounce(draw, 150));
  draw();
}

// ---------------------------------------------------------------- คู่มือใช้งาน (แยกตามบทบาทและส่วนงาน · เนื้อหาใน guide.js โหลดเมื่อเปิดหน้านี้)
let guideJs = null, guideKey = '';
const loadGuide = () => guideJs || (guideJs = new Promise((ok, bad) => {
  const s = document.createElement('script'); s.src = 'assets/guide.js'; s.onload = () => ok(window.GUIDE);
  s.onerror = () => { guideJs = null; s.remove(); bad(new Error('โหลดคู่มือไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่')); }; document.head.appendChild(s);
}));
const GD = { role: '', sec: '' };
addPage('guide', 'คู่มือใช้งาน', 'วิธีใช้ตามบทบาทและส่วนงานของคุณ', renderGuide);
async function renderGuide() {
  const el = pageEl('guide'), secs = mySections(), who = S.session.username + '|' + S.session.role + '|' + secs;
  if (GD.who !== who) { GD.who = who; GD.role = S.session.role.toLowerCase(); GD.sec = secs.length > 1 ? 'both' : secs[0] || 'none'; guideKey = ''; }
  const key = [who, GD.role, GD.sec, secDefs().length].join('|');
  if (guideKey === key && $('.gd-t', el)) return;          // ข้อมูลสต็อกรีเฟรชแล้ว: ไม่วาดใหม่ เพื่อไม่ให้หัวข้อที่เปิดอ่านอยู่ปิดลง
  let G; try { G = await loadGuide(); } catch (e) { el.innerHTML = empty(e.message, 'wifi-off'); return; }
  guideKey = key;
  const g = G.build(GD.role, GD.sec), nm = c => esc(secName(c) || c), many = secs.length > 1;
  const li = a => a.map(x => `<li>${x}</li>`).join('');
  const seg = (id, label, opts, v) => `<div class="field"><span>${label}</span><div class="seg" id="${id}" role="group" aria-label="${label}">${opts.map(([c, t]) => `<button type="button" data-v="${c}"${c === v ? ' class="active" aria-pressed="true"' : ' aria-pressed="false"'}>${t}</button>`).join('')}</div></div>`;
  const info = { main: ['น้ำยา ชุดตรวจ และเวชภัณฑ์', 'IN-20261223-001'], condom: ['ถุงยางอนามัยทุกขนาด และสินค้าที่เกี่ยวข้อง', 'IN-CD-20261223-001'] };
  const show = GD.sec === 'both' ? secs : GD.sec === 'none' ? [] : [GD.sec];
  el.innerHTML = `<div class="card"><div class="card-head"><h3>คู่มือบัญชี ${g.name}</h3></div><p class="muted" style="margin:0">${g.w}</p>
      ${can('Manager') || many ? `<div class="gd-pick">${can('Manager') ? seg('gd-role', 'บทบาท', Object.entries(G.ROLES).filter(([, n]) => can(n)).reverse(), GD.role) : ''}${many ? seg('gd-sec', 'ส่วนที่จัดการ', [['both', 'ทั้ง 2 ส่วน'], ...secs.map(c => [c, nm(c)])], GD.sec) : ''}</div>` : ''}
      ${show.filter(c => info[c]).length ? `<div class="gd-secs">${show.filter(c => info[c]).map(c => `<div><b><i class="bi bi-layers"></i> ${nm(c)}</b><span>ใช้กับ: ${info[c][0]}</span><span>เลขที่เอกสาร เช่น <span class="mono">${info[c][1]}</span></span></div>`).join('')}</div>` : ''}</div>
    <div class="grid-2 gd-can"><div class="card"><h3><i class="bi bi-check-circle" style="color:var(--ok)"></i> ทำได้</h3><ul>${li(g.can)}</ul></div><div class="card"><h3><i class="bi bi-slash-circle" style="color:var(--crit)"></i> ${g.nt || 'ทำไม่ได้'}</h3><ul>${li(g.no)}</ul></div></div>
    <h3 class="sec-title">กดหัวข้อเพื่อดูวิธีทำ</h3>
    ${g.k.filter(t => !t.f || feat(t.f)).map(t => `<details class="card gd-t"><summary><i class="bi bi-${t.i}"></i><span>${t.t}</span><i class="bi bi-chevron-down"></i></summary><p class="gd-lead">${t.l}</p>
      <div class="gd-shots">${t.s.map(([img, st, cap]) => `<figure>${cap ? `<h4>${cap}</h4>` : ''}<img src="${g.img(img)}" width="780" height="1720" loading="lazy" alt="ภาพหน้าจอ ${t.t}"><ol>${st.map((x, i) => `<li><i>${i + 1}</i><span>${x}</span></li>`).join('')}</ol></figure>`).join('')}</div>${t.n ? `<p class="gd-note">${t.n}</p>` : ''}</details>`).join('')}
    <details class="card gd-t"><summary><i class="bi bi-question-circle"></i><span>ปัญหาที่พบบ่อย</span><i class="bi bi-chevron-down"></i></summary><dl class="gd-faq">${g.q.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></details>
    <p class="muted small">ภาพในคู่มือใช้ข้อมูลตัวอย่าง ไม่ใช่ยอดสต็อกจริง</p>`;
  for (const [id, k] of [['#gd-role', 'role'], ['#gd-sec', 'sec']]) $$(id + ' button', el).forEach(b => b.onclick = () => { GD[k] = b.dataset.v; renderGuide(); });
}

addPage('approvals', 'คำขออนุมัติ', 'การเบิกที่มีมูลค่าเกินวงเงิน และใบสั่งซื้อที่รออนุมัติ', renderApprovals, 'User');
// งานที่ผู้จัดการต้องดำเนินการ: รวมเรื่องที่รอการตัดสินใจไว้ที่เดียว
async function managerTodo(nReq, nPo) {
  let L = [];
  if (feat('po')) try { L = await api('getPurchaseOrders'); } catch (e) { L = []; }
  const toOrder = L.filter(p => p.status === 'Approved').length, overdue = L.filter(p => p.overdue).length;
  const low = reorderList().length, exp = S.inventory.filter(i => i.qty > 0 && i.days !== null && i.days <= 30 && !i.managedType).length;
  const T = [['k-warn', 'patch-check', 'คำขอเบิกรออนุมัติ', nReq, '#/approvals'], ['k-warn', 'cart-check', 'ใบสั่งซื้อรออนุมัติ', nPo, '#/purchase'],
    ['k-blue', 'telephone-outbound', 'อนุมัติแล้ว รอสั่งซื้อ', toOrder, '#/purchase'], ['k-crit', 'alarm', 'ใบสั่งซื้อเลยกำหนดรับ', overdue, '#/purchase'],
    ['k-beige', 'cart3', 'สินค้าต่ำกว่าจุดสั่งซื้อ', low, '#/reorder'], ['k-crit', 'hourglass-split', 'Lot หมดอายุใน 30 วัน (ยังไม่จัดการ)', exp, '#/alerts']];
  const total = T.reduce((s, t) => s + t[3], 0);
  return `<div class="card"><div class="card-head"><h3><i class="bi bi-list-check"></i> งานที่ผู้จัดการต้องดำเนินการ</h3><span class="badge pst-${total ? 'warn' : 'ok'}">${total ? total + ' เรื่อง' : 'ไม่มีงานค้าง'}</span></div>
    <div class="kpis kpis-sm">${T.map(([c, ic, t, n, href]) => `<a class="kpi ${n ? c : ''}" href="${href}"><span class="kpi-label"><i class="bi bi-${ic}"></i> ${t}</span><span class="kpi-val">${n}</span></a>`).join('')}</div></div>`;
}
const AP_ST = { pending: ['รออนุมัติ', 'warn'], approved: ['อนุมัติแล้ว', 'ok'], rejected: ['ไม่อนุมัติ', 'crit'], cancelled: ['ยกเลิก', 'muted'], processing: ['กำลังดำเนินการ', 'blue'] };
async function renderApprovals() {
  const el = pageEl('approvals');
  el.innerHTML = '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลด</div>';
  let a;
  try { a = await api('getApprovals'); } catch (e) { el.innerHTML = empty(e.message); return; }
  const pend = a.items.filter(i => i.status === 'pending'), done = a.items.filter(i => i.status !== 'pending');
  const lim = PRO.info ? PRO.info.approvalLimit : 0;
  const card = i => `<div class="card ap-card"><div class="card-head"><div><h3>${esc(i.title)}</h3><span class="muted small">${esc(i.userName)} · ${fmtTs(i.ts)}</span></div><b class="ap-amt">${baht(i.amount)}</b></div>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>สินค้า</th><th>Lot</th><th>คลัง</th><th class="num">จำนวน</th></tr></thead><tbody>
      ${(i.payload.items || []).map(x => `<tr><td>${esc(x.productName)}</td><td class="mono">${esc(x.lotNo)}</td><td>${esc(x.warehouse)}</td><td class="num">${fmt(x.qty)}</td></tr>`).join('')}</tbody></table></div>
    ${i.payload.note ? `<p class="hint"><i class="bi bi-chat-left-text"></i> ${esc(i.payload.note)}</p>` : ''}
    <div class="row-gap" style="margin-top:12px;justify-content:flex-end">${a.isAdmin ? `<button class="btn btn-ghost" data-rej="${i.id}"><i class="bi bi-x-circle"></i> ไม่อนุมัติ</button><button class="btn btn-primary" data-apr="${i.id}"><i class="bi bi-check2-circle"></i> อนุมัติและตัดสต็อก</button>`
      : `<button class="btn btn-danger-ghost" data-cancel="${i.id}">ยกเลิกคำขอ</button>`}</div></div>`;
  const todo = can('Manager') ? await managerTodo(pend.length, a.pendingPo.length) : '';
  el.innerHTML = `${todo}${lim ? `<p class="hint"><i class="bi bi-info-circle"></i> การเบิกของ Staff ที่มีมูลค่าเกิน <b>${baht(lim)}</b> ต่อเอกสาร ต้องให้ผู้จัดการหรือผู้ดูแลอนุมัติก่อนตัดสต็อก</p>`
      : `<p class="hint"><i class="bi bi-info-circle"></i> ยังไม่ได้ตั้งวงเงินอนุมัติการเบิก ${can('Manager') ? '— ตั้งได้ที่ <a href="#/business">ตั้งค่าธุรกิจ</a>' : ''}</p>`}
    <h3 class="sec-title">รอดำเนินการ (${pend.length + a.pendingPo.length})</h3>
    ${pend.map(card).join('')}
    ${a.pendingPo.length ? `<div class="card p0"><div class="card-head pad"><h3>ใบสั่งซื้อรออนุมัติ</h3></div>${table([['เลขที่'], ['วันที่'], ['ผู้จำหน่าย'], ['ผู้สร้าง']],
      a.pendingPo.map(p => `<tr class="clickable" data-po="${esc(p.poNo)}"><td class="mono strong">${esc(p.poNo)}</td><td>${fmtDate(p.date)}</td><td>${esc(p.supplier)}</td><td>${esc(p.user)}</td></tr>`))}</div>` : ''}
    ${!pend.length && !a.pendingPo.length ? empty('ไม่มีคำขอที่รอดำเนินการ', 'check2-all') : ''}
    <h3 class="sec-title">ประวัติ</h3>
    <div class="card p0">${table([['วันที่'], ['ผู้ขอ'], ['รายการ'], ['มูลค่า', 'num'], ['สถานะ'], ['ผลลัพธ์']],
      done.map(i => `<tr><td class="nowrap">${fmtTs(i.ts)}</td><td>${esc(i.userName)}</td><td>${esc(i.title)}${i.note ? `<br><small class="muted">${esc(i.note)}</small>` : ''}</td><td class="num">${baht(i.amount)}</td>
        <td><span class="badge pst-${(AP_ST[i.status] || ['', 'muted'])[1]}">${(AP_ST[i.status] || [i.status])[0]}</span></td><td>${i.ref ? `<a href="#" data-doc="${esc(i.ref)}" class="mono">${esc(i.ref)}</a>` : (i.decidedBy ? esc(i.decidedBy) : '-')}</td></tr>`), 'ยังไม่มีประวัติ')}</div>`;
  $$('[data-po]', el).forEach(r => r.onclick = () => openPo(r.dataset.po));
  $$('[data-doc]', el).forEach(r => r.onclick = e => { e.preventDefault(); openDocument(r.dataset.doc); });
  const decide = async (id, ok) => {
    const c = await Swal.fire({ title: ok ? 'อนุมัติคำขอเบิก?' : 'ไม่อนุมัติคำขอนี้?', input: 'text', inputPlaceholder: 'หมายเหตุถึงผู้ขอ (ไม่บังคับ)', showCancelButton: true, confirmButtonText: ok ? 'อนุมัติ' : 'ไม่อนุมัติ', cancelButtonText: 'กลับ' });
    if (!c.isConfirmed) return;
    loading('กำลังดำเนินการ...');
    try { const r = await api('decideApproval', id, ok, c.value || ''); Swal.close(); if (okMsg(r)) { if (ok) await loadAll(true); refreshApprovalCount(); renderApprovals(); } } catch (e) { fail(e); }
  };
  $$('[data-apr]', el).forEach(b => b.onclick = () => decide(b.dataset.apr, true));
  $$('[data-rej]', el).forEach(b => b.onclick = () => decide(b.dataset.rej, false));
  $$('[data-cancel]', el).forEach(b => b.onclick = async () => { try { okMsg(await api('cancelApproval', b.dataset.cancel)) && (refreshApprovalCount(), renderApprovals()); } catch (e) { fail(e); } });
}

// ---------------------------------------------------------------- 7) Audit log
addPage('audit', 'Audit log', 'บันทึกการกระทำทั้งหมดในระบบ — ใคร ทำอะไร เมื่อไหร่', renderAudit, 'Admin');
const AU = { data: null };
const AUDIT_EXTRA = { save_batch: 'บันทึกรับ/เบิก', transfer: 'โอนย้ายคลัง', save_po: 'บันทึกใบสั่งซื้อ', po_status: 'เปลี่ยนสถานะ PO', save_supplier: 'บันทึกผู้จำหน่าย', delete_supplier: 'ลบผู้จำหน่าย',
  approval_request: 'ส่งคำขออนุมัติ', approval_approve: 'อนุมัติคำขอ', approval_reject: 'ไม่อนุมัติคำขอ', product_info: 'แก้ไขข้อมูล/ราคาสินค้า', save_pro_settings: 'ตั้งค่าธุรกิจ' };
const auditTh = a => AUDIT_EXTRA[a] || (typeof AUDIT_TH !== 'undefined' && AUDIT_TH[a]) || (a.startsWith('vendor_') ? 'ผู้ขาย: ' + a.slice(7) : a);
async function renderAudit({ changed }) {
  const el = pageEl('audit');
  if (changed) {
    el.innerHTML = `<div class="card"><div class="filters">
      <label class="field"><span>ตั้งแต่</span><input type="date" class="input" id="au-start" value="${addDays(isoDate(), -30)}"></label>
      <label class="field"><span>ถึง</span><input type="date" class="input" id="au-end" value="${isoDate()}"></label>
      <label class="field"><span>ผู้ใช้</span><select class="select" id="au-user"><option value="">ทุกคน</option></select></label>
      <label class="field"><span>การกระทำ</span><select class="select" id="au-act"><option value="">ทั้งหมด</option></select></label>
      <label class="field grow"><span>ค้นหาในรายละเอียด</span><input class="input" id="au-q" placeholder="เช่น เลขเอกสาร ชื่อสินค้า"></label>
      <button class="btn btn-ghost" id="au-xlsx"><i class="bi bi-file-earmark-excel"></i> Excel</button></div></div>
      <div class="card p0" id="au-table"></div>`;
    ['au-start', 'au-end', 'au-user', 'au-act'].forEach(id => $('#' + id).addEventListener('change', loadAudit));
    $('#au-q').addEventListener('input', debounce(drawAudit, 150));
    $('#au-xlsx').onclick = () => AU.data && xlsx('audit_log', [['Audit', [['เวลา', 'ผู้ใช้', 'การกระทำ', 'รายละเอียด'], ...auditRows().map(r => [r.ts, r.user, auditTh(r.action), r.detail])]]]);
  }
  loadAudit();
}
async function loadAudit() {
  try { AU.data = await api('getAuditTrail', { start: val('au-start'), end: val('au-end'), user: val('au-user'), action: val('au-act'), limit: 1000 }); }
  catch (e) { $('#au-table').innerHTML = empty(e.message); return; }
  const fill = (id, list, lab) => { const s = $('#' + id), cur = s.value; s.innerHTML = `<option value="">${s.options[0].text}</option>` + list.map(x => `<option value="${esc(x)}" ${x === cur ? 'selected' : ''}>${esc(lab ? lab(x) : x)}</option>`).join(''); };
  fill('au-user', AU.data.users); fill('au-act', AU.data.actions, auditTh);
  drawAudit();
}
const auditRows = () => { const q = val('au-q').toLowerCase(); return (AU.data ? AU.data.rows : []).filter(r => !q || String(r.detail).toLowerCase().includes(q)); };
function auditDetail(s) {
  let d; try { d = JSON.parse(s); } catch (e) { return esc(s); }
  if (!d || typeof d !== 'object') return esc(String(d));
  return Object.entries(d).filter(([, v]) => v !== '' && v !== null && v !== undefined).slice(0, 8)
    .map(([k, v]) => `<span class="au-kv"><em>${esc(k)}</em> ${esc(typeof v === 'object' ? JSON.stringify(v).slice(0, 120) : v)}</span>`).join(' ');
}
function drawAudit() {
  const rows = auditRows();
  $('#au-table').innerHTML = table([['เวลา'], ['ผู้ใช้'], ['การกระทำ'], ['รายละเอียด']],
    rows.map(r => `<tr><td class="nowrap">${fmtTs(r.ts)}</td><td>${esc(r.user || '-')}</td><td class="nowrap"><span class="pill">${esc(auditTh(r.action))}</span></td><td class="small">${auditDetail(r.detail)}</td></tr>`), 'ไม่พบรายการ');
}

// ---------------------------------------------------------------- 8) ตั้งค่าธุรกิจ
addPage('business', 'ตั้งค่าธุรกิจ', 'ข้อมูลกิจการ · วงเงินอนุมัติ · สิทธิ์ดูต้นทุน · งบประมาณ · ของค้างสต็อก', renderBusiness, 'Manager');
// ธีมสีแอป (Admin ตั้ง · ทุกบัญชีในร้านเห็นเหมือนกัน)
// [key, ชื่อ, [พื้นหลัง, แถบเมนู, สีหลัก, สีรอง]]
const ACCENTS = [['pink', 'ชมพู-ฟ้า-ขาว (มินิมอล)', ['#fbf8fa', '#eef6fc', '#c04a7a', '#3a86bd']], ['pastel', 'พาสเทล ฟ้า-ขาว-ชมพู-ครีม-เหลืองอ่อน', ['#fffaf0', '#eaf5fd', '#3a83c2', '#d0608f', '#fff3c4']], ['blue', 'คลาสสิก น้ำเงิน-เบจ (เดิม)', ['#f4f1eb', '#17191c', '#2b5486', '#9c4a33']],
  ['teal', 'ฟ้าทะเล-ขาว', ['#f4f8fb', '#12324f', '#2f6fa8', '#d0743f']], ['green', 'มิ้นท์-ขาว', ['#f4f9f7', '#e6f3ed', '#2c8166', '#c2606a']],
  ['purple', 'ลาเวนเดอร์', ['#f8f6fc', '#2a2140', '#6a55b5', '#c45a8a']], ['peach', 'พีช-ครีม', ['#fdf7f2', '#fff1e7', '#c3653a', '#3f8486']],
  ['gold', 'เบจ-ทอง', ['#f6f1e7', '#2b241a', '#8a6420', '#9c4a33']], ['charcoal', 'ขาว-ดำ มินิมอล', ['#f5f5f4', '#ffffff', '#26272b', '#8a5a44']]];
function applyAccent(a) {
  if (!ACCENTS.some(x => x[0] === a)) a = 'blue';
  document.documentElement.dataset.accent = a;
  try { localStorage.setItem('stock_accent', a); } catch (e) {}
  if (typeof currentPage !== 'undefined' && currentPage === 'dashboard' && typeof renderChart === 'function') renderChart();
}
// ---------------------------------------------------------------- ตั้งค่าระบบ (หน้ารวม) + การแสดงผล
const SYS_DESC = { settings: 'อัตราการใช้ จุดสั่งซื้อ คลังและหมวดหมู่', business: 'ข้อมูลกิจการ วงเงินอนุมัติ สิทธิ์ดูต้นทุน งบประมาณ',
  alertsettings: 'อีเมลสรุปแจ้งเตือน ผู้รับ แจ้งเตือนบนมือถือ', users: 'สร้าง แก้ไข ลบบัญชีผู้ใช้ และบทบาท',
  appearance: 'ขนาดตัวอักษรของบัญชีคุณ และเซ็ตสีแอป', share: 'ลิงก์และคิวอาร์โค้ดสำหรับเปิดแอป', audit: 'ประวัติการใช้งานว่าใครทำอะไร เมื่อไร' };
addPage('system', 'ตั้งค่าระบบ', 'รวมการตั้งค่าทั้งหมดของระบบ', renderSystem);
function renderSystem() {
  const links = $$('#sb-sys a[data-page]').filter(a => !a.classList.contains('hidden'));
  pageEl('system').innerHTML = `<div class="sys-grid">${links.map(a => `<a class="sys-tile" href="#/${a.dataset.page}"><i class="${esc($('i', a).className)}"></i>
    <span><strong>${esc(a.textContent.trim())}</strong><small>${SYS_DESC[a.dataset.page] || ''}</small></span></a>`).join('')}</div>`;
}
addPage('appearance', 'การแสดงผล', 'ขนาดตัวอักษร · เซ็ตสีแอป', renderAppearance);
function renderAppearance() {
  const el = pageEl('appearance'), fs = +document.documentElement.dataset.fs || 3, cur = (PRO.info && PRO.info.accent) || 'blue';
  el.innerHTML = `<div class="card"><div class="card-head"><h3><i class="bi bi-fonts"></i> ขนาดตัวอักษร</h3><span class="muted small">ตั้งเฉพาะบัญชีของคุณ · ใช้ได้ทุกเครื่อง</span></div>
      <div class="accent-opts" id="ap-fs" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr))">${FS_LEVELS.map((t, i) => `<button class="btn btn-ghost${fs === i + 1 ? ' active' : ''}" data-fs="${i + 1}"><span style="font-size:${[0.875, 0.9375, 1, 1.125, 1.25][i]}em;font-weight:700">ก</span> ${t}</button>`).join('')}</div></div>
    <div class="card" style="margin-top:16px"><div class="card-head"><h3><i class="bi bi-palette"></i> เซ็ตสีแอป</h3><span class="muted small">${can('Admin') ? 'เฉพาะ Admin ตั้งได้ · ใช้กับทุกบัญชีในร้าน' : 'Admin เป็นผู้ตั้ง · ใช้กับทุกบัญชีในร้าน'}</span></div>
      <div class="accent-opts" id="ap-accent" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">${ACCENTS.map(([k, t, c]) => `<button class="btn btn-ghost${cur === k ? ' active' : ''}" data-accent="${k}"${can('Admin') ? '' : ' disabled'}><span class="accent-sw">${c.map(x => `<i style="background:${x}"></i>`).join('')}</span>${t}</button>`).join('')}</div>
      <div class="small muted" style="margin-top:8px">${can('Admin') ? 'กดเลือกแล้วบันทึกทันที · ผู้ใช้คนอื่นจะเห็นสีใหม่เมื่อเปิดแอปครั้งถัดไป' : 'ติดต่อ Admin หากต้องการเปลี่ยนสี'}</div></div>`;
  $$('#ap-fs [data-fs]', el).forEach(b => b.onclick = () => { applyFontSize(b.dataset.fs, true); $$('#ap-fs [data-fs]', el).forEach(x => x.classList.toggle('active', x === b)); notify('บันทึกขนาดตัวอักษรของบัญชีคุณแล้ว', 'success'); });
  if (can('Admin')) $$('#ap-accent [data-accent]', el).forEach(b => b.onclick = async () => {
    const prev = PRO.info.accent || 'blue', a = b.dataset.accent;
    applyAccent(a); $$('#ap-accent [data-accent]', el).forEach(x => x.classList.toggle('active', x === b));
    try { const res = await api('saveProSettings', { accent: a }); if (!res.success) throw new Error(res.message); PRO.info.accent = a; notify('เปลี่ยนเซ็ตสีแอปแล้ว', 'success'); }
    catch (e) { applyAccent(prev); $$('#ap-accent [data-accent]', el).forEach(x => x.classList.toggle('active', x.dataset.accent === prev)); fail(e); }
  });
}
// ---------------------------------------------------------------- แชร์แอป (ลิงก์ + คิวอาร์โค้ด)
addPage('share', 'แชร์แอป', 'ส่งลิงก์หรือให้สแกนคิวอาร์โค้ดเพื่อเปิดแอป', renderShare);
const QR_LIB = { src: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', integrity: 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k' };
let qrLib = null;
function loadQrLib() {
  if (!qrLib) {
    qrLib = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = QR_LIB.src; s.integrity = QR_LIB.integrity; s.crossOrigin = 'anonymous';
      s.onload = () => ok(window.qrcode);
      s.onerror = () => { s.remove(); no(new Error('สร้างคิวอาร์โค้ดไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต')); };
      document.head.appendChild(s);
    });
    qrLib.catch(() => { qrLib = null; });
  }
  return qrLib;
}
const shareLink = () => location.origin + location.pathname.replace(/index\.html$/, '') + (TENANT ? '?shop=' + encodeURIComponent(TENANT) : '');
// พื้นขาว-จุดดำเสมอ (แม้โหมดมืด) เพื่อให้กล้องทุกเครื่องอ่านได้
function drawQr(canvas, lib, text, caption) {
  const q = lib(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), cell = Math.floor(640 / (n + 8)), size = cell * (n + 8), cap = 56;
  canvas.width = size; canvas.height = size + cap;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, size, size + cap); c.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) c.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
  c.textAlign = 'center'; c.font = '600 30px "IBM Plex Sans Thai", sans-serif'; c.fillText(caption, size / 2, size + 16, size - 40);
}
async function renderShare() {
  const el = pageEl('share'), link = shareLink(), t = PRO.info && PRO.info.tenant, name = t ? (t.brand || {}).name || t.name || 'SistersLabStock' : 'SistersLabStock';
  el.innerHTML = `<div class="share-grid">
    <div class="card"><div class="card-head"><h3><i class="bi bi-link-45deg"></i> ลิงก์แอป</h3></div>
      <div class="input-group"><input class="input" id="sh-link" readonly value="${esc(link)}" aria-label="ลิงก์แอป"><button class="btn btn-ghost" id="sh-copy"><i class="bi bi-clipboard"></i> คัดลอก</button></div>
      ${navigator.share ? '<button class="btn btn-primary btn-block" id="sh-share" style="margin-top:12px"><i class="bi bi-share"></i> แชร์ลิงก์</button>' : ''}
      <p class="small muted" style="margin-top:12px">ผู้รับต้องมีบัญชีผู้ใช้ที่ Admin สร้างให้ก่อน จึงจะเข้าสู่ระบบได้</p></div>
    <div class="card"><div class="card-head"><h3><i class="bi bi-qr-code"></i> คิวอาร์โค้ด</h3></div>
      <div class="share-qr"><canvas id="sh-qr" class="hidden" role="img" aria-label="คิวอาร์โค้ดสำหรับเปิดแอป"></canvas><p class="muted" id="sh-qr-msg">กำลังสร้างคิวอาร์โค้ด…</p></div>
      <button class="btn btn-ghost btn-block" id="sh-save" disabled><i class="bi bi-download"></i> บันทึกรูปคิวอาร์โค้ด</button>
      <p class="small muted" style="margin-top:12px">ใช้กล้องมือถือสแกนเพื่อเปิดแอป หรือบันทึกรูปไปพิมพ์ติดไว้ได้</p></div></div>`;
  $('#sh-link', el).onfocus = e => e.target.select();
  $('#sh-copy', el).onclick = () => copyText(link);
  if (navigator.share) $('#sh-share', el).onclick = async () => {
    try { await navigator.share({ title: name, text: `เปิดแอป ${name}`, url: link }); } catch (e) { if (e.name !== 'AbortError') copyText(link); }
  };
  const cv = $('#sh-qr', el), msg = $('#sh-qr-msg', el), save = $('#sh-save', el);
  try {
    const lib = await loadQrLib();
    if (document.fonts) await document.fonts.load('600 30px "IBM Plex Sans Thai"', name).catch(() => {});
    drawQr(cv, lib, link, name);
    cv.classList.remove('hidden'); msg.remove(); save.disabled = false;
    save.onclick = () => saveCanvas(cv, 'app-qr.png');
  } catch (e) { msg.textContent = e.message; }
}
async function renderBusiness() {
  const el = pageEl('business');
  el.innerHTML = '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลด</div>';
  let s; try { s = await api('getProSettings'); } catch (e) { el.innerHTML = empty(e.message); return; }
  const c = s.company || {};
  el.innerHTML = `<div class="grid-2">
    <div class="card"><div class="card-head"><h3><i class="bi bi-building"></i> ข้อมูลกิจการ</h3><span class="muted small">แสดงบนใบสั่งซื้อ (PDF)</span></div>
      <div class="form-grid"><label class="field"><span>ชื่อกิจการ</span><input class="input" id="bz-name" value="${esc(c.name || '')}"></label>
        <label class="field"><span>ที่อยู่</span><input class="input" id="bz-addr" value="${esc(c.address || '')}"></label>
        <div class="form-grid g2"><label class="field"><span>เลขประจำตัวผู้เสียภาษี</span><input class="input" id="bz-tax" value="${esc(c.taxId || '')}"></label>
        <label class="field"><span>โทรศัพท์</span><input class="input" id="bz-phone" value="${esc(c.phone || '')}"></label></div></div></div>
    <div class="card"><div class="card-head"><h3><i class="bi bi-sliders"></i> การควบคุม</h3></div>
      <div class="form-grid">
        ${feat('approval') ? `<label class="field"><span>วงเงินที่ต้องขออนุมัติการเบิก (บาท/เอกสาร)</span><input class="input" type="number" min="0" step="any" id="bz-limit" value="${s.approvalLimit || ''}" placeholder="0 = ไม่ต้องขออนุมัติ">
          <small class="muted">Staff เบิกมูลค่าเกินนี้ → ส่งคำขอให้ Admin/ผู้จัดการ อนุมัติก่อนตัดสต็อก</small></label>` : ''}
        ${feat('cost') ? `<label class="field"><span>ผู้ที่ดูต้นทุน/มูลค่าสต็อกได้</span><select class="select" id="bz-cost">
          ${[['Admin', 'เฉพาะ Admin'], ['Manager', 'Admin และ Manager'], ['Staff', 'Admin, Manager และ Staff'], ['Viewer', 'ทุกคน']].map(([v, t]) => `<option value="${v}" ${s.costRole === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="field"><span>นับเป็น "ของค้างสต็อก" เมื่อไม่มีการเบิก (วัน)</span><input class="input" type="number" min="15" max="730" id="bz-dead" value="${s.deadDays}"></label>` : ''}
      </div></div></div>
    ${can('Admin') ? '<p class="muted small" style="margin:12px 0"><i class="bi bi-bell"></i> การตั้งค่าอีเมลและการแจ้งเตือน ย้ายไปที่เมนู <a href="#/alertsettings">ตั้งค่าแจ้งเตือน</a></p>' : ''}
    <div class="row-gap" style="justify-content:flex-end"><button class="btn btn-ghost" id="bz-bud"><i class="bi bi-piggy-bank"></i> งบประมาณรายหมวด</button><button class="btn btn-primary" id="bz-save"><i class="bi bi-save"></i> บันทึก</button></div>`;
  $('#bz-bud').onclick = editBudgets;
  $('#bz-save').onclick = async () => {
    const d = { company: { name: val('bz-name'), address: val('bz-addr'), taxId: val('bz-tax'), phone: val('bz-phone') } };
    if ($('#bz-limit')) d.approvalLimit = val('bz-limit') || 0;
    if ($('#bz-cost')) { d.costRole = val('bz-cost'); d.deadDays = val('bz-dead'); }
    try { if (okMsg(await api('saveProSettings', d))) { PRO.info = await api('getAppInfo'); buildNav(); } } catch (e) { fail(e); }
  };
}

// ---------------------------------------------------------------- 8.1) ตั้งค่าแจ้งเตือน
addPage('alertsettings', 'ตั้งค่าแจ้งเตือน', 'อีเมลสรุปแจ้งเตือน · ผู้รับ · ผู้ให้บริการส่งอีเมล · แจ้งเตือนในแอป/มือถือ', renderAlertSettings, 'Admin');
async function renderAlertSettings() {
  const el = pageEl('alertsettings');
  el.innerHTML = '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลด</div>';
  let s, m, users;
  try { [s, m, users] = await Promise.all([api('getProSettings'), api('getMailStatus'), api('getUsersList')]); } catch (e) { el.innerHTML = empty(e.message); return; }
  const rcpt = users.filter(u => u.emailAlert === 'Yes' && !['Viewer', 'User'].includes(u.role));
  el.innerHTML = `<div class="grid-2">
    <div class="card"><div class="card-head"><h3><i class="bi bi-envelope-check"></i> ผู้ให้บริการส่งอีเมล</h3>
        ${m.configured ? '<button class="btn btn-ghost btn-sm" id="as-mtest"><i class="bi bi-send"></i> ส่งอีเมลทดสอบถึงฉัน</button>' : ''}</div>
      <div style="display:grid;gap:6px" class="small">
        <div>${m.configured ? `<span class="badge st-Normal">พร้อมใช้งาน</span> ส่งผ่าน ${esc(m.provider)} · ผู้ส่ง ${esc(m.from)}`
          : '<span class="badge st-Critical">ยังไม่ได้ตั้งค่า</span> ต้องเพิ่ม Secret <code>BREVO_API_KEY</code> (หรือ <code>RESEND_API_KEY</code>) และ <code>MAIL_FROM</code> ใน Supabase'}</div>
        <div class="muted">ใช้ส่งทั้งอีเมลสรุปแจ้งเตือน และอีเมลรีเซ็ตรหัสผ่าน</div>
        <div class="muted">ลิงก์ในอีเมลจะเปิดที่: ${m.appUrl ? esc(m.appUrl) : 'ยังไม่ได้บันทึก — ให้ Admin เข้าสู่ระบบจากลิงก์ออนไลน์ (https) หนึ่งครั้ง'}</div></div></div>
    <div class="card"><div class="card-head"><h3><i class="bi bi-phone-vibrate"></i> แจ้งเตือนของฉัน</h3></div>
      <div style="display:grid;gap:8px">
        <div class="small muted">${PUSH.supported ? (PUSH.subscribed ? '<i class="bi bi-check2-circle" style="color:var(--ok)"></i> เครื่องนี้รับแจ้งเตือนนอกแอปแล้ว' : 'เครื่องนี้ยังไม่ได้เปิดรับแจ้งเตือนนอกแอป') : 'เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนนอกแอป'}</div>
        <div class="row-gap">${PUSH.supported && !PUSH.subscribed ? '<button class="btn btn-primary btn-sm" id="as-push"><i class="bi bi-bell"></i> เปิดรับแจ้งเตือนบนเครื่องนี้</button>' : ''}
          <button class="btn btn-ghost btn-sm" id="as-prefs"><i class="bi bi-sliders"></i> เลือกเรื่องที่แจ้งเตือนนอกแอป</button>
          <button class="btn btn-ghost btn-sm" id="as-mymail"><i class="bi bi-envelope"></i> อีเมลรับแจ้งเตือนของฉัน</button></div></div></div></div>
    <div class="card"><div class="card-head"><h3><i class="bi bi-envelope"></i> อีเมลสรุปแจ้งเตือน</h3><span class="muted small">ส่งถึงผู้ใช้ที่เปิด "รับแจ้งเตือนทางอีเมล"</span></div>
      <div class="form-grid g2">
        <label class="field"><span>ความถี่</span><select class="select" id="bz-mfreq">${[['daily', 'ทุกวัน'], ['weekly', 'ทุกวันจันทร์'], ['off', 'ปิด']].map(([v, t]) => `<option value="${v}" ${s.mailFreq === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="field"><span>เวลาส่ง (เวลาไทย)</span><select class="select" id="bz-mhour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${(s.mailHour ?? 7) === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00 น.</option>`).join('')}</select>
          <small class="muted">ระบบส่งภายในชั่วโมงนั้น (อาจช้ากว่าเวลาที่ตั้งไม่เกิน 1 ชั่วโมง)</small></label>
        <div class="field" style="grid-column:1/-1"><span>แจ้งล็อตตามสถานะ</span><div id="bz-mst" style="display:flex;flex-wrap:wrap;gap:6px 14px;padding-top:6px">
          ${[['Expired', 'หมดอายุแล้ว'], ['Critical', 'วิกฤต ≤30 วัน'], ['Near Expiry', 'ใกล้หมดอายุ 31–90'], ['Warning', 'เฝ้าระวัง 91–180']].map(([v, t]) =>
            `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" value="${v}" ${(s.mailStatuses || []).includes(v) ? 'checked' : ''}> ${t}</label>`).join('')}</div></div>
      </div>
      <label class="field" style="margin-top:8px"><span>อีเมลรับแจ้งเตือนเพิ่มเติม (คั่นด้วยจุลภาค · ไม่ต้องมีบัญชีในระบบ)</span>
        <input class="input" id="bz-mextra" value="${esc(s.mailExtra || '')}" placeholder="purchasing@clinic.com, owner@clinic.com"></label>
      <p class="muted small" style="margin:8px 0">ผู้ใช้แต่ละคนตั้ง "อีเมลรับแจ้งเตือน" แยกจากอีเมลเข้าสู่ระบบได้ที่เมนูบัญชี → อีเมล & การแจ้งเตือน<br>มีรายการ: ล็อตตามสถานะที่เลือก · ต่ำกว่าจุดสั่งซื้อ · PO เลยกำหนด — ส่งเฉพาะวันที่มีเรื่องต้องแจ้ง<br>ล็อตจะแจ้งซ้ำจนกว่าจะกด "รับทราบ" หรือ "จัดการ" ในหน้าแจ้งเตือนอายุสินค้า (หยุดแจ้งเฉพาะสถานะนั้น ถ้าสถานะเปลี่ยนจะแจ้งใหม่)
        ${s.mailConfigured ? '' : '<br><b style="color:var(--danger,#a53c33)">ระบบยังไม่ได้ตั้งค่าผู้ให้บริการส่งอีเมล</b>'}
        ${s.mailLast ? `<br>ส่งล่าสุด ${esc(fmtTs(s.mailLast.ts))}${s.mailLast.test ? ' (ทดสอบ)' : ''}: สำเร็จ ${s.mailLast.sent}/${s.mailLast.total}${s.mailLast.error ? ` · <span style="color:#a53c33">${esc(s.mailLast.error)}</span>` : ''}` : ''}</p>
      <div class="row-gap" style="justify-content:space-between"><button class="btn btn-ghost" id="bz-mtest"><i class="bi bi-send"></i> ส่งตัวอย่างถึงอีเมลของฉัน</button>
        <button class="btn btn-primary" id="bz-msave"><i class="bi bi-save"></i> บันทึก</button></div></div>
    <div class="card"><div class="card-head"><h3><i class="bi bi-people"></i> ผู้ใช้ที่รับอีเมลแจ้งเตือน (${rcpt.length})</h3><a class="btn btn-ghost btn-sm" href="#/users"><i class="bi bi-pencil-square"></i> แก้ที่หน้าผู้ใช้งาน</a></div>
      ${rcpt.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>ผู้ใช้</th><th>บทบาท</th><th>ส่งไปที่</th></tr></thead><tbody>
        ${rcpt.map(u => `<tr><td><strong>${esc(u.displayName)}</strong></td><td><span class="badge plain r-${esc(u.role)}">${esc(u.role)}</span></td>
          <td>${esc(u.alertEmail || u.email || '-')}${u.alertEmail ? ' <span class="muted small">(อีเมลรับแจ้งเตือน)</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`
        : empty('ยังไม่มีผู้ใช้ที่เปิดรับอีเมลแจ้งเตือน')}</div>`;
  $('#bz-mtest').onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    try { okMsg(await api('sendAlertDigestNow')); } catch (x) { fail(x); } finally { b.disabled = false; }
  };
  const mt = $('#as-mtest'); if (mt) mt.onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    try { const r = await api('sendTestEmail'); Swal.fire({ icon: r.success ? 'success' : 'error', title: r.success ? 'ส่งแล้ว' : 'ส่งไม่สำเร็จ', text: r.message }); } catch (x) { fail(x); } finally { b.disabled = false; }
  };
  const pb = $('#as-push'); if (pb) pb.onclick = async () => { await enablePush(); renderAlertSettings(); };
  $('#as-prefs').onclick = () => notifySettings();
  $('#as-mymail').onclick = async () => { await editMyEmail(); renderAlertSettings(); };
  $('#bz-msave').onclick = async () => {
    const d = { mailFreq: val('bz-mfreq'), mailHour: val('bz-mhour'), mailExtra: val('bz-mextra'), mailStatuses: [...document.querySelectorAll('#bz-mst input:checked')].map(x => x.value) };
    try { if (okMsg(await api('saveProSettings', d))) renderAlertSettings(); } catch (e) { fail(e); }
  };
}

// ---------------------------------------------------------------- 9) บริการ & แพ็กเกจ (ร้านลูกค้า)
addPage('support', 'บริการ & แพ็กเกจ', 'แพ็กเกจที่ใช้ · ใบแจ้งหนี้ · แจ้งปัญหาถึงผู้ให้บริการ', renderSupport);
async function renderSupport() {
  const el = pageEl('support'), t = PRO.info && PRO.info.tenant;
  if (!t) { el.innerHTML = empty('เมนูนี้ใช้สำหรับร้านค้าที่เช่าใช้ระบบ'); return; }
  el.innerHTML = '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลด</div>';
  let bill = null, tickets = [];
  try { [bill, tickets] = await Promise.all([can('Admin') ? api('getMyBilling') : Promise.resolve(null), api('getMyTickets')]); } catch (e) { el.innerHTML = empty(e.message); return; }
  const ST = { trial: 'ทดลองใช้', active: 'ใช้งาน', suspended: 'ระงับ', cancelled: 'ยกเลิก' };
  const end = t.status === 'trial' ? t.trialEnd : t.expiresAt;
  el.innerHTML = `<div class="kpis">${kpi('k-blue', 'box2-heart', 'แพ็กเกจ', esc(t.plan || '-'), esc(t.name))}${kpi(t.readOnly || t.blocked ? 'k-crit' : 'k-beige', 'activity', 'สถานะ', ST[t.status] || t.status, t.message ? esc(t.message) : '')}
      ${kpi(t.daysLeft !== null && t.daysLeft <= 7 ? 'k-warn' : 'k-blue', 'calendar-check', t.status === 'trial' ? 'สิ้นสุดทดลองใช้' : 'ใช้งานได้ถึง', end ? fmtDate(end) : 'ไม่กำหนด', t.daysLeft !== null ? `เหลือ ${t.daysLeft} วัน` : '')}
      ${kpi('k-beige', 'shop', 'รหัสร้าน', `<span class="mono">${esc(t.code)}</span>`, 'ใช้ตอนเข้าสู่ระบบ')}</div>
    ${bill ? `<div class="card"><div class="card-head"><h3>ใบแจ้งหนี้</h3></div>${bill.invoices.length ? `<div class="inv-list">${bill.invoices.map(i => `<div class="inv-item">
        <div class="inv-top"><div><b class="mono">${esc(i.invNo)}</b><div class="small">${esc(i.description)}</div>
          <small class="muted">ออก ${fmtDate(i.issueDate)} · ครบกำหนด <span class="${i.status === 'unpaid' && i.dueDate < isoDate() ? 'neg' : ''}">${fmtDate(i.dueDate)}</span></small></div>
          <div class="inv-amt"><b>${baht(i.amount)}</b>${invBadge(i)}</div></div>
        ${slipChips(i)}
        ${i.status === 'unpaid' ? `<div class="row-gap" style="justify-content:flex-end;margin-top:8px"><button class="btn btn-primary btn-sm" data-slip="${esc(i.invNo)}"><i class="bi bi-paperclip"></i> แนบหลักฐานการชำระ</button></div>` : ''}</div>`).join('')}</div>`
      : empty('ยังไม่มีใบแจ้งหนี้')}</div>` : ''}
    <div class="grid-2"><div class="card"><div class="card-head"><h3><i class="bi bi-life-preserver"></i> แจ้งปัญหา / สอบถาม</h3></div>
        <div class="form-grid"><label class="field"><span>หัวข้อ</span><input class="input" id="sp-sub" maxlength="200"></label>
        <label class="field"><span>รายละเอียด</span><textarea class="input" id="sp-body" rows="5" maxlength="3000"></textarea></label>
        <button class="btn btn-primary" id="sp-send"><i class="bi bi-send"></i> ส่งถึงผู้ให้บริการ</button></div></div>
      <div class="card p0"><div class="card-head pad"><h3>เรื่องที่แจ้งไว้</h3></div><div class="ticket-list">${tickets.length ? tickets.map(k => `<div class="ticket">
        <div class="list-head"><b>${esc(k.subject)}</b><span class="badge pst-${k.status === 'closed' ? 'muted' : k.status === 'answered' ? 'ok' : 'warn'}">${k.status === 'closed' ? 'ปิดแล้ว' : k.status === 'answered' ? 'ตอบแล้ว' : 'รอตอบ'}</span></div>
        <small class="muted">${esc(k.user)} · ${fmtTs(k.ts)}</small><p>${esc(k.body)}</p>${k.reply ? `<div class="reply"><i class="bi bi-reply"></i> ${esc(k.reply)} <small class="muted">${fmtTs(k.repliedTs)}</small></div>` : ''}</div>`).join('') : empty('ยังไม่มีเรื่องที่แจ้ง')}</div></div></div>`;
  $('#sp-send').onclick = async () => { try { if (okMsg(await api('submitTicket', { subject: val('sp-sub'), body: val('sp-body') }))) renderSupport(); } catch (e) { fail(e); } };
  $$('[data-slip]', el).forEach(b => b.onclick = () => uploadSlip(bill.invoices.find(i => i.invNo === b.dataset.slip)));
  bindSlipViews(el, 'getPaymentSlip');
}

// ---------------------------------------------------------------- หลักฐานการชำระเงิน (สลิป / PDF)
const invBadge = i => i.status === 'paid' ? `<span class="badge pst-ok">ชำระแล้ว ${fmtDate(i.paidAt)}</span>` : i.status === 'void' ? '<span class="badge pst-muted">ยกเลิก</span>'
  : (i.slips || []).length ? '<span class="badge pst-blue">ส่งหลักฐานแล้ว รอตรวจสอบ</span>' : '<span class="badge pst-warn">รอชำระ</span>';
const slipChips = i => (i.slips || []).length ? `<div class="slip-chips">${i.slips.map((s, n) => `<button type="button" class="slip-chip" data-slipview="${esc(s.id)}" title="${esc(s.note)}">
  <i class="bi bi-${/pdf/.test(s.mime) ? 'file-earmark-pdf' : 'image'}"></i> หลักฐาน ${n + 1} <small>${fmtTs(s.ts)}</small></button>`).join('')}</div>` : '';
function bindSlipViews(el, fn) { $$('[data-slipview]', el).forEach(b => b.onclick = () => viewSlip(fn, b.dataset.slipview)); }
const readAsDataUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('อ่านไฟล์ไม่ได้')); r.readAsDataURL(f); });
// ย่อรูปให้ด้านยาวไม่เกิน 1600px (JPEG) เพื่อให้อัปโหลดเร็วและไม่เกินขนาดที่รับได้
async function shrinkImage(file) {
  const src = await readAsDataUrl(file);
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('ไฟล์รูปภาพไม่ถูกต้อง')); i.src = src; });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
async function uploadSlip(inv) {
  if (!inv) return;
  let file = null;
  const r = await Swal.fire({
    title: 'แนบหลักฐานการชำระเงิน', width: 520,
    html: `<div class="swal-left form-grid"><p class="small">${esc(inv.invNo)} · ${esc(inv.description)}<br><b>ยอดชำระ ${baht(inv.amount)}</b></p>
      <label class="slip-drop" id="sl-drop"><input type="file" id="sl-file" accept="image/*,application/pdf" hidden>
        <i class="bi bi-cloud-arrow-up"></i><span id="sl-name">แตะเพื่อเลือกรูปสลิป หรือไฟล์ PDF</span><img id="sl-prev" alt="" hidden></label>
      <label class="field"><span>หมายเหตุ (เช่น โอนจากธนาคาร / เวลาโอน)</span><input class="input" id="sl-note" maxlength="300"></label></div>`,
    showCancelButton: true, confirmButtonText: '<i class="bi bi-send"></i> ส่งหลักฐาน', cancelButtonText: 'ยกเลิก', showLoaderOnConfirm: true,
    didOpen: () => {
      $('#sl-file').onchange = e => {
        file = e.target.files[0] || null;
        $('#sl-name').textContent = file ? `${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)` : 'แตะเพื่อเลือกรูปสลิป หรือไฟล์ PDF';
        const p = $('#sl-prev');
        if (file && /^image\//.test(file.type)) { p.src = URL.createObjectURL(file); p.hidden = false; } else p.hidden = true;
      };
    },
    preConfirm: async () => {
      if (!file) return Swal.showValidationMessage('กรุณาเลือกไฟล์');
      try {
        let data;
        if (file.type === 'application/pdf') {
          if (file.size > 2 * 1024 * 1024) return Swal.showValidationMessage('ไฟล์ PDF ต้องไม่เกิน 2 MB');
          data = await readAsDataUrl(file);
        } else if (/^image\//.test(file.type)) data = await shrinkImage(file);
        else return Swal.showValidationMessage('รองรับเฉพาะรูปภาพหรือ PDF');
        const res = await api('submitPaymentSlip', inv.invNo, data, val('sl-note'));
        if (!res || !res.success) return Swal.showValidationMessage((res && res.message) || 'ส่งไม่สำเร็จ');
        return res;
      } catch (e) { return Swal.showValidationMessage(e.message); }
    },
  });
  if (!r.isConfirmed) return;
  notify(r.value.message, 'success');
  renderSupport();
}
async function viewSlip(fn, id) {
  loading('กำลังเปิดหลักฐาน...');
  let s;
  try { s = await api(fn, id); } catch (e) { return fail(e); }
  if (!s) return Swal.fire({ icon: 'error', title: 'ไม่พบไฟล์' });
  const blob = await (await fetch(s.data)).blob(), url = URL.createObjectURL(blob);
  const isPdf = /pdf/.test(s.mime);
  Swal.fire({ title: `หลักฐานการชำระ ${s.invNo}`, width: 640,
    html: `<div class="swal-left"><p class="small muted">ส่งโดย ${esc(s.user)} · ${fmtTs(s.ts)}${s.note ? `<br>${esc(s.note)}` : ''}</p>
      ${isPdf ? `<a class="btn btn-primary" href="${url}" target="_blank" rel="noopener"><i class="bi bi-file-earmark-pdf"></i> เปิดไฟล์ PDF</a>` : `<img src="${url}" alt="" class="slip-img">`}
      <p style="margin-top:10px"><a href="${url}" download="${esc(s.invNo)}-slip.${isPdf ? 'pdf' : 'jpg'}" class="small"><i class="bi bi-download"></i> ดาวน์โหลด</a></p></div>`,
    confirmButtonText: 'ปิด', willClose: () => setTimeout(() => URL.revokeObjectURL(url), 60000) });
}

// ---------------------------------------------------------------- 10) เมนูผู้ขายระบบ (Vendor console)
addPage('vendor', 'ผู้ขายระบบ', 'ร้านค้าลูกค้า · แพ็กเกจ · ใบแจ้งหนี้ · ประกาศ · แจ้งปัญหา · ผู้สนใจ', renderVendor, 'Admin');
const VD = { tab: 'overview', dash: null, plans: [] };
const T_ST = { trial: ['ทดลองใช้', 'warn'], active: ['ใช้งาน', 'ok'], suspended: ['ระงับ', 'crit'], cancelled: ['ยกเลิกบริการ', 'muted'] };
const FEAT_TH = { cost: 'ต้นทุน & มูลค่าสต็อก', po: 'ผู้จำหน่าย/ใบสั่งซื้อ', push: 'แจ้งเตือนนอกแอป', approval: 'ขั้นตอนอนุมัติ', transfer: 'โอนย้ายคลัง', audit: 'Audit log' };
const appBase = () => location.origin + location.pathname;
async function renderVendor({ params, changed }) {
  const el = pageEl('vendor');
  if (!PRO.info) {   // หลังล็อกอินใหม่ ๆ ข้อมูลสิทธิ์อาจยังโหลดไม่เสร็จ — รอสักครู่ก่อนตัดสิน
    el.innerHTML = '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลด</div>';
    for (let i = 0; i < 40 && !PRO.info; i++) await new Promise(r => setTimeout(r, 250));
  }
  if (!PRO.info || !PRO.info.vendor) { el.innerHTML = empty('เฉพาะผู้ดูแลระบบหลัก'); return; }
  if (changed) {
    if (params.get('tab')) VD.tab = params.get('tab');
    el.innerHTML = `<div class="list-head">${seg('vd-tabs', [['overview', 'ภาพรวม'], ['tenants', 'ร้านค้า'], ['plans', 'แพ็กเกจ'], ['invoices', 'ใบแจ้งหนี้'], ['ann', 'ประกาศ'], ['tickets', 'แจ้งปัญหา'], ['leads', 'ผู้สนใจ']], VD.tab)}
      <div class="row-gap"><a class="btn btn-ghost btn-sm" href="sales.html" target="_blank"><i class="bi bi-box-arrow-up-right"></i> หน้าขายระบบ</a></div></div><div id="vd-body"></div>`;
    bindSeg('vd-tabs', v => { VD.tab = v; drawVendor(); });
  }
  drawVendor();
}
async function drawVendor() {
  const el = $('#vd-body'); if (!el) return;
  el.innerHTML = '<div class="empty"><i class="bi bi-hourglass"></i>กำลังโหลด</div>';
  try {
    if (['overview', 'tenants', 'invoices'].includes(VD.tab)) VD.dash = await api('vendorDashboard');
    if (['tenants', 'plans', 'invoices', 'overview'].includes(VD.tab)) VD.plans = await api('vendorGetPlans');
    const fn = { overview: vOverview, tenants: vTenants, plans: vPlans, invoices: vInvoices, ann: vAnn, tickets: vTickets, leads: vLeads }[VD.tab];
    await fn(el);
  } catch (e) { el.innerHTML = empty(e.message, 'exclamation-triangle'); }
}
function vOverview(el) {
  const k = VD.dash.kpi, T = VD.dash.tenants;
  const soon = T.filter(t => t.daysLeft !== null && t.daysLeft >= 0 && t.daysLeft <= 14 && !t.blocked).sort((a, b) => a.daysLeft - b.daysLeft);
  el.innerHTML = `<div class="kpis">${kpi('k-blue', 'shop', 'ร้านค้าทั้งหมด', fmt(k.total), `ใช้งาน ${k.active} · ทดลอง ${k.trial} · หมดอายุ ${k.expired} · ระงับ ${k.suspended}`)}
      ${kpi('k-beige', 'graph-up-arrow', 'รายได้ประจำ/เดือน (MRR)', baht(k.mrr), `ปีละ ~${baht(k.mrr * 12)}`)}
      ${kpi('k-warn', 'receipt', 'ค้างชำระ', baht(k.unpaid), `รับชำระเดือนนี้ ${baht(k.paidMonth)}`)}
      ${kpi('k-crit', 'bell', 'ต้องดูแล', `${k.expiringSoon + k.openTickets + k.newLeads}<small>เรื่อง</small>`, `ใกล้หมดอายุ ${k.expiringSoon} · แจ้งปัญหา ${k.openTickets} · ผู้สนใจใหม่ ${k.newLeads}`)}</div>
    <div class="grid-2"><div class="card p0"><div class="card-head pad"><h3>ใกล้หมดอายุ (14 วัน)</h3></div>${table([['ร้าน'], ['แพ็กเกจ'], ['เหลือ', 'num']],
      soon.map(t => `<tr class="clickable" data-t="${esc(t.code)}"><td>${esc(t.name)}</td><td>${esc(t.planName)}</td><td class="num"><b>${t.daysLeft} วัน</b></td></tr>`), 'ไม่มีร้านที่ใกล้หมดอายุ')}</div>
      <div class="card"><div class="card-head"><h3>เริ่มขายระบบ</h3></div><ol class="steps">
        <li>ตั้งราคาแพ็กเกจที่แท็บ <b>แพ็กเกจ</b></li><li>แชร์ <a href="sales.html" target="_blank">หน้าขายระบบ</a> ให้ลูกค้า — ผู้สนใจจะเข้ามาที่แท็บ <b>ผู้สนใจ</b></li>
        <li>สร้างร้านให้ลูกค้าที่แท็บ <b>ร้านค้า</b> → ส่งลิงก์เข้าสู่ระบบ + รหัสผ่านเริ่มต้นให้ลูกค้า</li><li>ออก <b>ใบแจ้งหนี้</b> → เมื่อลูกค้าชำระ กด "ชำระแล้ว" ระบบต่ออายุร้านให้อัตโนมัติ</li></ol>
        <label class="field"><span>ลิงก์หน้าขายระบบ</span><div class="input-group"><input class="input" readonly value="${esc(appBase().replace(/index\.html$/, '') + 'sales.html')}" id="vd-sales"><button class="btn btn-ghost btn-icon" id="vd-copy"><i class="bi bi-clipboard"></i></button></div></label></div></div>`;
  $('#vd-copy').onclick = () => copyText(val('vd-sales'));
  $$('[data-t]', el).forEach(r => r.onclick = () => editTenant(T.find(t => t.code === r.dataset.t)));
}
async function copyText(s) { try { await navigator.clipboard.writeText(s); notify('คัดลอกแล้ว', 'success'); } catch (e) { notify('คัดลอกไม่ได้ — กดค้างที่ข้อความเพื่อคัดลอกเอง', 'warning'); } }
const tenantLink = code => appBase() + '?shop=' + encodeURIComponent(code);
function vTenants(el) {
  const T = VD.dash.tenants;
  el.innerHTML = `<div class="list-head"><span class="muted">${T.length} ร้าน</span><button class="btn btn-primary btn-sm" id="vt-new"><i class="bi bi-plus-lg"></i> เพิ่มร้านค้า</button></div>
    <div class="card p0">${table([['ร้าน'], ['แพ็กเกจ'], ['สถานะ'], ['หมดอายุ'], ['ผู้ใช้', 'num'], ['สินค้า', 'num'], ['รายการ', 'num'], ['ใช้งานล่าสุด'], ['']],
      T.map(t => { const st = T_ST[t.status] || [t.status, 'muted']; const end = t.status === 'trial' ? t.trialEnd : t.expiresAt;
        return `<tr><td class="prod-cell"><strong>${esc(t.name)}</strong><small class="mono">${esc(t.code)}</small></td><td>${esc(t.planName)}</td>
        <td><span class="badge pst-${t.readOnly ? 'crit' : st[1]}">${t.readOnly ? 'หมดอายุ (ดูอย่างเดียว)' : st[0]}</span></td>
        <td class="nowrap">${end ? fmtDate(end) : '-'}${t.daysLeft !== null && t.daysLeft >= 0 ? `<br><small class="muted">อีก ${t.daysLeft} วัน</small>` : ''}</td>
        <td class="num">${t.stats ? t.stats.users : '-'}</td><td class="num">${t.stats ? t.stats.products : '-'}</td><td class="num">${t.stats ? fmt(t.stats.transactions) : '-'}</td>
        <td class="nowrap small">${t.stats && (t.stats.lastActivity || t.stats.lastLogin) ? ago(t.stats.lastActivity > t.stats.lastLogin ? t.stats.lastActivity : t.stats.lastLogin) : '-'}</td>
        <td class="nowrap"><button class="btn btn-ghost btn-sm btn-icon" data-link="${esc(t.code)}" title="คัดลอกลิงก์เข้าสู่ระบบ"><i class="bi bi-link-45deg"></i></button>
          <button class="btn btn-ghost btn-sm btn-icon" data-edit="${esc(t.code)}" title="แก้ไข"><i class="bi bi-pencil"></i></button>
          <button class="btn btn-ghost btn-sm btn-icon" data-pw="${esc(t.code)}" title="ตั้งรหัสผ่าน admin ใหม่"><i class="bi bi-key"></i></button>
          ${t.status === 'cancelled' ? `<button class="btn btn-ghost btn-sm btn-icon" data-del="${esc(t.code)}" title="ลบร้านและข้อมูลทั้งหมด"><i class="bi bi-trash3"></i></button>` : ''}</td></tr>`; }), 'ยังไม่มีร้านค้า — กด "เพิ่มร้านค้า" เพื่อเริ่ม')}</div>`;
  $('#vt-new').onclick = () => editTenant(null);
  $$('[data-link]', el).forEach(b => b.onclick = () => copyText(tenantLink(b.dataset.link)));
  $$('[data-edit]', el).forEach(b => b.onclick = () => editTenant(T.find(t => t.code === b.dataset.edit)));
  $$('[data-pw]', el).forEach(b => b.onclick = async () => {
    const c = await Swal.fire({ icon: 'warning', title: 'ตั้งรหัสผ่านใหม่ให้ admin ของร้าน?', text: 'รหัสเดิมจะใช้ไม่ได้ และ admin ของร้านจะถูกออกจากระบบทุกเครื่อง', showCancelButton: true, confirmButtonText: 'ตั้งรหัสใหม่', cancelButtonText: 'ยกเลิก' });
    if (!c.isConfirmed) return;
    try { const r = await api('vendorResetTenantAdmin', b.dataset.pw); if (r.success) showCredentials(b.dataset.pw, r); else okMsg(r); } catch (e) { fail(e); }
  });
  $$('[data-del]', el).forEach(b => b.onclick = async () => {
    const code = b.dataset.del;
    const c = await Swal.fire({ icon: 'error', title: 'ลบร้านค้าถาวร?', html: `ข้อมูลสต็อก ผู้ใช้ และเอกสารทั้งหมดของร้าน <b>${esc(code)}</b> จะถูกลบ <b>กู้คืนไม่ได้</b><br>พิมพ์รหัสร้านเพื่อยืนยัน`, input: 'text', showCancelButton: true, confirmButtonText: 'ลบถาวร', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#a53c33' });
    if (!c.isConfirmed) return;
    try { okMsg(await api('vendorDeleteTenant', code, c.value)) && drawVendor(); } catch (e) { fail(e); }
  });
}
function showCredentials(code, r) {
  const link = tenantLink(code);
  const text = `ลิงก์เข้าสู่ระบบ: ${link}\nผู้ใช้: ${r.adminUser}\nรหัสผ่านเริ่มต้น: ${r.adminPassword}\n(กรุณาเปลี่ยนรหัสผ่านหลังเข้าสู่ระบบครั้งแรก)`;
  Swal.fire({ icon: 'success', title: 'ข้อมูลเข้าสู่ระบบของร้าน', width: 560,
    html: `<div class="swal-left"><p class="muted small">แสดงครั้งเดียว — คัดลอกส่งให้ลูกค้าทางช่องทางที่ปลอดภัย</p><pre class="cred">${esc(text)}</pre></div>`,
    confirmButtonText: '<i class="bi bi-clipboard"></i> คัดลอก', showCancelButton: true, cancelButtonText: 'ปิด' }).then(x => { if (x.isConfirmed) copyText(text); });
}
async function editTenant(t, preset = {}) {
  const isNew = !t; t = t || { status: 'trial', plan: (VD.plans[0] || {}).code || '', ...preset };
  const f = (id, label, v, type = 'text', extra = '') => `<label class="field"><span>${label}</span><input class="input" id="${id}" type="${type}" value="${esc(v || '')}" ${extra}></label>`;
  const r = await Swal.fire({
    title: isNew ? 'เพิ่มร้านค้าใหม่' : `แก้ไข ${t.name}`, width: 680,
    html: `<div class="swal-left form-grid g2">
      ${f('vt-code', 'รหัสร้าน (ใช้ในลิงก์) *', t.code, 'text', isNew ? 'placeholder="เช่น clinic-abc" autocapitalize="none"' : 'disabled')}${f('vt-name', 'ชื่อร้าน/ธุรกิจ *', t.name)}
      <label class="field"><span>แพ็กเกจ</span><select class="select" id="vt-plan">${VD.plans.map(p => `<option value="${esc(p.code)}" ${p.code === t.plan ? 'selected' : ''}>${esc(p.name)} (${baht(p.priceMonth)}/เดือน)</option>`).join('')}</select></label>
      <label class="field"><span>สถานะ</span><select class="select" id="vt-status">${Object.entries(T_ST).map(([v, [x]]) => `<option value="${v}" ${v === t.status ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      ${f('vt-trial', 'สิ้นสุดทดลองใช้', t.trialEnd || (isNew ? addDays(isoDate(), 14) : ''), 'date')}${f('vt-exp', 'ใช้งานได้ถึง (แพ็กเกจจริง)', t.expiresAt, 'date')}
      ${f('vt-cname', 'ผู้ติดต่อ', t.contactName)}${f('vt-cphone', 'โทร', t.contactPhone, 'tel')}
      ${f('vt-cemail', isNew ? 'อีเมลผู้ติดต่อ (ใช้เป็นอีเมลเข้าสู่ระบบของ admin)' : 'อีเมลผู้ติดต่อ', t.contactEmail, 'email')}${f('vt-note', 'หมายเหตุ', t.note)}
      ${f('vt-bname', 'ชื่อที่แสดงในแอป (White-label)', t.brandName)}${f('vt-bcolor', 'สีหลัก', t.brandColor || '#2b5486', 'color')}
      ${f('vt-logo', 'โลโก้ (ลิงก์ https)', t.logoUrl, 'url')}</div>`,
    showCancelButton: true, confirmButtonText: isNew ? 'สร้างร้าน' : 'บันทึก', cancelButtonText: 'ยกเลิก', showLoaderOnConfirm: true,
    preConfirm: async () => {
      const d = { isNew, code: isNew ? val('vt-code').toLowerCase() : t.code, name: val('vt-name'), plan: val('vt-plan'), status: val('vt-status'), trialEnd: val('vt-trial'), expiresAt: val('vt-exp'),
        contactName: val('vt-cname'), contactPhone: val('vt-cphone'), contactEmail: val('vt-cemail'), note: val('vt-note'), brandName: val('vt-bname'),
        brandColor: val('vt-bcolor') === '#2b5486' && !t.brandColor ? '' : val('vt-bcolor'), logoUrl: val('vt-logo') };
      try { const res = await api('vendorSaveTenant', d); if (!res.success) return Swal.showValidationMessage(res.message); return res; } catch (e) { return Swal.showValidationMessage(e.message); }
    },
  });
  if (!r.isConfirmed) return;
  if (r.value.adminPassword) showCredentials(r.value.code, r.value); else notify(r.value.message);
  if (preset.leadId) await api('vendorUpdateLead', preset.leadId, 'converted', `สร้างร้าน ${r.value.code || ''}`).catch(() => {});
  drawVendor();
}
async function vDel(kind, id, label) {
  const c = await Swal.fire({ icon: 'warning', title: `ลบ${label}?`, text: 'ลบแล้วกู้คืนไม่ได้', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#a53c33' });
  if (c.isConfirmed) try { okMsg(await api('vendorDeleteRecord', kind, id)) && drawVendor(); } catch (e) { fail(e); }
}
const bindDel = el => $$('[data-vdel]', el).forEach(b => b.onclick = () => vDel(b.dataset.vdel, b.dataset.id, b.dataset.lb || ''));
const delBtn = (kind, id, lb) => `<button class="btn btn-ghost btn-sm btn-icon" data-vdel="${kind}" data-id="${esc(id)}" data-lb="${esc(lb)}" title="ลบ"><i class="bi bi-trash3"></i></button>`;
function vPlans(el) {
  el.innerHTML = `<div class="list-head"><span class="muted">ราคาและฟีเจอร์ที่แสดงบนหน้าขายระบบ</span><button class="btn btn-primary btn-sm" id="vp-new"><i class="bi bi-plus-lg"></i> เพิ่มแพ็กเกจ</button></div>
    <div class="plan-grid">${VD.plans.map(p => `<div class="card plan ${p.active ? '' : 'off'}"><div class="list-head"><h3>${esc(p.name)}</h3>${p.active ? '' : '<span class="pill">ซ่อน</span>'}</div>
      <div class="plan-price">${baht(p.priceMonth)}<small>/เดือน</small></div><div class="muted small">หรือ ${baht(p.priceYear)}/ปี</div><p class="small">${esc(p.description)}</p>
      <ul class="plan-feat"><li><i class="bi bi-people"></i> ผู้ใช้ ${p.maxUsers || 'ไม่จำกัด'}</li><li><i class="bi bi-buildings"></i> คลัง ${p.maxWarehouses || 'ไม่จำกัด'}</li>
        ${Object.entries(FEAT_TH).map(([k, t]) => `<li class="${p.features.includes(k) ? '' : 'no'}"><i class="bi bi-${p.features.includes(k) ? 'check2' : 'x'}"></i> ${t}</li>`).join('')}</ul>
      <button class="btn btn-ghost btn-sm btn-block" data-plan="${esc(p.code)}"><i class="bi bi-pencil"></i> แก้ไข</button>${delBtn('plan', p.code, 'แพ็กเกจ ' + p.name)}</div>`).join('')}</div>`;
  bindDel(el);
  $('#vp-new').onclick = () => editPlan({ active: true, features: ['cost'] }, true);
  $$('[data-plan]', el).forEach(b => b.onclick = () => editPlan(VD.plans.find(p => p.code === b.dataset.plan)));
}
async function editPlan(p, isNew) {
  const f = (id, label, v, type = 'text', extra = '') => `<label class="field"><span>${label}</span><input class="input" id="${id}" type="${type}" value="${esc(v === undefined ? '' : v)}" ${extra}></label>`;
  const r = await Swal.fire({
    title: isNew ? 'เพิ่มแพ็กเกจ' : `แก้ไข ${p.name}`, width: 620,
    html: `<div class="swal-left form-grid g2">${f('pl-code', 'รหัส *', p.code, 'text', isNew ? '' : 'disabled')}${f('pl-name', 'ชื่อแพ็กเกจ *', p.name)}
      ${f('pl-pm', 'ราคา/เดือน (บาท)', p.priceMonth, 'number')}${f('pl-py', 'ราคา/ปี (บาท)', p.priceYear, 'number')}
      ${f('pl-u', 'ผู้ใช้สูงสุด (0 = ไม่จำกัด)', p.maxUsers, 'number')}${f('pl-w', 'คลังสูงสุด (0 = ไม่จำกัด)', p.maxWarehouses, 'number')}${f('pl-sort', 'ลำดับการแสดง', p.sort, 'number')}
      <label class="check" style="align-self:end"><input type="checkbox" id="pl-act" ${p.active ? 'checked' : ''}> แสดงบนหน้าขาย</label></div>
      <div class="swal-left form-grid" style="margin-top:12px">${f('pl-desc', 'คำอธิบาย', p.description)}<div class="field"><span>ฟีเจอร์</span>
        ${Object.entries(FEAT_TH).map(([k, t]) => `<label class="check"><input type="checkbox" data-f="${k}" ${(p.features || []).includes(k) ? 'checked' : ''}> ${t}</label>`).join('')}</div></div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', showLoaderOnConfirm: true,
    preConfirm: async () => {
      const d = { code: isNew ? val('pl-code') : p.code, name: val('pl-name'), priceMonth: val('pl-pm'), priceYear: val('pl-py'), maxUsers: val('pl-u'), maxWarehouses: val('pl-w'), sort: val('pl-sort'),
        active: $('#pl-act').checked, description: val('pl-desc'), features: $$('[data-f]', Swal.getHtmlContainer()).filter(c => c.checked).map(c => c.dataset.f) };
      try { const res = await api('vendorSavePlan', d); if (!res.success) return Swal.showValidationMessage(res.message); return res; } catch (e) { return Swal.showValidationMessage(e.message); }
    },
  });
  if (r.isConfirmed) { notify(r.value.message); drawVendor(); }
}
async function vInvoices(el) {
  const inv = await api('vendorGetInvoices'), T = VD.dash.tenants, name = c => (T.find(t => t.code === c) || {}).name || c;
  el.innerHTML = `<div class="list-head"><span class="muted">ค้างชำระ ${baht(inv.filter(i => i.status === 'unpaid').reduce((s, i) => s + i.amount, 0))}</span><button class="btn btn-primary btn-sm" id="vi-new"><i class="bi bi-plus-lg"></i> ออกใบแจ้งหนี้</button></div>
    <div class="card p0">${table([['เลขที่'], ['ร้าน'], ['รายการ'], ['ออก'], ['ครบกำหนด'], ['จำนวนเงิน', 'num'], ['สถานะ'], ['']],
      inv.map(i => `<tr><td class="mono">${esc(i.invNo)}</td><td>${esc(name(i.tenant))}</td><td>${esc(i.description)}${i.extendMonths ? `<br><small class="muted">ต่ออายุ ${i.extendMonths} เดือนเมื่อชำระ</small>` : ''}${slipChips(i)}</td>
        <td>${fmtDate(i.issueDate)}</td><td class="${i.status === 'unpaid' && i.dueDate < isoDate() ? 'neg' : ''}">${fmtDate(i.dueDate)}</td><td class="num strong">${baht(i.amount)}</td>
        <td>${invBadge(i)}</td>
        <td class="nowrap">${i.status === 'unpaid' ? `<button class="btn btn-primary btn-sm" data-pay="${esc(i.invNo)}">ชำระแล้ว</button> <button class="btn btn-ghost btn-sm btn-icon" data-void="${esc(i.invNo)}" title="ยกเลิก"><i class="bi bi-x-lg"></i></button>` : ''}
          <button class="btn btn-ghost btn-sm btn-icon" data-pdf="${esc(i.invNo)}" title="พิมพ์"><i class="bi bi-printer"></i></button>${i.status !== 'paid' ? delBtn('invoice', i.invNo, 'ใบแจ้งหนี้ ' + i.invNo) : ''}</td></tr>`), 'ยังไม่มีใบแจ้งหนี้')}</div>`;
  $('#vi-new').onclick = () => newInvoice();
  bindSlipViews(el, 'vendorGetSlip'); bindDel(el);
  const setSt = async (no, st) => { try { okMsg(await api('vendorSetInvoiceStatus', no, st)) && drawVendor(); } catch (e) { fail(e); } };
  $$('[data-pay]', el).forEach(b => b.onclick = async () => { const c = await Swal.fire({ title: `ยืนยันรับชำระ ${b.dataset.pay}?`, showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก' }); if (c.isConfirmed) setSt(b.dataset.pay, 'paid'); });
  $$('[data-void]', el).forEach(b => b.onclick = async () => { const c = await Swal.fire({ icon: 'warning', title: `ยกเลิก ${b.dataset.void}?`, showCancelButton: true, confirmButtonText: 'ยกเลิกใบแจ้งหนี้', cancelButtonText: 'ไม่' }); if (c.isConfirmed) setSt(b.dataset.void, 'void'); });
  $$('[data-pdf]', el).forEach(b => b.onclick = () => printInvoice(inv.find(i => i.invNo === b.dataset.pdf), T.find(t => t.code === inv.find(i => i.invNo === b.dataset.pdf).tenant)));
}
async function newInvoice() {
  const T = VD.dash.tenants.filter(t => t.status !== 'cancelled');
  if (!T.length) return notify('ยังไม่มีร้านค้า', 'warning');
  const planOf = code => VD.plans.find(p => p.code === (T.find(t => t.code === code) || {}).plan) || {};
  const r = await Swal.fire({
    title: 'ออกใบแจ้งหนี้', width: 560,
    html: `<div class="swal-left form-grid"><label class="field"><span>ร้านค้า</span><select class="select" id="iv-t">${T.map(t => `<option value="${esc(t.code)}">${esc(t.name)} (${esc(t.planName)})</option>`).join('')}</select></label>
      <div class="form-grid g2"><label class="field"><span>รอบบิล</span><select class="select" id="iv-m"><option value="1">1 เดือน</option><option value="3">3 เดือน</option><option value="6">6 เดือน</option><option value="12">12 เดือน (ราคารายปี)</option><option value="0">อื่น ๆ (ไม่ต่ออายุ)</option></select></label>
      <label class="field"><span>จำนวนเงิน (บาท)</span><input class="input" type="number" min="0" step="any" id="iv-amt"></label>
      <label class="field"><span>วันที่ออก</span><input class="input" type="date" id="iv-issue" value="${isoDate()}"></label><label class="field"><span>ครบกำหนดชำระ</span><input class="input" type="date" id="iv-due" value="${addDays(isoDate(), 7)}"></label></div>
      <label class="field"><span>รายการ</span><input class="input" id="iv-desc"></label><label class="field"><span>หมายเหตุ (เช่น ช่องทางชำระเงิน)</span><input class="input" id="iv-note"></label></div>`,
    didOpen: () => {
      const fill = () => { const p = planOf(val('iv-t')), m = +val('iv-m'); $('#iv-amt').value = m === 12 ? p.priceYear || p.priceMonth * 12 : (p.priceMonth || 0) * m; $('#iv-desc').value = m ? `ค่าบริการระบบสต็อก แพ็กเกจ ${p.name || ''} ${m} เดือน` : ''; };
      $('#iv-t').onchange = fill; $('#iv-m').onchange = fill; fill();
    },
    showCancelButton: true, confirmButtonText: 'ออกใบแจ้งหนี้', cancelButtonText: 'ยกเลิก', showLoaderOnConfirm: true,
    preConfirm: async () => {
      try { const res = await api('vendorSaveInvoice', { tenant: val('iv-t'), amount: val('iv-amt'), extendMonths: val('iv-m'), issueDate: val('iv-issue'), dueDate: val('iv-due'), description: val('iv-desc'), note: val('iv-note') });
        if (!res.success) return Swal.showValidationMessage(res.message); return res; } catch (e) { return Swal.showValidationMessage(e.message); }
    },
  });
  if (r.isConfirmed) { notify(r.value.message); drawVendor(); }
}
function printInvoice(i, t) {
  if (!i) return;
  t = t || {};
  const cell = 'font-size:11px;padding:7px 9px;border:1px solid #e6e0d5';
  renderPdf(pdfHeader('ใบแจ้งหนี้ (Invoice)', `เลขที่ ${i.invNo}`) + `
    <div style="display:flex;gap:18px;font-size:11px;margin-bottom:14px"><div style="flex:1;border:1px solid #e6e0d5;border-radius:6px;padding:8px 10px"><b>ลูกค้า</b><br>${esc(t.name || i.tenant)}${t.contactName ? `<br>${esc(t.contactName)}` : ''}${t.contactPhone ? `<br>โทร ${esc(t.contactPhone)}` : ''}${t.contactEmail ? `<br>${esc(t.contactEmail)}` : ''}</div>
      <div style="width:200px;border:1px solid #e6e0d5;border-radius:6px;padding:8px 10px"><b>วันที่</b> ${fmtDate(i.issueDate)}<br><b>ครบกำหนด</b> ${fmtDate(i.dueDate)}<br><b>สถานะ</b> ${i.status === 'paid' ? 'ชำระแล้ว' : i.status === 'void' ? 'ยกเลิก' : 'รอชำระ'}</div></div>
    <table style="width:100%;border-collapse:collapse"><thead><tr><th style="${cell};background:#ece4d6;text-align:left">รายการ</th><th style="${cell};background:#ece4d6;text-align:right;width:160px">จำนวนเงิน (บาท)</th></tr></thead>
      <tbody><tr><td style="${cell}">${esc(i.description)}</td><td style="${cell};text-align:right">${fmt(i.amount)}</td></tr>
      <tr><td style="${cell};text-align:right;background:#faf8f4"><b>รวมทั้งสิ้น</b></td><td style="${cell};text-align:right;background:#faf8f4"><b>${fmt(i.amount)}</b></td></tr></tbody></table>
    ${i.note ? `<div style="font-size:11px;margin-top:12px"><b>หมายเหตุ:</b> ${esc(i.note)}</div>` : ''}`, i.invNo, 'portrait');
}
async function vAnn(el) {
  const list = await api('vendorGetAnnouncements');
  el.innerHTML = `<div class="list-head"><span class="muted">ประกาศจะแสดงเป็นแถบด้านบนในแอปของทุกร้านค้า</span><button class="btn btn-primary btn-sm" id="va-new"><i class="bi bi-plus-lg"></i> สร้างประกาศ</button></div>
    <div class="card p0">${table([['วันที่'], ['หัวข้อ'], ['ประเภท'], ['แสดงถึง'], ['สถานะ'], ['']], list.map(a => `<tr><td class="nowrap">${fmtTs(a.ts)}</td><td><b>${esc(a.title)}</b><br><small class="muted">${esc(a.body)}</small></td>
      <td>${esc(a.level)}</td><td>${a.until ? fmtDate(a.until) : '-'}</td><td>${a.active ? '<span class="badge pst-ok">แสดง</span>' : '<span class="badge pst-muted">ซ่อน</span>'}</td>
      <td class="nowrap"><button class="btn btn-ghost btn-sm btn-icon" data-ae="${a.id}"><i class="bi bi-pencil"></i></button><button class="btn btn-ghost btn-sm btn-icon" data-ad="${a.id}"><i class="bi bi-trash3"></i></button></td></tr>`), 'ยังไม่มีประกาศ')}</div>`;
  const edit = async a => {
    const r = await Swal.fire({ title: a.id ? 'แก้ไขประกาศ' : 'สร้างประกาศ', width: 560,
      html: `<div class="swal-left form-grid"><label class="field"><span>หัวข้อ</span><input class="input" id="an-t" value="${esc(a.title || '')}"></label>
        <label class="field"><span>รายละเอียด</span><textarea class="input" id="an-b" rows="3">${esc(a.body || '')}</textarea></label>
        <div class="form-grid g2"><label class="field"><span>ประเภท</span><select class="select" id="an-l">${['info', 'warning', 'success', 'error'].map(l => `<option ${l === a.level ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>แสดงถึงวันที่</span><input type="date" class="input" id="an-u" value="${esc(a.until || '')}"></label></div>
        <label class="check"><input type="checkbox" id="an-a" ${a.active !== false ? 'checked' : ''}> แสดงประกาศ</label></div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก',
      preConfirm: () => ({ id: a.id, title: val('an-t'), body: val('an-b'), level: val('an-l'), until: val('an-u'), active: $('#an-a').checked }) });
    if (r.isConfirmed) try { okMsg(await api('vendorSaveAnnouncement', r.value)) && drawVendor(); } catch (e) { fail(e); }
  };
  $('#va-new').onclick = () => edit({});
  $$('[data-ae]', el).forEach(b => b.onclick = () => edit(list.find(a => a.id === b.dataset.ae)));
  $$('[data-ad]', el).forEach(b => b.onclick = async () => { const c = await Swal.fire({ icon: 'warning', title: 'ลบประกาศนี้?', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก' }); if (c.isConfirmed) try { okMsg(await api('vendorDeleteAnnouncement', b.dataset.ad)) && drawVendor(); } catch (e) { fail(e); } });
}
async function vTickets(el) {
  const list = await api('vendorGetTickets');
  el.innerHTML = `<div class="ticket-list">${list.length ? list.map(k => `<div class="card ticket"><div class="list-head"><div><b>${esc(k.subject)}</b><br><small class="muted">${esc(k.tenantName)} · ${esc(k.user)} · ${fmtTs(k.ts)}</small></div>
      <span class="badge pst-${k.status === 'closed' ? 'muted' : k.status === 'answered' ? 'ok' : 'warn'}">${k.status === 'closed' ? 'ปิดแล้ว' : k.status === 'answered' ? 'ตอบแล้ว' : 'รอตอบ'}</span></div>
      <p>${esc(k.body)}</p>${k.reply ? `<div class="reply"><i class="bi bi-reply"></i> ${esc(k.reply)}</div>` : ''}
      <div class="row-gap" style="justify-content:flex-end"><button class="btn btn-ghost btn-sm" data-close="${k.id}">ปิดเรื่อง</button><button class="btn btn-primary btn-sm" data-reply="${k.id}"><i class="bi bi-reply"></i> ตอบกลับ</button>${delBtn('ticket', k.id, 'เรื่องนี้')}</div></div>`).join('')
    : empty('ยังไม่มีเรื่องที่ลูกค้าแจ้ง')}</div>`;
  bindDel(el);
  $$('[data-reply]', el).forEach(b => b.onclick = async () => {
    const k = list.find(x => x.id === b.dataset.reply);
    const r = await Swal.fire({ title: `ตอบ: ${k.subject}`, input: 'textarea', inputValue: k.reply, showCancelButton: true, confirmButtonText: 'ส่งคำตอบ', cancelButtonText: 'ยกเลิก' });
    if (r.isConfirmed) try { okMsg(await api('vendorReplyTicket', k.id, r.value, 'answered')) && drawVendor(); } catch (e) { fail(e); }
  });
  $$('[data-close]', el).forEach(b => b.onclick = async () => { const k = list.find(x => x.id === b.dataset.close); try { okMsg(await api('vendorReplyTicket', k.id, k.reply, 'closed')) && drawVendor(); } catch (e) { fail(e); } });
}
async function vLeads(el) {
  const list = await api('vendorGetLeads');
  const LS = { new: ['ใหม่', 'warn'], contacted: ['ติดต่อแล้ว', 'blue'], converted: ['เป็นลูกค้าแล้ว', 'ok'], lost: ['ไม่สนใจ', 'muted'] };
  if (!VD.plans.length) VD.plans = await api('vendorGetPlans');
  el.innerHTML = `<div class="card p0">${table([['วันที่'], ['ชื่อ'], ['ธุรกิจ'], ['ติดต่อ'], ['แพ็กเกจ'], ['ข้อความ'], ['สถานะ'], ['']],
    list.map(l => `<tr><td class="nowrap">${fmtTs(l.ts)}</td><td class="strong">${esc(l.name)}</td><td>${esc(l.business || '-')}</td>
      <td class="nowrap">${l.phone ? `<a href="tel:${esc(l.phone)}">${esc(l.phone)}</a><br>` : ''}${l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : ''}</td><td>${esc(l.plan || '-')}</td>
      <td class="small">${esc(l.message || '')}${l.note ? `<br><em class="muted">${esc(l.note)}</em>` : ''}</td><td><span class="badge pst-${(LS[l.status] || ['', 'muted'])[1]}">${(LS[l.status] || [l.status])[0]}</span></td>
      <td class="nowrap"><button class="btn btn-ghost btn-sm" data-ls="${l.id}">สถานะ</button>${l.status !== 'converted' ? ` <button class="btn btn-primary btn-sm" data-conv="${l.id}">สร้างร้าน</button>` : ''} ${delBtn('lead', l.id, 'ผู้สนใจ ' + l.name)}</td></tr>`), 'ยังไม่มีผู้สนใจ — แชร์หน้าขายระบบเพื่อรับรายชื่อ')}</div>`;
  bindDel(el);
  $$('[data-ls]', el).forEach(b => b.onclick = async () => {
    const l = list.find(x => x.id === b.dataset.ls);
    const r = await Swal.fire({ title: l.name, html: `<div class="swal-left form-grid"><label class="field"><span>สถานะ</span><select class="select" id="ld-s">${Object.entries(LS).map(([v, [t]]) => `<option value="${v}" ${v === l.status ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field"><span>บันทึก</span><textarea class="input" id="ld-n" rows="3">${esc(l.note)}</textarea></label></div>`, showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', preConfirm: () => [val('ld-s'), val('ld-n')] });
    if (r.isConfirmed) try { okMsg(await api('vendorUpdateLead', l.id, r.value[0], r.value[1])) && drawVendor(); } catch (e) { fail(e); }
  });
  $$('[data-conv]', el).forEach(b => b.onclick = () => {
    const l = list.find(x => x.id === b.dataset.conv);
    const code = String(l.business || l.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
    editTenant(null, { leadId: l.id, code: code.length >= 2 ? code : '', name: l.business || l.name, contactName: l.name, contactPhone: l.phone, contactEmail: l.email, plan: l.plan || (VD.plans[0] || {}).code });
  });
}

// ---------------------------------------------------------------- หน้าเข้าสู่ระบบ: ร้านค้า (รหัสร้าน)
(async function loginShop() {
  const form = $('#login-form'); if (!form) return;
  const box = document.createElement('div'); box.className = 'login-shop';
  $('h2', form).before(box);
  const sw = () => Swal.fire({ title: 'เข้าสู่ระบบของร้านค้า', input: 'text', inputValue: TENANT, inputPlaceholder: 'รหัสร้าน เช่น clinic-abc', inputLabel: 'รหัสร้านอยู่ในลิงก์ที่ได้รับจากผู้ให้บริการ (?shop=...)',
    inputAttributes: { autocapitalize: 'none' }, showCancelButton: true, confirmButtonText: 'ไปที่ร้าน', cancelButtonText: 'ยกเลิก', showDenyButton: !!TENANT, denyButtonText: 'ระบบหลัก' })
    .then(r => { if (r.isConfirmed && r.value.trim()) location.href = location.pathname + '?shop=' + encodeURIComponent(r.value.trim().toLowerCase()); else if (r.isDenied) location.href = location.pathname + '?shop=main'; });
  if (!TENANT) { box.innerHTML = '<button type="button" class="link small" id="ls-sw"><i class="bi bi-shop"></i> มีรหัสร้าน? เข้าสู่ระบบของร้านค้า</button>'; $('#ls-sw').onclick = sw; return; }
  box.innerHTML = `<div class="shop-chip"><i class="bi bi-shop"></i> <span id="ls-name">${esc(TENANT)}</span> <button type="button" class="link small" id="ls-sw">เปลี่ยน</button></div>`;
  $('#ls-sw').onclick = sw;
  try {
    const t = await api('resolveTenant', TENANT);
    if (!t.exists) { $('#ls-name').innerHTML = `<span class="neg">ไม่พบร้าน "${esc(TENANT)}"</span>`; return; }
    $('#ls-name').textContent = t.name;
    $('.login-form-wrap h2') && ($$('.login-brand h1').forEach(h => { h.textContent = t.name; }));
    if (t.logo) $$('.login-logo, .login-logo-sm').forEach(i => { i.src = t.logo; });
    if (/^#[0-9a-f]{6}$/i.test(t.color || '')) document.documentElement.style.setProperty('--blue', t.color);
    $$('.login-brand p').forEach(p => { p.textContent = 'ระบบจัดการสต็อกสินค้า'; });
    document.title = t.name + ' · Stock';
  } catch (e) {}
})();

// ---------------------------------------------------------------- เริ่ม: app.js เปิดแอปไปก่อนแล้ว (ถ้ามีเซสชัน) → เติมส่วนเสริม
if (S.session && S.session.token && !$('#app-view').classList.contains('hidden')) proStart();
else renderPage();
