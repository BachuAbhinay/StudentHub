import {
  collection,
  addDoc,
  getDocs,
  getDoc,
  doc,
  query,
  where,
  orderBy,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  onSnapshot
} from "firebase/firestore";
import { db } from "./config";

// =======================
// Submissions
// =======================

export const createSubmission = async (data) => {
  const payload = {
    ...data,
    status: "pending",
    submittedAt: serverTimestamp(),
    facultyComment: null,
    category: data.category || "Certificates",
    studentComment: data.studentComment || ""
  };
  return await addDoc(collection(db, "submissions"), payload);
};

export const getSubmissionsByStudent = async (studentId) => {
  const q = query(
    collection(db, "submissions"),
    where("studentId", "==", studentId),
    orderBy("submittedAt", "desc")
  );
  const snap = await getDocs(q);
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

export const getSubmissionsByFaculty = async (facultyId, category = "All") => {
  let q = query(
    collection(db, "submissions"),
    where("facultyId", "==", facultyId)
  );

  if (category !== "All") {
    q = query(q, where("category", "==", category));
  }

  const snap = await getDocs(q);
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

export const verifySubmission = async (submissionId) => {
  const ref = doc(db, "submissions", submissionId);
  return await updateDoc(ref, {
    status: "verified"
  });
};

export const rejectSubmission = async (submissionId, comment) => {
  const ref = doc(db, "submissions", submissionId);
  return await updateDoc(ref, {
    status: "rejected",
    facultyComment: comment
  });
};

// =======================
// Users
// =======================

export const getAllFaculty = async () => {
  const q = query(collection(db, "users"), where("role", "==", "faculty"));
  const snap = await getDocs(q);
  return snap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
};

export const getAllUsers = async () => {
  const snap = await getDocs(collection(db, "users"));
  return snap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
};

export const getUserById = async (uid) => {
  const snap = await getDoc(doc(db, "users", uid));
  if (snap.exists()) {
    return { uid: snap.id, ...snap.data() };
  }
  return null;
};

export const updateFacultyCourse = async (facultyUid, course) => {
  const ref = doc(db, "users", facultyUid);
  return await updateDoc(ref, { course });
};

// =======================
// Pending Users
// =======================

export const createPendingUser = async ({ name, email, role, tempPassword, courses, course }) => {
  const data = { name, email, role, tempPassword };
  // For students: optional array of course names
  if (role === "student" && courses && courses.length > 0) {
    data.courses = courses;
  }
  // For faculty: single course string
  if (role === "faculty" && course) {
    data.course = course;
  }
  return await addDoc(collection(db, "pendingUsers"), data);
};

export const getPendingUserByEmail = async (email) => {
  const q = query(collection(db, "pendingUsers"), where("email", "==", email));
  const snap = await getDocs(q);
  if (!snap.empty) {
    const docSnap = snap.docs[0];
    return { id: docSnap.id, ...docSnap.data() };
  }
  return null;
};

export const deletePendingUser = async (docId) => {
  return await deleteDoc(doc(db, "pendingUsers", docId));
};

// =======================
// Notifications
// =======================

export const createNotification = async (facultyId, message) => {
  return await addDoc(collection(db, "notifications"), {
    targetUserId: facultyId,
    message,
    read: false,
    createdAt: serverTimestamp()
  });
};

export const markNotificationRead = async (notifId) => {
  const ref = doc(db, "notifications", notifId);
  return await updateDoc(ref, {
    read: true
  });
};

export const subscribeToNotifications = (facultyId, callback) => {
  const q = query(
    collection(db, "notifications"),
    where("targetUserId", "==", facultyId),
    where("read", "==", false)
  );

  const unsubscribe = onSnapshot(q, (snapshot) => {
    const notifications = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    callback(notifications);
  });

  return unsubscribe;
};

// =======================
// Courses
// =======================

export const getAllStudents = async () => {
  const q = query(collection(db, "users"), where("role", "==", "student"));
  const snap = await getDocs(q);
  return snap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
};

export const assignCourseToStudent = async (studentId, courseName, facultyId = "") => {
  return await addDoc(collection(db, "studentCourses"), {
    studentId,
    courseName,
    facultyId,
    assignmentMarks: "",
    quizMarks: "",
    internalMarks: "",
    sessionalMarks: "",
    finalGrade: "",
    assignedAt: serverTimestamp()
  });
};

export const getCoursesForStudent = async (studentId) => {
  const q = query(
    collection(db, "studentCourses"),
    where("studentId", "==", studentId)
  );
  const snap = await getDocs(q);
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

export const getStudentsInCourse = async (courseName, facultyId) => {
  const q = query(
    collection(db, "studentCourses"),
    where("courseName", "==", courseName),
    where("facultyId", "==", facultyId)
  );
  const snap = await getDocs(q);
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

export const updateStudentMarks = async (docId, marks) => {
  const ref = doc(db, "studentCourses", docId);
  return await updateDoc(ref, marks);
};
