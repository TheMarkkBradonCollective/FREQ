import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { UserAccount } from '../types/user';
import * as authService from '../services/authService';

interface AuthContextValue {
  user: UserAccount | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => void;
  requireAuth: (onNeedAuth: () => void) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const session = authService.getStoredSession();
    setUser(session?.user ?? null);
    setIsLoading(false);
  }, []);

  const refreshUser = useCallback(() => {
    const session = authService.getStoredSession();
    setUser(session?.user ?? null);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const session = await authService.signIn({ email, password });
    setUser(session.user);
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const session = await authService.signUp({ email, password, displayName });
    setUser(session.user);
  }, []);

  const signOut = useCallback(async () => {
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
    () => ({ user, isLoading, signIn, signUp, signOut, refreshUser, requireAuth }),
    [user, isLoading, signIn, signUp, signOut, refreshUser, requireAuth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
