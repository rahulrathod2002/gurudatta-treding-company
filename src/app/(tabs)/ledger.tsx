import { router, useFocusEffect } from 'expo-router';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { ChevronRight, Plus, Search, X } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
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
import { useAppTheme } from '@/context/ThemeContext';
import { partySchema } from '@/schemas/validation';
import {
  createParty,
  fetchPartiesPage,
  getCachedPartiesPreview,
} from '@/services/tradingService';
import type { Party, PartyType } from '@/types/models';
import { formatCurrency, roundMoney } from '@/utils/formatters';

export default function LedgerScreen() {
  const { colors } = useAppTheme();
  const [parties, setParties] = useState<Party[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'All' | PartyType>('All');

  // Add party modal
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<PartyType>('Both');
  const [phone, setPhone] = useState('');
  const [villageCity, setVillageCity] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadParties = useCallback(async () => {
    try {
      const cached = await getCachedPartiesPreview();
      if (cached.length > 0) setParties(cached);
      const page = await fetchPartiesPage();
      setParties(page.items);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } catch {
      // Keep cached
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadParties();
    }, [loadParties])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadParties();
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (!hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPartiesPage(cursor);
      setParties((prev) => [...prev, ...page.items]);
      setCursor(page.lastDoc);
      setHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parties.filter((p) => {
      if (filterType !== 'All' && p.type !== filterType) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.villageCity.toLowerCase().includes(q) ||
        p.phone.includes(q)
      );
    });
  }, [parties, search, filterType]);

  const totals = useMemo(() => {
    return parties.reduce(
      (acc, p) => {
        if (p.balance > 0) acc.receivable = roundMoney(acc.receivable + p.balance);
        if (p.balance < 0) acc.payable = roundMoney(acc.payable + Math.abs(p.balance));
        return acc;
      },
      { receivable: 0, payable: 0 }
    );
  }, [parties]);

  const handleAddParty = async () => {
    const parsed = partySchema.safeParse({
      name,
      type,
      phone,
      villageCity,
      gstNumber,
      notes,
    });
    if (!parsed.success) {
      Alert.alert('Validation Error', parsed.error.issues[0]?.message ?? 'Invalid party');
      return;
    }
    setSaving(true);
    try {
      await createParty(parsed.data);
      setName('');
      setPhone('');
      setVillageCity('');
      setGstNumber('');
      setNotes('');
      setAddOpen(false);
      await loadParties();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to create party');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Party Ledger (हिसाब)"
        subtitle="Receivable & Payable balances"
        rightSlot={
          <Pressable
            onPress={() => setAddOpen(true)}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}>
            <Plus size={18} color="#FFFFFF" />
            <Text style={styles.addBtnText}>Party</Text>
          </Pressable>
        }
      />

      <View style={styles.topSection}>
        <View style={styles.summaryRow}>
          <View style={[styles.sumCard, { backgroundColor: colors.successSoft }]}>
            <Text style={[styles.sumTitle, { color: colors.success }]}>Total Receivable</Text>
            <Text style={[styles.sumNum, { color: colors.success }]}>
              {formatCurrency(totals.receivable)}
            </Text>
          </View>
          <View style={[styles.sumCard, { backgroundColor: colors.dangerSoft }]}>
            <Text style={[styles.sumTitle, { color: colors.danger }]}>Total Payable</Text>
            <Text style={[styles.sumNum, { color: colors.danger }]}>
              {formatCurrency(totals.payable)}
            </Text>
          </View>
        </View>

        <View
          style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Search size={18} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search party, village or phone..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
        </View>

        <ChipSelector
          options={['All', 'Supplier', 'Customer', 'Both'] as const}
          value={filterType}
          onChange={setFilterType}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            No parties yet. Tap &quot;+ Party&quot; above to add farmers, suppliers, or buyers.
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
          const isReceivable = item.balance > 0;
          const isPayable = item.balance < 0;
          const badgeColor = isReceivable
            ? colors.success
            : isPayable
              ? colors.danger
              : colors.textMuted;
          const badgeBg = isReceivable
            ? colors.successSoft
            : isPayable
              ? colors.dangerSoft
              : colors.backgroundElement;

          return (
            <Pressable
              onPress={() => router.push(`/party/${item.id}`)}
              style={({ pressed }) => [{ opacity: pressed ? 0.8 : 1 }]}>
              <Card>
                <View style={styles.partyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.partyName, { color: colors.text }]}>{item.name}</Text>
                    <Text style={[styles.partySub, { color: colors.textSecondary }]}>
                      {item.type} • {item.villageCity} • {item.phone}
                    </Text>
                  </View>
                  <View style={styles.rightWrap}>
                    <View style={[styles.balPill, { backgroundColor: badgeBg }]}>
                      <Text style={[styles.balText, { color: badgeColor }]}>
                        {formatCurrency(Math.abs(item.balance))}
                      </Text>
                      <Text style={[styles.balHint, { color: badgeColor }]}>
                        {isReceivable ? 'Receivable' : isPayable ? 'Payable' : 'Settled'}
                      </Text>
                    </View>
                    <ChevronRight size={18} color={colors.textMuted} />
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        }}
      />

      <Modal visible={addOpen} animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.modalTop,
              { backgroundColor: colors.card, borderBottomColor: colors.border },
            ]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Add New Party</Text>
            <Pressable
              onPress={() => setAddOpen(false)}
              style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <FieldInput
              label="Party / Farmer / Trader Name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Deshmukh Krishi Kendra"
            />
            <ChipSelector
              label="Party Type"
              options={['Supplier', 'Customer', 'Both'] as const}
              value={type}
              onChange={setType}
            />
            <FieldInput
              label="Phone Number"
              value={phone}
              onChangeText={setPhone}
              placeholder="9876543210"
              keyboardType="phone-pad"
            />
            <FieldInput
              label="Village / City"
              value={villageCity}
              onChangeText={setVillageCity}
              placeholder="e.g. Latur"
            />
            <FieldInput
              label="GSTIN (Optional)"
              value={gstNumber}
              onChangeText={(v) => setGstNumber(v.toUpperCase())}
              placeholder="27ABCDE1234F1Z5"
              autoCapitalize="characters"
            />
            <FieldInput
              label="Notes (Optional)"
              value={notes}
              onChangeText={setNotes}
              placeholder="Bank details or address..."
            />
            <PrimaryButton title="Create Party" onPress={handleAddParty} loading={saving} />
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  addBtn: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  topSection: { padding: 16, paddingBottom: 6, gap: 10 },
  summaryRow: { flexDirection: 'row', gap: 10 },
  sumCard: { flex: 1, borderRadius: 12, padding: 12, gap: 2 },
  sumTitle: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  sumNum: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, fontSize: 15 },
  list: { padding: 16, paddingTop: 8, gap: 10, paddingBottom: 32 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14, lineHeight: 20 },
  partyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  partyName: { fontSize: 15, fontWeight: '800' },
  partySub: { fontSize: 12, marginTop: 3 },
  rightWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  balPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'flex-end',
  },
  balText: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  balHint: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  modalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 16, gap: 12 },
});
