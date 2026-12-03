import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Web: 6-digit PIN (salted, hashed in the browser) + auto-lock on inactivity.
// Phone: fingerprint / device passcode through the phone's own lock.
export const IS_WEB = Platform.OS === 'web';
export const PIN_LENGTH = 6;
export const AUTO_LOCK_OPTIONS = [1, 5, 15, 30]; // minutes
export const DEFAULT_AUTO_LOCK_MINUTES = 5;
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 30000;

const SETTINGS_KEY = 'appLock.settings';
const PIN_KEY = 'appLock.pin';
const FAILURES_KEY = 'appLock.failures';

export interface LockSettings {
  enabled: boolean;
  autoLockMinutes: number;
}

export const DEFAULT_SETTINGS: LockSettings = { enabled: false, autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES };

export async function loadSettings(): Promise<LockSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      enabled: !!parsed.enabled,
      autoLockMinutes: AUTO_LOCK_OPTIONS.includes(parsed.autoLockMinutes)
        ? parsed.autoLockMinutes
        : DEFAULT_AUTO_LOCK_MINUTES,
    };
  } catch (e) {
    if (__DEV__) console.warn('[applock] could not read settings', e);
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: LockSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// ---------- PIN (web) ----------

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Repeated SHA-256 with a per-PIN salt slows down guessing if the stored hash is ever copied.
async function hashPin(pin: string, salt: string): Promise<string> {
  let digest: ArrayBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  for (let i = 0; i < 5000; i++) {
    digest = await crypto.subtle.digest('SHA-256', digest);
  }
  return toHex(digest);
}

export async function hasPin(): Promise<boolean> {
  return !!(await AsyncStorage.getItem(PIN_KEY));
}

export async function setPin(pin: string): Promise<void> {
  const salt = randomSalt();
  const hash = await hashPin(pin, salt);
  await AsyncStorage.setItem(PIN_KEY, JSON.stringify({ salt, hash }));
}

export async function checkPin(pin: string): Promise<boolean> {
  const raw = await AsyncStorage.getItem(PIN_KEY);
  if (!raw) return false;
  const { salt, hash } = JSON.parse(raw) as { salt: string; hash: string };
  return (await hashPin(pin, salt)) === hash;
}

export async function clearPin(): Promise<void> {
  await AsyncStorage.removeItem(PIN_KEY);
  await AsyncStorage.removeItem(FAILURES_KEY);
}

// ---------- Wrong-PIN lockout (kept in storage so a page reload does not reset it) ----------

interface FailureState {
  count: number;
  lockedUntil: number; // epoch ms, 0 when not locked out
}

export async function getFailureState(): Promise<FailureState> {
  try {
    const raw = await AsyncStorage.getItem(FAILURES_KEY);
    return raw ? (JSON.parse(raw) as FailureState) : { count: 0, lockedUntil: 0 };
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
}

export async function recordFailedAttempt(): Promise<FailureState> {
  const current = await getFailureState();
  const count = current.count + 1;
  const next: FailureState = {
    count: count >= MAX_PIN_ATTEMPTS ? 0 : count,
    lockedUntil: count >= MAX_PIN_ATTEMPTS ? Date.now() + PIN_LOCKOUT_MS : 0,
  };
  await AsyncStorage.setItem(FAILURES_KEY, JSON.stringify(next));
  return next;
}

export async function resetFailures(): Promise<void> {
  await AsyncStorage.removeItem(FAILURES_KEY);
}

// ---------- Fingerprint (phone) ----------

export async function fingerprintAvailable(): Promise<boolean> {
  if (IS_WEB) return false;
  const LocalAuth = await import('expo-local-authentication');
  const hardware = await LocalAuth.hasHardwareAsync();
  const enrolled = await LocalAuth.isEnrolledAsync();
  return hardware && enrolled;
}

export async function authenticateWithFingerprint(reason: string): Promise<boolean> {
  const LocalAuth = await import('expo-local-authentication');
  const result = await LocalAuth.authenticateAsync({
    promptMessage: reason,
    cancelLabel: 'Cancel',
    disableDeviceFallback: false, // allows the phone's passcode when the fingerprint fails
  });
  return result.success;
}
