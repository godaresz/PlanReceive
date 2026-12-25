const v = new URL(import.meta.url).search;
const L = await import('./logic.js' + v);
const X = await import('./xlsx.js' + v);
const M = await import('./marks.js' + v);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DEMO = new URLSearchParams(location.search).has('demo');

const state = { data: null, error: '', rows: null, done: false, wh: '', q: '', open: new Map(), picked: new Set(), jobs: [], marks: {}, marksOk: true };
let visible = [];                                 // trucks on screen, in order
try { state.wh = localStorage.getItem('mr_wh') || ''; } catch { /* storage blocked */ }

async function load() {
  try {
    const res = await fetch(`data/${DEMO ? 'demo' : 'latest'}.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (DEMO) data.at = new Date().toISOString();
    if (data.at !== state.data?.at) {
      const rows = data.at ? L.parseCsv(data.csv) : null;
      state.data = data; state.rows = rows;
    }
    state.error = '';
  } catch (e) {
    state.error = e.message || String(e);
  }
  render();
}

const mark = text => {
  const words = state.q.trim().split(/\s+/).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return esc(text);
  return String(text).split(new RegExp(`(${words.join('|')})`, 'ig')).map((p, i) => (i % 2 ? `<mark>${esc(p)}</mark>` : esc(p))).join('');
};
const stamp = ms => `${L.fmtDate(ms)} ${L.fmtTime(ms)}`;
const copyBtn = text => `<button type="button" class="copy" data-copy="${esc(text)}" title="แตะเพื่อคัดลอก">${mark(text)}</button>`;

function dueHtml(j) {
  if (j.right === null) return `<span class="unread">อ่าน Due ไม่ได้ (${esc(j.rawDue || 'ว่าง')}) ตรวจสอบเอง</span>`;
  return `<span>Due ในระบบ <s>${stamp(j.due)}</s></span> <span>ที่ถูก (ตาม Part Tag / DN) <b>${stamp(j.right)}</b></span>`;
}
// the right due on the card, so it can be compared with the Part Tag / DN without opening the truck
function rightHtml(g) {
  if (!g.rights.length) return '';
  const more = g.rights.length > 2 ? ` และอีก ${g.rights.length - 2} เวลา` : '';
  return `<span class="right"><span>Due ที่ถูก</span> ${g.rights.slice(0, 2).map(x => `<b>${rolled(x, g.jobs.find(j => j.right === x).due)}</b>`).join(' ')}${more}</span>`;
}
// The last digit of the year rolls from the system's wrong one to the right one
function rolled(right, due) {
  const old = String(new Date(due).getUTCFullYear()).slice(-1), date = L.fmtDate(right);
  return `${date.slice(0, -1)}<i class="yr" data-old="${old}"><u>${date.slice(-1)}</u></i> ${L.fmtTime(right)}`;
}
const whClass = wh => ({ WH1: 'w1', WH4: 'w4' }[wh] || 'w0');
const etaHtml = at => (at === null ? '' : `<span class="eta" data-at="${at}"></span>`);   // text is filled by tick()

function rowHtml(j, g) {
  return `<tr class="job"><td>${copyBtn(j.order)}</td><td class="part">${copyBtn(j.part)}</td><td class="name">${mark(j.partName)}</td>
    <td class="n box" data-l="" data-q="${j.qty}">${j.box} ${j.rack ? '<span class="rk">Rack</span>' : 'กล่อง'}</td><td class="n qty">${j.qty}</td><td class="dock" data-l="Dock">${esc(j.dock)}</td>
    ${g.sameDue ? '' : `<td class="due-c">${dueHtml(j)}</td>`}
    ${state.done ? `<td class="stat"><span class="${j.web ? 'web' : 'done'}">${j.web ? '' : '✓ '}${esc(j.status)}</span> ${j.received ? stamp(j.received) : ''}</td>` : ''}</tr>`;
}

// Always the whole supplier on this truck, also while a search shows only part of it
const wholeSupplier = (key, sup) => state.jobs.filter(j => L.truckKey(j) === key && j.supplier === sup && (state.done ? j.web : !j.done));
function actHtml(g) {
  const btns = g.suppliers.map(s => [s, wholeSupplier(g.key, s).length]).filter(([, n]) => n).map(([s, n]) =>
    `<button type="button" class="${state.done ? 'undo' : 'recv'}" data-sup="${esc(s)}">${state.done ? `ยกเลิกรับ ${esc(s)}` : `รับแล้วทั้ง ${esc(s)}`} ${n} รายการ</button>`);
  // who pressed, once per supplier and press
  const who = !state.done ? [] : [...new Set(g.jobs.filter(j => j.by).map(j =>
    `${g.suppliers.length > 1 ? esc(j.supplier) + ' ' : ''}รับโดย <b>${esc(j.by)} ${esc(j.byName)}</b> <span class="nw">${stamp(j.byAt)}</span>`))];
  return (who.length ? `<p class="by">${who.join('<br>')}</p>` : '') + (btns.length ? `<div class="act">${btns.join('')}</div>` : '');
}

function truckHtml(g, isOpen) {
  const cols = 6 + (g.sameDue ? 0 : 1) + (state.done ? 1 : 0);
  let last = null;
  const rows = g.jobs.map(j => {
    const head = g.suppliers.length > 1 && j.supplier !== last ? `<tr class="sup"><td colspan="${cols}">${mark(j.supplier)}</td></tr>` : '';
    last = j.supplier;
    return head + rowHtml(j, g);
  }).join('');
  const truck = [g.carrier, g.truckNo && `คันที่ ${g.truckNo}`, g.plate && `ทะเบียน ${g.plate}`, g.truckType].filter(Boolean);
  return `<details class="truck" data-key="${esc(g.key)}" ${isOpen ? 'open' : ''}>
    <summary>
      <button type="button" class="pick" role="checkbox" aria-checked="${state.picked.has(g.key)}" aria-label="เลือกรถ ${esc(g.wh)} ${esc(g.suppliers.join(', '))} เพื่อดึง Excel"></button>
      <span class="when ${whClass(g.wh)}"><b>${g.arrival === null ? '--:--' : L.fmtTime(g.arrival)}</b> <span class="wh">${esc(g.wh)}</span></span>
      <span class="who"><strong>${g.suppliers.map(mark).join(', ')}${g.docks.length ? ` <span class="dk">Dock ${g.docks.map(mark).join(', ')}</span>` : ''}</strong>
        <span>${truck.map(mark).join(' · ')}</span><br>${state.done ? '' : etaHtml(g.arrival)} ${g.late ? '<span class="late">ถึงเวลาแล้ว ยังไม่รับ</span>' : ''}${state.done && g.jobs.some(j => j.web) ? '<span class="web">ในระบบยังไม่รับ</span>' : ''}</span>
      ${rightHtml(g)}
      <span class="counts"><span class="count"><b>${g.jobs.length}</b>รายการ</span>${g.racks ? `<span class="count rack"><b>${g.racks}</b>Rack</span>` : ''}${g.boxes || !g.racks ? `<span class="count"><b>${g.boxes}</b>กล่อง</span>` : ''}</span><i class="chev"></i>
    </summary>
    <div class="body">${g.sameDue ? `<p class="due">${dueHtml(g.jobs[0])}</p>` : ''}${actHtml(g)}
      <table><thead><tr><th>Order No.</th><th>Part No.</th><th>ชื่อ Part</th><th class="n">จำนวน</th><th class="n">ชิ้น</th><th>Dock</th>
      ${g.sameDue ? '' : '<th>Due Date</th>'}${state.done ? '<th>สถานะ</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
  </details>`;
}

const seg = (el, items, current) => {
  const html = items.map(([val, label]) => `<button type="button" data-v="${esc(val)}" aria-pressed="${val === current}">${esc(label)}</button>`).join('');
  if (el.dataset.html === html) return;           // keep keyboard focus on refresh
  const focused = el.contains(document.activeElement) ? document.activeElement.dataset.v : null;
  el.innerHTML = html; el.dataset.html = html;
  if (focused !== null) [...el.children].find(b => b.dataset.v === focused)?.focus();
};

function renderAlert(ageMin) {
  const a = $('alert');
  let text = '', bad = false;
  if (state.error) {
    bad = true;
    text = `โหลดข้อมูลไม่ได้ (${state.error}) ${state.rows ? 'ที่เห็นคือข้อมูลล่าสุดที่โหลดได้' : 'ระบบจะลองใหม่เองทุก 1 นาที'}`;
  } else if (state.rows && ageMin > L.STALE_MIN) {
    const age = ageMin < 120 ? `${Math.floor(ageMin)} นาที` : `${Math.floor(ageMin / 60)} ชั่วโมง`;
    text = `ข้อมูลไม่อัปเดตมา ${age} ตรวจว่า Excel ที่ดาวน์โหลดยังเปิดอยู่ ก่อนใช้รายการนี้`;
  }
  if (!state.marksOk) text += `${text ? ' · ' : ''}เชื่อมต่อสถานะที่กดบนเว็บไม่ได้ งานที่เพื่อนกดรับแล้วอาจยังแสดงเป็นค้าง`;
  a.hidden = !text; a.textContent = text; a.classList.toggle('bad', bad);
}

// ---- the queue of trucks still to receive, first in line at the dock ----
function truckSvg(g) {
  const name = g.suppliers[0] + (g.suppliers.length > 1 ? ` +${g.suppliers.length - 1}` : '');
  const semi = /SEMI|40/i.test(g.truckType), box = Math.max(semi ? 112 : 70, name.length * 12 + 18), w = box + 36;
  const wheel = x => `<circle cx="${x}" cy="43" r="6.5" class="tyre"/><circle cx="${x}" cy="43" r="2.5" class="hub"/>`;
  return `<svg width="${w}" height="52" viewBox="0 0 ${w} 52" aria-hidden="true"><path class="cab" d="M2 42V26l8-14h19v30z"/><path class="glass" d="M8 25l5-9h9v9z"/>
    <rect class="chassis" x="26" y="37" width="${box + 8}" height="5"/><rect class="van" x="33" y="3" width="${box}" height="35" rx="2"/>
    <text x="${33 + box / 2}" y="27" text-anchor="middle">${esc(name)}</text>${wheel(14)}${wheel(w - 14)}${semi ? wheel(w - 30) : ''}</svg>`;
}
let lastLane = '';
function renderLane(jobs, now) {
  const queue = L.groupTrucks(L.filterJobs(jobs, { wh: state.wh }, now), now);
  const next = queue.find(g => g.arrival > now), late = queue.filter(g => g.late).length;
  $('lane').hidden = !queue.length;
  const html = `<p class="next">${late ? `<span class="due-now">ถึงเวลาแล้ว ยังไม่รับ <b>${late}</b> คัน</span>` : ''}${next ? `<span>คันต่อไป <b>${esc(next.suppliers.join(', '))}</b> ${etaHtml(next.arrival)}</span>` : ''}</p>
    <div class="road"><ol>${queue.map((g, i) => `<li style="--i:${Math.min(i, 9)}"><button type="button" class="${whClass(g.wh)}${g.late ? ' is-late' : ''}" data-go="${esc(g.key)}" title="ดูรายการของรถคันนี้">${truckSvg(g)}<span class="sr">${esc(g.suppliers.join(', '))}</span>
      <span><b>${g.arrival === null ? '--:--' : L.fmtTime(g.arrival)}</b> ${esc(g.wh)}${g.arrival !== null && Math.floor(g.arrival / L.DAY) !== Math.floor(now / L.DAY) ? ` · ${L.fmtDate(g.arrival).slice(0, 5)}` : ''}</span></button></li>`).join('')}</ol></div>`;
  if (html === lastLane) return;
  const x = $('lane').querySelector('.road')?.scrollLeft || 0;
  $('lane').innerHTML = html; lastLane = html;
  $('lane').querySelector('.road').scrollLeft = x;
}
$('lane').addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  const key = b.dataset.go;
  state.done = false; state.q = $('q').value = ''; state.open.set(key, true); render();
  const card = [...document.querySelectorAll('.truck')].find(t => t.dataset.key === key); if (!card) return;
  card.open = true; card.classList.add('just', 'found'); setTimeout(() => card.classList.remove('found'), 1600);
  card.style.scrollMarginTop = `${document.querySelector('.tools').offsetHeight + 8}px`;   // below the sticky search bar
  card.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  card.querySelector('summary').focus({ preventScroll: true });
});
// Countdowns live outside the list's HTML, so they move without redrawing it
function tick() {
  const now = L.thaiNow();
  document.querySelectorAll('.eta').forEach(e => {
    const t = L.countdown(+e.dataset.at, now);
    if (e.textContent !== t) e.textContent = t;
    e.classList.toggle('soon', +e.dataset.at - now < 3600000);
  });
}
setInterval(tick, 5000);

// Totals of what is on screen (tab, warehouse and search), and how far the receiving is
function renderTotal(t, left, got) {
  const n = x => x.toLocaleString('en-US'), all = left.items + got.items;
  const of = [['รายการ', 'items'], ['Rack', 'racks'], ['กล่อง', 'boxes']].filter(([, k]) => k !== 'racks' || left[k] + got[k])
    .map(([label, k]) => `<span class="nw"><b>${n(got[k])}</b> จาก ${n(left[k] + got[k])} ${label}</span>`).join(' · ');
  $('total').hidden = !t.trucks;
  const html = `<span class="t-name">${state.done ? 'รับแล้ว' : 'ค้าง'}ทั้งหมด${state.q.trim() ? 'ที่ค้นเจอ' : ''}${state.wh ? ` ${esc(state.wh)}` : ''}</span>
    <span class="t-nums">${[['คัน', t.trucks], ['รายการ', t.items], ['Rack', t.racks], ['กล่อง', t.boxes]].filter(([k, v]) => v || k !== 'Rack').map(([k, v]) => `<span${k === 'Rack' ? ' class="rack"' : ''}><b>${n(v)}</b> ${k}</span>`).join('')}</span>
    <span class="t-got">รับแล้ว ${of}<i><u style="width:${all ? got.items / all * 100 : 0}%"></u></i></span>`;
  if ($('total').dataset.html !== html) { $('total').innerHTML = html; $('total').dataset.html = html; }
}

let lastHtml = '', introDone = false;
function render() {
  const now = L.thaiNow();
  const at = state.data?.at ? Date.parse(state.data.at) : null;
  renderAlert(at ? (Date.now() - at) / 60000 : 0);
  $('updated').innerHTML = at ? `ข้อมูลเมื่อ <b>${L.fmtTime(L.thaiNow(at))}</b> ${L.dayLabel(L.thaiNow(at), now)}${DEMO ? ' (ตัวอย่าง)' : ''}` : '';

  const jobs = state.jobs = state.rows ? L.applyMarks(L.buildJobs(state.rows, now), state.marks) : [];
  const whs = [...new Set(jobs.map(j => j.wh))].sort();
  if (state.wh && !whs.includes(state.wh)) whs.push(state.wh);
  const sum = done => L.sumTrucks(L.groupTrucks(L.filterJobs(jobs, { done, wh: state.wh, q: state.q }, now), now));
  const left = sum(false), got = sum(true);
  seg($('tabs'), [['0', `ค้าง ${left.items}`], ['1', `รับแล้ว ${got.items}`]], state.done ? '1' : '0');
  seg($('whs'), [['', 'ทุกคลัง'], ...whs.map(w => [w, w])], state.wh);

  const shown = L.filterJobs(jobs, state, now);
  const groups = L.groupTrucks(shown, now, state.done);
  visible = groups; renderXls(); renderTotal(state.done ? got : left, left, got);
  let html = '', day = null;
  groups.forEach(g => {
    const label = L.dayLabel(g.arrival, now);
    if (label !== day) { html += `<h2 class="day ${label.startsWith('วันนี้') ? 'today' : ''}">รถเข้า ${label}<span>${groups.filter(x => L.dayLabel(x.arrival, now) === label).length} คัน</span></h2>`.replace('รถเข้า ยังไม่', 'ยังไม่'); day = label; }
    html += truckHtml(g, state.q.trim() ? true : state.open.get(g.key) ?? groups.length === 1);
  });
  if (!groups.length) html = emptyHtml(jobs);
  if (html !== lastHtml) { $('list').innerHTML = html; lastHtml = html; }
  renderLane(jobs, now); tick();
  if (state.rows && !introDone) {                 // the trucks drive in and the years roll once, on opening the page
    introDone = true; document.body.classList.add('intro');
    setTimeout(() => document.body.classList.remove('intro'), 2600);
  }
}

function emptyHtml(jobs) {
  const box = (t, p) => `<div class="empty"><b>${t}</b><p>${p}</p></div>`;
  if (!state.rows) return state.error ? '' : box(state.data ? 'ยังไม่มีข้อมูล' : 'กำลังโหลด', state.data ? 'รอ Excel ส่งข้อมูลรอบแรก' : '');
  if (state.q.trim()) return box(`ไม่พบ "${esc(state.q.trim())}"`, 'ลองพิมพ์เลขบางส่วน หรือดูอีกแท็บ');
  if (state.done) return box('ยังไม่มีงานที่รับแล้ว', `แสดงเฉพาะรถที่เข้าใน ${L.DONE_KEEP_DAYS} วันล่าสุด`);
  return box('ไม่มีงานค้าง', jobs.length ? `รับครบแล้ว${state.wh ? ' ใน ' + esc(state.wh) : ''}` : 'ไม่พบงานที่ Due Date ผิดในข้อมูลล่าสุด');
}

function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(window.toastTimer); window.toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2000);
}

function stampReceived(sup) {
  $('stamp').innerHTML = `<div><b>รับแล้ว</b><span>${esc(sup)} · ${L.fmtTime(L.thaiNow())}</span></div>`;
  $('stamp').hidden = false;
  clearTimeout(window.stampTimer); window.stampTimer = setTimeout(() => { $('stamp').hidden = true; }, 1300);
}

// Ticked trucks that are on screen; nothing ticked = everything on screen
function toExport() {
  const picked = visible.filter(g => state.picked.has(g.key));
  return { groups: picked.length ? picked : visible, picked: picked.length };
}
function renderXls() {
  const { groups, picked } = toExport();
  $('xls').disabled = !groups.length;
  $('xls').textContent = picked ? `ดึง Excel ${picked} คัน` : `ดึง Excel ที่${state.done ? 'รับแล้ว' : 'ค้าง'}`;
  $('xlsAll').disabled = !everyStatus().length;
}
// Pending and received together, by truck; follows the warehouse and the search, not the tab or the ticks
function everyStatus() {
  const now = L.thaiNow(), get = done => L.filterJobs(state.jobs, { done, wh: state.wh, q: state.q }, now);
  return L.groupTrucks([...get(false), ...get(true)], now);
}
$('xls').addEventListener('click', () => saveXlsx(toExport().groups, state.done ? 'รับแล้ว' : 'Manual Receive', X.exportColumns(state.done), ''));
$('xlsAll').addEventListener('click', () => saveXlsx(everyStatus(), 'ทุกสถานะ', X.exportColumns(true, true), 'All_'));
function saveXlsx(groups, sheet, columns, tag) {
  const jobs = groups.flatMap(g => g.jobs);
  if (!jobs.length) return;
  const file = X.buildXlsx(sheet, columns, jobs);
  const at = L.thaiNow(), a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([file], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `ManualReceive_${tag}${L.fmtDate(at).split('/').reverse().join('')}_${L.fmtTime(at).replace(':', '')}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(`ดึง Excel ${groups.length} คัน ${jobs.length} รายการ`);
}

// ---- mark a whole supplier as received (or take it back) ----
const saved = key => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
let job = null;                                   // what the open dialog is about
function ask(key, sup) {
  const items = wholeSupplier(key, sup), g = L.groupTrucks(items, L.thaiNow())[0];
  if (!g) return;
  job = { items: items.map(L.itemKey), undo: state.done, sup };
  const amount = [`${items.length} รายการ`, g.racks && `${g.racks} Rack`, g.boxes && `${g.boxes} กล่อง`].filter(Boolean).join(' · ');
  $('dlgTitle').textContent = job.undo ? `ยกเลิกรับ ${sup}?` : `รับแล้วทั้ง ${sup}?`;
  $('dlgText').innerHTML = `<b>${amount}</b><br>${esc(g.wh)} รถเข้า ${g.arrival === null ? 'ยังไม่ระบุเวลา' : stamp(g.arrival)}${g.truckNo ? ` คันที่ ${esc(g.truckNo)}` : ''}${g.docks.length ? `<br>Dock <b>${esc(g.docks.join(', '))}</b>` : ''}${rightHtml(g)}`
    + (!job.undo && g.arrival > L.thaiNow() ? '<span class="warn">รถคันนี้ยังไม่ถึงเวลาเข้า</span>' : '');
  $('dlgNote').textContent = job.undo ? 'รายการจะกลับไปแท็บ "ค้าง"' : 'ปุ่มนี้แค่บอกทีม ยังต้อง Manual Receive ในระบบด้วย';
  $('dlgOk').textContent = job.undo ? 'ยกเลิกรับ' : 'รับแล้ว';
  $('emp').value = saved('mr_emp'); $('empName').value = saved('mr_name'); $('dlgErr').textContent = '';
  $('dlg').showModal();
  ($('emp').value ? $('empName').value ? $('dlgOk') : $('empName') : $('emp')).focus();
}
const why = e => (e.code === 'permission-denied' ? 'Firebase ไม่รับการบันทึก ตรวจ Rules' : 'ยืนยันการบันทึกไม่ได้ ตรวจอินเทอร์เน็ต แล้วดูในรายการก่อนกดใหม่');
$('dlgForm').addEventListener('submit', async e => {
  e.preventDefault();
  const by = $('emp').value.replace(/\s/g, '').toUpperCase(), name = $('empName').value.trim().replace(/\s+/g, ' '), now = job;
  if (!M.CODE.test(by)) { $('dlgErr').textContent = by ? 'รหัสพนักงานไม่ถูกแบบ ตัวอย่าง L150081' : 'ใส่รหัสพนักงาน'; $('emp').focus(); return; }
  if (!/^\S{2,} \S{2,}/.test(name)) { $('dlgErr').textContent = 'ใส่ชื่อและนามสกุล เว้นวรรคตรงกลาง'; $('empName').focus(); return; }
  $('dlgOk').disabled = true; $('dlgErr').textContent = '';
  try {
    const fresh = state.data?.at && Date.now() - Date.parse(state.data.at) < L.STALE_MIN * 60000;
    await (now.undo ? M.undo(now.items, { by, name }) : M.receive(now.items, { by, name }, fresh ? new Set(state.jobs.filter(j => !j.done || j.web).map(L.itemKey)) : null));
    try { localStorage.setItem('mr_emp', by); localStorage.setItem('mr_name', name); } catch { /* storage blocked */ }
    $('dlg').close();
    if (!now.undo) stampReceived(now.sup);
    toast(now.undo ? `ยกเลิกรับ ${now.sup} แล้ว` : `รับ ${now.sup} แล้ว ${now.items.length} รายการ`);
  } catch (err) { $('dlgErr').textContent = why(err); }
  $('dlgOk').disabled = false;
});
$('helpBtn').addEventListener('click', () => { $('help').showModal(); $('help').querySelector('.help-in').scrollTop = 0; });
$('helpClose').addEventListener('click', () => $('help').close());
$('help').addEventListener('click', e => { if (e.target === $('help')) $('help').close(); });   // tap outside
$('dlgNo').addEventListener('click', () => $('dlg').close());

$('q').addEventListener('input', e => { state.q = e.target.value; render(); });
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { state.done = b.dataset.v === '1'; render(); } });
$('whs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  state.wh = b.dataset.v;
  try { localStorage.setItem('mr_wh', state.wh); } catch { /* storage blocked */ }
  render();
});
$('list').addEventListener('click', async e => {
  const pick = e.target.closest('.pick');
  if (pick) {
    e.preventDefault();                           // do not open the truck
    const key = pick.closest('.truck').dataset.key;
    if (!state.picked.delete(key)) state.picked.add(key);
    pick.setAttribute('aria-checked', state.picked.has(key));
    lastHtml = ''; renderXls();
    return;
  }
  const act = e.target.closest('[data-sup]');
  if (act) { ask(act.closest('.truck').dataset.key, act.dataset.sup); return; }
  const sum = e.target.closest('summary');
  if (sum) sum.parentElement.classList.add('just');
  if (sum && !state.q.trim()) state.open.set(sum.parentElement.dataset.key, !sum.parentElement.open);
  const b = e.target.closest('[data-copy]'); if (!b) return;
  let ok = true;
  try { await navigator.clipboard.writeText(b.dataset.copy); } catch { ok = false; }
  toast(ok ? `คัดลอก ${b.dataset.copy} แล้ว` : 'คัดลอกไม่ได้ กดค้างที่เลขแทน');
});

render();
load();
let offTimer = 0;
M.start({
  marks: m => { state.marks = m; render(); },
  online: ok => {                                 // short drops are normal, warn after 8 s
    clearTimeout(offTimer);
    if (ok) { if (!state.marksOk) { state.marksOk = true; render(); } } else offTimer = setTimeout(() => { state.marksOk = false; render(); }, 8000);
  },
}, DEMO);
// ---- how many devices have this page open ----
function deviceId() {
  const make = () => Math.random().toString(36).slice(2, 14).padEnd(8, '0');
  try { const id = localStorage.getItem('mr_dev') || make(); localStorage.setItem('mr_dev', id); return id; } catch { return make(); }
}
const phone = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
M.presence({ d: deviceId(), m: phone }, list => {
  $('online').hidden = !list?.length;
  if (!list?.length) return;
  const n = L.countDevices(list);
  $('online').innerHTML = `<i></i>เปิดอยู่ <b>${n.all}</b> เครื่อง <span>(${[n.phones && `มือถือ ${n.phones}`, n.pcs && `คอม ${n.pcs}`].filter(Boolean).join(' · ')})</span>`;
}).catch(() => { $('online').hidden = true; });
setInterval(load, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
