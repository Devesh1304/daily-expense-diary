import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { auth } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Palette } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import StatusBanner from '../components/StatusBanner';
import { getAuthErrorMessage, logAuthError, withTimeout } from '../utils/authErrors';

const RESEND_COOLDOWN_SECONDS = 60;

// Shown after sign-up until the email link has been opened.
export default function VerifyEmailScreen() {
  const { palette: c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const { user, signOut, resendVerification, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [busy, setBusy] = useState<'check' | 'resend' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const busyRef = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  async function checkVerified() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy('check');
    setError(null);
    try {
      await withTimeout(refreshUser());
      // If still unverified, this screen stays. Once verified, the app moves on by itself.
      if (auth.currentUser && !auth.currentUser.emailVerified) {
        setError('Not verified yet. Open the link in the email we sent, then try again.');
      }
    } catch (e) {
      logAuthError('email check', e);
      setError(getAuthErrorMessage(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  async function resend() {
    if (busyRef.current || cooldown > 0) return;
    busyRef.current = true;
    setBusy('resend');
    setError(null);
    try {
      await withTimeout(resendVerification());
      showToast('Verification email sent');
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (e) {
      logAuthError('resend verification', e);
      setError(getAuthErrorMessage(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  return (
    <View style={[styles.cover, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.iconCircle}>
        <Ionicons name="mail-outline" size={32} color={c.primary} />
      </View>
      <Text style={styles.title}>Check your email</Text>
      <Text style={styles.body}>
        We sent a verification link to{'\n'}
        <Text style={styles.email}>{user?.email}</Text>
        {'\n\n'}Open the link, then come back and tap the button below. Check your spam folder if you don't see it.
      </Text>

      {error !== null && (
        <View style={styles.banner}>
          <StatusBanner kind="error" message={error} onDismiss={() => setError(null)} />
        </View>
      )}

      <TouchableOpacity
        style={[styles.primary, busy !== null && styles.busy]}
        onPress={checkVerified}
        disabled={busy !== null}
        accessibilityRole="button"
      >
        {busy === 'check' ? (
          <View style={styles.buttonContent}>
            <ActivityIndicator color="#fff" />
            <Text style={styles.primaryText}>Checking...</Text>
          </View>
        ) : (
          <Text style={styles.primaryText}>I've verified my email</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.secondary, (busy !== null || cooldown > 0) && styles.busy]}
        onPress={resend}
        disabled={busy !== null || cooldown > 0}
        accessibilityRole="button"
      >
        <Text style={styles.secondaryText}>
          {busy === 'resend' ? 'Sending...' : cooldown > 0 ? `Resend email in ${cooldown}s` : 'Resend email'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={signOut} disabled={busy !== null} accessibilityRole="button" style={styles.linkWrap}>
        <Text style={styles.link}>Use a different account</Text>
      </TouchableOpacity>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    cover: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: c.background,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 28,
      zIndex: 900,
      elevation: 900,
    },
    iconCircle: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: c.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 18,
    },
    title: { fontSize: 22, fontWeight: '700', color: c.text, marginBottom: 12 },
    body: { fontSize: 15, color: c.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 20 },
    email: { fontWeight: '700', color: c.text },
    banner: { alignSelf: 'stretch', marginBottom: 16 },
    primary: {
      alignSelf: 'stretch',
      backgroundColor: c.primary,
      borderRadius: 14,
      paddingVertical: 15,
      alignItems: 'center',
      marginBottom: 12,
    },
    primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
    secondary: {
      alignSelf: 'stretch',
      borderWidth: 1.5,
      borderColor: c.primary,
      borderRadius: 14,
      paddingVertical: 13,
      alignItems: 'center',
    },
    secondaryText: { color: c.primary, fontWeight: '700' },
    busy: { opacity: 0.6 },
    buttonContent: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    linkWrap: { marginTop: 24, padding: 8 },
    link: { color: c.textMuted, textAlign: 'center' },
  });
}
