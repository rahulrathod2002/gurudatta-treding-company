import { Plus, Search, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChipSelector, FieldInput, PrimaryButton } from '@/components/ui/FormControls';
import { useAppTheme } from '@/context/ThemeContext';
import { partySchema } from '@/schemas/validation';
import { createParty } from '@/services/tradingService';
import type { Party, PartyType } from '@/types/models';
import { formatCurrency } from '@/utils/formatters';

interface PartyPickerModalProps {
  visible: boolean;
  parties: Party[];
  defaultNewType?: PartyType;
  onClose: () => void;
  onSelect: (party: Party) => void;
  onPartyCreated: (party: Party) => void;
}

export function PartyPickerModal({
  visible,
  parties,
  defaultNewType = 'Both',
  onClose,
  onSelect,
  onPartyCreated,
}: PartyPickerModalProps) {
  const { colors } = useAppTheme();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<PartyType>(defaultNewType);
  const [phone, setPhone] = useState('');
  const [villageCity, setVillageCity] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.villageCity.toLowerCase().includes(q) ||
        p.phone.includes(q)
    );
  }, [parties, search]);

  const handleQuickCreate = async () => {
    const parsed = partySchema.safeParse({
      name,
      type,
      phone,
      villageCity,
      gstNumber: '',
      notes: '',
    });
    if (!parsed.success) {
      Alert.alert('Check Details', parsed.error.issues[0]?.message ?? 'Invalid party details');
      return;
    }
    setSaving(true);
    try {
      const created = await createParty(parsed.data);
      onPartyCreated(created);
      onSelect(created);
      setName('');
      setPhone('');
      setVillageCity('');
      setShowCreate(false);
      onClose();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to create party');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={[styles.topBar, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
          <Text style={[styles.modalTitle, { color: colors.text }]}>
            {showCreate ? 'New Party' : 'Select Party'}
          </Text>
          <View style={styles.topActions}>
            <Pressable
              onPress={() => setShowCreate((v) => !v)}
              style={[styles.toggleBtn, { backgroundColor: colors.accentSoft }]}>
              <Plus size={16} color={colors.accent} />
              <Text style={[styles.toggleText, { color: colors.accent }]}>
                {showCreate ? 'Back to List' : 'Add Party'}
              </Text>
            </Pressable>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
        </View>

        {showCreate ? (
          <View style={styles.createForm}>
            <FieldInput
              label="Party / Farmer / Trader Name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Patil Agro Traders"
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
              placeholder="e.g. 9876543210"
              keyboardType="phone-pad"
            />
            <FieldInput
              label="Village / City"
              value={villageCity}
              onChangeText={setVillageCity}
              placeholder="e.g. Baramati"
            />
            <PrimaryButton title="Save & Select Party" onPress={handleQuickCreate} loading={saving} />
          </View>
        ) : (
          <View style={styles.listWrap}>
            <View
              style={[
                styles.searchBox,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}>
              <Search size={18} color={colors.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search by name, village, or phone..."
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.text }]}
              />
            </View>
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                  No matching parties. Tap &quot;Add Party&quot; above.
                </Text>
              }
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    onSelect(item);
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.partyRow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.partyName, { color: colors.text }]}>{item.name}</Text>
                    <Text style={[styles.partySub, { color: colors.textSecondary }]}>
                      {item.type} • {item.villageCity} • {item.phone}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.partyBal,
                      {
                        color:
                          item.balance > 0
                            ? colors.success
                            : item.balance < 0
                              ? colors.danger
                              : colors.textMuted,
                      },
                    ]}>
                    {formatCurrency(Math.abs(item.balance))}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  toggleText: { fontSize: 13, fontWeight: '700' },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createForm: { padding: 16, gap: 14 },
  listWrap: { flex: 1, padding: 16, gap: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 46,
  },
  searchInput: { flex: 1, fontSize: 15 },
  listContent: { gap: 10, paddingBottom: 24 },
  partyRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  partyName: { fontSize: 15, fontWeight: '700' },
  partySub: { fontSize: 12, marginTop: 2 },
  partyBal: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14 },
});
