import { router, useFocusEffect } from 'expo-router';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Search,
  Share2,
  Users,
} from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { sharePartyBillRecordsPdf } from '@/services/pdfService';
import { fetchPartyBillRecordsReport } from '@/services/tradingService';
import type {
  PartyBillRecordRow,
  PartyBillRecordsReport,
  PartyBillRecordsTotals,
  PartyType,
} from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  getMonthPrefix,
  getTodayISO,
  roundMoney,
  shiftDateISO,
} from '@/utils/formatters';

type RangePreset = 'Today' | '7 Days' | 'Month' | 'Year' | 'Custom';
type ScopeFilter = 'Active in Period' | 'All Parties';
type TypeFilter = 'All Types' | PartyType;

function emptyReport(date: string): PartyBillRecordsReport {
  return {
    startDate: date,
    endDate: date,
    rows: [],
    totals: {
      uniquePartiesCount: 0,
      activePartiesCount: 0,
      receivablePartiesCount: 0,
      payablePartiesCount: 0,
      settledPartiesCount: 0,
      totalYetToReceive: 0,
      totalYetToSettlePayable: 0,
      netHisaabBalance: 0,
      periodTotalSales: 0,
      periodTotalSalesReceived: 0,
      periodTotalPurchases: 0,
      periodTotalPurchasePaid: 0,
      periodTotalAdvanceGiven: 0,
      periodTotalJamaReceived: 0,
      periodTotalServiceDue: 0,
    },
  };
}

function computeTotals(rows: PartyBillRecordRow[]): PartyBillRecordsTotals {
  const t = rows.reduce<PartyBillRecordsTotals>(
    (acc, r) => {
      acc.uniquePartiesCount += 1;
      if (r.hasPeriodActivity) acc.activePartiesCount += 1;
      if (r.currentBalance > 0) acc.receivablePartiesCount += 1;
      else if (r.currentBalance < 0) acc.payablePartiesCount += 1;
      else acc.settledPartiesCount += 1;

      acc.totalYetToReceive = roundMoney(acc.totalYetToReceive + r.yetToReceive);
      acc.totalYetToSettlePayable = roundMoney(acc.totalYetToSettlePayable + r.yetToSettlePayable);
      acc.periodTotalSales = roundMoney(acc.periodTotalSales + r.periodSalesAmount);
      acc.periodTotalSalesReceived = roundMoney(acc.periodTotalSalesReceived + r.periodSalesReceived);
      acc.periodTotalPurchases = roundMoney(acc.periodTotalPurchases + r.periodPurchaseAmount);
      acc.periodTotalPurchasePaid = roundMoney(acc.periodTotalPurchasePaid + r.periodPurchasePaid);
      acc.periodTotalAdvanceGiven = roundMoney(acc.periodTotalAdvanceGiven + r.periodAdvanceGiven);
      acc.periodTotalJamaReceived = roundMoney(acc.periodTotalJamaReceived + r.periodJamaReceived);
      acc.periodTotalServiceDue = roundMoney(acc.periodTotalServiceDue + r.periodServiceDue);
      return acc;
    },
    {
      uniquePartiesCount: 0,
      activePartiesCount: 0,
      receivablePartiesCount: 0,
      payablePartiesCount: 0,
      settledPartiesCount: 0,
      totalYetToReceive: 0,
      totalYetToSettlePayable: 0,
      netHisaabBalance: 0,
      periodTotalSales: 0,
      periodTotalSalesReceived: 0,
      periodTotalPurchases: 0,
      periodTotalPurchasePaid: 0,
      periodTotalAdvanceGiven: 0,
      periodTotalJamaReceived: 0,
      periodTotalServiceDue: 0,
    }
  );
  t.netHisaabBalance = roundMoney(t.totalYetToReceive - t.totalYetToSettlePayable);
  return t;
}

