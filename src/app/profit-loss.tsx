import { router, useFocusEffect } from 'expo-router';
import {
  AlertTriangle,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Receipt,
  Share2,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { useCompany } from '@/context/CompanyContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme } from '@/context/ThemeContext';
import { shareDailyPnlPdf } from '@/services/pdfService';
import {
  emptyDailyStats,
  fetchDetailedPnlReport,
} from '@/services/tradingService';
import type { DetailedPnlReport } from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  formatWeight,
  getMonthPrefix,
  getTodayISO,
  roundMoney,
  shiftDateISO,
} from '@/utils/formatters';

type PnlMode = 'Single Day' | 'Date Range';

function createEmptyReport(date: string): DetailedPnlReport {
  return {
    startDate: date,
    endDate: date,
    stats: emptyDailyStats(date),
    days: [],
    purchases: [],
    sales: [],
    expenses: [],
    purchasedByUnit: { Quintal: 0, Ton: 0, Kg: 0 },
    soldByUnit: { Quintal: 0, Ton: 0, Kg: 0 },
    stockSummary: [],
    expensesByCategory: [],
    totalPurchaseOtherCharges: 0,
    totalPurchaseBalanceDue: 0,
    totalSaleGstAmount: 0,
    totalSaleBalanceDue: 0,
  };
}

