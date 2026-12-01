import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  isSpecialPortalPath,
  resolveEffectiveTheme,
  type ResolvedTheme,
  type ThemeMode,
} from '../lib/themeResolution.ts';

export type { ThemeMode, ResolvedTheme };

const STORAGE_KEY = 'oms_theme_mode';

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialManualThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return getSystemTheme();
}

function getInitialFollowSystemTheme(): boolean {
  if (typeof window === 'undefined') return true;
  return !isSpecialPortalPath(window.location.pathname, window.location.search);
}

function applyThemeToDom(resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (resolved === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.style.colorScheme = resolved;
}

interface ThemeContextValue {
  themeMode: ThemeMode;
  systemTheme: ResolvedTheme;
  resolvedTheme: ResolvedTheme;
  followSystemTheme: boolean;
  setThemeMode: (mode: ThemeMode) => void;
  setFollowSystemTheme: (follow: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(getInitialManualThemeMode);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);
  const [followSystemTheme, setFollowSystemTheme] = useState<boolean>(getInitialFollowSystemTheme);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const syncSystemTheme = (matches: boolean) => {
      setSystemTheme(matches ? 'dark' : 'light');
    };

    syncSystemTheme(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      syncSystemTheme(event.matches);
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }

    // Safari / older mobile WebView fallback
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  const resolvedTheme: ResolvedTheme = resolveEffectiveTheme({
    followSystemTheme,
    systemTheme,
    manualThemeMode: themeMode,
  });

  useEffect(() => {
    applyThemeToDom(resolvedTheme);
  }, [resolvedTheme]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    const normalized: ThemeMode = mode === 'light' ? 'light' : 'dark';
    setThemeModeState(normalized);
    try {
      window.localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // ignore storage errors
    }
  }, []);

  const value = useMemo(
    () => ({
      themeMode,
      systemTheme,
      resolvedTheme,
      followSystemTheme,
      setThemeMode,
      setFollowSystemTheme,
    }),
    [themeMode, systemTheme, resolvedTheme, followSystemTheme, setThemeMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
