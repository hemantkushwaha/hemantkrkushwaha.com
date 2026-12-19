import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  PlatformFacultyIdentity,
  PlatformLearnerProfile,
} from '../types/platform';
import {
  fetchPlatformAuthMe,
  fetchPlatformAuthStatus,
  isPlatformSessionExpiredError,
  loginPlatformLearner,
  logoutPlatformLearner,
  refreshPlatformSession,
  registerPlatformLearner,
  resendPlatformConfirmation,
  updatePlatformLearnerProfile,
  verifyPlatformEmail,
  type PlatformLoginResponse,
  type PlatformProfileUpdateRequest,
  type PlatformRegisterRequest,
  type PlatformRegisterResponse,
  type PlatformResendConfirmationResponse,
  type PlatformVerifyEmailPayload,
  type PlatformVerifyEmailResponse,
} from '../services/platformClient';
import { useRouter } from '../router/RouterContext';

export type PlatformAuthRole = 'learner' | 'faculty' | 'admin' | null;

export interface PlatformAuthContextValue {
  initialized: boolean;
  loading: boolean;
  configured: boolean;
  emailConfirmationRequired: boolean;
  authenticated: boolean;
  role: PlatformAuthRole;
  profile: PlatformLearnerProfile | null;
  faculty: PlatformFacultyIdentity | null;
  sessionMessage: string | null;
  clearSessionMessage: () => void;
  ensureInitialized: () => Promise<void>;
  refreshAuth: () => Promise<boolean>;
  reloadSession: () => Promise<void>;
  login: (email: string, password: string) => Promise<PlatformLoginResponse>;
  register: (payload: PlatformRegisterRequest) => Promise<PlatformRegisterResponse>;
  verifyEmail: (payload: PlatformVerifyEmailPayload) => Promise<PlatformVerifyEmailResponse>;
  resendConfirmation: (email: string) => Promise<PlatformResendConfirmationResponse>;
  updateProfile: (patch: PlatformProfileUpdateRequest) => Promise<PlatformLearnerProfile>;
  logout: () => Promise<void>;
}

const PlatformAuthContext = createContext<PlatformAuthContextValue | undefined>(undefined);

function isPlatformRoute(path: string): boolean {
  return (
    path.startsWith('/paid-services') ||
    path === '/learn/verify-email' ||
    path.startsWith('/learn/orders/')
  );
}

