// Rules for the manual-receive list. Dates are Thai wall-clock time kept as UTC milliseconds.
export const DAY = 86400000;
export const MAX_GAP_DAYS = 180;      // Due later than arrival by more than this = wrong year
export const STALE_MIN = 30;          // data older than this shows a warning
export const DONE_KEEP_DAYS = 7;      // "received" tab keeps trucks of the last N days
const DONE = new Set(['received', 'stock', 'shipped']);
const RACK = new Set(['MOV', 'STP']);  // Package_Code that is a rack, everything else is a box
const NEED = ['Warehouse_Name', 'Arrival_Date', 'Arrival_Time', 'Due_Date', 'Due_Time', 'Order_No', 'Part_No', 'Receiving_Status'];

export const thaiNow = (ms = Date.now()) => ms + 7 * 3600000;

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  const endRow = () => { row.push(cell); cell = ''; if (row.some(c => c.trim())) rows.push(row); row = []; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  if (!rows.length) throw new Error('ไฟล์ว่าง ไม่มีหัวคอลัมน์');
  const head = rows.shift().map(h => h.trim());
  const missing = NEED.filter(n => !head.includes(n));
  if (missing.length) throw new Error('ไม่พบคอลัมน์ ' + missing.join(', '));
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// "20271227" or "2027/12/27" + "13:00" or "1300" -> ms, or null when unreadable
export function parseDate(date, time = '') {
  const d = String(date).replace(/[^0-9]/g, '');
  if (d.length !== 8) return null;
  const [y, m, day] = [+d.slice(0, 4), +d.slice(4, 6), +d.slice(6, 8)];
  const t = String(time).replace(/[^0-9]/g, '').padStart(4, '0').slice(0, 4);
  const ms = Date.UTC(y, m - 1, day);
  const back = new Date(ms);
  if (back.getUTCMonth() !== m - 1 || back.getUTCDate() !== day) return null;
  const [hh, mm] = [+t.slice(0, 2), +t.slice(2)];
  return hh > 24 || mm > 59 ? ms : ms + (hh * 60 + mm) * 60000;
}

export function yearBefore(ms) {
  const d = new Date(ms), day = d.getUTCDate();
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  if (d.getUTCDate() !== day) d.setUTCDate(0);   // 29 Feb -> 28 Feb
  return d.getTime();
}

// { wrong, right } for a readable due date
export function checkDue(due, base) {
  let right = due;
  while (right - base > MAX_GAP_DAYS * DAY) right = yearBefore(right);
  return { wrong: right !== due, right };
}

export function buildJobs(rows, now) {
  const jobs = [];
  for (const r of rows) {
    const arrival = parseDate(r.Arrival_Date, r.Arrival_Time);
    const due = parseDate(r.Due_Date, r.Due_Time);
    const { wrong, right } = due === null ? { wrong: true, right: null } : checkDue(due, arrival ?? now);
    if (!wrong) continue;
    jobs.push({
      wh: r.Warehouse_Name || '-', arrival, due, right, rawDue: `${r.Due_Date} ${r.Due_Time}`.trim(),
      carrier: r.Transporter || '', truckNo: r.Truck_No || '', plate: r.Truck_License || '', truckType: r.Truck_Type || '',
      supplier: r.Supplier_Code || r.Supplier_Name || '-', supplierName: r.Supplier_Name || '',   // shown by code, name stays searchable
      order: r.Order_No, part: r.Part_No,
      partName: r.Part_License || '',               // the system puts the part name in this column
      dock: r.Dock || '', pack: r.Package_Code || '', rack: RACK.has((r.Package_Code || '').toUpperCase()), box: Number(r.Box_Qty) || 0, qty: Number(r.Qty) || 0,
      status: r.Receiving_Status, done: DONE.has(r.Receiving_Status.toLowerCase()),
      received: parseDate(r.Received_Date || '', r.Received_Time || ''),
    });
  }
  return jobs;
}

// An item is the same item even when the system moves it to another truck or time
export const itemKey = j => [j.wh, j.supplier, j.order, j.part].join('|');
export const truckKey = j => JSON.stringify([j.wh, j.arrival, j.carrier, j.truckNo, j.plate]);

// Items marked on the web count as received until the system itself says so (web = system has not received it yet)
export function applyMarks(jobs, marks) {
  const at = new Map();
  for (const m of Object.values(marks || {})) for (const i of m.items) if (!at.has(i) || m.at > at.get(i).at) at.set(i, m);
  for (const j of jobs) {
    const m = at.get(itemKey(j));
    if (!m) continue;
    Object.assign(j, { by: m.by || '', byName: m.name || '', byAt: thaiNow(m.at) });
    if (j.done) continue;
    Object.assign(j, { done: true, web: true, status: 'กดบนเว็บ ในระบบยังไม่รับ', received: thaiNow(m.at) });
  }
  return jobs;
}

export function filterJobs(jobs, { done = false, wh = '', q = '' }, now) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return jobs.filter(j => j.done === done
    && (!done || j.web || j.arrival === null || j.arrival > now - DONE_KEEP_DAYS * DAY)
    && (!wh || j.wh === wh)
    && words.every(w => `${j.order} ${j.part} ${j.partName} ${j.supplier} ${j.supplierName} ${j.plate} ${j.carrier} dock ${j.dock}`.toLowerCase().includes(w)));
}

