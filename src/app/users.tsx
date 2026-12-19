import { router, useFocusEffect } from 'expo-router';
import { Trash2, UserPlus, X } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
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
import {
  Card,
  ChipSelector,
  FieldInput,
  PrimaryButton,
} from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme } from '@/context/ThemeContext';
import {
  adminCreateStaffUser,
  deleteUserProfile,
  listUsers,
  updateUserRoleOrStatus,
} from '@/services/authService';
import type { UserProfile, UserRole } from '@/types/models';

export default function UsersManagementScreen() {
  const { colors } = useAppTheme();
  const { user, hasRole } = useAuth();
  const { showAlert, showConfirm } = useDialog();
  const isAdmin = hasRole('admin');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
  const [creating, setCreating] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const data = await listUsers();
      setUsers(data);
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Failed to load users', 'danger');
    }
  }, [isAdmin, showAlert]);

  useFocusEffect(
    useCallback(() => {
      loadUsers();
    }, [loadUsers])
  );

  const handleCreateStaff = async () => {
    if (displayName.trim().length < 2 || !email.includes('@') || password.length < 6) {
      showAlert('Check Input', 'Enter valid name, email, and password (min 6 chars).', 'warning');
      return;
    }
    setCreating(true);
    try {
      await adminCreateStaffUser({ email, password, displayName, role });
      setDisplayName('');
      setEmail('');
      setPassword('');
      setModalOpen(false);
      await loadUsers();
      showAlert('Staff Created', 'User can now sign in with their email and password.', 'success');
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Failed to create staff', 'danger');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (target: UserProfile, nextRole: UserRole) => {
    if (target.uid === user?.uid) {
      showAlert('Protected', 'You cannot demote your own currently signed-in admin account.', 'warning');
      return;
    }
    await updateUserRoleOrStatus(target.uid, { role: nextRole });
    await loadUsers();
  };

  const confirmDeleteUser = (target: UserProfile) => {
    if (target.uid === user?.uid) {
      showAlert('Protected', 'You cannot delete your own currently signed-in admin account.', 'warning');
      return;
    }
    showConfirm({
      title: 'Permanently Remove Staff?',
      message: `Permanently delete ${target.displayName} (${target.email}) from Firestore users? Their app access will be revoked immediately.`,
      confirmLabel: 'Delete Permanently',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteUserProfile(target.uid);
          await loadUsers();
        } catch (err) {
          showAlert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete', 'danger');
        }
      },
    });
  };

  if (!isAdmin) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <AppHeader title="User Management" onBack={() => router.back()} />
        <View style={styles.denied}>
          <Text style={[styles.deniedText, { color: colors.danger }]}>
            Only Admins can manage staff users and roles.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title="Staff & Roles"
        subtitle="Admin, Accountant & Operator access"
        onBack={() => router.back()}
        rightSlot={
          <Pressable
            onPress={() => setModalOpen(true)}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}>
            <UserPlus size={16} color="#FFFFFF" />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        }
      />

      <FlatList
        data={users}
        keyExtractor={(item) => item.uid}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card>
            <View style={styles.userTop}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.userName, { color: colors.text }]}>{item.displayName}</Text>
                <Text style={[styles.userEmail, { color: colors.textSecondary }]}>
                  {item.email}
                </Text>
              </View>
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: item.isActive ? colors.successSoft : colors.dangerSoft },
                ]}>
                <Text
                  style={[
                    styles.statusText,
                    { color: item.isActive ? colors.success : colors.danger },
                  ]}>
                  {item.isActive ? 'ACTIVE' : 'DISABLED'}
                </Text>
              </View>
              {item.uid !== user?.uid ? (
                <Pressable
                  onPress={() => confirmDeleteUser(item)}
                  style={[styles.delBtn, { backgroundColor: colors.dangerSoft }]}>
                  <Trash2 size={15} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>

            <ChipSelector<UserRole>
              options={['admin', 'accountant', 'operator'] as const}
              value={item.role}
              onChange={(next) => handleRoleChange(item, next)}
            />
          </Card>
        )}
      />

      <Modal visible={modalOpen} animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.modalTop,
              { backgroundColor: colors.card, borderBottomColor: colors.border },
            ]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Add Staff User</Text>
            <Pressable
              onPress={() => setModalOpen(false)}
              style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <FieldInput
              label="Full Name"
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="e.g. Suresh Accountant"
            />
            <FieldInput
              label="Email Address"
              value={email}
              onChangeText={setEmail}
              placeholder="staff@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <FieldInput
              label="Initial Password (min 6 chars)"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
            />
            <ChipSelector<UserRole>
              label="Role"
              options={['operator', 'accountant', 'admin'] as const}
              value={role}
              onChange={setRole}
            />
            <PrimaryButton
              title="Create Staff Account"
              onPress={handleCreateStaff}
              loading={creating}
            />
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  denied: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  deniedText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  addBtn: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  list: { padding: 16, gap: 12, paddingBottom: 32 },
  userTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  userName: { fontSize: 15, fontWeight: '800' },
  userEmail: { fontSize: 12, marginTop: 2 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusText: { fontSize: 10, fontWeight: '800' },
  delBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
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
