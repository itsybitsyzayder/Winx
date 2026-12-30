import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Eye, EyeOff, Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext.jsx';
import WinxLogo from '../components/common/WinxLogo.jsx';

export default function LoginPage() {
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const nextErrors = {};

    if (!email.trim()) {
      nextErrors.email = 'Enter your email address.';
    } else if (!email.includes('@')) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (!password.trim()) {
      nextErrors.password = 'Enter your password.';
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length === 0) {
      setNotice(
        'Visual placeholder: Supabase Authentication will be connected in Phase 2.',
      );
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
          <h1 className="h5 mb-1">Sign in to Winx</h1>
          <p className="winx-text-secondary small mb-0">
            Private access to your conversations, projects, and library.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="d-flex flex-column gap-3">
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
                onClick={() =>
                  setNotice(
                    'Password recovery will be handled through Supabase Auth in Phase 2.',
                  )
                }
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
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            {errors.password && <div className="winx-field-error">{errors.password}</div>}
          </div>

          <button type="submit" className="winx-btn winx-btn-primary w-100 mt-1">
            Sign In
          </button>
        </form>

        {notice && (
          <div className="winx-notice mt-3">
            <p className="mb-2">{notice}</p>
            <button
              type="button"
              className="winx-btn winx-btn-secondary w-100 winx-btn-sm"
              onClick={() => navigate('/')}
            >
              Continue to Workspace
            </button>
          </div>
        )}

        <hr className="winx-divider" />

        <div className="text-center">
          <Link to="/" className="small">
            Return to workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
