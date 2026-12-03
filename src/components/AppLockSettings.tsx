import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppLock } from '../context/AppLockContext';
import { useToast } from '../context/ToastContext';
import {
  AUTO_LOCK_OPTIONS,
  IS_WEB,
  MAX_PIN_ATTEMPTS,
  PIN_LENGTH,
  PIN_LOCKOUT_MS,
  authenticateWithFingerprint,
  checkPin,
  fingerprintAvailable,
  getFailureState,
  hasPin,
  recordFailedAttempt,
  resetFailures,
  setPin,
} from '../security/appLock';
import { Palette } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import PinPad from './PinPad';
import DeleteAccountModal from './DeleteAccountModal';
import ProfileModal from './ProfileModal';
import StatusBanner from './StatusBanner';

interface Props {
  visible: boolean;
  onClose: () => void;
}

type Step = 'none' | 'current' | 'new' | 'confirm';
type Purpose = 'enable' | 'disable' | 'change';

const PROMPTS: Record<Exclude<Step, 'none'>, string> = {
  current: 'Enter your current PIN',
  new: `Choose a ${PIN_LENGTH}-digit PIN`,
  confirm: 'Enter the PIN again',
};

export default function AppLockSettings({ visible, onClose }: Props) {
  const { palette: c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const { settings, updateSettings } = useAppLock();
  const { showToast } = useToast();

  const [step, setStep] = useState<Step>('none');
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const [pin, setPinValue] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinSaved, setPinSaved] = useState(false);
  const busyRef = useRef(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  useEffect(() => {
    if (visible) hasPin().then(setPinSaved);
  }, [visible]);

  function reset() {
    setStep('none');
    setPurpose(null);
    setPinValue('');
    setFirstPin('');
    setError(null);
  }

  function close() {
    reset();
    onClose();
  }

  function begin(next: Purpose, first: Step) {
    setPurpose(next);
    setStep(first);
    setPinValue('');
    setFirstPin('');
    setError(null);
  }

  async function onToggle(next: boolean) {
    setError(null);
    try {
      if (next) {
        if (!IS_WEB) {
          if (!(await fingerprintAvailable())) {
            setError('Set up a fingerprint or screen lock on your phone first.');
            return;
          }
          await updateSettings({ ...settings, enabled: true });
          showToast('App lock is on');
          return;
        }
        if (pinSaved) {
          await updateSettings({ ...settings, enabled: true });
          showToast('App lock is on');
        } else {
          begin('enable', 'new');
        }
        return;
      }

      if (IS_WEB) {
        begin('disable', 'current');
        return;
      }
      const confirmed = await authenticateWithFingerprint('Confirm to turn off app lock');
      if (!confirmed) {
        setError('Fingerprint not recognised. App lock is still on.');
        return;
      }
      await updateSettings({ ...settings, enabled: false });
      showToast('App lock is off');
    } catch (e) {
      if (__DEV__) console.warn('[applock] toggle failed', e);
      setError('Could not change app lock. Please try again.');
    }
  }

  // Runs each time a full PIN is entered during a step.
  useEffect(() => {
    if (step === 'none' || pin.length !== PIN_LENGTH) return;
    handleDigits(pin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  async function handleDigits(value: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (step === 'current') {
        const failures = await getFailureState();
        if (failures.lockedUntil > Date.now()) {
          setError(`Too many wrong attempts. Wait ${Math.ceil(PIN_LOCKOUT_MS / 1000)} seconds.`);
          setPinValue('');
          return;
        }
        const ok = await checkPin(value);
        if (!ok) {
          const state = await recordFailedAttempt();
          setPinValue('');
          setError(
            state.lockedUntil > 0
              ? `Too many wrong attempts. Wait ${Math.ceil(PIN_LOCKOUT_MS / 1000)} seconds.`
              : `Incorrect PIN. ${MAX_PIN_ATTEMPTS - state.count} attempts left.`
          );
          return;
        }
        await resetFailures();
        if (purpose === 'disable') {
          await updateSettings({ ...settings, enabled: false });
          showToast('App lock is off');
          close();
        } else {
          setStep('new');
          setPinValue('');
        }
      } else if (step === 'new') {
        setFirstPin(value);
        setStep('confirm');
        setPinValue('');
      } else if (step === 'confirm') {
        if (value !== firstPin) {
          setError("The PINs don't match. Choose a new PIN.");
          setStep('new');
          setFirstPin('');
          setPinValue('');
          return;
        }
        await setPin(value);
        await resetFailures();
        setPinSaved(true);
        if (purpose === 'enable') {
          await updateSettings({ ...settings, enabled: true });
          showToast('App lock is on');
        } else {
          showToast('PIN changed');
        }
        close();
      }
    } catch (e) {
      if (__DEV__) console.warn('[applock] PIN step failed', e);
      setPinValue('');
      setError('Something went wrong. Please try again.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const inPinFlow = step !== 'none';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Settings</Text>
            <TouchableOpacity onPress={close} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={c.textSecondary} />
            </TouchableOpacity>
          </View>

          {error !== null && (
            <View style={styles.banner}>
              <StatusBanner kind="error" message={error} onDismiss={() => setError(null)} />
            </View>
          )}

          {!inPinFlow && (
            <>
              <View style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>Lock the app</Text>
                  <Text style={styles.rowHint}>
                    {IS_WEB ? 'Asks for your PIN when opened or left idle.' : 'Asks for your fingerprint when opened.'}
                  </Text>
                </View>
                <Switch
                  value={settings.enabled}
                  onValueChange={onToggle}
                  disabled={busy}
                  trackColor={{ false: c.border, true: c.primary }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel="Lock the app"
                />
              </View>

              {settings.enabled && (
                <>
                  <Text style={styles.sectionLabel}>Lock after being idle for</Text>
                  <View style={styles.chips}>
                    {AUTO_LOCK_OPTIONS.map((minutes) => {
                      const active = settings.autoLockMinutes === minutes;
                      return (
                        <TouchableOpacity
                          key={minutes}
                          onPress={() => updateSettings({ ...settings, autoLockMinutes: minutes })}
                          style={[styles.chip, active && styles.chipActive]}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{minutes} min</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}

              {IS_WEB && settings.enabled && (
                <TouchableOpacity style={styles.secondaryButton} onPress={() => begin('change', 'current')} accessibilityRole="button">
                  <Text style={styles.secondaryText}>Change PIN</Text>
                </TouchableOpacity>
              )}

              <Text style={styles.note}>
                {IS_WEB
                  ? 'Your PIN is stored only in this browser. If you forget it, sign out and sign in again, which turns the lock off.'
                  : 'Uses your phone’s fingerprint, or its screen passcode if the fingerprint fails.'}
              </Text>
            </>
          )}

          {!inPinFlow && (
            <>
              <TouchableOpacity style={styles.secondaryButton} onPress={() => setShowProfile(true)} accessibilityRole="button">
                <Text style={styles.secondaryText}>Edit profile</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dangerButton} onPress={() => setShowDelete(true)} accessibilityRole="button">
                <Text style={styles.dangerText}>Delete my account</Text>
              </TouchableOpacity>
            </>
          )}
          <ProfileModal visible={showProfile} onClose={() => setShowProfile(false)} />
          <DeleteAccountModal visible={showDelete} onClose={() => setShowDelete(false)} />

          {inPinFlow && (
            <>
              <Text style={styles.prompt}>{PROMPTS[step as Exclude<Step, 'none'>]}</Text>
              <PinPad
                value={pin}
                onChange={(v) => {
                  setPinValue(v);
                  if (error) setError(null);
                }}
                disabled={busy}
              />
              <TouchableOpacity onPress={reset} style={styles.cancel} accessibilityRole="button">
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      paddingBottom: 32,
    },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    title: { fontSize: 20, fontWeight: '700', color: c.text },
    closeButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    banner: { marginBottom: 12 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
    rowText: { flex: 1 },
    rowTitle: { fontSize: 16, fontWeight: '600', color: c.text },
    rowHint: { fontSize: 12, color: c.textMuted, marginTop: 2 },
    sectionLabel: { marginTop: 16, marginBottom: 8, color: c.textSecondary, fontWeight: '500', fontSize: 13 },
    chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.pillBorder,
      backgroundColor: c.surface,
    },
    chipActive: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.textSecondary, fontWeight: '600' },
    chipTextActive: { color: '#FFFFFF' },
    secondaryButton: {
      marginTop: 16,
      borderWidth: 1.5,
      borderColor: c.primary,
      borderRadius: 14,
      paddingVertical: 12,
      alignItems: 'center',
    },
    secondaryText: { color: c.primary, fontWeight: '700' },
    note: { marginTop: 16, fontSize: 12, color: c.textMuted, lineHeight: 18 },
    prompt: { fontSize: 16, fontWeight: '600', color: c.text, textAlign: 'center', marginVertical: 16 },
    cancel: { marginTop: 20, alignItems: 'center', padding: 8 },
    cancelText: { color: c.textMuted, fontWeight: '600' },
    dangerButton: {
      marginTop: 24,
      borderWidth: 1.5,
      borderColor: c.debit,
      borderRadius: 14,
      paddingVertical: 12,
      alignItems: 'center',
    },
    dangerText: { color: c.debit, fontWeight: '700' },
  });
}
