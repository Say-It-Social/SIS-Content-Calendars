import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMember } from '../auth';
import { useClients, useMembers } from '../data/useCalendar';
import { formatLabel, watchCampaigns, watchItems, type Campaign, type Item } from '../data/calendars';
import type { Client } from '../data/clients';
import { fmtDay, personName } from '../data/people';
import { addDays, todayStr } from '../data/tasks';
import { addIdea, choiceKey, readTrendsFile, saveTrends, setChecked, setChoice, watchTrends, type Trend, type TrendBrief, type TrendChoice, type TrendIdea, type TrendRound } from '../data/trends';
import Modal from '../components/Modal';
import './calendar.css';
import './work.css';
import './trends.css';

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
const BRIEF_ROWS: [keyof TrendBrief, string][] = [['hook', 'Hook'], ['direction', 'Content direction'], ['visual', 'Visual brief'], ['caption', 'Caption'], ['hashtags', 'Hashtags'], ['assets', 'Assets needed'], ['notes', 'Notes']];

/** The week's Instagram trends, what each client could do with them, and a brief for the designer. */
export default function TrendsPage() {
  const { member, me } = useMember();
  const isAdmin = member.role === 'admin';
  const canEdit = isAdmin || member.role === 'member';
  const { clients } = useClients();
  const members = useMembers();
  const [rounds, setRounds] = useState<TrendRound[] | null>(null);
  const [pick, setPick] = useState('');
  const [client, setClient] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [adding, setAdding] = useState<{ trend: Trend; idea: TrendIdea; client: Client } | null>(null);
  useEffect(() => watchTrends(setRounds, (e) => { setErr(e.message); setRounds([]); }), []);

  const run = async (fn: () => Promise<unknown>, done = '') => { setErr(''); setOk(''); try { await fn(); setOk(done); } catch (e) { setErr(words(e)); } };
  const load = async (file?: File) => {
    if (!file) return;
    if (file.size > 800_000) { setErr('That file is too big to be a trends file.'); return; }
    await run(async () => { const r = readTrendsFile(await file.text()); await saveTrends(me, r); setPick(r.date); setClient(''); }, 'Trends loaded.');
  };

  const round = rounds?.find((r) => r.id === pick) ?? rounds?.[0];
  const live = (clients ?? []).filter((c) => !c.archived);
  const named = (ids: string[]) => ids.map((id) => live.find((c) => c.id === id)).filter((c): c is Client => !!c);
  const inRound = live.filter((c) => round?.trends.some((t) => t.ideas.some((i) => i.clients.includes(c.id))));
  const shown = (round?.trends ?? []).filter((t) => !client || t.ideas.some((i) => i.clients.includes(client)) || t.skip.some((s) => s.clients.includes(client)));

  return (
    <>
      <div className="work-head">
        <div><h1>Trends</h1><p className="muted" style={{ margin: '4px 0 0' }}>What's going around on Instagram, and how each client could use it.</p></div>
        {canEdit && (
          <label className="btn btn-primary tr-file">Load a trends file
            <input type="file" accept=".json,application/json" className="sr-only" aria-label="Load a trends file" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        )}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}
      {!rounds || !clients ? <p className="muted">Loading trends…</p> : !round ? <div className="card empty muted">No trends yet. Load this week's trends file to start.</div> : (
        <>
          <div className="form-grid tr-filters">
            <label className="field"><span>Round-up</span>
              <select className="input" value={round.id} onChange={(e) => { setPick(e.target.value); setClient(''); }}>{rounds.map((r) => <option key={r.id} value={r.id}>{fmtDay(r.date)} {r.date.slice(0, 4)}</option>)}</select>
            </label>
            <label className="field"><span>Client</span>
              <select className="input" value={client} onChange={(e) => setClient(e.target.value)}><option value="">All clients</option>{inRound.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </label>
          </div>
          <div className="tr-grid">
            {shown.map((t) => (
              <TrendCard key={t.id} t={t} round={round} client={client} named={named} isAdmin={isAdmin} canEdit={canEdit} checkedBy={round.checked[t.id] ? personName(round.checked[t.id], members) || 'the team' : ''}
                onCheck={() => void run(() => setChecked(round.id, t.id, me))}
                onChoice={(i, c, x) => void run(() => setChoice(round.id, i, c, x))}
                me={me} onAdd={(idea, c) => { setOk(''); setErr(''); setAdding({ trend: t, idea, client: c }); }} />
            ))}
          </div>
        </>
      )}
      {adding && round && (
        <AddForm {...adding} round={round.id} me={me} members={members} onClose={() => setAdding(null)}
          onDone={() => { setOk(`Added to ${adding.client.name}'s calendar, with a brief on the Briefs page.`); setAdding(null); }} />
      )}
    </>
  );
}

