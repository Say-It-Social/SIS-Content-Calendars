import { useState } from 'react';
import { formatLabel, type Campaign } from '../data/calendars';
import { importCalendarFile, readCalendarFile, type CalendarFile } from '../data/calendarFile';

const day = (iso: string | null) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'no date');
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Brings a whole calendar in from a calendar file (.json) made from the client's plan PDF. */
export default function ImportCalendar({ me, client, clientName, existing, onDone, onCancel }: {
  me: string; client: string; clientName: string; existing: Campaign[]; onDone: (id: string) => void; onCancel: () => void;
}) {
  const [file, setFile] = useState<CalendarFile | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const pick = async (f?: File) => {
    setErr(''); setFile(null);
    if (!f) return;
    if (f.size > 2_000_000) { setErr('That file is too big to be a calendar file.'); return; }
    try { setFile(readCalendarFile(await f.text(), client)); setName(f.name); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const go = async () => {
    if (!file) return;
    setBusy(true); setErr('');
    try { onDone(await importCalendarFile(me, file)); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  const posts = file?.items.filter((i) => i.kind === 'post') ?? [];
  const stories = file?.items.filter((i) => i.kind === 'story') ?? [];
  const byFormat = Object.entries(posts.reduce<Record<string, number>>((m, i) => ({ ...m, [i.format]: (m[i.format] ?? 0) + 1 }), {}));
  const same = file && existing.find((c) => c.title.trim().toLowerCase() === file.calendar.title.toLowerCase());
  const undated = file?.items.filter((i) => !i.date).length ?? 0;

  return (
    <div className="card stack">
      <h2 style={{ fontSize: 18 }}>Import a calendar file</h2>
      <p className="small muted" style={{ margin: 0 }}>Pick the .json calendar file made from {clientName}'s plan. It comes in as a new calendar with every post, Story, script and caption, off the client link until you publish it.</p>
      <div className="row" style={{ gap: 12 }}>
        <label className="btn" style={{ cursor: 'pointer' }}>{file ? 'Pick another file' : 'Choose file'}
          <input type="file" accept=".json,application/json" className="sr-only" aria-label="Calendar file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {file && <span className="small muted">{name}</span>}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {file && (
        <div className="stack" style={{ gap: 10 }}>
          <div>
            <strong>{file.calendar.title}</strong>
            <div className="small muted">{file.calendar.start ? `${day(file.calendar.start)} to ${day(file.calendar.end)}` : 'No dates'} · {plural(posts.length, 'feed post')}{byFormat.length ? ` (${byFormat.map(([f, n]) => plural(n, formatLabel(f).toLowerCase())).join(', ')})` : ''} · {plural(stories.length, 'Story', 'Stories')}{file.calendar.shoots.length ? ` · ${plural(file.calendar.shoots.length, 'shoot day')}` : ''}</div>
          </div>
          <ol className="small" style={{ margin: 0, paddingLeft: 20, maxHeight: 260, overflow: 'auto' }}>
            {file.items.map((i, n) => <li key={n}>{i.date ? day(i.date).replace(/ \d{4}$/, '') : i.when ?? 'No date'} · {formatLabel(i.format)} · {i.title}</li>)}
          </ol>
          {undated > 0 && <p className="small" style={{ margin: 0, color: 'var(--warn-text)' }}>{plural(undated, 'post has', 'posts have')} no date. You can set dates in the calendar after importing.</p>}
          {same && <p className="small" style={{ margin: 0, color: 'var(--warn-text)' }}>{clientName} already has a calendar called {same.title}. Importing adds a second one; nothing is replaced.</p>}
        </div>
      )}
      <div className="row">
        <button className="btn btn-primary" disabled={!file || busy} onClick={() => void go()}>{busy ? 'Importing…' : file ? `Import ${file.items.length} posts and Stories` : 'Import'}</button>
        <button className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}
