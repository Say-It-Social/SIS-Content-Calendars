import { Link } from 'react-router-dom';
import { assigneesOf, isOverdue, taskStatusLabel, type Task } from '../data/tasks';
import { fmtDay, personName } from '../data/people';
import type { Member } from '../data/members';

/** The tasks made from one post, Story or shoot day, with the button that makes another. Team only. */
export default function LinkedTasks({ tasks, members, canEdit, onMake }: { tasks: Task[]; members: Member[]; canEdit: boolean; onMake?: () => void }) {
  if (!canEdit && !tasks.length) return null;
  return (
    <div>
      <div className="sec-label">Tasks</div>
      {tasks.map((t) => {
        const who = assigneesOf(t).map((e) => personName(e, members)).join(', ');
        const late = isOverdue(t);
        return (
          <div key={t.id} className="small linked-task">
            <Link to={`/tasks?task=${t.id}`}>{t.title || 'Untitled task'}</Link>
            {' · '}{taskStatusLabel(t.status)}
            {t.due ? <> · <span className={late ? 'due late' : ''}>{late ? 'was due' : 'due'} {fmtDay(t.due)}</span></> : null}
            {who ? ` · ${who}` : ''}
          </div>
        );
      })}
      {canEdit && onMake && <button className="btn-link small" onClick={onMake}>Make it a task</button>}
    </div>
  );
}
