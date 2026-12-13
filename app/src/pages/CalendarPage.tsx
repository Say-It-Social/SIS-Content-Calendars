import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMember } from '../auth';
import {
  addItems, blankItem, createClientLink, deleteItem, FORMATS, formatLabel, platformLabel, PLATFORMS, publishCalendar,
  saveItem, STATUSES, statusInfo, unpublishCalendar, type Item, type Status, type ViewItem,
} from '../data/calendars';
import { useCalendar, useClient, useMembers } from '../data/useCalendar';
import StatusPill from '../components/StatusPill';
import { PostBody, whenLabel } from '../components/PostDetails';
import PostEditor from '../components/PostEditor';
import BulkAdd from '../components/BulkAdd';
import { briefStatusLabel, formatFromPost, platformFromPost, watchBriefsForCalendar, type Brief } from '../data/briefs';
import './calendar.css';

type View = 'month' | 'list' | 'board';

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

export default function CalendarPage() {
  const { slug = '', cid = '' } = useParams();
  const nav = useNavigate();
  const { member, me } = useMember();
  const { campaign, items, err: loadErr } = useCalendar(cid);
  const { client } = useClient(slug);
  const members = useMembers();
  const canEdit = member.role === 'admin' || member.role === 'member';

  const dated = (items ?? []).filter((i) => i.date);
  const [view, setView] = useState<View | null>(null);
  const narrow = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 820px)').matches;
  const shownView: View = view ?? (!narrow && dated.length > (items?.length ?? 0) / 2 ? 'month' : 'list');
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [f, setF] = useState({ platform: '', format: '', status: '', assignee: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  useEffect(() => watchBriefsForCalendar(cid, setBriefs), [cid]);

  const filtered = useMemo(() => (items ?? []).filter((i) =>
    (!f.platform || i.platforms.includes(f.platform)) && (!f.format || i.format === f.format) &&
    (!f.status || i.effStatus === f.status) && (!f.assignee || i.assignee === f.assignee)), [items, f]);
  const sel = (items ?? []).find((i) => i.id === selected) ?? null;

  if (loadErr) return <div className="error" role="alert">{loadErr}</div>;
  if (campaign === undefined || items === null) return <p className="muted">Loading the calendar…</p>;
  if (campaign === null) return <div className="card stack"><h2>This calendar isn't here</h2><p style={{ margin: 0 }}>It may have been moved or not loaded yet. <Link to={`/clients/${slug}`}>Back to the client</Link></p></div>;

  const counts = STATUSES.map((s) => ({ ...s, n: items.filter((i) => i.effStatus === s.value).length }));
  const posts = items.filter((i) => i.kind === 'post').length;
  const stories = items.length - posts;
  const color = client?.color ?? '#BFE9E7';

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label); setErr('');
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); }
  };
  const publish = () => run('publish', async () => {
    if (!client) throw new Error('The client record is still loading.');
    let linkId = client.linkId;
    if (!linkId) {
      if (member.role !== 'admin') throw new Error("This client doesn't have a client link yet. An admin can create it on the client's page.");
      linkId = await createClientLink(me, client);
    }
    await publishCalendar(me, linkId, campaign, items);
  });
  const addOne = () => run('add', async () => {
    const [id] = await addItems(me, cid, [blankItem(items.length + 1, { date: campaign.start ?? null })]);
    setSelected(id!); setEditing(true);
  });
  const print = () => { setView('list'); setSelected(null); setTimeout(() => window.print(), 300); };

  return (
    <>
      <div className="crumbs no-print"><Link to="/">Clients</Link> / <Link to={`/clients/${slug}`}>{client?.name ?? slug}</Link></div>
      <div className="cal-head">
        <div className="cal-id">
          <div className="cal-badge" style={{ background: `${color}33`, border: `2px solid ${color}` }} aria-hidden="true">{initials(client?.name ?? slug)}</div>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 28, lineHeight: '34px' }}>{client?.name ?? slug}</h1>
            <div className="muted">{campaign.title}{campaign.person ? ` · ${campaign.person}` : ''} · {posts} posts{stories ? `, ${stories} stories` : ''}</div>
          </div>
        </div>
        <div className="row no-print cal-actions">
          {campaign.legacyUrl && <a className="btn" href={campaign.legacyUrl}>Old page</a>}
          <button className="btn" onClick={print}>Download PDF</button>
          {canEdit && (campaign.publishedTo ? (
            <>
              <button className="btn" disabled={!!busy} onClick={() => void run('unpublish', () => unpublishCalendar(me, campaign.publishedTo!, cid))}>Take off client link</button>
              <button className="btn btn-primary" disabled={!!busy} onClick={() => void publish()}>{busy === 'publish' ? 'Updating…' : 'Update client link'}</button>
            </>
          ) : <button className="btn btn-primary" disabled={!!busy} onClick={() => void publish()}>{busy === 'publish' ? 'Publishing…' : 'Publish to client'}</button>)}
        </div>
      </div>
      {campaign.publishedTo && <p className="small muted no-print" style={{ margin: 0 }}>On the client link. Changes reach the client when you press Update client link.</p>}
      {err && <div className="error" role="alert">{err}</div>}

      <div className="stack" style={{ gap: 10 }}>
        <div className="progress" role="img" aria-label={counts.map((c) => `${c.n} ${c.label}`).join(', ')}>
          {counts.map((c) => c.n > 0 && <span key={c.value} style={{ width: `${(c.n / Math.max(items.length, 1)) * 100}%`, background: c.color }} />)}
        </div>
        <div className="legend">{counts.map((c) => <span key={c.value}><i style={{ background: c.color }} />{c.label} {c.n}</span>)}</div>
      </div>

      <div className="row between no-print">
        <div className="tabs" role="tablist" aria-label="View" style={{ flex: '0 1 auto' }}>
          {(['month', 'list', 'board'] as View[]).map((v) => <button key={v} role="tab" aria-selected={shownView === v} onClick={() => setView(v)}>{v === 'month' ? 'Month' : v === 'list' ? 'List' : 'Board'}</button>)}
        </div>
        <button className="btn mobile-only" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? 'Hide filters' : 'Filter and add'}</button>
        <div className={`filters${showFilters ? ' open' : ''}`}>
          <select className="input" aria-label="Platform" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}><option value="">All platforms</option>{PLATFORMS.map((p) => <option key={p} value={p}>{platformLabel(p)}</option>)}</select>
          <select className="input" aria-label="Format" value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}><option value="">All formats</option>{FORMATS.map((x) => <option key={x} value={x}>{formatLabel(x)}</option>)}</select>
          <select className="input" aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
          {members.length > 0 && <select className="input" aria-label="Assigned to" value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value })}><option value="">Everyone</option>{members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}</select>}
          {canEdit && <button className="btn" onClick={() => setBulk(true)}>Paste rows</button>}
          {canEdit && <button className="btn btn-primary" disabled={!!busy} onClick={() => void addOne()}>Add post</button>}
        </div>
      </div>

      {bulk && <BulkAdd start={items.length + 1} defaultMonth={campaign.start?.slice(0, 7) ?? null} onCancel={() => setBulk(false)} onAdd={async (rows) => { await addItems(me, cid, rows); setBulk(false); }} />}

      <div className="cal-body">
        <div className="cal-main">
          <div className="print-only"><h2>{campaign.title}</h2></div>
          {filtered.length === 0 && <div className="card empty muted">{items.length ? 'No posts match these filters.' : 'No posts yet. Add the first one, or paste rows from a spreadsheet.'}</div>}
          {shownView === 'month' && filtered.length > 0 && <MonthView items={filtered} selected={selected} onPick={(id) => { setSelected(id); setEditing(false); }} />}
          {shownView === 'list' && filtered.length > 0 && <ListView items={filtered} notes={campaign.groupNotes ?? {}} selected={selected} onPick={(id) => { setSelected(id); setEditing(false); }} />}
          {shownView === 'board' && filtered.length > 0 && <BoardView items={filtered} selected={selected} onPick={(id) => { setSelected(id); setEditing(false); }} />}
        </div>
        {sel && <div className="sheet-backdrop mobile-only" onClick={() => { setSelected(null); setEditing(false); }} aria-hidden="true" />}
        <aside className={`cal-side${sel ? ' has-post' : ''}`} aria-label="Selected post">
          {!sel ? (
            <div className="panel muted desktop-only">Pick a post to see its caption, brief and status here.</div>
          ) : editing && canEdit ? (
            <div className="panel">
              <div className="row between"><h2>Edit post</h2><button className="btn-link mobile-only" onClick={() => setEditing(false)}>Close</button></div>
              <PostEditor key={sel.id} it={sel} members={members}
                onCancel={() => setEditing(false)}
                onSave={async (patch: Partial<Item>) => { await saveItem(me, cid, sel.id, patch); setEditing(false); }}
                onDelete={async () => { await deleteItem(me, cid, sel.id); setSelected(null); setEditing(false); }} />
            </div>
          ) : (
            <div className="panel">
              <div className="row between mobile-only"><span /><button className="btn-link" onClick={() => setSelected(null)}>Close</button></div>
              <div className="row between"><span className="small muted">{whenLabel(sel, true)}{sel.group ? ` · ${sel.group}` : ''}</span><StatusPill status={sel.effStatus} /></div>
              <h2>{sel.title}</h2>
              {sel.assignee && <div className="small">Assigned to {members.find((m) => m.email === sel.assignee)?.name || sel.assignee}</div>}
              <PostBody it={sel} />
              {(canEdit || briefs.some((b) => b.postId === sel.id)) && (
                <div>
                  <div className="sec-label">Briefs</div>
                  {briefs.filter((b) => b.postId === sel.id).map((b) => <div key={b.id} className="small"><Link to="/briefs">{b.title}</Link> · {briefStatusLabel(b.status)}</div>)}
                  {canEdit && client && (
                    <button className="btn-link small" onClick={() => nav('/briefs', { state: { fields: {
                      client: client.name, clientSlug: client.id, title: sel.title, deadline: sel.date ?? '', format: formatFromPost(sel.format),
                      platforms: sel.platforms.map(platformFromPost).filter(Boolean), caption: sel.caption ?? '', hashtags: sel.hashtags.join(' '),
                      postCid: cid, postId: sel.id, postTitle: sel.title,
                    } } })}>Write a brief for this post</button>
                  )}
                </div>
              )}
              {canEdit && (
                <div className="row" style={{ position: 'sticky', bottom: 0, background: 'var(--white)', paddingTop: 8 }}>
                  <button className="btn" onClick={() => setEditing(true)}>Edit</button>
                  <label className="sr-only" htmlFor="quick-status">Status</label>
                  <select id="quick-status" className="input" style={{ flex: 1 }} value={sel.effStatus} disabled={busy === 'status'}
                    onChange={(e) => void run('status', () => saveItem(me, cid, sel.id, { status: e.target.value as Status }))}>
                    {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}
          <button className="btn-link small no-print desktop-only" style={{ marginTop: 12 }} onClick={() => nav(`/clients/${slug}`)}>Back to {client?.name ?? 'the client'}</button>
        </aside>
      </div>
    </>
  );
}

const chipLabel = (i: ViewItem) => formatLabel(i.format);

function MonthView({ items, selected, onPick }: { items: ViewItem[]; selected: string | null; onPick: (id: string) => void }) {
  const months = [...new Set(items.filter((i) => i.date).map((i) => i.date!.slice(0, 7)))].sort();
  const [idx, setIdx] = useState(0);
  const month = months[Math.min(idx, months.length - 1)];
  const undated = items.filter((i) => !i.date);
  return (
    <>
      {month && (
        <div className="month">
          <div className="row between" style={{ marginBottom: 10 }}>
            <h2 style={{ fontSize: 18 }}>{new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2>
            {months.length > 1 && <div className="row" style={{ gap: 6 }}>
              <button className="btn" disabled={idx === 0} onClick={() => setIdx(idx - 1)} aria-label="Previous month">‹</button>
              <button className="btn" disabled={idx >= months.length - 1} onClick={() => setIdx(idx + 1)} aria-label="Next month">›</button>
            </div>}
          </div>
          <MonthGrid month={month} items={items.filter((i) => i.date?.startsWith(month))} selected={selected} onPick={onPick} />
        </div>
      )}
      {undated.length > 0 && (
        <div className="unscheduled">
          <h2 style={{ fontSize: 16 }}>No date yet ({undated.length})</h2>
          <div className="grid-2" style={{ gap: 8 }}>
            {undated.map((i) => <button key={i.id} className={`chip-post st-${i.effStatus}`} aria-pressed={selected === i.id} onClick={() => onPick(i.id)}><strong>{chipLabel(i)} · {i.when || i.group || 'Not scheduled'}</strong>{i.title}</button>)}
          </div>
        </div>
      )}
    </>
  );
}

function MonthGrid({ month, items, selected, onPick }: { month: string; items: ViewItem[]; selected: string | null; onPick: (id: string) => void }) {
  const first = new Date(month + '-01T00:00:00');
  const lead = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const total = Math.ceil((lead + days) / 7) * 7;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="month-grid">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="dow">{d}</div>)}
      {Array.from({ length: total }, (_, k) => {
        const n = k - lead + 1;
        if (n < 1 || n > days) return <div key={k} className="cell out" />;
        const date = `${month}-${String(n).padStart(2, '0')}`;
        const here = items.filter((i) => i.date === date);
        return (
          <div key={k} className={`cell${date === today ? ' today' : ''}`}>
            <span className="cell-num">{n}</span>
            {here.map((i) => <button key={i.id} className={`chip-post st-${i.effStatus}`} aria-pressed={selected === i.id} onClick={() => onPick(i.id)} title={statusInfo(i.effStatus).label} aria-label={`${chipLabel(i)}: ${i.title}, ${statusInfo(i.effStatus).label}`}><strong>{chipLabel(i)}</strong><span className="chip-title">{i.title}</span></button>)}
          </div>
        );
      })}
    </div>
  );
}