export default function PartyBillRecordScreen() {
  const { colors } = useAppTheme();
  const { activeCompany, activeCompanyId } = useCompany();
  const { showAlert } = useDialog();

  const today = getTodayISO();
  const [preset, setPreset] = useState<RangePreset>('Today');
  const [dayDate, setDayDate] = useState(today);
  const [customStart, setCustomStart] = useState(`${getMonthPrefix(today)}-01`);
  const [customEnd, setCustomEnd] = useState(today);

  const [scope, setScope] = useState<ScopeFilter>('Active in Period');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All Types');
  const [search, setSearch] = useState('');
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  const [report, setReport] = useState<PartyBillRecordsReport>(() => emptyReport(today));
  const [loading, setLoading] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);

  const dateRange = useMemo(() => {
    if (preset === 'Today') return { from: dayDate, to: dayDate };
    if (preset === '7 Days') return { from: shiftDateISO(today, -6), to: today };
    if (preset === 'Month') return { from: `${getMonthPrefix(today)}-01`, to: today };
    if (preset === 'Year') return { from: `${today.slice(0, 4)}-01-01`, to: today };
    return { from: customStart, to: customEnd };
  }, [preset, dayDate, today, customStart, customEnd]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchPartyBillRecordsReport(dateRange.from, dateRange.to, activeCompanyId);
      setReport(res);
    } catch (err) {
      showAlert(
        'Error',
        err instanceof Error ? err.message : 'Failed to load party bill records',
        'danger'
      );
    } finally {
      setLoading(false);
    }
  }, [dateRange.from, dateRange.to, activeCompanyId, showAlert]);

  useFocusEffect(
    useCallback(() => {
      loadReport();
    }, [loadReport])
  );

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return report.rows.filter((r) => {
      if (scope === 'Active in Period' && !r.hasPeriodActivity) return false;
      if (typeFilter !== 'All Types' && r.partyType !== typeFilter) return false;
      if (!q) return true;
      return (
        r.partyName.toLowerCase().includes(q) ||
        r.villageCity.toLowerCase().includes(q) ||
        (r.vehicleNumber ?? '').toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        r.stockSummaryLines.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [report.rows, scope, typeFilter, search]);

  const visibleTotals = useMemo(() => computeTotals(visibleRows), [visibleRows]);

  const dateLabel =
    dateRange.from === dateRange.to
      ? formatDateDisplay(dateRange.from)
      : `${formatDateDisplay(dateRange.from)} to ${formatDateDisplay(dateRange.to)}`;

  const handleSharePdf = async () => {
    setSharingPdf(true);
    try {
      await sharePartyBillRecordsPdf(
        'Party Bill Record (Total Hisaab-Kitab)',
        dateLabel,
        visibleRows,
        visibleTotals,
        activeCompany
      );
    } catch (err) {
      showAlert('PDF Error', err instanceof Error ? err.message : 'Failed to share PDF', 'danger');
    } finally {
      setSharingPdf(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Party Bill Record"
        subtitle={`${activeCompany.name} • Total Hisaab-Kitab`}
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ChipSelector<RangePreset>
          label="Filter Period"
          options={['Today', '7 Days', 'Month', 'Year', 'Custom'] as const}
          value={preset}
          onChange={setPreset}
        />

        {preset === 'Today' ? (
          <Card>
            <View style={styles.dayNav}>
              <Pressable
                onPress={() => setDayDate((d) => shiftDateISO(d, -1))}
                style={[styles.navBtn, { backgroundColor: colors.backgroundElement }]}>
                <ChevronLeft size={20} color={colors.text} />
              </Pressable>
              <View style={{ alignItems: 'center' }}>
                <Text style={[styles.dayText, { color: colors.text }]}>
                  {formatDateDisplay(dayDate)}
                </Text>
                <Text style={[styles.daySub, { color: colors.textMuted }]}>{dayDate}</Text>
              </View>
              <Pressable
                onPress={() => setDayDate((d) => shiftDateISO(d, 1))}
                style={[styles.navBtn, { backgroundColor: colors.backgroundElement }]}>
                <ChevronRight size={20} color={colors.text} />
              </Pressable>
            </View>
          </Card>
        ) : preset === 'Custom' ? (
          <Card>
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <FieldInput label="Start Date" value={customStart} onChangeText={setCustomStart} />
              </View>
              <View style={{ flex: 1 }}>
                <FieldInput label="End Date" value={customEnd} onChangeText={setCustomEnd} />
              </View>
            </View>
            <PrimaryButton title="Apply Custom Dates" onPress={loadReport} loading={loading} />
          </Card>
        ) : null}

        <View style={styles.statsGrid}>
          <StatTile
            label="Unique Parties"
            value={String(visibleTotals.uniquePartiesCount)}
            tone="default"
            sublabel={`${visibleTotals.activePartiesCount} active in range`}
          />
          <StatTile
            label="Yet To Receive"
            value={formatCurrency(visibleTotals.totalYetToReceive)}
            tone="success"
            sublabel={`${visibleTotals.receivablePartiesCount} parties`}
          />
          <StatTile
            label="Payable / Settle"
            value={formatCurrency(visibleTotals.totalYetToSettlePayable)}
            tone="danger"
            sublabel={`${visibleTotals.payablePartiesCount} parties`}
          />
          <StatTile
            label="Advance / Salary"
            value={formatCurrency(visibleTotals.periodTotalAdvanceGiven)}
            tone="accent"
            sublabel={`Jama: ${formatCurrency(visibleTotals.periodTotalJamaReceived)}`}
          />
        </View>

        <Card>
          <ChipSelector<ScopeFilter>
            label="Show Parties"
            options={['Active in Period', 'All Parties'] as const}
            value={scope}
            onChange={setScope}
          />
          <ChipSelector<TypeFilter>
            label="Category (Party / Labour / Driver)"
            options={['All Types', 'Customer', 'Supplier', 'Both', 'Labour', 'Driver/Vehicle'] as const}
            value={typeFilter}
            onChange={setTypeFilter}
          />
          <View
            style={[
              styles.searchBox,
              { backgroundColor: colors.inputBg, borderColor: colors.border },
            ]}>
            <Search size={17} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search party, labour, vehicle, village, stock..."
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.text }]}
            />
          </View>
        </Card>

        <PrimaryButton
          title={sharingPdf ? 'Generating Hisaab PDF...' : 'Share Party Bill Record PDF'}
          onPress={handleSharePdf}
          loading={sharingPdf}
          variant="accent"
          icon={<Share2 size={18} color="#FFFFFF" />}
        />

        <View style={styles.sectionHead}>
          <Users size={18} color={colors.primary} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Parties ({visibleRows.length}) • {dateLabel}
          </Text>
        </View>

        {visibleRows.length === 0 ? (
          <Card>
            <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
              No matching party records for {dateLabel}. Switch &quot;Show Parties&quot; to &quot;All Parties&quot; to view unsettled opening balances.
            </Text>
          </Card>
        ) : (
          visibleRows.map((row) => {
            const isExpanded = !!expandedMap[row.partyId];
            const isRec = row.currentBalance > 0;
            const isPay = row.currentBalance < 0;
            const balColor = isRec ? colors.success : isPay ? colors.danger : colors.textMuted;
            const balBg = isRec
              ? colors.successSoft
              : isPay
                ? colors.dangerSoft
                : colors.backgroundElement;

            return (
              <Card key={row.partyId}>
                <Pressable
                  onPress={() =>
                    setExpandedMap((prev) => ({
                      ...prev,
                      [row.partyId]: !prev[row.partyId],
                    }))
                  }
                  style={styles.partyTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.partyName, { color: colors.text }]}>
                      {row.partyName}
                    </Text>
                    <Text style={[styles.partySub, { color: colors.textSecondary }]}>
                      {row.partyType}
                      {row.vehicleNumber ? ` • ${row.vehicleNumber}` : ''}
                      {row.villageCity ? ` • ${row.villageCity}` : ''}
                      {row.lastDate ? ` • Last: ${formatDateDisplay(row.lastDate)}` : ''}
                    </Text>
                  </View>
                  <View style={[styles.balPill, { backgroundColor: balBg }]}>
                    <Text style={[styles.balAmt, { color: balColor }]}>
                      {formatCurrency(Math.abs(row.currentBalance))}
                    </Text>
                    <Text style={[styles.balLbl, { color: balColor }]}>
                      {isRec ? 'YET TO RECEIVE' : isPay ? 'TO SETTLE' : 'SETTLED'}
                    </Text>
                  </View>
                  {isExpanded ? (
                    <ChevronUp size={18} color={colors.textMuted} />
                  ) : (
                    <ChevronDown size={18} color={colors.textMuted} />
                  )}
                </Pressable>

                {row.stockSummaryLines.length > 0 ? (
                  <View style={[styles.stockBox, { backgroundColor: colors.inputBg }]}>
                    <Text style={[styles.stockBoxTitle, { color: colors.textMuted }]}>
                      STOCK BOUGHT / SOLD IN PERIOD
                    </Text>
                    {row.stockSummaryLines.map((line, i) => (
                      <Text key={i} style={[styles.stockLine, { color: colors.text }]}>
                        • {line}
                      </Text>
                    ))}
                  </View>
                ) : null}

                <View style={styles.miniGrid}>
                  <Text style={[styles.miniItem, { color: colors.textSecondary }]}>
                    Sale: <Text style={{ color: colors.success, fontWeight: '700' }}>{formatCurrency(row.periodSalesAmount)}</Text>
                  </Text>
                  <Text style={[styles.miniItem, { color: colors.textSecondary }]}>
                    Purchase: <Text style={{ color: colors.accent, fontWeight: '700' }}>{formatCurrency(row.periodPurchaseAmount)}</Text>
                  </Text>
                  <Text style={[styles.miniItem, { color: colors.textSecondary }]}>
                    Adv/Paid: <Text style={{ color: colors.danger, fontWeight: '700' }}>{formatCurrency(row.periodAdvanceGiven)}</Text>
                  </Text>
                  <Text style={[styles.miniItem, { color: colors.textSecondary }]}>
                    Jama Recvd: <Text style={{ color: colors.success, fontWeight: '700' }}>{formatCurrency(row.periodJamaReceived)}</Text>
                  </Text>
                  {row.periodServiceDue > 0 ? (
                    <Text style={[styles.miniItem, { color: colors.textSecondary }]}>
                      Work/Wage Due: <Text style={{ color: colors.danger, fontWeight: '700' }}>{formatCurrency(row.periodServiceDue)}</Text>
                    </Text>
                  ) : null}
                </View>

                {isExpanded ? (
                  <View style={[styles.expandedBlock, { borderTopColor: colors.border }]}>
                    {row.activities.length === 0 ? (
                      <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
                        No transactions in this selected date range (carrying unsettled balance).
                      </Text>
                    ) : (
                      row.activities.map((act) => (
                        <View key={act.id} style={[styles.actRow, { borderTopColor: colors.border }]}>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.actTitle, { color: colors.text }]}>
                              {act.billNumber ? `${act.billNumber} • ` : ''}
                              {act.title}
                            </Text>
                            {act.stockInfo ? (
                              <Text style={[styles.actSub, { color: colors.textSecondary }]}>
                                {act.stockInfo}
                              </Text>
                            ) : null}
                            <Text style={[styles.actDate, { color: colors.textMuted }]}>
                              {formatDateDisplay(act.date)}
                              {act.paymentMode ? ` • ${act.paymentMode}` : ''}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.actAmt,
                              {
                                color:
                                  act.kind === 'SALE' || act.kind === 'JAMA_RECEIVED'
                                    ? colors.success
                                    : colors.danger,
                              },
                            ]}>
                            {formatCurrency(act.amount)}
                          </Text>
                        </View>
                      ))
                    )}

                    <Pressable
                      onPress={() => router.push(`/party/${row.partyId}`)}
                      style={[styles.openLedgerBtn, { backgroundColor: colors.backgroundElement }]}>
                      <BookOpen size={15} color={colors.primary} />
                      <Text style={[styles.openLedgerText, { color: colors.primary }]}>
                        Open Full Party Ledger / Edit &amp; Settle
                      </Text>
                      <ExternalLink size={14} color={colors.primary} />
                    </Pressable>
                  </View>
                ) : null}
              </Card>
            );
          })
        )}

        {/* Final Calculations Card at bottom */}
        <Card style={{ borderColor: colors.primary }}>
          <Text style={[styles.calcTitle, { color: colors.text }]}>
            Final Calculations ({dateLabel})
          </Text>
          <View style={[styles.calcRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.calcLabel, { color: colors.textSecondary }]}>Unique Parties</Text>
            <Text style={[styles.calcVal, { color: colors.text }]}>
              {visibleTotals.uniquePartiesCount}
            </Text>
          </View>
          <View style={[styles.calcRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.calcLabel, { color: colors.textSecondary }]}>Period Sales / Purchases</Text>
            <Text style={[styles.calcVal, { color: colors.text }]}>
              {formatCurrency(visibleTotals.periodTotalSales)} / {formatCurrency(visibleTotals.periodTotalPurchases)}
            </Text>
          </View>
          <View style={[styles.calcRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.calcLabel, { color: colors.textSecondary }]}>Advance Paid / Work-Wage Due</Text>
            <Text style={[styles.calcVal, { color: colors.text }]}>
              {formatCurrency(visibleTotals.periodTotalAdvanceGiven)} / {formatCurrency(visibleTotals.periodTotalServiceDue)}
            </Text>
          </View>
          <View style={[styles.calcRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.calcLabel, { color: colors.textSecondary }]}>Total Yet To Receive</Text>
            <Text style={[styles.calcVal, { color: colors.success }]}>
              {formatCurrency(visibleTotals.totalYetToReceive)}
            </Text>
          </View>
          <View style={[styles.calcRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.calcLabel, { color: colors.textSecondary }]}>Total Payable / To Settle</Text>
            <Text style={[styles.calcVal, { color: colors.danger }]}>
              {formatCurrency(visibleTotals.totalYetToSettlePayable)}
            </Text>
          </View>
          <View style={[styles.calcRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.calcLabel, { color: colors.text, fontWeight: '800' }]}>
              Net Hisaab-Kitab Balance
            </Text>
            <Text
              style={[
                styles.calcGrand,
                {
                  color:
                    visibleTotals.netHisaabBalance >= 0 ? colors.success : colors.danger,
                },
              ]}>
              {formatCurrency(visibleTotals.netHisaabBalance)}
            </Text>
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 36 },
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
  twoCol: { flexDirection: 'row', gap: 10 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 46,
  },
  searchInput: { flex: 1, fontSize: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  sectionTitle: { fontSize: 15, fontWeight: '800', flex: 1 },
  emptyLine: { fontSize: 13, lineHeight: 19 },
  partyTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  partyName: { fontSize: 15, fontWeight: '800' },
  partySub: { fontSize: 12, marginTop: 2 },
  balPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9,
    alignItems: 'flex-end',
  },
  balAmt: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  balLbl: { fontSize: 9, fontWeight: '800' },
  stockBox: { borderRadius: 10, padding: 10, gap: 3 },
  stockBoxTitle: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  stockLine: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  miniGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniItem: { width: '48%', fontSize: 12, fontVariant: ['tabular-nums'] },
  expandedBlock: { borderTopWidth: 1, paddingTop: 10, gap: 8 },
  actRow: { borderTopWidth: 1, paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  actTitle: { fontSize: 13, fontWeight: '700' },
  actSub: { fontSize: 12, marginTop: 1, fontVariant: ['tabular-nums'] },
  actDate: { fontSize: 11, marginTop: 1 },
  actAmt: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  openLedgerBtn: {
    height: 42,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  openLedgerText: { fontSize: 13, fontWeight: '800' },
  calcTitle: { fontSize: 16, fontWeight: '800' },
  calcRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  calcLabel: { fontSize: 13, fontWeight: '600' },
  calcVal: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  calcGrand: { fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
