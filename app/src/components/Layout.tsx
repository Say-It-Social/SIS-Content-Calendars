import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth, useMember } from '../auth';
import { roleLabel } from '../data/members';
import Icon from './Icon';
import WorkingAs from './WorkingAs';
import { useTheme } from '../theme/theme';
import './layout.css';

// Pages not rebuilt yet open the existing hub pages until their phase replaces them.

export default function Layout() {
  const { member } = useMember();
  const { signOutNow, signInRequired } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  // Desktop: the menu folds to a narrow strip of icons, and stays that way on this browser.
  const [mini, setMini] = useState(() => { try { return localStorage.getItem('sis-hub-menu') === 'mini'; } catch { return false; } });
  const toggleMini = () => { const next = !mini; setMini(next); try { localStorage.setItem('sis-hub-menu', next ? 'mini' : 'full'); } catch { /* private mode */ } };
  const [theme, toggleTheme] = useTheme();
  const { pathname } = useLocation();
  useEffect(() => setMenuOpen(false), [pathname]);
  const initials = (member.name || member.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('');
  return (
    <div className="shell">
      <nav className={`side${menuOpen ? ' open' : ''}${mini ? ' mini' : ''}`} aria-label="Main">
        <div className="side-top">
          <img src="/app/wordmark.png" alt="Say It Social" className="side-logo side-logo-full for-light" />
          <img src="/app/wordmark-dark.png" alt="Say It Social" className="side-logo side-logo-full for-dark" />
          <img src="/app/icon-192.png" alt="Say It Social" className="side-logo side-logo-mini" width={44} height={44} />
          <button className="side-fold" onClick={toggleMini} aria-expanded={!mini} aria-label={mini ? 'Show the menu' : 'Fold the menu away'} title={mini ? 'Show the menu' : 'Fold the menu away'}>
            <Icon name="menu" size={22} />
          </button>
          <button className="side-menu" aria-expanded={menuOpen} aria-controls="side-body" onClick={() => setMenuOpen(!menuOpen)}>
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} /><span>{menuOpen ? 'Close' : 'Menu'}</span>
          </button>
        </div>
        <div className="side-body" id="side-body">
        <div className="side-links">
          <NavLink to="/" end className="side-link" title="Today"><Icon name="calendar" /><span className="side-label">Today</span></NavLink>
          <NavLink to="/clients" className="side-link" title="Clients"><Icon name="home" /><span className="side-label">Clients</span></NavLink>
          <NavLink to="/tasks" className="side-link" title="Tasks"><Icon name="tasks" /><span className="side-label">Tasks</span></NavLink>
          {(member.role === 'admin' || member.leads) && <NavLink to="/leads" className="side-link" title="Leads"><Icon name="leads" /><span className="side-label">Leads</span></NavLink>}
          <NavLink to="/briefs" className="side-link" title="Briefs"><Icon name="briefs" /><span className="side-label">Briefs</span></NavLink>
          <NavLink to="/festivals" className="side-link" title="Festivals"><Icon name="festival" /><span className="side-label">Festivals</span></NavLink>
          <NavLink to="/trends" className="side-link" title="Trends"><Icon name="trend" /><span className="side-label">Trends</span></NavLink>
          <NavLink to="/leaves" className="side-link" title="Leaves"><Icon name="leave" /><span className="side-label">Leaves</span></NavLink>
          <NavLink to="/reports" className="side-link" title="Reports"><Icon name="reports" /><span className="side-label">Reports</span></NavLink>
          <NavLink to="/dashboard" className="side-link" title="Dashboard"><Icon name="dashboard" /><span className="side-label">Dashboard</span></NavLink>
          <NavLink to="/settings/team" className="side-link" title="Team and access"><Icon name="team" /><span className="side-label">Team and access</span></NavLink>
          <button type="button" className="side-link side-theme" onClick={toggleTheme} aria-pressed={theme === 'dark'}
            title={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} /><span className="side-label">{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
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
          <div className="side-me side-work"><WorkingAs /></div>
        )}
        {mini && (
          <button className="avatar side-me-mini" onClick={toggleMini}
            title={member.name || member.email ? `Working as ${member.name || member.email}. Show the menu to change` : 'Pick your name: show the menu'}
            aria-label={member.name || member.email ? `Working as ${member.name || member.email}. Show the menu to change` : 'Pick your name. Show the menu'}>
            {member.name || member.email ? initials : <Icon name="team" size={20} />}
          </button>
        )}
        </div>
      </nav>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
