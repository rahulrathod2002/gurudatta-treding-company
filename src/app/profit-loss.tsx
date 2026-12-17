import { router, useFocusEffect } from 'expo-router';
import { ChevronLeft, ChevronRight, Share2 } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/ui/AppHeader';
import {
  Card,
  ChipSelector,
  FieldInput,
  PrimaryButton,
  StatTile,
} from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { shareDailyPnlPdf } from '@/services/pdfService';
import {
  emptyDailyStats,
  fetchDailyStats,
  fetchDailyStatsRange,
} from '@/services/tradingService';
import type { DailyStats } from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  getMonthPrefix,
  getTodayISO,
  roundMoney,
  shiftDateISO,
} from '@/utils/formatters';

type PnlMode = 'Single Day' | 'Date Range';

export default function ProfitLossScreen() {
  const { colors } = useAppTheme();
  const { hasRole } = useAuth();
  const canAccess = hasRole('admin', 'accountant');

  const today = getTodayISO();
  const [mode, setMode] = useState<PnlMode>('Single Day');
  const [selectedDate, setSelectedDate] = useState(today);
  const [startDate, setStartDate] = useState(`${getMonthPrefix(today)}-01`);
  const [endDate, setEndDate] = useState(today);

  const [stats, setStats] = useState<DailyStats>(emptyDailyStats(today));
  const [days, setDays] = useState<DailyStats[]>([]);
  const [loading, setLoading] = useState(false);

  const loadReport = useCallback(async () => {
    if (!canAccess) return;
    setLoading(true);
    try {
      if (mode === 'Single Day') {
        const day = await fetchDailyStats(selectedDate);
        setStats(day);
        setDays([]);
      } else {
        const res = await fetchDailyStatsRange(startDate, endDate);
        setStats(res.summary);
        setDays(res.days);
      }
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load P&L');
    } finally {
      setLoading(false);
    }
  }, [canAccess, mode, selectedDate, startDate, endDate]);

  useFocusEffect(
    useCallback(() => {
      loadReport();
    }, [loadReport])
  );

  if (!canAccess) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <AppHeader title="Daily Loss & Profit" onBack={() => router.back()} />
        <View style={styles.denied}>
          <Text style={[styles.deniedText, { color: colors.danger }]}>
            Access restricted to Admin and Accountant roles.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const grossMargin = roundMoney(stats.totalSales - stats.totalPurchases);
  const netProfitLoss = roundMoney(grossMargin - stats.totalExpenses);
  const maxBar = Math.max(stats.totalSales, stats.totalPurchases, stats.totalExpenses, 1);

  const dateLabel =
    mode === 'Single Day'
      ? formatDateDisplay(selectedDate)
      : `${formatDateDisplay(startDate)} to ${formatDateDisplay(endDate)}`;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Loss & Profit (P&L)"
        subtitle="Spark aggregated daily summary"
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ChipSelector<PnlMode>
          options={['Single Day', 'Date Range'] as const}
          value={mode}
          onChange={setMode}
        />

        {mode === 'Single Day' ? (
          <Card>
            <View style={styles.dayNav}>
              <Pressable
                onPress={() => setSelectedDate((d) => shiftDateISO(d, -1))}
                style={[styles.navBtn, { backgroundColor: colors.backgroundElement }]}>
                <ChevronLeft size={20} color={colors.text} />
              </Pressable>
              <View style={{ alignItems: 'center' }}>
                <Text style={[styles.dayText, { color: colors.text }]}>
                  {formatDateDisplay(selectedDate)}
                </Text>
                <Text style={[styles.daySub, { color: colors.textMuted }]}>{selectedDate}</Text>
              </View>
              <Pressable
                onPress={() => setSelectedDate((d) => shiftDateISO(d, 1))}
                style={[styles.navBtn, { backgroundColor: colors.backgroundElement }]}>
                <ChevronRight size={20} color={colors.text} />
              </Pressable>
            </View>
          </Card>
        ) : (
          <Card>
            <View style={styles.presetRow}>
              <Pressable
                onPress={() => {
                  setStartDate(shiftDateISO(today, -6));
                  setEndDate(today);
                }}
                style={[styles.presetChip, { backgroundColor: colors.backgroundElement }]}>
                <Text style={[styles.presetText, { color: colors.text }]}>Last 7 Days</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setStartDate(`${getMonthPrefix(today)}-01`);
                  setEndDate(today);
                }}
                style={[styles.presetChip, { backgroundColor: colors.backgroundElement }]}>
                <Text style={[styles.presetText, { color: colors.text }]}>This Month</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setStartDate(shiftDateISO(today, -29));
                  setEndDate(today);
                }}
                style={[styles.presetChip, { backgroundColor: colors.backgroundElement }]}>
                <Text style={[styles.presetText, { color: colors.text }]}>30 Days</Text>
              </Pressable>
            </View>
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <FieldInput label="Start Date" value={startDate} onChangeText={setStartDate} />
              </View>
              <View style={{ flex: 1 }}>
                <FieldInput label="End Date" value={endDate} onChangeText={setEndDate} />
              </View>
            </View>
            <PrimaryButton title="Apply Range" onPress={loadReport} loading={loading} />
          </Card>
        )}

        <Card
          style={{
            backgroundColor: netProfitLoss >= 0 ? colors.successSoft : colors.dangerSoft,
            borderColor: netProfitLoss >= 0 ? colors.success : colors.danger,
          }}>
          <Text
            style={[
              styles.netLabel,
              { color: netProfitLoss >= 0 ? colors.success : colors.danger },
            ]}>
            {netProfitLoss >= 0 ? 'NET PROFIT' : 'NET LOSS'} ({dateLabel})
          </Text>
          <Text
            style={[
              styles.netValue,
              { color: netProfitLoss >= 0 ? colors.success : colors.danger },
            ]}>
            {formatCurrency(netProfitLoss)}
          </Text>
          <Text style={[styles.grossSub, { color: colors.textSecondary }]}>
            Gross Trading Margin (Sales − Purchases): {formatCurrency(grossMargin)}
          </Text>
        </Card>

        <View style={styles.grid}>
          <StatTile
            label="Total Sales"
            value={formatCurrency(stats.totalSales)}
            tone="success"
            sublabel={`${stats.salesCount} invoices`}
          />
          <StatTile
            label="Total Purchases"
            value={formatCurrency(stats.totalPurchases)}
            tone="accent"
            sublabel={`${stats.purchaseCount} bills`}
          />
          <StatTile
            label="Daily Expenses"
            value={formatCurrency(stats.totalExpenses)}
            tone="danger"
            sublabel={`${stats.expenseCount} entries`}
          />
          <StatTile
            label="Gross Margin"
            value={formatCurrency(grossMargin)}
            tone={grossMargin >= 0 ? 'success' : 'danger'}
          />
        </View>

        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Visual Breakdown</Text>
          {[
            { label: 'Sales', val: stats.totalSales, color: colors.success },
            { label: 'Purchases', val: stats.totalPurchases, color: colors.accent },
            { label: 'Expenses', val: stats.totalExpenses, color: colors.danger },
          ].map((row) => (
            <View key={row.label} style={styles.barRow}>
              <View style={styles.barTop}>
                <Text style={[styles.barName, { color: colors.textSecondary }]}>{row.label}</Text>
                <Text style={[styles.barVal, { color: row.color }]}>{formatCurrency(row.val)}</Text>
              </View>
              <View style={[styles.track, { backgroundColor: colors.backgroundElement }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      backgroundColor: row.color,
                      width: `${Math.min(100, Math.round((row.val / maxBar) * 100))}%`,
                    },
                  ]}
                />
              </View>
            </View>
          ))}
        </Card>

        <PrimaryButton
          title="Share Daily Report PDF"
          onPress={() =>
            shareDailyPnlPdf('Daily Loss & Profit Report', dateLabel, stats).catch((e) =>
              Alert.alert('PDF Error', e instanceof Error ? e.message : 'PDF failed')
            )
          }
          variant="accent"
          icon={<Share2 size={18} color="#FFFFFF" />}
        />

        {days.length > 0 ? (
          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Day-by-Day Breakdown</Text>
            {days.map((d) => {
              const dayNet = roundMoney(d.totalSales - d.totalPurchases - d.totalExpenses);
              return (
                <View key={d.date} style={[styles.dayItem, { borderTopColor: colors.border }]}>
                  <Text style={[styles.dayItemDate, { color: colors.text }]}>
                    {formatDateDisplay(d.date)}
                  </Text>
                  <Text
                    style={[
                      styles.dayItemNet,
                      { color: dayNet >= 0 ? colors.success : colors.danger },
                    ]}>
                    {formatCurrency(dayNet)}
                  </Text>
                </View>
              );
            })}
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  denied: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  deniedText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  scroll: { padding: 16, gap: 14, paddingBottom: 36 },
  dayNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: { fontSize: 18, fontWeight: '800' },
  daySub: { fontSize: 12 },
  presetRow: { flexDirection: 'row', gap: 8 },
  presetChip: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  presetText: { fontSize: 12, fontWeight: '700' },
  twoCol: { flexDirection: 'row', gap: 10 },
  netLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  netValue: { fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
  grossSub: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  barRow: { gap: 5 },
  barTop: { flexDirection: 'row', justifyContent: 'space-between' },
  barName: { fontSize: 13, fontWeight: '600' },
  barVal: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  track: { height: 10, borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99 },
  dayItem: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dayItemDate: { fontSize: 14, fontWeight: '600' },
  dayItemNet: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
