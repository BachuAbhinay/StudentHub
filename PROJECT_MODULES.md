# StudentHub - Project Modules & Coding Concepts Overview

Welcome to the comprehensive overview of the StudentHub project architecture. This document explains the core modules, key coding patterns, and provides essential code snippets to help you understand the codebase clearly.

---

## 1. Project Directory Structure

The project follows a standard React/Vite architecture, primarily organized within the `src/` directory:

- **`src/components/`**: Reusable UI components (e.g., `ProtectedRoute`).
- **`src/context/`**: React Context providers for global state management (e.g., `AuthContext`).
- **`src/firebase/`**: Firebase initialization and abstract service layers for database operations.
- **`src/pages/`**: Main page components corresponding to routes (Login, Register, and Role-Based Dashboards).
- **`src/services/`**: External API integrations and utility services (e.g., Gemini AI Resume generator, Rate Limiter).

---

## 2. Key Coding Concepts

### A. Role-Based Access Control (RBAC)
The application enforces security by restricting access based on user roles (`student`, `faculty`, `admin`). This is achieved using a wrapper component (`ProtectedRoute`) that checks the authenticated user's profile and redirects unauthorized access attempts.

### B. Centralized State Management (React Context)
Instead of passing authentication props down multiple levels, the app uses React's `Context API` (`AuthContext`). It listens to Firebase authentication state changes and fetches the corresponding user profile from Firestore, making the user data accessible globally across any component via the `useAuth` hook.

### C. Backend-as-a-Service (Firebase Integration)
The application relies heavily on Firebase for its backend infrastructure. To keep the UI components clean, all database interactions (CRUD operations) are abstracted into service files (like `firestoreService.js`). 

### D. Third-Party API Integration (Generative AI)
The platform integrates Google's Gemini AI to generate LaTeX resumes. This is handled via standard `fetch` requests inside an isolated service, utilizing environment variables to secure API keys.

---

## 3. Core Modules & Code Snippets

### Module 1: Global Authentication Context (`src/context/AuthContext.jsx`)
**Purpose**: Initializes an observer on the Firebase Auth object. Once a user logs in, it retrieves their full profile (including their role) from the Firestore `users` collection.

```jsx
// Listening to Auth State Changes
useEffect(() => {
  const unsubscribe = onAuthStateChanged(auth, async (user) => {
    setCurrentUser(user);
    
    if (user) {
      try {
        const docRef = doc(db, "users", user.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setUserProfile(docSnap.data()); // Sets user role, name, etc.
        } else {
          setUserProfile(null);
        }
      } catch (error) {
        console.error("Failed to fetch user profile:", error);
      }
    }
    setLoading(false);
  });

  return unsubscribe;
}, []);
```

### Module 2: Protected Routing (`src/components/ProtectedRoute.jsx`)
**Purpose**: Acts as a gatekeeper for sensitive routes. It intercepts navigation and verifies if the current user possesses the required role to view the requested page.

```jsx
const ProtectedRoute = ({ children, allowedRole }) => {
  const { currentUser, userProfile, loading } = useAuth();

  // Wait until auth state is determined
  if (loading) return <div>Loading Auth...</div>;

  // If not logged in, redirect to login
  if (!currentUser) return <Navigate to="/login" replace />;

  // If a role is required but doesn't match the user's role, redirect to unauthorized
  if (allowedRole && userProfile?.role !== allowedRole) {
    return <Navigate to="/unauthorized" replace />;
  }

  // Allow access
  return children;
};
```

### Module 3: Database Abstraction Layer (`src/firebase/firestoreService.js`)
**Purpose**: Encapsulates all Firestore queries so that components do not need to import Firebase specific query functions directly. 

```javascript
// Example: Creating a new document in the 'submissions' collection
export const createSubmission = async (data) => {
  const payload = {
    ...data,
    status: "pending",
    submittedAt: serverTimestamp(), // Firebase server-side timestamp
    facultyComment: null,
    category: data.category || "Certificates",
    studentComment: data.studentComment || ""
  };
  // Adds the document and auto-generates an ID
  return await addDoc(collection(db, "submissions"), payload);
};

// Example: Fetching data with queries
export const getSubmissionsByStudent = async (studentId) => {
  const q = query(
    collection(db, "submissions"),
    where("studentId", "==", studentId), // Filter by student
    orderBy("submittedAt", "desc")       // Sort latest first
  );
  const snap = await getDocs(q);
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};
```

### Module 4: AI Resume Generation Service (`src/services/resumeService.js`)
**Purpose**: Communicates with the Google Gemini API to dynamically generate a LaTeX resume based on the student's profile and their uploaded certificates.

```javascript
export async function generateResume(fileList, userProfile) {
  // 1. Construct the prompt text using user details
  const prompt = `You are an expert LaTeX resume generator...
  Name: ${userProfile.name}
  ...`;

  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

  // 2. Fetch from the Gemini REST API
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    }
  );

  const data = await response.json();
  
  // 3. Extract and return the generated LaTeX text
  return data.candidates?.[0]?.content?.parts?.[0]?.text;
}
```

### Module 5: Role-Based Routing Logic (`src/App.jsx`)
**Purpose**: Maps URL paths to components and wraps them with the `ProtectedRoute` component to secure them.

```jsx
// Defining protected routes in React Router
<Route
  path="/student/*"
  element={
    <ProtectedRoute allowedRole="student">
      <StudentDashboard />
    </ProtectedRoute>
  }
/>
<Route
  path="/faculty/*"
  element={
    <ProtectedRoute allowedRole="faculty">
      <FacultyDashboard />
    </ProtectedRoute>
  }
/>
```

---
**Tip:** Keep this document open as a quick reference while exploring the different dashboard implementations (`StudentDashboard.jsx`, `FacultyDashboard.jsx`, `AdminDashboard.jsx`) to see how these core modules are brought together in the UI.
