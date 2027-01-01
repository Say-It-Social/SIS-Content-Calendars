import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMember } from '../auth';
import { useMembers } from '../data/useCalendar';
import { initials, personName, sameEmail } from '../data/people';
import { addDays, todayStr } from '../data/tasks';
import {
  addApprovedLeave, addHoliday, addHolidays, cancelLeave, datesBetween, daysTaken, decideLeave, deleteLeave, fmtDays, isSunday, leaveDays,
  leaveStatusLabel, leaveTypeLabel, LEAVE_TYPES, removeHoliday, requestLeave, useLeaves, type Leave,
} from '../data/leaves';
import { LeaveDetail, LeaveForm, leaveWhen } from '../components/LeaveParts';
import Modal from '../components/Modal';
import { BANK_HOLIDAYS } from '../data/bankHolidays';
import '../pages/work.css';
import './leaves.css';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const shiftMonth = (ym: string, n: number) => { const d = new Date(`${ym}-01T00:00:00`); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const longDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

/** Every day shown for a month: from the Monday on or before the 1st to the Sunday on or after the last day. */
function monthDays(ym: string) {
  const first = `${ym}-01`;
  const last = addDays(`${shiftMonth(ym, 1)}-01`, -1);
  const back = (new Date(`${first}T00:00:00`).getDay() + 6) % 7;
  const fwd = (7 - new Date(`${last}T00:00:00`).getDay()) % 7;
  return datesBetween(addDays(first, -back), addDays(last, fwd));
}

function HolidayForm({ onSave, onClose }: { onSave: (date: string, name: string) => Promise<void>; onClose: () => void }) {
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr(''); setBusy(true);
    try { await onSave(date, name); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  return (
    <Modal title="Add an office holiday" onClose={() => { if (!busy) onClose(); }}
      footer={<><button className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Add the holiday'}</button><button className="btn" disabled={busy} onClick={onClose}>Cancel</button></>}>
      <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="small muted" style={{ margin: 0 }}>The office is closed for everyone. It shows on the team calendar and doesn't count as leave.</p>
        <label className="field">Date<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} autoFocus /></label>
        <label className="field">Name<input className="input" maxLength={80} placeholder="For example: Republic Day" value={name} onChange={(e) => setName(e.target.value)} /></label>
        {err && <div className="error" role="alert">{err}</div>}
      </form>
    </Modal>
  );
}

/** Shows the year's bank holidays for Ahmedabad and adds the ones not on the hub yet, in one press. */
function BankHolidays({ year, have, onAdd, onClose }: { year: number; have: Set<string>; onAdd: () => Promise<void>; onClose: () => void }) {
  const list = BANK_HOLIDAYS[year] ?? [];
  const todo = list.filter((h) => !have.has(h.date));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const add = async () => {
    setErr(''); setBusy(true);
    try { await onAdd(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  return (
    <Modal title={`Bank holidays in ${year}`} onClose={() => { if (!busy) onClose(); }}
      footer={<>
        <button className="btn btn-primary" disabled={busy || !todo.length} onClick={() => void add()}>{busy ? 'Adding…' : todo.length ? `Add ${todo.length} office holiday${todo.length === 1 ? '' : 's'}` : 'All added already'}</button>
        <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
      </>}>
      <div className="stack" style={{ gap: 10 }}>
        <p className="small muted" style={{ margin: 0 }}>
          From the Reserve Bank of India's {year} list for Ahmedabad. Banks' second and fourth Saturdays and the 1 April accounts closing are left out.
          Eid and Muharram depend on the moon and can move by a day.
        </p>
        <div className="lv-rows">
          {list.map((h) => (
            <div key={h.date} className="lv-hrow">
              <span><b>{longDay(h.date)}</b> · {h.name}</span>
              {have.has(h.date) && <span className="small muted">Already added</span>}
            </div>
          ))}
        </div>
        {err && <div className="error" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}

/**
 * Team leave: anyone asks for leave, the admin approves or declines it, and everyone sees who is off on a
 * month calendar. Also the days each person has taken this year, and the office holidays.
 */
export default function LeavesPage() {
  const { member, me } = useMember();
  const isAdmin = member.role === 'admin';
  const canAsk = member.role !== 'viewer' && !!member.email;
  const members = useMembers();
  const { leaves, holidays, err: loadErr, loading } = useLeaves();
  const [params, setParams] = useSearchParams();
  const today = todayStr();
  const [month, setMonth] = useState(() => (params.get('day') ?? today).slice(0, 7));
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));
  const [who, setWho] = useState('');
  const [form, setForm] = useState<'ask' | 'someone' | 'holiday' | 'bank' | null>(null);
  const [ok, setOk] = useState('');
  const [err, setErr] = useState('');
  const openId = params.get('leave');
  const pickedDay = params.get('day');
  const setParam = (k: string, v: string | null) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };

  const all = leaves ?? [];
  const hols = holidays ?? [];
  const live = all.filter((l) => l.status === 'approved' || l.status === 'pending');
  const waiting = all.filter((l) => l.status === 'pending' && (isAdmin || sameEmail(l.email, me)));
  const open = openId ? all.find((l) => l.id === openId) ?? null : null;
  const nameOf = (l: Leave) => l.name || personName(l.email, members);
  const taken = useMemo(() => daysTaken(all, hols, year), [all, hols, year]);
  const yearPending = (email: string) => all.filter((l) => l.status === 'pending' && l.email === email).reduce((n, l) => n + leaveDays(l, hols, year), 0);
  const people = members.filter((m) => m.role !== 'viewer' || taken.has(m.email));

  const list = all.filter((l) => (!who || l.email === who) && (l.from.startsWith(`${year}-`) || l.to.startsWith(`${year}-`)))
    .sort((a, b) => b.from.localeCompare(a.from));

  const run = async (fn: () => Promise<void>, done: string) => {
    setErr(''); setOk('');
    try { await fn(); setOk(done); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); throw e; }
  };

  const days = monthDays(month);
  const dayLeaves = (d: string) => live.filter((l) => l.from <= d && l.to >= d && (!who || l.email === who));

  return (
    <>
      <div className="work-head">
        <div>
          <h1>Leaves</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>Who is off and when. {isAdmin ? 'You approve or decline each request.' : 'Darshil approves each request.'}</p>
        </div>
        <div className="row">
          {canAsk && <button className="btn btn-primary" onClick={() => setForm('ask')}>Ask for leave</button>}
          {isAdmin && <button className="btn" onClick={() => setForm('someone')}>Add leave for someone</button>}
          {isAdmin && <button className="btn" onClick={() => setForm('holiday')}>Add an office holiday</button>}
        </div>
      </div>
      {!member.email && <div className="notice">Pick your name at the bottom of the menu to ask for leave.</div>}
      {(loadErr || err) && <div className="error" role="alert">{err || `Leave can't be read yet: ${loadErr}`}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}

      {waiting.length > 0 && (
        <section className="card stack lv-waiting">
          <h2 style={{ fontSize: 18 }}>{isAdmin ? `${waiting.length} request${waiting.length === 1 ? '' : 's'} waiting for you` : 'Your requests waiting for approval'}</h2>
          <div className="lv-rows">
            {waiting.map((l) => (
              <button key={l.id} className="lv-row" onClick={() => setParam('leave', l.id)}>
                <span className="lv-av" aria-hidden="true">{initials(nameOf(l))}</span>
                <span className="lv-row-main">
                  <span className="td-title">{nameOf(l)} · {leaveWhen(l)}</span>
                  <span className="small muted">{leaveTypeLabel(l.type)} · {fmtDays(leaveDays(l, hols))}{l.reason ? ` · ${l.reason}` : ''}</span>
                </span>
                <span className="btn-link small">{isAdmin ? 'Approve or decline' : 'Open'}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card stack">
        <div className="row between">
          <div className="row" style={{ gap: 6 }}>
            <button className="lv-arrow" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="The month before">‹</button>
            <h2 className="lv-month">{monthName(month)}</h2>
            <button className="lv-arrow" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="The month after">›</button>
            {month !== today.slice(0, 7) && <button className="btn" onClick={() => setMonth(today.slice(0, 7))}>This month</button>}
          </div>
          <label className="field" style={{ minWidth: 180 }}><span>Whose leave</span>
            <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone</option>
              {members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}
            </select>
          </label>
        </div>
        <div className="lv-key small">
          {LEAVE_TYPES.map((t) => <span key={t.value}><i className={`lv-dot t-${t.value}`} />{t.label}</span>)}
          <span><i className="lv-dot pending" />Waiting for approval</span>
          <span><i className="lv-dot holiday" />Office holiday</span>
        </div>
        {loading ? <p className="muted">Loading leave…</p> : (
          <div className="lv-grid" role="grid" aria-label={`Leave in ${monthName(month)}`}>
            {WEEK.map((w) => <div key={w} className="lv-wd" role="columnheader">{w}</div>)}
            {days.map((d) => {
              const hol = hols.find((h) => h.date === d);
              const on = dayLeaves(d);
              const cls = ['lv-day', d.slice(0, 7) !== month && 'other', isSunday(d) && 'sun', hol && 'hol', d === today && 'today', d === pickedDay && 'picked'].filter(Boolean).join(' ');
              return (
                <div key={d} className={cls} role="gridcell" aria-label={longDay(d)}>
                  <span className="lv-num">{Number(d.slice(8))}</span>
                  {hol && <span className="lv-hol">{hol.name}</span>}
                  {on.map((l) => (
                    <button key={l.id} className={`lv-chip t-${l.type}${l.status === 'pending' ? ' pending' : ''}`} onClick={() => setParam('leave', l.id)}
                      title={`${nameOf(l)}: ${leaveTypeLabel(l.type)}${l.part !== 'full' ? ', half day' : ''}${l.status === 'pending' ? ', waiting for approval' : ''}`}>
                      {nameOf(l).split(/\s+/)[0]}{l.part !== 'full' ? ' ½' : ''}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="lv-two">
        <section className="card stack">
          <div className="row between">
            <h2 style={{ fontSize: 18 }}>Days taken in {year}</h2>
            <div className="seg" role="group" aria-label="Year">
              {[year - 1, year, year + 1].map((y) => <button key={y} aria-pressed={y === year} onClick={() => setYear(y)}>{y}</button>)}
            </div>
          </div>
          <div className="table-wrap">
            <table className="list stack-on-phone lv-table">
              <thead><tr><th>Person</th>{LEAVE_TYPES.map((t) => <th key={t.value}>{t.label.replace(' leave', '')}</th>)}<th>Total</th><th>Waiting</th></tr></thead>
              <tbody>
                {people.map((m) => {
                  const r = taken.get(m.email);
                  const p = yearPending(m.email);
                  return (
                    <tr key={m.email}>
                      <td style={{ fontWeight: 600 }}>{m.name || m.email}</td>
                      {LEAVE_TYPES.map((t) => <td key={t.value} data-label={t.label}>{r?.[t.value] ? fmtDays(r[t.value]) : '–'}</td>)}
                      <td data-label="Total"><b>{r?.total ? fmtDays(r.total) : '0 days'}</b></td>
                      <td data-label="Waiting">{p ? fmtDays(p) : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Approved leave only. Sundays and office holidays aren't counted, and a half day counts as half. There is no yearly limit yet.</p>
        </section>

        <section className="card stack">
          <div className="row between">
            <h2 style={{ fontSize: 18 }}>Office holidays in {year}</h2>
            {isAdmin && BANK_HOLIDAYS[year] && <button className="btn-link small" onClick={() => setForm('bank')}>Add {year} bank holidays</button>}
          </div>
          {hols.filter((h) => h.date.startsWith(`${year}-`)).length ? (
            <div className="lv-rows">
              {hols.filter((h) => h.date.startsWith(`${year}-`)).map((h) => (
                <div key={h.id} className="lv-hrow">
                  <span><b>{longDay(h.date)}</b> · {h.name}</span>
                  {isAdmin && <button className="btn-link small" onClick={() => void run(() => removeHoliday(me, h.date), `Took ${h.name} off the holidays.`).catch(() => {})}>Remove</button>}
                </div>
              ))}
            </div>
          ) : <p className="small muted" style={{ margin: 0 }}>{isAdmin ? 'None added yet. Add them once and they show for everyone.' : 'None added yet.'}</p>}
        </section>
      </div>

      <section className="card stack">
        <h2 style={{ fontSize: 18 }}>{who ? `${personName(who, members)}'s leave` : 'All leave'} in {year}</h2>
        {list.length ? (
          <div className="lv-rows">
            {list.map((l) => (
              <button key={l.id} className={`lv-row${l.status === 'declined' || l.status === 'cancelled' ? ' faded' : ''}`} onClick={() => setParam('leave', l.id)}>
                <span className="lv-av" aria-hidden="true">{initials(nameOf(l))}</span>
                <span className="lv-row-main">
                  <span className="td-title">{nameOf(l)} · {leaveWhen(l)}</span>
                  <span className="small muted">{leaveTypeLabel(l.type)} · {fmtDays(leaveDays(l, hols))}</span>
                </span>
                <span className={`lv-status st-${l.status}`}>{leaveStatusLabel(l.status)}</span>
              </button>
            ))}
          </div>
        ) : <p className="small muted" style={{ margin: 0 }}>No leave in {year}{who ? ' for this person' : ''} yet.</p>}
      </section>

      {form === 'ask' && (
        <LeaveForm me={member} members={members} holidays={hols} forSomeone={false} onClose={() => setForm(null)}
          onSave={async (l) => { await run(() => requestLeave(me, l), 'Sent. Your request shows on the calendar as waiting until it is approved.'); setForm(null); }} />
      )}
      {form === 'someone' && (
        <LeaveForm me={member} members={members} holidays={hols} forSomeone onClose={() => setForm(null)}
          onSave={async (l) => { await run(() => addApprovedLeave(me, l), l.name ? `Added ${l.name}'s leave, already approved.` : 'Added the leave, already approved.'); setForm(null); }} />
      )}
      {form === 'holiday' && (
        <HolidayForm onClose={() => setForm(null)} onSave={async (d, n) => { await run(() => addHoliday(me, d, n), `Added ${n.trim()} as an office holiday.`); setForm(null); }} />
      )}
      {form === 'bank' && (
        <BankHolidays year={year} have={new Set(hols.map((h) => h.date))} onClose={() => setForm(null)}
          onAdd={async () => { let n = 0; await run(async () => { n = await addHolidays(me, BANK_HOLIDAYS[year] ?? [], hols); }, ''); setOk(`Added ${n} bank holiday${n === 1 ? '' : 's'} as office holidays.`); setForm(null); }} />
      )}
      {open && (
        <LeaveDetail leave={open} holidays={hols} members={members} me={me} isAdmin={isAdmin} onClose={() => setParam('leave', null)}
          onApprove={(note) => run(() => decideLeave(me, open.id, 'approved', note), `Approved ${nameOf(open)}'s leave.`)}
          onDecline={(note) => run(() => decideLeave(me, open.id, 'declined', note), `Declined ${nameOf(open)}'s request.`)}
          onCancel={() => run(() => cancelLeave(me, open.id), 'Cancelled.')}
          onDelete={() => run(() => deleteLeave(me, open.id), 'Deleted the leave record.')} />
      )}
    </>
  );
}
