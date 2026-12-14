import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMember } from '../auth';
import { watchCampaigns, type Campaign } from '../data/calendars';
import MoveCalendars from '../components/MoveCalendars';
import { createClient, loadClientList, setArchived, watchClients, type Client, type ClientDetails } from '../data/clients';
import Modal from '../components/Modal';
import ClientForm from '../components/ClientForm';
import { seedClients } from '../data/seedClients';
import Icon from '../components/Icon';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
}

export default function HubPage() {
  const { member, me } = useMember();
  const [clients, setClients] = useState<Client[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addErr, setAddErr] = useState('');
  const nav = useNavigate();

  const [cals, setCals] = useState<Campaign[]>([]);
  useEffect(() => watchClients(setClients, (e) => setErr(e.message)), []);
  useEffect(() => watchCampaigns(null, setCals, () => setCals([])), []);
  const movedUrls = useMemo(() => new Set(cals.map((c) => c.legacyUrl).filter(Boolean)), [cals]);

  const canEdit = member.role === 'admin' || member.role === 'member';
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (clients ?? [])
      .filter((c) => showArchived || !c.archived)
      .filter((c) => !needle || `${c.name} ${c.brand} ${c.location}`.toLowerCase().includes(needle));
  }, [clients, q, showArchived]);
  const activeCount = (clients ?? []).filter((c) => !c.archived).length;
  const calendarCount = (clients ?? []).filter((c) => !c.archived)
    .reduce((n, c) => n + cals.filter((x) => x.client === c.id).length + c.legacyCalendars.filter((l) => !movedUrls.has(l.url)).length, 0);

  const load = async () => {
    setBusy(true); setErr('');
    try { await loadClientList(me, seedClients); setConfirming(false); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const add = async (d: ClientDetails) => {
    setBusy(true); setAddErr('');
    try { const id = await createClient(me, d); setAdding(false); nav(`/clients/${id}`); }
    catch (e) { setAddErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <>
      <div className="row between">
        <div>
          <h1>{greeting()}{member.name ? `, ${member.name.split(' ')[0]}` : ''}</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {clients === null ? 'Loading clients…' : `${activeCount} active clients · ${calendarCount} calendars`}
          </p>
        </div>
        <div className="row mobile-full" style={{ gap: 10 }}>
        {canEdit && clients !== null && clients.length > 0 && <button className="btn btn-primary mobile-full" onClick={() => { setAddErr(''); setAdding(true); }}>Add client</button>}
        <label className="row mobile-full" style={{ gap: 8, flexWrap: 'nowrap', background: 'var(--white)', border: '1px solid #c9d2d2', borderRadius: 12, padding: '0 14px', height: 44, width: 280 }}>
          <Icon name="search" size={18} />
          <input aria-label="Search clients" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} style={{ border: 0, outline: 0, font: 'inherit', width: '100%', background: 'transparent' }} />
        </label>
        </div>
      </div>

      {adding && (
        <Modal label="Add a client" onClose={() => setAdding(false)}>
          <h2 style={{ fontSize: 20 }}>Add a client</h2>
          {addErr && <div className="error" role="alert">{addErr}</div>}
          <ClientForm busy={busy} submitLabel="Add client" onSubmit={(d) => void add(d)} onCancel={() => setAdding(false)} />
        </Modal>
      )}

      {err && <div className="error" role="alert">{err}</div>}

      {member.role === 'admin' && clients !== null && clients.length > 0 && <MoveCalendars me={me} />}

      {clients !== null && clients.length === 0 && (
        <div className="card stack">
          <h2>No clients yet</h2>
          {member.role === 'admin' ? (
            confirming ? (
              <>
                <p style={{ margin: 0 }}>These {seedClients.length} clients come from today's hub. Check the list, then load it. You can archive or edit clients afterwards.</p>
                <ul style={{ margin: 0 }}>{seedClients.map((c) => <li key={c.id}>{c.name} <span className="muted">({c.legacyCalendars.length} calendars)</span></li>)}</ul>
                <div className="row"><button className="btn btn-primary" disabled={busy} onClick={() => void load()}>Load these {seedClients.length} clients</button><button className="btn" onClick={() => setConfirming(false)}>Cancel</button></div>
              </>
            ) : (
              <>
                <p style={{ margin: 0 }}>The client list hasn't been loaded into the new app yet. You can load it from today's hub in one step.</p>
                <div><button className="btn btn-primary" onClick={() => setConfirming(true)}>Review the client list</button></div>
              </>
            )
          ) : (
            <p style={{ margin: 0 }} className="muted">An admin needs to load the client list.</p>
          )}
        </div>
      )}

      {shown.length > 0 && (
        <section className="stack">
          <div className="row between">
            <h2>Clients</h2>
            <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Show archived</label>
          </div>
          <div className="grid-2">
            {shown.map((c) => (
              <article key={c.id} className="card stack" style={{ gap: 14, opacity: c.archived ? 0.7 : 1 }}>
                <div className="row" style={{ gap: 12, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <div aria-hidden="true" style={{ width: 44, height: 44, flex: 'none', borderRadius: 12, background: `${c.color}33`, border: `2px solid ${c.color}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-head)', fontWeight: 700 }}>{initials(c.name)}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 style={{ fontWeight: 600, fontSize: 16, lineHeight: '22px' }}>{c.name}</h3>
                    <div className="small muted">{[c.location, c.platforms].filter(Boolean).join(' · ')}</div>
                  </div>
                  {c.archived && <span className="pill">Archived</span>}
                </div>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {cals.filter((x) => x.client === c.id).slice(0, 4).map((x) => (
                    <li key={x.id} className="row" style={{ gap: 8, flexWrap: 'nowrap', justifyContent: 'space-between' }}>
                      <Link to={`/clients/${c.id}/${x.id}`} style={{ fontWeight: 600, textDecoration: 'none', minWidth: 0 }}>{x.title}{x.person ? ` · ${x.person}` : ''}</Link>
                      {x.publishedTo && <span className="pill pill-approved" style={{ flex: 'none' }}>On client link</span>}
                    </li>
                  ))}
                  {cals.filter((x) => x.client === c.id).length > 4 && <li className="small"><Link to={`/clients/${c.id}`}>{cals.filter((x) => x.client === c.id).length - 4} more</Link></li>}
                  {c.legacyCalendars.filter((l) => !movedUrls.has(l.url)).map((cal) => (
                    <li key={cal.url} className="row" style={{ gap: 8, flexWrap: 'nowrap', justifyContent: 'space-between' }}>
                      <a href={cal.url} style={{ fontWeight: 600, textDecoration: 'none', minWidth: 0 }}>{cal.name}</a>
                      <span className="pill" style={{ flex: 'none' }}>Old page</span>
                    </li>
                  ))}
                  {cals.filter((x) => x.client === c.id).length === 0 && c.legacyCalendars.length === 0 && <li className="small muted">No calendars yet</li>}
                </ul>
                <div className="row between">
                  <Link className="btn" to={`/clients/${c.id}`}>Open client</Link>
                  {canEdit && <button className="btn-link small" onClick={() => void setArchived(me, c.id, !c.archived).catch((e: Error) => setErr(e.message))}>{c.archived ? 'Restore' : 'Archive'}</button>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {clients !== null && clients.length > 0 && shown.length === 0 && <p className="muted">No clients match “{q}”.</p>}
    </>
  );
}
