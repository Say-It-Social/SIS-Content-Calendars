import { useEffect, useState } from 'react';
import { loadMigrated, notYetMoved, type MigratedCalendar } from '../data/calendars';

/** Admin step: copies the calendars read from the old pages into the new app. The old pages are not changed. */
export default function MoveCalendars({ me }: { me: string }) {
  const [waiting, setWaiting] = useState<MigratedCalendar[] | null>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const check = async () => {
    const all = (await import('../data/migratedCalendars.json')).default as unknown as MigratedCalendar[];
    setWaiting(await notYetMoved(all));
  };
  useEffect(() => { check().catch((e: Error) => setErr(e.message)); }, []);

  if (err) return <div className="error" role="alert">{err}</div>;
  if (!waiting || (waiting.length === 0 && done === null)) return null;
  if (waiting.length === 0) return <div className="notice">All {done} calendars are in the new app. Their old pages still work as before.</div>;
  const posts = waiting.reduce((n, c) => n + c.posts.length, 0);
  const go = async () => {
    setDone(0); setErr('');
    try { await loadMigrated(me, waiting, setDone); const n = waiting.length; await check(); setDone(n); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <div className="card stack">
      <h2 style={{ fontSize: 18 }}>{waiting.length} calendars from the old pages are ready to move in</h2>
      <p style={{ margin: 0 }}>They hold {posts} posts. Each post keeps its words, briefs and the status saved on its old page. The old pages stay as they are.</p>
      {open && <ul style={{ margin: 0 }}>{waiting.map((c) => <li key={c.id}>{c.title}{c.person ? ` · ${c.person}` : ''} <span className="muted">({c.posts.length} posts)</span></li>)}</ul>}
      {done !== null ? <p className="small" style={{ margin: 0 }}>Moving… {done} of {waiting.length} done</p> : (
        <div className="row">
          {open ? <button className="btn btn-primary" onClick={() => void go()}>Move these {waiting.length} calendars in</button> : <button className="btn btn-primary" onClick={() => setOpen(true)}>Review the calendars</button>}
          {open && <button className="btn" onClick={() => setOpen(false)}>Cancel</button>}
        </div>
      )}
    </div>
  );
}
