import { Lock, LogIn, Moon, ShieldCheck, Sun, UserPlus } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, FieldInput, PrimaryButton } from '@/components/ui/FormControls';
import { useAuth } from '@/context/AuthContext';
import { useDialog } from '@/context/DialogContext';
import { useAppTheme } from '@/context/ThemeContext';
import { loginSchema } from '@/schemas/validation';

export default function LoginScreen() {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const { signIn, setupInitialAdmin, authError } = useAuth();
  const { showAlert } = useDialog();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('Mahesh Rathod');
  const [isSetupMode, setIsSetupMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const activeError = errorMsg ?? authError;

  const handleSubmit = async () => {
    setErrorMsg(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid email or password');
      return;
    }

    setSubmitting(true);
    try {
      if (isSetupMode) {
        await setupInitialAdmin(parsed.data.email, parsed.data.password, displayName);
      } else {
        await signIn(parsed.data.email, parsed.data.password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed';
      if (msg.includes('auth/configuration-not-found')) {
        setErrorMsg(
          'Firebase Email/Password sign-in is not enabled yet. Enable Email/Password in Firebase Console → Authentication → Sign-in method.'
        );
      } else if (msg.includes('auth/user-not-found') || msg.includes('auth/invalid-credential')) {
        setErrorMsg(
          isSetupMode
            ? msg
            : 'Invalid credentials or account not created yet. For first-time admin setup, switch to "First-Time Admin Setup" below.'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <View style={[styles.sparkPill, { backgroundColor: colors.accentSoft }]}>
              <ShieldCheck size={14} color={colors.accent} />
              <Text style={[styles.sparkText, { color: colors.accent }]}>
                Firebase Auth • Spark Plan
              </Text>
            </View>
            <Pressable
              onPress={toggleTheme}
              style={[styles.themeBtn, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {isDark ? (
                <Sun size={18} color={colors.accent} />
              ) : (
                <Moon size={18} color={colors.primary} />
              )}
            </Pressable>
          </View>

          <View style={styles.brandBlock}>
            <Image
              source={require('../../../assets/images/icon.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={[styles.brandName, { color: colors.text }]}>
              Gurudatta Treding Company
            </Text>
            <Text style={[styles.brandSub, { color: colors.textSecondary }]}>
              Purchase, Sales, Party Ledger &amp; Daily P&amp;L
            </Text>
          </View>

          <Card>
            <View style={styles.cardHeader}>
              <Lock size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                {isSetupMode ? 'First-Time Admin Setup' : 'Staff Sign In'}
              </Text>
            </View>

            {isSetupMode ? (
              <FieldInput
                label="Admin Display Name"
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Mahesh Rathod"
              />
            ) : null}

            <FieldInput
              label="Email Address"
              value={email}
              onChangeText={setEmail}
              placeholder="name@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <FieldInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Enter password"
              secureTextEntry
              autoCapitalize="none"
            />

            {activeError ? (
              <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                <Text style={[styles.errorBoxText, { color: colors.danger }]}>{activeError}</Text>
              </View>
            ) : null}

            <PrimaryButton
              title={isSetupMode ? 'Create Admin & Sign In' : 'Sign In'}
              onPress={handleSubmit}
              loading={submitting}
              icon={
                isSetupMode ? (
                  <UserPlus size={18} color="#FFFFFF" />
                ) : (
                  <LogIn size={18} color="#FFFFFF" />
                )
              }
            />

            <Pressable
              onPress={() => {
                setErrorMsg(null);
                setIsSetupMode((v) => !v);
              }}
              style={styles.switchBtn}>
              <Text style={[styles.switchText, { color: colors.primary }]}>
                {isSetupMode
                  ? 'Already have an account? Back to Sign In'
                  : 'First-time launch? Initialize Admin Account'}
              </Text>
            </Pressable>
          </Card>

          <Pressable
            onPress={() =>
              showAlert(
                'Cached Auto-Login',
                'After your first successful sign-in, your session and role are persisted via AsyncStorage + SecureStore so future launches open directly to your Dashboard.',
                'info'
              )
            }
            style={styles.helpBtn}>
            <Text style={[styles.helpText, { color: colors.textMuted }]}>
              How cached login works • Roles: Admin / Accountant / Operator
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    padding: 20,
    justifyContent: 'center',
    gap: 18,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sparkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  sparkText: { fontSize: 12, fontWeight: '700' },
  themeBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandBlock: {
    alignItems: 'center',
    gap: 6,
    marginVertical: 4,
  },
  logo: {
    width: 92,
    height: 92,
    borderRadius: 20,
  },
  brandName: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  brandSub: {
    fontSize: 13,
    textAlign: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  errorBox: {
    borderRadius: 10,
    padding: 10,
  },
  errorBoxText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  switchBtn: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  switchText: {
    fontSize: 13,
    fontWeight: '700',
  },
  helpBtn: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  helpText: {
    fontSize: 12,
    textAlign: 'center',
  },
});
