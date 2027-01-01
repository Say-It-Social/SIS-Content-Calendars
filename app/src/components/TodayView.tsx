import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClients, useMembers } from '../data/useCalendar';
import { formatLabel, platformLabel } from '../data/calendars';
import { addDays, assigneesOf, clientOf, isDueToday, isOverdue, todayStr, watchProspects, watchTasks, type Prospect, type Task } from '../data/tasks';
import { useMember } from '../auth';
import { needsApproval, toMake, useDayPlan, type DayItem, type DayShoot } from '../data/today';
import { fmtDay, initials, personName, sameEmail } from '../data/people';
import type { Member } from '../data/members';
import { dueInfo, lastContact, outcomeText, watchLeads, type Lead } from '../data/leads';
import StatusPill from './StatusPill';
import ClientMark from './ClientMark';
import { DueChip, PriorityBadge, StagePill, TaskClient, taskTone } from './TaskBadges';
import RemindTeam from './RemindTeam';
import { joinNames, WhoIsOff } from './LeaveParts';
import { clashes, onLeave, useLeaves, type Leave } from '../data/leaves';
import '../pages/calendar.css';
import '../pages/work.css';
import '../pages/today.css';

const AHEAD = [3, 5, 7];
const longDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const postLink = (d: DayItem) => `/clients/${d.client.id}/${d.campaign.id}?post=${encodeURIComponent(d.item.id)}`;

function relWord(day: string, today: string) {
  if (day === today) return 'Today';
  if (day === addDays(today, 1)) return 'Tomorrow';
  if (day === addDays(today, -1)) return 'Yesterday';
  return '';
}

/** Where the post stands, with the client's yes or no folded in, in words the team reads at a glance. */
function StateTags({ d }: { d: DayItem }) {
  const st = d.item.effStatus;
  if (st === 'posted') return <StatusPill status={st} />;
  if (d.clientApproved || st === 'approved') return <span className="td-flag ok">✓ Client approved</span>;
  if (st === 'waiting') return d.onLink ? <span className="td-flag late">Waiting for client approval</span> : <><StatusPill status={st} /><span className="td-flag late">Not on the client link</span></>;
  return <StatusPill status={st} />;
}

function People({ emails, members }: { emails: string[]; members: Member[] }) {
  if (!emails.length) return <span className="small muted">No one on it</span>;
  return (
    <span className="td-people" title={emails.map((e) => personName(e, members)).join(', ')}>
      {emails.slice(0, 3).map((e) => <span key={e} className="td-av" aria-hidden="true">{initials(personName(e, members))}</span>)}
      <span className="small">{emails.length === 1 ? personName(emails[0], members) : `${emails.length} people`}</span>
    </span>
  );
}

function ItemRow({ d, members, showDay }: { d: DayItem; members: Member[]; showDay?: boolean }) {
  const it = d.item;
  return (
    <Link to={postLink(d)} className={`td-row${toMake(d) ? ' make' : ''}`}>
      <span className={`td-kind k-${it.kind === 'story' ? 'story' : it.format}`}>{it.kind === 'story' ? 'Story' : formatLabel(it.format)}</span>
      <span className="td-main">
        <span className="td-title">{it.title}</span>
        <span className="small muted">
          {showDay && <>{d.client.name} · </>}
          {it.platforms.map(platformLabel).join(', ') || 'No platform yet'}{it.when ? ` · ${it.when}` : ''}
        </span>
      </span>
      <span className="td-tags">
        {toMake(d) && <span className="td-flag make">To make</span>}
        <StateTags d={d} />
        <People emails={d.people} members={members} />
      </span>
    </Link>
  );
}

function ClientGroup({ list, members }: { list: DayItem[]; members: Member[] }) {
  const c = list[0]!.client;
  const posts = list.filter((d) => d.item.kind !== 'story').length;
  const stories = list.length - posts;
  return (
    <div className="card td-client" style={{ borderTop: `4px solid ${c.color || 'var(--teal)'}` }}>
      <div className="td-client-head">
        <ClientMark name={c.name} color={c.color} logo={c.logo} size={40} />
        <div style={{ minWidth: 0 }}>
          <h3 className="td-client-name">{c.name}</h3>
          <span className="small muted">{[posts && `${posts} post${posts === 1 ? '' : 's'}`, stories && `${stories} Stor${stories === 1 ? 'y' : 'ies'}`].filter(Boolean).join(', ')}</span>
        </div>
        <Link to={`/clients/${c.id}/${list[0]!.campaign.id}`} className="btn-link small td-open">Open calendar</Link>
      </div>
      <div className="td-rows">{list.map((d) => <ItemRow key={`${d.campaign.id}/${d.item.id}`} d={d} members={members} />)}</div>
    </div>
  );
}

