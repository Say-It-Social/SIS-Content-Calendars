import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth, useMember } from '../auth';
import { roleLabel } from '../data/members';
import Icon from './Icon';
import WorkingAs from './WorkingAs';
import './layout.css';

// Pages not rebuilt yet open the existing hub pages until their phase replaces them.
const oldPages = [
  { href: '/reports.html', label: 'Reports', icon: 'reports' },
  { href: '/dashboard.html', label: 'Dashboard', icon: 'reports' },
];

export default function Layout() {
  const { member } = useMember();
  const { signOutNow, signInRequired } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMenuOpen(false), [pathname]);
  const initials = (member.name || member.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('');
  return (
    <div className="shell">
      <nav className={`side${menuOpen ? ' open' : ''}`} aria-label="Main">
        <div className="side-top">
          <img src="/app/wordmark.png" alt="Say It Social" className="side-logo" />
          <button className="side-menu" aria-expanded={menuOpen} aria-controls="side-body" onClick={() => setMenuOpen(!menuOpen)}>
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} /><span>{menuOpen ? 'Close' : 'Menu'}</span>
          </button>
        </div>
        <div className="side-body" id="side-body">
        <div className="side-links">
          <NavLink to="/" end className="side-link"><Icon name="home" />Clients</NavLink>
          <NavLink to="/tasks" className="side-link"><Icon name="tasks" />Tasks</NavLink>
          {(member.role === 'admin' || member.leads) && <NavLink to="/leads" className="side-link"><Icon name="leads" />Leads</NavLink>}
          <NavLink to="/briefs" className="side-link"><Icon name="briefs" />Briefs</NavLink>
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
        </div>
      </nav>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
