import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { UserAccount } from '../types/user';
import * as authService from '../services/authService';
import { isSupabaseConfigured } from '../services/supabaseClient';

interface AuthContextValue {
  user: UserAccount | null;
  isLoading: boolean;
  supabaseReady: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  requireAuth: (onNeedAuth: () => void) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const supabaseReady = isSupabaseConfigured();

  const refreshUser = useCallback(async () => {
    const account = await authService.loadCurrentUser();
    setUser(account);
  }, []);

  useEffect(() => {
    let active = true;
    if (!supabaseReady) {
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
  }, [supabaseReady]);

  const signIn = useCallback(async (email: string, password: string) => {
    const account = await authService.signIn({ email, password });
    setUser(account);
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const account = await authService.signUp({ email, password, displayName });
    setUser(account);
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
    () => ({ user, isLoading, supabaseReady, signIn, signUp, signOut, refreshUser, requireAuth }),
    [user, isLoading, supabaseReady, signIn, signUp, signOut, refreshUser, requireAuth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
