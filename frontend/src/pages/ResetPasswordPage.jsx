import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Eye, EyeOff, Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import WinxLogo from '../components/common/WinxLogo.jsx';

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordPage() {
  const { theme, toggleTheme } = useTheme();
  const {
    session,
    loading,
    isSupabaseConfigured,
    supabaseConfigError,
    updatePassword,
  } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = {};
    if (!password) {
      nextErrors.password = 'Enter a new password.';
    } else if (password.length < MIN_PASSWORD_LENGTH) {
      nextErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Confirm your new password.';
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setErrors(nextErrors);
    setSubmitError('');

    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const { error } = await updatePassword(password);
      if (error) {
        setSubmitError(
          error.message || 'Unable to update password. Your recovery link may have expired.',
        );
        return;
      }
      setSuccess(true);
      setPassword('');
      setConfirmPassword('');
    } catch {
      setSubmitError('Network error while updating your password. Please try again.');
    } finally {
      setSubmitting(false);
    }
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
          <h1 className="h5 mb-1">Set a new password</h1>
          <p className="winx-text-secondary small mb-0">
            Choose a strong password for your private Winx account.
          </p>
        </div>

        {!isSupabaseConfigured ? (
          <div className="winx-notice" role="alert">
            {supabaseConfigError}
          </div>
        ) : loading ? (
          <div className="winx-typing-line py-3">Verifying recovery session…</div>
        ) : success ? (
          <div className="d-flex flex-column gap-3">
            <div className="winx-notice" role="status">
              Your password has been updated.
            </div>
            <button
              type="button"
              className="winx-btn winx-btn-primary w-100"
              onClick={() => navigate('/', { replace: true })}
            >
              Continue to Workspace
            </button>
          </div>
        ) : !session ? (
          <div className="d-flex flex-column gap-3">
            <div className="winx-notice" role="alert">
              This password recovery link is missing, invalid, or expired. Request a new link from
              the sign-in page.
            </div>
            <Link to="/login" className="winx-btn winx-btn-primary w-100">
              Back to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="d-flex flex-column gap-3">
            {submitError && (
              <div className="winx-field-error" role="alert">
                {submitError}
              </div>
            )}

            <div>
              <label htmlFor="new-password" className="winx-label">
                New password
              </label>
              <div className="winx-password-wrap">
                <input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  className="winx-input"
                  placeholder="At least 8 characters"
                  value={password}
                  disabled={submitting}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) setErrors((prev) => ({ ...prev, password: '' }));
                  }}
                  autoComplete="new-password"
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

            <div>
              <label htmlFor="confirm-password" className="winx-label">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type={showPassword ? 'text' : 'password'}
                className="winx-input"
                placeholder="Re-enter your new password"
                value={confirmPassword}
                disabled={submitting}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (errors.confirmPassword) {
                    setErrors((prev) => ({ ...prev, confirmPassword: '' }));
                  }
                }}
                autoComplete="new-password"
              />
              {errors.confirmPassword && (
                <div className="winx-field-error">{errors.confirmPassword}</div>
              )}
            </div>

            <button
              type="submit"
              className="winx-btn winx-btn-primary w-100 mt-1"
              disabled={submitting}
            >
              {submitting ? 'Updating password…' : 'Update Password'}
            </button>
          </form>
        )}

        <hr className="winx-divider" />

        <div className="text-center">
          <Link to="/login" className="small">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