// One group per truck; next to arrive first, trucks without an arrival last
export function groupTrucks(jobs, now, newestFirst = false) {
  const map = new Map();
  for (const j of jobs) {
    const key = truckKey(j);
    if (!map.has(key)) map.set(key, { key, wh: j.wh, arrival: j.arrival, carrier: j.carrier, truckNo: j.truckNo, plate: j.plate, truckType: j.truckType, jobs: [] });
    map.get(key).jobs.push(j);
  }
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const groups = [...map.values()];
  for (const g of groups) {
    g.jobs.sort((a, b) => cmp(a.supplier, b.supplier) || cmp(a.part, b.part) || cmp(a.order, b.order));
    g.suppliers = [...new Set(g.jobs.map(j => j.supplier))];
    g.rights = [...new Set(g.jobs.map(j => j.right).filter(x => x !== null))].sort((a, b) => a - b);   // the due printed on Part Tag / DN
    g.docks = [...new Set(g.jobs.map(j => j.dock).filter(Boolean))].sort();
    g.boxes = g.jobs.reduce((n, j) => n + (j.rack ? 0 : j.box), 0);
    g.racks = g.jobs.reduce((n, j) => n + (j.rack ? j.box : 0), 0);
    g.late = g.arrival !== null && g.arrival <= now && g.jobs.some(j => !j.done);
    g.sameDue = new Set(g.jobs.map(j => `${j.due}|${j.right}`)).size === 1;
  }
  const at = g => g.arrival ?? (newestFirst ? -Infinity : Infinity);
  return groups.sort((a, b) => (newestFirst ? cmp(at(b), at(a)) : cmp(at(a), at(b))) || cmp(a.wh, b.wh) || cmp(a.key, b.key));
}

export const sumTrucks = groups => groups.reduce((t, g) => ({ trucks: t.trucks + 1, items: t.items + g.jobs.length, racks: t.racks + g.racks, boxes: t.boxes + g.boxes }),
  { trucks: 0, items: 0, racks: 0, boxes: 0 });

// Several tabs of one device count once
export function countDevices(list) {
  const seen = new Map(list.map(x => [x.d, !!x.m])), phones = [...seen.values()].filter(Boolean).length;
  return { all: seen.size, phones, pcs: seen.size - phones };
}

// "อีก 32 นาที" before the truck arrives, "เลย 12 นาที" after
export function countdown(at, now) {
  const min = Math.ceil((at - now) / 60000), n = Math.abs(min), h = Math.floor(n / 60);
  if (!min) return 'ถึงเวลาแล้ว';
  const len = n < 60 ? `${n} นาที` : h < 24 ? `${h} ชม.${n % 60 ? ` ${n % 60} นาที` : ''}` : `${Math.floor(h / 24)} วัน${h % 24 ? ` ${h % 24} ชม.` : ''}`;
  return `${min > 0 ? 'อีก' : 'เลย'} ${len}`;
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const two = n => String(n).padStart(2, '0');
export const fmtTime = ms => { const d = new Date(ms); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
export const fmtDate = ms => { const d = new Date(ms); return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
export function dayLabel(ms, now) {
  if (ms === null) return 'ยังไม่ระบุเวลารถเข้า';
  const d = new Date(ms), diff = Math.floor(ms / DAY) - Math.floor(now / DAY);
  const name = { '-1': 'เมื่อวาน', 0: 'วันนี้', 1: 'พรุ่งนี้' }[diff];
  return `${name ? name + ' ' : ''}${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
