import { useEffect, useState, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { logout } from "../firebase/auth";
import {
  createPendingUser,
  getAllFaculty,
  getSubmissionsByFaculty,
  createNotification,
  getAllUsers,
  getAllStudents,
  assignCourseToStudent,
  getCoursesForStudent,
  updateFacultyCourse,
} from "../firebase/firestoreService";
import { useRateLimit } from "../hooks/useRateLimit";
import "./AdminDashboard.css";

const NOTIFY_LIMIT = 10; // max notifications per hour

const TABS = ["Add User", "Faculty Workload", "All Users", "Manage Courses", "Manage Faculty"];

const ROLE_COLORS = {
  admin: { bg: "rgba(139,92,246,0.15)", color: "#a78bfa", border: "rgba(139,92,246,0.3)" },
  faculty: { bg: "rgba(59,130,246,0.12)", color: "#93c5fd", border: "rgba(59,130,246,0.3)" },
  student: { bg: "rgba(16,185,129,0.12)", color: "#6ee7b7", border: "rgba(16,185,129,0.3)" },
};

export default function AdminDashboard() {
  const { userProfile } = useAuth();
  const [activeTab, setActiveTab] = useState(0);

  // ── Topbar State ───────────────────────────────────
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  // ── Toast ──────────────────────────────────────────
  const [toast, setToast] = useState(null);
  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Tab 1 State ───────────────────────────────────
  const [form, setForm] = useState({ name: "", email: "", role: "student", tempPassword: "" });
  const [studentCourses, setStudentCourses] = useState(""); // comma-separated course names for students
  const [facultyCourse, setFacultyCourse] = useState(""); // single course for faculty
  const [submitting, setSubmitting] = useState(false);
  const [regLink, setRegLink] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);

  // ── Tab 2 State ───────────────────────────────────
  const [workload, setWorkload] = useState([]);
  const [loadingWorkload, setLoadingWorkload] = useState(false);
  const [notifying, setNotifying] = useState({});

  // ── Tab 3 State ───────────────────────────────────
  const [allUsers, setAllUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userFilter, setUserFilter] = useState("all");

  // ── Tab 4 State ───────────────────────────────────
  const [mcStudents, setMcStudents] = useState([]);
  const [mcSelectedStudent, setMcSelectedStudent] = useState("");
  const [mcCourseName, setMcCourseName] = useState("");
  const [mcFacultyList, setMcFacultyList] = useState([]);
  const [mcSelectedFaculty, setMcSelectedFaculty] = useState("");
  const [mcAssigning, setMcAssigning] = useState(false);
  const [mcStudentCourses, setMcStudentCourses] = useState([]);
  const [mcLoadingCourses, setMcLoadingCourses] = useState(false);

  // ── Tab 5 State ───────────────────────────────────
  const [mfFacultyList, setMfFacultyList] = useState([]);
  const [mfLoadingFaculty, setMfLoadingFaculty] = useState(false);
  const [mfEditingUid, setMfEditingUid] = useState(null);
  const [mfEditCourse, setMfEditCourse] = useState("");
  const [mfSaving, setMfSaving] = useState(false);

  // ── Rate limiter ─────────────────────────────────
  const notifyRL = useRateLimit("notifications", NOTIFY_LIMIT);

  // Load data when tab changes
  useEffect(() => {
    if (activeTab === 1) loadWorkload();
    if (activeTab === 2) loadAllUsers();
    if (activeTab === 3) loadManageCoursesData();
    if (activeTab === 4) loadFacultyForManage();
  }, [activeTab]);

  // Close profile dropdown on click outside
  useEffect(() => {
    const handler = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // ── Tab 1: Add User ───────────────────────────────
  const handleFormChange = (e) =>
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handleAddUser = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setRegLink("");
    try {
      const pendingData = { ...form };
      // Attach courses for students
      if (form.role === "student" && studentCourses.trim()) {
        pendingData.courses = studentCourses.split(",").map(c => c.trim()).filter(Boolean);
      }
      // Attach course for faculty
      if (form.role === "faculty" && facultyCourse.trim()) {
        pendingData.course = facultyCourse.trim();
      }
      const pendingDoc = await createPendingUser(pendingData);
      const link = `${window.location.origin}/register?id=${pendingDoc.id}`;
      setRegLink(link);
      setForm({ name: "", email: "", role: "student", tempPassword: "" });
      setStudentCourses("");
      setFacultyCourse("");
      showToast("Pending user created successfully!");
    } catch (err) {
      showToast("Failed: " + err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(regLink);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  // ── Tab 2: Faculty Workload ────────────────────────
  const loadWorkload = async () => {
    setLoadingWorkload(true);
    try {
      const faculty = await getAllFaculty();
      console.log("Faculty found from DB:", faculty);

      const results = await Promise.all(
        faculty.map(async (f) => {
          const subs = await getSubmissionsByFaculty(f.uid);
          console.log(`Submissions for ${f.name}:`, subs); // DEBUG 2
          const pendingCount = subs.filter((s) => s.status === "pending").length;
          return { ...f, pendingCount, totalCount: subs.length };
        })
      );
      // Sort by pending count descending
      results.sort((a, b) => b.pendingCount - a.pendingCount);
      setWorkload(results);
    } catch (err) {
      showToast("Failed to load workload: " + err.message, "error");
    } finally {
      setLoadingWorkload(false);
    }
  };

  const handleNotify = async (faculty) => {
    const allowed = await notifyRL.consume();
    if (!allowed) {
      showToast(`Notification limit reached (${NOTIFY_LIMIT}/hr). Resets in ${notifyRL.resetsIn}.`, "error");
      return;
    }
    setNotifying((prev) => ({ ...prev, [faculty.uid]: true }));
    try {
      const msg = `You have ${faculty.pendingCount} pending submissions awaiting your review.`;
      await createNotification(faculty.uid, msg);
      showToast(`Notification sent to ${faculty.name}!`);
    } catch (err) {
      showToast("Notification failed: " + err.message, "error");
    } finally {
      setNotifying((prev) => ({ ...prev, [faculty.uid]: false }));
    }
  };

  // ── Tab 3: All Users ──────────────────────────────
  const loadAllUsers = async () => {
    setLoadingUsers(true);
    try {
      const users = await getAllUsers();
      setAllUsers(users);
    } catch (err) {
      showToast("Failed to load users: " + err.message, "error");
    } finally {
      setLoadingUsers(false);
    }
  };

  const formatDate = (ts) => {
    if (!ts) return "—";
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  // ── Tab 4: Manage Courses ──────────────────────────
  const loadManageCoursesData = async () => {
    try {
      const [students, faculty] = await Promise.all([getAllStudents(), getAllFaculty()]);
      setMcStudents(students);
      setMcFacultyList(faculty);
    } catch (err) {
      showToast("Failed to load data: " + err.message, "error");
    }
  };

  // Load courses when student selection changes
  useEffect(() => {
    if (mcSelectedStudent) {
      setMcLoadingCourses(true);
      getCoursesForStudent(mcSelectedStudent).then(courses => {
        setMcStudentCourses(courses);
        setMcLoadingCourses(false);
      });
    } else {
      setMcStudentCourses([]);
    }
  }, [mcSelectedStudent]);

  const handleAssignCourse = async () => {
    if (!mcSelectedStudent || !mcCourseName.trim()) return;
    setMcAssigning(true);
    try {
      await assignCourseToStudent(mcSelectedStudent, mcCourseName.trim(), mcSelectedFaculty);
      showToast(`Course "${mcCourseName.trim()}" assigned!`);
      setMcCourseName("");
      setMcSelectedFaculty("");
      // Refresh the course list
      const courses = await getCoursesForStudent(mcSelectedStudent);
      setMcStudentCourses(courses);
    } catch (err) {
      showToast("Failed to assign course: " + err.message, "error");
    } finally {
      setMcAssigning(false);
    }
  };

  // ── Tab 5: Manage Faculty ──────────────────────────
  const loadFacultyForManage = async () => {
    setMfLoadingFaculty(true);
    try {
      const faculty = await getAllFaculty();
      setMfFacultyList(faculty);
    } catch (err) {
      showToast("Failed to load faculty: " + err.message, "error");
    } finally {
      setMfLoadingFaculty(false);
    }
  };

  const handleSaveFacultyCourse = async () => {
    if (!mfEditingUid || !mfEditCourse.trim()) return;
    setMfSaving(true);
    try {
      await updateFacultyCourse(mfEditingUid, mfEditCourse.trim());
      // Update local state
      setMfFacultyList(prev =>
        prev.map(f => f.uid === mfEditingUid ? { ...f, course: mfEditCourse.trim() } : f)
      );
      setMfEditingUid(null);
      setMfEditCourse("");
      showToast("Faculty course updated!");
    } catch (err) {
      showToast("Failed to update: " + err.message, "error");
    } finally {
      setMfSaving(false);
    }
  };

  return (
    <div className="ad-root">

      {/* ── Toast ── */}
      {toast && (
        <div className={`ad-toast ${toast.type}`}>
          {toast.type === "success" ? "✅" : "❌"} {toast.msg}
        </div>
      )}

      {/* ── Top Navbar ── */}
      <header className="ad-navbar">
        <div className="ad-navbar-brand">
          <span className="ad-brand-icon">⚙️</span>
          <span className="ad-brand-name">StudentHub</span>
        </div>
        <div className="sd-navbar-right" ref={profileRef}>
          <div className="sd-avatar-wrap" onClick={() => setProfileOpen(!profileOpen)}>
            <div className="sd-avatar">{userProfile?.name?.[0]?.toUpperCase() || "A"}</div>
          </div>

          {profileOpen && (
            <div className="sd-profile-dropdown">
              <div className="sd-profile-header">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="sd-user-name">{userProfile?.name}</span>
                  <span className="fd-role-chip" style={{ fontSize: '0.6rem' }}>Admin</span>
                </div>
              </div>
              <button className="sd-logout-btn" onClick={logout}>Sign Out</button>
            </div>
          )}
        </div>
      </header>

      <div className="ad-body">
        {/* ── Sidebar ── */}
        <aside className="ad-sidebar">
          <nav className="ad-nav">
            {TABS.map((tab, i) => (
              <button
                key={tab}
                className={`ad-nav-item ${activeTab === i ? "active" : ""}`}
                onClick={() => setActiveTab(i)}
              >
                <span className="ad-nav-icon">{["➕", "📊", "👥", "📚", "🏢"][i]}</span>
                {tab}
              </button>
            ))}
          </nav>
        </aside>

        {/* ── Main ── */}
        <main className="ad-main">
          <header className="ad-header">
            <h1 className="ad-header-title">{TABS[activeTab]}</h1>
            <p className="ad-header-sub">
              {[
                "Create a pending user account and share the registration link.",
                "Monitor faculty submission loads and send notifications.",
                "View all registered users on the platform.",
                "Assign courses to existing students.",
                "Assign or edit courses for faculty members.",
              ][activeTab]}
            </p>
          </header>

          <div className="ad-content">

            {/* ── TAB 1: Add User ── */}
            {activeTab === 0 && (
              <div className="ad-card ad-card-narrow">
                <h2 className="ad-card-title">New User Registration</h2>

                <form onSubmit={handleAddUser} className="ad-form">
                  <div className="ad-field">
                    <label className="ad-label">Full Name</label>
                    <input
                      name="name"
                      type="text"
                      className="ad-input"
                      value={form.name}
                      onChange={handleFormChange}
                      required
                    />
                  </div>

                  <div className="ad-field">
                    <label className="ad-label">Email Address</label>
                    <input
                      name="email"
                      type="email"
                      className="ad-input"
                      value={form.email}
                      onChange={handleFormChange}
                      required
                    />
                  </div>

                  <div className="ad-field">
                    <label className="ad-label">Role</label>
                    <div className="ad-role-group">
                      {["student", "faculty"].map((r) => (
                        <label
                          key={r}
                          className={`ad-role-option ${form.role === r ? "selected" : ""}`}
                        >
                          <input
                            type="radio"
                            name="role"
                            value={r}
                            checked={form.role === r}
                            onChange={handleFormChange}
                          />
                          <span className="ad-role-icon">{r === "student" ? "🎓" : "🏛️"}</span>
                          <span className="ad-role-label">
                            {r.charAt(0).toUpperCase() + r.slice(1)}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Course field for faculty */}
                  {form.role === "faculty" && (
                    <div className="ad-field">
                      <label className="ad-label">Course</label>
                      <input
                        type="text"
                        className="ad-input"
                        placeholder="e.g. Data Structures"
                        value={facultyCourse}
                        onChange={(e) => setFacultyCourse(e.target.value)}
                        required
                      />
                      <span className="ad-hint">The course this faculty will teach.</span>
                    </div>
                  )}

                  {/* Courses field for students (optional) */}
                  {form.role === "student" && (
                    <div className="ad-field">
                      <label className="ad-label">Courses (Optional)</label>
                      <input
                        type="text"
                        className="ad-input"
                        placeholder="e.g. Data Structures, Web Tech, DBMS"
                        value={studentCourses}
                        onChange={(e) => setStudentCourses(e.target.value)}
                      />
                      <span className="ad-hint">Comma-separated. Can also be assigned later via Manage Courses.</span>
                    </div>
                  )}

                  <div className="ad-field">
                    <label className="ad-label">Temporary Password</label>
                    <input
                      name="tempPassword"
                      type="text"
                      className="ad-input ad-mono"
                      placeholder="Minimum 6 characters"
                      value={form.tempPassword}
                      onChange={handleFormChange}
                      required
                      minLength={6}
                    />
                    <span className="ad-hint">This password is shared with the user via the registration link.</span>
                  </div>

                  <button type="submit" className="ad-btn-primary" disabled={submitting}>
                    {submitting ? <span className="ad-spinner" /> : "➕ Create Pending User"}
                  </button>
                </form>

                {regLink && (
                  <div className="ad-link-card">
                    <p className="ad-link-label">📎 Share this registration link with the user:</p>
                    <div className="ad-link-box">
                      <code className="ad-link-text">{regLink}</code>
                      <button className="ad-btn-copy" onClick={handleCopyLink}>
                        {linkCopied ? "✅ Copied!" : "Copy"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 2: Faculty Workload ── */}
            {activeTab === 1 && (
              <div className="ad-card">
                <div className="ad-card-top">
                  <h2 className="ad-card-title">Faculty Submission Workload</h2>
                  <button className="ad-btn-refresh" onClick={loadWorkload}>
                    🔄 Refresh
                  </button>
                </div>

                {loadingWorkload ? (
                  <div className="ad-loading"><span className="ad-spinner large" /> Loading…</div>
                ) : workload.length === 0 ? (
                  <div className="ad-empty">No faculty found.</div>
                ) : (
                  <div className="ad-table-wrap">
                    <table className="ad-table">
                      <thead>
                        <tr>
                          <th>Faculty Name</th>
                          <th>Total Submissions</th>
                          <th>Pending</th>
                          <th>Workload</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workload.map((f) => {
                          const pct = Math.min(100, Math.round((f.pendingCount / 20) * 100));
                          const barColor = f.pendingCount >= 10
                            ? "#ef4444"
                            : f.pendingCount >= 5
                              ? "#f59e0b"
                              : "#10b981";

                          return (
                            <tr key={f.uid} className="ad-tr">
                              <td className="ad-td">
                                <div className="ad-faculty-cell">
                                  <div className="ad-faculty-avatar">
                                    {f.name?.[0]?.toUpperCase()}
                                  </div>
                                  <span className="ad-faculty-name">{f.name}</span>
                                </div>
                              </td>
                              <td className="ad-td ad-center">{f.totalCount}</td>
                              <td className="ad-td ad-center">
                                <span
                                  className="ad-pending-badge"
                                  style={{
                                    color: barColor,
                                    background: `${barColor}18`,
                                    border: `1px solid ${barColor}40`,
                                  }}
                                >
                                  {f.pendingCount}
                                </span>
                              </td>
                              <td className="ad-td" style={{ minWidth: "140px" }}>
                                <div className="ad-progress-wrap">
                                  <div className="ad-progress-bar">
                                    <div
                                      className="ad-progress-fill"
                                      style={{ width: `${pct}%`, background: barColor }}
                                    />
                                  </div>
                                  <span className="ad-progress-pct">{pct}%</span>
                                </div>
                              </td>
                              <td className="ad-td">
                                {f.pendingCount >= 10 ? (
                                  <button
                                    className="ad-btn-notify"
                                    onClick={() => handleNotify(f)}
                                    disabled={notifying[f.uid] || notifyRL.blocked}
                                    title={notifyRL.blocked ? `Notify limit reached — resets in ${notifyRL.resetsIn}` : undefined}
                                  >
                                    {notifying[f.uid]
                                      ? <span className="ad-spinner" />
                                      : notifyRL.blocked
                                        ? `🚫 Limit (${notifyRL.resetsIn})`
                                        : `🔔 Notify (${notifyRL.remaining} left)`}
                                  </button>
                                ) : (
                                  <span className="ad-no-action">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 3: All Users ── */}
            {activeTab === 2 && (
              <div className="ad-card">
                <div className="ad-card-top">
                  <h2 className="ad-card-title">Registered Users</h2>
                  <span className="ad-user-count">{allUsers.length} total</span>
                </div>

                <div style={{ display: "flex", gap: "10px", marginBottom: "20px" }}>
                  {["all", "admin", "faculty", "student"].map((filterOpt) => (
                    <button
                      key={filterOpt}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "20px",
                        border: "1px solid #e5e7eb",
                        background: userFilter === filterOpt ? "#eef2ff" : "white",
                        color: userFilter === filterOpt ? "#4f46e5" : "#64748b",
                        fontWeight: userFilter === filterOpt ? "600" : "400",
                        cursor: "pointer",
                        textTransform: "capitalize",
                        transition: "all 0.2s"
                      }}
                      onClick={() => setUserFilter(filterOpt)}
                    >
                      {filterOpt}
                    </button>
                  ))}
                </div>

                {loadingUsers ? (
                  <div className="ad-loading"><span className="ad-spinner large" /> Loading…</div>
                ) : allUsers.length === 0 ? (
                  <div className="ad-empty">No users found.</div>
                ) : (
                  <div className="ad-table-wrap">
                    <table className="ad-table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Email</th>
                          <th>Role</th>
                          <th>Joined</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allUsers
                          .filter((u) => userFilter === "all" || u.role === userFilter)
                          .map((u) => {
                            const roleStyle = ROLE_COLORS[u.role] ?? ROLE_COLORS.student;
                            return (
                              <tr key={u.uid} className="ad-tr">
                                <td className="ad-td">
                                  <div className="ad-faculty-cell">
                                    <div
                                      className="ad-faculty-avatar"
                                      style={{ background: `linear-gradient(135deg, ${roleStyle.color}88, #6366f1)` }}
                                    >
                                      {u.name?.[0]?.toUpperCase()}
                                    </div>
                                    <span className="ad-faculty-name">{u.name}</span>
                                  </div>
                                </td>
                                <td className="ad-td ad-email">{u.email}</td>
                                <td className="ad-td">
                                  <span
                                    className="ad-role-badge"
                                    style={{
                                      background: roleStyle.bg,
                                      color: roleStyle.color,
                                      border: `1px solid ${roleStyle.border}`,
                                    }}
                                  >
                                    {u.role}
                                  </span>
                                </td>
                                <td className="ad-td ad-date">{formatDate(u.createdAt)}</td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 4: Manage Courses ── */}
            {activeTab === 3 && (
              <div className="ad-card">
                <h2 className="ad-card-title">Assign Courses to Students</h2>

                <div className="ad-form" style={{ marginTop: "24px" }}>
                  <div className="ad-field">
                    <label className="ad-label">Select Student</label>
                    <select
                      className="ad-input"
                      value={mcSelectedStudent}
                      onChange={e => setMcSelectedStudent(e.target.value)}
                    >
                      <option value="">— Select a Student —</option>
                      {mcStudents.map(s => (
                        <option key={s.uid} value={s.uid}>{s.name} ({s.email})</option>
                      ))}
                    </select>
                  </div>

                  {mcSelectedStudent && (
                    <>
                      <div className="ad-field">
                        <label className="ad-label">Course Name</label>
                        <input
                          type="text"
                          className="ad-input"
                          placeholder="e.g. Data Structures"
                          value={mcCourseName}
                          onChange={e => setMcCourseName(e.target.value)}
                        />
                      </div>

                      <div className="ad-field">
                        <label className="ad-label">Faculty (optional)</label>
                        <select
                          className="ad-input"
                          value={mcSelectedFaculty}
                          onChange={e => setMcSelectedFaculty(e.target.value)}
                        >
                          <option value="">— No Faculty —</option>
                          {mcFacultyList.map(f => (
                            <option key={f.uid} value={f.uid}>
                              {f.name}{f.course ? ` (${f.course})` : ""}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        className="ad-btn-primary"
                        onClick={handleAssignCourse}
                        disabled={mcAssigning || !mcCourseName.trim()}
                        style={{ alignSelf: "flex-start" }}
                      >
                        {mcAssigning ? <span className="ad-spinner" /> : "📚 Assign Course"}
                      </button>

                      {/* Courses assigned to this student */}
                      <div style={{ marginTop: "24px" }}>
                        <h3 className="ad-label" style={{ fontSize: "1rem", marginBottom: "12px" }}>
                          Courses Assigned to {mcStudents.find(s => s.uid === mcSelectedStudent)?.name || "Student"}
                        </h3>
                        {mcLoadingCourses ? (
                          <div className="ad-loading"><span className="ad-spinner large" /> Loading…</div>
                        ) : mcStudentCourses.length === 0 ? (
                          <div className="ad-empty" style={{ padding: "24px 0" }}>No courses assigned yet.</div>
                        ) : (
                          <div className="ad-table-wrap">
                            <table className="ad-table">
                              <thead>
                                <tr>
                                  <th>Course Name</th>
                                  <th>Faculty</th>
                                  <th>Assigned</th>
                                </tr>
                              </thead>
                              <tbody>
                                {mcStudentCourses.map(c => (
                                  <tr key={c.id} className="ad-tr">
                                    <td className="ad-td">{c.courseName}</td>
                                    <td className="ad-td">
                                      {c.facultyId
                                        ? mcFacultyList.find(f => f.uid === c.facultyId)?.name || c.facultyId
                                        : "—"}
                                    </td>
                                    <td className="ad-td ad-date">{formatDate(c.assignedAt)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ── TAB 5: Manage Faculty ── */}
            {activeTab === 4 && (
              <div className="ad-card">
                <div className="ad-card-top">
                  <h2 className="ad-card-title">Faculty Course Assignments</h2>
                  <button className="ad-btn-refresh" onClick={loadFacultyForManage}>
                    🔄 Refresh
                  </button>
                </div>

                {mfLoadingFaculty ? (
                  <div className="ad-loading"><span className="ad-spinner large" /> Loading…</div>
                ) : mfFacultyList.length === 0 ? (
                  <div className="ad-empty">No faculty found.</div>
                ) : (
                  <div className="ad-table-wrap">
                    <table className="ad-table">
                      <thead>
                        <tr>
                          <th>Faculty Name</th>
                          <th>Email</th>
                          <th>Current Course</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mfFacultyList.map(f => {
                          const isEditing = mfEditingUid === f.uid;
                          return (
                            <tr key={f.uid} className="ad-tr">
                              <td className="ad-td">
                                <div className="ad-faculty-cell">
                                  <div className="ad-faculty-avatar">{f.name?.[0]?.toUpperCase()}</div>
                                  <span className="ad-faculty-name">{f.name}</span>
                                </div>
                              </td>
                              <td className="ad-td ad-email">{f.email}</td>
                              <td className="ad-td">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    className="ad-input"
                                    style={{ padding: "8px 12px", maxWidth: "250px" }}
                                    value={mfEditCourse}
                                    onChange={e => setMfEditCourse(e.target.value)}
                                    placeholder="e.g. Data Structures"
                                  />
                                ) : (
                                  <span style={{ fontWeight: 600 }}>
                                    {f.course || <em style={{ color: "var(--text-tertiary)" }}>Not assigned</em>}
                                  </span>
                                )}
                              </td>
                              <td className="ad-td">
                                {isEditing ? (
                                  <div style={{ display: "flex", gap: "8px" }}>
                                    <button
                                      className="ad-btn-primary"
                                      style={{ padding: "8px 16px", fontSize: "0.85rem" }}
                                      onClick={handleSaveFacultyCourse}
                                      disabled={mfSaving || !mfEditCourse.trim()}
                                    >
                                      {mfSaving ? <span className="ad-spinner" /> : "💾 Save"}
                                    </button>
                                    <button
                                      className="ad-btn-refresh"
                                      style={{ padding: "8px 16px" }}
                                      onClick={() => { setMfEditingUid(null); setMfEditCourse(""); }}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    className="ad-btn-refresh"
                                    style={{ padding: "8px 16px" }}
                                    onClick={() => { setMfEditingUid(f.uid); setMfEditCourse(f.course || ""); }}
                                  >
                                    ✏️ {f.course ? "Edit" : "Assign"}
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
              </div>
            )}

          </div>
        </main>
      </div>
    </div>
  );
}
