import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { ArrowDownLeft, ArrowUpRight, IndianRupee, Share2, Trash2, X } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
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
import { useAppTheme } from '@/context/ThemeContext';
import { partyPaymentSchema } from '@/schemas/validation';
import { sharePartyLedgerPdf } from '@/services/pdfService';
import {
  deletePartyPayment,
  deletePartyPermanently,
  fetchPartyLedgerPage,
  fetchPartyLedgerRange,
  getPartyById,
  recordPartyPayment,
} from '@/services/tradingService';
import type { Party, PartyLedgerEntry, PaymentMode } from '@/types/models';
import {
  formatCurrency,
  formatDateDisplay,
  getTodayISO,
  shiftDateISO,
} from '@/utils/formatters';

export default function PartyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const { user, hasRole } = useAuth();
  const isAdmin = hasRole('admin');

  const [party, setParty] = useState<Party | null>(null);
  const [entries, setEntries] = useState<PartyLedgerEntry[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Payment modal (Jama / Udhar)
  const [payOpen, setPayOpen] = useState(false);
  const [direction, setDirection] = useState<'PAYMENT_RECEIVED' | 'PAYMENT_GIVEN'>(
    'PAYMENT_RECEIVED'
  );
  const [payDate, setPayDate] = useState(getTodayISO());
  const [amountStr, setAmountStr] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [description, setDescription] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  // PDF date range modal
  const [pdfOpen, setPdfOpen] = useState(false);
  const [startDate, setStartDate] = useState(shiftDateISO(getTodayISO(), -30));
  const [endDate, setEndDate] = useState(getTodayISO());
  const [exportingPdf, setExportingPdf] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    try {
      const [p, ledgerPage] = await Promise.all([
        getPartyById(id),
        fetchPartyLedgerPage(id),
      ]);
      setParty(p);
      setEntries(ledgerPage.items);
      setCursor(ledgerPage.lastDoc);
      setHasMore(ledgerPage.hasMore);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load party ledger');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const loadMore = async () => {
    if (!id || !hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPartyLedgerPage(id, cursor);
      setEntries((prev) => [...prev, ...page.items]);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSavePayment = async () => {
    if (!user || !party) return;
    const parsed = partyPaymentSchema.safeParse({
      partyId: party.id,
      partyName: party.name,
      date: payDate,
      direction,
      amount: amountStr,
      paymentMode,
      description:
        description.trim() ||
        (direction === 'PAYMENT_RECEIVED'
          ? `Jama (${paymentMode})`
          : `Udhar / Payment Given (${paymentMode})`),
    });
    if (!parsed.success) {
      Alert.alert('Validation Error', parsed.error.issues[0]?.message ?? 'Invalid payment');
      return;
    }

    setSavingPay(true);
    try {
      await recordPartyPayment(parsed.data, user);
      setAmountStr('');
      setDescription('');
      setPayOpen(false);
      await loadData();
    } catch (err) {
      Alert.alert('Payment Failed', err instanceof Error ? err.message : 'Could not save payment');
    } finally {
      setSavingPay(false);
    }
  };

  const handleExportPdf = async () => {
    if (!party) return;
    setExportingPdf(true);
    try {
      const rangeEntries = await fetchPartyLedgerRange(party.id, startDate, endDate);
      setPdfOpen(false);
      await sharePartyLedgerPdf(party, rangeEntries, startDate, endDate);
    } catch (err) {
      Alert.alert('PDF Error', err instanceof Error ? err.message : 'Could not export statement');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDeleteParty = () => {
    if (!isAdmin || !party) return;
    Alert.alert(
      'Permanently Delete Party?',
      `Permanently delete ${party.name} and all its ledger history from Firestore? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              await deletePartyPermanently(party.id);
              router.back();
            } catch (err) {
              Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete');
            }
          },
        },
      ]
    );
  };

  const handleDeletePayment = (entry: PartyLedgerEntry) => {
    if (!isAdmin) return;
    Alert.alert(
      'Permanently Delete Payment?',
      `Permanently delete this ${entry.type === 'PAYMENT_RECEIVED' ? 'Jama' : 'Udhar'} entry from Firestore and reverse party balance?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              await deletePartyPayment(entry);
              await loadData();
            } catch (err) {
              Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete');
            }
          },
        },
      ]
    );
  };

  const bal = party?.balance ?? 0;
  const balColor = bal > 0 ? colors.success : bal < 0 ? colors.danger : colors.textMuted;
  const balBg = bal > 0 ? colors.successSoft : bal < 0 ? colors.dangerSoft : colors.backgroundElement;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title={party?.name ?? 'Party Ledger'}
        subtitle={party ? `${party.type} • ${party.villageCity} • ${party.phone}` : 'Loading...'}
        onBack={() => router.back()}
        rightSlot={
          isAdmin && party ? (
            <Pressable
              onPress={handleDeleteParty}
              accessibilityLabel="Delete party permanently"
              style={[styles.delHeaderBtn, { backgroundColor: colors.dangerSoft }]}>
              <Trash2 size={18} color={colors.danger} />
            </Pressable>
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
                    {bal > 0 ? 'RECEIVABLE' : bal < 0 ? 'PAYABLE' : 'SETTLED'}
                  </Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <PrimaryButton
                  title="Record Payment (Jama/Udhar)"
                  onPress={() => setPayOpen(true)}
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
          const isIncoming = item.type === 'PAYMENT_RECEIVED' || item.type === 'PURCHASE';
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
                    {item.type.replace('_', ' ')}
                  </Text>
                  <Text style={[styles.entryDesc, { color: colors.textSecondary }]}>
                    {item.description}
                  </Text>
                  <Text style={[styles.entryDate, { color: colors.textMuted }]}>
                    {formatDateDisplay(item.date)}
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
                  {isAdmin &&
                  (item.type === 'PAYMENT_RECEIVED' || item.type === 'PAYMENT_GIVEN') ? (
                    <Pressable
                      onPress={() => handleDeletePayment(item)}
                      style={[styles.entryDelBtn, { backgroundColor: colors.dangerSoft }]}>
                      <Trash2 size={13} color={colors.danger} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            </Card>
          );
        }}
      />

      {/* Record Payment Modal */}
      <Modal visible={payOpen} animationType="slide" onRequestClose={() => setPayOpen(false)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.modalTop,
              { backgroundColor: colors.card, borderBottomColor: colors.border },
            ]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Record Payment (Jama / Udhar)
            </Text>
            <Pressable
              onPress={() => setPayOpen(false)}
              style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.modalBody}>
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
                  Jama (Received)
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
                  Udhar (Paid/Given)
                </Text>
              </Pressable>
            </View>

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
              label="Payment Mode"
              options={['Cash', 'UPI', 'Bank'] as const}
              value={paymentMode}
              onChange={setPaymentMode}
            />
            <FieldInput
              label="Description / Remark"
              value={description}
              onChangeText={setDescription}
              placeholder="e.g. RTGS settlement / Cash received"
            />
            <PrimaryButton
              title="Save Payment Entry"
              onPress={handleSavePayment}
              loading={savingPay}
            />
          </View>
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
  actionRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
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
