import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMember } from '../auth';
import {
  addItems, addShoot, blankItem, createClientLink, deleteItem, deleteShoot, type DeletedShoot, restoreItem, restoreShoot, sameShoot, updateShoot, type DeletedPost, FORMATS, formatLabel, platformLabel, PLATFORMS, publishCalendar,
  saveItem, STATUSES, unpublishCalendar, type Item, type Status, type ViewItem,
} from '../data/calendars';
import { useCalendar, useClient, useClients, useMembers } from '../data/useCalendar';
import StatusPill from '../components/StatusPill';
import { PostBody, whenLabel } from '../components/PostDetails';
import PostEditor from '../components/PostEditor';
import BulkAdd from '../components/BulkAdd';
import { briefStatusLabel, formatFromPost, platformFromPost, watchBriefsForCalendar, type Brief } from '../data/briefs';
import Modal from '../components/Modal';
import ClientMark from '../components/ClientMark';
import PlanOverview from '../components/PlanOverview';
import MonthCalendar from '../components/MonthCalendar';
import ShootDays, { shootDate as shootDateText, ShootForm, ShootPopup } from '../components/ShootDays';
import type { Shoot } from '../data/calendars';
import ExtraPostForm from '../components/ExtraPostForm';
import { PhotoGrid } from '../components/Photos';
import { watchPhotos, type Photo } from '../data/photos';
import { approvals, feedbackTime, watchFeedback, type Feedback } from '../data/feedback';
import TaskForm from '../components/TaskForm';
import { LeaveClash } from '../components/LeaveParts';
import LinkedTasks from '../components/LinkedTasks';
import { addProspect, clientOptions, createTask, relinkShootTasks, todayStr, watchProspects, watchTasksForCalendar, type Prospect, type Task, type TaskInput } from '../data/tasks';
import { fmtDay } from '../data/people';
import './calendar.css';
import ClientReport from '../components/ClientReport';
import RemindClient from '../components/RemindClient';
import './work.css';

