import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMember } from '../auth';
import { CAMPAIGN_TYPES, createCampaign, createClientLink, deleteCampaign, editCampaign, resetClientLink, watchCampaigns, type Campaign } from '../data/calendars';
import { deleteClient, setArchived, updateClient } from '../data/clients';
import Modal from '../components/Modal';
import ClientMark from '../components/ClientMark';
import ClientForm from '../components/ClientForm';
import ImportCalendar from '../components/ImportCalendar';
import { useClient } from '../data/useCalendar';
import Icon from '../components/Icon';
import { priorityRank, watchTasks, type Task } from '../data/tasks';
import { DueChip, PriorityBadge } from '../components/TaskBadges';
import { groupRank, watchAssets, watchNotes, type Asset } from '../data/brandKit';
import './calendar.css';
import './brandkit.css';

const monthName = (iso?: string | null) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : 'No dates');
const nextMonth = () => { const d = new Date(); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 7); };

export default function ClientPage() {
  const { slug = '' } = useParams();
  const nav = useNavigate();
  const { member, me } = useMember();
  const { client, err: clientErr } = useClient(slug);
  const [cals, setCals] = useState<Campaign[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState<{ title: string; type: string; month: string; copyFrom: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [calEdit, setCalEdit] = useState<{ c: Campaign; title: string; type: string; month: string; confirm: string } | null>(null);
  useEffect(() => watchCampaigns(slug, setCals, (e) => setErr(e.message)), [slug]);
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => watchTasks(setTasks, () => setTasks([])), []);
  const openTasks = tasks.filter((t) => t.status !== 'done' && (t.client === slug || t.client === `prospect-${slug}`))
    .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || (a.due || '9999').localeCompare(b.due || '9999'));

  const [kit, setKit] = useState<Asset[] | null>(null);
  const [hasNotes, setHasNotes] = useState(false);
  useEffect(() => watchAssets(slug, setKit, () => setKit([])), [slug]);
  useEffect(() => watchNotes(slug, (n) => setHasNotes(!!n?.text)), [slug]);

  const canEdit = member.role === 'admin' || member.role === 'member';
  const isAdmin = member.role === 'admin';
  if (clientErr) return <div className="error" role="alert">{clientErr}</div>;
  if (client === undefined || cals === null) return <p className="muted">Loading…</p>;
  if (client === null) return <div className="card stack"><h2>This client isn't here</h2><p style={{ margin: 0 }}><Link to="/clients">Back to clients</Link></p></div>;

  const moved = new Set(cals.map((c) => c.legacyUrl).filter(Boolean));
  const oldOnly = client.legacyCalendars.filter((l) => !moved.has(l.url));
  const linkUrl = client.linkId ? `${location.origin}/app/c/${client.linkId}` : '';
  const published = cals.filter((c) => c.publishedTo && c.publishedTo === client.linkId);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label); setErr('');
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); }
  };
  const closeEdit = () => { setEditing(false); setConfirmDel(false); setErr(''); };
  const closeCal = () => { setCalEdit(null); setErr(''); };
  const create = () => run('create', async () => {
    if (!form || !form.title.trim()) throw new Error('Give the calendar a name.');
    const id = await createCampaign(me, { client: slug, title: form.title, type: form.type, month: form.month, copyFrom: form.copyFrom || null });
    nav(`/clients/${slug}/${id}`);
  });

  return (
    <>
      <div className="crumbs"><Link to="/clients">Clients</Link> / {client.name}</div>
      <div className="cal-head">
        <div className="cal-id">
          <ClientMark name={client.name} color={client.color} logo={client.logo} />
          <div><h1 style={{ fontSize: 28, lineHeight: '34px' }}>{client.name}</h1><div className="muted">{[client.location, client.platforms].filter(Boolean).join(' · ')}</div></div>
        </div>
        {canEdit && <div className="row mobile-full" style={{ gap: 10 }}>
          <button className="btn mobile-full" onClick={() => { setErr(''); setEditing(true); }}>Edit client</button>
          {!form && !importing && <button className="btn mobile-full" onClick={() => setImporting(true)}>Import a calendar file</button>}
          {!form && !importing && <button className="btn btn-primary mobile-full" onClick={() => setForm({ title: '', type: CAMPAIGN_TYPES[0]!.value, month: nextMonth(), copyFrom: '' })}>New calendar</button>}
        </div>}
      </div>
      {client.archived && <div className="card small" style={{ background: 'var(--sun-tint)' }}>{client.name} is archived, so it's hidden from the client list. Use Edit client to restore it.</div>}

      {editing && (
        <Modal title={`Edit ${client.name}`} onClose={closeEdit}>
          {err && <div className="error" role="alert">{err}</div>}
          <ClientForm initial={client} busy={busy === 'client'} submitLabel="Save changes" onCancel={closeEdit}
            onSubmit={(d) => void run('client', async () => { await updateClient(me, slug, d); setEditing(false); })} />
          <div className="danger-zone stack" style={{ gap: 10 }}>
            <div className="row between">
              <span className="small">{client.archived ? 'Archived clients are hidden from the client list.' : 'Archive hides the client from the list. Nothing is deleted.'}</span>
              <button className="btn" disabled={!!busy} onClick={() => void run('archive', async () => { await setArchived(me, slug, !client.archived); setEditing(false); })}>{client.archived ? 'Restore client' : 'Archive client'}</button>
            </div>
            {isAdmin && (confirmDel ? (
              <div className="stack" style={{ gap: 8 }}>
                <span className="small">{cals.length ? `${client.name} still has ${cals.length} calendar${cals.length === 1 ? '' : 's'}. Delete those first, or archive the client instead.` : `This removes ${client.name} for good${client.linkId ? ', and its client link stops working' : ''}. It can't be undone.`}</span>
                <div className="row">
                  {!cals.length && <button className="btn btn-danger" disabled={!!busy} onClick={() => void run('delete', async () => { await deleteClient(me, slug); nav('/clients'); })}>{busy === 'delete' ? 'Deleting…' : `Delete ${client.name}`}</button>}
                  <button className="btn-link small" onClick={() => setConfirmDel(false)}>Cancel</button>
                </div>
              </div>
            ) : <div><button className="btn-link small" style={{ color: 'var(--danger)' }} onClick={() => setConfirmDel(true)}>Delete this client</button></div>)}
          </div>
        </Modal>
      )}

      {calEdit && (
        <Modal title="Edit calendar" label={`Edit ${calEdit.c.title}`} onClose={closeCal}>
          {err && <div className="error" role="alert">{err}</div>}
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void run('cal', async () => { await editCampaign(me, calEdit.c, calEdit); setCalEdit(null); }); }}>
            <div className="grid-2">
              <label className="field"><span>Name</span><input className="input" required value={calEdit.title} onChange={(e) => setCalEdit({ ...calEdit, title: e.target.value })} /></label>
              <label className="field"><span>Month</span><input className="input" type="month" value={calEdit.month} onChange={(e) => setCalEdit({ ...calEdit, month: e.target.value })} /></label>
              <label className="field"><span>Type</span><select className="input" value={calEdit.type} onChange={(e) => setCalEdit({ ...calEdit, type: e.target.value })}>{[...CAMPAIGN_TYPES, ...(CAMPAIGN_TYPES.some((t) => t.value === calEdit.c.type) ? [] : [{ value: calEdit.c.type, label: calEdit.c.type }])].map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
            </div>
            {calEdit.month !== (calEdit.c.start ?? '').slice(0, 7) && <p className="small muted" style={{ margin: 0 }}>Posts keep their own dates. Change them in the calendar if they should move too.</p>}
            <div className="row"><button className="btn btn-primary" disabled={!!busy}>{busy === 'cal' ? 'Saving…' : 'Save changes'}</button><button type="button" className="btn" onClick={closeCal}>Cancel</button></div>
          </form>
          <div className="danger-zone stack" style={{ gap: 8 }}>
            {calEdit.confirm === 'ask' ? (
              <>
                <span className="small">This deletes {calEdit.c.title} and all its posts{calEdit.c.publishedTo ? ', and takes it off the client link' : ''}. It can't be undone.</span>
                <div className="row">
                  <button className="btn btn-danger" disabled={!!busy} onClick={() => void run('caldel', async () => { await deleteCampaign(me, calEdit.c.id); setCalEdit(null); })}>{busy === 'caldel' ? 'Deleting…' : 'Delete calendar'}</button>
                  <button className="btn-link small" onClick={() => setCalEdit({ ...calEdit, confirm: '' })}>Cancel</button>
                </div>
              </>
            ) : <div><button className="btn-link small" style={{ color: 'var(--danger)' }} onClick={() => setCalEdit({ ...calEdit, confirm: 'ask' })}>Delete this calendar</button></div>}
          </div>
        </Modal>
      )}
      {err && !editing && !calEdit && <div className="error" role="alert">{err}</div>}

      {importing && canEdit && <ImportCalendar me={me} client={slug} clientName={client.name} existing={cals}
        onCancel={() => setImporting(false)} onDone={(id) => { setImporting(false); nav(`/clients/${slug}/${id}`); }} />}

      {form && (
        <div className="card stack">
          <h2 style={{ fontSize: 18 }}>New calendar</h2>
          <div className="grid-2">
            <label className="field"><span>Name</span><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="January 2027" /></label>
            <label className="field"><span>Month</span><input className="input" type="month" value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} /></label>
            <label className="field"><span>Type</span><select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{CAMPAIGN_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
            <label className="field"><span>Start from</span><select className="input" value={form.copyFrom} onChange={(e) => setForm({ ...form, copyFrom: e.target.value })}><option value="">A blank calendar</option>{cals.map((c) => <option key={c.id} value={c.id}>The slots of {c.title}</option>)}</select></label>
          </div>
          {form.copyFrom && <p className="small muted" style={{ margin: 0 }}>Copies each post's day, format and platforms into the new month. Titles, captions and briefs start empty.</p>}
          <div className="row"><button className="btn btn-primary" disabled={!!busy} onClick={() => void create()}>{busy === 'create' ? 'Creating…' : 'Create calendar'}</button><button className="btn" onClick={() => setForm(null)}>Cancel</button></div>
        </div>
      )}

      <section className="stack">
        <h2>Calendars</h2>
        {cals.length === 0 && oldOnly.length === 0 && <p className="muted">No calendars yet.</p>}
        <div className="grid-2">
          {cals.map((c) => (
            <div key={c.id} className="card stack" style={{ gap: 6 }}>
              <div className="row between"><h3 style={{ fontWeight: 600, fontSize: 16 }}><Link to={`/clients/${slug}/${c.id}`} style={{ textDecoration: 'none' }}>{c.title}{c.person ? ` · ${c.person}` : ''}</Link></h3>{c.publishedTo && <span className="pill pill-approved">On client link</span>}</div>
              <div className="row between">
                <span className="small muted">{monthName(c.start)}</span>
                {canEdit && <button className="btn-link small" aria-label={`Edit ${c.title}`} onClick={() => { setErr(''); setCalEdit({ c, title: c.title, type: c.type, month: (c.start ?? '').slice(0, 7), confirm: '' }); }}>Edit</button>}
              </div>
            </div>
          ))}
          {oldOnly.map((l) => (
            <a key={l.url} href={l.url} className="card stack" style={{ gap: 6, textDecoration: 'none', color: 'inherit' }}>
              <div className="row between"><h3 style={{ fontWeight: 600, fontSize: 16 }}>{l.name}</h3><span className="pill">Old page</span></div>
              <div className="small muted">Not moved into the new app yet</div>
            </a>
          ))}
        </div>
      </section>

      <BrandKitCard slug={slug} kit={kit} hasNotes={hasNotes} />

      <section className="card stack">
        <div className="row between"><h2 style={{ fontSize: 18 }}>Open tasks</h2><Link className="small" to={`/tasks?client=${slug}`}>All tasks for {client.name}</Link></div>
        {openTasks.length ? openTasks.slice(0, 5).map((t) => (
          <div key={t.id} className="row between" style={{ gap: 12 }}><span className="row" style={{ gap: 8 }}>{(t.priority === 'urgent' || t.priority === 'high') && <PriorityBadge priority={t.priority} />}{t.title}</span>{t.due && <DueChip task={t} short />}</div>
        )) : <p className="small muted" style={{ margin: 0 }}>No open tasks for {client.name}.</p>}
        {openTasks.length > 5 && <p className="small muted" style={{ margin: 0 }}>and {openTasks.length - 5} more</p>}
      </section>

      <section className="card stack">
        <div className="row between"><h2 style={{ fontSize: 18 }}>Client link</h2><span className="small muted">View only. No sign-in needed.</span></div>
        {client.linkId ? (
          <>
            <div className="row link-row">
              <input className="input" readOnly value={linkUrl} aria-label="Client link" style={{ flex: '1 1 240px', minWidth: 0 }} onFocus={(e) => e.target.select()} />
              <button className="btn" onClick={() => { void navigator.clipboard.writeText(linkUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? 'Copied' : 'Copy'}</button>
              <a className="btn" href={linkUrl} target="_blank" rel="noreferrer"><Icon name="external" size={16} /> Open</a>
            </div>
            <p className="small" style={{ margin: 0 }}>{published.length ? `Shows ${published.map((c) => c.title).join(', ')}.` : 'Nothing is published to it yet. Open a calendar and press Publish to client.'}</p>
            {isAdmin && (confirmReset ? (
              <div className="row"><span className="small">The current link will stop working for anyone who has it.</span><button className="btn" disabled={!!busy} onClick={() => void run('reset', async () => { await resetClientLink(me, client, client.linkId!); setConfirmReset(false); })}>Make a new link</button><button className="btn-link small" onClick={() => setConfirmReset(false)}>Cancel</button></div>
            ) : <div><button className="btn-link small" onClick={() => setConfirmReset(true)}>Make a new link</button></div>)}
          </>
        ) : isAdmin ? (
          <><p className="small" style={{ margin: 0 }}>Make a private link for {client.name}. It shows only the calendars you publish to it.</p><div><button className="btn" disabled={!!busy} onClick={() => void run('link', () => createClientLink(me, client))}>Create client link</button></div></>
        ) : <p className="small muted" style={{ margin: 0 }}>An admin can create a client link.</p>}
      </section>
    </>
  );
}

/** A short look at the client's brand kit, with the way in. */
function BrandKitCard({ slug, kit, hasNotes }: { slug: string; kit: Asset[] | null; hasNotes: boolean }) {
  const logos = (kit ?? []).filter((a) => a.kind === 'logo' && a.thumb);
  const colors = (kit ?? []).filter((a) => a.kind === 'color').sort((a, b) => groupRank(a.group) - groupRank(b.group));
  const count = (k: Asset['kind'], one: string, many: string) => { const n = (kit ?? []).filter((a) => a.kind === k).length; return n ? `${n} ${n === 1 ? one : many}` : ''; };
  const parts = [count('guide', 'guidelines file', 'guidelines files'), count('logo', 'logo', 'logos'), count('color', 'colour', 'colours'), count('font', 'font', 'fonts'), count('link', 'footage link', 'footage links'), count('creative', 'past creative', 'past creatives'), hasNotes ? 'notes' : ''].filter(Boolean);
  return (
    <section className="card stack">
      <div className="row between"><h2 style={{ fontSize: 18 }}>Brand kit</h2><span className="small muted">Team only. Not on the client link.</span></div>
      {kit === null ? <p className="small muted" style={{ margin: 0 }}>Loading…</p> : parts.length ? (
        <div className="kit-summary">
          {logos.slice(0, 3).map((a) => <div key={a.id} className={`kit-summary-logo${a.file?.light ? ' bg-dark' : ''}`}><img src={a.thumb!} alt={a.label} /></div>)}
          {colors.length > 0 && <div className="kit-dots" aria-label={`Colours: ${colors.map((c) => c.value).join(', ')}`}>{colors.slice(0, 6).map((c) => <i key={c.id} style={{ background: c.value }} title={`${c.label} ${c.value}`} />)}</div>}
          <span className="small">{parts.join(' · ')}</span>
        </div>
      ) : <p className="small muted" style={{ margin: 0 }}>Keep this client's brand guidelines, logos, colours, fonts, raw footage links and past creatives in one place.</p>}
      <div><Link className="btn" to={`/clients/${slug}/kit`}>{parts.length ? 'Open brand kit' : 'Set up the brand kit'}</Link></div>
    </section>
  );
}
