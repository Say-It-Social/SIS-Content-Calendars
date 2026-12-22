import { useEffect, useState } from 'react';
import { useCalendar } from '../data/useCalendar';
import { watchPhotos, type Photo } from '../data/photos';
import type { Task } from '../data/tasks';
import type { Member } from '../data/members';
import { PostBody, whenLabel } from './PostDetails';
import { PhotoGrid } from './Photos';
import StatusPill from './StatusPill';
import { priorityLabel, shootDate } from './ShootDays';

/**
 * What a task made from the calendar is about, read live from the calendar: the post's script,
 * on-screen text, visual direction, creative links and photos, or the shoot day's list of what to
 * shoot. Read live, so a later change to the post shows here too, and tasks made before this
 * existed show it as well.
 */
export default function TaskSource({ task, members }: { task: Task; members: Member[] }) {
  if (!task.postCid) return null;
  return task.shootDate
    ? <ShootSource cid={task.postCid} date={task.shootDate} title={task.postTitle} />
    : task.postId ? <PostSource cid={task.postCid} postId={task.postId} members={members} /> : null;
}

function PostSource({ cid, postId, members }: { cid: string; postId: string; members: Member[] }) {
  const { items, err } = useCalendar(cid);
  const [photos, setPhotos] = useState<Photo[]>([]);
  useEffect(() => watchPhotos(cid, postId, setPhotos), [cid, postId]);
  const it = items?.find((x) => x.id === postId);
  return (
    <section className="task-source" aria-label="The post">
      <div className="sec-label">The post, as it is on the calendar now</div>
      {err ? <div className="small muted">The post couldn't be read just now.</div>
        : !items ? <div className="small muted">Loading the post…</div>
        : !it ? <div className="small muted">This post is no longer on the calendar.</div>
        : (
          <div className="stack post-pop">
            <div className="row between"><span className="small muted">{whenLabel(it, true)}{it.group ? ` · ${it.group}` : ''}</span><StatusPill status={it.effStatus} /></div>
            {it.extra && <div className="meta"><span className="tag tag-extra">Extra post, outside the plan</span></div>}
            {it.assignee && <div className="small">Post assigned to {members.find((m) => m.email === it.assignee)?.name || it.assignee}</div>}
            <PhotoGrid photos={photos} />
            <PostBody it={it} />
          </div>
        )}
    </section>
  );
}

function ShootSource({ cid, date, title }: { cid: string; date: string; title?: string }) {
  const { campaign, err } = useCalendar(cid);
  const onDay = (campaign?.shoots ?? []).filter((s) => s.date === date);
  const s = onDay.find((x) => x.title === title) ?? onDay[0];
  return (
    <section className="task-source" aria-label="The shoot day">
      <div className="sec-label">The shoot day, as it is on the calendar now</div>
      {err ? <div className="small muted">The shoot day couldn't be read just now.</div>
        : campaign === undefined ? <div className="small muted">Loading the shoot day…</div>
        : !s ? <div className="small muted">This shoot day is no longer on the calendar.</div>
        : (
          <div className="stack post-pop">
            <div className="row between">
              <span className="small muted">{shootDate(s.date, true)} · {s.title}</span>
              <span className={`shoot-tag pr-${s.priority}`}>{priorityLabel(s.priority)}</span>
            </div>
            <div><div className="sec-label">What to shoot</div><div className="prose">{s.what || 'Nothing written yet.'}</div></div>
          </div>
        )}
    </section>
  );
}
