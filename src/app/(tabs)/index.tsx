import { useFocusEffect, router } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Boxes,
  Plus,
  Receipt,
  RefreshCw,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/ui/AppHeader';
import { Card, StatTile } from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useCompany } from '@/context/CompanyContext';
import { useAppTheme } from '@/context/ThemeContext';
import {
  emptyDailyStats,
  fetchDailyStats,
  fetchInventoryList,
  getCachedDailyStats,
  getCachedInventory,
} from '@/services/tradingService';
import type { DailyStats, InventoryItem } from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  formatWeight,
  getTodayISO,
  roundMoney,
} from '@/utils/formatters';

export default function DashboardScreen() {
  const { colors } = useAppTheme();
  const { user, hasRole } = useAuth();
  const { activeCompany, activeCompanyId } = useCompany();
  const canViewPnl = hasRole('admin', 'accountant');

  const today = getTodayISO();
  const [stats, setStats] = useState<DailyStats>(emptyDailyStats(today));
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [cachedStats, cachedInv] = await Promise.all([
        canViewPnl
          ? getCachedDailyStats(today, activeCompanyId)
          : Promise.resolve(emptyDailyStats(today)),
        getCachedInventory(activeCompanyId),
      ]);
      if (canViewPnl) setStats(cachedStats);
      setInventory(cachedInv);

      const [freshStats, freshInv] = await Promise.all([
        canViewPnl
          ? fetchDailyStats(today, activeCompanyId)
          : Promise.resolve(emptyDailyStats(today)),
        fetchInventoryList(activeCompanyId),
      ]);
      if (canViewPnl) setStats(freshStats);
      setInventory(freshInv);
    } catch {
      // Keep cached data if offline
    }
  }, [canViewPnl, today, activeCompanyId]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const grossMargin = roundMoney(stats.totalSales - stats.totalPurchases);
  const netPnl = roundMoney(grossMargin - stats.totalExpenses);
  const maxBar = Math.max(stats.totalSales, stats.totalPurchases + stats.totalExpenses, 1);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title={activeCompany.name}
        subtitle={`${user?.displayName ?? 'Staff'} • ${(user?.role ?? 'operator').toUpperCase()}`}
        showCompanyBadge
        rightSlot={
          <Pressable
            onPress={onRefresh}
            style={[styles.refreshBtn, { backgroundColor: colors.backgroundElement }]}>
            <RefreshCw size={18} color={colors.text} />
          </Pressable>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        <View style={styles.dateRow}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Today • {formatDateDisplay(today)}
          </Text>
          <Text style={[styles.sparkTag, { color: colors.textMuted }]}>Spark Aggregated</Text>
        </View>

        {canViewPnl ? (
          <>
            <View style={styles.statsGrid}>
              <StatTile
                label="Today's Sales"
                value={formatCurrency(stats.totalSales)}
                tone="success"
                sublabel={`${stats.salesCount} bill${stats.salesCount === 1 ? '' : 's'}`}
              />
              <StatTile
                label="Today's Purchases"
                value={formatCurrency(stats.totalPurchases)}
                tone="accent"
                sublabel={`${stats.purchaseCount} bill${stats.purchaseCount === 1 ? '' : 's'}`}
              />
              <StatTile
                label="Daily Expenses"
                value={formatCurrency(stats.totalExpenses)}
                tone="danger"
                sublabel={`${stats.expenseCount} entr${stats.expenseCount === 1 ? 'y' : 'ies'}`}
              />
              <StatTile
                label="Net Profit / Loss"
                value={formatCurrency(netPnl)}
                tone={netPnl >= 0 ? 'success' : 'danger'}
                sublabel={`Gross: ${formatCurrency(grossMargin)}`}
              />
            </View>

            <Card>
              <View style={styles.cardTitleRow}>
                <BarChart3 size={18} color={colors.primary} />
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Today&apos;s Cashflow Breakdown
                </Text>
              </View>

              <View style={styles.barGroup}>
                <View style={styles.barLabelRow}>
                  <Text style={[styles.barLabel, { color: colors.textSecondary }]}>Sales</Text>
                  <Text style={[styles.barNum, { color: colors.success }]}>
                    {formatCurrency(stats.totalSales)}
                  </Text>
                </View>
                <View style={[styles.barTrack, { backgroundColor: colors.backgroundElement }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        backgroundColor: colors.success,
                        width: `${Math.min(100, Math.round((stats.totalSales / maxBar) * 100))}%`,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.barGroup}>
                <View style={styles.barLabelRow}>
                  <Text style={[styles.barLabel, { color: colors.textSecondary }]}>Purchases</Text>
                  <Text style={[styles.barNum, { color: colors.accent }]}>
                    {formatCurrency(stats.totalPurchases)}
                  </Text>
                </View>
                <View style={[styles.barTrack, { backgroundColor: colors.backgroundElement }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        backgroundColor: colors.accent,
                        width: `${Math.min(
                          100,
                          Math.round((stats.totalPurchases / maxBar) * 100)
                        )}%`,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.barGroup}>
                <View style={styles.barLabelRow}>
                  <Text style={[styles.barLabel, { color: colors.textSecondary }]}>Expenses</Text>
                  <Text style={[styles.barNum, { color: colors.danger }]}>
                    {formatCurrency(stats.totalExpenses)}
                  </Text>
                </View>
                <View style={[styles.barTrack, { backgroundColor: colors.backgroundElement }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        backgroundColor: colors.danger,
                        width: `${Math.min(
                          100,
                          Math.round((stats.totalExpenses / maxBar) * 100)
                        )}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            </Card>
          </>
        ) : (
          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Operator Workspace</Text>
            <Text style={[styles.operatorHint, { color: colors.textSecondary }]}>
              Create Purchase &amp; Sell bills, inspect stock quantities, and manage Party entries.
            </Text>
          </Card>
        )}

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Quick Actions</Text>
        <View style={styles.actionsGrid}>
          <Pressable
            onPress={() => router.push('/(tabs)/purchase')}
            style={({ pressed }) => [
              styles.actionCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}>
            <View style={[styles.actionIcon, { backgroundColor: colors.accentSoft }]}>
              <ArrowDownLeft size={20} color={colors.accent} />
            </View>
            <Text style={[styles.actionText, { color: colors.text }]}>+ Purchase Bill</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(tabs)/sales')}
            style={({ pressed }) => [
              styles.actionCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}>
            <View style={[styles.actionIcon, { backgroundColor: colors.successSoft }]}>
              <ArrowUpRight size={20} color={colors.success} />
            </View>
            <Text style={[styles.actionText, { color: colors.text }]}>+ Sell Bill</Text>
          </Pressable>

          {canViewPnl ? (
            <Pressable
              onPress={() => router.push('/expenses')}
              style={({ pressed }) => [
                styles.actionCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <View style={[styles.actionIcon, { backgroundColor: colors.dangerSoft }]}>
                <Receipt size={20} color={colors.danger} />
              </View>
              <Text style={[styles.actionText, { color: colors.text }]}>+ Daily Expense</Text>
            </Pressable>
          ) : null}

          {canViewPnl ? (
            <Pressable
              onPress={() => router.push('/profit-loss')}
              style={({ pressed }) => [
                styles.actionCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <View style={[styles.actionIcon, { backgroundColor: colors.backgroundElement }]}>
                <BarChart3 size={20} color={colors.primary} />
              </View>
              <Text style={[styles.actionText, { color: colors.text }]}>P&amp;L Report</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => router.push('/stock-statement')}
            style={({ pressed }) => [
              styles.actionCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}>
            <View style={[styles.actionIcon, { backgroundColor: colors.accentSoft }]}>
              <Boxes size={20} color={colors.accent} />
            </View>
            <Text style={[styles.actionText, { color: colors.text }]}>Stock Statement</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/party-bills')}
            style={({ pressed }) => [
              styles.actionCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}>
            <View style={[styles.actionIcon, { backgroundColor: colors.backgroundElement }]}>
              <BookOpen size={20} color={colors.primary} />
            </View>
            <Text style={[styles.actionText, { color: colors.text }]}>Party Bill Record</Text>
          </Pressable>
        </View>

        <Card>
          <View style={styles.invHeader}>
            <View style={styles.cardTitleRow}>
              <Boxes size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>Live Stock Summary</Text>
            </View>
            <Pressable onPress={() => router.push('/inventory')} style={styles.seeAllBtn}>
              <Plus size={14} color={colors.primary} />
              <Text style={[styles.seeAllText, { color: colors.primary }]}>Manage</Text>
            </Pressable>
          </View>

          {inventory.length === 0 ? (
            <Text style={[styles.emptyStock, { color: colors.textMuted }]}>
              No stock items yet. Creating a Purchase automatically adds stock.
            </Text>
          ) : (
            inventory.slice(0, 6).map((item) => (
              <View
                key={item.id}
                style={[styles.stockRow, { borderTopColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.stockName, { color: colors.text }]}>{item.name}</Text>
                  <Text style={[styles.stockRate, { color: colors.textMuted }]}>
                    Last rate: {formatCurrency(item.lastRate)} / {item.unit}
                  </Text>
                </View>
                <View
                  style={[
                    styles.stockBadge,
                    {
                      backgroundColor:
                        item.currentStock <= 5 ? colors.warningSoft : colors.successSoft,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.stockQty,
                      {
                        color: item.currentStock <= 5 ? colors.warning : colors.success,
                      },
                    ]}>
                    {formatWeight(item.currentStock, item.unit)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  refreshBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  sparkTag: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  barGroup: {
    gap: 5,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  barLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  barNum: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 10,
    borderRadius: 99,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 99,
  },
  operatorHint: {
    fontSize: 14,
    lineHeight: 20,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  actionCard: {
    flex: 1,
    minWidth: '46%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  invHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 4,
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyStock: {
    fontSize: 13,
    lineHeight: 19,
  },
  stockRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  stockName: {
    fontSize: 14,
    fontWeight: '700',
  },
  stockRate: {
    fontSize: 12,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  stockBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  stockQty: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
