import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { Colors, type ThemePalette } from '@/constants/theme';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ColorMode = 'light' | 'dark';

const THEME_STORAGE_KEY = '@gtc_theme_preference_v1';

interface ThemeContextValue {
  mode: ColorMode;
  isDark: boolean;
  preference: ThemePreference;
  colors: ThemePalette;
  isLoaded: boolean;
  toggleTheme: () => void;
  setThemePreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const fallbackTimer = setTimeout(() => {
      if (active) setIsLoaded(true);
    }, 2500);

    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setPreferenceState(saved);
        }
      })
      .catch(() => {
        // Default to system if storage fails
      })
      .finally(() => {
        clearTimeout(fallbackTimer);
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
      clearTimeout(fallbackTimer);
    };
  }, []);

  const mode: ColorMode = useMemo(() => {
    if (preference === 'light' || preference === 'dark') {
      return preference;
    }
    return systemScheme === 'dark' ? 'dark' : 'light';
  }, [preference, systemScheme]);

  const setThemePreference = (pref: ThemePreference) => {
    setPreferenceState(pref);
    AsyncStorage.setItem(THEME_STORAGE_KEY, pref).catch(() => {});
  };

  const toggleTheme = () => {
    const next: ColorMode = mode === 'dark' ? 'light' : 'dark';
    setThemePreference(next);
  };

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark: mode === 'dark',
      preference,
      colors: Colors[mode],
      isLoaded,
      toggleTheme,
      setThemePreference,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, preference, isLoaded]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used inside AppThemeProvider');
  }
  return ctx;
}
