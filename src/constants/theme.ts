import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    background: '#F1F5F9',
    card: '#FFFFFF',
    backgroundElement: '#E2E8F0',
    backgroundSelected: '#CBD5E1',
    border: '#E2E8F0',
    primary: '#001E50',
    primaryText: '#FFFFFF',
    accent: '#EA580C',
    accentSoft: '#FFF7ED',
    success: '#059669',
    successSoft: '#ECFDF5',
    danger: '#DC2626',
    dangerSoft: '#FEF2F2',
    warning: '#D97706',
    warningSoft: '#FFFBEB',
    inputBg: '#F8FAFC',
    tabBar: '#FFFFFF',
  },
  dark: {
    text: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    background: '#090E1A',
    card: '#111827',
    backgroundElement: '#1E293B',
    backgroundSelected: '#334155',
    border: '#1E293B',
    primary: '#3B82F6',
    primaryText: '#FFFFFF',
    accent: '#FB923C',
    accentSoft: '#2A1810',
    success: '#10B981',
    successSoft: '#062C22',
    danger: '#F87171',
    dangerSoft: '#2D1215',
    warning: '#FBBF24',
    warningSoft: '#2A1F0A',
    inputBg: '#162032',
    tabBar: '#0F172A',
  },
} as const;

export type ThemePalette = typeof Colors.light | typeof Colors.dark;
export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'system-ui, -apple-system, sans-serif',
    serif: 'Georgia, serif',
    rounded: 'system-ui, sans-serif',
    mono: 'monospace',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 72 }) ?? 64;
export const MaxContentWidth = 800;
