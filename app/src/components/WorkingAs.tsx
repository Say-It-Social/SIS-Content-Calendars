import { useEffect, useState } from 'react';
import { useAuth, useMember } from '../auth';
import { watchMembers, type Member } from '../data/members';

/** Open mode (no sign-in yet): pick who you are, so changes are recorded against your name. */
export default function WorkingAs() {
  const { workAs } = useAuth();
  const { member } = useMember();
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => watchMembers(setMembers, () => setMembers([])), []);

  return (
    <label className="field" style={{ fontWeight: 600 }}>
      Working as
      <select
        className="input"
        value={member.email}
        onChange={(e) => workAs(members.find((m) => m.email === e.target.value) ?? null)}
      >
        <option value="">Pick your name</option>
        {members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}
      </select>
      {members.length === 0 && <span className="small muted" style={{ fontWeight: 400 }}>Add the team on Team and access first.</span>}
    </label>
  );
}
