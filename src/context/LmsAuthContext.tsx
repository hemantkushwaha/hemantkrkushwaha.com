/**
 * Client-Side LMS Authentication Context
 *
 * Security design:
 * - Holds the active Bearer token strictly in React memory (never localStorage or sessionStorage)
 * - Fetches server-side auth status on mount (e.g., whether first-run faculty claim is needed)
 * - Supports Student Login, Roster-Verified Student Registration + Email Verification,
 *   First-Run Faculty Setup, and Logout with immediate session revocation.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { lmsApi, type LmsAuthStatusResponse } from '../lib/lmsApi';
import type { LmsUserProfile } from '../types/lms';
import type { CourseCode } from '../types/generativeAiCourse';

interface LmsAuthContextValue {
  token: string | null;
  user: LmsUserProfile | null;
  authStatus: LmsAuthStatusResponse | null;
  loadingStatus: boolean;
  isAuthenticated: boolean;
  isFaculty: boolean;
  isEnrolledIn: (courseCode: CourseCode) => boolean;
  refreshAuthStatus: () => Promise<void>;
  login: (email: string, password: string) => Promise<LmsUserProfile>;
  claimFaculty: (payload: {
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }) => Promise<LmsUserProfile>;
  registerStudent: (payload: {
    universityRollNumber: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }) => Promise<{
    user: LmsUserProfile;
    verificationRequired: boolean;
    previewVerificationCode?: string;
    message: string;
  }>;
  verifyEmail: (email: string, code: string) => Promise<LmsUserProfile>;
  logout: () => Promise<void>;
}

const LmsAuthContext = createContext<LmsAuthContextValue | undefined>(undefined);

export function LmsAuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<LmsUserProfile | null>(null);
  const [authStatus, setAuthStatus] = useState<LmsAuthStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<boolean>(true);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await lmsApi.getAuthStatus();
      setAuthStatus(status);
    } catch {
      // Non-fatal if offline or backend restarting
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await lmsApi.login(email, password);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const claimFaculty = useCallback(
    async (payload: { fullName: string; email: string; mobileNumber: string; password: string }) => {
      const res = await lmsApi.claimFaculty(payload);
      setToken(res.token);
      setUser(res.user);
      await refreshAuthStatus();
      return res.user;
    },
    [refreshAuthStatus]
  );

  const registerStudent = useCallback(
    async (payload: {
      universityRollNumber: string;
      fullName: string;
      email: string;
      mobileNumber: string;
      password: string;
    }) => {
      const res = await lmsApi.registerStudent(payload);
      return {
        user: res.user,
        verificationRequired: res.verificationRequired,
        previewVerificationCode: res.previewVerificationCode,
        message:
          res.message ||
          'Roster matched! Enter your 6-digit email verification code to activate course access.',
      };
    },
    []
  );

  const verifyEmail = useCallback(async (email: string, code: string) => {
    const res = await lmsApi.verifyEmail(email, code);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    const currentToken = token;
    setToken(null);
    setUser(null);
    if (currentToken) {
      try {
        await lmsApi.logout(currentToken);
      } catch {
        // Session cleared in memory regardless
      }
    }
  }, [token]);

  const isFaculty = Boolean(user && (user.role === 'faculty' || user.role === 'admin'));

  const isEnrolledIn = useCallback(
    (courseCode: CourseCode) => {
      if (!user) return false;
      if (user.role === 'faculty' || user.role === 'admin') return true;
      return user.enrollments.some((e) => e.courseCode === courseCode && e.status === 'active');
    },
    [user]
  );

  const value = useMemo<LmsAuthContextValue>(
    () => ({
      token,
      user,
      authStatus,
      loadingStatus,
      isAuthenticated: Boolean(token && user),
      isFaculty,
      isEnrolledIn,
      refreshAuthStatus,
      login,
      claimFaculty,
      registerStudent,
      verifyEmail,
      logout,
    }),
    [
      token,
      user,
      authStatus,
      loadingStatus,
      isFaculty,
      isEnrolledIn,
      refreshAuthStatus,
      login,
      claimFaculty,
      registerStudent,
      verifyEmail,
      logout,
    ]
  );

  return <LmsAuthContext.Provider value={value}>{children}</LmsAuthContext.Provider>;
}

export function useLmsAuth(): LmsAuthContextValue {
  const ctx = useContext(LmsAuthContext);
  if (!ctx) {
    throw new Error('useLmsAuth must be used within LmsAuthProvider');
  }
  return ctx;
}