type View = 'month' | 'list' | 'board' | 'report';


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
  const [shoot, setShoot] = useState<Shoot | null>(null);
  /** The add or edit form for a shoot day: an existing one to change, or a date to start a new one on. */
  const [shootForm, setShootForm] = useState<null | { shoot?: Shoot; date?: string }>(null);
  const [askDeleteShoot, setAskDeleteShoot] = useState(false);
  const [deletedShoot, setDeletedShoot] = useState<DeletedShoot | null>(null);
  const [shootNote, setShootNote] = useState('');
  const [addingExtra, setAddingExtra] = useState<false | { date?: string }>(false);
  const [extraNote, setExtraNote] = useState('');
  const [moved, setMoved] = useState<{ id: string; title: string; from: string | null; to: string } | null>(null);
  const [selPhotos, setSelPhotos] = useState<Photo[]>([]);
  const [editing, setEditing] = useState(false);
  const [deleted, setDeleted] = useState<{ post: DeletedPost; title: string } | null>(null);
  const [askDelete, setAskDelete] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const [f, setF] = useState({ platform: '', format: '', status: '', assignee: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  useEffect(() => watchBriefsForCalendar(cid, setBriefs), [cid]);
  const [calTasks, setCalTasks] = useState<Task[]>([]);
  useEffect(() => watchTasksForCalendar(cid, setCalTasks), [cid]);
  const { clients: allClients } = useClients();
  const [prospects, setProspects] = useState<Prospect[]>([]);
  useEffect(() => (canEdit ? watchProspects(setProspects, () => setProspects([])) : undefined), [canEdit]);
  const taskOpts = useMemo(() => clientOptions(allClients ?? [], prospects), [allClients, prospects]);
  const taskPeople = useMemo(() => members.map((m) => ({ email: m.email, name: m.name || m.email })), [members]);
  /** The task form opened from a post, Story or shoot day, already filled in. */
  const [newTask, setNewTask] = useState<TaskInput | null>(null);
  const [taskNote, setTaskNote] = useState('');
  useEffect(() => { if (!taskNote) return; const t = setTimeout(() => setTaskNote(''), 4000); return () => clearTimeout(t); }, [taskNote]);
  // Opened from a task: ?post=<id> shows that post's pop-up.
  const [params, setParams] = useSearchParams();
  const askedPost = params.get('post');
  useEffect(() => {
    if (!askedPost || !items) return;
    if (items.some((i) => i.id === askedPost)) { setSelected(askedPost); setEditing(false); }
    const next = new URLSearchParams(params); next.delete('post'); setParams(next, { replace: true });
  }, [askedPost, items, params, setParams]);
  useEffect(() => (selected ? watchPhotos(cid, selected, setSelPhotos) : (setSelPhotos([]), undefined)), [cid, selected]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [confirmOff, setConfirmOff] = useState(false);
  const [linkNote, setLinkNote] = useState<{ url: string; copied: boolean } | null>(null);
  const linkId = campaign?.publishedTo ?? null;
  useEffect(() => (linkId ? watchFeedback(linkId, cid, setFeedback) : (setFeedback([]), undefined)), [linkId, cid]);
  const approved = useMemo(() => approvals(feedback), [feedback]);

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

  /** A new shoot day starts on today if today is in this calendar's dates, otherwise on its first day. */
  const defaultShootDate = () => {
    const t = todayStr();
    return campaign.start && t < campaign.start ? campaign.start : campaign.end && t > campaign.end ? (campaign.start ?? t) : t;
  };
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
    await copyLink(linkId);
  });
  const copyLink = async (id: string) => {
    const url = `${location.origin}${import.meta.env.BASE_URL}c/${id}`;
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch { /* the browser said no; the link shows to copy by hand */ }
    setLinkNote({ url, copied });
  };
  const flagOf = (id: string) => {
    const remarks = feedback.filter((x) => x.postId === id && x.kind === 'comment').length;
    const ok = approved.has(id);
    if (!ok && !remarks) return undefined;
    return [ok ? 'Approved by the client' : '', remarks ? `${remarks} client remark${remarks === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
  };
  const addOne = (date?: string) => run('add', async () => {
    const [id] = await addItems(me, cid, [blankItem(items.length + 1, { date: date ?? campaign.start ?? null })]);
    setSelected(id!); setEditing(true);
  });
  // A post that already went out gets today as its due date, so the new task doesn't start overdue.
  const dueFrom = (d?: string | null) => (!d ? '' : d < todayStr() ? todayStr() : d);
  const taskFromPost = (it: ViewItem): TaskInput => ({
    title: it.title, client: client?.id ?? slug,
    assignees: it.assignee ? [it.assignee] : me ? [me] : [],
    due: dueFrom(it.date), priority: 'medium', status: 'todo',
    desc: [`${formatLabel(it.format)}${it.platforms.length ? ` for ${it.platforms.map(platformLabel).join(', ')}` : ''}`, it.date ? `goes out ${fmtDay(it.date)}` : it.when ? `goes out ${it.when}` : ''].filter(Boolean).join(', ') + '.',
    recurring: false, postCid: cid, postId: it.id, postTitle: it.title,
  });
  const taskFromShoot = (sh: Shoot): TaskInput => ({
    title: `Shoot: ${sh.title}`, client: client?.id ?? slug, assignees: me ? [me] : [],
    due: dueFrom(sh.date), priority: sh.priority === 'essential' ? 'high' : 'medium', status: 'todo',
    desc: sh.what || '', recurring: false, postCid: cid, postTitle: sh.title, shootDate: sh.date,
  });
  const saveNewTask = async (input: TaskInput) => {
    setErr('');
    try {
      await createTask(me, input);
      setTaskNote(`Task added${input.assignees.length ? ` for ${input.assignees.map((e) => members.find((m) => m.email === e)?.name || e).join(', ')}` : ''}. It's on the Tasks page too.`);
      setNewTask(null);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  /** The form opens at its top, even when the post was scrolled down to its Tasks part. */
  const toTop = (el: HTMLElement | null) => {
    let n = el?.parentElement ?? null;
    while (n && !n.matches('[role=dialog]') && !(n.scrollHeight > n.clientHeight && getComputedStyle(n).overflowY !== 'visible')) n = n.parentElement;
    if (n) n.scrollTop = 0;
  };
  const taskForm = (input: TaskInput, onCancel: () => void) => (
    <TaskForm key={`${input.postId ?? input.shootDate}`} initial={input} opts={taskOpts} people={taskPeople} onCancel={onCancel} onSave={saveNewTask}
      onAddClient={(name) => addProspect(me, name, taskOpts.flatMap((o) => [o.id, o.name]))}
      clash={(due, who) => <LeaveClash day={due} emails={who} members={members} what="on the due date" />} />
  );
  const saveShoot = async (s: Shoot, onLink: boolean) => {
    const before = shootForm?.shoot;
    const saved = before ? await updateShoot(me, cid, before, s, onLink) : await addShoot(me, cid, s, onLink);
    // Tasks made from the shoot day follow its new date or name. The shoot day is saved even if this part fails.
    let followed = 0, relinkFailed = false;
    if (before) { try { followed = await relinkShootTasks(cid, before, saved); } catch { relinkFailed = true; } }
    setShootForm(null); setDeletedShoot(null);
    setShootNote(`${before ? 'Saved the shoot day' : `Shoot day added for ${shootDateText(saved.date)}`}.${followed ? ` ${followed === 1 ? 'The task made from it now points' : `The ${followed} tasks made from it now point`} to the new ${before!.date !== saved.date ? 'date' : 'name'}.` : ''}${relinkFailed ? " The tasks made from it couldn't be updated just now, so they may show it as no longer on the calendar." : ''}${campaign?.publishedTo && onLink ? ' Press Update client link when you want the client to see it.' : ''}`);
    if (before) setShoot(saved);
  };
  const removeShoot = (sh: Shoot, close: () => void) => run('delete-shoot', async () => {
    const d = await deleteShoot(me, cid, sh);
    close(); setShoot(null); setAskDeleteShoot(false); setShootNote('');
    setDeletedShoot(d);
  });
  const undoDeleteShoot = () => {
    if (!deletedShoot) return;
    const back = deletedShoot; setDeletedShoot(null);
    void run('delete-shoot', () => restoreShoot(me, cid, back));
  };
  const shootModal = (sh: Shoot, close: () => void) => {
    const done = () => { close(); setNewTask(null); setAskDeleteShoot(false); };
    if (!canEdit) return <ShootPopup shoot={sh} onClose={done}><LeaveClash day={sh.date} members={members} what="on the shoot day" /></ShootPopup>;
    return newTask?.shootDate === sh.date ? (
      <Modal title="New task" onClose={done}>
        {err && <div className="error" role="alert" style={{ marginBottom: 8 }}>{err}</div>}
        <div ref={toTop} style={{ marginBottom: 8 }}><button className="btn-link small" onClick={() => setNewTask(null)}>Back to the shoot day</button></div>
        <div className="post-pop">{taskForm(newTask, () => setNewTask(null))}</div>
      </Modal>
    ) : (
      <ShootPopup shoot={sh} onClose={done} footer={askDeleteShoot ? (
        <>
          <span className="small post-del-q">Delete this shoot day? It comes off the calendar and the Today page. You can undo it straight after.</span>
          <button className="btn btn-danger" disabled={busy === 'delete-shoot'} onClick={() => void removeShoot(sh, close)}>{busy === 'delete-shoot' ? 'Deleting…' : 'Delete'}</button>
          <button className="btn" disabled={busy === 'delete-shoot'} onClick={() => setAskDeleteShoot(false)}>Keep it</button>
        </>
      ) : (
        <>
          <button className="btn" onClick={() => { close(); setNewTask(null); setShootForm({ shoot: sh }); }}>Edit shoot day</button>
          <button className="btn-link small post-delete" onClick={() => setAskDeleteShoot(true)}>Delete shoot day</button>
        </>
      )}>
        {err && <div className="error" role="alert">{err}</div>}
        {taskNote && <div className="notice" role="status">{taskNote}</div>}
        <LeaveClash day={sh.date} members={members} what="on the shoot day" />
        <LinkedTasks tasks={calTasks.filter((t) => t.shootDate === sh.date)} members={members} canEdit={canEdit} onMake={() => setNewTask(taskFromShoot(sh))} />
      </ShootPopup>
    );
  };
  const moveTo = (id: string, date: string) => {
    const it = items.find((i) => i.id === id); if (!it) return;
    setMoved({ id, title: it.title, from: it.date, to: date });
    void run('move', () => saveItem(me, cid, id, { date }));
  };
  const undoMove = () => {
    if (!moved) return;
    const back = moved; setMoved(null);
    void run('move', () => saveItem(me, cid, back.id, { date: back.from }));
  };
  const removePost = (id: string) => run('delete', async () => {
    const it = items.find((i) => i.id === id);
    const post = await deleteItem(me, cid, id);
    setSelected(null); setEditing(false); setAskDelete(null); setMoved(null);
    if (post) setDeleted({ post, title: it?.title || 'Untitled post' });
  });
  const undoDelete = () => {
    if (!deleted) return;
    const back = deleted; setDeleted(null);
    void run('delete', () => restoreItem(me, cid, back.post));
  };
  const print = () => { setView('list'); setSelected(null); setTimeout(() => window.print(), 300); };

  return (
    <>
      <div className="crumbs no-print"><Link to="/clients">Clients</Link> / <Link to={`/clients/${slug}`}>{client?.name ?? slug}</Link><span className="crumb-kit"> · <Link to={`/clients/${slug}/kit`}>Brand kit</Link></span></div>
      <div className="cal-head">
        <div className="cal-id">
          <ClientMark name={client?.name ?? slug} color={color} logo={client?.logo} />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 28, lineHeight: '34px' }}>{client?.name ?? slug}</h1>
            <div className="muted">{campaign.title}{campaign.person ? ` · ${campaign.person}` : ''} · {posts} posts{stories ? `, ${stories} stories` : ''}</div>
          </div>
        </div>
        <div className="row no-print cal-actions">
          <button className="btn" onClick={print}>Download PDF</button>
          {canEdit && (campaign.publishedTo ? (
            <>
              <button className="btn" onClick={() => void copyLink(campaign.publishedTo!)}>Copy client link</button>
              <button className="btn btn-primary" disabled={!!busy} onClick={() => void publish()}>{busy === 'publish' ? 'Updating…' : 'Update client link'}</button>
            </>
          ) : <button className="btn btn-primary" disabled={!!busy} onClick={() => void publish()}>{busy === 'publish' ? 'Publishing…' : 'Publish to client'}</button>)}
        </div>
      </div>
      {campaign.publishedTo && (
        <div className="row no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          {confirmOff ? (
            <>
              <span className="small">Take this calendar off the client link? The client won't see it until you publish it again.</span>
              <button className="btn" disabled={!!busy} onClick={() => void run('unpublish', async () => { await unpublishCalendar(me, campaign.publishedTo!, cid); setConfirmOff(false); setLinkNote(null); })}>{busy === 'unpublish' ? 'Taking it off…' : 'Take it off'}</button>
              <button className="btn-link small" onClick={() => setConfirmOff(false)}>Keep it on</button>
            </>
          ) : (
            <>
              <span className="small muted">On the client link. Changes reach the client when you press Update client link.</span>
              {canEdit && <button className="btn-link small" onClick={() => setConfirmOff(true)}>Take off client link</button>}
            </>
          )}
        </div>
      )}
      {campaign.publishedTo && canEdit && <RemindClient campaign={campaign} items={items} approved={approved} linkId={campaign.publishedTo} client={client} />}
      {linkNote && (
        <div className="notice no-print row between" role="status">
          <span className="small">{linkNote.copied ? 'Client link copied. Paste it to the client: ' : 'Published. Copy this link for the client: '}<a href={linkNote.url} target="_blank" rel="noreferrer">{linkNote.url}</a></span>
          <span className="row" style={{ gap: 6 }}>
            {!linkNote.copied && <button className="btn" onClick={() => void navigator.clipboard.writeText(linkNote.url).then(() => setLinkNote({ ...linkNote, copied: true }), () => undefined)}>Copy</button>}
            <button className="btn-link small" onClick={() => setLinkNote(null)}>Hide</button>
          </span>
        </div>
      )}
      {err && <div className="error" role="alert">{err}</div>}
      {feedback.length > 0 && <ClientFeedbackBar feedback={feedback} items={items} approvedIds={approved} onPick={(id) => { setSelected(id); setEditing(false); }} />}
      <div className="no-print"><PlanOverview blocks={campaign.overview} /></div>
      <ShootDays shoots={campaign.shoots} onPick={setShoot} onAdd={canEdit ? () => setShootForm({}) : undefined} title={`Shoot days: when the team has to be there${campaign.shoots?.length ? (campaign.shootsOnClientLink ? ' (the client sees these too)' : ' (team only)') : ''}`} />
      {shoot && shootModal(shoot, () => setShoot(null))}
      {shootForm && <ShootForm key={shootForm.shoot ? shootForm.shoot.date + shootForm.shoot.title : 'new'} shoot={shootForm.shoot} date={shootForm.date ?? defaultShootDate()}
        onClientLink={campaign.shoots?.length ? !!campaign.shootsOnClientLink : campaign.shootsOnClientLink ?? true} published={!!campaign.publishedTo}
        clash={(d) => <LeaveClash day={d} members={members} what="on the shoot day" />}
        onSave={saveShoot} onClose={() => { const back = shootForm.shoot; setShootForm(null); if (back && campaign.shoots?.some((x) => sameShoot(x, back))) setShoot(back); }} />}
      {shootNote && <div className="notice row between no-print" role="status"><span className="small">{shootNote}</span><button className="btn-link small" onClick={() => setShootNote('')}>Hide</button></div>}
      {deletedShoot && (
        <div className="notice row between no-print" role="status">
          <span className="small">Deleted the shoot day “{deletedShoot.shoot.title}” on {shootDateText(deletedShoot.shoot.date)}.{campaign.publishedTo && campaign.shootsOnClientLink ? ' If the client already saw it, it stays on their link until you press Update client link.' : ''}</span>
          <span className="row" style={{ gap: 6 }}>
            <button className="btn" disabled={busy === 'delete-shoot'} onClick={undoDeleteShoot}>Undo</button>
            <button className="btn-link small" onClick={() => setDeletedShoot(null)}>Hide</button>
          </span>
        </div>
      )}

      <div className="stack" style={{ gap: 10 }}>
        <div className="progress" role="img" aria-label={counts.map((c) => `${c.n} ${c.label}`).join(', ')}>
          {counts.map((c) => c.n > 0 && <span key={c.value} style={{ width: `${(c.n / Math.max(items.length, 1)) * 100}%`, background: c.color }} />)}
        </div>
        <div className="legend">{counts.map((c) => <span key={c.value}><i style={{ background: c.color }} />{c.label} {c.n}</span>)}</div>
      </div>

      <div className="row between no-print">
        <div className="tabs" role="tablist" aria-label="View" style={{ flex: '0 1 auto' }}>
          {(['month', 'list', 'board', 'report'] as View[]).map((v) => <button key={v} role="tab" aria-selected={shownView === v} onClick={() => setView(v)}>{v === 'month' ? 'Month' : v === 'list' ? 'List' : v === 'board' ? 'Board' : 'Report'}</button>)}
        </div>
        {shownView !== 'report' && <>
        <button className="btn mobile-only" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? 'Hide filters' : 'Filter and add'}</button>
        <div className={`filters${showFilters ? ' open' : ''}`}>
          <select className="input" aria-label="Platform" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}><option value="">All platforms</option>{PLATFORMS.map((p) => <option key={p} value={p}>{platformLabel(p)}</option>)}</select>
          <select className="input" aria-label="Format" value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}><option value="">All formats</option>{FORMATS.map((x) => <option key={x} value={x}>{formatLabel(x)}</option>)}</select>
          <select className="input" aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
          {members.length > 0 && <select className="input" aria-label="Assigned to" value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value })}><option value="">Everyone</option>{members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}</select>}
          {canEdit && <button className="btn" onClick={() => setBulk(true)}>Paste rows</button>}
          {/* Once a calendar has shoot days, this sits on the shoot days card instead, so the buttons stay on one line. */}
          {canEdit && !campaign.shoots?.length && <button className="btn" onClick={() => setShootForm({})}>Add a shoot day</button>}
          {canEdit && <button className="btn" disabled={!!busy} onClick={() => setAddingExtra({})}>Add an extra post</button>}
          {canEdit && <button className="btn btn-primary" disabled={!!busy} onClick={() => void addOne()}>Add post</button>}
        </div>
        </>}
      </div>

      {moved && (
        <div className="notice row between" role="status">
          <span className="small">Moved “{moved.title}” to {whenLabel({ date: moved.to, when: null })}.{campaign.publishedTo ? ' Press Update client link when you want the client to see the new date.' : ''}</span>
          <span className="row" style={{ gap: 6 }}>
            <button className="btn" disabled={busy === 'move'} onClick={undoMove}>Undo</button>
            <button className="btn-link small" onClick={() => setMoved(null)}>Hide</button>
          </span>
        </div>
      )}
      {deleted && (
        <div className="notice row between" role="status">
          <span className="small">Deleted “{deleted.title}”.{campaign.publishedTo ? ' The client still sees it until you press Update client link.' : ''}</span>
          <span className="row" style={{ gap: 6 }}>
            <button className="btn" disabled={busy === 'delete'} onClick={undoDelete}>Undo</button>
            <button className="btn-link small" onClick={() => setDeleted(null)}>Hide</button>
          </span>
        </div>
      )}
      {extraNote && <div className="notice" role="status"><span>{extraNote}</span><button className="btn-link small" onClick={() => setExtraNote('')}>Hide</button></div>}
      {addingExtra && <ExtraPostForm me={me} cid={cid} items={items} date={addingExtra.date} onClose={() => setAddingExtra(false)}
        onAdded={(id) => { setAddingExtra(false); setSelected(id); setEditing(false); setView('month');
          setExtraNote(campaign.publishedTo ? 'Extra post added. Press Update client link when you want the client to see it.' : 'Extra post added.'); }} />}
      {bulk && <BulkAdd start={items.length + 1} defaultMonth={campaign.start?.slice(0, 7) ?? null} onCancel={() => setBulk(false)} onAdd={async (rows) => { await addItems(me, cid, rows); setBulk(false); }} />}

      <div className="work-body">
        <div className="cal-main" style={{ flexBasis: '100%' }}>
          <div className="print-only"><h2>{campaign.title}</h2></div>
          {shownView === 'report' && <ClientReport slug={slug} name={client?.name ?? campaign.title} canEdit={canEdit} />}
          {shownView !== 'report' && filtered.length === 0 && <div className="card empty muted">{items.length ? 'No posts match these filters.' : 'No posts yet. Add the first one, or paste rows from a spreadsheet.'}</div>}
          {shownView === 'month' && filtered.length > 0 && <MonthCalendar items={filtered.map((i) => ({ ...i, status: i.effStatus, flag: flagOf(i.id), extra: !!i.extra, kind: i.kind }))} shoots={campaign.shoots} selected={selected} onPick={(id) => { setSelected(id); setEditing(false); }} onMove={canEdit ? moveTo : undefined}
            onAddOn={canEdit ? (date, what) => (what === 'shoot' ? setShootForm({ date }) : what === 'extra' ? setAddingExtra({ date }) : void addOne(date)) : undefined} renderShoot={shootModal} festivals />}
          {shownView === 'list' && filtered.length > 0 && <ListView items={filtered} notes={campaign.groupNotes ?? {}} selected={selected} onPick={(id) => { setSelected(id); setEditing(false); }} />}
          {shownView === 'board' && filtered.length > 0 && <BoardView items={filtered} selected={selected} onPick={(id) => { setSelected(id); setEditing(false); }} />}
        </div>
        {sel && (
        <Modal title={newTask?.postId === sel.id ? 'New task' : editing && canEdit ? 'Edit post' : sel.title} wide onClose={() => { setSelected(null); setEditing(false); setAskDelete(null); setNewTask(null); }}
          footer={!editing && canEdit && newTask?.postId !== sel.id ? (askDelete === sel.id ? (
            <>
              <span className="small post-del-q">Delete this post? It comes off the calendar, with its photos. You can undo it straight after.</span>
              <button className="btn btn-danger" disabled={busy === 'delete'} onClick={() => void removePost(sel.id)}>{busy === 'delete' ? 'Deleting…' : 'Delete'}</button>
              <button className="btn" disabled={busy === 'delete'} onClick={() => setAskDelete(null)}>Keep it</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => setEditing(true)}>Edit post</button>
              <label className="sr-only" htmlFor="quick-status">Status</label>
              <select id="quick-status" className="input" style={{ flex: '1 1 180px' }} value={sel.effStatus} disabled={busy === 'status'}
                onChange={(e) => void run('status', () => saveItem(me, cid, sel.id, { status: e.target.value as Status }))}>
                {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <button className="btn-link small post-delete" onClick={() => setAskDelete(sel.id)}>Delete post</button>
            </>
          )) : undefined}>
          {newTask?.postId === sel.id && canEdit ? (
            <div className="stack post-pop">
              {err && <div className="error" role="alert">{err}</div>}
              <div ref={toTop}><button className="btn-link small" onClick={() => setNewTask(null)}>Back to the post</button></div>
              {taskForm(newTask, () => setNewTask(null))}
            </div>
          ) : editing && canEdit ? (
            <div className="stack post-pop">
              <div><button className="btn-link small" onClick={() => setEditing(false)}>Back to the post</button></div>
              <PostEditor key={sel.id} it={sel} members={members} cid={cid} me={me}
                onCancel={() => setEditing(false)}
                onSave={async (patch: Partial<Item>) => { await saveItem(me, cid, sel.id, patch); setEditing(false); }}
                onDelete={() => removePost(sel.id).then(() => undefined)} />
            </div>
          ) : (
            <div className="stack post-pop">
              <div className="row between"><span className="small muted">{whenLabel(sel, true)}{sel.group ? ` · ${sel.group}` : ''}</span><StatusPill status={sel.effStatus} /></div>
              {(sel.extra || sel.hideFromClient) && <div className="meta">{sel.extra && <span className="tag tag-extra">Extra post, outside the plan</span>}{sel.hideFromClient && <span className="tag">Not on the client link</span>}</div>}
              {sel.assignee && <div className="small">Assigned to {members.find((m) => m.email === sel.assignee)?.name || sel.assignee}</div>}
              <PhotoGrid photos={selPhotos} />
              <PostBody it={sel} />
              <ClientReplies list={feedback.filter((x) => x.postId === sel.id)} approvedNow={approved.has(sel.id)}
                canMark={canEdit && approved.has(sel.id) && sel.effStatus !== 'approved' && sel.effStatus !== 'posted'} busy={busy === 'status'}
                onMark={() => void run('status', () => saveItem(me, cid, sel.id, { status: 'approved' }))} />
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
              {taskNote && <div className="notice" role="status">{taskNote}</div>}
              <LinkedTasks tasks={calTasks.filter((t) => t.postId === sel.id)} members={members} canEdit={canEdit && !!client} onMake={() => setNewTask(taskFromPost(sel))} />
            </div>
          )}
        </Modal>
        )}
      </div>
    </>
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
                <div className="meta"><StatusPill status={i.effStatus} />{i.extra && <span className="tag tag-extra">Extra</span>}<span className="tag">{formatLabel(i.format)}</span>{i.platforms.map((p) => <span key={p} className="tag">{platformLabel(p)}</span>)}</div>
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
                <span className="small muted">{whenLabel(i)} · {i.extra ? 'Extra · ' : ''}{formatLabel(i.format)}</span>
                <span style={{ fontWeight: 600 }}>{i.title}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** What the client sent from their link, across this calendar: approvals and the newest remarks. */
