import { doc, getDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase/config";

const WINDOW_MS = 60 * 60 * 1000; // 1 hour in milliseconds

/**
 * Check if a user is within their rate limit for a given action.
 * If within window and under limit, increment the counter and allow.
 * If over limit, block and return when the window resets.
 *
 * @param {string} uid - The Firebase user UID
 * @param {string} actionKey - e.g. "uploads", "resumeGen", "downloads", "notifications"
 * @param {number} limit - Max requests allowed per window
 * @returns {{ allowed: boolean, remaining: number, resetsAt: Date | null }}
 */
export async function consumeRateLimit(uid, actionKey, limit) {
  const countField = `rateLimit_${actionKey}_count`;
  const tsField = `rateLimit_${actionKey}_ts`;

  const userRef = doc(db, "users", uid);
  const snap = await getDoc(userRef);

  if (!snap.exists()) return { allowed: false, remaining: 0, resetsAt: null };

  const data = snap.data();
  const now = Date.now();

  const lastTs = data[tsField]?.toMillis?.() ?? data[tsField] ?? 0;
  const count = data[countField] ?? 0;

  const windowExpired = (now - lastTs) > WINDOW_MS;

  if (windowExpired) {
    // New window: reset counter and allow
    await updateDoc(userRef, {
      [countField]: 1,
      [tsField]: new Date(now),
    });
    return { allowed: true, remaining: limit - 1, resetsAt: null };
  }

  if (count >= limit) {
    // Blocked: calculate reset time
    const resetsAt = new Date(lastTs + WINDOW_MS);
    return { allowed: false, remaining: 0, resetsAt };
  }

  // Within limit: increment and allow
  await updateDoc(userRef, {
    [countField]: count + 1,
  });
  return { allowed: true, remaining: limit - (count + 1), resetsAt: null };
}

/**
 * Pure client-side check using already-loaded userProfile data.
 * Use this to compute the initial disabled state without an extra Firestore read.
 *
 * @param {object} userProfile - The Firestore user document data
 * @param {string} actionKey - Same key used in consumeRateLimit
 * @param {number} limit - Max requests allowed per window
 * @returns {{ blocked: boolean, remaining: number, resetsAt: Date | null }}
 */
export function getRateLimitStatus(userProfile, actionKey, limit) {
  if (!userProfile) return { blocked: false, remaining: limit, resetsAt: null };

  const countField = `rateLimit_${actionKey}_count`;
  const tsField = `rateLimit_${actionKey}_ts`;

  const now = Date.now();
  const lastTs = userProfile[tsField]?.toMillis?.() ?? userProfile[tsField] ?? 0;
  const count = userProfile[countField] ?? 0;

  const windowExpired = (now - lastTs) > WINDOW_MS;

  if (windowExpired) {
    return { blocked: false, remaining: limit, resetsAt: null };
  }

  if (count >= limit) {
    const resetsAt = new Date(lastTs + WINDOW_MS);
    return { blocked: true, remaining: 0, resetsAt };
  }

  return { blocked: false, remaining: limit - count, resetsAt: null };
}

/**
 * Format a date into a human-readable "resets in X min" string.
 * @param {Date} resetsAt
 */
export function formatResetTime(resetsAt) {
  if (!resetsAt) return "";
  const diffMs = resetsAt.getTime() - Date.now();
  if (diffMs <= 0) return "shortly";
  const mins = Math.ceil(diffMs / 60000);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.ceil(diffMs / 3600000);
  return `${hrs} hr`;
}
