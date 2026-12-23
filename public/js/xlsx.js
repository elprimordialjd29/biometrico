// Escribe un .xlsx mínimo (ZIP sin compresión) sin dependencias.
const enc = new TextEncoder();
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = b => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const esc = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = i => String.fromCharCode(65 + i);
const STYLE = { head: 1, dec: 2, date: 3, time: 4 };

function zip(files) {
  const parts = [], dir = []; let pos = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), c = crc(d);
    const common = v => { v.u16(20); v.u16(0x800); v.u16(0); v.u16(0); v.u16(33); v.u32(c); v.u32(d.length); v.u32(d.length); v.u16(n.length); v.u16(0); };
    const local = rec(30, v => { v.u32(0x04034b50); common(v); });
    dir.push(rec(46, v => { v.u32(0x02014b50); v.u16(20); common(v); v.u16(0); v.u16(0); v.u16(0); v.u32(0); v.u32(pos); }), n);
    parts.push(local, n, d); pos += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0);
  const all = [...parts, ...dir, rec(22, v => { v.u32(0x06054b50); v.u16(0); v.u16(0); v.u16(files.length); v.u16(files.length); v.u32(size); v.u32(pos); v.u16(0); })];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let o = 0;
  for (const x of all) { out.set(x, o); o += x.length; }
  return out;
}
function rec(size, fill) {
  const b = new Uint8Array(size), v = new DataView(b.buffer); let o = 0;
  fill({ u16: x => { v.setUint16(o, x, true); o += 2; }, u32: x => { v.setUint32(o, x, true); o += 4; } });
  return b;
}
/** sheets: [{name, widths, rows}]; celda: texto o {n: número, style: 'dec'|'date'|'time'} */
export function workbook(sheets) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const cell = (c, r, i) => {
    if (c === null || c === undefined || c === '') return '';
    const ref = `r="${col(i)}${r + 1}"`;
    if (typeof c === 'object') return `<c ${ref} s="${STYLE[c.style ?? 'dec']}"><v>${c.n}</v></c>`;
    return `<c ${ref} t="inlineStr" s="${r ? 0 : 1}"><is><t xml:space="preserve">${esc(c)}</t></is></c>`;
  };
  const xf = (n, f = 0) => `<xf numFmtId="${n}" fontId="${f}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`;
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="r1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="s" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${M}"><numFmts count="1"><numFmt numFmtId="164" formatCode="[h]:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">${xf(0)}${xf(0, 1)}${xf(2)}${xf(14)}${xf(164)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, `${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.widths.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cell(c, y, x)).join('')}</row>`).join('')}</sheetData></worksheet>`]),
  ]);
}