export default function ProfitLossScreen() {
  const { colors } = useAppTheme();
  const { hasRole } = useAuth();
  const { activeCompany, activeCompanyId } = useCompany();
  const { showAlert } = useDialog();
  const canAccess = hasRole('admin', 'accountant');

  const today = getTodayISO();
  const [mode, setMode] = useState<PnlMode>('Single Day');
  const [selectedDate, setSelectedDate] = useState(today);
  const [startDate, setStartDate] = useState(`${getMonthPrefix(today)}-01`);
  const [endDate, setEndDate] = useState(today);

  const [report, setReport] = useState<DetailedPnlReport>(() => createEmptyReport(today));
  const [loading, setLoading] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);

  const [showStock, setShowStock] = useState(true);
  const [showExpenses, setShowExpenses] = useState(true);
  const [showPurchases, setShowPurchases] = useState(true);
  const [showSales, setShowSales] = useState(true);

  const loadReport = useCallback(async () => {
    if (!canAccess) return;
    setLoading(true);
    try {
      const from = mode === 'Single Day' ? selectedDate : startDate;
      const to = mode === 'Single Day' ? selectedDate : endDate;
      const res = await fetchDetailedPnlReport(from, to, activeCompanyId);
      setReport(res);
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Failed to load P&L', 'danger');
    } finally {
      setLoading(false);
    }
  }, [canAccess, mode, selectedDate, startDate, endDate, activeCompanyId, showAlert]);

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

  const { stats, days } = report;
  const grossMargin = roundMoney(stats.totalSales - stats.totalPurchases);
  const netProfitLoss = roundMoney(grossMargin - stats.totalExpenses);
  const maxBar = Math.max(stats.totalSales, stats.totalPurchases, stats.totalExpenses, 1);

  const dateLabel =
    mode === 'Single Day'
      ? formatDateDisplay(selectedDate)
      : `${formatDateDisplay(startDate)} to ${formatDateDisplay(endDate)}`;

  const unitRows = (['Ton', 'Quintal', 'Kg'] as const).filter(
    (u) => report.soldByUnit[u] > 0 || report.purchasedByUnit[u] > 0
  );

  const handleSharePdf = async () => {
    setSharingPdf(true);
    try {
      await shareDailyPnlPdf('Daily Loss & Profit Report', dateLabel, report, activeCompany);
    } catch (e) {
      showAlert('PDF Error', e instanceof Error ? e.message : 'PDF failed', 'danger');
    } finally {
      setSharingPdf(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Loss & Profit (P&L)"
        subtitle={`${activeCompany.name} • Detailed P&L`}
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
            Gross Margin (Sales − Purchases): {formatCurrency(grossMargin)}
          </Text>
        </Card>

        <View style={styles.grid}>
          <StatTile
            label="Total Sales"
            value={formatCurrency(stats.totalSales)}
            tone="success"
            sublabel={`${stats.salesCount} bills • Due ${formatCurrency(report.totalSaleBalanceDue)}`}
          />
          <StatTile
            label="Total Purchases"
            value={formatCurrency(stats.totalPurchases)}
            tone="accent"
            sublabel={`${stats.purchaseCount} bills • Due ${formatCurrency(report.totalPurchaseBalanceDue)}`}
          />
          <StatTile
            label="Daily Expenses"
            value={formatCurrency(stats.totalExpenses)}
            tone="danger"
            sublabel={`${stats.expenseCount} entries`}
          />
          <StatTile
            label="GST & Charges"
            value={formatCurrency(report.totalSaleGstAmount)}
            tone="default"
            sublabel={`Pur. charges: ${formatCurrency(report.totalPurchaseOtherCharges)}`}
          />
        </View>

        {/* Quantity Sold & Purchased by Unit */}
        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Total Quantity (Sold vs Purchased)
          </Text>
          {unitRows.length === 0 ? (
            <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
              No commodity weight movement in this period.
            </Text>
          ) : (
            unitRows.map((u) => (
              <View key={u} style={[styles.unitRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.unitName, { color: colors.text }]}>{u}</Text>
                <View style={styles.unitMetrics}>
                  <Text style={[styles.unitVal, { color: colors.accent }]}>
                    In: {formatWeight(report.purchasedByUnit[u], u)}
                  </Text>
                  <Text style={[styles.unitVal, { color: colors.success }]}>
                    Sold: {formatWeight(report.soldByUnit[u], u)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </Card>

        {/* Visual Breakdown */}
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
          title={sharingPdf ? 'Generating Detailed PDF...' : 'Share Full Detailed P&L PDF'}
          onPress={handleSharePdf}
          loading={sharingPdf}
          variant="accent"
          icon={<Share2 size={18} color="#FFFFFF" />}
        />

        {/* 1. Stock Gone, Remaining & Shortage */}
        <Card>
          <Pressable
            onPress={() => setShowStock((v) => !v)}
            style={styles.sectionToggle}>
            <View style={styles.sectionHeadLeft}>
              <Boxes size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Stock Gone, Remaining &amp; Shortage ({report.stockSummary.length})
              </Text>
            </View>
            {showStock ? (
              <ChevronUp size={18} color={colors.textMuted} />
            ) : (
              <ChevronDown size={18} color={colors.textMuted} />
            )}
          </Pressable>

          {showStock ? (
            report.stockSummary.length === 0 ? (
              <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
                No inventory items recorded yet.
              </Text>
            ) : (
              report.stockSummary.map((row) => {
                const shortage = row.shortageQty > 0 || row.remainingStock <= 0;
                return (
                  <View key={row.itemId} style={[styles.detailCard, { borderTopColor: colors.border }]}>
                    <View style={styles.detailTop}>
                      <Text style={[styles.detailTitle, { color: colors.text }]}>
                        {row.itemName} ({row.unit})
                      </Text>
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor: shortage
                              ? colors.dangerSoft
                              : row.isLowOrOutOfStock
                                ? colors.warningSoft
                                : colors.successSoft,
                          },
                        ]}>
                        {shortage ? <AlertTriangle size={12} color={colors.danger} /> : null}
                        <Text
                          style={[
                            styles.badgeText,
                            {
                              color: shortage
                                ? colors.danger
                                : row.isLowOrOutOfStock
                                  ? colors.warning
                                  : colors.success,
                            },
                          ]}>
                          {row.shortageQty > 0
                            ? `Shortage ${formatWeight(row.shortageQty, row.unit)}`
                            : row.remainingStock <= 0
                              ? 'Out of Stock'
                              : `Rem: ${formatWeight(row.remainingStock, row.unit)}`}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.kvGrid}>
                      <Text style={[styles.kvItem, { color: colors.textSecondary }]}>
                        Purchased: <Text style={{ color: colors.accent, fontWeight: '700' }}>{formatWeight(row.purchasedQty, row.unit)}</Text> ({row.purchaseBillsCount} bills)
                      </Text>
                      <Text style={[styles.kvItem, { color: colors.textSecondary }]}>
                        Gone/Sold: <Text style={{ color: colors.success, fontWeight: '700' }}>{formatWeight(row.soldQty, row.unit)}</Text> ({row.salesBillsCount} bills)
                      </Text>
                      <Text style={[styles.kvItem, { color: colors.textSecondary }]}>
                        Period Net: <Text style={{ color: row.periodNetQty >= 0 ? colors.success : colors.danger, fontWeight: '700' }}>
                          {row.periodNetQty > 0 ? '+' : ''}{formatWeight(row.periodNetQty, row.unit)}
                        </Text>
                      </Text>
                      <Text style={[styles.kvItem, { color: colors.textSecondary }]}>
                        Remaining: <Text style={{ color: colors.text, fontWeight: '800' }}>{formatWeight(row.remainingStock, row.unit)}</Text>
                      </Text>
                    </View>
                  </View>
                );
              })
            )
          ) : null}
        </Card>

        {/* 2. Expenses Details */}
        <Card>
          <Pressable
            onPress={() => setShowExpenses((v) => !v)}
            style={styles.sectionToggle}>
            <View style={styles.sectionHeadLeft}>
              <Receipt size={18} color={colors.danger} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Expense Details ({report.expenses.length})
              </Text>
            </View>
            {showExpenses ? (
              <ChevronUp size={18} color={colors.textMuted} />
            ) : (
              <ChevronDown size={18} color={colors.textMuted} />
            )}
          </Pressable>

          {showExpenses ? (
            report.expenses.length === 0 ? (
              <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
                No expenses recorded in this period.
              </Text>
            ) : (
              <View style={styles.subSection}>
                {report.expensesByCategory.map((cat) => (
                  <View key={cat.category} style={[styles.catRow, { borderTopColor: colors.border }]}>
                    <Text style={[styles.catName, { color: colors.text }]}>
                      {cat.category} ({cat.count})
                    </Text>
                    <Text style={[styles.catAmt, { color: colors.danger }]}>
                      {formatCurrency(cat.totalAmount)}
                    </Text>
                  </View>
                ))}

                <Text style={[styles.subHeading, { color: colors.textMuted }]}>
                  ITEMIZED EXPENSES
                </Text>
                {report.expenses.map((e) => (
                  <View key={e.id} style={[styles.detailCard, { borderTopColor: colors.border }]}>
                    <View style={styles.detailTop}>
                      <Text style={[styles.detailTitle, { color: colors.text }]}>
                        {e.category} • {e.paymentMode}
                      </Text>
                      <Text style={[styles.detailAmt, { color: colors.danger }]}>
                        {formatCurrency(e.amount)}
                      </Text>
                    </View>
                    <Text style={[styles.detailSub, { color: colors.textSecondary }]}>
                      {e.description}
                    </Text>
                    <Text style={[styles.detailMeta, { color: colors.textMuted }]}>
                      {formatDateDisplay(e.date)} • {e.createdByName}
                    </Text>
                  </View>
                ))}
              </View>
            )
          ) : null}
        </Card>

        {/* 3. Detailed Purchase Register */}
        <Card>
          <Pressable
            onPress={() => setShowPurchases((v) => !v)}
            style={styles.sectionToggle}>
            <View style={styles.sectionHeadLeft}>
              <ShoppingCart size={18} color={colors.accent} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Purchase Entries ({report.purchases.length})
              </Text>
            </View>
            {showPurchases ? (
              <ChevronUp size={18} color={colors.textMuted} />
            ) : (
              <ChevronDown size={18} color={colors.textMuted} />
            )}
          </Pressable>

          {showPurchases ? (
            report.purchases.length === 0 ? (
              <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
                No purchase bills in this period.
              </Text>
            ) : (
              report.purchases.map((p) => (
                <View key={p.id} style={[styles.detailCard, { borderTopColor: colors.border }]}>
                  <View style={styles.detailTop}>
                    <Text style={[styles.detailTitle, { color: colors.primary }]}>
                      {p.billNumber} • {p.partyName}
                    </Text>
                    <Text style={[styles.detailAmt, { color: colors.accent }]}>
                      {formatCurrency(p.totalAmount)}
                    </Text>
                  </View>
                  <Text style={[styles.detailSub, { color: colors.text }]}>
                    {p.stocking} • {formatWeight(p.weightOfLoad, p.unit)} @ {formatCurrency(p.rate)}
                  </Text>
                  <Text style={[styles.detailMeta, { color: colors.textMuted }]}>
                    {formatDateDisplay(p.date)} • {p.vehicleNumber} • Paid {formatCurrency(p.paidAmount)} • Due {formatCurrency(p.balanceAmount)}
                  </Text>
                </View>
              ))
            )
          ) : null}
        </Card>

        {/* 4. Detailed Sales Register */}
        <Card>
          <Pressable
            onPress={() => setShowSales((v) => !v)}
            style={styles.sectionToggle}>
            <View style={styles.sectionHeadLeft}>
              <TrendingUp size={18} color={colors.success} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Sell Entries ({report.sales.length})
              </Text>
            </View>
            {showSales ? (
              <ChevronUp size={18} color={colors.textMuted} />
            ) : (
              <ChevronDown size={18} color={colors.textMuted} />
            )}
          </Pressable>

          {showSales ? (
            report.sales.length === 0 ? (
              <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
                No sell bills in this period.
              </Text>
            ) : (
              report.sales.map((s) => (
                <View key={s.id} style={[styles.detailCard, { borderTopColor: colors.border }]}>
                  <View style={styles.detailTop}>
                    <Text style={[styles.detailTitle, { color: colors.success }]}>
                      {s.billNumber} • {s.partyName}
                    </Text>
                    <Text style={[styles.detailAmt, { color: colors.success }]}>
                      {formatCurrency(s.totalAmount)}
                    </Text>
                  </View>
                  <Text style={[styles.detailSub, { color: colors.text }]}>
                    {s.particular} • HSN {s.hsnCode} • {formatWeight(s.weightOfLoad, s.unit)} @ {formatCurrency(s.rate)}
                  </Text>
                  <Text style={[styles.detailMeta, { color: colors.textMuted }]}>
                    {formatDateDisplay(s.date)} • {s.vehicleNumber} • GST {formatCurrency(s.gstAmount)} • Recvd {formatCurrency(s.receivedAmount)} • Due {formatCurrency(s.balanceAmount)}
                  </Text>
                </View>
              ))
            )
          ) : null}
        </Card>

        {days.length > 0 ? (
          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Day-by-Day Net P&amp;L</Text>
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
  cardTitle: { fontSize: 15, fontWeight: '800', flex: 1 },
  emptyLine: { fontSize: 13 },
  unitRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  unitName: { fontSize: 14, fontWeight: '800' },
  unitMetrics: { flexDirection: 'row', gap: 14 },
  unitVal: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  barRow: { gap: 5 },
  barTop: { flexDirection: 'row', justifyContent: 'space-between' },
  barName: { fontSize: 13, fontWeight: '600' },
  barVal: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  track: { height: 10, borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99 },
  sectionToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionHeadLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  detailCard: { borderTopWidth: 1, paddingTop: 10, gap: 4 },
  detailTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  detailTitle: { fontSize: 13, fontWeight: '800', flex: 1 },
  detailAmt: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  detailSub: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  detailMeta: { fontSize: 11, fontVariant: ['tabular-nums'] },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  kvGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  kvItem: { width: '48%', fontSize: 12, fontVariant: ['tabular-nums'] },
  subSection: { gap: 8 },
  catRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  catName: { fontSize: 13, fontWeight: '700' },
  catAmt: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  subHeading: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginTop: 6 },
  dayItem: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dayItemDate: { fontSize: 14, fontWeight: '600' },
  dayItemNet: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
