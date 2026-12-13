import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import NoAccessPage from './pages/NoAccessPage';
import HubPage from './pages/HubPage';
import TeamPage from './pages/TeamPage';

export default function App() {
  const { state } = useAuth();
  if (state.kind === 'loading') return <div className="muted" style={{ padding: 40 }}>Loading…</div>;
  if (state.kind === 'signedOut' || state.kind === 'error') return <LoginPage />;
  if (state.kind === 'noAccess') return <NoAccessPage />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HubPage />} />
        <Route path="settings/team" element={<TeamPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
