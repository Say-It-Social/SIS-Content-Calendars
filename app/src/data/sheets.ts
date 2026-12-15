/** Reads a CSV or Excel (.xlsx) file in the browser into plain rows of text, one list per sheet. No extra packages. */
export interface Sheet { name: string; rows: string[][] }

export async function readSheets(file: File): Promise<Sheet[]> {
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf);
  if (b[0] === 0x50 && b[1] === 0x4b) return readXlsx(buf);
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error(`${file.name} is an old Excel file (.xls). Save it as .xlsx or .csv and try again.`);
  return [{ name: file.name, rows: parseCsv(decodeText(b)) }];
}

function decodeText(b: Uint8Array) {
  let text = b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(b) : b[0] === 0xfe && b[1] === 0xff ? new TextDecoder('utf-16be').decode(b) : new TextDecoder('utf-8').decode(b);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (/^sep=./i.test(text)) text = text.slice(text.indexOf('\n') + 1);
  return text;
}

/** CSV with quotes; works out whether the file uses commas, tabs or semicolons. */
export function parseCsv(text: string): string[][] {
  const sample = text.split(/\r?\n/).slice(0, 5).join('\n');
  const count = (c: string) => sample.split(c).length;
  const sep = [',', '\t', ';'].sort((x, y) => count(y) - count(x))[0]!;
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c));
}

/* ---------- .xlsx: a zip of XML files ---------- */

async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const v = new DataView(buf); const b = new Uint8Array(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("That Excel file couldn't be opened.");
  const n = v.getUint16(eocd + 10, true); let p = v.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let k = 0; k < n; k++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), comment = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extra + comment;
    if (!/^xl\/(workbook\.xml|sharedStrings\.xml|styles\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = b.subarray(start, start + size);
    if (method === 0) out.set(name, raw);
    else if (method === 8) {
      const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      out.set(name, new Uint8Array(await new Response(s).arrayBuffer()));
    }
  }
  return out;
}

const xml = (bytes?: Uint8Array) => bytes ? new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml') : null;
const byTag = (d: Document | Element, tag: string) => Array.from(d.getElementsByTagNameNS('*', tag));

async function readXlsx(buf: ArrayBuffer): Promise<Sheet[]> {
  const files = await unzip(buf);
  const shared = byTag(xml(files.get('xl/sharedStrings.xml')) ?? new Document(), 'si').map((si) => byTag(si, 't').map((t) => t.textContent ?? '').join(''));
  // Number formats that show dates, so date cells come out as 2026-12-01 instead of a serial number.
  const styles = xml(files.get('xl/styles.xml'));
  const custom = new Map(byTag(styles ?? new Document(), 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') ?? '']));
  const xfs = styles ? byTag(byTag(styles, 'cellXfs')[0] ?? styles, 'xf').map((x) => x.getAttribute('numFmtId') ?? '0') : [];
  const isDateFmt = (id: string) => { const n = +id; if ((n >= 14 && n <= 22) || (n >= 45 && n <= 47)) return true; const c = custom.get(id); return !!c && /[dmy]/i.test(c.replace(/\[[^\]]*\]|"[^"]*"/g, '')); };
  const rels = new Map(byTag(xml(files.get('xl/_rels/workbook.xml.rels')) ?? new Document(), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']));
  const wb = xml(files.get('xl/workbook.xml'));
  const sheets: Sheet[] = [];
  for (const s of wb ? byTag(wb, 'sheet') : []) {
    const rid = s.getAttribute('r:id') ?? s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    let target = rels.get(rid) ?? ''; target = target.replace(/^\/?xl\//, '').replace(/^\//, '');
    const doc = xml(files.get(`xl/${target}`)); if (!doc) continue;
    const rows: string[][] = [];
    for (const r of byTag(doc, 'row')) {
      const line: string[] = [];
      for (const c of byTag(r, 'c')) {
        const ref = c.getAttribute('r') ?? ''; const col = colIndex(ref.replace(/\d+/g, ''));
        const t = c.getAttribute('t'); const v = byTag(c, 'v')[0]?.textContent ?? '';
        let val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? byTag(c, 't').map((x) => x.textContent).join('') : v;
        const st = c.getAttribute('s');
        if ((!t || t === 'n') && v && st && isDateFmt(xfs[+st] ?? '0')) val = serialToDate(+v);
        line[col >= 0 ? col : line.length] = val.trim();
      }
      if (line.some((x) => x)) rows.push(Array.from(line, (x) => x ?? ''));
    }
    sheets.push({ name: s.getAttribute('name') ?? `Sheet ${sheets.length + 1}`, rows });
  }
  return sheets;
}

const colIndex = (letters: string) => letters ? letters.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : -1;
const serialToDate = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000)).toISOString().slice(0, 10);
