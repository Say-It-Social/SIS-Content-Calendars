import { useEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { formatLabel, platformLabel, readClientLink, statusInfo, type ClientLinkDoc, type ClientPost, type PublishedCalendar, type Status } from '../data/calendars';
import { approvals, feedbackTime, NAME_MAX, REMARK_MAX, sendFeedback, watchFeedback, type Feedback, type FeedbackKind } from '../data/feedback';
import MonthCalendar from '../components/MonthCalendar';
import ShootDays, { ShootPopup } from '../components/ShootDays';
import type { Shoot } from '../data/calendars';
import { PhotoGrid } from '../components/Photos';
import { watchPublishedPhotos, type Photo } from '../data/photos';
import Modal from '../components/Modal';
import { whenLabel } from '../components/PostDetails';
import ReportView from '../components/ReportView';
import { useSquareLogo } from '../components/ClientMark';
import PlanOverview from '../components/PlanOverview';
import type { SharedReport } from '../data/reports';
import { useLightOnly } from '../theme/theme';
import './calendar.css';

type Data = { link: ClientLinkDoc; report: SharedReport | null; calendars: (PublishedCalendar & { id: string })[] };

/** What the client sees: only the calendars published to their link, with no team notes, briefs or links. */
export default function ClientLinkPage() {
  useLightOnly();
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
          <ReportView data={data.report!} clientName={data.link.clientName} />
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
          <Calendar key={cal!.id} cal={cal!} linkId={linkId} />
        </>
      )}
    </Shell>
  );
}

function Shell({ name, color, logo, children }: { name?: string; color?: string; logo?: string | null; children: React.ReactNode }) {
  const [square, onLoad] = useSquareLogo();
  return (
    <div className="cl">
      <header className="cl-head">
        <div className="cl-inner row between">
          <div className="row" style={{ gap: 12 }}>
            <img className="cl-brand" src={`${import.meta.env.BASE_URL}sticker.png`} alt="Say It Social" />
            <div className="row cl-client" style={{ gap: 12 }}>
              {logo && <img className={square ? 'cl-logo square' : 'cl-logo'} onLoad={onLoad} src={logo} alt={name ? `${name} logo` : ''} />}
              {name && <div><div className="cl-for">Prepared for</div><div className="cl-name">{name}</div></div>}
            </div>
          </div>
          <span className="cl-tag" style={color ? { borderColor: color } : undefined}>Private link for your review</span>
        </div>
      </header>
      <main className="cl-inner stack" style={{ padding: '28px 20px 60px' }}>{children}</main>
    </div>
  );
}

const clientLabel = (s: Status) => s === 'waiting' ? 'Waiting for your review' : s === 'approved' ? 'Approved' : statusInfo(s).label;
const NAME_KEY = 'sis-client-name';

