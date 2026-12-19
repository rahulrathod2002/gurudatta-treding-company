import { router } from 'expo-router';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { CheckCircle2, Database, Play, Trash2, XCircle } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/ui/AppHeader';
import { Card, PrimaryButton } from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme } from '@/context/ThemeContext';
import { clearAppCache, getAllCacheStats } from '@/services/cacheService';
import { auth, db, firebaseConfig } from '@/services/firebase';
import { PAGE_SIZE } from '@/services/tradingService';

interface HealthResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  timestamp: string;
}

export default function DiagnosticsScreen() {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const { showAlert } = useDialog();

  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<HealthResult | null>(null);
  const [cacheStats, setCacheStats] = useState<{ keys: string[]; totalBytes: number }>({
    keys: [],
    totalBytes: 0,
  });

  const refreshCacheStats = async () => {
    const stats = await getAllCacheStats();
    setCacheStats(stats);
  };

  useEffect(() => {
    let active = true;
    getAllCacheStats().then((stats) => {
      if (active) setCacheStats(stats);
    });
    return () => {
      active = false;
    };
  }, []);

  const runHealthCheck = async () => {
    if (!auth.currentUser) {
      setHealth({
        ok: false,
        latencyMs: 0,
        message: 'No active Firebase Auth session.',
        timestamp: new Date().toLocaleTimeString(),
      });
      return;
    }

    setTesting(true);
    const start = Date.now();
    try {
      const ref = doc(db, '_healthcheck', auth.currentUser.uid);
      const nonce = `ping-${Date.now()}`;
      await setDoc(ref, {
        uid: auth.currentUser.uid,
        role: user?.role ?? 'unknown',
        nonce,
        checkedAt: Date.now(),
      });
      const snap = await getDoc(ref);
      const latencyMs = Date.now() - start;

      if (!snap.exists() || snap.data().nonce !== nonce) {
        throw new Error('Round-trip document mismatch');
      }

      setHealth({
        ok: true,
        latencyMs,
        message: `Live read/write passed (${latencyMs} ms) in region asia-south1.`,
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      const latencyMs = Date.now() - start;
      setHealth({
        ok: false,
        latencyMs,
        message: err instanceof Error ? err.message : 'Firestore healthcheck failed',
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleClearCache = async () => {
    await clearAppCache();
    await refreshCacheStats();
    showAlert('Cache Cleared', 'Local AsyncStorage read cache has been reset.', 'success');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Firebase Diagnostics"
        subtitle="Auth, Firestore Round-Trip & Spark Habits"
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>1. Auth & Role Status</Text>
          <View style={styles.kvRow}>
            <Text style={[styles.k, { color: colors.textMuted }]}>Project ID</Text>
            <Text style={[styles.v, { color: colors.text }]}>{firebaseConfig.projectId}</Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={[styles.k, { color: colors.textMuted }]}>Auth UID</Text>
            <Text style={[styles.v, { color: colors.text }]} numberOfLines={1}>
              {auth.currentUser?.uid ?? 'Not signed in'}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={[styles.k, { color: colors.textMuted }]}>Email</Text>
            <Text style={[styles.v, { color: colors.text }]}>{user?.email ?? '-'}</Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={[styles.k, { color: colors.textMuted }]}>Assigned Role</Text>
            <Text style={[styles.v, { color: colors.accent }]}>
              {(user?.role ?? 'none').toUpperCase()}
            </Text>
          </View>
        </Card>

        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            2. Live Firestore Round-Trip (_healthcheck)
          </Text>
          <PrimaryButton
            title="Run Live Read/Write Test"
            onPress={runHealthCheck}
            loading={testing}
            icon={<Play size={16} color="#FFFFFF" />}
          />
          {health ? (
            <View
              style={[
                styles.resultBox,
                { backgroundColor: health.ok ? colors.successSoft : colors.dangerSoft },
              ]}>
              {health.ok ? (
                <CheckCircle2 size={18} color={colors.success} />
              ) : (
                <XCircle size={18} color={colors.danger} />
              )}
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.resultText,
                    { color: health.ok ? colors.success : colors.danger },
                  ]}>
                  {health.message}
                </Text>
                <Text style={[styles.resultTime, { color: colors.textMuted }]}>
                  Checked at {health.timestamp}
                </Text>
              </View>
            </View>
          ) : null}
        </Card>

        <Card>
          <View style={styles.titleRow}>
            <Database size={18} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              3. Spark Plan Usage Habits
            </Text>
          </View>
          <Text style={[styles.habitLine, { color: colors.textSecondary }]}>
            • Pagination Limit: {PAGE_SIZE} docs/page (`startAfter` cursors)
          </Text>
          <Text style={[styles.habitLine, { color: colors.textSecondary }]}>
            • Dashboard/P&amp;L Reads: 1 aggregated `dailyStats/YYYY-MM-DD` doc
          </Text>
          <Text style={[styles.habitLine, { color: colors.textSecondary }]}>
            • PDF Generation: 100% local (`expo-print` + `expo-sharing`), 0 Storage cost
          </Text>
          <Text style={[styles.habitLine, { color: colors.textSecondary }]}>
            • Local AsyncStorage Cache: {cacheStats.keys.length} cached keys (
            {(cacheStats.totalBytes / 1024).toFixed(1)} KB)
          </Text>

          <PrimaryButton
            title="Clear Local Read Cache"
            onPress={handleClearCache}
            variant="outline"
            icon={<Trash2 size={16} color={colors.text} />}
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 32 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  k: { fontSize: 13, fontWeight: '600' },
  v: { fontSize: 13, fontWeight: '700', flex: 1, textAlign: 'right' },
  resultBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
  },
  resultText: { fontSize: 13, fontWeight: '700' },
  resultTime: { fontSize: 11, marginTop: 2 },
  habitLine: { fontSize: 13, lineHeight: 19 },
});
