import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { formatLabel, platformLabel, readClientLink, statusInfo, type ClientLinkDoc, type ClientPost, type PublishedCalendar } from '../data/calendars';
import { whenLabel } from '../components/PostDetails';
import ReportView from '../components/ReportView';
import PlanOverview from '../components/PlanOverview';
import type { SharedReport } from '../data/reports';
import './calendar.css';

type Data = { link: ClientLinkDoc; report: SharedReport | null; calendars: (PublishedCalendar & { id: string })[] };

/** What the client sees: only the calendars published to their link, with no team notes, briefs or links. */
export default function ClientLinkPage() {
  const { linkId = '' } = useParams();
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const wantsReport = useLocation().pathname.endsWith('/report');
  const [view, setView] = useState<'calendars' | 'report'>(wantsReport ? 'report' : 'calendars');
  useEffect(() => {
    if (!/^[0-9a-f]{32}$/.test(linkId)) { setData(null); return; }
    readClientLink(linkId).then(setData, (e: Error) => setErr(e.message));
  }, [linkId]);
  const showReport = !!data?.report && (view === 'report' || !data.calendars.length);
  useEffect(() => { if (data) document.title = `${data.link.clientName} · ${showReport ? 'Report' : 'Content calendar'}`; }, [data, showReport]);

  if (err) return <Shell><div className="error" role="alert">This link couldn't be opened just now. Please try again in a minute.</div></Shell>;
  if (data === undefined) return <Shell><p className="muted">Loading…</p></Shell>;
  if (data === null) return <Shell><div className="card stack"><h2>This link isn't active</h2><p style={{ margin: 0 }}>It may have been replaced with a new one. Please ask Say It Social for the current link.</p></div></Shell>;

  const cals = data.calendars;
  const cal = cals.find((c) => c.id === open) ?? cals[0];
  return (
    <Shell name={data.link.clientName} color={data.link.color} logo={data.link.logo}>
      {data.report && cals.length > 0 && (
        <div className="seg no-print" role="group" aria-label="What to show">
          <button aria-pressed={!showReport} onClick={() => setView('calendars')}>Content calendar</button>
          <button aria-pressed={showReport} onClick={() => setView('report')}>Report</button>
        </div>
      )}
      {showReport ? (
        <>
          <div><h1 style={{ fontSize: 28, lineHeight: '34px' }}>Performance report</h1></div>
          <ReportView data={data.report!} />
        </>
      ) : cals.length === 0 ? (
        <div className="card"><p style={{ margin: 0 }}>Nothing has been shared here yet.</p></div>
      ) : (
        <>
          {cals.length > 1 && (
            <div className="tabs no-print" role="tablist" aria-label="Calendars">
              {cals.map((c) => <button key={c.id} role="tab" aria-selected={c.id === cal!.id} onClick={() => setOpen(c.id)}>{c.title}</button>)}
            </div>
          )}
          <Calendar cal={cal!} />
        </>
      )}
    </Shell>
  );
}

function Shell({ name, color, logo, children }: { name?: string; color?: string; logo?: string | null; children: React.ReactNode }) {
  return (
    <div className="cl">
      <header className="cl-head">
        <div className="cl-inner row between">
          <div className="row" style={{ gap: 12 }}>
            <img src={`${import.meta.env.BASE_URL}mark.png`} alt="Say It Social" height={36} style={{ borderRadius: 8 }} />
            {logo && <img className="cl-logo" src={logo} alt={name ? `${name} logo` : ''} />}
            {name && <div><div className="cl-for">Prepared for</div><div className="cl-name">{name}</div></div>}
          </div>
          <span className="cl-tag" style={color ? { borderColor: color } : undefined}>Private link · view only</span>
        </div>
      </header>
      <main className="cl-inner stack" style={{ padding: '28px 20px 60px' }}>{children}</main>
    </div>
  );
}

function groups(posts: ClientPost[]) {
  const out: { name: string; posts: ClientPost[] }[] = [];
  const sorted = [...posts].sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0));
  for (const p of sorted) {
    const name = p.group || (p.date ? new Date(p.date + 'T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : 'Posts');
    let g = out.find((x) => x.name === name);
    if (!g) { g = { name, posts: [] }; out.push(g); }
    g.posts.push(p);
  }
  return out;
}

function Calendar({ cal }: { cal: PublishedCalendar & { id: string } }) {
  const counts = new Map<string, number>();
  cal.posts.forEach((p) => counts.set(p.status, (counts.get(p.status) ?? 0) + 1));
  return (
    <>
      <div className="row between">
        <div>
          <h1 style={{ fontSize: 28, lineHeight: '34px' }}>{cal.title}</h1>
          <div className="muted">{countLabel(cal.posts)}{cal.publishedAt ? ` · updated ${cal.publishedAt.toDate().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</div>
        </div>
        <button className="btn no-print" onClick={() => window.print()}>Download PDF</button>
      </div>
      <PlanOverview blocks={cal.overview} />
      <div className="legend">{[...counts].map(([s, n]) => <span key={s}><i style={{ background: statusInfo(s as never).color }} />{statusInfo(s as never).label} {n}</span>)}</div>
      {groups(cal.posts).map((g) => (
        <section key={g.name} className="week">
          <h2>{g.name}</h2>
          {cal.groupNotes?.[g.name] && <p className="small muted" style={{ margin: 0 }}>{cal.groupNotes[g.name]}</p>}
          {g.posts.map((p) => (
            <article key={p.id} className="cl-post">
              <div className="row between" style={{ gap: 8 }}>
                <span className="small muted">{whenLabel(p, true)} · {formatLabel(p.format)}{p.platforms.length ? ` · ${p.platforms.map(platformLabel).join(', ')}` : ''}</span>
                <span className={`pill ${statusInfo(p.status).pill}`}>{statusInfo(p.status).label}</span>
              </div>
              <h3>{p.title}</h3>
              {p.details?.length ? (
                <div className="post-details">
                  {p.details.map((b, i) => (
                    <div key={i}>
                      {b.label && <div className="sec-label">{b.label}</div>}
                      {b.text && <div className="prose">{b.text}</div>}
                      {b.items && <ol>{b.items.map((x, j) => <li key={j} className="prose">{x}</li>)}</ol>}
                    </div>
                  ))}
                  {p.caption && <div><div className="sec-label">Caption</div><div className="prose">{p.caption}</div></div>}
                </div>
              ) : p.caption ? <div className="prose">{p.caption}</div> : p.idea && <div>{p.idea.label && <div className="sec-label">{p.idea.label}</div>}<div className="prose">{p.idea.text}</div></div>}
              {p.hashtags.length > 0 && <div className="small muted">{p.hashtags.join(' ')}</div>}
            </article>
          ))}
        </section>
      ))}
    </>
  );
}

function countLabel(posts: ClientPost[]) {
  const stories = posts.filter((p) => p.kind === 'story').length, feed = posts.length - stories;
  return `${feed} post${feed === 1 ? '' : 's'}${stories ? `, ${stories} ${stories === 1 ? 'story' : 'stories'}` : ''}`;
}
