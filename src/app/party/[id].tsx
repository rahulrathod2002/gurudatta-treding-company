import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Edit3,
  IndianRupee,
  Share2,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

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
import { partyPaymentSchema, partySchema } from '@/schemas/validation';
import { sharePartyLedgerPdf } from '@/services/pdfService';
import {
  deletePartyPayment,
  deletePartyPermanently,
  fetchPartyLedgerPage,
  fetchPartyLedgerRange,
  getPartyById,
  recordPartyPayment,
  updateParty,
  updatePartyPayment,
} from '@/services/tradingService';
import type { Party, PartyLedgerEntry, PartyType, PaymentMode } from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  getTodayISO,
  shiftDateISO,
} from '@/utils/formatters';

type ManualDirection = 'PAYMENT_RECEIVED' | 'PAYMENT_GIVEN' | 'SERVICE_DUE';

export default function PartyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const { user, hasRole } = useAuth();
  const { activeCompany, activeCompanyId } = useCompany();
  const { showAlert, showConfirm } = useDialog();
  const isAdmin = hasRole('admin');
  const canEdit = hasRole('admin', 'accountant');

  const [party, setParty] = useState<Party | null>(null);
  const [entries, setEntries] = useState<PartyLedgerEntry[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Payment / Advance / Work Bill modal
  const [payOpen, setPayOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<PartyLedgerEntry | null>(null);
  const [direction, setDirection] = useState<ManualDirection>('PAYMENT_RECEIVED');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [amountStr, setAmountStr] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [entryVehicle, setEntryVehicle] = useState('');
  const [description, setDescription] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  // Edit party details modal
  const [editPartyOpen, setEditPartyOpen] = useState(false);
  const [pName, setPName] = useState('');
  const [pType, setPType] = useState<PartyType>('Both');
  const [pPhone, setPPhone] = useState('');
  const [pVillage, setPVillage] = useState('');
  const [pVehicle, setPVehicle] = useState('');
  const [pGst, setPGst] = useState('');
  const [pNotes, setPNotes] = useState('');
  const [savingParty, setSavingParty] = useState(false);

  // PDF date range modal
  const [pdfOpen, setPdfOpen] = useState(false);
  const [startDate, setStartDate] = useState(shiftDateISO(getTodayISO(), -30));
  const [endDate, setEndDate] = useState(getTodayISO());
  const [exportingPdf, setExportingPdf] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    try {
      const [p, ledgerPage] = await Promise.all([
        getPartyById(id, activeCompanyId),
        fetchPartyLedgerPage(id, null, activeCompanyId),
      ]);
      setParty(p);
      setEntries(ledgerPage.items);
      setCursor(ledgerPage.lastDoc);
      setHasMore(ledgerPage.hasMore);
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Failed to load party ledger', 'danger');
    }
  }, [id, activeCompanyId, showAlert]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const loadMore = async () => {
    if (!id || !hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPartyLedgerPage(id, cursor, activeCompanyId);
      setEntries((prev) => [...prev, ...page.items]);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const openPaymentModal = (entry?: PartyLedgerEntry) => {
    if (entry) {
      const dir = (entry.type === 'PAYMENT_GIVEN' ||
      entry.type === 'PAYMENT_RECEIVED' ||
      entry.type === 'SERVICE_DUE'
        ? entry.type
        : 'PAYMENT_RECEIVED') as ManualDirection;
      const amt = dir === 'PAYMENT_GIVEN' ? entry.debit : entry.credit;
      setEditingEntry(entry);
      setDirection(dir);
      setPayDate(entry.date);
      setAmountStr(String(amt));
      setPaymentMode(entry.paymentMode ?? 'Cash');
      setEntryVehicle(entry.vehicleNumber ?? party?.vehicleNumber ?? '');
      setDescription(entry.description);
    } else {
      setEditingEntry(null);
      setDirection(
        party?.type === 'Labour' || party?.type === 'Driver/Vehicle' || party?.type === 'Supplier'
          ? 'PAYMENT_GIVEN'
          : 'PAYMENT_RECEIVED'
      );
      setPayDate(getTodayISO());
      setAmountStr('');
      setPaymentMode('Cash');
      setEntryVehicle(party?.vehicleNumber ?? '');
      setDescription('');
    }
    setPayOpen(true);
  };

  const openEditPartyModal = () => {
    if (!party) return;
    setPName(party.name);
    setPType(party.type);
    setPPhone(party.phone);
    setPVillage(party.villageCity);
    setPVehicle(party.vehicleNumber ?? '');
    setPGst(party.gstNumber ?? '');
    setPNotes(party.notes ?? '');
    setEditPartyOpen(true);
  };

  const handleSavePartyDetails = async () => {
    if (!party) return;
    const parsed = partySchema.safeParse({
      name: pName,
      type: pType,
      phone: pPhone,
      villageCity: pVillage,
      vehicleNumber: pVehicle,
      gstNumber: pGst,
      notes: pNotes,
    });
    if (!parsed.success) {
      showAlert('Validation Error', parsed.error.issues[0]?.message ?? 'Invalid party details', 'warning');
      return;
    }
    setSavingParty(true);
    try {
      await updateParty(party.id, parsed.data, activeCompanyId);
      setEditPartyOpen(false);
      await loadData();
    } catch (err) {
      showAlert('Update Failed', err instanceof Error ? err.message : 'Unable to update party', 'danger');
    } finally {
      setSavingParty(false);
    }
  };

  const handleSavePayment = async () => {
    if (!user || !party) return;
    const fallbackDesc =
      direction === 'PAYMENT_RECEIVED'
        ? `Jama / Received (${paymentMode})`
        : direction === 'SERVICE_DUE'
          ? `Salary / Freight / Work Bill Due`
          : `Advance / Payment Given (${paymentMode})`;

    const parsed = partyPaymentSchema.safeParse({
      partyId: party.id,
      partyName: party.name,
      date: payDate,
      direction,
      amount: amountStr,
      paymentMode,
      vehicleNumber: entryVehicle,
      description: description.trim() || fallbackDesc,
    });
    if (!parsed.success) {
      showAlert('Validation Error', parsed.error.issues[0]?.message ?? 'Invalid entry', 'warning');
      return;
    }

    setSavingPay(true);
    try {
      if (editingEntry) {
        await updatePartyPayment(
          editingEntry,
          {
            date: parsed.data.date,
            direction: parsed.data.direction,
            amount: parsed.data.amount,
            paymentMode: parsed.data.paymentMode,
            vehicleNumber: parsed.data.vehicleNumber,
            description: parsed.data.description,
          },
          activeCompanyId
        );
      } else {
        await recordPartyPayment(parsed.data, user, activeCompanyId);
      }
      setEditingEntry(null);
      setAmountStr('');
      setDescription('');
      setPayOpen(false);
      await loadData();
    } catch (err) {
      showAlert('Save Failed', err instanceof Error ? err.message : 'Could not save entry', 'danger');
    } finally {
      setSavingPay(false);
    }
  };

  const handleExportPdf = async () => {
    if (!party) return;
    setExportingPdf(true);
    try {
      const rangeEntries = await fetchPartyLedgerRange(party.id, startDate, endDate, activeCompanyId);
      setPdfOpen(false);
      await sharePartyLedgerPdf(party, rangeEntries, startDate, endDate, activeCompany);
    } catch (err) {
      showAlert('PDF Error', err instanceof Error ? err.message : 'Could not export statement', 'danger');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDeleteParty = () => {
    if (!isAdmin || !party) return;
    showConfirm({
      title: 'Permanently Delete Party?',
      message: `Permanently delete ${party.name} and all its ledger history from Firestore? Nothing is moved to any recycle bin.`,
      confirmLabel: 'Delete Permanently',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deletePartyPermanently(party.id, activeCompanyId);
          router.back();
        } catch (err) {
          showAlert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete', 'danger');
        }
      },
    });
  };

  const handleDeletePayment = (entry: PartyLedgerEntry) => {
    if (!isAdmin) return;
    const label =
      entry.type === 'PAYMENT_RECEIVED'
        ? 'Jama'
        : entry.type === 'SERVICE_DUE'
          ? 'Salary / Work Bill'
          : 'Advance / Payment Given';
    showConfirm({
      title: 'Permanently Delete Entry?',
      message: `Permanently delete this ${label} entry from Firestore and reverse party balance?`,
      confirmLabel: 'Delete Permanently',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deletePartyPayment(entry, activeCompanyId);
          await loadData();
        } catch (err) {
          showAlert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete', 'danger');
        }
      },
    });
  };

  const bal = party?.balance ?? 0;
  const balColor = bal > 0 ? colors.success : bal < 0 ? colors.danger : colors.textMuted;
  const balBg = bal > 0 ? colors.successSoft : bal < 0 ? colors.dangerSoft : colors.backgroundElement;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title={party?.name ?? 'Party Ledger'}
        subtitle={
          party
            ? `${party.type}${party.vehicleNumber ? ` • ${party.vehicleNumber}` : ''} • ${party.villageCity} • ${party.phone}`
            : 'Loading...'
        }
        onBack={() => router.back()}
        rightSlot={
          party ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {canEdit ? (
                <Pressable
                  onPress={openEditPartyModal}
                  accessibilityLabel="Edit party details"
                  style={[styles.delHeaderBtn, { backgroundColor: colors.backgroundElement }]}>
                  <Edit3 size={18} color={colors.primary} />
                </Pressable>
              ) : null}
              {isAdmin ? (
                <Pressable
                  onPress={handleDeleteParty}
                  accessibilityLabel="Delete party permanently"
                  style={[styles.delHeaderBtn, { backgroundColor: colors.dangerSoft }]}>
                  <Trash2 size={18} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
          ) : undefined
        }
      />

      <FlatList
        data={entries}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <Card>
              <View style={styles.balRow}>
                <View>
                  <Text style={[styles.balLabel, { color: colors.textMuted }]}>
                    CURRENT BALANCE (हिसाब)
                  </Text>
                  <Text style={[styles.balAmount, { color: balColor }]}>
                    {formatCurrency(Math.abs(bal))}
                  </Text>
                </View>
                <View style={[styles.balTag, { backgroundColor: balBg }]}>
                  <Text style={[styles.balTagText, { color: balColor }]}>
                    {bal > 0 ? 'RECEIVABLE / ADV' : bal < 0 ? 'YET TO PAY' : 'SETTLED'}
                  </Text>
                </View>
              </View>

              {party ? (
                <View style={styles.summaryStrip}>
                  <Text style={[styles.stripItem, { color: colors.textSecondary }]}>
                    Sales: <Text style={{ color: colors.success, fontWeight: '700' }}>{formatCurrency(party.totalSales || 0)}</Text>
                  </Text>
                  <Text style={[styles.stripItem, { color: colors.textSecondary }]}>
                    Purchases: <Text style={{ color: colors.accent, fontWeight: '700' }}>{formatCurrency(party.totalPurchases || 0)}</Text>
                  </Text>
                  <Text style={[styles.stripItem, { color: colors.textSecondary }]}>
                    Paid/Adv: <Text style={{ color: colors.danger, fontWeight: '700' }}>{formatCurrency(party.totalPaid || 0)}</Text>
                  </Text>
                  <Text style={[styles.stripItem, { color: colors.textSecondary }]}>
                    Work/Bhada Due: <Text style={{ color: colors.danger, fontWeight: '700' }}>{formatCurrency(party.totalServiceDue || 0)}</Text>
                  </Text>
                </View>
              ) : null}

              <View style={styles.actionRow}>
                <PrimaryButton
                  title="Record Payment / Adv / Work Bill"
                  onPress={() => openPaymentModal()}
                  icon={<IndianRupee size={16} color="#FFFFFF" />}
                  style={{ flex: 1 }}
                />
                <Pressable
                  onPress={() => setPdfOpen(true)}
                  style={[styles.pdfBtn, { backgroundColor: colors.accentSoft }]}>
                  <Share2 size={18} color={colors.accent} />
                </Pressable>
              </View>
            </Card>

            <Text style={[styles.timelineHeading, { color: colors.text }]}>
              Transaction Timeline
            </Text>
          </View>
        }
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            No ledger entries for this party yet.
          </Text>
        }
        ListFooterComponent={
          hasMore ? (
            <PrimaryButton
              title={loadingMore ? 'Loading...' : 'Load More (25)'}
              onPress={loadMore}
              variant="outline"
              loading={loadingMore}
            />
          ) : undefined
        }
        renderItem={({ item }) => {
          const isIncoming = item.type === 'PAYMENT_RECEIVED' || item.type === 'PURCHASE' || item.type === 'SERVICE_DUE';
          const isManualEntry =
            item.type === 'PAYMENT_RECEIVED' ||
            item.type === 'PAYMENT_GIVEN' ||
            item.type === 'SERVICE_DUE';
          const typeLabel =
            item.type === 'SERVICE_DUE'
              ? 'WORK / SALARY / BHADA DUE'
              : item.type === 'PAYMENT_GIVEN'
                ? 'ADVANCE / PAID (UDHAR)'
                : item.type === 'PAYMENT_RECEIVED'
                  ? 'JAMA (RECEIVED)'
                  : item.type;

          return (
            <Card>
              <View style={styles.entryRow}>
                <View
                  style={[
                    styles.entryIcon,
                    {
                      backgroundColor: isIncoming ? colors.successSoft : colors.accentSoft,
                    },
                  ]}>
                  {isIncoming ? (
                    <ArrowDownLeft size={16} color={colors.success} />
                  ) : (
                    <ArrowUpRight size={16} color={colors.accent} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.entryTitle, { color: colors.text }]}>
                    {item.billNumber ? `${item.billNumber} • ` : ''}
                    {typeLabel}
                  </Text>
                  <Text style={[styles.entryDesc, { color: colors.textSecondary }]}>
                    {item.description}
                  </Text>
                  <Text style={[styles.entryDate, { color: colors.textMuted }]}>
                    {formatDateDisplay(item.date)}
                    {item.vehicleNumber ? ` • ${item.vehicleNumber}` : ''}
                    {item.paymentMode ? ` • ${item.paymentMode}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  {item.debit > 0 ? (
                    <Text style={[styles.entryAmt, { color: colors.accent }]}>
                      Dr {formatCurrency(item.debit)}
                    </Text>
                  ) : null}
                  {item.credit > 0 ? (
                    <Text style={[styles.entryAmt, { color: colors.success }]}>
                      Cr {formatCurrency(item.credit)}
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {canEdit && isManualEntry ? (
                      <Pressable
                        onPress={() => openPaymentModal(item)}
                        accessibilityLabel="Edit payment entry"
                        style={[styles.entryDelBtn, { backgroundColor: colors.backgroundElement }]}>
                        <Edit3 size={13} color={colors.primary} />
                      </Pressable>
                    ) : null}
                    {canEdit && !isManualEntry && item.referenceId ? (
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: item.type === 'PURCHASE' ? '/(tabs)/purchase' : '/(tabs)/sales',
                            params: { editId: item.referenceId },
                          })
                        }
                        accessibilityLabel="Edit linked bill"
                        style={[styles.entryDelBtn, { backgroundColor: colors.backgroundElement }]}>
                        <Edit3 size={13} color={colors.primary} />
                      </Pressable>
                    ) : null}
                    {isAdmin && isManualEntry ? (
                      <Pressable
                        onPress={() => handleDeletePayment(item)}
                        style={[styles.entryDelBtn, { backgroundColor: colors.dangerSoft }]}>
                        <Trash2 size={13} color={colors.danger} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </View>
            </Card>
          );
        }}
      />

      {/* Record / Edit Payment / Work Bill Modal */}
      <Modal visible={payOpen} animationType="slide" onRequestClose={() => setPayOpen(false)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.modalTop,
              { backgroundColor: colors.card, borderBottomColor: colors.border },
            ]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingEntry ? 'Edit Ledger Entry' : 'Record Payment / Advance / Bill'}
            </Text>
            <Pressable
              onPress={() => setPayOpen(false)}
              style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <View style={styles.dirRow}>
              <Pressable
                onPress={() => setDirection('PAYMENT_RECEIVED')}
                style={[
                  styles.dirBtn,
                  {
                    backgroundColor:
                      direction === 'PAYMENT_RECEIVED'
                        ? colors.success
                        : colors.backgroundElement,
                  },
                ]}>
                <Text
                  style={[
                    styles.dirText,
                    {
                      color:
                        direction === 'PAYMENT_RECEIVED' ? '#FFFFFF' : colors.textSecondary,
                    },
                  ]}>
                  Jama (Recvd)
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setDirection('PAYMENT_GIVEN')}
                style={[
                  styles.dirBtn,
                  {
                    backgroundColor:
                      direction === 'PAYMENT_GIVEN' ? colors.accent : colors.backgroundElement,
                  },
                ]}>
                <Text
                  style={[
                    styles.dirText,
                    {
                      color: direction === 'PAYMENT_GIVEN' ? '#FFFFFF' : colors.textSecondary,
                    },
                  ]}>
                  Adv / Paid
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setDirection('SERVICE_DUE')}
                style={[
                  styles.dirBtn,
                  {
                    backgroundColor:
                      direction === 'SERVICE_DUE' ? colors.danger : colors.backgroundElement,
                  },
                ]}>
                <Text
                  style={[
                    styles.dirText,
                    {
                      color: direction === 'SERVICE_DUE' ? '#FFFFFF' : colors.textSecondary,
                    },
                  ]}>
                  Work/Wage Due
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.dirHelp, { color: colors.textMuted }]}>
              {direction === 'PAYMENT_RECEIVED'
                ? 'Money received from customer / recovery of advance.'
                : direction === 'PAYMENT_GIVEN'
                  ? 'Cash/UPI given to supplier, labour advance, or driver bhatta.'
                  : 'Salary, hamali, or driver/vehicle freight bill owed by company (Yet to Pay).'}
            </Text>

            <FieldInput
              label="Date (YYYY-MM-DD)"
              value={payDate}
              onChangeText={setPayDate}
            />
            <FieldInput
              label="Amount (₹)"
              value={amountStr}
              onChangeText={setAmountStr}
              placeholder="0.00"
              keyboardType="decimal-pad"
              numeric
            />
            <ChipSelector<PaymentMode>
              label="Payment / Settlement Mode"
              options={['Cash', 'UPI', 'Bank'] as const}
              value={paymentMode}
              onChange={setPaymentMode}
            />
            <FieldInput
              label="Vehicle Number (Optional)"
              value={entryVehicle}
              onChangeText={(v) => setEntryVehicle(v.toUpperCase())}
              placeholder="e.g. MH12AB1234"
              autoCapitalize="characters"
            />
            <FieldInput
              label="Description / Remark"
              value={description}
              onChangeText={setDescription}
              placeholder="e.g. Weekly labour wage / Diesel advance / Trip bhada"
            />
            <PrimaryButton
              title={editingEntry ? 'Update Ledger Entry' : 'Save Entry'}
              onPress={handleSavePayment}
              loading={savingPay}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Edit Party Details Modal */}
      <Modal
        visible={editPartyOpen}
        animationType="slide"
        onRequestClose={() => setEditPartyOpen(false)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.modalTop,
              { backgroundColor: colors.card, borderBottomColor: colors.border },
            ]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Edit Party Details</Text>
            <Pressable
              onPress={() => setEditPartyOpen(false)}
              style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <FieldInput label="Party / Worker / Driver Name" value={pName} onChangeText={setPName} />
            <ChipSelector
              label="Party Type"
              options={['Supplier', 'Customer', 'Both', 'Labour', 'Driver/Vehicle'] as const}
              value={pType}
              onChange={setPType}
            />
            <FieldInput
              label="Phone Number"
              value={pPhone}
              onChangeText={setPPhone}
              keyboardType="phone-pad"
            />
            <FieldInput label="Village / City / Area" value={pVillage} onChangeText={setPVillage} />
            <FieldInput
              label="Vehicle Number (Optional)"
              value={pVehicle}
              onChangeText={(v) => setPVehicle(v.toUpperCase())}
              autoCapitalize="characters"
            />
            <FieldInput
              label="GSTIN (Optional)"
              value={pGst}
              onChangeText={(v) => setPGst(v.toUpperCase())}
              autoCapitalize="characters"
            />
            <FieldInput label="Notes (Optional)" value={pNotes} onChangeText={setPNotes} multiline />
            <PrimaryButton
              title="Update Party Details"
              onPress={handleSavePartyDetails}
              loading={savingParty}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Export Party Statement PDF Modal */}
      <Modal visible={pdfOpen} transparent animationType="fade" onRequestClose={() => setPdfOpen(false)}>
        <View style={styles.overlay}>
          <Card style={styles.dialog}>
            <View style={styles.dialogTop}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Export Ledger PDF
              </Text>
              <Pressable onPress={() => setPdfOpen(false)}>
                <X size={20} color={colors.textMuted} />
              </Pressable>
            </View>
            <FieldInput
              label="From Date (YYYY-MM-DD)"
              value={startDate}
              onChangeText={setStartDate}
            />
            <FieldInput
              label="To Date (YYYY-MM-DD)"
              value={endDate}
              onChangeText={setEndDate}
            />
            <PrimaryButton
              title="Generate & Share Statement PDF"
              onPress={handleExportPdf}
              loading={exportingPdf}
              variant="accent"
              icon={<Share2 size={16} color="#FFFFFF" />}
            />
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: 16, gap: 10, paddingBottom: 36 },
  headerBlock: { gap: 12, marginBottom: 4 },
  balRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  balLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  balAmount: { fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 2 },
  balTag: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  balTagText: { fontSize: 11, fontWeight: '800' },
  summaryStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stripItem: { width: '48%', fontSize: 12, fontVariant: ['tabular-nums'] },
  actionRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  dirHelp: { fontSize: 12, lineHeight: 17 },
  pdfBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delHeaderBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryDelBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineHeading: { fontSize: 15, fontWeight: '800', marginTop: 4 },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  entryIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryTitle: { fontSize: 14, fontWeight: '700' },
  entryDesc: { fontSize: 12, marginTop: 2 },
  entryDate: { fontSize: 11, marginTop: 2 },
  entryAmt: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  modalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 16, gap: 12 },
  dirRow: { flexDirection: 'row', gap: 10 },
  dirBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dirText: { fontSize: 13, fontWeight: '800' },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  dialog: { gap: 12 },
  dialogTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
