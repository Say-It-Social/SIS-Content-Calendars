import { useEffect, useState, type FormEvent } from 'react';
import { useAuth, useMember } from '../auth';
import { addMember, removeMember, ROLES, roleLabel, updateMember, watchMembers, type Member, type Role } from '../data/members';

export default function TeamPage() {
  const { member, me } = useMember();
  const { signInRequired } = useAuth();
  const isAdmin = member.role === 'admin';
  const [members, setMembers] = useState<Member[] | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [form, setForm] = useState({ name: '', email: '', role: 'member' as Role, leads: false });
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => watchMembers(setMembers, (e) => setErr(e.message)), []);

  const run = async (fn: () => Promise<void>, done: string) => {
    setErr(''); setOk('');
    try { await fn(); setOk(done); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setErr('Enter a full email address.'); return; }
    setBusy(true);
    await run(async () => {
      await addMember(me, form);
      setForm({ name: '', email: '', role: 'member', leads: false });
    }, signInRequired ? `Added ${form.name || form.email}. They can sign in with that Google account now.` : `Added ${form.name || form.email}.`);
    setBusy(false);
  };

  return (
    <>
      <div>
        <h1>Team and access</h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          {signInRequired
            ? 'Only people on this list can sign in. Everyone here sees every client.'
            : 'Sign-in is not switched on yet, so the hub is open as it is today. This list is who will be able to sign in once it is, with these roles.'}
        </p>
      </div>

      {err && <div className="error" role="alert">{err}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}

      {isAdmin && (
        <form className="card stack" onSubmit={(e) => void submit(e)}>
          <h2>Add a team member</h2>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="field" style={{ flex: '1 1 200px' }}>Name<input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
            <label className="field" style={{ flex: '2 1 260px' }}>Google account email<input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
            <label className="field" style={{ flex: '1 1 160px' }}>Role
              <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </label>
            <label className="row small" style={{ gap: 8, height: 44 }}>
              <input type="checkbox" checked={form.role === 'admin' || form.leads} disabled={form.role === 'admin'} onChange={(e) => setForm({ ...form, leads: e.target.checked })} />Can see leads
            </label>
            <button className="btn btn-primary" disabled={busy}>Add</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>{ROLES.find((r) => r.value === form.role)?.help}.</p>
        </form>
      )}

      <section className="card">
        <div className="table-wrap">
          <table className="list stack-on-phone">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Leads</th>{isAdmin && <th><span className="sr-only">Actions</span></th>}</tr></thead>
            <tbody>
              {members === null && <tr><td colSpan={5} className="muted">Loading…</td></tr>}
              {members?.map((m) => {
                const self = signInRequired && m.email === me;
                return (
                  <tr key={m.email}>
                    <td style={{ fontWeight: 600 }}>{m.name || '—'}{self && <span className="muted small"> (you)</span>}</td>
                    <td data-label="Email">{m.email}</td>
                    <td data-label="Role">
                      {isAdmin && !self ? (
                        <select className="input" aria-label={`Role for ${m.name || m.email}`} value={m.role} onChange={(e) => void run(() => updateMember(me, m.email, { role: e.target.value as Role, ...(e.target.value === 'admin' ? { leads: true } : {}) }), 'Role changed.')}>
                          {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                      ) : roleLabel(m.role)}
                    </td>
                    <td data-label="Leads">
                      {isAdmin && !self && m.role !== 'admin' ? (
                        <input type="checkbox" aria-label={`Leads access for ${m.name || m.email}`} checked={m.leads} onChange={(e) => void run(() => updateMember(me, m.email, { leads: e.target.checked }), 'Leads access changed.')} />
                      ) : (m.leads || m.role === 'admin' ? 'Yes' : 'No')}
                    </td>
                    {isAdmin && (
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {!self && (removing === m.email ? (
                          <span className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                            <button className="btn btn-danger" onClick={() => void run(() => removeMember(me, m.email), `Removed ${m.name || m.email}.`).then(() => setRemoving(null))}>Remove</button>
                            <button className="btn" onClick={() => setRemoving(null)}>Keep</button>
                          </span>
                        ) : (
                          <button className="btn-link" onClick={() => setRemoving(m.email)}>Remove</button>
                        ))}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
