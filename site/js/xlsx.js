// Small .xlsx writer: one sheet, header row, text / number / date cells. No library needed.
const enc = new TextEncoder();
const esc = s => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xEDB88320 : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const colName = i => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);

function zip(files) {                              // stored (no compression)
  const parts = [], dir = [];
  let at = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
    const head = (sig, size) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sig, true); return v; };
    const l = head(0x04034b50, 30), c = head(0x02014b50, 46);
    const common = (v, o) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 8, 0x5A21, true);
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, d.length, true); v.setUint32(o + 18, d.length, true); v.setUint16(o + 22, n.length, true);
    };
    common(l, 4); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, at, true);
    parts.push(new Uint8Array(l.buffer), n, d); dir.push(new Uint8Array(c.buffer), n);
    at += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, p) => s + p.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, at, true);
  const all = [...parts, ...dir, new Uint8Array(e.buffer)], out = new Uint8Array(at + size + 22);
  let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

// cols: [{ title, width, type: 'text' | 'num' | 'date', get(row) }]; dates are wall-clock UTC milliseconds
export function buildXlsx(sheetName, cols, rows) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const text = (ref, v, s) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  const cell = (c, v, ref) => {
    if (v === null || v === undefined || v === '') return `<c r="${ref}" s="2"/>`;
    if (c.type === 'num') return `<c r="${ref}" s="2"><v>${Number(v)}</v></c>`;
    if (c.type === 'date' && typeof v === 'number') return `<c r="${ref}" s="3"><v>${v / 86400000 + 25569}</v></c>`;
    return text(ref, v, 2);
  };
  const end = colName(cols.length - 1) + (rows.length + 1);
  const sheet = `${X}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${end}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join('')}</cols>
<sheetData><row r="1">${cols.map((c, i) => text(colName(i) + 1, c.title, 1)).join('')}</row>${rows.map((r, y) =>
    `<row r="${y + 2}">${cols.map((c, i) => cell(c, c.get(r), colName(i) + (y + 2))).join('')}</row>`).join('')}</sheetData>
<autoFilter ref="A1:${end}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
  const border = '<border><left/><right/><top/><bottom style="thin"><color rgb="FFD1D5DB"/></bottom><diagonal/></border>';
  const styles = `${X}<styleSheet xmlns="${M}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${border}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const name = esc(sheetName);
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${name}'!$A$1:$${end.replace(/(\d+)/, '$$$1')}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'${name}'!$1:$1</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', sheet],
    ['xl/styles.xml', styles],
  ]);
}

// Only what the receiving team needs
// done: the received list; all: pending and received together, with a plain ค้าง / รับแล้ว column first
export function exportColumns(done, all = false) {
  const t = (title, width, get) => ({ title, width, type: 'text', get });
  return [
    ...(all ? [t('สถานะ', 10, j => (j.done ? 'รับแล้ว' : 'ค้าง'))] : []),
    { title: 'รถเข้า', width: 18, type: 'date', get: j => j.arrival }, t('WH', 7, j => j.wh), t('Supplier', 11, j => j.supplier),
    t('ขนส่ง', 10, j => j.carrier), t('คันที่', 8, j => j.truckNo),
    t('Order No.', 15, j => j.order), t('Part No.', 14, j => j.part), t('ชื่อ Part', 24, j => j.partName),
    { title: 'จำนวน', width: 10, type: 'num', get: j => j.box }, t('หน่วย', 9, j => (j.rack ? 'Rack' : 'กล่อง')),
    { title: 'ชิ้น', width: 8, type: 'num', get: j => j.qty }, t('Dock', 8, j => j.dock),
    { title: 'Due ในระบบ', width: 18, type: 'date', get: j => j.due ?? j.rawDue }, { title: 'Due ที่ถูก', width: 18, type: 'date', get: j => j.right ?? 'ตรวจสอบเอง' },
    ...(done || all ? [t(all ? 'รายละเอียดสถานะ' : 'สถานะ', all ? 26 : 12, j => j.status), { title: 'รับเมื่อ', width: 18, type: 'date', get: j => j.received }, t('รหัสผู้รับ', 12, j => j.by || ''), t('ชื่อผู้รับ', 26, j => j.byName || '')] : []),
  ];
}
