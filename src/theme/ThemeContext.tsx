import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  isSpecialPortalPath,
  resolveEffectiveTheme,
  type ResolvedTheme,
  type ThemeMode,
} from '../lib/themeResolution.ts';

export type { ThemeMode, ResolvedTheme };

const STORAGE_KEY = 'oms_theme_mode';

/**
 * Light/dark mode of public pages (landing, promo, order form, streams). Never read from the visitor's
 * device `prefers-color-scheme`: it is the product's / stream's manual mode chosen in admin, or 'dark'.
 * The server writes it into the page (window.__OMS_PUBLIC_THEME__) so the first paint already matches.
 */
function getInitialPublicTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'dark';
  const boot = (window as unknown as { __OMS_PUBLIC_THEME__?: unknown }).__OMS_PUBLIC_THEME__;
  return boot === 'light' ? 'light' : 'dark';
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
  return 'dark';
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
  /** @deprecated kept for compatibility — same as publicTheme (no longer the device's OS mode) */
  systemTheme: ResolvedTheme;
  /** Mode of public pages: product / stream manual mode, default 'dark' */
  publicTheme: ResolvedTheme;
  resolvedTheme: ResolvedTheme;
  followSystemTheme: boolean;
  setThemeMode: (mode: ThemeMode) => void;
  /** true = public page (uses publicTheme); false = admin / partner / vendor (manual switcher) */
  setFollowSystemTheme: (follow: boolean) => void;
  setPublicTheme: (mode: ResolvedTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(getInitialManualThemeMode);
  const [publicTheme, setPublicThemeState] = useState<ResolvedTheme>(getInitialPublicTheme);
  const [followSystemTheme, setFollowSystemTheme] = useState<boolean>(getInitialFollowSystemTheme);

  const resolvedTheme: ResolvedTheme = resolveEffectiveTheme({
    followSystemTheme,
    systemTheme: publicTheme,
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

  const setPublicTheme = useCallback((mode: ResolvedTheme) => {
    setPublicThemeState(mode === 'light' ? 'light' : 'dark');
  }, []);

  const value = useMemo(
    () => ({
      themeMode,
      systemTheme: publicTheme,
      publicTheme,
      resolvedTheme,
      followSystemTheme,
      setThemeMode,
      setFollowSystemTheme,
      setPublicTheme,
    }),
    [themeMode, publicTheme, resolvedTheme, followSystemTheme, setThemeMode, setPublicTheme]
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
