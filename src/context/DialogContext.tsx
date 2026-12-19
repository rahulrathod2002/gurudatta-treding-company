import { AlertTriangle, CheckCircle2, Info, Trash2, X } from 'lucide-react-native';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useAppTheme } from '@/context/ThemeContext';

export type DialogTone = 'info' | 'success' | 'warning' | 'danger';
export type DialogButtonVariant = 'primary' | 'accent' | 'danger' | 'outline';

export interface DialogAction {
  label: string;
  variant?: DialogButtonVariant;
  onPress?: () => void | Promise<void>;
}

export interface ShowDialogOptions {
  title: string;
  message: string;
  tone?: DialogTone;
  dismissible?: boolean;
  actions?: DialogAction[];
}

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
  confirmVariant?: DialogButtonVariant;
  onConfirm: () => void | Promise<void>;
}

interface DialogContextValue {
  showDialog: (options: ShowDialogOptions) => void;
  showAlert: (title: string, message: string, tone?: DialogTone) => void;
  showConfirm: (options: ConfirmDialogOptions) => void;
}

const DialogContext = createContext<DialogContextValue | null>(null);

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const { colors, isDark } = useAppTheme();
  const [dialog, setDialog] = useState<ShowDialogOptions | null>(null);
  const [busyIdx, setBusyIdx] = useState<number | null>(null);

  const close = useCallback(() => {
    setBusyIdx(null);
    setDialog(null);
  }, []);

  const showDialog = useCallback((options: ShowDialogOptions) => {
    setBusyIdx(null);
    setDialog(options);
  }, []);

  const showAlert = useCallback(
    (title: string, message: string, tone: DialogTone = 'info') => {
      showDialog({
        title,
        message,
        tone,
        dismissible: true,
        actions: [{ label: 'OK', variant: 'primary' }],
      });
    },
    [showDialog]
  );

  const showConfirm = useCallback(
    (options: ConfirmDialogOptions) => {
      const tone = options.tone ?? 'danger';
      const confirmVariant =
        options.confirmVariant ?? (tone === 'danger' ? 'danger' : 'primary');
      showDialog({
        title: options.title,
        message: options.message,
        tone,
        dismissible: false,
        actions: [
          {
            label: options.cancelLabel ?? 'Cancel',
            variant: 'outline',
          },
          {
            label: options.confirmLabel ?? 'Confirm',
            variant: confirmVariant,
            onPress: options.onConfirm,
          },
        ],
      });
    },
    [showDialog]
  );

  const handleAction = async (action: DialogAction, idx: number) => {
    if (busyIdx !== null) return;
    if (!action.onPress) {
      close();
      return;
    }
    try {
      const res = action.onPress();
      if (res && typeof (res as Promise<void>).then === 'function') {
        setBusyIdx(idx);
        await res;
      }
      close();
    } catch {
      close();
    }
  };

  const tone: DialogTone = dialog?.tone ?? 'info';
  const tonePalette = useMemo(() => {
    if (tone === 'danger') {
      return {
        bg: colors.dangerSoft,
        fg: colors.danger,
        Icon: Trash2,
      };
    }
    if (tone === 'warning') {
      return {
        bg: colors.warningSoft,
        fg: colors.warning,
        Icon: AlertTriangle,
      };
    }
    if (tone === 'success') {
      return {
        bg: colors.successSoft,
        fg: colors.success,
        Icon: CheckCircle2,
      };
    }
    return {
      bg: colors.backgroundElement,
      fg: colors.primary,
      Icon: Info,
    };
  }, [tone, colors]);

  const value = useMemo<DialogContextValue>(
    () => ({ showDialog, showAlert, showConfirm }),
    [showDialog, showAlert, showConfirm]
  );

  const actions = dialog?.actions && dialog.actions.length > 0
    ? dialog.actions
    : [{ label: 'OK', variant: 'primary' as const }];

  const ToneIcon = tonePalette.Icon;

  return (
    <DialogContext.Provider value={value}>
      {children}
      <Modal
        visible={dialog !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          if (dialog?.dismissible !== false && busyIdx === null) {
            close();
          }
        }}>
        <View
          style={[
            styles.backdrop,
            { backgroundColor: isDark ? 'rgba(2, 6, 23, 0.78)' : 'rgba(15, 23, 42, 0.56)' },
          ]}>
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}>
            <View style={[styles.topStrip, { backgroundColor: tonePalette.fg }]} />

            <View style={styles.headerRow}>
              <View style={[styles.iconBadge, { backgroundColor: tonePalette.bg }]}>
                <ToneIcon size={22} color={tonePalette.fg} />
              </View>
              {dialog?.dismissible !== false && busyIdx === null ? (
                <Pressable
                  onPress={close}
                  accessibilityLabel="Close dialog"
                  style={[styles.closeBtn, { backgroundColor: colors.backgroundElement }]}>
                  <X size={16} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <Text style={[styles.title, { color: colors.text }]}>{dialog?.title}</Text>
            <Text style={[styles.message, { color: colors.textSecondary }]}>
              {dialog?.message}
            </Text>

            <View
              style={[
                styles.actionsWrap,
                actions.length === 2 && styles.actionsRow,
              ]}>
              {actions.map((action, idx) => {
                const variant = action.variant ?? 'primary';
                const isOutline = variant === 'outline';
                const bg = isOutline
                  ? colors.inputBg
                  : variant === 'danger'
                    ? colors.danger
                    : variant === 'accent'
                      ? colors.accent
                      : colors.primary;
                const fg = isOutline ? colors.text : '#FFFFFF';
                const isLoading = busyIdx === idx;

                return (
                  <Pressable
                    key={`${action.label}-${idx}`}
                    disabled={busyIdx !== null}
                    onPress={() => handleAction(action, idx)}
                    style={({ pressed }) => [
                      styles.actionBtn,
                      actions.length === 2 && styles.actionBtnHalf,
                      {
                        backgroundColor: bg,
                        borderColor: isOutline ? colors.border : bg,
                        borderWidth: isOutline ? 1.5 : 0,
                        opacity:
                          busyIdx !== null && !isLoading ? 0.55 : pressed ? 0.84 : 1,
                      },
                    ]}>
                    {isLoading ? (
                      <ActivityIndicator size="small" color={fg} />
                    ) : (
                      <Text style={[styles.actionText, { color: fg }]} numberOfLines={1}>
                        {action.label}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </DialogContext.Provider>
  );
}

export function useDialog(): DialogContextValue {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error('useDialog must be used inside DialogProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    paddingTop: 18,
    overflow: 'hidden',
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
  },
  topStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  iconBadge: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 6,
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '500',
    marginBottom: 18,
  },
  actionsWrap: {
    gap: 10,
  },
  actionsRow: {
    flexDirection: 'row',
  },
  actionBtn: {
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnHalf: {
    flex: 1,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
