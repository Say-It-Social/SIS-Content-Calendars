import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import NoAccessPage from './pages/NoAccessPage';
import HubPage from './pages/HubPage';
import TeamPage from './pages/TeamPage';
import ClientPage from './pages/ClientPage';
import CalendarPage from './pages/CalendarPage';
import TasksPage from './pages/TasksPage';
import LeadsPage from './pages/LeadsPage';
import BriefsPage from './pages/BriefsPage';
import ReportsPage from './pages/ReportsPage';
import DashboardPage from './pages/DashboardPage';
import TodayPage from './pages/TodayPage';
import BrandKitPage from './pages/BrandKitPage';
import LeavesPage from './pages/LeavesPage';
import FestivalsPage from './pages/FestivalsPage';
import TrendsPage from './pages/TrendsPage';

const ClientLinkPage = lazy(() => import('./pages/ClientLinkPage'));
const loading = <div className="muted" style={{ padding: 40 }}>Loading…</div>;

export default function App() {
  const { state } = useAuth();
  const { pathname } = useLocation();
  // A client's link is public and view only, so it opens before any sign-in check.
  if (pathname.startsWith('/c/')) {
    return <Suspense fallback={loading}><Routes><Route path="c/:linkId" element={<ClientLinkPage />} /><Route path="c/:linkId/report" element={<ClientLinkPage />} /></Routes></Suspense>;
  }
  if (state.kind === 'loading') return loading;
  if (state.kind === 'signedOut' || state.kind === 'error') return <LoginPage />;
  if (state.kind === 'noAccess') return <NoAccessPage />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<TodayPage />} />
        <Route path="clients" element={<HubPage />} />
        <Route path="clients/:slug" element={<ClientPage />} />
        <Route path="clients/:slug/kit" element={<BrandKitPage />} />
        <Route path="clients/:slug/:cid" element={<CalendarPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="leads" element={<LeadsPage />} />
        <Route path="briefs" element={<BriefsPage />} />
        <Route path="festivals" element={<FestivalsPage />} />
        <Route path="trends" element={<TrendsPage />} />
        <Route path="leaves" element={<LeavesPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="reports/:slug" element={<ReportsPage />} />
        <Route path="today" element={<Navigate to="/" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="settings/team" element={<TeamPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
