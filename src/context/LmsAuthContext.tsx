/**
 * Client-Side LMS Authentication Context
 *
 * Security & Session Architecture:
 * - Never stores JWTs, user roles, or profile flags in localStorage or sessionStorage.
 * - Active session survives page refresh via server-set HttpOnly cookie (`lms_session`),
 *   verified against the server DB (`GET /api/lms/auth/me`) on initialization.
 * - Supports completely separate Student Login (`/student/login`) and
 *   Faculty/Administrator Login (`/faculty/login`) flows.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from 'react';
import {
  lmsApi,
  setLmsUnauthorizedHandler,
  type LmsAuthStatusResponse,
} from '../lib/lmsApi';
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
  loginStudent: (identifier: string, password: string) => Promise<LmsUserProfile>;
  loginFaculty: (email: string, password: string) => Promise<LmsUserProfile>;
  requestPasswordReset: (email: string, portal: 'student' | 'faculty') => Promise<string>;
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
      const [statusRes, meRes] = await Promise.allSettled([
        lmsApi.getAuthStatus(),
        lmsApi.getMe(),
      ]);

      if (statusRes.status === 'fulfilled') {
        setAuthStatus(statusRes.value);
      }

      if (meRes.status === 'fulfilled' && meRes.value?.user) {
        setToken((prev) => prev || 'cookie-session');
        setUser(meRes.value.user);
      } else {
        setToken(null);
        setUser(null);
      }
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    setLmsUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
    });
    return () => setLmsUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await lmsApi.login(email, password);
    setToken(res.token || 'cookie-session');
    setUser(res.user);
    return res.user;
  }, []);

  const loginStudent = useCallback(async (identifier: string, password: string) => {
    const res = await lmsApi.loginStudent(identifier, password);
    setToken(res.token || 'cookie-session');
    setUser(res.user);
    return res.user;
  }, []);

  const loginFaculty = useCallback(async (email: string, password: string) => {
    const res = await lmsApi.loginFaculty(email, password);
    setToken(res.token || 'cookie-session');
    setUser(res.user);
    return res.user;
  }, []);

  const requestPasswordReset = useCallback(
    async (email: string, portal: 'student' | 'faculty') => {
      const res = await lmsApi.requestPasswordReset(email, portal);
      return res.message;
    },
    []
  );

  const claimFaculty = useCallback(
    async (payload: { fullName: string; email: string; mobileNumber: string; password: string }) => {
      const res = await lmsApi.claimFaculty(payload);
      setToken(res.token || 'cookie-session');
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
    setToken(res.token || 'cookie-session');
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    const currentToken = token;
    setToken(null);
    setUser(null);
    try {
      await lmsApi.logout(currentToken);
    } catch {
      // Session cleared in memory and cookies attempted regardless
    }
  }, [token]);

  const isFaculty = Boolean(
    user &&
      user.accountStatus === 'active' &&
      user.emailVerified &&
      (user.role === 'faculty' || user.role === 'admin')
  );

  const isEnrolledIn = useCallback(
    (courseCode: CourseCode) => {
      if (!user || user.accountStatus !== 'active' || !user.emailVerified) return false;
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
      loginStudent,
      loginFaculty,
      requestPasswordReset,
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
      loginStudent,
      loginFaculty,
      requestPasswordReset,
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
