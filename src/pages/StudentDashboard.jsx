import { useEffect, useState, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { logout } from "../firebase/auth";
import {
  getAllFaculty,
  createSubmission,
  getSubmissionsByStudent,
  getCoursesForStudent
} from "../firebase/firestoreService";
import { uploadFile, getStudentFiles } from "../firebase/rtdbService";
import { generateResume } from "../services/resumeService";
import { useRateLimit } from "../hooks/useRateLimit";
import { serverTimestamp, collection, query, where, getDocs, doc, updateDoc } from "firebase/firestore";
import { db } from "../firebase/config";
import "./StudentDashboard.css";

const TABS = ["Upload & Submit", "My Submissions", "Marks & Grades", "Resume Generator", "Profile"];

const UPLOAD_LIMIT = 7;      // max uploads per hour
const RESUME_LIMIT = 5;      // max AI resume generations per hour

const STATUS_COLORS = {
  pending: { bg: "#f59e0b", label: "Pending" },
  verified: { bg: "#10b981", label: "Verified" },
  rejected: { bg: "#ef4444", label: "Rejected" },
};

export default function StudentDashboard() {
  const { currentUser, userProfile } = useAuth();
  const [activeTab, setActiveTab] = useState(0);

  // ── Rate limiters ────────────────────────────────
  const uploadRL = useRateLimit("uploads", UPLOAD_LIMIT);
  const resumeRL = useRateLimit("resumeGen", RESUME_LIMIT);

  // ── Topbar State ────────────────────────────────
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  // ── Tab 1 state ─────────────────────────────────
  const [file, setFile] = useState(null);
  const [fileSizeError, setFileSizeError] = useState("");
  const [faculty, setFaculty] = useState([]);
  const [selectedFaculty, setSelectedFaculty] = useState("");
  const [category, setCategory] = useState("Certificates");
  const [studentComment, setStudentComment] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploadError, setUploadError] = useState("");

  // ── Tab 2 state ─────────────────────────────────
  const [submissions, setSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [submissionsError, setSubmissionsError] = useState("");
  const [facultyMap, setFacultyMap] = useState({});

  // ── Tab 3 state ─────────────────────────────────
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [resumeText, setResumeText] = useState("");
  const [generatingResume, setGeneratingResume] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  // ── Tab 3 (Marks & Grades) state ──────────────
  const [studentCoursesList, setStudentCoursesList] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(false);

  // ── Tab 5 (Profile) state ───────────────────────
  const [editName, setEditName] = useState("");
  const [editInstitute, setEditInstitute] = useState("");
  const [editCgpa, setEditCgpa] = useState("");
  const [editGithub, setEditGithub] = useState("");
  const [editLinkedin, setEditLinkedin] = useState("");
  const [editSkills, setEditSkills] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editBranch, setEditBranch] = useState("");
  const [editProjects, setEditProjects] = useState([]);
  const [updatingProfile, setUpdatingProfile] = useState(false);

  // ── Tab 4 (Resume Category Filter) ──────────────
  const [resumeCategory, setResumeCategory] = useState("All");

  // Load faculty on mount
  useEffect(() => {
    getAllFaculty().then((list) => {
      setFaculty(list);
      const map = {};
      list.forEach(f => { map[f.uid] = f.name; });
      setFacultyMap(map);
    });
  }, []);

  // Sync profile state when userProfile loads
  useEffect(() => {
    if (userProfile) {
      setEditName(userProfile.name || "");
      setEditInstitute(userProfile.institute || "");
      setEditCgpa(userProfile.cgpa || "");
      setEditGithub(userProfile.github || "");
      setEditLinkedin(userProfile.linkedin || "");
      setEditSkills(userProfile.skills || "");
      setEditPhone(userProfile.phone || "");
      setEditBranch(userProfile.branch || "");

      if (userProfile.projects && Array.isArray(userProfile.projects)) {
        setEditProjects(userProfile.projects);
      } else if (userProfile.projectName) {
        setEditProjects([{ name: userProfile.projectName, description: userProfile.projectDescription || "" }]);
      } else {
        setEditProjects([]);
      }
    }
  }, [userProfile]);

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

  // Load submissions when Tab 2 or 3 active
  useEffect(() => {
    if ((activeTab === 1 || activeTab === 3) && currentUser) {
      setLoadingSubmissions(true);
      setSubmissionsError("");

      const fetchSubmissionsLocal = async () => {
        try {
          const q = query(collection(db, "submissions"), where("studentId", "==", currentUser.uid));
          const snap = await getDocs(q);
          const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

          data.sort((a, b) => {
            const timeA = a.submittedAt?.toMillis ? a.submittedAt.toMillis() : 0;
            const timeB = b.submittedAt?.toMillis ? b.submittedAt.toMillis() : 0;
            return timeB - timeA;
          });

          setSubmissions(data);
        } catch (err) {
          console.error("Failed to fetch submissions:", err);
          setSubmissionsError("Failed to load submissions: " + err.message);
        } finally {
          setLoadingSubmissions(false);
        }
      };

      fetchSubmissionsLocal();
    }
  }, [activeTab, currentUser]);

  // Load courses when Marks & Grades tab is active
  useEffect(() => {
    if (activeTab === 2 && currentUser) {
      setLoadingCourses(true);
      getCoursesForStudent(currentUser.uid)
        .then(setStudentCoursesList)
        .catch(err => console.error("Failed to load courses:", err))
        .finally(() => setLoadingCourses(false));
    }
  }, [activeTab, currentUser]);

  // (studentFiles now shares state with submissions from Firestore)

  // ── Tab 1 handlers ──────────────────────────────
  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (!selected) return;
    setUploadResult(null);
    setUploadError("");
    if (selected.size > 716800) {
      setFileSizeError("File exceeds 700KB limit. Please compress the file and try again.");
      setFile(null);
    } else {
      setFileSizeError("");
      setFile(selected);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file || !selectedFaculty) return;

    // Rate limit check
    const allowed = await uploadRL.consume();
    if (!allowed) {
      setUploadError(`Upload limit reached (${UPLOAD_LIMIT}/hr). Resets in ${uploadRL.resetsIn}.`);
      return;
    }

    setUploading(true);
    setUploadError("");
    setUploadResult(null);

    try {
      const submissionId = crypto.randomUUID();
      const { sha256Hash, fileName, fileType, rtdbPath } = await uploadFile(
        file, currentUser.uid, submissionId, category
      );
      await createSubmission({
        studentId: currentUser.uid,
        facultyId: selectedFaculty,
        fileName,
        fileType,
        sha256Hash,
        rtdbPath,
        category,
        studentComment,
      });
      setUploadResult({ sha256Hash, fileName });
      setFile(null);
      setSelectedFaculty("");
      setCategory("Certificates");
      setStudentComment("");
      e.target.reset();
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  // ── Tab 3 handlers ──────────────────────────────
  const toggleFileSelection = (submissionId) => {
    setSelectedFiles(prev =>
      prev.includes(submissionId)
        ? prev.filter(id => id !== submissionId)
        : [...prev, submissionId]
    );
  };

  const handleGenerateResume = async () => {
    const chosen = submissions.filter(f => selectedFiles.includes(f.id));
    if (!chosen.length) return;

    // Rate limit check
    const allowed = await resumeRL.consume();
    if (!allowed) {
      setResumeText(`⚠️ Resume generation limit reached (${RESUME_LIMIT}/hr). Resets in ${resumeRL.resetsIn}.`);
      return;
    }

    setGeneratingResume(true);
    setResumeText("");
    try {
      const result = await generateResume(chosen, userProfile || {});
      setResumeText(result);
    } catch (err) {
      setResumeText("Error generating resume: " + err.message);
    } finally {
      setGeneratingResume(false);
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(resumeText);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  const handleDownloadTex = () => {
    const blob = new Blob([resumeText], { type: "application/x-latex" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${userProfile?.name?.replace(/\s+/g, "_") || "resume"}_resume.tex`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Tab 4 handlers ──────────────────────────────
  const handleAddProject = () => {
    setEditProjects([...editProjects, { name: "", description: "" }]);
  };

  const handleRemoveProject = (index) => {
    setEditProjects(editProjects.filter((_, i) => i !== index));
  };

  const handleProjectChange = (index, field, value) => {
    const newProjects = [...editProjects];
    newProjects[index][field] = value;
    setEditProjects(newProjects);
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setUpdatingProfile(true);
    try {
      const userRef = doc(db, "users", currentUser.uid);
      await updateDoc(userRef, {
        name: editName,
        institute: editInstitute,
        cgpa: editCgpa,
        github: editGithub,
        linkedin: editLinkedin,
        skills: editSkills,
        phone: editPhone,
        branch: editBranch,
        projects: editProjects
      });
      alert("Profile updated successfully!");
    } catch (err) {
      alert("Failed to update profile: " + err.message);
    } finally {
      setUpdatingProfile(false);
    }
  };

  const formatDate = (ts) => {
    if (!ts) return "—";
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  return (
    <div className="sd-root">
      {/* ── Top Navbar ── */}
      <header className="sd-navbar">
        <div className="sd-navbar-brand">
          <span className="sd-brand-icon">🎓</span>
          <span className="sd-brand-name">StudentHub</span>
        </div>
        <div className="sd-navbar-right" ref={profileRef}>
          <div className="sd-avatar-wrap" onClick={() => setProfileOpen(!profileOpen)}>
            <div className="sd-avatar">{userProfile?.name?.[0]?.toUpperCase() || "S"}</div>
          </div>

          {profileOpen && (
            <div className="sd-profile-dropdown">
              <div className="sd-profile-header">
                <span className="sd-user-name">{userProfile?.name}</span>
                <span className="sd-user-role">Student</span>
              </div>
              <button className="sd-logout-btn" onClick={logout}>Sign Out</button>
            </div>
          )}
        </div>
      </header>

      <div className="sd-body">
        {/* ── Sidebar ── */}
        <aside className="sd-sidebar">
          <nav className="sd-nav">
            {TABS.map((tab, i) => (
              <button
                key={tab}
                className={`sd-nav-item ${activeTab === i ? "active" : ""}`}
                onClick={() => setActiveTab(i)}
              >
                <span className="sd-nav-icon">{["📤", "📋", "📊", "✨", "⚙️"][i]}</span>
                {tab}
              </button>
            ))}
          </nav>
        </aside>

        {/* ── Main Content ── */}
        <main className="sd-main">
          <header className="sd-header">
            <div>
              <h1 className="sd-header-title">{TABS[activeTab]}</h1>
              <p className="sd-header-sub">
                {[
                  "Submit your academic documents to faculty.",
                  "Track the status of all your submissions.",
                  "View your course marks and grades.",
                  "Generate a professional resume from your uploaded files.",
                  "Manage your personal and academic information."
                ][activeTab]}
              </p>
            </div>
          </header>

          <div className="sd-content">

            {/* ── TAB 1: Upload & Submit ── */}
            {activeTab === 0 && (
              <form className="sd-card" onSubmit={handleSubmit}>
                <h2 className="sd-card-title">Submit a Document</h2>

                <div className="sd-field">
                  <label className="sd-label">Select File</label>
                  <div className="sd-file-drop">
                    <input
                      id="file-input"
                      type="file"
                      className="sd-file-input"
                      onChange={handleFileChange}
                      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                    />
                    <label htmlFor="file-input" className="sd-file-label">
                      <span className="sd-file-icon">📁</span>
                      <span>{file ? file.name : "Click to choose or drag a file"}</span>
                      {file && <span className="sd-file-size">({(file.size / 1024).toFixed(1)} KB)</span>}
                    </label>
                  </div>
                  {fileSizeError && <p className="sd-error">{fileSizeError}</p>}
                </div>

                <div className="sd-field">
                  <label className="sd-label">Send To (Faculty)</label>
                  <select
                    className="sd-select"
                    value={selectedFaculty}
                    onChange={e => setSelectedFaculty(e.target.value)}
                    required
                  >
                    <option value="">— Select Faculty —</option>
                    {faculty.map(f => (
                      <option key={f.uid} value={f.uid}>{f.name}</option>
                    ))}
                  </select>
                </div>
                <div className="sd-field">
                  <label className="sd-label">Category</label>
                  <select
                    className="sd-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="Certificates">Certificates</option>
                    <option value="Hackathons">Hackathons</option>
                  </select>
                </div>

                <div className="sd-field">
                  <label className="sd-label">Comments</label>
                  <textarea
                    className="sd-comments-textarea"
                    placeholder="Add any notes about this file..."
                    value={studentComment}
                    onChange={(e) => setStudentComment(e.target.value)}
                    rows={3}
                  />
                </div>
                <button
                  type="submit"
                  className="sd-btn-primary"
                  disabled={!file || !selectedFaculty || uploading || !!fileSizeError || uploadRL.blocked}
                >
                  {uploading
                    ? <span className="sd-spinner" />
                    : uploadRL.blocked
                      ? `🚫 Upload limit reached — resets in ${uploadRL.resetsIn}`
                      : `📤 Submit Document (${uploadRL.remaining} left)`
                  }
                </button>

                {uploadError && <div className="sd-alert error">{uploadError}</div>}

                {uploadResult && (
                  <div className="sd-alert success">
                    <p>✅ <strong>{uploadResult.fileName}</strong> submitted successfully!</p>
                    <div className="sd-hash-box">
                      <span className="sd-hash-label">File Integrity Hash (SHA-256)</span>
                      <code className="sd-hash">{uploadResult.sha256Hash}</code>
                    </div>
                  </div>
                )}
              </form>
            )}

            {/* ── TAB 2: My Submissions ── */}
            {activeTab === 1 && (
              <div className="sd-card">
                <h2 className="sd-card-title">My Submissions</h2>
                {loadingSubmissions ? (
                  <div className="sd-loading"><span className="sd-spinner large" /> Loading…</div>
                ) : submissionsError ? (
                  <div className="sd-alert error">{submissionsError}</div>
                ) : submissions.length === 0 ? (
                  <div className="sd-empty">No submissions yet. Go to "Upload &amp; Submit" to get started.</div>
                ) : (
                  <div className="sd-table-wrap">
                    <table className="sd-table">
                      <thead>
                        <tr>
                          <th>File Name</th>
                          <th>Sent To</th>
                          <th>Date</th>
                          <th>Category</th>
                          <th>Status</th>
                          <th>Comment</th>
                        </tr>
                      </thead>
                      <tbody>
                        {submissions.map(sub => {
                          const statusInfo = STATUS_COLORS[sub.status] || STATUS_COLORS.pending;
                          return (
                            <tr key={sub.id}>
                              <td className="sd-td-file">{sub.fileName}</td>
                              <td>{facultyMap[sub.facultyId] || sub.facultyId}</td>
                              <td>{formatDate(sub.submittedAt)}</td>
                              <td>{sub.category}</td>
                              <td>
                                <span
                                  className="sd-badge"
                                  style={{ background: statusInfo.bg }}
                                >
                                  {statusInfo.label}
                                </span>
                              </td>
                              <td>
                                {sub.status === "rejected" && sub.facultyComment
                                  ? <span className="sd-comment">{sub.facultyComment}</span>
                                  : "—"}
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

            {/* ── TAB 3: Marks & Grades ── */}
            {activeTab === 2 && (
              <div className="sd-card">
                <h2 className="sd-card-title">My Marks & Grades</h2>
                <p className="sd-card-desc">View marks assigned by your course faculty.</p>

                {loadingCourses ? (
                  <div className="sd-loading"><span className="sd-spinner large" /> Loading…</div>
                ) : studentCoursesList.length === 0 ? (
                  <div className="sd-empty">No courses assigned yet. Contact your admin.</div>
                ) : (
                  <div className="sd-table-wrap">
                    <table className="sd-table">
                      <thead>
                        <tr>
                          <th>Course Name</th>
                          <th>Assignment</th>
                          <th>Quiz</th>
                          <th>Internal</th>
                          <th>Sessional</th>
                          <th>Final Grade</th>
                        </tr>
                      </thead>
                      <tbody>
                        {studentCoursesList.map(c => (
                          <tr key={c.id}>
                            <td className="sd-td-file">{c.courseName}</td>
                            <td>{c.assignmentMarks || "—"}</td>
                            <td>{c.quizMarks || "—"}</td>
                            <td>{c.internalMarks || "—"}</td>
                            <td>{c.sessionalMarks || "—"}</td>
                            <td>
                              <span className={`sd-badge ${c.finalGrade ? "sd-grade-badge" : ""}`}
                                style={{ background: c.finalGrade ? "#10b981" : "#94a3b8" }}>
                                {c.finalGrade || "—"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 4: Resume Generator ── */}
            {activeTab === 3 && (
              <div className="sd-card">
                <h2 className="sd-card-title">AI Resume Generator</h2>
                <p className="sd-card-desc">Select files to include in your resume, then click Generate.</p>

                <div className="sd-field" style={{ marginTop: "15px", maxWidth: "300px" }}>
                  <label className="sd-label">Filter by Category</label>
                  <select
                    className="sd-select"
                    value={resumeCategory}
                    onChange={e => setResumeCategory(e.target.value)}
                  >
                    <option value="All">All Categories</option>
                    <option value="Certificates">Certificates</option>
                    <option value="Hackathons">Hackathons</option>
                  </select>
                </div>

                {submissions.filter(f => f.status === "verified").length === 0 ? (
                  <div className="sd-empty">No verified files found. Only faculty-verified submissions can be used.</div>
                ) : (
                  <div className="sd-file-checklist">
                    {submissions
                      .filter(f => f.status === "verified")
                      .filter(f => resumeCategory === "All" || f.category === resumeCategory)
                      .map(f => (
                        <label key={f.id} className="sd-check-item">
                          <input
                            type="checkbox"
                            checked={selectedFiles.includes(f.id)}
                            onChange={() => toggleFileSelection(f.id)}
                          />
                          <span className="sd-check-name">{f.fileName}</span>
                          <span className="sd-check-type">{f.category}</span>
                        </label>
                      ))}
                  </div>
                )}

                <button
                  className="sd-btn-primary"
                  onClick={handleGenerateResume}
                  disabled={selectedFiles.length === 0 || generatingResume || resumeRL.blocked}
                >
                  {generatingResume
                    ? <><span className="sd-spinner" /> Generating…</>
                    : resumeRL.blocked
                      ? `🚫 AI limit reached — resets in ${resumeRL.resetsIn}`
                      : `✨ Generate Resume (${resumeRL.remaining} left)`
                  }
                </button>

                {resumeText && (
                  <div className="sd-resume-output">
                    <div className="sd-resume-actions" style={{ padding: "15px 0px" }}>
                      <button className="sd-btn-secondary" onClick={handleCopy}>
                        {copySuccess ? "✅ Copied!" : "📋 Copy to Clipboard"}
                      </button>
                      <button className="sd-btn-secondary" onClick={handleDownloadTex} >
                        ⬇️ Download as .tex
                      </button>
                    </div>
                    <textarea
                      className="sd-resume-textarea"
                      readOnly
                      value={resumeText}
                      rows={20}
                      style={{
                        display: "flex",
                        width: "750px",
                        borderRadius: "var(--radius-md)",
                        padding: 10
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 5: Profile ── */}
            {activeTab === 4 && (
              <form className="sd-card" onSubmit={handleUpdateProfile}>
                <h2 className="sd-card-title">Profile Settings</h2>
                <p className="sd-card-desc">Update your personal and academic information.</p>

                <div className="sd-field">
                  <label className="sd-label">Email</label>
                  <input
                    type="email"
                    className="sd-comments-textarea"
                    value={currentUser?.email || ""}
                    disabled
                    style={{ opacity: 0.6, cursor: "not-allowed" }}
                  />
                  {/* <span style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: "4px" }}>Email cannot be changed as it is used</span> */}
                </div>

                <div className="sd-field">
                  <label className="sd-label">Full Name</label>
                  <input
                    type="text"
                    className="sd-comments-textarea"
                    placeholder="Enter your name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </div>

                <div className="sd-field">
                  <label className="sd-label">Phone Number</label>
                  <input
                    type="tel"
                    className="sd-comments-textarea"
                    placeholder="e.g. +91 9876543210"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                  />
                </div>

                <div className="sd-field">
                  <label className="sd-label">Institute Name</label>
                  <input
                    type="text"
                    className="sd-comments-textarea"
                    placeholder="Enter your institute"
                    value={editInstitute}
                    onChange={(e) => setEditInstitute(e.target.value)}
                    required
                  />
                </div>

                <div className="sd-field">
                  <label className="sd-label">Branch</label>
                  <input
                    type="text"
                    className="sd-comments-textarea"
                    placeholder="e.g. Information Technology"
                    value={editBranch}
                    onChange={(e) => setEditBranch(e.target.value)}
                  />
                </div>

                <div className="sd-field">
                  <label className="sd-label">Current CGPA</label>
                  <input
                    type="number"
                    step="0.01"
                    className="sd-comments-textarea"
                    placeholder="e.g. 9.0"
                    value={editCgpa}
                    onChange={(e) => setEditCgpa(e.target.value)}
                    required
                  />
                </div>

                <div className="sd-field">
                  <label className="sd-label">GitHub URL</label>
                  <input
                    type="url"
                    className="sd-comments-textarea"
                    placeholder="https://github.com/username"
                    value={editGithub}
                    onChange={(e) => setEditGithub(e.target.value)}
                  />
                </div>

                <div className="sd-field">
                  <label className="sd-label">LinkedIn URL</label>
                  <input
                    type="url"
                    className="sd-comments-textarea"
                    placeholder="https://linkedin.com/in/username"
                    value={editLinkedin}
                    onChange={(e) => setEditLinkedin(e.target.value)}
                  />
                </div>

                <div className="sd-field">
                  <label className="sd-label">Skills</label>
                  <textarea
                    className="sd-comments-textarea"
                    placeholder="e.g. JavaScript, React, Python, Data Analysis..."
                    value={editSkills}
                    onChange={(e) => setEditSkills(e.target.value)}
                    rows={2}
                  />
                </div>

                <div className="sd-field">
                  <h3 className="sd-label" style={{ fontSize: "1.1rem", marginBottom: "10px", marginTop: "15px" }}>Projects</h3>
                  {editProjects.map((proj, idx) => (
                    <div key={idx} style={{ marginBottom: "15px", padding: "10px", border: "1px solid #e5e7eb", borderRadius: "6px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                        <label className="sd-label" style={{ margin: 0 }}>Project {idx + 1}</label>
                        <button type="button" onClick={() => handleRemoveProject(idx)} style={{ color: "#ef4444", background: "none", border: "none", cursor: "pointer", fontSize: "0.85rem" }}>
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        className="sd-comments-textarea"
                        placeholder="Project Name"
                        value={proj.name}
                        onChange={(e) => handleProjectChange(idx, "name", e.target.value)}
                        style={{ marginBottom: "10px" }}
                        required
                      />
                      <textarea
                        className="sd-comments-textarea"
                        placeholder="Briefly describe what you built..."
                        value={proj.description}
                        onChange={(e) => handleProjectChange(idx, "description", e.target.value)}
                        rows={2}
                      />
                    </div>
                  ))}
                  <button type="button" onClick={handleAddProject} className="sd-btn-secondary" style={{ width: "100%", padding: "8px" }}>
                    + Add New Project
                  </button>
                </div>

                <button
                  type="submit"
                  className="sd-btn-primary"
                  disabled={updatingProfile}
                >
                  {updatingProfile ? <span className="sd-spinner" /> : "💾 Save Profile Changes"}
                </button>
              </form>
            )}

          </div>
        </main>
      </div>
    </div>
  );
}