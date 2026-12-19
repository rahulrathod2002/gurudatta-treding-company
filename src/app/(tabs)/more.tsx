import { router } from 'expo-router';
import {
  Activity,
  BarChart3,
  BookOpen,
  Boxes,
  Building2,
  ChevronRight,
  ClipboardList,
  LogOut,
  Moon,
  Receipt,
  Shield,
  Sun,
  Users,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/ui/AppHeader';
import { Card, ChipSelector, PrimaryButton } from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useCompany } from '@/context/CompanyContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme, type ThemePreference } from '@/context/ThemeContext';

function MenuItem({
  title,
  subtitle,
  icon,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        { borderTopColor: colors.border, opacity: pressed ? 0.7 : 1 },
      ]}>
      <View style={[styles.menuIcon, { backgroundColor: colors.backgroundElement }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.menuSub, { color: colors.textSecondary }]}>{subtitle}</Text>
      </View>
      <ChevronRight size={18} color={colors.textMuted} />
    </Pressable>
  );
}

export default function MoreScreen() {
  const { colors, isDark, preference, setThemePreference, toggleTheme } = useAppTheme();
  const { user, signOut, hasRole } = useAuth();
  const { activeCompany, companies } = useCompany();
  const { showConfirm } = useDialog();

  const canViewFinance = hasRole('admin', 'accountant');
  const isAdmin = hasRole('admin');

  const handleSignOut = () => {
    showConfirm({
      title: 'Sign Out',
      message: 'Sign out from this device? Cached auto-login will be cleared.',
      confirmLabel: 'Sign Out',
      tone: 'danger',
      onConfirm: () => signOut(),
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader title="More & Settings" subtitle="Modules, Theme & Diagnostics" />

      <ScrollView contentContainerStyle={styles.scroll}>
        <Card>
          <View style={styles.profileRow}>
            <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
              <Text style={styles.avatarText}>
                {(user?.displayName?.[0] ?? 'G').toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.userName, { color: colors.text }]}>
                {user?.displayName ?? 'User'}
              </Text>
              <Text style={[styles.userEmail, { color: colors.textSecondary }]}>
                {user?.email}
              </Text>
            </View>
            <View style={[styles.roleBadge, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.roleText, { color: colors.accent }]}>
                {(user?.role ?? 'operator').toUpperCase()}
              </Text>
            </View>
          </View>
        </Card>

        <Card>
          <View style={styles.themeHeader}>
            <View style={styles.themeLeft}>
              {isDark ? (
                <Moon size={18} color={colors.accent} />
              ) : (
                <Sun size={18} color={colors.primary} />
              )}
              <Text style={[styles.cardTitle, { color: colors.text }]}>Appearance Theme</Text>
            </View>
            <Pressable
              onPress={toggleTheme}
              style={[styles.quickToggle, { backgroundColor: colors.backgroundElement }]}>
              <Text style={[styles.quickToggleText, { color: colors.text }]}>
                {isDark ? 'Switch Light' : 'Switch Dark'}
              </Text>
            </Pressable>
          </View>

          <ChipSelector<ThemePreference>
            options={['system', 'light', 'dark'] as const}
            value={preference}
            onChange={setThemePreference}
          />
          <Text style={[styles.themeHint, { color: colors.textMuted }]}>
            Saved in AsyncStorage. Set to &quot;system&quot; to follow your Android display theme.
          </Text>
        </Card>

        <Card style={styles.menuCard}>
          <Text style={[styles.menuSectionTitle, { color: colors.textMuted }]}>
            BUSINESS MODULES
          </Text>

          <MenuItem
            title="Companies (Multi-Company)"
            subtitle={`Active: ${activeCompany.name} (${companies.length} total)`}
            icon={<Building2 size={18} color={colors.primary} />}
            onPress={() => router.push('/companies')}
          />

          <MenuItem
            title="Stock Statement & Movement"
            subtitle="Who sent, who sold, available stock, filters & PDF"
            icon={<ClipboardList size={18} color={colors.accent} />}
            onPress={() => router.push('/stock-statement')}
          />

          <MenuItem
            title="Party Bill Record (Hisaab-Kitab)"
            subtitle="Unique parties, receivable, advance, settlement & PDF"
            icon={<BookOpen size={18} color={colors.primary} />}
            onPress={() => router.push('/party-bills')}
          />

          {canViewFinance ? (
            <MenuItem
              title="Daily Expenses"
              subtitle="Fuel, Labor/Hamali, Transport, Office & monthly totals"
              icon={<Receipt size={18} color={colors.danger} />}
              onPress={() => router.push('/expenses')}
            />
          ) : null}

          {canViewFinance ? (
            <MenuItem
              title="Daily Loss & Profit (P&L)"
              subtitle="Sales, Purchases, Expenses, Net Margin & PDF Report"
              icon={<BarChart3 size={18} color={colors.success} />}
              onPress={() => router.push('/profit-loss')}
            />
          ) : null}

          <MenuItem
            title="Inventory / Stock Levels"
            subtitle="Live commodity weights & HSN codes"
            icon={<Boxes size={18} color={colors.accent} />}
            onPress={() => router.push('/inventory')}
          />

          {isAdmin ? (
            <MenuItem
              title="User & Role Management"
              subtitle="Create staff accounts & assign Admin / Accountant / Operator"
              icon={<Users size={18} color={colors.primary} />}
              onPress={() => router.push('/users')}
            />
          ) : null}
        </Card>

        <Card style={styles.menuCard}>
          <Text style={[styles.menuSectionTitle, { color: colors.textMuted }]}>
            SYSTEM &amp; FIREBASE SPARK
          </Text>
          <MenuItem
            title="Firebase Diagnostics"
            subtitle="Test Auth role, live Firestore round-trip & Spark cache habits"
            icon={<Activity size={18} color={colors.primary} />}
            onPress={() => router.push('/diagnostics')}
          />
          <View style={[styles.infoRow, { borderTopColor: colors.border }]}>
            <Shield size={16} color={colors.success} />
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>
              Spark Plan Mode: Local PDFs (`expo-print`), no Storage/Functions billing.
            </Text>
          </View>
        </Card>

        <PrimaryButton
          title="Sign Out"
          onPress={handleSignOut}
          variant="danger"
          icon={<LogOut size={18} color="#FFFFFF" />}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 36 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  userName: { fontSize: 16, fontWeight: '800' },
  userEmail: { fontSize: 12, marginTop: 2 },
  roleBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  roleText: { fontSize: 11, fontWeight: '800' },
  themeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  themeLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  quickToggle: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  quickToggleText: { fontSize: 12, fontWeight: '700' },
  themeHint: { fontSize: 12, lineHeight: 17 },
  menuCard: { padding: 0, overflow: 'hidden', gap: 0 },
  menuSectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  menuIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: { fontSize: 15, fontWeight: '700' },
  menuSub: { fontSize: 12, marginTop: 2 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  infoText: { flex: 1, fontSize: 12 },
});
