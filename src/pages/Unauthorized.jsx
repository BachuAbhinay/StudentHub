import { Link } from "react-router-dom";
import { logout } from "../firebase/auth";
import { useAuth } from "../context/AuthContext";
import "./ErrorPages.css";

export default function Unauthorized() {
  const { userProfile } = useAuth();

  return (
    <div className="errpage-root">
      <div className="errpage-blob errpage-blob-1" />
      <div className="errpage-blob errpage-blob-2" />
      <div className="errpage-card">
        <div className="errpage-code">403</div>
        <h1 className="errpage-title">Access Denied</h1>
        <p className="errpage-desc">
          You don't have permission to view this page.
          {userProfile && (
            <> Your role is <strong>{userProfile.role}</strong>.</>
          )}
        </p>
        <div className="errpage-actions">
          {userProfile ? (
            <Link to={`/${userProfile.role}`} className="errpage-btn primary">
              Go to My Dashboard →
            </Link>
          ) : (
            <Link to="/login" className="errpage-btn primary">
              Go to Login →
            </Link>
          )}
          <button onClick={logout} className="errpage-btn secondary">
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
