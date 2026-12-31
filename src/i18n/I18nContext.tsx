import React, { createContext, useContext, useState } from 'react';
import type { ParcelStatus, SupportedLanguage } from '../../shared/types';
import { STATUS_TRANSLATIONS, translations } from './translations';

interface I18nContextValue {
  lang: SupportedLanguage;
  setLang: (next: SupportedLanguage) => void;
  t: (key: string, fallback?: string) => string;
  tStatus: (status: ParcelStatus) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<SupportedLanguage>(() => {
    const saved = localStorage.getItem('pm_lang');
    return saved === 'hi' ? 'hi' : 'en';
  });

  const setLang = (next: SupportedLanguage) => {
    setLangState(next);
    localStorage.setItem('pm_lang', next);
    document.documentElement.lang = next;
  };

  const t = (key: string, fallback?: string) => {
    return translations[lang]?.[key] || translations.en[key] || fallback || key;
  };

  const tStatus = (status: ParcelStatus) => {
    return STATUS_TRANSLATIONS[status]?.[lang] || status;
  };

  return (
    <I18nContext.Provider value={{ lang, setLang, t, tStatus }}>{children}</I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