function ShootRow({ s, today, off }: { s: DayShoot; today: string; off: string[] }) {
  return (
    <Link to={`/clients/${s.client.id}/${s.campaign.id}`} className="td-row">
      <span className="td-kind k-shoot">Shoot</span>
      <span className="td-main">
        <span className="td-title">{s.shoot.title || 'Shoot day'}</span>
        <span className="small muted">{s.client.name}{s.shoot.what ? ` · ${s.shoot.what}` : ''}</span>
      </span>
      <span className="td-tags">
        <span className={`td-flag ${s.shoot.date === today ? 'late' : 'soon'}`}>{relWord(s.shoot.date, today) || shortDay(s.shoot.date)}</span>
        {s.shoot.priority === 'optional' ? <span className="pill">Optional</span> : <span className="pill pill-waiting">Must go</span>}
        {off.length > 0 && <span className="lv-flag">{joinNames(off)} on leave</span>}
      </span>
    </Link>
  );
}

/** The signed-in person's own overdue and due-today tasks, so they see them as soon as the hub opens. */
function MyTasksNote() {
  const { member } = useMember();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  useEffect(() => (member.email ? watchTasks(setTasks, () => setTasks(null)) : undefined), [member.email]);
  if (!member.email || !tasks) return null;
  const mine = tasks.filter((t) => assigneesOf(t).some((e) => sameEmail(e, member.email)));
  const late = mine.filter((t) => isOverdue(t)).length;
  const today = mine.filter((t) => isDueToday(t)).length;
  if (!late && !today) return null;
  const parts = [late ? `${late} overdue task${late === 1 ? '' : 's'}` : '', today ? `${today} ${late ? '' : `task${today === 1 ? '' : 's'} `}due today` : ''].filter(Boolean);
  return (
    <div className={late ? 'error' : 'notice'} role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <span>{member.name ? `${member.name.split(' ')[0]}, you` : 'You'} have {parts.join(' and ')}.</span>
      <Link to={`/tasks?quick=${late ? 'overdue' : 'today'}`} className="btn-link">Open my tasks</Link>
    </div>
  );
}

/**
 * Leads whose follow-up is due on the day (and, on today, any that are late), for people who can see leads.
 * A row opens the lead on the Leads page.
 */
function LeadFollowups({ day, today }: { day: string; today: string }) {
  const { member } = useMember();
  const allowed = member.role === 'admin' || !!member.leads;
  const [leads, setLeads] = useState<Lead[] | null>(null);
  useEffect(() => (allowed ? watchLeads(setLeads, () => setLeads([])) : undefined), [allowed]);
  if (!allowed || !leads) return null;
  const due = leads.filter((l) => { const d = dueInfo(l, day); return day === today ? d.due : d.due && d.days === 0; })
    .sort((a, b) => (a.next_followup ?? '').localeCompare(b.next_followup ?? ''));
  return (
    <div className="card stack td-side-card">
      <div className="row between"><h2 className="td-side-title">Lead follow-ups</h2><Link to="/leads?due=1" className="btn-link small">All leads</Link></div>
      {due.length ? (
        <div className="td-tasks">
          {due.slice(0, 8).map((l) => {
            const d = dueInfo(l, day);
            const c = lastContact(l);
            return (
              <Link key={l.id} to={`/leads?lead=${encodeURIComponent(l.id)}`} className={`td-task ${d.late ? 'late' : 'today'}`}>
                <span className="td-title">{l.brand}</span>
                <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <span className={`due-chip ${d.late ? 'late' : 'today'}`}>{d.late ? `${d.days} day${d.days === 1 ? '' : 's'} late` : 'Today'}</span>
                  <span className="small">{d.what}</span>
                </span>
                {c && <span className="small muted">Last contact {fmtDay(c.date)} by {c.how}, {c.outcome === 'custom' ? `"${outcomeText(c)}"` : outcomeText(c).toLowerCase()}</span>}
              </Link>
            );
          })}
          {due.length > 8 && <Link to="/leads?due=1" className="btn-link small">{due.length - 8} more</Link>}
        </div>
      ) : <p className="small muted" style={{ margin: 0 }}>No lead follow-ups due {day === today ? 'today' : 'that day'}.</p>}
    </div>
  );
}

/**
 * Every client's work for one day in one place: what goes out, what's coming up and still has
 * to be made, shoot days and tasks. It is the page the hub opens on.
 */