function groupsOf(items: ViewItem[]) {
  const sorted = [...items].sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0) || a.order - b.order);
  const groups: { name: string; items: ViewItem[] }[] = [];
  for (const it of sorted) {
    const name = it.group || (it.date ? new Date(it.date + 'T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : 'Posts');
    let g = groups.find((x) => x.name === name);
    if (!g) { g = { name, items: [] }; groups.push(g); }
    g.items.push(it);
  }
  return groups;
}

function ListView({ items, notes, selected, onPick }: { items: ViewItem[]; notes: Record<string, string>; selected: string | null; onPick: (id: string) => void }) {
  return (
    <>
      {groupsOf(items).map((g) => (
        <section key={g.name} className="week">
          <h2>{g.name}</h2>
          {notes[g.name] && <p className="small muted" style={{ margin: 0 }}>{notes[g.name]}</p>}
          {g.items.map((i) => (
            <button key={i.id} className="post-row" aria-pressed={selected === i.id} onClick={() => onPick(i.id)}>
              <div className="post-when">{i.date ? <><b>{+i.date.slice(8, 10)}</b>{new Date(i.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', month: 'short' })}</> : (i.when || '—')}</div>
              <div className="post-info">
                <div className="post-title">{i.title}</div>
                <div className="meta"><StatusPill status={i.effStatus} /><span className="tag">{formatLabel(i.format)}</span>{i.platforms.map((p) => <span key={p} className="tag">{platformLabel(p)}</span>)}</div>
                <div className="print-only"><PostBody it={i} /></div>
              </div>
            </button>
          ))}
        </section>
      ))}
    </>
  );
}

function BoardView({ items, selected, onPick }: { items: ViewItem[]; selected: string | null; onPick: (id: string) => void }) {
  return (
    <div className="board">
      {STATUSES.map((s) => {
        const here = items.filter((i) => i.effStatus === s.value);
        return (
          <div key={s.value} className="board-col">
            <h3><span>{s.label}</span><span className="muted">{here.length}</span></h3>
            {here.map((i) => (
              <button key={i.id} className="board-card" aria-pressed={selected === i.id} onClick={() => onPick(i.id)}>
                <span className="small muted">{whenLabel(i)} · {formatLabel(i.format)}</span>
                <span style={{ fontWeight: 600 }}>{i.title}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
