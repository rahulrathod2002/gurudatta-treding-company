import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  router,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/context/AuthContext';
import { CompanyProvider } from '@/context/CompanyContext';
import { DialogProvider } from '@/context/DialogContext';
import { AppThemeProvider, useAppTheme } from '@/context/ThemeContext';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { isDark, colors, isLoaded: themeLoaded } = useAppTheme();
  const { user, isLoading: authLoading } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (themeLoaded && !authLoading) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [themeLoaded, authLoading]);

  // Safety fallback so native splash never hangs
  useEffect(() => {
    const timer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  const ready = themeLoaded && !authLoading;

  useEffect(() => {
    if (!ready) return;
    const inAuthGroup = segments[0] === '(auth)';
    if (!user && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (user && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [ready, user, segments]);

  return (
    <ThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)/login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="party/[id]" />
        <Stack.Screen name="party-bills" />
        <Stack.Screen name="expenses" />
        <Stack.Screen name="profit-loss" />
        <Stack.Screen name="stock-statement" />
        <Stack.Screen name="inventory" />
        <Stack.Screen name="companies" />
        <Stack.Screen name="diagnostics" />
        <Stack.Screen name="users" />
      </Stack>

      {!ready ? (
        <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Loading Gurudatta Treding Company...
          </Text>
        </View>
      ) : null}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        <DialogProvider>
          <AuthProvider>
            <CompanyProvider>
              <RootNavigator />
            </CompanyProvider>
          </AuthProvider>
        </DialogProvider>
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    zIndex: 999,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
