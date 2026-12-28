import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMember } from '../auth';
import type { Client } from '../data/clients';
import type { Member } from '../data/members';
import { reminderLink } from '../data/reminders';
import { dueByPerson, memberWhatsApp, teamReminderText } from '../data/teamReminders';
import { todayStr, watchTasks, type Prospect, type Task } from '../data/tasks';
import Icon from './Icon';

/**
 * On the Today page: each team member with tasks overdue, due today or due tomorrow, and a button that opens
 * WhatsApp with their list written out. The hub sends nothing; whoever presses it sends the message in WhatsApp.
 */
export default function RemindTeam({ members, clients, prospects }: { members: Member[]; clients: Client[]; prospects: Prospect[] }) {
  const { member } = useMember();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  useEffect(() => watchTasks(setTasks, () => setTasks(null)), []);
  const today = todayStr();
  const people = useMemo(() => (tasks ? dueByPerson(tasks, members, today) : []), [tasks, members, today]);
  const [opened, setOpened] = useState<string[]>([]);
  const [copied, setCopied] = useState('');
  const [shown, setShown] = useState('');
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(''), 3000); return () => clearTimeout(t); }, [copied]);

  if (member.role === 'viewer' || !tasks) return null;
  const tasksUrl = `${location.origin}${import.meta.env.BASE_URL}tasks`;
  const isAdmin = member.role === 'admin';

  return (
    <div className="card stack td-side-card">
      <h2 className="td-side-title">Remind the team</h2>
      {people.length ? (
        <>
          <p className="small muted" style={{ margin: 0 }}>Opens WhatsApp with each person's overdue tasks and the ones due today and tomorrow. You press Send there.</p>
          {people.map((p) => {
            const digits = memberWhatsApp(p.member);
            const text = teamReminderText(p, { today, clients, prospects, tasksUrl, senderName: member.name?.trim() ?? '' });
            const who = p.member.name || p.member.email;
            const bits = [p.overdue.length && `${p.overdue.length} overdue`, p.today.length && `${p.today.length} due today`, p.tomorrow.length && `${p.tomorrow.length} due tomorrow`].filter(Boolean).join(', ');
            const press = () => setOpened((o) => (o.includes(p.member.email) ? o : [...o, p.member.email]));
            return (
              <div key={p.member.email} className="remind-person stack" style={{ gap: 6 }}>
                <div><strong>{who}</strong><div className={`small${p.overdue.length ? '' : ' muted'}`} style={p.overdue.length ? { color: 'var(--warn-text)' } : undefined}>{bits}</div></div>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <a className="btn reach-wa" href={reminderLink(digits?.digits ?? null, text)} target="_blank" rel="noreferrer noopener"
                    onClick={press} onAuxClick={(e) => { if (e.button === 1) press(); }}
                    title={digits ? `Opens WhatsApp to ${who} with the reminder typed in` : 'Opens WhatsApp with the reminder typed in, for you to pick the chat'}>
                    <Icon name="whatsapp" size={18} /> Remind on WhatsApp
                  </a>
                  <button className="btn" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(p.member.email), () => setShown(p.member.email))}>{copied === p.member.email ? 'Copied' : 'Copy message'}</button>
                </div>
                {opened.includes(p.member.email) && <div className="small" role="status">WhatsApp opened with the reminder. Press Send there.</div>}
                {!digits && (
                  <div className="small muted">No WhatsApp number saved for {who}, so WhatsApp asks you to pick the chat.{isAdmin ? <> You can add it on the <Link to="/settings/team">Team page</Link>.</> : ' An admin can add it on the Team page.'}</div>
                )}
                <button className="btn-link small" style={{ alignSelf: 'flex-start' }} onClick={() => setShown(shown === p.member.email ? '' : p.member.email)}>{shown === p.member.email ? 'Hide the message' : 'See the message'}</button>
                {shown === p.member.email && <pre className="remind-text">{text}</pre>}
              </div>
            );
          })}
        </>
      ) : <p className="small muted" style={{ margin: 0 }}>Nobody has tasks overdue, due today or due tomorrow.</p>}
    </div>
  );
}
