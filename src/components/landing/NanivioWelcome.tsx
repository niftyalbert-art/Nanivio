import { useState } from 'react';
import { ChevronRight, LogIn, UserPlus } from 'lucide-react';
import { useNanivio } from '../../context/NanivioContext';
import { getAllLanguages } from '../../i18n/languages';
import { startSocialSignIn } from '../../lib/socialAuthClient';
import { APPLE_SIGN_IN_ENABLED, APPLE_SIGN_IN_UNAVAILABLE } from '../../shared/socialAuthPolicy';
import './NanivioWelcome.css';

/** Public opening screen, built to the owner's supplied artwork. */
export function NanivioWelcome({ onSignUp, onSignIn }: { onSignUp: () => void; onSignIn: () => void }) {
  const { appLanguage, setAppLanguage, setMyLanguage } = useNanivio();
  const [notice, setNotice] = useState('');
  const social = async (provider: 'google' | 'apple') => {
    if (provider === 'apple' && !APPLE_SIGN_IN_ENABLED) return setNotice(APPLE_SIGN_IN_UNAVAILABLE);
    setNotice('');
    try { await startSocialSignIn(provider); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Social sign-in could not be opened.'); }
  };
  const legal = () => setNotice('Our Terms of Service and Privacy Policy are not published yet.');

  return (
    <main className="nw">
      <div className="nw-page">
        <div className="nw-hero">
          <img src="/brand/nanivio-welcome-hero.webp?v=2" width="1024" height="900"
            alt="Nanivio: Connect, Communicate, Belong. Stay connected across the world. Chat, call and share with anyone, anytime, anywhere. Chat, Call and Langpretation." />
          <select className="nw-language" aria-label="Interface Language" value={appLanguage}
            onChange={event => { setAppLanguage(event.target.value); setMyLanguage(event.target.value as any); }}>
            {getAllLanguages().filter(language => language.ui).map(language =>
              <option key={language.code} value={language.code}>{language.name}</option>)}
          </select>
        </div>

        <h1>Welcome to Nanivio</h1>
        <p className="nw-sub">Your Premium Communication App</p>
        <button type="button" id="btn-landing-signup" className="nw-button nw-primary" onClick={onSignUp}>
          <UserPlus aria-hidden="true" /> Sign Up <ChevronRight aria-hidden="true" className="nw-chevron" />
        </button>
        <button type="button" id="btn-landing-signin" className="nw-button" onClick={onSignIn}>
          <LogIn aria-hidden="true" /> Sign In
        </button>
        <div className="nw-or">or</div>
        <div className="nw-social">
          <button type="button" aria-label="Continue with Google" onClick={() => void social('google')}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.52h3.24c1.9-1.75 2.98-4.33 2.98-7.37Z" />
              <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.4l-3.24-2.52c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.75-5.59-4.1H3.06v2.6A10 10 0 0 0 12 22Z" />
              <path fill="#FBBC05" d="M6.41 13.94a6 6 0 0 1 0-3.88v-2.6H3.06a10 10 0 0 0 0 9.08l3.35-2.6Z" />
              <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5L18.7 4.6A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.46l3.35 2.6C7.2 7.71 9.4 5.96 12 5.96Z" />
            </svg>
          </button>
          <button type="button" aria-label="Continue with Facebook" onClick={() => setNotice('Facebook sign-in is not available yet.')}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="11" fill="#1877F2" />
              <path fill="#fff" d="M13.4 23v-8h2.6l.5-3.2h-3.1V9.9c0-.9.4-1.7 1.8-1.7h1.4V5.5s-1.3-.2-2.5-.2c-2.5 0-4 1.5-4 4.2v2.3H7.4V15h2.7v8Z" />
            </svg>
          </button>
          <button type="button" aria-label="Continue with Apple" onClick={() => void social('apple')}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="#000">
              <path d="M17.05 12.54c.03 3.06 2.69 4.08 2.72 4.1-.02.07-.42 1.46-1.4 2.9-.86 1.24-1.75 2.48-3.15 2.5-1.37.03-1.81-.81-3.38-.81-1.57 0-2.06.78-3.36.84-1.35.05-2.37-1.35-3.23-2.59-1.76-2.54-3.11-7.18-1.3-10.32A5.02 5.02 0 0 1 8.2 6.6c1.34-.03 2.6.91 3.41.91.81 0 2.33-1.12 3.93-.96.67.03 2.55.27 3.76 2.04-.1.06-2.25 1.31-2.22 3.95ZM14.47 4.83c.72-.88 1.21-2.1 1.08-3.33-1.04.04-2.3.69-3.05 1.57-.67.78-1.25 2.03-1.09 3.23 1.16.09 2.34-.59 3.06-1.47Z" />
            </svg>
          </button>
        </div>
        <p className="nw-notice" role="status">{notice}</p>
        <p className="nw-legal">By continuing, you agree to our{' '}
          <button type="button" onClick={legal}>Terms of Service</button> and{' '}
          <button type="button" onClick={legal}>Privacy Policy</button>.</p>
        <svg className="nw-wave" aria-hidden="true" viewBox="0 0 1024 100" preserveAspectRatio="none">
          <path fill="#9cc2ff" d="M0 20C160 0 260 80 480 82S850 20 1024 30V100H0Z" />
          <path fill="#0a43bd" d="M0 45C170 30 290 98 520 96S870 45 1024 55V100H0Z" />
        </svg>
      </div>
    </main>
  );
}
