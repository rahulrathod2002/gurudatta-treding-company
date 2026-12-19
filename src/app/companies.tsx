import { router } from 'expo-router';
import { Building2, Check, Edit3, Plus, Trash2, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/ui/AppHeader';
import { Card, FieldInput, PrimaryButton } from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useCompany } from '@/context/CompanyContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme } from '@/context/ThemeContext';
import { companySchema } from '@/schemas/validation';
import { DEFAULT_COMPANY_ID } from '@/services/tradingService';
import type { Company } from '@/types/models';

export default function CompaniesScreen() {
  const { colors } = useAppTheme();
  const { hasRole } = useAuth();
  const { companies, activeCompanyId, switchCompany, addCompany, editCompany, removeCompany } =
    useCompany();
  const { showAlert, showConfirm } = useDialog();

  const canManage = hasRole('admin', 'accountant');
  const isAdmin = hasRole('admin');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [saving, setSaving] = useState(false);

  const openEditor = (comp?: Company) => {
    if (comp) {
      setEditing(comp);
      setName(comp.name);
      setSubtitle(comp.subtitle ?? '');
      setAddress(comp.address ?? '');
      setPhone(comp.phone ?? '');
      setGstNumber(comp.gstNumber ?? '');
    } else {
      setEditing(null);
      setName('');
      setSubtitle('Agricultural Commodities & Trading');
      setAddress('');
      setPhone('');
      setGstNumber('');
    }
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = companySchema.safeParse({
      name,
      subtitle,
      address,
      phone,
      gstNumber,
    });
    if (!parsed.success) {
      showAlert('Validation Error', parsed.error.issues[0]?.message ?? 'Invalid company details', 'warning');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await editCompany(editing.id, parsed.data);
      } else {
        await addCompany(parsed.data);
      }
      setModalOpen(false);
      showAlert(
        editing ? 'Company Updated' : 'Company Created',
        editing
          ? `${parsed.data.name} updated.`
          : `${parsed.data.name} created and set as your active company.`,
        'success'
      );
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Unable to save company', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (comp: Company) => {
    if (!isAdmin || comp.id === DEFAULT_COMPANY_ID) return;
    showConfirm({
      title: 'Permanently Delete Company?',
      message: `Permanently delete "${comp.name}" and ALL its isolated purchases, sales, stock, parties, ledger, and expenses from Firestore? Nothing is stored in any recycle bin.`,
      confirmLabel: 'Delete Permanently',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await removeCompany(comp.id);
        } catch (err) {
          showAlert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete company', 'danger');
        }
      },
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Companies"
        subtitle="Isolated data, stock, bills & P&L per company"
        onBack={() => router.back()}
        rightSlot={
          canManage ? (
            <Pressable
              onPress={() => openEditor()}
              style={[styles.addBtn, { backgroundColor: colors.primary }]}>
              <Plus size={18} color="#FFFFFF" />
              <Text style={styles.addBtnText}>New</Text>
            </Pressable>
          ) : undefined
        }
      />

      <FlatList
        data={companies}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const isActive = item.id === activeCompanyId;
          return (
            <Card style={isActive ? { borderColor: colors.accent, borderWidth: 1.5 } : undefined}>
              <View style={styles.topRow}>
                <View style={[styles.iconBox, { backgroundColor: isActive ? colors.accentSoft : colors.backgroundElement }]}>
                  <Building2 size={20} color={isActive ? colors.accent : colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: colors.text }]}>{item.name}</Text>
                  <Text style={[styles.sub, { color: colors.textSecondary }]}>
                    {item.subtitle || 'Agricultural Commodities & Trading'}
                  </Text>
                  {item.phone || item.gstNumber ? (
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {[item.phone, item.gstNumber ? `GST: ${item.gstNumber}` : '']
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={styles.actions}>
                <Pressable
                  onPress={() => switchCompany(item.id)}
                  style={[
                    styles.selectBtn,
                    {
                      backgroundColor: isActive ? colors.successSoft : colors.primary,
                    },
                  ]}>
                  {isActive ? <Check size={15} color={colors.success} /> : null}
                  <Text
                    style={[
                      styles.selectText,
                      { color: isActive ? colors.success : '#FFFFFF' },
                    ]}>
                    {isActive ? 'Active Company' : 'Switch To This Company'}
                  </Text>
                </Pressable>

                {canManage ? (
                  <Pressable
                    onPress={() => openEditor(item)}
                    style={[styles.iconAction, { backgroundColor: colors.backgroundElement }]}>
                    <Edit3 size={16} color={colors.text} />
                  </Pressable>
                ) : null}

                {isAdmin && item.id !== DEFAULT_COMPANY_ID ? (
                  <Pressable
                    onPress={() => handleDelete(item)}
                    style={[styles.iconAction, { backgroundColor: colors.dangerSoft }]}>
                    <Trash2 size={16} color={colors.danger} />
                  </Pressable>
                ) : null}
              </View>
            </Card>
          );
        }}
      />

      <Modal visible={modalOpen} animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.modalTop,
              { backgroundColor: colors.card, borderBottomColor: colors.border },
            ]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editing ? 'Edit Company' : 'Add New Company'}
            </Text>
            <Pressable
              onPress={() => setModalOpen(false)}
              style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <FieldInput
              label="Company Name *"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Gurudatta Agro Pulse Mill"
            />
            <FieldInput
              label="Tagline / Subtitle"
              value={subtitle}
              onChangeText={setSubtitle}
              placeholder="Agricultural Commodities & Trading"
            />
            <FieldInput
              label="Phone (Optional)"
              value={phone}
              onChangeText={setPhone}
              placeholder="e.g. 9876543210"
              keyboardType="phone-pad"
            />
            <FieldInput
              label="GSTIN (Optional)"
              value={gstNumber}
              onChangeText={(v) => setGstNumber(v.toUpperCase())}
              placeholder="27ABCDE1234F1Z5"
              autoCapitalize="characters"
            />
            <FieldInput
              label="Address (Optional)"
              value={address}
              onChangeText={setAddress}
              placeholder="Market Yard, Pune"
              multiline
            />
            <PrimaryButton
              title={editing ? 'Save Changes' : 'Create & Switch Company'}
              onPress={handleSave}
              loading={saving}
            />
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
  list: { padding: 16, gap: 12, paddingBottom: 36 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  meta: { fontSize: 11, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  selectBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  selectText: { fontSize: 13, fontWeight: '800' },
  iconAction: {
    width: 42,
    height: 42,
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
