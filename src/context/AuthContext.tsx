import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  updatePassword,
  updateProfile,
  User,
} from 'firebase/auth';
import { auth } from '../firebase/config';
import { deleteAllUserData } from '../firebase/firestore';

// Accounts created at or after this time must verify their email before using the app.
// Accounts created earlier are not asked to verify, so existing users are not locked out.
export const VERIFICATION_REQUIRED_AFTER = Date.parse('2026-12-03T15:18:00Z');

export function needsEmailVerification(user: User | null): boolean {
  if (!user || user.emailVerified) return false;
  const created = user.metadata.creationTime ? Date.parse(user.metadata.creationTime) : 0;
  return created >= VERIFICATION_REQUIRED_AFTER;
}

// Firebase updates the user object in place, which React does not notice.
// Copying it keeps its methods and gives React a new reference to re-render with.
function freshCopy(user: User): User {
  return Object.assign(Object.create(Object.getPrototypeOf(user)), user) as User;
}

interface AuthContextType {
  user: User | null;
  authLoading: boolean;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshUser: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  updateName: (name: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  async function signUp(name: string, email: string, password: string) {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim() });
      setUser(freshCopy(cred.user));
    }
    try {
      await sendEmailVerification(cred.user);
    } catch (e) {
      // The verify screen offers "Resend email", so a failed first send is not fatal.
      if (__DEV__) console.warn('[auth] verification email not sent', e);
    }
  }

  async function signIn(email: string, password: string) {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }

  async function signOut() {
    await fbSignOut(auth);
  }

  async function resendVerification() {
    if (!auth.currentUser) throw new Error('Not signed in');
    await sendEmailVerification(auth.currentUser);
  }

  async function updateName(name: string) {
    const current = auth.currentUser;
    if (!current) throw new Error('Not signed in');
    await updateProfile(current, { displayName: name.trim() });
    setUser(freshCopy(current));
  }

  // Re-checks the current password before changing it, the same as account deletion.
  async function changePassword(currentPassword: string, newPassword: string) {
    const current = auth.currentUser;
    if (!current || !current.email) throw new Error('Not signed in');
    await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, currentPassword));
    await updatePassword(current, newPassword);
  }

  // Permanently deletes the signed-in account and its data. Re-checks the password first,
  // because Firebase only allows account deletion shortly after a sign-in.
  // Data is removed before the login: if the login deletion then fails, the user can sign in
  // and try again, and nothing is left behind that cannot be deleted.
  async function deleteAccount(password: string) {
    const current = auth.currentUser;
    if (!current || !current.email) throw new Error('Not signed in');
    await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, password));
    await deleteAllUserData(current.uid);
    await deleteUser(current);
  }

  // Call after the user taps the link in the email, to pick up the new verified state.
  async function refreshUser() {
    if (!auth.currentUser) return;
    await reload(auth.currentUser);
    setUser(freshCopy(auth.currentUser));
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        signUp,
        signIn,
        signOut,
        resendVerification,
        refreshUser,
        deleteAccount,
        updateName,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
