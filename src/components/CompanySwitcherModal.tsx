import { router } from 'expo-router';
import { Building2, Check, Plus, Settings2, X } from 'lucide-react-native';
import React from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useCompany } from '@/context/CompanyContext';
import { useAppTheme } from '@/context/ThemeContext';

interface CompanySwitcherModalProps {
  visible: boolean;
  onClose: () => void;
}

export function CompanySwitcherModal({ visible, onClose }: CompanySwitcherModalProps) {
  const { colors } = useAppTheme();
  const { companies, activeCompanyId, switchCompany } = useCompany();
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'accountant');

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View
          style={[
            styles.topBar,
            { backgroundColor: colors.card, borderBottomColor: colors.border },
          ]}>
          <View style={styles.titleRow}>
            <Building2 size={20} color={colors.primary} />
            <Text style={[styles.title, { color: colors.text }]}>Switch Company</Text>
          </View>
          <Pressable
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
            <X size={20} color={colors.text} />
          </Pressable>
        </View>

        <FlatList
          data={companies}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const active = item.id === activeCompanyId;
            return (
              <Pressable
                onPress={async () => {
                  await switchCompany(item.id);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.companyCard,
                  {
                    backgroundColor: active ? colors.accentSoft : colors.card,
                    borderColor: active ? colors.accent : colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.compName, { color: colors.text }]}>{item.name}</Text>
                  <Text style={[styles.compSub, { color: colors.textSecondary }]}>
                    {item.subtitle || 'Agricultural Commodities & Trading'}
                    {item.gstNumber ? ` • GST ${item.gstNumber}` : ''}
                  </Text>
                </View>
                {active ? (
                  <View style={[styles.checkBadge, { backgroundColor: colors.accent }]}>
                    <Check size={16} color="#FFFFFF" />
                  </View>
                ) : null}
              </Pressable>
            );
          }}
          ListFooterComponent={
            canManage ? (
              <View style={styles.footer}>
                <PrimaryButton
                  title="Add / Manage Companies"
                  onPress={() => {
                    onClose();
                    router.push('/companies');
                  }}
                  icon={<Settings2 size={16} color="#FFFFFF" />}
                />
                <Text style={[styles.hint, { color: colors.textMuted }]}>
                  Each company maintains isolated Parties, Inventory, Purchases, Sales, Expenses, P&amp;L, and Stock Statements.
                </Text>
              </View>
            ) : (
              <View style={styles.footer}>
                <View style={styles.noteRow}>
                  <Plus size={14} color={colors.textMuted} />
                  <Text style={[styles.hint, { color: colors.textMuted }]}>
                    Ask an Admin or Accountant to add or edit companies.
                  </Text>
                </View>
              </View>
            )
          }
        />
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
    padding: 16,
    borderBottomWidth: 1,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 18, fontWeight: '800' },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { padding: 16, gap: 10, paddingBottom: 32 },
  companyCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  compName: { fontSize: 16, fontWeight: '800' },
  compSub: { fontSize: 12, marginTop: 2 },
  checkBadge: {
    width: 30,
    height: 30,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { marginTop: 14, gap: 10 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hint: { fontSize: 12, lineHeight: 18 },
});
