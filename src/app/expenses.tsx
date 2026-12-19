import { router, useFocusEffect } from 'expo-router';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { Edit3, Plus, Trash2, X } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  FlatList,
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
  StatTile,
} from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useCompany } from '@/context/CompanyContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme } from '@/context/ThemeContext';
import { expenseSchema } from '@/schemas/validation';
import {
  createExpense,
  deleteExpense,
  fetchDailyStats,
  fetchDailyStatsRange,
  fetchExpensesPage,
  updateExpense,
} from '@/services/tradingService';
import type { DailyExpense, ExpenseCategory, PaymentMode } from '@/types/models';
import { formatCurrency, formatDateDisplay, getMonthPrefix, getTodayISO } from '@/utils/formatters';

const CATEGORIES: readonly ExpenseCategory[] = [
  'Fuel',
  'Labor/Hamali',
  'Transport',
  'Maintenance',
  'Office',
  'Misc',
];

export default function ExpensesScreen() {
  const { colors } = useAppTheme();
  const { user, hasRole } = useAuth();
  const { activeCompany, activeCompanyId } = useCompany();
  const { showAlert, showConfirm } = useDialog();
  const isAdmin = hasRole('admin');
  const canAccess = hasRole('admin', 'accountant');

  const today = getTodayISO();
  const [editing, setEditing] = useState<DailyExpense | null>(null);
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<ExpenseCategory>('Labor/Hamali');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [amountStr, setAmountStr] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [partyName, setPartyName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const [todayTotal, setTodayTotal] = useState(0);
  const [monthTotal, setMonthTotal] = useState(0);
  const [expenses, setExpenses] = useState<DailyExpense[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const resetForm = () => {
    setEditing(null);
    setDate(today);
    setCategory('Labor/Hamali');
    setPaymentMode('Cash');
    setAmountStr('');
    setVehicleNumber('');
    setPartyName('');
    setDescription('');
  };

  const startEdit = (item: DailyExpense) => {
    setEditing(item);
    setDate(item.date);
    setCategory(item.category);
    setPaymentMode(item.paymentMode);
    setAmountStr(String(item.amount));
    setVehicleNumber(item.vehicleNumber ?? '');
    setPartyName(item.partyName ?? '');
    setDescription(item.description);
  };

  const loadData = useCallback(async () => {
    if (!canAccess) return;
    try {
      const monthStart = `${getMonthPrefix(today)}-01`;
      const [todayStats, monthRange, expPage] = await Promise.all([
        fetchDailyStats(today, activeCompanyId),
        fetchDailyStatsRange(monthStart, today, activeCompanyId),
        fetchExpensesPage(null, activeCompanyId),
      ]);
      setTodayTotal(todayStats.totalExpenses);
      setMonthTotal(monthRange.summary.totalExpenses);
      setExpenses(expPage.items);
      setCursor(expPage.lastDoc);
      setHasMore(expPage.hasMore);
    } catch {
      // Offline graceful
    }
  }, [canAccess, today, activeCompanyId]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleSave = async () => {
    if (!user) return;
    const parsed = expenseSchema.safeParse({
      date,
      category,
      description,
      amount: amountStr,
      paymentMode,
      vehicleNumber,
      partyName,
    });
    if (!parsed.success) {
      showAlert('Validation Error', parsed.error.issues[0]?.message ?? 'Invalid expense', 'warning');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateExpense(editing, parsed.data, activeCompanyId);
      } else {
        await createExpense(parsed.data, user, activeCompanyId);
      }
      resetForm();
      await loadData();
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Failed to save expense', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const loadMore = async () => {
    if (!hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchExpensesPage(cursor, activeCompanyId);
      setExpenses((prev) => [...prev, ...page.items]);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const confirmDelete = (item: DailyExpense) => {
    if (!isAdmin) return;
    showConfirm({
      title: 'Permanently Delete Expense?',
      message: `Permanently delete ${item.category} (${formatCurrency(item.amount)}) from Firestore? It will be removed completely without any recycle bin.`,
      confirmLabel: 'Delete Permanently',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteExpense(item, activeCompanyId);
          await loadData();
        } catch (err) {
          showAlert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete', 'danger');
        }
      },
    });
  };

  if (!canAccess) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <AppHeader title="Daily Expenses" onBack={() => router.back()} />
        <View style={styles.denied}>
          <Text style={[styles.deniedText, { color: colors.danger }]}>
            Access restricted to Admin and Accountant roles.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Daily Expenses"
        subtitle={`${activeCompany.name} • Business Costs`}
        onBack={() => router.back()}
      />

      <FlatList
        data={expenses}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View style={styles.statsRow}>
              <StatTile label="Today's Expenses" value={formatCurrency(todayTotal)} tone="danger" />
              <StatTile
                label="This Month Total"
                value={formatCurrency(monthTotal)}
                tone="accent"
              />
            </View>

            <Card style={editing ? { borderColor: colors.accent, borderWidth: 1.5 } : undefined}>
              <View style={styles.formHeader}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  {editing ? 'Edit Expense Entry' : 'Add Expense'}
                </Text>
                {editing ? (
                  <Pressable onPress={resetForm} style={styles.cancelRow}>
                    <X size={15} color={colors.accent} />
                    <Text style={[styles.cancelText, { color: colors.accent }]}>Cancel</Text>
                  </Pressable>
                ) : null}
              </View>
              <FieldInput label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
              <ChipSelector
                label="Category"
                options={CATEGORIES}
                value={category}
                onChange={setCategory}
              />
              <ChipSelector<PaymentMode>
                label="Payment Mode"
                options={['Cash', 'UPI', 'Bank'] as const}
                value={paymentMode}
                onChange={setPaymentMode}
              />
              <FieldInput
                label="Amount (₹)"
                value={amountStr}
                onChangeText={setAmountStr}
                placeholder="0.00"
                keyboardType="decimal-pad"
                numeric
              />
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <FieldInput
                    label="Driver / Worker Name (Opt)"
                    value={partyName}
                    onChangeText={setPartyName}
                    placeholder="e.g. Suresh"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <FieldInput
                    label="Vehicle No. (Opt)"
                    value={vehicleNumber}
                    onChangeText={(v) => setVehicleNumber(v.toUpperCase())}
                    placeholder="MH12AB1234"
                    autoCapitalize="characters"
                  />
                </View>
              </View>
              <FieldInput
                label="Description"
                value={description}
                onChangeText={setDescription}
                placeholder="e.g. Unloading labor for 40 bags / Diesel"
              />
              <PrimaryButton
                title={editing ? 'Update Expense' : 'Save Expense'}
                onPress={handleSave}
                loading={saving}
                icon={editing ? <Edit3 size={18} color="#FFFFFF" /> : <Plus size={18} color="#FFFFFF" />}
              />
            </Card>

            <Text style={[styles.historyTitle, { color: colors.text }]}>Recent Expenses</Text>
          </View>
        }
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textMuted }]}>No expenses recorded yet.</Text>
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
        renderItem={({ item }) => (
          <Card>
            <View style={styles.expRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.expCat, { color: colors.text }]}>
                  {item.category} • {item.paymentMode}
                </Text>
                <Text style={[styles.expDesc, { color: colors.textSecondary }]}>
                  {item.description}
                </Text>
                {item.partyName || item.vehicleNumber ? (
                  <Text style={[styles.expDate, { color: colors.accent }]}>
                    {[item.partyName, item.vehicleNumber].filter(Boolean).join(' • ')}
                  </Text>
                ) : null}
                <Text style={[styles.expDate, { color: colors.textMuted }]}>
                  {formatDateDisplay(item.date)} • {item.createdByName}
                </Text>
              </View>
              <View style={styles.expRight}>
                <Text style={[styles.expAmt, { color: colors.danger }]}>
                  {formatCurrency(item.amount)}
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable
                    onPress={() => startEdit(item)}
                    accessibilityLabel="Edit expense"
                    style={[styles.delBtn, { backgroundColor: colors.backgroundElement }]}>
                    <Edit3 size={15} color={colors.primary} />
                  </Pressable>
                  {isAdmin ? (
                    <Pressable
                      onPress={() => confirmDelete(item)}
                      style={[styles.delBtn, { backgroundColor: colors.dangerSoft }]}>
                      <Trash2 size={15} color={colors.danger} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            </View>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  denied: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  deniedText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  list: { padding: 16, gap: 10, paddingBottom: 36 },
  headerBlock: { gap: 14, marginBottom: 4 },
  statsRow: { flexDirection: 'row', gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  formHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cancelRow: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4 },
  cancelText: { fontSize: 12, fontWeight: '800' },
  twoCol: { flexDirection: 'row', gap: 10 },
  historyTitle: { fontSize: 15, fontWeight: '800' },
  empty: { textAlign: 'center', marginTop: 28, fontSize: 14 },
  expRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  expCat: { fontSize: 14, fontWeight: '800' },
  expDesc: { fontSize: 13, marginTop: 2 },
  expDate: { fontSize: 11, marginTop: 2 },
  expRight: { alignItems: 'flex-end', gap: 6 },
  expAmt: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  delBtn: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
