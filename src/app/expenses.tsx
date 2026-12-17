import { router, useFocusEffect } from 'expo-router';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { Plus, Trash2 } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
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
import { useAppTheme } from '@/context/ThemeContext';
import { expenseSchema } from '@/schemas/validation';
import {
  createExpense,
  deleteExpense,
  fetchDailyStats,
  fetchDailyStatsRange,
  fetchExpensesPage,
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
  const isAdmin = hasRole('admin');
  const canAccess = hasRole('admin', 'accountant');

  const today = getTodayISO();
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<ExpenseCategory>('Labor/Hamali');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [amountStr, setAmountStr] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const [todayTotal, setTodayTotal] = useState(0);
  const [monthTotal, setMonthTotal] = useState(0);
  const [expenses, setExpenses] = useState<DailyExpense[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadData = useCallback(async () => {
    if (!canAccess) return;
    try {
      const monthStart = `${getMonthPrefix(today)}-01`;
      const [todayStats, monthRange, expPage] = await Promise.all([
        fetchDailyStats(today),
        fetchDailyStatsRange(monthStart, today),
        fetchExpensesPage(),
      ]);
      setTodayTotal(todayStats.totalExpenses);
      setMonthTotal(monthRange.summary.totalExpenses);
      setExpenses(expPage.items);
      setCursor(expPage.lastDoc);
      setHasMore(expPage.hasMore);
    } catch {
      // Offline graceful
    }
  }, [canAccess, today]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleAdd = async () => {
    if (!user) return;
    const parsed = expenseSchema.safeParse({
      date,
      category,
      description,
      amount: amountStr,
      paymentMode,
    });
    if (!parsed.success) {
      Alert.alert('Validation Error', parsed.error.issues[0]?.message ?? 'Invalid expense');
      return;
    }

    setSaving(true);
    try {
      await createExpense(parsed.data, user);
      setAmountStr('');
      setDescription('');
      await loadData();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  };

  const loadMore = async () => {
    if (!hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchExpensesPage(cursor);
      setExpenses((prev) => [...prev, ...page.items]);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const confirmDelete = (item: DailyExpense) => {
    if (!isAdmin) return;
    Alert.alert(
      'Permanently Delete Expense?',
      `Permanently delete ${item.category} (${formatCurrency(item.amount)}) from Firestore? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            await deleteExpense(item);
            await loadData();
          },
        },
      ]
    );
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
        subtitle="Track business costs & update Daily P&L"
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

            <Card>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Add Expense</Text>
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
              <FieldInput
                label="Description"
                value={description}
                onChangeText={setDescription}
                placeholder="e.g. Unloading labor for 40 bags"
              />
              <PrimaryButton
                title="Save Expense"
                onPress={handleAdd}
                loading={saving}
                icon={<Plus size={18} color="#FFFFFF" />}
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
                <Text style={[styles.expDate, { color: colors.textMuted }]}>
                  {formatDateDisplay(item.date)} • {item.createdByName}
                </Text>
              </View>
              <View style={styles.expRight}>
                <Text style={[styles.expAmt, { color: colors.danger }]}>
                  {formatCurrency(item.amount)}
                </Text>
                {isAdmin ? (
                  <Pressable
                    onPress={() => confirmDelete(item)}
                    style={[styles.delBtn, { backgroundColor: colors.dangerSoft }]}>
                    <Trash2 size={15} color={colors.danger} />
                  </Pressable>
                ) : null}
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
