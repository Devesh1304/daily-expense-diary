import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useAuth } from './AuthContext';
import { DEFAULT_SETTINGS, IS_WEB, LockSettings, loadSettings, saveSettings } from '../security/appLock';

interface AppLockValue {
  settings: LockSettings;
  loaded: boolean;
  locked: boolean;
  unlock: () => void;
  updateSettings: (next: LockSettings) => Promise<void>;
}

const AppLockContext = createContext<AppLockValue | null>(null);

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
const IDLE_CHECK_MS = 15000;

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const { user, authLoading } = useAuth();
  const [settings, setSettings] = useState<LockSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [locked, setLocked] = useState(false);
  const lastActivity = useRef(Date.now());
  const backgroundedAt = useRef<number | null>(null);
  const startupChecked = useRef(false);

  // Keep the latest values for the event listeners below.
  const live = useRef({ active: false, minutes: settings.autoLockMinutes });
  live.current = {
    active: !!user && settings.enabled && !locked,
    minutes: settings.autoLockMinutes,
  };

  useEffect(() => {
    loadSettings().then((s) => {
      setSettings(s);
      setLoaded(true);
    });
  }, []);

  // A user who is already signed in when the app opens starts locked, if the lock is on.
  // Signing in during this session does not lock straight away.
  useEffect(() => {
    if (authLoading || !loaded) return;
    if (!user) {
      setLocked(false);
      return;
    }
    if (!startupChecked.current) {
      startupChecked.current = true;
      setLocked(settings.enabled);
    }
  }, [authLoading, loaded, user, settings.enabled]);

  // Web: track activity, then lock after the idle time.
  useEffect(() => {
    if (!IS_WEB) return;
    const bump = () => {
      lastActivity.current = Date.now();
    };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    return () => ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, bump));
  }, []);

  useEffect(() => {
    if (!IS_WEB || !live.current.active) return;
    lastActivity.current = Date.now();
    const id = setInterval(() => {
      if (live.current.active && Date.now() - lastActivity.current >= live.current.minutes * 60000) {
        setLocked(true);
      }
    }, IDLE_CHECK_MS);
    return () => clearInterval(id);
  }, [user, settings.enabled, locked, settings.autoLockMinutes]);

  // Phone: lock when the app has been in the background longer than the idle time.
  useEffect(() => {
    if (IS_WEB) return;
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'background' || state === 'inactive') {
        backgroundedAt.current = Date.now();
        return;
      }
      if (state === 'active' && backgroundedAt.current !== null) {
        const away = Date.now() - backgroundedAt.current;
        if (live.current.active && away >= live.current.minutes * 60000) setLocked(true);
        backgroundedAt.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  const unlock = useCallback(() => setLocked(false), []);

  const updateSettings = useCallback(async (next: LockSettings) => {
    await saveSettings(next);
    setSettings(next);
    if (!next.enabled) setLocked(false);
  }, []);

  const value = useMemo(
    () => ({ settings, loaded, locked, unlock, updateSettings }),
    [settings, loaded, locked, unlock, updateSettings]
  );

  return <AppLockContext.Provider value={value}>{children}</AppLockContext.Provider>;
}

export function useAppLock(): AppLockValue {
  const ctx = useContext(AppLockContext);
  if (!ctx) throw new Error('useAppLock must be used inside AppLockProvider');
  return ctx;
}
