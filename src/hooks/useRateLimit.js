import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { consumeRateLimit, getRateLimitStatus, formatResetTime } from "../services/rateLimiter";

/**
 * React hook for rate-limiting a specific action.
 *
 * @param {string} actionKey - e.g. "uploads", "resumeGen", "downloads", "notifications"
 * @param {number} limit - Max requests allowed per 1-hour window
 * @returns {{ blocked: boolean, remaining: number, resetsIn: string, consume: Function }}
 */
export function useRateLimit(actionKey, limit) {
  const { currentUser, userProfile } = useAuth();

  const [blocked, setBlocked] = useState(false);
  const [remaining, setRemaining] = useState(limit);
  const [resetsIn, setResetsIn] = useState("");

  // Derive initial state from cached userProfile (no extra Firestore read)
  useEffect(() => {
    if (!userProfile) return;
    const status = getRateLimitStatus(userProfile, actionKey, limit);
    setBlocked(status.blocked);
    setRemaining(status.remaining);
    setResetsIn(status.resetsAt ? formatResetTime(status.resetsAt) : "");
  }, [userProfile, actionKey, limit]);

  // Update the "resets in X min" label every minute
  useEffect(() => {
    if (!blocked) return;
    const interval = setInterval(() => {
      const status = getRateLimitStatus(userProfile, actionKey, limit);
      if (!status.blocked) {
        // Window has expired client-side, unblock
        setBlocked(false);
        setRemaining(limit);
        setResetsIn("");
      } else {
        setResetsIn(status.resetsAt ? formatResetTime(status.resetsAt) : "");
      }
    }, 30000); // Re-check every 30 seconds
    return () => clearInterval(interval);
  }, [blocked, userProfile, actionKey, limit]);

  /**
   * Call this before performing a resource-heavy action.
   * Returns true if the action is allowed, false if rate-limited.
   */
  const consume = useCallback(async () => {
    if (!currentUser) return false;
    const result = await consumeRateLimit(currentUser.uid, actionKey, limit);
    setBlocked(!result.allowed);
    setRemaining(result.remaining);
    setResetsIn(result.resetsAt ? formatResetTime(result.resetsAt) : "");
    return result.allowed;
  }, [currentUser, actionKey, limit]);

  return { blocked, remaining, resetsIn, consume };
}
