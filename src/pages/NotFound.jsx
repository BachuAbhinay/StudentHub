import { Link } from "react-router-dom";
import "./ErrorPages.css";

export default function NotFound() {
  return (
    <div className="errpage-root">
      <div className="errpage-blob errpage-blob-1" />
      <div className="errpage-blob errpage-blob-2" />
      <div className="errpage-card">
        <div className="errpage-code">404</div>
        <h1 className="errpage-title">Page Not Found</h1>
        <p className="errpage-desc">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="errpage-actions">
          <Link to="/login" className="errpage-btn primary">
            Go to Login →
          </Link>
        </div>
      </div>
    </div>
  );
}
