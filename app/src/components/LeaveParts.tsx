import { useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from './Modal';
import type { Member } from '../data/members';
import { fmtDay, personName, sameEmail } from '../data/people';
import {
  checkLeave, clashes, fmtDays, leaveDays, leaveStatusLabel, leaveTypeLabel, LEAVE_TYPES, onLeave, partLabel, useLeaves,
  type Holiday, type Leave, type LeaveInput, type LeavePart, type LeaveType,
} from '../data/leaves';
import '../pages/leaves.css';

/** "3 Jan" or "3 to 5 Jan", with the half day when there is one. */
export function leaveWhen(l: Pick<Leave, 'from' | 'to' | 'part'>) {
  const range = l.from === l.to ? fmtDay(l.from) : `${fmtDay(l.from)} to ${fmtDay(l.to)}`;
  return l.part !== 'full' ? `${range}, ${partLabel(l.part).toLowerCase()}` : range;
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;

/**
 * Asks for leave, or (for the admin) adds approved leave for anyone. Shows how many days it comes to,
 * leaving out Sundays and office holidays.
 */
export function LeaveForm({ me, members, holidays, forSomeone, onSave, onClose }: {
  me: Member; members: Member[]; holidays: Holiday[]; forSomeone: boolean;
  onSave: (l: LeaveInput) => Promise<void>; onClose: () => void;
}) {
  const [l, setL] = useState<LeaveInput>({ email: forSomeone ? '' : me.email, name: forSomeone ? '' : me.name, type: 'casual', from: '', to: '', part: 'full', reason: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const oneDay = !!l.from && (l.to === '' || l.to === l.from);
  const input: LeaveInput = { ...l, to: l.to || l.from, part: oneDay ? l.part : 'full' };
  const count = input.from && input.to >= input.from ? leaveDays(input, holidays) : 0;
  const offDays = input.from && input.to >= input.from ? holidays.filter((h) => h.date >= input.from && h.date <= input.to) : [];
  const save = async () => {
    setErr('');
    const bad = checkLeave(input);
    if (bad) { setErr(bad); return; }
    if (!count) { setErr('Those days are all Sundays or office holidays, so there is no leave to take.'); return; }
    setBusy(true);
    try { await onSave(input); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  return (
    <Modal title={forSomeone ? 'Add leave for someone' : 'Ask for leave'} onClose={() => { if (!busy) onClose(); }}
      footer={<>
        <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : forSomeone ? 'Add approved leave' : 'Send the request'}</button>
        <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
      </>}>
      <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="small muted" style={{ margin: 0 }}>
          {forSomeone ? 'For leave you already know about, like a sick day someone phoned in. It is approved straight away.'
            : 'Darshil sees your request and approves or declines it. It shows on the team calendar as waiting until then.'}
        </p>
        {forSomeone && (
          <label className="field">Who is on leave
            <select className="input" value={l.email} onChange={(e) => setL({ ...l, email: e.target.value, name: members.find((m) => m.email === e.target.value)?.name ?? '' })} autoFocus>
              <option value="">Pick a person</option>
              {members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}
            </select>
          </label>
        )}
        <label className="field">Type of leave
          <select className="input" value={l.type} onChange={(e) => setL({ ...l, type: e.target.value as LeaveType })}>
            {LEAVE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <div className="form-grid">
          <label className="field">First day<input className="input" type="date" value={l.from} onChange={(e) => setL({ ...l, from: e.target.value, to: l.to && l.to < e.target.value ? e.target.value : l.to })} /></label>
          <label className="field">Last day<input className="input" type="date" value={l.to || l.from} min={l.from || undefined} onChange={(e) => setL({ ...l, to: e.target.value })} /></label>
        </div>
        {oneDay && (
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ marginBottom: 6 }}>How long</legend>
            <div className="check-row">
              {(['full', 'morning', 'afternoon'] as LeavePart[]).map((p) => (
                <label key={p}><input type="radio" name="leave-part" checked={l.part === p} onChange={() => setL({ ...l, part: p })} />{p === 'full' ? 'Full day' : partLabel(p)}</label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="field">Reason (optional)<textarea className="input" rows={3} maxLength={500} placeholder="For example: family function in Surat" value={l.reason} onChange={(e) => setL({ ...l, reason: e.target.value })} /></label>
        {input.from && input.to >= input.from && (
          <p className="small" style={{ margin: 0 }}>
            <b>{fmtDays(count)}</b> of leave.{' '}
            <span className="muted">Sundays{offDays.length ? ` and ${offDays.map((h) => h.name).join(', ')}` : ' and office holidays'} don't count.</span>
          </p>
        )}
        {err && <div className="error" role="alert">{err}</div>}
      </form>
    </Modal>
  );
}

/** One leave record, with what the person or the admin can do with it. */
export function LeaveDetail({ leave: l, holidays, members, me, isAdmin, onApprove, onDecline, onCancel, onDelete, onClose }: {
  leave: Leave; holidays: Holiday[]; members: Member[]; me: string; isAdmin: boolean;
  onApprove: (note: string) => Promise<void>; onDecline: (note: string) => Promise<void>; onCancel: () => Promise<void>; onDelete: () => Promise<void>; onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sureDelete, setSureDelete] = useState(false);
  const mine = sameEmail(l.email, me);
  const canCancel = (mine || isAdmin) && (l.status === 'pending' || l.status === 'approved');
  const run = async (fn: () => Promise<void>) => {
    setErr(''); setBusy(true);
    try { await fn(); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  const who = l.name || personName(l.email, members);
  return (
    <Modal title={`${who}: ${leaveTypeLabel(l.type)}`} onClose={() => { if (!busy) onClose(); }}
      footer={<>
        {isAdmin && l.status === 'pending' && <>
          <button className="btn btn-primary" disabled={busy} onClick={() => void run(() => onApprove(note))}>Approve</button>
          <button className="btn" disabled={busy} onClick={() => void run(() => onDecline(note))}>Decline</button>
        </>}
        {canCancel && <button className="btn" disabled={busy} onClick={() => void run(onCancel)}>{l.status === 'pending' ? 'Cancel the request' : 'Cancel this leave'}</button>}
        {isAdmin && !sureDelete && <button className="btn-link small" disabled={busy} onClick={() => setSureDelete(true)}>Delete the record</button>}
        {isAdmin && sureDelete && <button className="btn btn-danger" disabled={busy} onClick={() => void run(onDelete)}>Yes, delete it for good</button>}
      </>}>
      <div className="stack" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className={`lv-status st-${l.status}`}>{leaveStatusLabel(l.status)}</span>
          <span className={`lv-type t-${l.type}`}>{leaveTypeLabel(l.type)}</span>
        </div>
        <p style={{ margin: 0 }}><b>{leaveWhen(l)}</b> · {fmtDays(leaveDays(l, holidays))}</p>
        {l.reason ? <p className="prose" style={{ margin: 0 }}>{l.reason}</p> : <p className="small muted" style={{ margin: 0 }}>No reason given.</p>}
        {l.decidedBy && l.status !== 'pending' && (
          <p className="small muted" style={{ margin: 0 }}>
            {l.status === 'cancelled' ? 'Cancelled' : `${leaveStatusLabel(l.status)} by ${personName(l.decidedBy, members)}`}
            {l.decisionNote ? `: "${l.decisionNote}"` : ''}
          </p>
        )}
        {isAdmin && l.status === 'pending' && (
          <label className="field">Note for {firstName(who)} (optional)<input className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: fine, but please finish the BSFC post first" /></label>
        )}
        {sureDelete && <p className="small" style={{ margin: 0 }}>Deleting takes it off the calendar and out of the days counted. Cancelling keeps a record instead.</p>}
        {err && <div className="error" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}

/**
 * A warning when people are on approved leave on a day: on a shoot day (anyone on the team) or on a
 * task's due date (the people on it). Shows nothing when there is no clash.
 */
export function LeaveClash({ day, emails, members, what = 'that day' }: { day?: string; emails?: string[]; members: Member[]; what?: string }) {
  const { leaves, holidays } = useLeaves();
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !leaves) return null;
  const off = emails ? clashes(leaves, day, emails) : onLeave(leaves, day);
  const holiday = holidays?.find((h) => h.date === day);
  if (!off.length && !holiday) return null;
  const names = off.map((l) => `${l.name || personName(l.email, members)}${l.part !== 'full' ? ` (${partLabel(l.part).toLowerCase()})` : ''}`);
  return (
    <div className="lv-clash" role="note">
      {holiday && <span>{fmtDay(day)} is an office holiday: {holiday.name}. </span>}
      {names.length > 0 && <span>{joinNames(names)} {off.length === 1 ? 'is' : 'are'} on leave {what}. </span>}
      <Link to={`/leaves?day=${day}`} className="btn-link small">See leave</Link>
    </div>
  );
}

export const joinNames = (n: string[]) => (n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);

/** Who is off on the day, for the Today page. Waiting requests show too, marked as not approved yet. */
export function WhoIsOff({ day, today, members }: { day: string; today: string; members: Member[] }) {
  const { leaves, holidays } = useLeaves();
  if (!leaves || !holidays) return null;
  const off = onLeave(leaves, day, true);
  const holiday = holidays.find((h) => h.date === day);
  const when = day === today ? 'today' : `on ${fmtDay(day)}`;
  return (
    <div className="card stack td-side-card">
      <div className="row between"><h2 className="td-side-title">Who's off</h2><Link to="/leaves" className="btn-link small">Leaves</Link></div>
      {holiday && <p className="lv-holiday-line">Office holiday: {holiday.name}</p>}
      {off.length ? (
        <div className="td-rows">
          {off.map((l) => (
            <Link key={l.id} to={`/leaves?leave=${encodeURIComponent(l.id)}`} className="lv-off-row">
              <span className="td-title">{l.name || personName(l.email, members)}</span>
              <span className="row" style={{ gap: 6 }}>
                <span className={`lv-type t-${l.type}`}>{leaveTypeLabel(l.type)}</span>
                {l.part !== 'full' && <span className="small">{partLabel(l.part)}</span>}
                {l.from !== l.to && <span className="small muted">until {fmtDay(l.to)}</span>}
                {l.status === 'pending' && <span className="lv-status st-pending">Not approved yet</span>}
              </span>
            </Link>
          ))}
        </div>
      ) : !holiday && <p className="small muted" style={{ margin: 0 }}>Everyone is in {when}.</p>}
    </div>
  );
}
