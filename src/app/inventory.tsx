import { router, useFocusEffect } from 'expo-router';
import { Plus, Trash2, X } from 'lucide-react-native';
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
import {
  deleteInventoryItem,
  fetchInventoryList,
  upsertInventoryItem,
} from '@/services/tradingService';
import type { InventoryItem, WeightUnit } from '@/types/models';
import { formatCurrency, formatWeight } from '@/utils/formatters';

export default function InventoryScreen() {
  const { colors } = useAppTheme();
  const { hasRole } = useAuth();
  const canEdit = hasRole('admin', 'accountant');
  const isAdmin = hasRole('admin');

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<WeightUnit>('Quintal');
  const [stockStr, setStockStr] = useState('0');
  const [rateStr, setRateStr] = useState('0');
  const [hsnCode, setHsnCode] = useState('');
  const [saving, setSaving] = useState(false);

  const loadItems = useCallback(async () => {
    try {
      const list = await fetchInventoryList();
      setItems(list);
    } catch {
      // ignore
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadItems();
    }, [loadItems])
  );

  const openEditor = (item?: InventoryItem) => {
    if (item) {
      setEditingId(item.id);
      setName(item.name);
      setUnit(item.unit);
      setStockStr(String(item.currentStock));
      setRateStr(String(item.lastRate));
      setHsnCode(item.hsnCode ?? '');
    } else {
      setEditingId(undefined);
      setName('');
      setUnit('Quintal');
      setStockStr('0');
      setRateStr('0');
      setHsnCode('');
    }
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (name.trim().length < 2) {
      Alert.alert('Validation', 'Commodity name is required');
      return;
    }
    setSaving(true);
    try {
      await upsertInventoryItem({
        id: editingId,
        name,
        unit,
        currentStock: parseFloat(stockStr) || 0,
        lastRate: parseFloat(rateStr) || 0,
        hsnCode,
      });
      setModalOpen(false);
      await loadItems();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to save stock');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (item: InventoryItem) => {
    if (!isAdmin) return;
    Alert.alert(
      'Permanently Delete Item?',
      `Permanently delete "${item.name}" from Firestore inventory? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteInventoryItem(item.id);
              await loadItems();
            } catch (err) {
              Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete');
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Inventory & Stock"
        subtitle="Updated automatically by Purchase & Sales"
        onBack={() => router.back()}
        rightSlot={
          canEdit ? (
            <Pressable
              onPress={() => openEditor()}
              style={[styles.addBtn, { backgroundColor: colors.primary }]}>
              <Plus size={18} color="#FFFFFF" />
              <Text style={styles.addBtnText}>Item</Text>
            </Pressable>
          ) : null
        }
      />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            No inventory items yet.
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => (canEdit ? openEditor(item) : undefined)}>
            <Card>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: colors.text }]}>{item.name}</Text>
                  <Text style={[styles.sub, { color: colors.textSecondary }]}>
                    Rate: {formatCurrency(item.lastRate)}/{item.unit}
                    {item.hsnCode ? ` • HSN: ${item.hsnCode}` : ''}
                  </Text>
                </View>
                <View
                  style={[
                    styles.pill,
                    {
                      backgroundColor:
                        item.currentStock <= 5 ? colors.warningSoft : colors.successSoft,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color: item.currentStock <= 5 ? colors.warning : colors.success,
                      },
                    ]}>
                    {formatWeight(item.currentStock, item.unit)}
                  </Text>
                </View>
                {isAdmin ? (
                  <Pressable
                    onPress={() => confirmDelete(item)}
                    style={[styles.delBtn, { backgroundColor: colors.dangerSoft }]}>
                    <Trash2 size={15} color={colors.danger} />
                  </Pressable>
                ) : null}
              </View>
            </Card>
          </Pressable>
        )}
      />

      <Modal visible={modalOpen} animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.modalTop,
              { backgroundColor: colors.card, borderBottomColor: colors.border },
            ]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingId ? 'Adjust Stock Item' : 'New Stock Item'}
            </Text>
            <Pressable
              onPress={() => setModalOpen(false)}
              style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <FieldInput
              label="Commodity Name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Tur Dal / Soybean"
            />
            <ChipSelector<WeightUnit>
              label="Unit"
              options={['Quintal', 'Ton', 'Kg'] as const}
              value={unit}
              onChange={setUnit}
            />
            <FieldInput
              label={`Current Stock (${unit})`}
              value={stockStr}
              onChangeText={setStockStr}
              keyboardType="decimal-pad"
              numeric
            />
            <FieldInput
              label={`Reference Rate (₹ / ${unit})`}
              value={rateStr}
              onChangeText={setRateStr}
              keyboardType="decimal-pad"
              numeric
            />
            <FieldInput
              label="Default HSN Code (Optional)"
              value={hsnCode}
              onChangeText={setHsnCode}
              keyboardType="number-pad"
              numeric
            />
            <PrimaryButton title="Save Stock Item" onPress={handleSave} loading={saving} />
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
  list: { padding: 16, gap: 10, paddingBottom: 32 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { fontSize: 15, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2, fontVariant: ['tabular-nums'] },
  pill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  pillText: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  delBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