function Calendar({ cal, linkId }: { cal: PublishedCalendar & { id: string }; linkId: string }) {
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [shoot, setShoot] = useState<Shoot | null>(null);
  useEffect(() => watchFeedback(linkId, cal.id, setFeedback), [linkId, cal.id]);
  const approved = useMemo(() => approvals(feedback), [feedback]);
  const statusOf = (p: ClientPost): Status => (approved.has(p.id) && p.status !== 'posted' ? 'approved' : p.status);
  const items = cal.posts.map((p) => {
    const remarks = feedback.filter((f) => f.postId === p.id && f.kind === 'comment').length;
    return { ...p, status: statusOf(p), flag: remarks ? `${remarks} remark${remarks === 1 ? '' : 's'} from you` : undefined };
  });
  const counts = new Map<Status, number>();
  items.forEach((p) => counts.set(p.status, (counts.get(p.status) ?? 0) + 1));
  const toReview = cal.posts.filter((p) => p.status !== 'posted');
  const done = toReview.filter((p) => approved.has(p.id)).length;
  const sel = cal.posts.find((p) => p.id === selected) ?? null;
  return (
    <>
      <div className="row between">
        <div>
          <h1 style={{ fontSize: 28, lineHeight: '34px' }}>{cal.title}</h1>
          <div className="muted">{countLabel(cal.posts)}{cal.publishedAt ? ` · updated ${cal.publishedAt.toDate().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</div>
        </div>
        <button className="btn no-print" onClick={() => window.print()}>Download PDF</button>
      </div>
      <div className="card cl-summary no-print">
        <span>Tap a post to see it in full. You can approve it, or leave a remark for the team.</span>
        {toReview.length > 0 && <strong>You've approved {done} of {toReview.length}{toReview.some((p) => p.kind === 'story') ? ' posts and stories' : toReview.length === 1 ? ' post' : ' posts'}.</strong>}
      </div>
      <PlanOverview blocks={cal.overview} />
      <ShootDays shoots={cal.shoots} onPick={setShoot} title="Shoot days: when our team will visit" />
      {shoot && <ShootPopup shoot={shoot} onClose={() => setShoot(null)} />}
      <div className="legend">{[...counts].map(([s, n]) => <span key={s}><i style={{ background: statusInfo(s).color }} />{clientLabel(s)} {n}</span>)}</div>
      <MonthCalendar items={items} shoots={cal.shoots} selected={selected} onPick={setSelected} label={clientLabel} />
      {sel && <PostPopup post={sel} cid={cal.id} linkId={linkId} status={statusOf(sel)} list={feedback.filter((f) => f.postId === sel.id)} approval={approved.get(sel.id) ?? null} onClose={() => setSelected(null)} />}
    </>
  );
}

function PostPopup({ post: p, cid, linkId, status, list, approval, onClose }: {
  post: ClientPost; cid: string; linkId: string; status: Status; list: Feedback[]; approval: Feedback | null; onClose: () => void;
}) {
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [sent, setSent] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  useEffect(() => (p.photos ? watchPublishedPhotos(linkId, cid, p.id, setPhotos) : undefined), [linkId, cid, p.id, p.photos]);
  const send = async (kind: FeedbackKind) => {
    setBusy(kind); setErr(''); setSent('');
    try {
      try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* private browsing */ }
      await sendFeedback(linkId, { cid, postId: p.id, kind, text: kind === 'comment' ? text : '', name });
      if (kind === 'comment') { setText(''); setSent('Thanks, your remark has reached the team.'); }
      else setSent(kind === 'approve' ? 'Thanks, the team can see that you approved this post.' : 'Your approval is taken back.');
    } catch (e) {
      setErr(e instanceof Error && e.message === 'Write a remark first.' ? e.message : "That didn't send. Please check your connection and try again.");
    } finally { setBusy(''); }
  };
  const canApprove = p.status !== 'posted';
  return (
    <Modal title={p.title} wide onClose={onClose}
      footer={canApprove ? (approval ? (
        <>
          <span className="cl-thanks" style={{ flex: '1 1 auto' }}>You approved this post on {feedbackTime(approval)}</span>
          <button className="btn" disabled={!!busy} onClick={() => void send('withdraw')}>{busy === 'withdraw' ? 'Sending…' : 'Take back approval'}</button>
        </>
      ) : <button className="btn btn-primary" style={{ flex: '1 1 auto' }} disabled={!!busy} onClick={() => void send('approve')}>{busy === 'approve' ? 'Sending…' : 'Approve this post'}</button>) : undefined}>
      <div className="stack post-pop">
        <div className="row between" style={{ gap: 8 }}>
          <span className="small muted">{whenLabel(p, true)} · {formatLabel(p.format)}{p.platforms.length ? ` · ${p.platforms.map(platformLabel).join(', ')}` : ''}</span>
          <span className={`pill ${statusInfo(status).pill}`}>{clientLabel(status)}</span>
        </div>
        {p.extra && <div className="meta"><span className="tag tag-extra">Extra post</span></div>}
        <PhotoGrid photos={photos} />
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
        {list.length > 0 && (
          <div className="client-replies">
            <div className="sec-label">What you've sent</div>
            {list.map((f) => (
              <div key={f.id} className={`client-reply k-${f.kind}`}>
                <div className="small muted">{feedbackTime(f)}{f.name ? ` · ${f.name}` : ''}</div>
                <div className="prose">{f.kind === 'approve' ? 'Approved the post' : f.kind === 'withdraw' ? 'Took back the approval' : f.text}</div>
              </div>
            ))}
          </div>
        )}
        <div className="cl-review no-print">
          <label className="sec-label" htmlFor="cl-remark">Add a remark</label>
          <textarea id="cl-remark" className="input" maxLength={REMARK_MAX} placeholder="Changes or questions for the team" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input className="input" style={{ flex: '1 1 200px' }} aria-label="Your name (optional)" placeholder="Your name (optional)" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn" disabled={!!busy || !text.trim()} onClick={() => void send('comment')}>{busy === 'comment' ? 'Sending…' : 'Send remark'}</button>
          </div>
          {sent && <div className="cl-thanks small" role="status">{sent}</div>}
          {err && <div className="error" role="alert">{err}</div>}
        </div>
      </div>
    </Modal>
  );
}

function countLabel(posts: ClientPost[]) {
  const stories = posts.filter((p) => p.kind === 'story').length, feed = posts.length - stories;
  return `${feed} post${feed === 1 ? '' : 's'}${stories ? `, ${stories} ${stories === 1 ? 'story' : 'stories'}` : ''}`;
}
