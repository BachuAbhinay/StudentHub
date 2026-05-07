import { useEffect, useState, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { logout } from "../firebase/auth";
import {
  getSubmissionsByFaculty,
  getUserById,
  verifySubmission,
  rejectSubmission,
  subscribeToNotifications,
  markNotificationRead,
  getStudentsInCourse,
  updateStudentMarks,
} from "../firebase/firestoreService";
import { getFile } from "../firebase/rtdbService";
import { downloadFromBase64 } from "../utils/downloadHelper";
import { useRateLimit } from "../hooks/useRateLimit";
import "./FacultyDashboard.css";

const DOWNLOAD_LIMIT = 20; // max file downloads per hour

const TABS = ["Submissions", "Course & Marks"];

const STATUS_META = {
  pending: { label: "Pending", color: "#f59e0b" },
  verified: { label: "Verified", color: "#10b981" },
  rejected: { label: "Rejected", color: "#ef4444" },
};

export default function FacultyDashboard() {
  const { currentUser, userProfile } = useAuth();
  const [activeTab, setActiveTab] = useState(0);

  // ── Submissions (Tab 1) ───────────────────────────
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterCategory, setFilterCategory] = useState("All");

  // per-row UI state  { [submissionId]: { downloading, rejecting, rejectText, actioning } }
  const [rowState, setRowState] = useState({});

  // ── Course & Marks (Tab 2) ────────────────────────
  const [courseStudents, setCourseStudents] = useState([]);
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [editingRow, setEditingRow] = useState(null); // docId being edited
  const [editMarks, setEditMarks] = useState({});
  const [savingMarks, setSavingMarks] = useState(false);
  const [studentNames, setStudentNames] = useState({}); // { studentId: name }

  // ── Notifications ─────────────────────────────────
  const [notifications, setNotifications] = useState([]);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  // ── Rate limiter ──────────────────────────────
  const downloadRL = useRateLimit("downloads", DOWNLOAD_LIMIT);

  // ── Load data based on active tab ─────────────────
  useEffect(() => {
    if (activeTab === 0 && currentUser) loadSubmissions();
    if (activeTab === 1 && currentUser && userProfile?.course) loadCourseStudents();
  }, [activeTab, currentUser, userProfile]);

  // ── Load submissions + enrich with student name ───
  const loadSubmissions = () => {
    setLoading(true);
    getSubmissionsByFaculty(currentUser.uid, filterCategory).then(async (subs) => {
      const enriched = await Promise.all(
        subs.map(async (s) => {
          const profile = await getUserById(s.studentId);
          return { ...s, studentName: profile?.name ?? "Unknown Student" };
        })
      );
      setSubmissions(enriched);
      setLoading(false);
    });
  };

  // Reload when filter changes
  useEffect(() => {
    if (activeTab === 0 && currentUser) loadSubmissions();
  }, [filterCategory]);

  // ── Load Course Students (Tab 2) ──────────────────
  const loadCourseStudents = async () => {
    setLoadingCourse(true);
    try {
      const courses = await getStudentsInCourse(userProfile.course, currentUser.uid);
      setCourseStudents(courses);
      // Fetch student names
      const names = {};
      await Promise.all(
        courses.map(async (c) => {
          if (!names[c.studentId]) {
            const profile = await getUserById(c.studentId);
            names[c.studentId] = profile?.name ?? "Unknown Student";
          }
        })
      );
      setStudentNames(names);
    } catch (err) {
      console.error("Failed to load course students:", err);
    } finally {
      setLoadingCourse(false);
    }
  };

  // ── Real-time notification subscription ───────────
  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToNotifications(currentUser.uid, setNotifications);
    return unsub;
  }, [currentUser]);

  // ── Close dropdowns on outside click ──────────────
  useEffect(() => {
    const handler = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) setBellOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // ── Row state helpers ─────────────────────────────
  const setRow = (id, patch) =>
    setRowState((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const getRow = (id) => rowState[id] ?? {};

  // ── Download ──────────────────────────────────────
  const handleDownload = async (sub) => {
    const allowed = await downloadRL.consume();
    if (!allowed) {
      alert(`Download limit reached (${DOWNLOAD_LIMIT}/hr). Resets in ${downloadRL.resetsIn}.`);
      return;
    }
    setRow(sub.id, { downloading: true });
    try {
      const data = await getFile(sub.rtdbPath);
      if (!data) return alert("File not found in database.");
      downloadFromBase64(data.base64, data.fileName);
    } catch (err) {
      alert("Download failed: " + err.message);
    } finally {
      setRow(sub.id, { downloading: false });
    }
  };

  // ── Verify ────────────────────────────────────────
  const handleVerify = async (sub) => {
    setRow(sub.id, { actioning: true });
    try {
      await verifySubmission(sub.id);
      setSubmissions((prev) =>
        prev.map((s) => (s.id === sub.id ? { ...s, status: "verified" } : s))
      );
    } catch (err) {
      alert("Could not verify: " + err.message);
    } finally {
      setRow(sub.id, { actioning: false });
    }
  };

  // ── Reject ────────────────────────────────────────
  const handleRejectConfirm = async (sub) => {
    const comment = getRow(sub.id).rejectText?.trim();
    if (!comment) return;
    setRow(sub.id, { actioning: true });
    try {
      await rejectSubmission(sub.id, comment);
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === sub.id ? { ...s, status: "rejected", facultyComment: comment } : s
        )
      );
      setRow(sub.id, { rejecting: false, rejectText: "", actioning: false });
    } catch (err) {
      alert("Could not reject: " + err.message);
      setRow(sub.id, { actioning: false });
    }
  };

  // ── Notification click ────────────────────────────
  const handleNotifClick = async (notif) => {
    await markNotificationRead(notif.id);
    setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
  };

  // ── Tab 2: Marks editing ──────────────────────────
  const startEditing = (course) => {
    setEditingRow(course.id);
    setEditMarks({
      assignmentMarks: course.assignmentMarks || "",
      quizMarks: course.quizMarks || "",
      internalMarks: course.internalMarks || "",
      sessionalMarks: course.sessionalMarks || "",
      finalGrade: course.finalGrade || "",
    });
  };

  const cancelEditing = () => {
    setEditingRow(null);
    setEditMarks({});
  };

  const handleSaveMarks = async () => {
    if (!editingRow) return;
    setSavingMarks(true);
    try {
      await updateStudentMarks(editingRow, editMarks);
      // Update local state
      setCourseStudents((prev) =>
        prev.map((c) => (c.id === editingRow ? { ...c, ...editMarks } : c))
      );
      setEditingRow(null);
      setEditMarks({});
    } catch (err) {
      alert("Failed to save marks: " + err.message);
    } finally {
      setSavingMarks(false);
    }
  };

  const formatDate = (ts) => {
    if (!ts) return "—";
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  return (
    <div className="fd-root">

      {/* ── Top Navbar ── */}
      <header className="fd-navbar">
        <div className="fd-navbar-brand">
          <span className="fd-brand-icon">🏛️</span>
          <span className="fd-brand-name">StudentHub</span>
          <span className="fd-role-chip">Faculty</span>
        </div>

        <div className="fd-navbar-right">
          {/* Bell */}
          <div className="fd-bell-wrap" ref={bellRef}>
            <button className="fd-bell-btn" onClick={() => setBellOpen((o) => !o)}>
              🔔
              {notifications.length > 0 && (
                <span className="fd-bell-badge">{notifications.length}</span>
              )}
            </button>

            {bellOpen && (
              <div className="fd-notif-dropdown">
                <div className="fd-notif-header">Notifications</div>
                {notifications.length === 0 ? (
                  <div className="fd-notif-empty">All caught up! 🎉</div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      className="fd-notif-item"
                      onClick={() => handleNotifClick(n)}
                    >
                      <span className="fd-notif-dot" />
                      <span>{n.message}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* User info */}
          <div className="sd-avatar-wrap" ref={profileRef}>
            <div className="sd-avatar" onClick={() => setProfileOpen(!profileOpen)}>
              {userProfile?.name?.[0]?.toUpperCase() || "F"}
            </div>

            {profileOpen && (
              <div className="sd-profile-dropdown">
                <div className="sd-profile-header">
                  <span className="sd-user-name">{userProfile?.name}</span>
                  <span className="sd-user-role">Faculty</span>
                </div>
                <button className="sd-logout-btn" onClick={logout}>Sign Out</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="fd-body">
        {/* ── Sidebar ── */}
        <aside className="fd-sidebar">
          <nav className="fd-nav">
            {TABS.map((tab, i) => (
              <button
                key={tab}
                className={`fd-nav-item ${activeTab === i ? "active" : ""}`}
                onClick={() => setActiveTab(i)}
              >
                <span className="fd-nav-icon">{["📋", "📊"][i]}</span>
                {tab}
              </button>
            ))}
          </nav>
        </aside>

        {/* ── Main ── */}
        <main className="fd-main">
          <header className="fd-header">
            <h1 className="fd-header-title">{TABS[activeTab]}</h1>
            <p className="fd-header-sub">
              {[
                "Review, download, and evaluate student-submitted documents.",
                `Manage marks for students enrolled in ${userProfile?.course || "your course"}.`,
              ][activeTab]}
            </p>
          </header>

          <div className="fd-content">

            {/* ── TAB 1: Submissions ── */}
            {activeTab === 0 && (
              <>
                <div className="fd-filter-section" style={{ marginBottom: "24px" }}>
                  <label className="fd-user-role">Filter by Category:</label>
                  <select
                    className="fd-logout-btn"
                    style={{ width: 'auto', marginLeft: '10px' }}
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                  >
                    <option value="All">All Categories</option>
                    <option value="Certificates">Certificates</option>
                    <option value="Hackathons">Hackathons</option>
                  </select>
                </div>

                {loading ? (
                  <div className="fd-loading">
                    <span className="fd-spinner large" /> Loading submissions…
                  </div>
                ) : submissions.length === 0 ? (
                  <div className="fd-empty">No submissions assigned to you yet.</div>
                ) : (
                  <div className="fd-table-card">
                    <table className="fd-table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>File</th>
                          <th>Date</th>
                          <th>Comment</th>
                          <th>Status</th>
                          <th>Download</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {submissions.map((sub) => {
                          const row = getRow(sub.id);
                          const meta = STATUS_META[sub.status] ?? STATUS_META.pending;
                          const isPend = sub.status === "pending";

                          return (
                            <>
                              <tr key={sub.id} className="fd-tr">
                                {/* Student */}
                                <td className="fd-td">
                                  <div className="fd-student-cell">
                                    <div className="fd-student-avatar">
                                      {sub.studentName?.[0]?.toUpperCase()}
                                    </div>
                                    <span>{sub.studentName}</span>
                                  </div>
                                </td>

                                {/* File */}
                                <td className="fd-td">
                                  <span className="fd-filename">{sub.fileName}</span>
                                  <span className="fd-filetype">{sub.fileType}</span>
                                </td>

                                {/* Date */}
                                <td className="fd-td fd-date">{formatDate(sub.submittedAt)}</td>

                                {/* Student Comment */}
                                <td className="fd-td">{sub.studentComment || "-"}</td>
                                {/* Status */}
                                <td className="fd-td">
                                  <span className="fd-badge" style={{ background: meta.color }}>
                                    {meta.label}
                                  </span>
                                  {sub.status === "rejected" && sub.facultyComment && (
                                    <div className="fd-reject-comment">"{sub.facultyComment || "-"}"</div>
                                  )}
                                </td>

                                {/* Download */}
                                <td className="fd-td">
                                  <button
                                    className="fd-btn-download"
                                    onClick={() => handleDownload(sub)}
                                    disabled={row.downloading || downloadRL.blocked}
                                    title={downloadRL.blocked ? `Download limit reached — resets in ${downloadRL.resetsIn}` : undefined}
                                  >
                                    {row.downloading
                                      ? <span className="fd-spinner" />
                                      : downloadRL.blocked
                                        ? `🚫 Limit (${downloadRL.resetsIn})`
                                        : `⬇️ Download (${downloadRL.remaining} left)`}
                                  </button>
                                </td>

                                {/* Actions */}
                                <td className="fd-td">
                                  {isPend ? (
                                    <div className="fd-action-group">
                                      <button
                                        className="fd-btn-verify"
                                        onClick={() => handleVerify(sub)}
                                        disabled={row.actioning}
                                      >
                                        {row.actioning && !row.rejecting
                                          ? <span className="fd-spinner" />
                                          : "✅ Verify"}
                                      </button>
                                      <button
                                        className="fd-btn-reject"
                                        onClick={() =>
                                          setRow(sub.id, { rejecting: !row.rejecting, rejectText: "" })
                                        }
                                        disabled={row.actioning}
                                      >
                                        ❌ Reject
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="fd-acted">—</span>
                                  )}
                                </td>
                              </tr>

                              {/* Inline reject panel */}
                              {row.rejecting && isPend && (
                                <tr key={`${sub.id}-reject`} className="fd-reject-row">
                                  <td colSpan={7}>
                                    <div className="fd-reject-panel">
                                      <p className="fd-reject-label">Provide a reason for rejection:</p>
                                      <textarea
                                        className="fd-reject-textarea"
                                        rows={3}
                                        placeholder="e.g. Incorrect file format, missing signature…"
                                        value={row.rejectText ?? ""}
                                        onChange={(e) =>
                                          setRow(sub.id, { rejectText: e.target.value })
                                        }
                                      />
                                      <div className="fd-reject-actions">
                                        <button
                                          className="fd-btn-confirm-reject"
                                          onClick={() => handleRejectConfirm(sub)}
                                          disabled={!row.rejectText?.trim() || row.actioning}
                                        >
                                          {row.actioning
                                            ? <span className="fd-spinner" />
                                            : "Confirm Rejection"}
                                        </button>
                                        <button
                                          className="fd-btn-cancel"
                                          onClick={() => setRow(sub.id, { rejecting: false })}
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {/* ── TAB 2: Course & Marks ── */}
            {activeTab === 1 && (
              <div className="fd-marks-section">
                {!userProfile?.course ? (
                  <div className="fd-empty">No course assigned to your account. Contact admin.</div>
                ) : (
                  <>
                    <div className="fd-course-header">
                      <span className="fd-course-chip">📚 {userProfile.course}</span>
                      <button className="fd-btn-refresh" onClick={loadCourseStudents}>
                        🔄 Refresh
                      </button>
                    </div>

                    {loadingCourse ? (
                      <div className="fd-loading"><span className="fd-spinner large" /> Loading students…</div>
                    ) : courseStudents.length === 0 ? (
                      <div className="fd-empty">No students enrolled in this course yet.</div>
                    ) : (
                      <div className="fd-table-card">
                        <table className="fd-table">
                          <thead>
                            <tr>
                              <th>Student</th>
                              <th>Assignment</th>
                              <th>Quiz</th>
                              <th>Internal</th>
                              <th>Sessional</th>
                              <th>Final Grade</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {courseStudents.map((c) => {
                              const isEditing = editingRow === c.id;
                              return (
                                <tr key={c.id} className="fd-tr">
                                  <td className="fd-td">
                                    <div className="fd-student-cell">
                                      <div className="fd-student-avatar">
                                        {studentNames[c.studentId]?.[0]?.toUpperCase() || "?"}
                                      </div>
                                      <span>{studentNames[c.studentId] || c.studentId}</span>
                                    </div>
                                  </td>

                                  {["assignmentMarks", "quizMarks", "internalMarks", "sessionalMarks", "finalGrade"].map((field) => (
                                    <td key={field} className="fd-td fd-mark-cell">
                                      {isEditing ? (
                                        <input
                                          type="text"
                                          className="fd-mark-input"
                                          value={editMarks[field] || ""}
                                          onChange={(e) =>
                                            setEditMarks((prev) => ({ ...prev, [field]: e.target.value }))
                                          }
                                          placeholder="—"
                                        />
                                      ) : (
                                        <span className={`fd-mark-value ${c[field] ? "" : "fd-mark-empty"}`}>
                                          {c[field] || "—"}
                                        </span>
                                      )}
                                    </td>
                                  ))}

                                  <td className="fd-td">
                                    {isEditing ? (
                                      <div className="fd-action-group">
                                        <button
                                          className="fd-btn-verify"
                                          onClick={handleSaveMarks}
                                          disabled={savingMarks}
                                        >
                                          {savingMarks ? <span className="fd-spinner" /> : "💾 Save"}
                                        </button>
                                        <button
                                          className="fd-btn-cancel"
                                          onClick={cancelEditing}
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        className="fd-btn-edit"
                                        onClick={() => startEditing(c)}
                                      >
                                        ✏️ Edit
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

          </div>
        </main>
      </div>
    </div>
  );
}
