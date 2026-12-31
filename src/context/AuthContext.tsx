import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthUser, IntegrationStatus, SupportedLanguage, UserRole } from '../../shared/types';
import { apiFetch, getStoredToken, setStoredToken } from '../lib/api';
import { useI18n } from '../i18n/I18nContext';

interface AuthContextValue {
  user: AuthUser | null;
  integrationStatus: IntegrationStatus | null;
  loading: boolean;
  realtimeTick: number;
  setSession: (token: string, user: AuthUser) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  updateLanguage: (lang: SupportedLanguage) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function roleDashboardPath(role: UserRole): string {
  switch (role) {
    case 'resident':
      return '/dashboard/resident';
    case 'security':
      return '/dashboard/security';
    case 'delivery':
      return '/dashboard/delivery';
    case 'society_admin':
      return '/dashboard/society-admin';
    case 'super_admin':
      return '/dashboard/super-admin';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [realtimeTick, setRealtimeTick] = useState(0);
  const { setLang } = useI18n();

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: AuthUser; integrationStatus: IntegrationStatus }>('/api/auth/me');
      setUser(data.user);
      setIntegrationStatus(data.integrationStatus);
      if (data.user.languagePreference) {
        setLang(data.user.languagePreference);
      }
    } catch {
      setUser(null);
      setStoredToken(null);
    } finally {
      setLoading(false);
    }
  }, [setLang]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  // Real-time Server-Sent Events subscription when authenticated
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    const url = token
      ? `/api/realtime/stream?token=${encodeURIComponent(token)}`
      : '/api/realtime/stream';
    const es = new EventSource(url, { withCredentials: true });
    const bump = () => setRealtimeTick((t) => t + 1);
    es.addEventListener('parcel_created', bump);
    es.addEventListener('parcel_updated', bump);
    es.addEventListener('notification', bump);
    es.addEventListener('complaint_created', bump);
    es.addEventListener('complaint_updated', bump);
    es.addEventListener('staff_updated', bump);
    return () => es.close();
  }, [user]);

  const setSession = (token: string, nextUser: AuthUser) => {
    setStoredToken(token);
    setUser(nextUser);
    if (nextUser.languagePreference) {
      setLang(nextUser.languagePreference);
    }
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if already expired
    }
    setStoredToken(null);
    setUser(null);
  };

  const updateLanguage = async (lang: SupportedLanguage) => {
    setLang(lang);
    if (user) {
      try {
        const res = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
          method: 'PATCH',
          body: JSON.stringify({ languagePreference: lang }),
        });
        setUser(res.user);
      } catch {
        // local state already updated
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        integrationStatus,
        loading,
        realtimeTick,
        setSession,
        refreshUser,
        logout,
        updateLanguage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