function ClientFeedbackBar({ feedback, items, approvedIds, onPick }: { feedback: Feedback[]; items: ViewItem[]; approvedIds: Map<string, Feedback>; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const remarks = feedback.filter((f) => f.kind === 'comment');
  const toMark = [...approvedIds.keys()].filter((id) => { const it = items.find((i) => i.id === id); return it && it.effStatus !== 'approved' && it.effStatus !== 'posted'; });
  const recent = [...remarks].reverse().slice(0, open ? 50 : 3);
  const title = (id: string) => items.find((i) => i.id === id)?.title ?? 'A post no longer in this calendar';
  return (
    <div className="client-fb no-print">
      <div className="row between">
        <strong>From the client</strong>
        <span className="small muted">{approvedIds.size} approved · {remarks.length} remark{remarks.length === 1 ? '' : 's'}{toMark.length ? ` · ${toMark.length} still to mark approved` : ''}</span>
      </div>
      {recent.map((f) => (
        <button key={f.id} className="client-fb-row" onClick={() => onPick(f.postId)}>
          <span className="small muted">{feedbackTime(f)}{f.name ? ` · ${f.name}` : ''} · {title(f.postId)}</span>
          <span>{f.text}</span>
        </button>
      ))}
      {remarks.length > 3 && <button className="btn-link small" onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${remarks.length} remarks`}</button>}
    </div>
  );
}

function ClientReplies({ list, approvedNow, canMark, busy, onMark }: { list: Feedback[]; approvedNow: boolean; canMark: boolean; busy: boolean; onMark: () => void }) {
  if (!list.length) return null;
  const said = (f: Feedback) => f.kind === 'approve' ? 'Approved the post' : f.kind === 'withdraw' ? 'Took back the approval' : f.text;
  return (
    <div className="client-replies">
      <div className="sec-label">From the client</div>
      {list.map((f) => (
        <div key={f.id} className={`client-reply k-${f.kind}`}>
          <div className="small muted">{feedbackTime(f)}{f.name ? ` · ${f.name}` : ''}</div>
          <div className="prose">{said(f)}</div>
        </div>
      ))}
      {canMark && <button className="btn btn-primary" disabled={busy} onClick={onMark}>Mark approved</button>}
      {!approvedNow && list.some((f) => f.kind === 'withdraw') && <div className="small muted">The client took their approval back.</div>}
    </div>
  );
}
