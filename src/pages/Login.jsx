import { useState, useEffect } from "react";
import { loginWithEmail, resetPassword } from "../firebase/auth";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./Login.css";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPass, setShowPass] = useState(false);

  // Forgot password flow
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState("");

  const navigate = useNavigate();
  const { currentUser, userProfile } = useAuth();

  // If already logged in, redirect to correct dashboard
  useEffect(() => {
    if (currentUser && userProfile) {
      navigate(`/${userProfile.role}`, { replace: true });
    }
  }, [currentUser, userProfile, navigate]);

  const getErrorMessage = (code) => {
    switch (code) {
      case "auth/user-not-found":
      case "auth/invalid-credential":
        return "Invalid email or password.";
      case "auth/wrong-password":
        return "Incorrect password. Please try again.";
      case "auth/user-disabled":
        return "This account has been disabled.";
      case "auth/too-many-requests":
        return "Too many failed attempts. Please try again later.";
      default:
        return "Login failed. Please check your credentials.";
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await loginWithEmail(email, password);
      // AuthContext will update → useEffect above will redirect
    } catch (err) {
      setError(getErrorMessage(err.code));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!email) {
      setResetError("Please enter your email address.");
      return;
    }
    setLoading(true);
    setResetError("");
    try {
      await resetPassword(email);
      setResetSent(true);
    } catch (err) {
      setResetError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (isForgotPassword) {
    return (
      <div className="login-root">
        <div className="login-blob login-blob-1" />
        <div className="login-blob login-blob-2" />
        
        <div className="login-card">
          <div className="login-logo">
            <span className="login-logo-icon">🎓</span>
            <span className="login-logo-text">StudentHub</span>
          </div>

          <h1 className="login-title">Reset Password</h1>
          <p className="login-sub">Enter your email and we'll send a reset link</p>

          {resetSent ? (
            <div style={{ textAlign: "center", marginBottom: "20px" }}>
              <div style={{ color: "#10b981", fontSize: "2rem", marginBottom: "10px" }}>✅</div>
              <p>Password reset email sent! Check your inbox.</p>
              <button 
                type="button" 
                className="login-btn" 
                style={{ marginTop: "15px" }} 
                onClick={() => { setIsForgotPassword(false); setResetSent(false); }}
              >
                Back to Login
              </button>
            </div>
          ) : (
            <form onSubmit={handleResetPassword} className="login-form">
              <div className="login-field">
                <label className="login-label" htmlFor="reset-email">Email</label>
                <input
                  id="reset-email"
                  type="email"
                  className="login-input"
                  placeholder="you@college.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {resetError && (
                <div className="login-error">
                  <span>⚠️</span> {resetError}
                </div>
              )}

              <button type="submit" className="login-btn" disabled={loading}>
                {loading ? <span className="login-spinner" /> : "Send Reset Link"}
              </button>

              <button 
                type="button" 
                style={{ background: "none", border: "none", color: "var(--text-secondary)", cursor: "pointer", marginTop: "10px", width: "100%" }}
                onClick={() => setIsForgotPassword(false)}
              >
                ← Back to Login
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="login-root">
      {/* Background blobs */}
      <div className="login-blob login-blob-1" />
      <div className="login-blob login-blob-2" />

      <div className="login-card">
        <div className="login-logo">
          <span className="login-logo-icon">🎓</span>
          <span className="login-logo-text">StudentHub</span>
        </div>

        <h1 className="login-title">Welcome back</h1>
        <p className="login-sub">Sign in to your account to continue</p>

        <form onSubmit={handleLogin} className="login-form">
          <div className="login-field">
            <label className="login-label" htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              className="login-input"
              placeholder="you@college.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <div className="login-field">
            <label className="login-label" htmlFor="login-password">Password</label>
            <div className="login-pass-wrap">
              <input
                id="login-password"
                type={showPass ? "text" : "password"}
                className="login-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                className="login-pass-toggle"
                onClick={() => setShowPass((s) => !s)}
                tabIndex={-1}
              >
                {showPass ? "🙈" : "👁️"}
              </button>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "8px" }}>
              <button 
                type="button" 
                style={{ background: "none", border: "none", color: "var(--brand-primary)", fontSize: "0.85rem", cursor: "pointer", padding: 0 }}
                onClick={() => setIsForgotPassword(true)}
              >
                Forgot Password?
              </button>
            </div>
          </div>

          {error && (
            <div className="login-error">
              <span>⚠️</span> {error}
            </div>
          )}

          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? <span className="login-spinner" /> : "Sign In →"}
          </button>
        </form>

        <p className="login-footer-note">
          First time here? Use the registration link sent by your admin.
        </p>
      </div>
    </div>
  );
}
