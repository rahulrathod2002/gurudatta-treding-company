import { useFocusEffect } from 'expo-router';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { AlertTriangle, ChevronDown, FileText, Share2, Trash2 } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PartyPickerModal } from '@/components/PartyPickerModal';
import { AppHeader } from '@/components/ui/AppHeader';
import {
  Card,
  ChipSelector,
  FieldInput,
  PrimaryButton,
} from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { saleSchema } from '@/schemas/validation';
import { shareSaleBillPdf } from '@/services/pdfService';
import {
  createSale,
  deleteSale,
  fetchInventoryList,
  fetchPartiesPage,
  fetchSalesPage,
  InsufficientStockError,
} from '@/services/tradingService';
import type { InventoryItem, Party, SaleEntry, WeightUnit } from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  formatWeight,
  getTodayISO,
  roundMoney,
} from '@/utils/formatters';

export default function SalesScreen() {
  const { colors } = useAppTheme();
  const { user, hasRole } = useAuth();
  const isAdmin = hasRole('admin');

  const [tab, setTab] = useState<'new' | 'history'>('new');
  const [parties, setParties] = useState<Party[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Form state
  const [date, setDate] = useState(getTodayISO());
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);
  const [selectedInv, setSelectedInv] = useState<InventoryItem | null>(null);
  const [particular, setParticular] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [weightStr, setWeightStr] = useState('');
  const [unit, setUnit] = useState<WeightUnit>('Quintal');
  const [rateStr, setRateStr] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [gstPercentStr, setGstPercentStr] = useState('0');
  const [receivedAmountStr, setReceivedAmountStr] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // History state
  const [sales, setSales] = useState<SaleEntry[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [sharingId, setSharingId] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    try {
      const [partyPage, invList, salesPage] = await Promise.all([
        fetchPartiesPage(),
        fetchInventoryList(),
        fetchSalesPage(),
      ]);
      setParties(partyPage.items);
      setInventory(invList);
      setSales(salesPage.items);
      setCursor(salesPage.lastDoc);
      setHasMore(salesPage.hasMore);
    } catch {
      // Offline resilient
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadInitial();
    }, [loadInitial])
  );

  const calc = useMemo(() => {
    const w = parseFloat(weightStr) || 0;
    const r = parseFloat(rateStr) || 0;
    const gstPct = parseFloat(gstPercentStr) || 0;
    const rec = parseFloat(receivedAmountStr) || 0;
    const amount = roundMoney(w * r);
    const gstAmount = roundMoney((amount * gstPct) / 100);
    const totalAmount = roundMoney(amount + gstAmount);
    const balanceAmount = roundMoney(totalAmount - rec);
    return { amount, gstAmount, totalAmount, balanceAmount, weight: w };
  }, [weightStr, rateStr, gstPercentStr, receivedAmountStr]);

  const lowStockWarning =
    selectedInv !== null && calc.weight > 0 && calc.weight > selectedInv.currentStock;

  const submitSale = async (allowNegative: boolean) => {
    if (!user) return;
    const parsed = saleSchema.safeParse({
      date,
      particular,
      inventoryItemId: selectedInv?.id ?? '',
      partyId: selectedParty?.id ?? '',
      partyName: selectedParty?.name ?? '',
      vehicleNumber,
      weightOfLoad: weightStr,
      unit,
      rate: rateStr,
      hsnCode,
      gstPercent: gstPercentStr || '0',
      receivedAmount: receivedAmountStr || '0',
      notes,
    });

    if (!parsed.success) {
      Alert.alert('Validation Error', parsed.error.issues[0]?.message ?? 'Check form fields');
      return;
    }

    setSaving(true);
    try {
      const created = await createSale(parsed.data, user, allowNegative);
      setParticular('');
      setVehicleNumber('');
      setWeightStr('');
      setRateStr('');
      setReceivedAmountStr('0');
      setNotes('');
      await loadInitial();

      Alert.alert(
        'Sell Bill Saved',
        `Invoice ${created.billNumber} saved to Firestore. You can share its PDF anytime from Sales History.`,
        [
          { text: 'OK' },
          {
            text: 'View History',
            onPress: () => setTab('history'),
          },
        ]
      );
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        Alert.alert(
          'Insufficient Stock Warning',
          `Available stock is only ${formatWeight(err.available, err.unit)}. Do you still want to record this sale?`,
          [
            { text: 'Adjust Weight', style: 'cancel' },
            { text: 'Proceed Anyway', onPress: () => submitSale(true) },
          ]
        );
      } else {
        Alert.alert('Save Failed', err instanceof Error ? err.message : 'Could not save sale');
      }
    } finally {
      setSaving(false);
    }
  };

  const loadMore = async () => {
    if (!hasMore || loadingList || !cursor) return;
    setLoadingList(true);
    try {
      const page = await fetchSalesPage(cursor);
      setSales((prev) => [...prev, ...page.items]);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } finally {
      setLoadingList(false);
    }
  };

  const confirmDelete = (item: SaleEntry) => {
    if (!isAdmin) return;
    Alert.alert(
      'Delete Sell Bill?',
      `Delete ${item.billNumber} (${formatCurrency(item.totalAmount)})? Stock and party balance will be restored.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteSale(item);
              await loadInitial();
            } catch (err) {
              Alert.alert('Error', err instanceof Error ? err.message : 'Delete failed');
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Sell Entry"
        subtitle="HSN Sell Invoice & automatic stock deduction"
      />

      <View style={[styles.modeBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => setTab('new')}
          style={[
            styles.modeBtn,
            { backgroundColor: tab === 'new' ? colors.primary : colors.backgroundElement },
          ]}>
          <Text style={[styles.modeText, { color: tab === 'new' ? '#FFFFFF' : colors.textSecondary }]}>
            + New Sale
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('history')}
          style={[
            styles.modeBtn,
            { backgroundColor: tab === 'history' ? colors.primary : colors.backgroundElement },
          ]}>
          <Text
            style={[
              styles.modeText,
              { color: tab === 'history' ? '#FFFFFF' : colors.textSecondary },
            ]}>
            Sales History ({sales.length})
          </Text>
        </Pressable>
      </View>

      {tab === 'new' ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Card>
              <FieldInput
                label="Date (YYYY-MM-DD)"
                value={date}
                onChangeText={setDate}
                placeholder="2026-12-17"
              />

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  Customer / Party
                </Text>
                <Pressable
                  onPress={() => setPickerOpen(true)}
                  style={[
                    styles.selectorBtn,
                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                  ]}>
                  <Text
                    style={[
                      styles.selectorText,
                      { color: selectedParty ? colors.text : colors.textMuted },
                    ]}>
                    {selectedParty
                      ? `${selectedParty.name} (${selectedParty.villageCity})`
                      : 'Tap to select or add customer'}
                  </Text>
                  <ChevronDown size={18} color={colors.textMuted} />
                </Pressable>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  Select Stock Item (Deducts Inventory)
                </Text>
                {inventory.length === 0 ? (
                  <Text style={[styles.noStockHint, { color: colors.danger }]}>
                    No inventory items available. Add a Purchase or Inventory item first.
                  </Text>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.quickRow}>
                      {inventory.map((inv) => {
                        const active = selectedInv?.id === inv.id;
                        return (
                          <Pressable
                            key={inv.id}
                            onPress={() => {
                              setSelectedInv(inv);
                              setParticular(inv.name);
                              setUnit(inv.unit);
                              if (inv.hsnCode) setHsnCode(inv.hsnCode);
                              if (!rateStr && inv.lastRate > 0) setRateStr(String(inv.lastRate));
                            }}
                            style={[
                              styles.invChip,
                              {
                                backgroundColor: active ? colors.successSoft : colors.inputBg,
                                borderColor: active ? colors.success : colors.border,
                              },
                            ]}>
                            <Text
                              style={[
                                styles.invChipTitle,
                                { color: active ? colors.success : colors.text },
                              ]}>
                              {inv.name}
                            </Text>
                            <Text style={[styles.invChipSub, { color: colors.textMuted }]}>
                              Stock: {formatWeight(inv.currentStock, inv.unit)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                )}
              </View>

              <FieldInput
                label="Particular (Item Description)"
                value={particular}
                onChangeText={setParticular}
                placeholder="e.g. Soybean Grade A"
              />

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <FieldInput
                    label="HSN Code *"
                    value={hsnCode}
                    onChangeText={setHsnCode}
                    placeholder="e.g. 1201"
                    keyboardType="number-pad"
                    numeric
                  />
                </View>
                <View style={styles.col}>
                  <FieldInput
                    label="GST %"
                    value={gstPercentStr}
                    onChangeText={setGstPercentStr}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    numeric
                  />
                </View>
              </View>

              <FieldInput
                label="Vehicle Number"
                value={vehicleNumber}
                onChangeText={(v) => setVehicleNumber(v.toUpperCase())}
                placeholder="e.g. MH12AB1234"
                autoCapitalize="characters"
              />

              <ChipSelector
                label="Weight Unit"
                options={['Quintal', 'Ton', 'Kg'] as const}
                value={unit}
                onChange={setUnit}
              />

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <FieldInput
                    label={`Weight (${unit})`}
                    value={weightStr}
                    onChangeText={setWeightStr}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    numeric
                  />
                </View>
                <View style={styles.col}>
                  <FieldInput
                    label={`Rate (₹ / ${unit})`}
                    value={rateStr}
                    onChangeText={setRateStr}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    numeric
                  />
                </View>
              </View>

              {lowStockWarning && selectedInv ? (
                <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
                  <AlertTriangle size={16} color={colors.warning} />
                  <Text style={[styles.warnText, { color: colors.warning }]}>
                    Entered weight exceeds available stock (
                    {formatWeight(selectedInv.currentStock, selectedInv.unit)}).
                  </Text>
                </View>
              ) : null}

              <FieldInput
                label="Received Amount Now (₹)"
                value={receivedAmountStr}
                onChangeText={setReceivedAmountStr}
                placeholder="0"
                keyboardType="decimal-pad"
                numeric
              />

              <FieldInput
                label="Notes (Optional)"
                value={notes}
                onChangeText={setNotes}
                placeholder="Transport / delivery remarks..."
                multiline
              />
            </Card>

            <Card style={{ borderColor: colors.success }}>
              <View style={styles.sumRow}>
                <Text style={[styles.sumLabel, { color: colors.textSecondary }]}>
                  Taxable Amount
                </Text>
                <Text style={[styles.sumVal, { color: colors.text }]}>
                  {formatCurrency(calc.amount)}
                </Text>
              </View>
              <View style={styles.sumRow}>
                <Text style={[styles.sumLabel, { color: colors.textSecondary }]}>GST Amount</Text>
                <Text style={[styles.sumVal, { color: colors.text }]}>
                  {formatCurrency(calc.gstAmount)}
                </Text>
              </View>
              <View style={styles.sumRow}>
                <Text style={[styles.sumLabel, { color: colors.text }]}>Grand Total</Text>
                <Text style={[styles.sumGrand, { color: colors.success }]}>
                  {formatCurrency(calc.totalAmount)}
                </Text>
              </View>
              <View style={styles.sumRow}>
                <Text style={[styles.sumLabel, { color: colors.textSecondary }]}>
                  Receivable Balance
                </Text>
                <Text style={[styles.sumVal, { color: colors.accent }]}>
                  {formatCurrency(calc.balanceAmount)}
                </Text>
              </View>

              <PrimaryButton
                title="Save Sale & Generate Sell Bill"
                onPress={() => submitSale(false)}
                loading={saving}
                icon={<FileText size={18} color="#FFFFFF" />}
              />
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <FlatList
          data={sales}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listScroll}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: colors.textMuted }]}>
              No sell bills recorded yet.
            </Text>
          }
          ListFooterComponent={
            hasMore ? (
              <PrimaryButton
                title={loadingList ? 'Loading...' : 'Load More (25)'}
                onPress={loadMore}
                variant="outline"
                loading={loadingList}
              />
            ) : undefined
          }
          renderItem={({ item }) => (
            <Card>
              <View style={styles.billTop}>
                <View>
                  <Text style={[styles.billNo, { color: colors.success }]}>{item.billNumber}</Text>
                  <Text style={[styles.billDate, { color: colors.textMuted }]}>
                    {formatDateDisplay(item.date)} • HSN {item.hsnCode} • {item.vehicleNumber}
                  </Text>
                </View>
                <Text style={[styles.billTotal, { color: colors.text }]}>
                  {formatCurrency(item.totalAmount)}
                </Text>
              </View>

              <Text style={[styles.billParty, { color: colors.text }]}>{item.partyName}</Text>
              <Text style={[styles.billMeta, { color: colors.textSecondary }]}>
                {item.particular} • {formatWeight(item.weightOfLoad, item.unit)} @{' '}
                {formatCurrency(item.rate)}
              </Text>

              <View style={styles.billActions}>
                <Pressable
                  disabled={sharingId !== null}
                  onPress={async () => {
                    setSharingId(item.id);
                    try {
                      await shareSaleBillPdf(item);
                    } catch (e) {
                      Alert.alert('PDF Error', e instanceof Error ? e.message : 'PDF failed');
                    } finally {
                      setSharingId(null);
                    }
                  }}
                  style={[
                    styles.pdfBtn,
                    {
                      backgroundColor: colors.successSoft,
                      opacity: sharingId === item.id ? 0.6 : 1,
                    },
                  ]}>
                  <Share2 size={15} color={colors.success} />
                  <Text style={[styles.pdfText, { color: colors.success }]}>
                    {sharingId === item.id ? 'Generating PDF...' : 'Share Sell Bill PDF'}
                  </Text>
                </Pressable>
                {isAdmin ? (
                  <Pressable
                    onPress={() => confirmDelete(item)}
                    style={[styles.delBtn, { backgroundColor: colors.dangerSoft }]}>
                    <Trash2 size={16} color={colors.danger} />
                  </Pressable>
                ) : null}
              </View>
            </Card>
          )}
        />
      )}

      <PartyPickerModal
        visible={pickerOpen}
        parties={parties}
        defaultNewType="Customer"
        onClose={() => setPickerOpen(false)}
        onSelect={setSelectedParty}
        onPartyCreated={(p) => setParties((prev) => [p, ...prev])}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  modeBar: {
    flexDirection: 'row',
    padding: 10,
    gap: 10,
    borderBottomWidth: 1,
  },
  modeBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: { fontSize: 13, fontWeight: '800' },
  scroll: { padding: 16, gap: 14, paddingBottom: 36 },
  listScroll: { padding: 16, gap: 12, paddingBottom: 36 },
  fieldGroup: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600' },
  selectorBtn: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectorText: { fontSize: 15, fontWeight: '600', flex: 1 },
  noStockHint: { fontSize: 13, fontWeight: '600' },
  quickRow: { flexDirection: 'row', gap: 8 },
  invChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    gap: 2,
  },
  invChipTitle: { fontSize: 13, fontWeight: '700' },
  invChipSub: { fontSize: 11, fontVariant: ['tabular-nums'] },
  twoCol: { flexDirection: 'row', gap: 10 },
  col: { flex: 1 },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
  },
  warnText: { flex: 1, fontSize: 12, fontWeight: '700' },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sumLabel: { fontSize: 14, fontWeight: '600' },
  sumVal: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sumGrand: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14 },
  billTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  billNo: { fontSize: 15, fontWeight: '800' },
  billDate: { fontSize: 12, marginTop: 2 },
  billTotal: { fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  billParty: { fontSize: 15, fontWeight: '700' },
  billMeta: { fontSize: 13, fontVariant: ['tabular-nums'] },
  billActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  pdfBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pdfText: { fontSize: 13, fontWeight: '700' },
  delBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
