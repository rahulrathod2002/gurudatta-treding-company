import { ArrowLeft, Building2, ChevronDown, Moon, Sun } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CompanySwitcherModal } from '@/components/CompanySwitcherModal';
import { useCompany } from '@/context/CompanyContext';
import { useAppTheme } from '@/context/ThemeContext';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
  showCompanyBadge?: boolean;
}

export function AppHeader({
  title,
  subtitle,
  onBack,
  rightSlot,
  showCompanyBadge = false,
}: AppHeaderProps) {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const { activeCompany } = useCompany();
  const [switcherOpen, setSwitcherOpen] = useState(false);

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: colors.card,
          borderBottomColor: colors.border,
        },
      ]}>
      <View style={styles.leftRow}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityLabel="Go back"
            style={({ pressed }) => [
              styles.iconBtn,
              { backgroundColor: colors.backgroundElement, opacity: pressed ? 0.7 : 1 },
            ]}>
            <ArrowLeft size={20} color={colors.text} />
          </Pressable>
        ) : null}
        <View style={styles.titleWrap}>
          {showCompanyBadge ? (
            <Pressable
              onPress={() => setSwitcherOpen(true)}
              style={({ pressed }) => [
                styles.companyPill,
                {
                  backgroundColor: colors.accentSoft,
                  borderColor: colors.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}>
              <Building2 size={13} color={colors.accent} />
              <Text style={[styles.companyPillText, { color: colors.accent }]} numberOfLines={1}>
                {activeCompany.name}
              </Text>
              <ChevronDown size={13} color={colors.accent} />
            </Pressable>
          ) : (
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {title}
            </Text>
          )}
          {subtitle ? (
            <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.rightRow}>
        {rightSlot}
        <Pressable
          onPress={toggleTheme}
          accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          style={({ pressed }) => [
            styles.iconBtn,
            {
              backgroundColor: colors.backgroundElement,
              borderColor: colors.border,
              opacity: pressed ? 0.7 : 1,
            },
          ]}>
          {isDark ? (
            <Sun size={19} color={colors.accent} />
          ) : (
            <Moon size={19} color={colors.primary} />
          )}
        </Pressable>
      </View>

      <CompanySwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  titleWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  companyPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  companyPillText: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
