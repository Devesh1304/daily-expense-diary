import React, { useMemo, useRef, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useAppLock } from '../context/AppLockContext';
import { useToast } from '../context/ToastContext';
import { clearPin } from '../security/appLock';
import { FALLBACK_AUTH_MESSAGE, getAuthErrorCode, getAuthErrorMessage, logAuthError, withTimeout } from '../utils/authErrors';
import { Palette } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import StatusBanner from './StatusBanner';

interface Props {
  visible: boolean;
  onClose: () => void;
}

const CONFIRM_WORD = 'DELETE';
const PASSWORD_CODES = ['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials'];

function deleteErrorMessage(err: unknown): string {
  const code = getAuthErrorCode(err);
  if (code && PASSWORD_CODES.includes(code)) return 'That password is incorrect.';
  const message = getAuthErrorMessage(err);
  return message === FALLBACK_AUTH_MESSAGE ? 'Could not delete your account. Please try again.' : message;
}

export default function DeleteAccountModal({ visible, onClose }: Props) {
  const { palette: c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const { deleteAccount } = useAuth();
  const { settings, updateSettings } = useAppLock();
  const { showToast } = useToast();
  const [confirmWord, setConfirmWord] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const canDelete = confirmWord.trim().toUpperCase() === CONFIRM_WORD && password.length > 0 && !busy;

  function close() {
    if (busy) return;
    setConfirmWord('');
    setPassword('');
    setError(null);
    onClose();
  }

  async function handleDelete() {
    if (inFlight.current || !canDelete) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await withTimeout(deleteAccount(password));
      // The account is gone, so the app returns to the login screen. Clear this device's lock data too.
      await clearPin();
      if (settings.enabled) await updateSettings({ ...settings, enabled: false });
      showToast('Your account has been deleted');
    } catch (e) {
      logAuthError('delete account', e);
      setError(deleteErrorMessage(e));
      setBusy(false);
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Delete your account?</Text>
          <Text style={styles.body}>
            This permanently deletes your login, every entry and every ledger account. It cannot be undone.
            To keep a copy, export your entries to Excel from the Transactions screen first.
          </Text>

          {error !== null && (
            <View style={styles.banner}>
              <StatusBanner kind="error" message={error} onDismiss={() => setError(null)} />
            </View>
          )}

          <Text style={styles.label}>Type {CONFIRM_WORD} to confirm</Text>
          <TextInput
            style={styles.input}
            value={confirmWord}
            onChangeText={setConfirmWord}
            placeholder={CONFIRM_WORD}
            placeholderTextColor={c.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
          />

          <Text style={styles.label}>Your password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            placeholderTextColor={c.textMuted}
            secureTextEntry
            editable={!busy}
          />

          <View style={styles.buttons}>
            <TouchableOpacity style={[styles.button, styles.cancel]} onPress={close} disabled={busy} accessibilityRole="button">
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.delete, !canDelete && styles.disabled]}
              onPress={handleDelete}
              disabled={!canDelete}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canDelete, busy }}
            >
              {busy ? (
                <View style={styles.busyRow}>
                  <ActivityIndicator color="#fff" />
                  <Text style={styles.deleteText}>Deleting...</Text>
                </View>
              ) : (
                <Text style={styles.deleteText}>Delete account</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: 24 },
    card: {
      backgroundColor: c.surface,
      borderRadius: 16,
      padding: 20,
      width: '100%',
      maxWidth: 380,
      shadowColor: c.shadow,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.12,
      shadowRadius: 16,
      elevation: 8,
    },
    title: { color: c.text, fontSize: 18, fontWeight: '700', marginBottom: 8 },
    body: { color: c.textSecondary, fontSize: 14, lineHeight: 20, marginBottom: 14 },
    banner: { marginBottom: 12 },
    label: { color: c.textSecondary, fontWeight: '600', fontSize: 13, marginTop: 10, marginBottom: 6 },
    input: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 15,
      backgroundColor: c.surfaceAlt,
      color: c.text,
    },
    buttons: { flexDirection: 'row', gap: 12, marginTop: 20 },
    button: { flex: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
    cancel: { borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceAlt },
    cancelText: { color: c.textSecondary, fontWeight: '600' },
    delete: { backgroundColor: c.debit },
    disabled: { opacity: 0.4 },
    deleteText: { color: '#fff', fontWeight: '700' },
    busyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  });
}
