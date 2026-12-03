import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useAppLock } from '../context/AppLockContext';
import {
  IS_WEB,
  MAX_PIN_ATTEMPTS,
  PIN_LENGTH,
  PIN_LOCKOUT_MS,
  authenticateWithFingerprint,
  checkPin,
  getFailureState,
  recordFailedAttempt,
  resetFailures,
} from '../security/appLock';
import { Palette } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import PinPad from './PinPad';
import StatusBanner from './StatusBanner';

// Full-screen cover shown over the app while it is locked.
export default function LockScreen() {
  return IS_WEB ? <PinUnlock /> : <FingerprintUnlock />;
}

function useLockStyles() {
  const { palette: c } = useTheme();
  return useMemo(() => makeStyles(c), [c]);
}

function LockFrame({ children }: { children: React.ReactNode }) {
  const styles = useLockStyles();
  return (
    <View style={styles.cover}>
      <View style={styles.logoCircle}>
        <Text style={styles.logoIcon}>₹</Text>
      </View>
      <Text style={styles.title}>Daily Expense Diary</Text>
      <Text style={styles.subtitle}>App is locked</Text>
      {children}
    </View>
  );
}

// Two taps for "sign out", so an accidental tap cannot sign the user out.
function useSignOutLink() {
  const { signOut } = useAuth();
  const { settings, updateSettings } = useAppLock();
  const [armed, setArmed] = useState(false);
  const styles = useLockStyles();

  async function confirm() {
    if (!armed) {
      setArmed(true);
      return;
    }
    await updateSettings({ ...settings, enabled: false });
    await signOut();
  }

  return (
    <TouchableOpacity onPress={confirm} accessibilityRole="button" style={styles.linkWrap}>
      <Text style={styles.link}>
        {armed ? 'Tap again to sign out and turn off app lock' : 'Sign out instead'}
      </Text>
    </TouchableOpacity>
  );
}

function PinUnlock() {
  const styles = useLockStyles();
  const { unlock } = useAppLock();
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(false);
  const checkingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const signOutLink = useSignOutLink();

  // Restore any lockout left over from before a page reload.
  useEffect(() => {
    getFailureState().then((s) => setLockedUntil(s.lockedUntil));
  }, []);

  // Countdown ticker while locked out.
  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const id = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockedUntil) {
        setLockedUntil(0);
        clearInterval(id);
      }
    }, 500);
    return () => clearInterval(id);
  }, [lockedUntil]);

  const secondsLeft = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const lockedOut = secondsLeft > 0;

  // A ref (not state) guards the check, so starting it does not re-run this effect.
  useEffect(() => {
    if (pin.length !== PIN_LENGTH || checkingRef.current || lockedOut) return;
    checkingRef.current = true;
    setChecking(true);
    (async () => {
      try {
        const ok = await checkPin(pin);
        if (ok) {
          await resetFailures();
          unlock();
          return;
        }
        const state = await recordFailedAttempt();
        setPin('');
        if (state.lockedUntil > 0) {
          setLockedUntil(state.lockedUntil);
          setNow(Date.now());
          setError(`Too many wrong attempts. Wait ${Math.ceil(PIN_LOCKOUT_MS / 1000)} seconds.`);
        } else {
          setError(`Incorrect PIN. ${MAX_PIN_ATTEMPTS - state.count} attempts left.`);
        }
      } catch (e) {
        if (__DEV__) console.warn('[applock] PIN check failed', e);
        setPin('');
        setError('Could not check the PIN. Please try again.');
      } finally {
        checkingRef.current = false;
        setChecking(false);
      }
    })();
  }, [pin, lockedOut, unlock]);

  return (
    <LockFrame>
      <Text style={styles.prompt}>Enter your {PIN_LENGTH}-digit PIN</Text>
      {error !== null && (
        <View style={styles.banner}>
          <StatusBanner kind="error" message={error} onDismiss={() => setError(null)} />
        </View>
      )}
      {lockedOut && <Text style={styles.wait}>Try again in {secondsLeft}s</Text>}
      <PinPad value={pin} onChange={(v) => { setPin(v); if (error) setError(null); }} disabled={checking || lockedOut} />
      {signOutLink}
    </LockFrame>
  );
}

function FingerprintUnlock() {
  const styles = useLockStyles();
  const { unlock } = useAppLock();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signOutLink = useSignOutLink();

  async function tryFingerprint() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await authenticateWithFingerprint('Unlock Daily Expense Diary');
      if (ok) unlock();
      else setError('Fingerprint not recognised. Try again.');
    } catch (e) {
      if (__DEV__) console.warn('[applock] fingerprint failed', e);
      setError('Could not open the fingerprint check. Try again.');
    } finally {
      setBusy(false);
    }
  }

  // Ask straight away when the lock appears.
  useEffect(() => {
    tryFingerprint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <LockFrame>
      {error !== null && (
        <View style={styles.banner}>
          <StatusBanner kind="error" message={error} onDismiss={() => setError(null)} />
        </View>
      )}
      <TouchableOpacity
        style={[styles.button, busy && styles.buttonBusy]}
        onPress={tryFingerprint}
        disabled={busy}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>{busy ? 'Waiting for fingerprint...' : 'Unlock with fingerprint'}</Text>
      </TouchableOpacity>
      {signOutLink}
    </LockFrame>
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
      padding: 28,
      zIndex: 1000,
      elevation: 1000,
    },
    logoCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: c.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    logoIcon: { fontSize: 28, fontWeight: '800', color: c.primary },
    title: { fontSize: 22, fontWeight: '700', color: c.text, marginBottom: 4 },
    subtitle: { color: c.textMuted, marginBottom: 28 },
    prompt: { fontSize: 16, fontWeight: '600', color: c.text, marginBottom: 18 },
    banner: { alignSelf: 'stretch', marginBottom: 16 },
    wait: { color: c.debit, fontWeight: '700', marginBottom: 14 },
    button: {
      backgroundColor: c.primary,
      borderRadius: 14,
      paddingVertical: 15,
      paddingHorizontal: 28,
      alignItems: 'center',
      minWidth: 240,
    },
    buttonBusy: { opacity: 0.7 },
    buttonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
    linkWrap: { marginTop: 28, padding: 8 },
    link: { color: c.textMuted, textAlign: 'center' },
  });
}
