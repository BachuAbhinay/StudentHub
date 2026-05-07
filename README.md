# 🎓 StudentHub (EduVault)
**A Full-Stack Academic File Submission & Portfolio Generation Platform**

StudentHub is a secure, role-based academic platform built to manage and verify document submissions from students. Leveraging React, Firebase, and Gemini AI, it seamlessly streamlines assignments bridging communication between Students, Faculty, and System Administrators, automatically transforming verified educational credentials into beautiful, print-ready HTML portfolios.

## 🌟 Key Features

* **Role-Based Access Control (RBAC):** Three distinct layers of access explicitly isolated by Firebase Security Rules and private routing logic.
  * **Student Profile:** Secure dashboard to upload encrypted documents, submit assignments for faculty grading, track verification statuses, construct custom academic profiles, and leverage AI to build professional resumes out of their achievements.
  * **Faculty Portal:** Grading interface empowering educators to immediately review, reject, or completely verify cryptographic sums of incoming submissions. Workload capacity trackers keep the admin informed.
  * **Admin Overview:** Top-level management ecosystem orchestrating registration flows, dynamically monitoring institution-wide faculty workloads, distributing emergency notification alerts, and managing the core database.
  
* **Generative AI Resume Builder:** One-click integration with Google's cutting-edge Gemini model directly transforms a student's raw data (CGPA, Institute, LinkedIn/GitHub Links, custom skills) along with uploaded PDF credentials into a clean, classic, completely valid ATS-standard HTML resume document capable of dropping directly into print layouts.
  
* **Advanced Cryptography:** Enforces robust file integrity mapping using browser-native SHA-256 hash generators immediately upon payload delivery. This ensures uploaded certificates and assignments are permanently locked against unauthorized tampering.

* **Secure Onboarding Ecosystem:** Eradicating unverified registrations by pushing onboarding directly into the hands of system administrators, generating one-time cryptographic Firebase-locked signup tokens preventing unauthorized ecosystem access.

* **Intelligent API Rate Limiting:** A custom-built, lightweight Firebase-backed rate limiting engine (`rateLimiter.js`) monitors and governs severe resource consumption directly using isolated user documents to prevent backend free-tier Firebase and Gemini quotas from exhausting. Actions are limited per a sliding 1-hour rolling window:
  * **Students:** 7 file uploads/hour, 2 AI resume generations/hour
  * **Faculty:** 20 file downloads/hour
  * **Admins:** 10 notification pings/hour

---

## 🛠 Tech Stack

* **Frontend:** React 19 + Vite
* **Routing:** React Router DOM v7
* **Database & BaaS:** Google Firebase (Firestore, Realtime Database, Security Rules)
* **Authentication:** Firebase Auth (Email/Password)
* **Styling:** Custom Modular CSS 
* **Generative AI Engine:** Google Gemini via generative-ai SDK (`v1beta / gemini-2.5-flash`)

---

## 📁 Core Directory Structure

```text
📁 src
 ├── 📁 components/     # Reusable layout variables (PrivateRoutes)
 ├── 📁 context/        # Global React Contexts (AuthContext)
 ├── 📁 firebase/       # Backend service adaptors
 │    ├── auth.js               # Exported API login tools
 │    ├── config.js             # API Key Initializations
 │    ├── firestoreService.js   # Main DB operational mapping (Users/Submissions/Workload)
 │    └── rtdbService.js        # File category & hash index mapping storage
 └── 📁 pages/          # Full-page Dashboard view architectures
      ├── AdminDashboard.jsx
      ├── FacultyDashboard.jsx
      ├── StudentDashboard.jsx
      └── Login/Register interfaces...
```

---

## 🚀 Setup & Installation

**Prerequisites:** 
You need Node.js (v18+) and a configured Google Firebase Project with Firestore and Realtime Database initialized.

1. **Clone the Repository**
2. **Install Dependencies**
   ```bash
   npm install
   ```
3. **Establish Environment Variables**
   Create a `.env` file in the root directory mirroring the strict configuration values below:
   ```env
   VITE_API_KEY=your_firebase_api_key
   VITE_AUTH_DOMAIN=your_project.firebaseapp.com
   VITE_PROJECT_ID=your_project_id
   VITE_STORAGE_BUCKET=your_storage_bucket
   VITE_MESSAGING_SENDER_ID=your_messaging_id
   VITE_APP_ID=your_app_id
   VITE_DATABASE_URL=your_rtdb_url
   VITE_GEMINI_API_KEY=your_gemini_api_key
   ```
4. **Deploy Local Developer Server**
   ```bash
   npm run dev
   ```

---

## 🔒 Security Workflows (Important)

Firebase Cloud rules are tightly implemented to govern interaction:
1. `users` collection: Only editable by matching Auth UUID or by Admins.
2. `submissions` collection: Creation locked exclusively to authenticated 'students'. Reading/modifying isolated mathematically to the specifically assigned 'faculty' grader UUID and globally to Admins.
3. `pendingUsers` block: Eradicates open-ended registration endpoints. Admin accounts insert locked payloads; unregistered students utilize this to prove registration validity.

*To update the rules in your production Firebase, use the included CLI tool commands:*
```bash
npx firebase-tools deploy --only firestore:rules
npx firebase-tools deploy --only database:rules
```
