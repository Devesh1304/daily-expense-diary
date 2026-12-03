import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getAuthErrorCode, getAuthErrorMessage, logAuthError, withTimeout } from '../utils/authErrors';
import { Palette } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import StatusBanner from './StatusBanner';

interface Props {
  visible: boolean;
  onClose: () => void;
}

const MIN_PASSWORD_LENGTH = 6;
const MAX_NAME_LENGTH = 50;
const PASSWORD_CODES = ['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials'];

function passwordErrorMessage(err: unknown): string {
  const code = getAuthErrorCode(err);
  if (code && PASSWORD_CODES.includes(code)) return 'Your current password is incorrect.';
  return getAuthErrorMessage(err);
}

export default function ProfileModal({ visible, onClose }: Props) {
  const { palette: c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const { user, updateName, changePassword } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const nameInFlight = useRef(false);
  const pwInFlight = useRef(false);

  // Start from a clean form each time the screen opens.
  useEffect(() => {
    if (!visible) return;
    setName(user?.displayName ?? '');
    setNameError(null);
    setCurrentPw('');
    setNewPw('');
    setConfirmPw('');
    setPwError(null);
  }, [visible, user?.displayName]);

  async function saveName() {
    if (nameInFlight.current) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Please enter your name.');
      return;
    }
    if (trimmed.length > MAX_NAME_LENGTH) {
      setNameError(`Name must be ${MAX_NAME_LENGTH} characters or fewer.`);
      return;
    }
    if (trimmed === (user?.displayName ?? '')) {
      setNameError('That is already your name.');
      return;
    }
    nameInFlight.current = true;
    setNameBusy(true);
    setNameError(null);
    try {
      await withTimeout(updateName(trimmed));
      showToast('Name updated');
    } catch (e) {
      logAuthError('update name', e);
      setNameError(getAuthErrorMessage(e));
    } finally {
      nameInFlight.current = false;
      setNameBusy(false);
    }
  }

  async function savePassword() {
    if (pwInFlight.current) return;
    if (!currentPw) {
      setPwError('Enter your current password.');
      return;
    }
    if (newPw.length < MIN_PASSWORD_LENGTH) {
      setPwError(`The new password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPw !== confirmPw) {
      setPwError("The new passwords don't match.");
      return;
    }
    if (newPw === currentPw) {
      setPwError('Choose a password different from your current one.');
      return;
    }
    pwInFlight.current = true;
    setPwBusy(true);
    setPwError(null);
    try {
      await withTimeout(changePassword(currentPw, newPw));
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      showToast('Password changed');
    } catch (e) {
      logAuthError('change password', e);
      setPwError(passwordErrorMessage(e));
    } finally {
      pwInFlight.current = false;
      setPwBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Edit profile</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={c.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.email}>Signed in as {user?.email}</Text>

            <Text style={styles.section}>Display name</Text>
            {nameError !== null && (
              <View style={styles.banner}>
                <StatusBanner kind="error" message={nameError} onDismiss={() => setNameError(null)} />
              </View>
            )}
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={(v) => {
                setName(v);
                if (nameError) setNameError(null);
              }}
              placeholder="Your name"
              placeholderTextColor={c.textMuted}
              editable={!nameBusy}
              maxLength={MAX_NAME_LENGTH}
            />
            <TouchableOpacity
              style={[styles.primary, nameBusy && styles.busy]}
              onPress={saveName}
              disabled={nameBusy}
              accessibilityRole="button"
            >
              {nameBusy ? (
                <View style={styles.busyRow}>
                  <ActivityIndicator color="#fff" />
                  <Text style={styles.primaryText}>Saving...</Text>
                </View>
              ) : (
                <Text style={styles.primaryText}>Save name</Text>
              )}
            </TouchableOpacity>

            <Text style={styles.section}>Change password</Text>
            {pwError !== null && (
              <View style={styles.banner}>
                <StatusBanner kind="error" message={pwError} onDismiss={() => setPwError(null)} />
              </View>
            )}
            <Text style={styles.label}>Current password</Text>
            <TextInput
              style={styles.input}
              value={currentPw}
              onChangeText={setCurrentPw}
              secureTextEntry
              editable={!pwBusy}
            />
            <Text style={styles.label}>New password</Text>
            <TextInput
              style={styles.input}
              value={newPw}
              onChangeText={setNewPw}
              secureTextEntry
              editable={!pwBusy}
            />
            <Text style={styles.label}>Confirm new password</Text>
            <TextInput
              style={styles.input}
              value={confirmPw}
              onChangeText={setConfirmPw}
              secureTextEntry
              editable={!pwBusy}
            />
            <TouchableOpacity
              style={[styles.primary, pwBusy && styles.busy]}
              onPress={savePassword}
              disabled={pwBusy}
              accessibilityRole="button"
            >
              {pwBusy ? (
                <View style={styles.busyRow}>
                  <ActivityIndicator color="#fff" />
                  <Text style={styles.primaryText}>Changing...</Text>
                </View>
              ) : (
                <Text style={styles.primaryText}>Change password</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 20 },
    card: {
      backgroundColor: c.surface,
      borderRadius: 20,
      padding: 20,
      maxHeight: '90%',
      width: '100%',
      maxWidth: 420,
      alignSelf: 'center',
      shadowColor: c.shadow,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.12,
      shadowRadius: 16,
      elevation: 8,
    },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    title: { fontSize: 18, fontWeight: '700', color: c.text },
    closeButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    email: { color: c.textMuted, fontSize: 13, marginBottom: 6 },
    section: { color: c.text, fontWeight: '700', fontSize: 15, marginTop: 18, marginBottom: 8 },
    banner: { marginBottom: 10 },
    label: { color: c.textSecondary, fontWeight: '600', fontSize: 13, marginTop: 8, marginBottom: 6 },
    input: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 15,
      backgroundColor: c.surfaceAlt,
      color: c.text,
      marginBottom: 6,
    },
    primary: {
      backgroundColor: c.primary,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center',
      marginTop: 10,
    },
    primaryText: { color: '#fff', fontWeight: '700' },
    busy: { opacity: 0.7 },
    busyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  });
}
