import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { sendPasswordResetEmail } from 'firebase/auth';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { auth } from '../firebase/config';
import { Palette } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import StatusBanner from '../components/StatusBanner';
import { getAuthErrorFields, getAuthErrorMessage, isValidEmail, logAuthError, withTimeout, AuthField } from '../utils/authErrors';

export default function ForgotPasswordScreen({ navigation }: any) {
  const { palette: c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorFields, setErrorFields] = useState<AuthField[]>([]);
  const [sent, setSent] = useState(false);
  const inFlight = useRef(false);

  function clearError() {
    setError(null);
    setErrorFields([]);
  }

  async function handleSend() {
    if (inFlight.current) return;
    clearError();
    if (!email.trim()) {
      setError('Please enter your email address.');
      setErrorFields(['email']);
      return;
    }
    if (!isValidEmail(email)) {
      setError("That email address doesn't look right. Please check it.");
      setErrorFields(['email']);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    try {
      await withTimeout(sendPasswordResetEmail(auth, email.trim()));
      // Same message whether or not the address has an account, so this does not reveal who is registered.
      setSent(true);
    } catch (e) {
      logAuthError('password reset', e);
      setError(getAuthErrorMessage(e));
      setErrorFields(getAuthErrorFields(e));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {error !== null && (
        <View style={[styles.bannerWrap, { paddingTop: insets.top + 8 }]}>
          <StatusBanner kind="error" message={error} onDismiss={clearError} />
        </View>
      )}

      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>Reset your password</Text>

          {sent ? (
            <>
              <StatusBanner
                kind="success"
                message="If an account exists for this email, a reset link is on its way. Check your inbox and spam folder."
                onDismiss={() => setSent(false)}
              />
              <TouchableOpacity style={styles.button} onPress={() => navigation.navigate('Login')} accessibilityRole="button">
                <Text style={styles.buttonText}>Back to login</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.subtitle}>Enter the email you signed up with. We'll send you a link to set a new password.</Text>

              <TextInput
                style={[styles.input, errorFields.includes('email') && styles.inputError]}
                placeholder="Email"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  if (error) clearError();
                }}
                editable={!submitting}
              />

              <TouchableOpacity
                style={[styles.button, submitting && styles.buttonBusy]}
                onPress={handleSend}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityState={{ disabled: submitting, busy: submitting }}
              >
                {submitting ? (
                  <View style={styles.buttonContent}>
                    <ActivityIndicator color="#fff" />
                    <Text style={styles.buttonText}>Sending...</Text>
                  </View>
                ) : (
                  <Text style={styles.buttonText}>Send reset link</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => navigation.navigate('Login')} disabled={submitting}>
                <Text style={styles.link}>Back to login</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    bannerWrap: { paddingHorizontal: 16, paddingBottom: 8, backgroundColor: c.background, zIndex: 10 },
    scrollContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 32 },
    title: { fontSize: 24, fontWeight: '700', color: c.text, textAlign: 'center', marginBottom: 10 },
    subtitle: { color: c.textSecondary, textAlign: 'center', marginBottom: 24, lineHeight: 20 },
    input: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
      paddingHorizontal: 20,
      paddingVertical: 14,
      fontSize: 16,
      marginBottom: 14,
      backgroundColor: c.surface,
      color: c.text,
    },
    inputError: { borderColor: '#DC2626', borderWidth: 2 },
    button: {
      backgroundColor: c.primary,
      borderRadius: 14,
      paddingVertical: 15,
      alignItems: 'center',
      marginTop: 8,
    },
    buttonBusy: { opacity: 0.8 },
    buttonContent: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    buttonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
    link: { textAlign: 'center', color: c.primary, fontWeight: '700', marginTop: 20 },
  });
}
