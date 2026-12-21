import { useEffect, useMemo, useState } from 'react';
import { toView, watchCampaigns, watchItems, watchLegacy, type Campaign, type Item, type LegacyEntry, type Shoot, type ViewItem } from './calendars';
import { approvals, watchFeedback, type Feedback } from './feedback';
import { addDays, assigneesOf, isOverdue, priorityRank, watchTasks, type Task } from './tasks';
import type { Client } from './clients';

/** One post or Story on a day, with the calendar and client it belongs to. */
export interface DayItem {
  item: ViewItem;
  campaign: Campaign;
  client: Client;
  /** The client ticked Approve on their link (and hasn't taken it back). */
  clientApproved: boolean;
  /** The calendar is on the client's link, so the client can see and approve it. */
  onLink: boolean;
  /** People on it: the post's own person and anyone on a task made from it. */
  people: string[];
}

export interface DayShoot { shoot: Shoot; campaign: Campaign; client: Client }

/** Not made yet: still being planned or designed. */
export const toMake = (d: DayItem) => d.item.effStatus === 'planning' || d.item.effStatus === 'in-design';
/** Made, but the client hasn't said yes on their link and the team hasn't marked it approved. */
export const needsApproval = (d: DayItem) => d.item.effStatus !== 'posted' && d.item.effStatus !== 'approved' && !d.clientApproved;

const inWindow = (c: Campaign, from: string, to: string) => (!c.start || c.start <= to) && (!c.end || c.end >= from);

/**
 * Everything the team has on a day across every live client: posts and Stories going out,
 * what's coming in the next few days, shoot days and tasks. Reads only.
 */
export function useDayPlan(clients: Client[] | null, day: string, ahead: number) {
  const until = addDays(day, ahead);
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [items, setItems] = useState<Record<string, Item[]>>({});
  const [legacy, setLegacy] = useState<Record<string, Map<string, LegacyEntry>>>({});
  const [feedback, setFeedback] = useState<Record<string, Feedback[]>>({});
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => watchCampaigns(null, setCampaigns, (e) => setErr(e.message)), []);
  useEffect(() => watchTasks(setTasks, (e) => setErr(e.message)), []);

  const live = useMemo(() => {
    const ok = new Map((clients ?? []).filter((c) => !c.archived).map((c) => [c.id, c]));
    return (campaigns ?? []).filter((c) => !c.archived && ok.has(c.client) && inWindow(c, day, until));
  }, [campaigns, clients, day, until]);
  const liveKey = live.map((c) => `${c.id}:${c.legacy ? 1 : 0}`).join(',');
  const linkKey = [...new Set(live.map((c) => c.publishedTo).filter(Boolean))].join(',');

  useEffect(() => {
    const subs = live.map((c) => watchItems(c.id, (list) => setItems((m) => ({ ...m, [c.id]: list })), () => setItems((m) => ({ ...m, [c.id]: [] }))));
    const legs = live.filter((c) => c.legacy).map((c) => watchLegacy(c.id, (m) => setLegacy((all) => ({ ...all, [c.id]: m }))));
    return () => { subs.forEach((u) => u()); legs.forEach((u) => u()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey]);

  useEffect(() => {
    const ids = linkKey ? linkKey.split(',') : [];
    const subs = ids.map((id) => watchFeedback(id, null, (list) => setFeedback((m) => ({ ...m, [id]: list }))));
    return () => subs.forEach((u) => u());
  }, [linkKey]);

  return useMemo(() => {
    const byId = new Map((clients ?? []).map((c) => [c.id, c]));
    const taskPeople = new Map<string, string[]>();
    for (const t of tasks ?? []) if (t.postCid && t.postId) {
      const k = `${t.postCid}/${t.postId}`;
      taskPeople.set(k, [...(taskPeople.get(k) ?? []), ...assigneesOf(t)]);
    }
    const all: DayItem[] = [];
    const shoots: DayShoot[] = [];
    for (const c of live) {
      const client = byId.get(c.client)!;
      const ok = c.publishedTo ? approvals((feedback[c.publishedTo] ?? []).filter((f) => f.cid === c.id)) : new Map();
      for (const it of toView(items[c.id] ?? [], legacy[c.id] ?? new Map(), c)) {
        if (!it.date || it.date < day || it.date > until) continue;
        all.push({
          item: it, campaign: c, client, clientApproved: ok.has(it.id), onLink: !!c.publishedTo,
          people: [...new Set([it.assignee, ...(taskPeople.get(`${c.id}/${it.id}`) ?? [])].filter((x): x is string => !!x))],
        });
      }
      for (const s of c.shoots ?? []) if (s.date >= day && s.date <= until) shoots.push({ shoot: s, campaign: c, client });
    }
    const order = (a: DayItem, b: DayItem) => (a.item.date ?? '').localeCompare(b.item.date ?? '') || a.client.name.localeCompare(b.client.name)
      || (a.item.kind === b.item.kind ? a.item.order - b.item.order : a.item.kind === 'post' ? -1 : 1);
    all.sort(order);
    shoots.sort((a, b) => a.shoot.date.localeCompare(b.shoot.date) || a.client.name.localeCompare(b.client.name));
    const dueTasks = (tasks ?? []).filter((t) => t.status !== 'done' && (t.due === day || isOverdue(t, day)))
      .sort((a, b) => Number(isOverdue(a, day)) - Number(isOverdue(b, day)) || priorityRank(a.priority) - priorityRank(b.priority) || a.due.localeCompare(b.due));
    const loading = campaigns === null || tasks === null || live.some((c) => !items[c.id]);
    return {
      loading, err,
      today: all.filter((d) => d.item.date === day),
      ahead: all.filter((d) => d.item.date !== day),
      shoots, tasks: dueTasks,
    };
  }, [clients, live, items, legacy, feedback, tasks, campaigns, day, until, err]);
}
