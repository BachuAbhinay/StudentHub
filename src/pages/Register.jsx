import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { collection, query, where, getDocs, getDoc, deleteDoc, doc } from "firebase/firestore";
import { db } from "../firebase/config";
import { registerUser } from "../firebase/auth";
import { assignCourseToStudent, getAllFaculty } from "../firebase/firestoreService";
import "./Register.css";

export default function Register() {
  const [searchParams] = useSearchParams();
  const idParam = searchParams.get("id");
  const navigate = useNavigate();

  const [pageLoading, setPageLoading] = useState(true);
  const [pageError, setPageError] = useState("");

  const [docId, setDocId] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [pendingData, setPendingData] = useState(null); // full pending user data

  const [institute, setInstitute] = useState("");
  const [cgpa, setCgpa] = useState("");

  const [password, setPassword] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // Look up pending user on mount
  useEffect(() => {
    const fetchPending = async () => {
      if (!idParam) {
        setPageError("No registration ID provided. Please use the link sent by your admin.");
        setPageLoading(false);
        return;
      }
      try {
        const snap = await getDoc(doc(db, "pendingUsers", idParam));
        if (!snap.exists()) {
          setPageError("Registration link is invalid or expired. Contact your admin.");
        } else {
          setDocId(snap.id);
          const data = snap.data();
          setEmail(data.email || "");
          setName(data.name || "");
          setRole(data.role || "");
          setPendingData(data);
        }
      } catch (err) {
        setPageError("Failed to verify registration: " + err.message);
      } finally {
        setPageLoading(false);
      }
    };
    fetchPending();
  }, [idParam]);

  const getErrorMessage = (code) => {
    switch (code) {
      case "auth/email-already-in-use":
        return "An account with this email already exists.";
      case "auth/weak-password":
        return "Password must be at least 6 characters.";
      default:
        return "Registration failed. Please try again.";
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setSubmitError("");

    if (password !== confirmPass) {
      setSubmitError("Passwords do not match.");
      return;
    }
    if (password.length < 6) {
      setSubmitError("Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      // Create an extra data object
      let extraData = role === "student" ? { institute, cgpa } : {};

      // For faculty, include the course in their user profile
      if (role === "faculty" && pendingData?.course) {
        extraData.course = pendingData.course;
      }

      // Pass extraData to your registerUser function 
      // (Ensure your firebase/auth.js registerUser function accepts and saves this to Firestore)
      const cred = await registerUser(email, password, name, role, extraData);
      const newUid = cred.user.uid;

      // For students, auto-assign courses from the pending user doc
      if (role === "student" && pendingData?.courses && pendingData.courses.length > 0) {
        // Try to find faculty for each course
        const allFacultyList = await getAllFaculty();
        for (const courseName of pendingData.courses) {
          const matchingFaculty = allFacultyList.find(f => f.course === courseName);
          await assignCourseToStudent(newUid, courseName, matchingFaculty?.uid || "");
        }
      }

      await deleteDoc(doc(db, "pendingUsers", docId));
      navigate(`/${role}`, { replace: true });
    } catch (err) {
      setSubmitError(getErrorMessage(err.code));
    } finally {
      setSubmitting(false);
    }
  };

  const ROLE_ICONS = { student: "🎓", faculty: "🏛️", admin: "⚙️" };

  // ── Loading state ──
  if (pageLoading) {
    return (
      <div className="reg-root">
        <div className="reg-blob reg-blob-1" />
        <div className="reg-blob reg-blob-2" />
        <div className="reg-card reg-card-center">
          <span className="reg-spinner large" />
          <p className="reg-checking">Verifying your registration…</p>
        </div>
      </div>
    );
  }

  // ── Error state ──
  if (pageError) {
    return (
      <div className="reg-root">
        <div className="reg-blob reg-blob-1" />
        <div className="reg-blob reg-blob-2" />
        <div className="reg-card">
          <div className="reg-logo">
            <span>🎓</span>
            <span className="reg-logo-text">StudentHub</span>
          </div>
          <div className="reg-page-error">
            <span className="reg-error-icon">⚠️</span>
            <h2>Registration Unavailable</h2>
            <p>{pageError}</p>
          </div>
        </div>
      </div>
    );
  }

  // ── Register form ──
  return (
    <div className="reg-root">
      <div className="reg-blob reg-blob-1" />
      <div className="reg-blob reg-blob-2" />

      <div className="reg-card">
        <div className="reg-logo">
          <span>🎓</span>
          <span className="reg-logo-text">StudentHub</span>
        </div>

        <h1 className="reg-title">Complete Registration</h1>
        <p className="reg-sub">Your account details have been pre-filled by the admin.</p>

        {/* Pre-filled locked info */}
        <div className="reg-locked-grid">
          <div className="reg-locked-item">
            <span className="reg-locked-label">Name</span>
            <span className="reg-locked-value">{name}</span>
          </div>
          <div className="reg-locked-item">
            <span className="reg-locked-label">Email</span>
            <span className="reg-locked-value">{email}</span>
          </div>
          <div className="reg-locked-item">
            <span className="reg-locked-label">Role</span>
            <span className="reg-locked-value">
              {ROLE_ICONS[role]} {role.charAt(0).toUpperCase() + role.slice(1)}
            </span>
          </div>
        </div>

        <form onSubmit={handleRegister} className="reg-form">
          {/* Conditional Student Fields */}
          {role === "student" && (
            <>
              <div className="reg-field">
                <label className="reg-label" htmlFor="reg-institute">Institute Name</label>
                <input
                  id="reg-institute"
                  type="text"
                  className="reg-input"
                  placeholder="Enter your college/university"
                  value={institute}
                  onChange={(e) => setInstitute(e.target.value)}
                /*required*/
                />
              </div>
              <div className="reg-field">
                <label className="reg-label" htmlFor="reg-cgpa">Current CGPA</label>
                <input
                  id="reg-cgpa"
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  className="reg-input"
                  placeholder="e.g. 9.5"
                  value={cgpa}
                  onChange={(e) => setCgpa(e.target.value)}
                /*required*/
                />
              </div>
            </>
          )}

          <div className="reg-field">
            <label className="reg-label" htmlFor="reg-pass">Set Password</label>
            <div className="reg-pass-wrap">
              <input
                id="reg-pass"
                type={showPass ? "text" : "password"}
                className="reg-input"
                placeholder="Min. 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="reg-pass-toggle"
                onClick={() => setShowPass((s) => !s)}
                tabIndex={-1}
              >
                {showPass ? "🙈" : "👁️"}
              </button>
            </div>
          </div>

          <div className="reg-field">
            <label className="reg-label" htmlFor="reg-confirm">Confirm Password</label>
            <input
              id="reg-confirm"
              type={showPass ? "text" : "password"}
              className={`reg-input ${confirmPass && password !== confirmPass ? "reg-input-error" : ""}`}
              placeholder="Re-enter your password"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              required
            />
            {confirmPass && password !== confirmPass && (
              <span className="reg-inline-error">Passwords do not match</span>
            )}
          </div>

          {submitError && (
            <div className="reg-error-box">
              <span>⚠️</span> {submitError}
            </div>
          )}

          <button
            type="submit"
            className="reg-btn"
            disabled={submitting || !password || password !== confirmPass}
          >
            {submitting ? <span className="reg-spinner" /> : "Create Account →"}
          </button>
        </form>
      </div>
    </div>
  );
}
