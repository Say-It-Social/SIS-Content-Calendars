import { NavLink, Outlet } from 'react-router-dom';
import { useAuth, useMember } from '../auth';
import { roleLabel } from '../data/members';
import Icon from './Icon';
import WorkingAs from './WorkingAs';
import './layout.css';

// Pages not rebuilt yet open the existing hub pages until their phase replaces them.
const oldPages = [
  { href: '/tasks.html', label: 'Tasks', icon: 'tasks' },
  { href: '/team.html', label: 'Leads', icon: 'leads' },
  { href: '/briefs.html', label: 'Briefs', icon: 'briefs' },
  { href: '/reports.html', label: 'Reports', icon: 'reports' },
  { href: '/dashboard.html', label: 'Dashboard', icon: 'reports' },
];

export default function Layout() {
  const { member } = useMember();
  const { signOutNow, signInRequired } = useAuth();
  const initials = (member.name || member.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('');
  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <img src="/app/wordmark.png" alt="Say It Social" className="side-logo" />
        <div className="side-links">
          <NavLink to="/" end className="side-link"><Icon name="home" />Clients</NavLink>
          <NavLink to="/settings/team" className="side-link"><Icon name="team" />Team and access</NavLink>
          <div className="side-heading">Not moved yet</div>
          {oldPages.map((p) => (
            <a key={p.href} href={p.href} className="side-link side-old"><Icon name={p.icon} />{p.label}<span className="side-ext"><Icon name="external" size={14} /></span></a>
          ))}
        </div>
        {signInRequired ? (
          <div className="side-me">
            <div className="avatar" aria-hidden="true">{initials}</div>
            <div className="side-me-text">
              <div className="side-me-name">{member.name || member.email}</div>
              <div className="small muted">{roleLabel(member.role)}</div>
            </div>
            <button className="btn-link side-out" onClick={() => void signOutNow()} aria-label="Sign out"><Icon name="out" /></button>
          </div>
        ) : (
          <div className="side-me" style={{ display: 'block' }}><WorkingAs /></div>
        )}
      </nav>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
