import { signInWithEmailAndPassword, signOut, createUserWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./config";

export const loginWithEmail = async (email, password) => {
  return await signInWithEmailAndPassword(auth, email, password);
};

export const logout = async () => {
  return await signOut(auth);
};

export const registerUser = async (email, password, name, role, extraData = {}) => {
  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  const user = userCredential.user;

  // Write new user profile
  await setDoc(doc(db, "users", user.uid), {
    name,
    email,
    role,
    ...extraData,
    createdAt: serverTimestamp()
  });

  return userCredential;
};

export const resetPassword = async (email) => {
  return await sendPasswordResetEmail(auth, email);
};

