import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMember } from '../auth';
import type { ApprovalReminder, Campaign, ViewItem } from '../data/calendars';
import type { Client } from '../data/clients';
import type { Feedback } from '../data/feedback';
import { fmtDay } from '../data/people';
import { approvalReminderText, clientWhatsApp, kindWords, recordReminder, reminderLink, undoReminder, waitingForApproval, watchPublishedPostIds } from '../data/reminders';
import { todayStr } from '../data/tasks';
import Icon from './Icon';

/**
 * On a published calendar: how many posts still wait for the client's approval, and a button that opens WhatsApp
 * with a reminder written out. The hub sends nothing; the team member presses Send in WhatsApp.
 */
export default function RemindClient({ campaign, items, approved, linkId, client }: {
  campaign: Campaign; items: ViewItem[]; approved: Map<string, Feedback>; linkId: string; client: Client | null | undefined;
}) {
  const { member, me } = useMember();
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => watchPublishedPostIds(linkId, campaign.id, setIds), [linkId, campaign.id]);
  const waiting = useMemo(() => (ids ? waitingForApproval(items, ids, approved, todayStr()) : null), [ids, items, approved]);
  const [showText, setShowText] = useState(false);
  const [done, setDone] = useState<{ before: ApprovalReminder | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 3000); return () => clearTimeout(t); }, [copied]);

  if (!waiting || !waiting.onLink.length) return null;
  const last = campaign.lastReminder ?? null;
  const lastLine = last ? `Last reminder opened from the hub on ${fmtDay(last.at)}${last.name ? ` by ${last.name}` : ''}, when ${last.waiting} ${last.waiting === 1 ? 'was' : 'were'} waiting.` : 'No reminder opened from the hub yet.';

  if (!waiting.items.length) {
    return <div className="remind no-print"><span className="small">The client has approved everything on their link.</span></div>;
  }

  const name = client?.name ?? 'there';
  const digits = clientWhatsApp(client?.whatsapp);
  const url = `${location.origin}${import.meta.env.BASE_URL}c/${linkId}`;
  const text = approvalReminderText({ clientName: name, calendarTitle: campaign.title, waiting, url, senderName: member.name?.trim() ?? '' });
  const n = waiting.items.length;

  const pressed = () => {
    setErr('');
    const before = last;
    const entry: ApprovalReminder = { at: todayStr(), by: me, name: member.name?.trim() ?? '', waiting: n };
    recordReminder(me, campaign.id, entry).then(() => setDone({ before }), (e) => setErr(`WhatsApp opened, but the hub couldn't note the reminder: ${e instanceof Error ? e.message : String(e)}`));
  };
  const undo = () => {
    if (!done) return;
    undoReminder(me, campaign.id, done.before).then(() => setDone(null), (e) => setErr(e instanceof Error ? e.message : String(e)));
  };

  return (
    <div className="remind no-print">
      <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span><strong>{n === waiting.onLink.length ? (n === 1 ? 'The only one' : `All ${n}`) : `${n} of the ${waiting.onLink.length}`}</strong> {kindWords(waiting.onLink)} on the client link {n === 1 ? 'is' : 'are'} still waiting for the client's approval.{waiting.soonest ? ` The first is planned for ${fmtDay(waiting.soonest)}.` : ''}</span>
        <span className="row" style={{ gap: 6 }}>
          <a className="btn reach-wa" href={reminderLink(digits?.digits ?? null, text)} target="_blank" rel="noreferrer noopener"
            onClick={pressed} onAuxClick={(e) => { if (e.button === 1) pressed(); }}
            title={digits ? `Opens WhatsApp to ${digits.label} with the reminder typed in` : 'Opens WhatsApp with the reminder typed in, for you to pick the chat'}>
            <Icon name="whatsapp" size={18} /> Remind on WhatsApp
          </a>
          <button className="btn" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => setShowText(true))}>{copied ? 'Copied' : 'Copy message'}</button>
        </span>
      </div>
      <div className="small muted">{lastLine}</div>
      {!digits && client && (
        <div className="small muted">No WhatsApp number is saved for {client.name}, so WhatsApp asks you to pick the chat. You can add it with Edit on <Link to={`/clients/${client.id}`}>their page</Link>.</div>
      )}
      {done && (
        <div className="small row" style={{ gap: 8 }} role="status">
          <span>WhatsApp opened with the reminder. Press Send there. The hub noted today's reminder.</span>
          <button className="btn-link small" onClick={undo}>Undo</button>
        </div>
      )}
      {err && <div className="small" style={{ color: 'var(--warn-text)' }} role="alert">{err}</div>}
      <button className="btn-link small" style={{ alignSelf: 'flex-start' }} onClick={() => setShowText(!showText)}>{showText ? 'Hide the message' : 'See the message'}</button>
      {showText && <pre className="remind-text">{text}</pre>}
    </div>
  );
}
