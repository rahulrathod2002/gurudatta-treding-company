import { onAuthStateChanged } from 'firebase/auth';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

import {
  fetchOrBootstrapUserProfile,
  getCachedUserProfile,
  loginWithEmail,
  logoutUser,
  registerInitialAdmin,
  trySilentCachedSignIn,
} from '@/services/authService';
import { auth } from '@/services/firebase';
import type { UserProfile, UserRole } from '@/types/models';

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<UserProfile>;
  setupInitialAdmin: (email: string, password: string, displayName: string) => Promise<UserProfile>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    let triedSilentFallback = false;

    // Hard safety guard so the app never hangs indefinitely on splash/loading
    const safetyTimer = setTimeout(() => {
      if (mounted) {
        setIsLoading(false);
      }
    }, 5000);

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!mounted) return;
      clearTimeout(safetyTimer);

      if (firebaseUser) {
        try {
          const cached = await getCachedUserProfile();
          if (cached && cached.uid === firebaseUser.uid && cached.isActive && mounted) {
            setUser(cached);
            setAuthError(null);
            setIsLoading(false);

            // Refresh profile silently in background
            fetchOrBootstrapUserProfile(firebaseUser)
              .then(async (fresh) => {
                if (!mounted) return;
                if (!fresh.isActive) {
                  await logoutUser();
                  if (mounted) {
                    setUser(null);
                    setAuthError('Account is deactivated.');
                  }
                } else {
                  setUser(fresh);
                }
              })
              .catch(() => {
                // Keep cached profile if offline
              });
            return;
          }

          const fresh = await withTimeout(
            fetchOrBootstrapUserProfile(firebaseUser),
            7000,
            'Profile lookup'
          );
          if (!fresh.isActive) {
            await logoutUser();
            if (mounted) {
              setUser(null);
              setAuthError('Account is deactivated.');
            }
          } else if (mounted) {
            setUser(fresh);
            setAuthError(null);
          }
        } catch (err) {
          if (mounted) {
            setAuthError(err instanceof Error ? err.message : 'Failed to load profile');
          }
        } finally {
          if (mounted) setIsLoading(false);
        }
        return;
      }

      if (!triedSilentFallback) {
        triedSilentFallback = true;
        try {
          const silentUser = await withTimeout(trySilentCachedSignIn(), 6000, 'Cached sign-in');
          if (mounted) {
            setUser(silentUser);
            setIsLoading(false);
          }
        } catch {
          if (mounted) {
            setUser(null);
            setIsLoading(false);
          }
        }
      } else if (mounted) {
        setUser(null);
        setIsLoading(false);
      }
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string): Promise<UserProfile> => {
    setAuthError(null);
    const profile = await loginWithEmail(email, password);
    setUser(profile);
    return profile;
  };

  const setupInitialAdmin = async (
    email: string,
    password: string,
    displayName: string
  ): Promise<UserProfile> => {
    setAuthError(null);
    const profile = await registerInitialAdmin(email, password, displayName);
    setUser(profile);
    return profile;
  };

  const signOut = async () => {
    await logoutUser();
    setUser(null);
    setAuthError(null);
  };

  const refreshProfile = async () => {
    if (!auth.currentUser) return;
    const fresh = await fetchOrBootstrapUserProfile(auth.currentUser);
    setUser(fresh);
  };

  const hasRole = (...roles: UserRole[]) => {
    if (!user) return false;
    return roles.includes(user.role);
  };

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      authError,
      signIn,
      setupInitialAdmin,
      signOut,
      refreshProfile,
      hasRole,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, isLoading, authError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
