import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { AlertTriangle, ChevronDown, Edit3, FileText, Share2, Trash2, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { useCompany } from '@/context/CompanyContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme } from '@/context/ThemeContext';
import { saleSchema } from '@/schemas/validation';
import { shareSaleBillPdf } from '@/services/pdfService';
import {
  createSale,
  deleteSale,
  fetchInventoryList,
  fetchPartiesPage,
  fetchSalesPage,
  getSaleById,
  InsufficientStockError,
  updateSale,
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
  const { activeCompany, activeCompanyId } = useCompany();
  const { showAlert, showConfirm, showDialog } = useDialog();
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const isAdmin = hasRole('admin');
  const canEdit = hasRole('admin', 'accountant');

  const [tab, setTab] = useState<'new' | 'history'>('new');
  const [editingEntry, setEditingEntry] = useState<SaleEntry | null>(null);
  const [parties, setParties] = useState<Party[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Form state
  const [date, setDate] = useState(getTodayISO());
  const [partySelection, setPartySelection] = useState<{
    companyId: string;
    party: Party | null;
  }>({ companyId: activeCompanyId, party: null });
  const selectedParty =
    partySelection.companyId === activeCompanyId ? partySelection.party : null;
  const [invSelection, setInvSelection] = useState<{
    companyId: string;
    item: InventoryItem | null;
  }>({ companyId: activeCompanyId, item: null });
  const selectedInv =
    invSelection.companyId === activeCompanyId ? invSelection.item : null;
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
  const handledEditIdRef = useRef<string | null>(null);

  const resetForm = useCallback(() => {
    setEditingEntry(null);
    setDate(getTodayISO());
    setParticular('');
    setInvSelection({ companyId: activeCompanyId, item: null });
    setVehicleNumber('');
    setWeightStr('');
    setRateStr('');
    setGstPercentStr('0');
    setReceivedAmountStr('0');
    setNotes('');
  }, [activeCompanyId]);

  const startEdit = useCallback(
    (item: SaleEntry, partyList: Party[] = parties, invList: InventoryItem[] = inventory) => {
      const matchedParty =
        partyList.find((p) => p.id === item.partyId) ??
        ({
          id: item.partyId,
          name: item.partyName,
          type: 'Customer',
          phone: '',
          villageCity: '',
          balance: 0,
          totalPurchases: 0,
          totalSales: 0,
          totalPaid: 0,
          totalReceived: 0,
          createdAt: item.createdAt,
          updatedAt: item.createdAt,
        } as Party);

      const matchedInv =
        invList.find((inv) => inv.id === item.inventoryItemId) ??
        ({
          id: item.inventoryItemId,
          name: item.particular,
          unit: item.unit,
          currentStock: 0,
          lastRate: item.rate,
          hsnCode: item.hsnCode,
          updatedAt: item.createdAt,
        } as InventoryItem);

      setEditingEntry(item);
      setDate(item.date);
      setPartySelection({ companyId: activeCompanyId, party: matchedParty });
      setInvSelection({ companyId: activeCompanyId, item: matchedInv });
      setParticular(item.particular);
      setHsnCode(item.hsnCode);
      setGstPercentStr(String(item.gstPercent || 0));
      setVehicleNumber(item.vehicleNumber);
      setWeightStr(String(item.weightOfLoad));
      setUnit(item.unit);
      setRateStr(String(item.rate));
      setReceivedAmountStr(String(item.receivedAmount || 0));
      setNotes(item.notes || '');
      setTab('new');
    },
    [activeCompanyId, parties, inventory]
  );

  const loadInitial = useCallback(async () => {
    try {
      const [partyPage, invList, salesPage] = await Promise.all([
        fetchPartiesPage(null, activeCompanyId),
        fetchInventoryList(activeCompanyId),
        fetchSalesPage(null, activeCompanyId),
      ]);
      setParties(partyPage.items);
      setInventory(invList);
      setSales(salesPage.items);
      setCursor(salesPage.lastDoc);
      setHasMore(salesPage.hasMore);
    } catch {
      // Offline resilient
    }
  }, [activeCompanyId]);

  useFocusEffect(
    useCallback(() => {
      loadInitial();
    }, [loadInitial])
  );

  useEffect(() => {
    if (!editId) {
      handledEditIdRef.current = null;
      return;
    }
    if (!canEdit || handledEditIdRef.current === editId) return;
    handledEditIdRef.current = editId;
    let active = true;
    const localMatch = sales.find((s) => s.id === editId);
    const loadPromise = localMatch
      ? Promise.resolve(localMatch)
      : getSaleById(editId, activeCompanyId);

    loadPromise
      .then((found) => {
        if (active && found) {
          startEdit(found);
        }
        if (active) {
          router.setParams({ editId: undefined });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [editId, canEdit, sales, activeCompanyId, startEdit]);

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

  const availableStock =
    selectedInv === null
      ? 0
      : editingEntry && editingEntry.inventoryItemId === selectedInv.id
        ? roundMoney(selectedInv.currentStock + editingEntry.weightOfLoad)
        : selectedInv.currentStock;

  const lowStockWarning =
    selectedInv !== null && calc.weight > 0 && calc.weight > availableStock;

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
      showAlert('Validation Error', parsed.error.issues[0]?.message ?? 'Check form fields', 'warning');
      return;
    }

    setSaving(true);
    try {
      if (editingEntry) {
        const updated = await updateSale(editingEntry, parsed.data, allowNegative, activeCompanyId);
        resetForm();
        await loadInitial();
        showDialog({
          title: 'Sell Bill Updated',
          message: `Invoice ${updated.billNumber} updated across Stock, Party Balance & Daily Stats.`,
          tone: 'success',
          actions: [
            { label: 'OK', variant: 'outline' },
            { label: 'View History', variant: 'primary', onPress: () => setTab('history') },
          ],
        });
      } else {
        const created = await createSale(parsed.data, user, allowNegative, activeCompanyId);
        resetForm();
        await loadInitial();
        showDialog({
          title: 'Sell Bill Saved',
          message: `Invoice ${created.billNumber} saved to Firestore. You can share its PDF anytime from Sales History.`,
          tone: 'success',
          actions: [
            { label: 'OK', variant: 'outline' },
            {
              label: 'View History',
              variant: 'primary',
              onPress: () => setTab('history'),
            },
          ],
        });
      }
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        showConfirm({
          title: 'Insufficient Stock Warning',
          message: `Available stock is only ${formatWeight(err.available, err.unit)}. Do you still want to record this sale?`,
          cancelLabel: 'Adjust Weight',
          confirmLabel: 'Proceed Anyway',
          tone: 'warning',
          confirmVariant: 'accent',
          onConfirm: () => submitSale(true),
        });
      } else {
        showAlert('Save Failed', err instanceof Error ? err.message : 'Could not save sale', 'danger');
      }
    } finally {
      setSaving(false);
    }
  };

  const loadMore = async () => {
    if (!hasMore || loadingList || !cursor) return;
    setLoadingList(true);
    try {
      const page = await fetchSalesPage(cursor, activeCompanyId);
      setSales((prev) => [...prev, ...page.items]);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } finally {
      setLoadingList(false);
    }
  };

  const confirmDelete = (item: SaleEntry) => {
    if (!isAdmin) return;
    showConfirm({
      title: 'Permanently Delete Sell Bill?',
      message: `Permanently delete ${item.billNumber} (${formatCurrency(item.totalAmount)}) from Firestore? It will be removed completely without a recycle bin, and stock/party balance will be restored.`,
      confirmLabel: 'Delete Permanently',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteSale(item, activeCompanyId);
          await loadInitial();
        } catch (err) {
          showAlert('Error', err instanceof Error ? err.message : 'Delete failed', 'danger');
        }
      },
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Sell Entry"
        subtitle={`${activeCompany.name} • HSN Sell Invoice`}
      />

      <View style={[styles.modeBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => setTab('new')}
          style={[
            styles.modeBtn,
            { backgroundColor: tab === 'new' ? colors.primary : colors.backgroundElement },
          ]}>
          <Text style={[styles.modeText, { color: tab === 'new' ? '#FFFFFF' : colors.textSecondary }]}>
            {editingEntry ? `Editing ${editingEntry.billNumber}` : '+ New Sale'}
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
            {editingEntry ? (
              <View style={[styles.editBanner, { backgroundColor: colors.successSoft, borderColor: colors.success }]}>
                <Text style={[styles.editBannerText, { color: colors.success }]}>
                  Editing Invoice {editingEntry.billNumber} • All changes update Stock, Party &amp; Daily Stats
                </Text>
                <Pressable onPress={resetForm} style={styles.cancelEditBtn}>
                  <X size={16} color={colors.success} />
                  <Text style={[styles.cancelEditText, { color: colors.success }]}>Cancel</Text>
                </Pressable>
              </View>
            ) : null}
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
                              setInvSelection({ companyId: activeCompanyId, item: inv });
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
                    Entered weight exceeds available stock ({formatWeight(availableStock, selectedInv.unit)}).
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
                title={editingEntry ? `Update Invoice ${editingEntry.billNumber}` : 'Save Sale & Generate Sell Bill'}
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
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.billTotal, { color: colors.text }]}>
                    {formatCurrency(item.totalAmount)}
                  </Text>
                  <Text style={[styles.billDue, { color: item.balanceAmount > 0 ? colors.accent : colors.success }]}>
                    Recvd {formatCurrency(item.receivedAmount)} • Due {formatCurrency(item.balanceAmount)}
                  </Text>
                </View>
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
                      await shareSaleBillPdf(item, activeCompany);
                    } catch (e) {
                      showAlert('PDF Error', e instanceof Error ? e.message : 'PDF failed', 'danger');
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
                {canEdit ? (
                  <Pressable
                    onPress={() => startEdit(item)}
                    accessibilityLabel="Edit sell bill"
                    style={[styles.delBtn, { backgroundColor: colors.backgroundElement }]}>
                    <Edit3 size={16} color={colors.primary} />
                  </Pressable>
                ) : null}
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
        onSelect={(p) => {
          setPartySelection({ companyId: activeCompanyId, party: p });
          if (p.vehicleNumber && !vehicleNumber.trim()) {
            setVehicleNumber(p.vehicleNumber);
          }
        }}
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
  billDue: { fontSize: 11, fontWeight: '700', marginTop: 2, fontVariant: ['tabular-nums'] },
  billParty: { fontSize: 15, fontWeight: '700' },
  billMeta: { fontSize: 13, fontVariant: ['tabular-nums'] },
  editBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  editBannerText: { flex: 1, fontSize: 12, fontWeight: '700' },
  cancelEditBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 8 },
  cancelEditText: { fontSize: 12, fontWeight: '800' },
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
