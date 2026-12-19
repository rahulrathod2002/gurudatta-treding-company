import { router, useFocusEffect } from 'expo-router';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Share2,
  Truck,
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
import { useCompany } from '@/context/CompanyContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme } from '@/context/ThemeContext';
import { shareStockStatementPdf } from '@/services/pdfService';
import { fetchStockStatementReport } from '@/services/tradingService';
import type { StockStatementReport } from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  formatWeight,
  getMonthPrefix,
  getTodayISO,
  shiftDateISO,
} from '@/utils/formatters';

type FilterMode = 'Single Day' | 'Date Range';

function emptyReport(date: string): StockStatementReport {
  return {
    startDate: date,
    endDate: date,
    purchasedByUnit: { Quintal: 0, Ton: 0, Kg: 0 },
    soldByUnit: { Quintal: 0, Ton: 0, Kg: 0 },
    totalPurchaseCount: 0,
    totalSalesCount: 0,
    items: [],
    movements: [],
  };
}

export default function StockStatementScreen() {
  const { colors } = useAppTheme();
  const { activeCompany, activeCompanyId } = useCompany();
  const { showAlert } = useDialog();

  const today = getTodayISO();
  const [mode, setMode] = useState<FilterMode>('Single Day');
  const [selectedDate, setSelectedDate] = useState(today);
  const [startDate, setStartDate] = useState(`${getMonthPrefix(today)}-01`);
  const [endDate, setEndDate] = useState(today);

  const [report, setReport] = useState<StockStatementReport>(() => emptyReport(today));
  const [loading, setLoading] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [showMovements, setShowMovements] = useState(true);

  const loadStatement = useCallback(async () => {
    setLoading(true);
    try {
      const from = mode === 'Single Day' ? selectedDate : startDate;
      const to = mode === 'Single Day' ? selectedDate : endDate;
      const res = await fetchStockStatementReport(from, to, activeCompanyId);
      setReport(res);
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Failed to load stock statement', 'danger');
    } finally {
      setLoading(false);
    }
  }, [mode, selectedDate, startDate, endDate, activeCompanyId, showAlert]);

  useFocusEffect(
    useCallback(() => {
      loadStatement();
    }, [loadStatement])
  );

  const dateLabel =
    mode === 'Single Day'
      ? formatDateDisplay(selectedDate)
      : `${formatDateDisplay(startDate)} to ${formatDateDisplay(endDate)}`;

  const unitRows = (['Ton', 'Quintal', 'Kg'] as const).filter(
    (u) => report.purchasedByUnit[u] > 0 || report.soldByUnit[u] > 0
  );

  const lowOrShortageCount = report.items.filter(
    (i) => i.shortageQty > 0 || i.remainingStock <= 5
  ).length;

  const handleSharePdf = async () => {
    setSharingPdf(true);
    try {
      await shareStockStatementPdf('Stock Statement Report', dateLabel, report, activeCompany);
    } catch (err) {
      showAlert('PDF Error', err instanceof Error ? err.message : 'Failed to generate PDF', 'danger');
    } finally {
      setSharingPdf(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Stock Statement"
        subtitle={`${activeCompany.name} • Inward, Outward & Available`}
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ChipSelector<FilterMode>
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
            <PrimaryButton title="Apply Filter" onPress={loadStatement} loading={loading} />
          </Card>
        )}

        <View style={styles.statsGrid}>
          <StatTile
            label="Inward Bills"
            value={String(report.totalPurchaseCount)}
            tone="accent"
            sublabel="Stock received"
          />
          <StatTile
            label="Outward Bills"
            value={String(report.totalSalesCount)}
            tone="success"
            sublabel="Stock sold/gone"
          />
          <StatTile
            label="Commodities"
            value={String(report.items.length)}
            tone="default"
            sublabel="Tracked lots"
          />
          <StatTile
            label="Low / Shortage"
            value={String(lowOrShortageCount)}
            tone={lowOrShortageCount > 0 ? 'danger' : 'success'}
            sublabel="Needs restock"
          />
        </View>

        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Quantity Received vs Sold ({dateLabel})
          </Text>
          {unitRows.length === 0 ? (
            <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
              No inward or outward stock movement in this period.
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

        <PrimaryButton
          title={sharingPdf ? 'Generating PDF...' : 'Share Stock Statement PDF'}
          onPress={handleSharePdf}
          loading={sharingPdf}
          variant="accent"
          icon={<Share2 size={18} color="#FFFFFF" />}
        />

        {/* Commodity-by-Commodity Who Sent & Who Sold To + Available Stock */}
        <View style={styles.sectionHeadRow}>
          <Boxes size={18} color={colors.primary} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Commodity Stock Details ({report.items.length})
          </Text>
        </View>

        {report.items.length === 0 ? (
          <Card>
            <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
              No inventory or stock entries yet for {activeCompany.name}.
            </Text>
          </Card>
        ) : (
          report.items.map((item) => {
            const isDanger = item.shortageQty > 0 || item.remainingStock <= 0;
            return (
              <Card key={item.itemId}>
                <View style={styles.itemHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemName, { color: colors.text }]}>
                      {item.itemName} ({item.unit})
                    </Text>
                    <Text style={[styles.itemMeta, { color: colors.textSecondary }]}>
                      In: {formatWeight(item.purchasedQty, item.unit)} • Sold:{' '}
                      {formatWeight(item.soldQty, item.unit)} • Net:{' '}
                      {item.periodNetQty > 0 ? '+' : ''}
                      {formatWeight(item.periodNetQty, item.unit)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.availPill,
                      {
                        backgroundColor: isDanger
                          ? colors.dangerSoft
                          : item.isLowOrOutOfStock
                            ? colors.warningSoft
                            : colors.successSoft,
                      },
                    ]}>
                    {isDanger ? <AlertTriangle size={12} color={colors.danger} /> : null}
                    <Text
                      style={[
                        styles.availText,
                        {
                          color: isDanger
                            ? colors.danger
                            : item.isLowOrOutOfStock
                              ? colors.warning
                              : colors.success,
                        },
                      ]}>
                      Avail: {formatWeight(item.remainingStock, item.unit)}
                    </Text>
                  </View>
                </View>

                {/* Who Sent (Suppliers) */}
                <View style={[styles.partyBlock, { borderTopColor: colors.border }]}>
                  <Text style={[styles.partyBlockTitle, { color: colors.accent }]}>
                    WHO SENT / SUPPLIERS ({item.suppliers.length})
                  </Text>
                  {item.suppliers.length === 0 ? (
                    <Text style={[styles.noneText, { color: colors.textMuted }]}>
                      No inward purchases in this period.
                    </Text>
                  ) : (
                    item.suppliers.map((sup) => (
                      <View key={sup.partyId} style={styles.partyRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.partyName, { color: colors.text }]}>
                            {sup.partyName} ({sup.billsCount} bill{sup.billsCount === 1 ? '' : 's'})
                          </Text>
                          {sup.vehicles.length > 0 ? (
                            <Text style={[styles.vehicleText, { color: colors.textMuted }]}>
                              Vehicles: {sup.vehicles.join(', ')}
                            </Text>
                          ) : null}
                        </View>
                        <Text style={[styles.partyQty, { color: colors.accent }]}>
                          +{formatWeight(sup.totalQty, item.unit)}
                        </Text>
                      </View>
                    ))
                  )}
                </View>

                {/* Who Sold To (Buyers) */}
                <View style={[styles.partyBlock, { borderTopColor: colors.border }]}>
                  <Text style={[styles.partyBlockTitle, { color: colors.success }]}>
                    WHO SOLD TO / CUSTOMERS ({item.buyers.length})
                  </Text>
                  {item.buyers.length === 0 ? (
                    <Text style={[styles.noneText, { color: colors.textMuted }]}>
                      No outward sales in this period.
                    </Text>
                  ) : (
                    item.buyers.map((buy) => (
                      <View key={buy.partyId} style={styles.partyRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.partyName, { color: colors.text }]}>
                            {buy.partyName} ({buy.billsCount} bill{buy.billsCount === 1 ? '' : 's'})
                          </Text>
                          {buy.vehicles.length > 0 ? (
                            <Text style={[styles.vehicleText, { color: colors.textMuted }]}>
                              Vehicles: {buy.vehicles.join(', ')}
                            </Text>
                          ) : null}
                        </View>
                        <Text style={[styles.partyQty, { color: colors.success }]}>
                          -{formatWeight(buy.totalQty, item.unit)}
                        </Text>
                      </View>
                    ))
                  )}
                </View>
              </Card>
            );
          })
        )}

        {/* Chronological Stock Movement Log */}
        <Card>
          <Pressable
            onPress={() => setShowMovements((v) => !v)}
            style={styles.toggleRow}>
            <View style={styles.toggleLeft}>
              <Truck size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Inward / Outward Register ({report.movements.length})
              </Text>
            </View>
            {showMovements ? (
              <ChevronUp size={18} color={colors.textMuted} />
            ) : (
              <ChevronDown size={18} color={colors.textMuted} />
            )}
          </Pressable>

          {showMovements ? (
            report.movements.length === 0 ? (
              <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
                No stock movements recorded in this period.
              </Text>
            ) : (
              report.movements.map((m) => {
                const isIn = m.kind === 'INWARD';
                return (
                  <View key={m.id} style={[styles.movRow, { borderTopColor: colors.border }]}>
                    <View
                      style={[
                        styles.movIcon,
                        { backgroundColor: isIn ? colors.accentSoft : colors.successSoft },
                      ]}>
                      {isIn ? (
                        <ArrowDownLeft size={15} color={colors.accent} />
                      ) : (
                        <ArrowUpRight size={15} color={colors.success} />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.movTitle, { color: colors.text }]}>
                        {m.billNumber} • {m.itemName}
                      </Text>
                      <Text style={[styles.movSub, { color: colors.textSecondary }]}>
                        {isIn ? 'From' : 'To'}: {m.partyName} • {m.vehicleNumber}
                      </Text>
                      <Text style={[styles.movMeta, { color: colors.textMuted }]}>
                        {formatDateDisplay(m.date)} • {formatCurrency(m.totalAmount)}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.movQty,
                        { color: isIn ? colors.accent : colors.success },
                      ]}>
                      {isIn ? '+' : '-'}
                      {formatWeight(m.qty, m.unit)}
                    </Text>
                  </View>
                );
              })
            )
          ) : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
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
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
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
  sectionHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  itemName: { fontSize: 16, fontWeight: '800' },
  itemMeta: { fontSize: 12, marginTop: 3, fontVariant: ['tabular-nums'] },
  availPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  availText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  partyBlock: { borderTopWidth: 1, paddingTop: 10, gap: 6 },
  partyBlockTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  noneText: { fontSize: 12 },
  partyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  partyName: { fontSize: 13, fontWeight: '700' },
  vehicleText: { fontSize: 11 },
  partyQty: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  toggleLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  movRow: { borderTopWidth: 1, paddingTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  movIcon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  movTitle: { fontSize: 13, fontWeight: '800' },
  movSub: { fontSize: 12, marginTop: 1 },
  movMeta: { fontSize: 11, marginTop: 1, fontVariant: ['tabular-nums'] },
  movQty: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
