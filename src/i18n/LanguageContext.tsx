import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import type { Language, TranslationDictionary } from './types';
import { uz } from './translations/uz';

const STORAGE_KEY = 'app_language';

// Uzbek ships in the main bundle (buyer landings); Russian / English (admin panel only) are loaded on demand.
const DICTIONARIES: Partial<Record<Language, TranslationDictionary>> = { uz };
const LOADERS: Record<Exclude<Language, 'uz'>, () => Promise<TranslationDictionary>> = {
  ru: () => import('./translations/ru').then(m => m.ru),
  en: () => import('./translations/en').then(m => m.en),
};

function loadDictionary(lang: Language): Promise<TranslationDictionary> {
  const ready = DICTIONARIES[lang];
  if (ready) return Promise.resolve(ready);
  return LOADERS[lang as Exclude<Language, 'uz'>]().then(dict => {
    DICTIONARIES[lang] = dict;
    return dict;
  });
}

const DATE_LOCALES: Record<Language, string> = {
  uz: 'uz-UZ',
  ru: 'ru-RU',
  en: 'en-US',
};

function readInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'uz' || saved === 'ru' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'uz';
}

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: TranslationDictionary;
  dateLocale: string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(readInitialLanguage);
  // Re-render once a lazily loaded dictionary arrives (Uzbek is shown meanwhile)
  const [loadedTick, setLoadedTick] = useState(0);

  useEffect(() => {
    if (DICTIONARIES[language]) return;
    let cancelled = false;
    loadDictionary(language)
      .then(() => {
        if (!cancelled) setLoadedTick(n => n + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Ignore storage write restrictions
    }
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage write restrictions
    }
    document.documentElement.lang = lang;
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      t: DICTIONARIES[language] ?? uz,
      dateLocale: DATE_LOCALES[language],
    }),
    [language, setLanguage, loadedTick]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
