import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { UserAccount } from '../types/user';
import * as authService from '../services/authService';
import { cancelPendingSaves, isBackendConfigured, onSessionEnded } from '../services/apiClient';

interface AuthContextValue {
  user: UserAccount | null;
  isLoading: boolean;
  backendReady: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  requireAuth: (onNeedAuth: () => void) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_CHECK_MS = 15_000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const backendReady = isBackendConfigured();

  const refreshUser = useCallback(async () => {
    const account = await authService.loadCurrentUser();
    setUser(account);
  }, []);

  useEffect(() => {
    let active = true;
    if (!backendReady) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    void authService
      .loadCurrentUser()
      .then((account) => {
        if (active) setUser(account);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [backendReady]);

  // A newer login replaced this session: log out here at once.
  useEffect(() => {
    return onSessionEnded((message) => {
      cancelPendingSaves();
      setUser(null);
      setSessionNotice(message);
    });
  }, []);

  // Check the session when the window gains focus and every 15 seconds.
  useEffect(() => {
    if (!backendReady || !user) return;
    let stopped = false;
    const check = () => {
      void authService
        .loadCurrentUser()
        .then((account) => {
          if (!stopped && account) setUser(account);
        })
        .catch(() => undefined);
    };
    window.addEventListener('focus', check);
    const timer = window.setInterval(check, SESSION_CHECK_MS);
    return () => {
      stopped = true;
      window.removeEventListener('focus', check);
      window.clearInterval(timer);
    };
  }, [backendReady, user?.id]);

  const signIn = useCallback(async (email: string, password: string) => {
    const account = await authService.signIn({ email, password });
    setSessionNotice(null);
    setUser(account);
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const account = await authService.signUp({ email, password, displayName });
    setSessionNotice(null);
    setUser(account);
  }, []);

  const signOut = useCallback(async () => {
    cancelPendingSaves();
    await authService.signOut();
    setUser(null);
  }, []);

  const requireAuth = useCallback(
    (onNeedAuth: () => void) => {
      if (user) return true;
      onNeedAuth();
      return false;
    },
    [user],
  );

  const value = useMemo(
    () => ({ user, isLoading, backendReady, signIn, signUp, signOut, refreshUser, requireAuth }),
    [user, isLoading, backendReady, signIn, signUp, signOut, refreshUser, requireAuth],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {sessionNotice && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: '90px',
            transform: 'translateX(-50%)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            maxWidth: 'calc(100vw - 32px)',
            padding: '12px 16px',
            borderRadius: '14px',
            border: '1px solid rgba(255,255,255,0.18)',
            background: '#18181b',
            color: '#fff',
            fontSize: '14px',
            fontWeight: 600,
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          }}
        >
          <span>{sessionNotice}</span>
          <button
            type="button"
            onClick={() => setSessionNotice(null)}
            style={{
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '999px',
              background: 'transparent',
              color: '#fff',
              padding: '4px 10px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
