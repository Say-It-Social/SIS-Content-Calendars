import { useAuth } from '../auth';
import { IS_TEST_VERSION } from '../config';
import './auth.css';

export default function LoginPage() {
  const { state, signIn } = useAuth();
  return (
    <div className="auth-page">
      <div className="auth-card">
        <img src="/app/mark.png" alt="" className="auth-mark" />
        <img src="/app/wordmark.png" alt="Say It Social" className="for-light" style={{ width: 240, height: 'auto' }} />
        <img src="/app/wordmark-dark.png" alt="Say It Social" className="for-dark" style={{ width: 240, height: 'auto' }} />
        <div className="auth-tagline">STRATEGIZE <span className="dot-y">•</span> INNOVATE <span className="dot-c">•</span> SOCIALIZE</div>
        <p className="muted" style={{ margin: 0 }}>The content calendar hub is for the Say It Social team. Sign in with your Google account.</p>
        {IS_TEST_VERSION && <p className="small" style={{ margin: 0 }}><strong>Test version.</strong> It uses the live records.</p>}
        {state.kind === 'error' && <div className="error" role="alert">Sign-in didn't work: {state.message}</div>}
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => void signIn()}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3zM12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22zM6.4 14a6 6 0 0 1 0-3.9V7.5H3.1a10 10 0 0 0 0 9zM12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5l3.3 2.6C7.2 7.8 9.4 6 12 6z"/></svg>
          Sign in with Google
        </button>
      </div>
    </div>
  );
}
