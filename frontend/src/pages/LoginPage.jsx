import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { Eye, EyeOff, Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import WinxLogo from '../components/common/WinxLogo.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatAuthError(error) {
  const msg = (error?.message ?? '').toLowerCase();
  if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (msg.includes('email not confirmed')) {
    return 'This account email has not been confirmed in Supabase.';
  }
  if (msg.includes('fetch') || msg.includes('network') || msg.includes('failed to fetch')) {
    return 'Network error while contacting the authentication service. Please try again.';
  }
  return error?.message || 'Unable to sign in right now. Please try again.';
}

export default function LoginPage() {
  const { theme, toggleTheme } = useTheme();
  const {
    user,
    session,
    loading,
    isSupabaseConfigured,
    supabaseConfigError,
    signIn,
    requestPasswordReset,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState('signin'); // signin | forgot
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fromLocation = location.state?.from;
  const redirectTarget = fromLocation
    ? `${fromLocation.pathname}${fromLocation.search || ''}${fromLocation.hash || ''}`
    : '/';

  if (loading) {
    return (
      <div className="winx-login-shell" aria-busy="true" aria-live="polite">
        <div className="winx-typing-line">Checking session…</div>
      </div>
    );
  }

  if (session && user) {
    return <Navigate to={redirectTarget} replace />;
  }

  const validateEmail = (value) => {
    const trimmed = value.trim();
    if (!trimmed) return 'Enter your email address.';
    if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address.';
    return '';
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = {};
    const emailErr = validateEmail(email);
    if (emailErr) nextErrors.email = emailErr;
    if (!password) nextErrors.password = 'Enter your password.';

    setErrors(nextErrors);
    setAuthError('');
    setNotice('');

    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const { error } = await signIn(email, password);
      if (error) {
        setAuthError(formatAuthError(error));
        return;
      }
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const emailErr = validateEmail(email);
    setErrors(emailErr ? { email: emailErr } : {});
    setAuthError('');
    setNotice('');

    if (emailErr) return;

    setSubmitting(true);
    try {
      const { error } = await requestPasswordReset(email);
      if (error) {
        const msg = (error.message ?? '').toLowerCase();
        if (msg.includes('rate limit') || msg.includes('too many')) {
          setAuthError('Too many reset requests. Please wait a moment and try again.');
        } else if (msg.includes('fetch') || msg.includes('network')) {
          setAuthError('Network error while requesting a password reset.');
        } else {
          // Do not reveal whether the email exists.
          setNotice(
            'If an owner account matches that email, a password reset link has been requested. Email delivery requires Supabase SMTP/email settings to be configured.',
          );
        }
        return;
      }

      setNotice(
        'If an owner account matches that email, a password reset link has been requested. Email delivery requires Supabase SMTP/email settings to be configured.',
      );
    } catch {
      setAuthError('Network error while requesting a password reset.');
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setErrors({});
    setAuthError('');
    setNotice('');
  };

  return (
    <div className="winx-login-shell">
      <button
        type="button"
        className="winx-icon-btn winx-login-theme-btn"
        onClick={toggleTheme}
        aria-label="Toggle color theme"
        title="Toggle color theme"
      >
        {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      </button>

      <div className="winx-login-card">
        <div className="mb-4">
          <div className="mb-3">
            <WinxLogo size={30} showWordmark />
          </div>
          <h1 className="h5 mb-1">
            {mode === 'signin' ? 'Sign in to Winx' : 'Reset your password'}
          </h1>
          <p className="winx-text-secondary small mb-0">
            {mode === 'signin'
              ? 'Private access to your conversations, projects, and library.'
              : 'Enter your account email to request a Supabase recovery link.'}
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="winx-notice mb-3" role="alert">
            {supabaseConfigError}
          </div>
        )}

        {authError && (
          <div className="winx-field-error mb-3" role="alert">
            {authError}
          </div>
        )}

        {notice && (
          <div className="winx-notice mb-3" role="status">
            {notice}
          </div>
        )}

        {mode === 'signin' ? (
          <form onSubmit={handleSignIn} noValidate className="d-flex flex-column gap-3">
            <div>
              <label htmlFor="login-email" className="winx-label">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                className="winx-input"
                placeholder="owner@example.com"
                value={email}
                disabled={submitting || !isSupabaseConfigured}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
                }}
                autoComplete="email"
              />
              {errors.email && <div className="winx-field-error">{errors.email}</div>}
            </div>

            <div>
              <div className="d-flex align-items-center justify-content-between mb-1">
                <label htmlFor="login-password" className="winx-label mb-0">
                  Password
                </label>
                <button
                  type="button"
                  className="winx-btn-link"
                  disabled={submitting}
                  onClick={() => switchMode('forgot')}
                >
                  Forgot password?
                </button>
              </div>

              <div className="winx-password-wrap">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="winx-input"
                  placeholder="Enter your password"
                  value={password}
                  disabled={submitting || !isSupabaseConfigured}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) setErrors((prev) => ({ ...prev, password: '' }));
                  }}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="winx-icon-btn winx-icon-btn-sm winx-password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={submitting}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>

              {errors.password && <div className="winx-field-error">{errors.password}</div>}
            </div>

            <button
              type="submit"
              className="winx-btn winx-btn-primary w-100 mt-1"
              disabled={submitting || !isSupabaseConfigured}
            >
              {submitting ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleForgotSubmit} noValidate className="d-flex flex-column gap-3">
            <div>
              <label htmlFor="reset-email" className="winx-label">
                Account email
              </label>
              <input
                id="reset-email"
                type="email"
                className="winx-input"
                placeholder="owner@example.com"
                value={email}
                disabled={submitting || !isSupabaseConfigured}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
                }}
                autoComplete="email"
              />
              {errors.email && <div className="winx-field-error">{errors.email}</div>}
            </div>

            <button
              type="submit"
              className="winx-btn winx-btn-primary w-100 mt-1"
              disabled={submitting || !isSupabaseConfigured}
            >
              {submitting ? 'Sending request…' : 'Send Reset Link'}
            </button>

            <button
              type="button"
              className="winx-btn winx-btn-ghost w-100"
              disabled={submitting}
              onClick={() => switchMode('signin')}
            >
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
