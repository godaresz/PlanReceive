import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildXlsx, exportColumns } from '../site/js/xlsx.js';
import * as L from '../site/js/logic.js';

const now = L.parseDate('20261224', '1745');
const H = 'Warehouse_Name,Arrival_Date,Arrival_Time,Due_Date,Due_Time,Order_No,Part_No,Receiving_Status,Supplier_Name,Box_Qty,Truck_Type,Transporter,Truck_No,Truck_License';
const line = (o = {}) => {
  const r = { wh: 'WH1', ad: '20261226', at: '2100', dd: '20271227', dt: '13:00', o: 'A1', p: 'P1', s: 'Default', sup: 'S', b: 1, tt: '6W', c: 'T', n: 1, l: 'X', ...o };
  return [r.wh, r.ad, r.at, r.dd, r.dt, r.o, r.p, r.s, r.sup, r.b, r.tt, r.c, r.n, r.l].join(',') + ',';
};
const jobs = (...ls) => L.buildJobs(L.parseCsv([H, ...ls.map(line)].join('\r\n') + '\r\n'), now);

test('wrong year is corrected to the year before', () => {
  const [j] = jobs({});
  assert.equal(L.fmtDate(j.due), '27/12/2027');
  assert.equal(L.fmtDate(j.right) + ' ' + L.fmtTime(j.right), '27/12/2026 13:00');
});
test('correct due dates are left out, also across new year', () => {
  assert.equal(jobs({ dd: '20261227' }, { ad: '20261231', dd: '20270102' }).length, 0);
});
test('works after new year: due 01/2028 for a truck of 01/2027', () => {
  const [j] = jobs({ ad: '20270103', dd: '20280104' });
  assert.equal(L.fmtDate(j.right), '04/01/2027');
});
test('180 days is accepted, 181 is wrong', () => {
  const base = L.parseDate('20260101');
  assert.equal(L.checkDue(base + 180 * L.DAY, base).wrong, false);
  assert.equal(L.checkDue(base + 181 * L.DAY, base).wrong, true);
});
test('29 Feb becomes 28 Feb', () => {
  assert.equal(L.fmtDate(L.yearBefore(L.parseDate('20280229', '0800'))), '28/02/2027');
});
test('no arrival compares with today; unreadable due is kept for a manual check', () => {
  const r = jobs({ ad: '', at: '' }, { o: 'A2', dd: '20271399' }, { o: 'A3', dd: '' });
  assert.equal(r.length, 3);
  assert.equal(L.fmtDate(r[0].right), '27/12/2026');
  assert.equal(r[1].right, null);
});
test('statuses: only known final ones are done', () => {
  assert.deepEqual(jobs({ s: 'Default' }, { s: 'Received' }, { s: 'Stock' }, { s: 'Shipped' }, { s: 'Odd' }).map(j => j.done), [false, true, true, true, false]);
});
test('csv: quotes, header only, missing column, empty', () => {
  assert.equal(jobs({ sup: '"A, ""B"""' })[0].supplier, 'A, "B"');
  assert.equal(L.parseCsv(H + '\r\n').length, 0);
  assert.throws(() => L.parseCsv('<html>'), /ไม่พบคอลัมน์/);
  assert.throws(() => L.parseCsv(''), /ไฟล์ว่าง/);
});
test('groups per truck, next arrival first, late flag, no arrival last', () => {
  const g = L.groupTrucks(jobs({ ad: '', at: '' }, {}, { o: 'A2', b: 3 }, { ad: '20261224', at: '1700', n: 2 }), now);
  assert.deepEqual(g.map(x => x.jobs.length), [1, 2, 1]);
  assert.deepEqual(g.map(x => x.late), [true, false, false]);
  assert.equal(g[1].boxes, 4);
  assert.equal(g[2].arrival, null);
});
test('filters: warehouse, words, done tab keeps 7 days', () => {
  const all = jobs({ o: 'ZZ9' }, { wh: 'WH4' }, { s: 'Received', ad: '20261220' }, { s: 'Received', ad: '20261201' });
  assert.equal(L.filterJobs(all, { wh: 'WH4' }, now).length, 1);
  assert.equal(L.filterJobs(all, { q: 'zz9 p1' }, now).length, 1);
  assert.equal(L.filterJobs(all, { done: true }, now).length, 1);
});
test('supplier shows the code, name is the fallback and stays searchable', () => {
  const j = L.buildJobs(L.parseCsv([H + ',Supplier_Code', line({ sup: 'LONG NAME' }) + 'ABC', line({ sup: 'NO CODE' })].join('\n')), now);
  assert.deepEqual(j.map(x => x.supplier), ['ABC', 'NO CODE']);
  assert.equal(L.filterJobs(j, { q: 'long' }, now).length, 1);
  assert.equal(L.filterJobs(j, { q: 'abc' }, now).length, 1);
});
test('MOV and STP count as racks, other packages as boxes', () => {
  const j = L.buildJobs(L.parseCsv([H + ',Package_Code', line({ b: 2 }) + 'STP', line({ b: 3 }) + 'MOV', line({ b: 4 }) + 'PTB', line({ b: 5 })].join('\n')), now);
  assert.deepEqual(j.map(x => x.rack), [true, true, false, false]);
  const [g] = L.groupTrucks(j, now);
  assert.deepEqual([g.racks, g.boxes], [5, 9]);
});
test('web marks: whole supplier done, new items stay pending, system status wins', () => {
  const build = (...o) => jobs(...o), key = o => L.itemKey(build(o)[0]);
  const marks = { a: { at: Date.parse('2026-12-24T14:35:00Z'), by: 'L150081', name: 'Test User', items: [key({ o: 'A1' }), key({ o: 'A2' })] } };
  const j = L.applyMarks(build({ o: 'A1', at: '2300' }, { o: 'A2', s: 'Received' }, { o: 'A3' }, { o: 'A1', sup: 'OTHER' }), marks);
  assert.deepEqual(j.map(x => [x.done, !!x.web]), [[true, true], [true, false], [false, false], [false, false]]);
  assert.equal(L.fmtTime(j[0].received), '21:35');
  assert.deepEqual([j[0].by, j[0].byName, j[1].by, j[2].by], ['L150081', 'Test User', 'L150081', undefined], 'who pressed stays after the system has it');
  const old = L.applyMarks(build({ o: 'A1', ad: '20261201' }), marks);
  assert.equal(L.filterJobs(old, { done: true }, now).length, 1, 'never hidden while the system has not received it');
});
test('docks of a truck are listed once and can be searched', () => {
  const j = L.buildJobs(L.parseCsv([H + ',Dock', line({ o: 'A' }) + 'S2', line({ o: 'B' }) + 'SI', line({ o: 'C' }) + 'SI', line({ o: 'D' })].join('\n')), now);
  assert.deepEqual(L.groupTrucks(j, now)[0].docks, ['S2', 'SI']);
  assert.deepEqual(L.filterJobs(j, { q: 'dock s2' }, now).map(x => x.order), ['A']);
});
test('right dues of a truck: once each, in order, unreadable left out', () => {
  const [g] = L.groupTrucks(jobs({ o: 'A', dt: '15:00' }, { o: 'B' }, { o: 'C' }, { o: 'D', dd: 'xx' }), now);
  assert.deepEqual(g.rights.map(x => `${L.fmtDate(x)} ${L.fmtTime(x)}`), ['27/12/2026 13:00', '27/12/2026 15:00']);
});
test('open devices: tabs of one device count once', () => {
  assert.deepEqual(L.countDevices([{ d: 'a', m: true }, { d: 'a', m: true }, { d: 'b', m: false }]), { all: 2, phones: 1, pcs: 1 });
});
test('countdown to a truck', () => {
  const at = m => L.countdown(now + m * 60000, now);
  assert.deepEqual([at(32), at(60), at(125), at(1440), at(2700), at(0), at(-12), at(-90)],
    ['อีก 32 นาที', 'อีก 1 ชม.', 'อีก 2 ชม. 5 นาที', 'อีก 1 วัน', 'อีก 1 วัน 21 ชม.', 'ถึงเวลาแล้ว', 'เลย 12 นาที', 'เลย 1 ชม. 30 นาที']);
});
test('totals of the trucks on screen', () => {
  assert.deepEqual(L.sumTrucks([{ jobs: [1, 2], racks: 1, boxes: 4 }, { jobs: [3], racks: 0, boxes: 2 }]), { trucks: 2, items: 3, racks: 1, boxes: 6 });
  assert.deepEqual(L.sumTrucks([]), { trucks: 0, items: 0, racks: 0, boxes: 0 });
});
test('day labels', () => {
  assert.equal(L.dayLabel(L.parseDate('20261224', '2100'), now), 'วันนี้ 24 ธ.ค. 2026');
  assert.equal(L.dayLabel(L.parseDate('20261225'), now), 'พรุ่งนี้ 25 ธ.ค. 2026');
});
// Real export, checked locally only: REAL_CSV=<path> npm test
test('real file', { skip: !process.env.REAL_CSV }, () => {
  const j = L.buildJobs(L.parseCsv(readFileSync(process.env.REAL_CSV, 'utf8')), now);
  const g = L.groupTrucks(j, now);
  assert.equal(j.length, 54);
  assert.ok(j.every(x => !x.done && L.fmtDate(x.right) === '27/12/2026'));
  assert.deepEqual(g.map(x => [x.wh, x.jobs.length, x.boxes, x.racks]), [['WH4', 28, 29, 0], ['WH1', 4, 5, 0], ['WH4', 11, 11, 5], ['WH1', 11, 13, 0]]);
});
test('excel export: valid zip parts, text ids, escaped text, extra columns for received', () => {
  const j = jobs({ o: '0012', sup: 'A&B' }, { dd: '20271399' });
  const text = new TextDecoder().decode(buildXlsx('Manual Receive', exportColumns(false), j));
  assert.ok(text.startsWith('PK'));
  assert.match(text, /t="inlineStr"><is><t xml:space="preserve">0012</);
  assert.match(text, /A&amp;B/);
  assert.match(text, /ตรวจสอบเอง/);
  assert.equal(exportColumns(true).length, exportColumns(false).length + 4);
  const [first] = exportColumns(true, true);
  assert.deepEqual([first.title, first.get({ done: true }), first.get({ done: false })], ['สถานะ', 'รับแล้ว', 'ค้าง']);
});