function TrendCard({ t, round, client, named, isAdmin, canEdit, checkedBy, me, onCheck, onChoice, onAdd }: {
  t: Trend; round: TrendRound; client: string; named: (ids: string[]) => Client[]; isAdmin: boolean; canEdit: boolean; checkedBy: string; me: string;
  onCheck: () => void; onChoice: (i: TrendIdea, client: string, c: TrendChoice | null) => void; onAdd: (i: TrendIdea, c: Client) => void;
}) {
  const late = !!t.useBy && t.useBy < todayStr();
  const ideas = t.ideas.filter((i) => named(i.clients).some((c) => !client || c.id === client));
  const skips = t.skip.map((s) => ({ ...s, who: named(s.clients).filter((c) => !client || c.id === client) })).filter((s) => s.who.length);
  return (
    <section className="card stack tr-card" aria-label={t.name}>
      <div>
        <h2>{t.name}</h2>
        <div className="meta tr-meta">
          {t.listed && <span className="tag">Listed {fmtDay(t.listed)}</span>}
          {t.useBy && <span className={`tag${late ? ' tr-late' : ''}`}>{late ? 'Was best by' : 'Use by'} {fmtDay(t.useBy)}</span>}
          <span className={`tag ${checkedBy ? 'tr-ok' : 'tr-wait'}`}>{checkedBy ? `Checked in Instagram by ${checkedBy}` : 'Not checked in Instagram yet'}</span>
        </div>
      </div>
      <p className="tr-p">{t.how}</p>
      <p className="tr-p small"><b>Sound:</b> {t.soundUrl ? <a href={t.soundUrl} target="_blank" rel="noreferrer">{t.sound}</a> : t.sound}{t.licensed && '. Commercial song: check the account can use it'}</p>
      <div className="row tr-links">
        {t.links.map((l) => <a key={l.url} className="small" href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}
        {canEdit && !checkedBy && <button className="btn-link small" onClick={onCheck}>I've checked it in Instagram</button>}
      </div>
      {ideas.map((i) => <Idea key={i.id} i={i} who={named(i.clients).filter((c) => !client || c.id === client)} round={round} isAdmin={isAdmin} me={me} onChoice={onChoice} onAdd={onAdd} />)}
      {skips.map((s) => <div key={s.why} className="tr-idea small"><b>Leave out: {s.who.map((c) => c.name).join(', ')}.</b> {s.why}</div>)}
    </section>
  );
}

function Idea({ i, who, round, isAdmin, me, onChoice, onAdd }: { i: TrendIdea; who: Client[]; round: TrendRound; isAdmin: boolean; me: string; onChoice: (i: TrendIdea, client: string, c: TrendChoice | null) => void; onAdd: (i: TrendIdea, c: Client) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tr-idea">
      <div className="sec-label">{i.industry}</div>
      <p className="tr-p">{i.angle}</p>
      <button className="btn-link small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the creative brief' : 'Show the creative brief'}</button>
      {open && (
        <div className="tr-brief">
          <div><div className="sec-label">Title</div><div className="prose">{i.brief.title} ({formatLabel(i.brief.format)})</div></div>
          {BRIEF_ROWS.filter(([k]) => i.brief[k]).map(([k, label]) => <div key={k}><div className="sec-label">{label}</div><div className="prose">{i.brief[k]}</div></div>)}
        </div>
      )}
      {who.map((c) => {
        const x = round.choices[choiceKey(i, c.id)];
        return (
          <div key={c.id} className="tr-client">
            <span className="tr-name"><i className="dot" style={{ background: c.color }} />{c.name}</span>
            {x?.what === 'added' ? <span className="small"><Link to={`/clients/${c.id}/${x.cid}`}>On the calendar</Link> · <Link to="/briefs">Briefs</Link></span>
              : x?.what === 'skipped' ? <span className="small muted">Skipped {isAdmin && <button className="btn-link small" onClick={() => onChoice(i, c.id, null)} aria-label={`Undo skip for ${c.name}`}>Undo</button>}</span>
                : isAdmin ? (
                  <span className="row" style={{ gap: 6 }}>
                    <button className="btn" onClick={() => onAdd(i, c)} aria-label={`Add to ${c.name}'s calendar`}>Add to calendar</button>
                    <button className="btn-link small" onClick={() => onChoice(i, c.id, { what: 'skipped', by: me })} aria-label={`Skip for ${c.name}`}>Skip</button>
                  </span>
                ) : <span className="small muted">Waiting for a decision</span>}
          </div>
        );
      })}
    </div>
  );
}

function AddForm({ trend, idea, client, round, me, members, onClose, onDone }: {
  trend: Trend; idea: TrendIdea; client: Client; round: string; me: string; members: ReturnType<typeof useMembers>; onClose: () => void; onDone: () => void;
}) {
  const today = todayStr();
  const first = addDays(today, 3);
  const [cals, setCals] = useState<Campaign[] | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [cid, setCid] = useState('');
  const [date, setDate] = useState(trend.useBy && trend.useBy < first && trend.useBy >= today ? trend.useBy : first);
  const [assignee, setAssignee] = useState('');
  const [deadline, setDeadline] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => watchCampaigns(client.id, (c) => setCals(c.filter((x) => !x.archived)), (e) => { setErr(e.message); setCals([]); }), [client.id]);
  // Until someone picks one: the calendar that covers the post's date, else the newest.
  const campaign = cals?.find((c) => c.id === cid) ?? cals?.find((c) => c.start && c.end && c.start <= date && date <= c.end) ?? cals?.[0];
  const calId = campaign?.id;
  useEffect(() => { setItems(null); return calId ? watchItems(calId, setItems, (e) => setErr(e.message)) : undefined; }, [calId]);
  const outside = !!campaign?.start && !!campaign.end && (date < campaign.start || date > campaign.end);
  const due = deadline || (addDays(date || today, -1) < today ? today : addDays(date || today, -1));

  const save = async () => {
    if (!campaign || !items) return;
    if (!date) { setErr('Pick the date of the post.'); return; }
    if (!assignee) { setErr('Pick who the brief is for.'); return; }
    setErr(''); setBusy(true);
    try { await addIdea(me, { round, trend, idea, client, campaign, order: Math.max(0, ...items.map((i) => i.order)) + 1, date, assignee, deadline: due }); onDone(); }
    catch (e) { setErr(words(e)); setBusy(false); }
  };
  return (
    <Modal title={`Add to ${client.name}`} onClose={() => { if (!busy) onClose(); }}
      footer={<><button className="btn btn-primary" disabled={busy || !campaign || !items} onClick={() => void save()}>{busy ? 'Adding…' : 'Add post and brief'}</button><button className="btn" disabled={busy} onClick={onClose}>Cancel</button></>}>
      <div className="stack" style={{ gap: 12 }}>
        <p className="small muted" style={{ margin: 0 }}>Adds "{idea.brief.title}" as a draft post and sends the creative brief to the Briefs page. The client sees it only after you publish the calendar to their link.</p>
        {cals && !cals.length && <div className="notice">{client.name} has no calendar yet. <Link to={`/clients/${client.id}`}>Make one first</Link>.</div>}
        {campaign && <label className="field"><span>Calendar</span><select className="input" value={campaign.id} onChange={(e) => setCid(e.target.value)}>{cals!.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
        <label className="field"><span>Post date</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        {outside && <div className="small" style={{ color: 'var(--warn-text)' }}>This date is outside the calendar's own dates.</div>}
        <label className="field"><span>Designer</span><select className="input" value={assignee} onChange={(e) => { setAssignee(e.target.value); setErr(''); }}><option value="">Pick a person</option>{members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}</select></label>
        <label className="field"><span>Brief deadline</span><input className="input" type="date" value={due} onChange={(e) => setDeadline(e.target.value)} /></label>
        {err && <div className="error" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}