export default function TodayView() {
  const realToday = todayStr();
  const [day, setDay] = useState(realToday);
  const [ahead, setAhead] = useState(3);
  const [who, setWho] = useState('');
  const { clients } = useClients();
  const members = useMembers();
  const plan = useDayPlan(clients, day, ahead);
  const { leaves } = useLeaves();
  const leaveName = (l: Leave) => (l.name || personName(l.email, members)).split(/\s+/)[0] ?? '';
  const offOn = (d: string) => onLeave(leaves ?? [], d).map(leaveName);
  const taskOff = (t: Task) => (t.due ? clashes(leaves ?? [], t.due, assigneesOf(t)).map(leaveName) : []);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  useEffect(() => watchProspects(setProspects, () => setProspects([])), []);

  const mine = (d: DayItem) => !who || d.people.includes(who);
  const today = useMemo(() => plan.today.filter(mine), [plan.today, who]); // eslint-disable-line react-hooks/exhaustive-deps
  const comingUp = useMemo(() => plan.ahead.filter(mine), [plan.ahead, who]); // eslint-disable-line react-hooks/exhaustive-deps
  const hiddenNoOne = who ? [...plan.today, ...plan.ahead].filter((d) => !d.people.length).length : 0;
  const tasks = useMemo(() => plan.tasks.filter((t) => !who || assigneesOf(t).includes(who)), [plan.tasks, who]);
  const shootsToday = plan.shoots.filter((s) => s.shoot.date === day);
  const shootsSoon = plan.shoots.filter((s) => s.shoot.date !== day);

  const groups = useMemo(() => {
    const m = new Map<string, DayItem[]>();
    for (const d of today) m.set(d.client.id, [...(m.get(d.client.id) ?? []), d]);
    return [...m.values()];
  }, [today]);
  const aheadDays = useMemo(() => {
    const m = new Map<string, DayItem[]>();
    for (const d of comingUp) m.set(d.item.date!, [...(m.get(d.item.date!) ?? []), d]);
    return [...m.entries()];
  }, [comingUp]);

  const waiting = today.filter(needsApproval).length;
  const makeNow = [...today, ...comingUp].filter(toMake).length;
  const notApprovedSoon = comingUp.filter((d) => needsApproval(d) && !toMake(d)).length;
  const late = tasks.filter((t) => t.due < day).length;
  const rel = relWord(day, realToday);

  const controls = (
    <div className="td-controls">
      <div className="td-day" role="group" aria-label="Pick a day">
        <button className="td-arrow" onClick={() => setDay(addDays(day, -1))} aria-label="The day before">‹</button>
        <label className="td-date">
          <span className="sr-only">Day</span>
          <input type="date" className="input" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
        <button className="td-arrow" onClick={() => setDay(addDays(day, 1))} aria-label="The day after">›</button>
        {day !== realToday && <button className="btn" onClick={() => setDay(realToday)}>Back to today</button>}
      </div>
      <label className="field td-who"><span>Whose work</span>
        <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Everyone</option>
          {members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}
        </select>
      </label>
    </div>
  );

  const stats = (
    <div className="td-stats">
      <div className="card td-stat"><span className="small muted">Going out {rel ? rel.toLowerCase() : 'that day'}</span><b>{today.length}</b><span className="small muted">{groups.length} client{groups.length === 1 ? '' : 's'}</span></div>
      <div className={`card td-stat${waiting ? ' warn' : ''}`}><span className="small muted">Not approved by the client</span><b>{waiting}</b><span className="small muted">of {rel ? rel.toLowerCase() : 'that day'}'s posts</span></div>
      <div className={`card td-stat${makeNow ? ' hot' : ''}`}><span className="small muted">Still to make</span><b>{makeNow}</b><span className="small muted">{rel ? rel.toLowerCase() : 'that day'} and the next {ahead} days</span></div>
      <div className="card td-stat"><span className="small muted">Shoot days</span><b>{plan.shoots.length}</b><span className="small muted">{shootsToday.length ? `${shootsToday.length} on the day` : `in the next ${ahead} days`}</span></div>
      <div className={`card td-stat${late ? ' warn' : ''}`}><span className="small muted">Tasks due</span><b>{tasks.length}</b><span className="small muted">{late ? `${late} overdue` : 'none overdue'}</span></div>
    </div>
  );

  const body = plan.loading ? <p className="muted">Gathering every client's calendar…</p> : (
    <div className="td-body">
      <section className="stack td-col-main">
        <div className="td-sec-head">
          <h2>{rel ? `Going out ${rel.toLowerCase()}` : `Going out on ${fmtDay(day)}`}</h2>
          <span className="small muted">Grouped by client. Tap a post to open it on its calendar.</span>
        </div>
        {groups.length ? groups.map((g) => <ClientGroup key={g[0]!.client.id} list={g} members={members} />)
          : <div className="card"><p style={{ margin: 0 }}>Nothing is planned to go out {rel ? rel.toLowerCase() : `on ${fmtDay(day)}`}{who ? ' for this person' : ''}.</p></div>}

      </section>

      <section className="stack td-col-ahead">
        <div className="td-sec-head">
          <h2>Coming up</h2>
          <div className="seg" role="group" aria-label="How far ahead">
            {AHEAD.map((n) => <button key={n} aria-pressed={ahead === n} onClick={() => setAhead(n)}>Next {n} days</button>)}
          </div>
        </div>
        <p className="small muted" style={{ margin: '-8px 0 0' }}>
          {makeNow ? `${makeNow} still to make, marked in orange. ` : 'Everything in this stretch has been made. '}
          {notApprovedSoon ? `${notApprovedSoon} made but waiting for the client.` : ''}
        </p>
        {aheadDays.length ? (
          <div className="card td-ahead">
            {aheadDays.map(([d, list]) => (
              <div key={d} className="td-ahead-day">
                <h3 className="td-day-label">{relWord(d, realToday) || shortDay(d)}<span className="small muted"> · {list.length} item{list.length === 1 ? '' : 's'}</span></h3>
                <div className="td-rows">{list.map((x) => <ItemRow key={`${x.campaign.id}/${x.item.id}`} d={x} members={members} showDay />)}</div>
              </div>
            ))}
          </div>
        ) : <div className="card"><p style={{ margin: 0 }}>Nothing planned for the next {ahead} days.</p></div>}
        {hiddenNoOne > 0 && <p className="small muted" style={{ margin: 0 }}>{hiddenNoOne} post{hiddenNoOne === 1 ? ' has' : 's have'} nobody on {hiddenNoOne === 1 ? 'it' : 'them'} yet, so {hiddenNoOne === 1 ? "it's" : "they're"} hidden while one person is picked.</p>}
      </section>

      <aside className="stack td-col-side">
        <WhoIsOff day={day} today={realToday} members={members} />
        <div className="card stack td-side-card">
          <h2 className="td-side-title">Shoot days</h2>
          {plan.shoots.length ? <div className="td-rows">{[...shootsToday, ...shootsSoon].map((s) => <ShootRow key={`${s.campaign.id}-${s.shoot.date}-${s.shoot.title}`} s={s} today={day} off={offOn(s.shoot.date)} />)}</div>
            : <p className="small muted" style={{ margin: 0 }}>No shoots {rel ? rel.toLowerCase() : 'that day'} or in the next {ahead} days.</p>}
        </div>
        <div className="card stack td-side-card">
          <div className="row between"><h2 className="td-side-title">Tasks due</h2><Link to="/tasks" className="btn-link small">All tasks</Link></div>
          {tasks.length ? (
            <div className="td-tasks">
              {tasks.map((t) => (
                <Link key={t.id} to={`/tasks?task=${encodeURIComponent(t.id)}`} className={`td-task ${taskTone(t, day)}`}>
                  <TaskClient client={clientOf(t.client, clients ?? [], prospects)} size={20} />
                  <span className="td-title">{t.title}</span>
                  <span className="row" style={{ gap: 6 }}><PriorityBadge priority={t.priority} quiet={t.priority === 'medium' || t.priority === 'low'} /><StagePill status={t.status} /><DueChip task={t} today={day} short />{taskOff(t).length > 0 && <span className="lv-flag">{joinNames(taskOff(t))} on leave</span>}</span>
                  <People emails={assigneesOf(t)} members={members} />
                </Link>
              ))}
            </div>
          ) : <p className="small muted" style={{ margin: 0 }}>No tasks due {rel ? rel.toLowerCase() : 'that day'}{who ? ' for this person' : ''}.</p>}
        </div>
        <RemindTeam members={members} clients={clients ?? []} prospects={prospects} />
        <LeadFollowups day={day} today={realToday} />
      </aside>
    </div>
  );

  return (
    <>
      <div className="work-head">
        <div><h1>{rel || 'Day'}</h1><p className="muted" style={{ margin: '4px 0 0' }}>{longDay(day)}. Every client's work in one place.</p></div>
        {controls}
      </div>
      {plan.err && <div className="error" role="alert">{plan.err}</div>}
      <MyTasksNote />
      {stats}
      {body}
    </>
  );
}
