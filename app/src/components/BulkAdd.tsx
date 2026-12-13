import { useState } from 'react';
import { blankItem, FORMATS, PLATFORMS, type Item } from '../data/calendars';

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Reads 2026-12-05, 05/12/2026, 5-12-2026 or "5 Dec" (with the calendar's year). */
export function parseDate(s: string, defaultMonth: string | null): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) return `${m[3]!.length === 2 ? '20' + m[3] : m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})\s+([a-z]{3})/i);
  if (m && defaultMonth && MONTHS[m[2]!.toLowerCase()]) return `${defaultMonth.slice(0, 4)}-${String(MONTHS[m[2]!.toLowerCase()]).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return null;
}

export function parseRows(text: string, start: number, defaultMonth: string | null): Omit<Item, 'id'>[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line, i) => {
    const cells = line.includes('\t') ? line.split('\t') : line.split(',');
    const [date = '', platform = '', format = '', title = '', ...rest] = cells.map((c) => c.trim());
    const caption = rest.join(line.includes('\t') ? ' ' : ',').trim();
    const fmt = (FORMATS as readonly string[]).find((x) => format.toLowerCase().startsWith(x)) ?? 'post';
    const platforms = PLATFORMS.filter((p) => new RegExp(`\\b(${p}|${p.slice(0, 2)}|${p === 'instagram' ? 'ig' : p === 'facebook' ? 'fb' : p === 'linkedin' ? 'li' : p === 'youtube' ? 'yt' : p})\\b`, 'i').test(platform));
    return blankItem(start + i, {
      date: parseDate(date, defaultMonth), when: parseDate(date, defaultMonth) ? null : date || null,
      platforms, format: fmt, kind: fmt === 'story' ? 'story' : 'post', title: title || 'New post',
      caption: caption || null, hashtags: [...new Set(caption.match(/#[\p{L}\p{N}_]+/gu) ?? [])],
    });
  });
}

export default function BulkAdd({ start, defaultMonth, onAdd, onCancel }: { start: number; defaultMonth: string | null; onAdd: (rows: Omit<Item, 'id'>[]) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const rows = parseRows(text, start, defaultMonth);
  return (
    <div className="card stack no-print">
      <h2 style={{ fontSize: 18 }}>Paste rows from a spreadsheet</h2>
      <p className="small muted" style={{ margin: 0 }}>Copy these columns in this order: date, platforms, format, title, caption. One post per row.</p>
      <textarea className="input" rows={6} aria-label="Rows" value={text} onChange={(e) => setText(e.target.value)} placeholder={'5/12/2026\tIG FB\tReel\tCoach tips: footwork\tCaption text #hashtag'} />
      {rows.length > 0 && <p className="small" style={{ margin: 0 }}>{rows.length} posts ready, {rows.filter((r) => r.date).length} with a date.</p>}
      {err && <div className="error" role="alert">{err}</div>}
      <div className="row">
        <button className="btn btn-primary" disabled={!rows.length || busy} onClick={() => { setBusy(true); void onAdd(rows).catch((e: Error) => { setErr(e.message); setBusy(false); }); }}>Add {rows.length || ''} posts</button>
        <button className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
