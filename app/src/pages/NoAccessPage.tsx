import { useState } from 'react';
import { useAuth } from '../auth';
import { claimFirstAdmin } from '../data/members';
import './auth.css';

export default function NoAccessPage() {
  const { state, signOutNow, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (state.kind !== 'noAccess') return null;
  const { user, setupDone } = state;

  const claim = async () => {
    setBusy(true); setErr('');
    try {
      await claimFirstAdmin(user.email!, user.displayName ?? '');
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <img src="/app/mark.png" alt="" className="auth-mark" />
        {setupDone ? (
          <>
            <h2>Ask an admin for access</h2>
            <p className="muted" style={{ margin: 0 }}>You're signed in as {user.email}, but this account isn't on the team list yet. An admin can add you on the Team and access page.</p>
          </>
        ) : (
          <>
            <h2>Set up the hub</h2>
            <p className="muted" style={{ margin: 0 }}>Nobody has set up the hub yet. The first person to do this becomes its admin and can then add the rest of the team. This only works once.</p>
            <p className="small" style={{ margin: 0 }}>You're signed in as <strong>{user.email}</strong>.</p>
            {err && <div className="error" role="alert">{err}</div>}
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy} onClick={() => void claim()}>Become the first admin</button>
          </>
        )}
        <button className="btn" style={{ width: '100%' }} onClick={() => void signOutNow()}>Use another account</button>
      </div>
    </div>
  );
}
