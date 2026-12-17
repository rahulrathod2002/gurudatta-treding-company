import { useFocusEffect } from 'expo-router';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { ChevronDown, FileText, Share2, Trash2 } from 'lucide-react-native';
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
import { purchaseSchema } from '@/schemas/validation';
import { sharePurchaseBillPdf } from '@/services/pdfService';
import {
  createPurchase,
  deletePurchase,
  fetchInventoryList,
  fetchPartiesPage,
  fetchPurchasesPage,
} from '@/services/tradingService';
import type { InventoryItem, Party, PurchaseEntry, WeightUnit } from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  formatWeight,
  getTodayISO,
  roundMoney,
} from '@/utils/formatters';

export default function PurchaseScreen() {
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
  const [stocking, setStocking] = useState('');
  const [selectedInvId, setSelectedInvId] = useState<string | undefined>(undefined);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [weightStr, setWeightStr] = useState('');
  const [unit, setUnit] = useState<WeightUnit>('Quintal');
  const [rateStr, setRateStr] = useState('');
  const [otherChargesStr, setOtherChargesStr] = useState('0');
  const [paidAmountStr, setPaidAmountStr] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // History state
  const [purchases, setPurchases] = useState<PurchaseEntry[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [sharingId, setSharingId] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    try {
      const [partyPage, invList, purPage] = await Promise.all([
        fetchPartiesPage(),
        fetchInventoryList(),
        fetchPurchasesPage(),
      ]);
      setParties(partyPage.items);
      setInventory(invList);
      setPurchases(purPage.items);
      setCursor(purPage.lastDoc);
      setHasMore(purPage.hasMore);
    } catch {
      // Handled gracefully if offline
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
    const other = parseFloat(otherChargesStr) || 0;
    const paid = parseFloat(paidAmountStr) || 0;
    const amount = roundMoney(w * r);
    const totalAmount = roundMoney(amount + other);
    const balanceAmount = roundMoney(totalAmount - paid);
    return { amount, totalAmount, balanceAmount };
  }, [weightStr, rateStr, otherChargesStr, paidAmountStr]);

  const handleSave = async () => {
    if (!user) return;
    const parsed = purchaseSchema.safeParse({
      date,
      stocking,
      inventoryItemId: selectedInvId,
      partyId: selectedParty?.id ?? '',
      partyName: selectedParty?.name ?? '',
      vehicleNumber,
      weightOfLoad: weightStr,
      unit,
      rate: rateStr,
      otherCharges: otherChargesStr || '0',
      paidAmount: paidAmountStr || '0',
      notes,
    });

    if (!parsed.success) {
      Alert.alert('Validation Error', parsed.error.issues[0]?.message ?? 'Check form fields');
      return;
    }

    setSaving(true);
    try {
      const created = await createPurchase(parsed.data, user);
      setStocking('');
      setSelectedInvId(undefined);
      setVehicleNumber('');
      setWeightStr('');
      setRateStr('');
      setOtherChargesStr('0');
      setPaidAmountStr('0');
      setNotes('');
      await loadInitial();

      Alert.alert(
        'Purchase Bill Saved',
        `Bill ${created.billNumber} saved to Firestore. You can share its PDF anytime from Bills History.`,
        [
          { text: 'OK' },
          {
            text: 'View History',
            onPress: () => setTab('history'),
          },
        ]
      );
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Could not save purchase');
    } finally {
      setSaving(false);
    }
  };

  const loadMore = async () => {
    if (!hasMore || loadingList || !cursor) return;
    setLoadingList(true);
    try {
      const page = await fetchPurchasesPage(cursor);
      setPurchases((prev) => [...prev, ...page.items]);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } finally {
      setLoadingList(false);
    }
  };

  const confirmDelete = (item: PurchaseEntry) => {
    if (!isAdmin) return;
    Alert.alert(
      'Permanently Delete Purchase Bill?',
      `Permanently delete ${item.billNumber} (${formatCurrency(item.totalAmount)}) from Firestore? It cannot be recovered, and stock/party balance will be reversed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deletePurchase(item);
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
        title="Purchase Entry"
        subtitle="Auto-generate Purchase Bill & update stock"
      />

      <View style={[styles.modeBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => setTab('new')}
          style={[
            styles.modeBtn,
            { backgroundColor: tab === 'new' ? colors.primary : colors.backgroundElement },
          ]}>
          <Text style={[styles.modeText, { color: tab === 'new' ? '#FFFFFF' : colors.textSecondary }]}>
            + New Purchase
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
            Bills History ({purchases.length})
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
                  Supplier / Party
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
                      : 'Tap to select or add party'}
                  </Text>
                  <ChevronDown size={18} color={colors.textMuted} />
                </Pressable>
              </View>

              {inventory.length > 0 ? (
                <View style={styles.fieldGroup}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>
                    Quick Fill Existing Commodity
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.quickRow}>
                      {inventory.map((inv) => (
                        <Pressable
                          key={inv.id}
                          onPress={() => {
                            setStocking(inv.name);
                            setSelectedInvId(inv.id);
                            setUnit(inv.unit);
                            if (!rateStr && inv.lastRate > 0) {
                              setRateStr(String(inv.lastRate));
                            }
                          }}
                          style={[
                            styles.quickChip,
                            {
                              backgroundColor:
                                selectedInvId === inv.id ? colors.accentSoft : colors.inputBg,
                              borderColor:
                                selectedInvId === inv.id ? colors.accent : colors.border,
                            },
                          ]}>
                          <Text
                            style={[
                              styles.quickChipText,
                              {
                                color:
                                  selectedInvId === inv.id ? colors.accent : colors.textSecondary,
                              },
                            ]}>
                            {inv.name} ({inv.unit})
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                </View>
              ) : null}

              <FieldInput
                label="Stocking (Commodity / Lot Name)"
                value={stocking}
                onChangeText={(val) => {
                  setStocking(val);
                  setSelectedInvId(undefined);
                }}
                placeholder="e.g. Soybean Grade A"
              />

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

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <FieldInput
                    label="Other Charges (₹)"
                    value={otherChargesStr}
                    onChangeText={setOtherChargesStr}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    numeric
                  />
                </View>
                <View style={styles.col}>
                  <FieldInput
                    label="Paid Now (₹)"
                    value={paidAmountStr}
                    onChangeText={setPaidAmountStr}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    numeric
                  />
                </View>
              </View>

              <FieldInput
                label="Notes (Optional)"
                value={notes}
                onChangeText={setNotes}
                placeholder="Moisture, bags count, remarks..."
                multiline
              />
            </Card>

            <Card style={{ borderColor: colors.primary }}>
              <View style={styles.sumRow}>
                <Text style={[styles.sumLabel, { color: colors.textSecondary }]}>Base Amount</Text>
                <Text style={[styles.sumVal, { color: colors.text }]}>
                  {formatCurrency(calc.amount)}
                </Text>
              </View>
              <View style={styles.sumRow}>
                <Text style={[styles.sumLabel, { color: colors.text }]}>Total Payable</Text>
                <Text style={[styles.sumGrand, { color: colors.primary }]}>
                  {formatCurrency(calc.totalAmount)}
                </Text>
              </View>
              <View style={styles.sumRow}>
                <Text style={[styles.sumLabel, { color: colors.textSecondary }]}>Balance Due</Text>
                <Text style={[styles.sumVal, { color: colors.danger }]}>
                  {formatCurrency(calc.balanceAmount)}
                </Text>
              </View>

              <PrimaryButton
                title="Save Purchase & Generate Bill"
                onPress={handleSave}
                loading={saving}
                variant="accent"
                icon={<FileText size={18} color="#FFFFFF" />}
              />
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <FlatList
          data={purchases}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listScroll}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: colors.textMuted }]}>
              No purchase bills recorded yet.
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
                  <Text style={[styles.billNo, { color: colors.primary }]}>{item.billNumber}</Text>
                  <Text style={[styles.billDate, { color: colors.textMuted }]}>
                    {formatDateDisplay(item.date)} • {item.vehicleNumber}
                  </Text>
                </View>
                <Text style={[styles.billTotal, { color: colors.text }]}>
                  {formatCurrency(item.totalAmount)}
                </Text>
              </View>

              <Text style={[styles.billParty, { color: colors.text }]}>{item.partyName}</Text>
              <Text style={[styles.billMeta, { color: colors.textSecondary }]}>
                {item.stocking} • {formatWeight(item.weightOfLoad, item.unit)} @{' '}
                {formatCurrency(item.rate)}
              </Text>

              <View style={styles.billActions}>
                <Pressable
                  disabled={sharingId !== null}
                  onPress={async () => {
                    setSharingId(item.id);
                    try {
                      await sharePurchaseBillPdf(item);
                    } catch (e) {
                      Alert.alert('PDF Error', e instanceof Error ? e.message : 'PDF failed');
                    } finally {
                      setSharingId(null);
                    }
                  }}
                  style={[
                    styles.pdfBtn,
                    {
                      backgroundColor: colors.accentSoft,
                      opacity: sharingId === item.id ? 0.6 : 1,
                    },
                  ]}>
                  <Share2 size={15} color={colors.accent} />
                  <Text style={[styles.pdfText, { color: colors.accent }]}>
                    {sharingId === item.id ? 'Generating PDF...' : 'Share Bill PDF'}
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
        defaultNewType="Supplier"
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
  quickRow: { flexDirection: 'row', gap: 8 },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  quickChipText: { fontSize: 12, fontWeight: '700' },
  twoCol: { flexDirection: 'row', gap: 10 },
  col: { flex: 1 },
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
  billActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 4 },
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