export function PlatformAuthProvider({ children }: { children: ReactNode }) {
  const { path } = useRouter();

  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [emailConfirmationRequired, setEmailConfirmationRequired] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [role, setRole] = useState<PlatformAuthRole>(null);
  const [profile, setProfile] = useState<PlatformLearnerProfile | null>(null);
  const [faculty, setFaculty] = useState<PlatformFacultyIdentity | null>(null);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);

  const initPromiseRef = useRef<Promise<void> | null>(null);
  const refreshPromiseRef = useRef<Promise<boolean> | null>(null);
  const initializedRef = useRef(false);

  const applySignedOut = useCallback((message: string | null = null) => {
    setAuthenticated(false);
    setRole(null);
    setProfile(null);
    setFaculty(null);
    if (message !== null) {
      setSessionMessage(message);
    }
  }, []);

  const applySession = useCallback(
    (data: {
      role: PlatformAuthRole;
      profile: PlatformLearnerProfile | null;
      faculty?: PlatformFacultyIdentity | null;
    }) => {
      setAuthenticated(true);
      setRole(data.role);
      setProfile(data.profile);
      setFaculty(data.faculty ?? null);
      setSessionMessage(null);
    },
    []
  );

  const refreshAuth = useCallback(async (): Promise<boolean> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const promise = (async () => {
      try {
        const refreshed = await refreshPlatformSession();
        if (refreshed.authenticated) {
          applySession({
            role: refreshed.role,
            profile: refreshed.profile,
            faculty: refreshed.faculty,
          });
          return true;
        }
        applySignedOut();
        return false;
      } catch {
        applySignedOut();
        return false;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = promise;
    return promise;
  }, [applySession, applySignedOut]);

  const bootstrapSession = useCallback(async () => {
    setLoading(true);
    try {
      const status = await fetchPlatformAuthStatus();
      setConfigured(status.configured);
      setEmailConfirmationRequired(status.emailConfirmationRequired);

      if (!status.configured) {
        applySignedOut();
        return;
      }

      const me = await fetchPlatformAuthMe();
      setConfigured(me.configured);

      if (me.authenticated) {
        applySession({
          role: me.role,
          profile: me.profile,
          faculty: me.faculty,
        });
        return;
      }

      // Access cookie may be missing or expired; attempt single-flight refresh via HttpOnly refresh cookie
      if (me.configured) {
        await refreshAuth();
      } else {
        applySignedOut();
      }
    } catch {
      // Do not falsely mark unconfigured on transient network failure; keep safe signed-out state
      applySignedOut();
    } finally {
      initializedRef.current = true;
      setInitialized(true);
      setLoading(false);
      initPromiseRef.current = null;
    }
  }, [applySession, applySignedOut, refreshAuth]);

  const ensureInitialized = useCallback(async (): Promise<void> => {
    if (initializedRef.current) return;
    if (!initPromiseRef.current) {
      initPromiseRef.current = bootstrapSession();
    }
    await initPromiseRef.current;
  }, [bootstrapSession]);

  const reloadSession = useCallback(async (): Promise<void> => {
    if (initPromiseRef.current) {
      await initPromiseRef.current;
    }
    initPromiseRef.current = bootstrapSession();
    await initPromiseRef.current;
  }, [bootstrapSession]);

  // Lazy-initialize only when visiting Paid Services or verify-email routes so public academic pages stay silent
  useEffect(() => {
    if (isPlatformRoute(path) && !initializedRef.current) {
      void ensureInitialized();
    }
  }, [path, ensureInitialized]);

  const login = useCallback(
    async (email: string, password: string): Promise<PlatformLoginResponse> => {
      const res = await loginPlatformLearner(email, password);
      if (res.authenticated) {
        applySession({
          role: res.role,
          profile: res.profile,
          faculty: res.faculty,
        });
        initializedRef.current = true;
        setInitialized(true);
      }
      return res;
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: PlatformRegisterRequest): Promise<PlatformRegisterResponse> => {
      const res = await registerPlatformLearner(payload);
      // If email confirmation is disabled on Supabase, backend establishes session cookies immediately
      if (!res.requiresEmailVerification && res.profile?.accountStatus === 'active') {
        applySession({
          role: 'learner',
          profile: res.profile,
          faculty: null,
        });
        initializedRef.current = true;
        setInitialized(true);
      }
      return res;
    },
    [applySession]
  );

  const verifyEmail = useCallback(
    async (payload: PlatformVerifyEmailPayload): Promise<PlatformVerifyEmailResponse> => {
      const res = await verifyPlatformEmail(payload);
      if (res.verified && res.sessionEstablished && res.profile) {
        applySession({
          role: 'learner',
          profile: res.profile,
          faculty: null,
        });
        initializedRef.current = true;
        setInitialized(true);
      } else if (res.verified && res.sessionEstablished) {
        await reloadSession();
      }
      return res;
    },
    [applySession, reloadSession]
  );

  const resendConfirmation = useCallback(
    async (email: string): Promise<PlatformResendConfirmationResponse> => {
      return resendPlatformConfirmation(email);
    },
    []
  );

  const updateProfile = useCallback(
    async (patch: PlatformProfileUpdateRequest): Promise<PlatformLearnerProfile> => {
      try {
        const res = await updatePlatformLearnerProfile(patch);
        setProfile(res.profile);
        setSessionMessage(null);
        return res.profile;
      } catch (err) {
        if (isPlatformSessionExpiredError(err)) {
          const refreshed = await refreshAuth();
          if (refreshed) {
            const retryRes = await updatePlatformLearnerProfile(patch);
            setProfile(retryRes.profile);
            setSessionMessage(null);
            return retryRes.profile;
          }
          applySignedOut('Your session has expired. Please sign in again.');
        }
        throw err;
      }
    },
    [applySignedOut, refreshAuth]
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutPlatformLearner();
    } finally {
      // Always clear in-memory React state even if the network call fails
      applySignedOut(null);
    }
  }, [applySignedOut]);

  const clearSessionMessage = useCallback(() => {
    setSessionMessage(null);
  }, []);

  const value = useMemo<PlatformAuthContextValue>(
    () => ({
      initialized,
      loading,
      configured,
      emailConfirmationRequired,
      authenticated,
      role,
      profile,
      faculty,
      sessionMessage,
      clearSessionMessage,
      ensureInitialized,
      refreshAuth,
      reloadSession,
      login,
      register,
      verifyEmail,
      resendConfirmation,
      updateProfile,
      logout,
    }),
    [
      initialized,
      loading,
      configured,
      emailConfirmationRequired,
      authenticated,
      role,
      profile,
      faculty,
      sessionMessage,
      clearSessionMessage,
      ensureInitialized,
      refreshAuth,
      reloadSession,
      login,
      register,
      verifyEmail,
      resendConfirmation,
      updateProfile,
      logout,
    ]
  );

  return (
    <PlatformAuthContext.Provider value={value}>
      {children}
    </PlatformAuthContext.Provider>
  );
}

export function usePlatformAuth(): PlatformAuthContextValue {
  const ctx = useContext(PlatformAuthContext);
  if (!ctx) {
    throw new Error('usePlatformAuth must be used within a PlatformAuthProvider');
  }
  return ctx;
}
