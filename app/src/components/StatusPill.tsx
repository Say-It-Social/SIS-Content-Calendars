import { statusInfo, type Status } from '../data/calendars';

export default function StatusPill({ status }: { status: Status }) {
  const s = statusInfo(status);
  return <span className={`pill ${s.pill}`}>{s.label}</span>;
}
