import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Platform } from 'react-native';

import { auth, db, firebaseConfig } from '@/services/firebase';
import type { UserProfile, UserRole } from '@/types/models';

const SECURE_CREDS_KEY = 'gtc_cached_credentials_v1';
const PROFILE_CACHE_KEY = '@gtc_user_profile_v1';
const BOOTSTRAP_ADMIN_EMAIL = 'maheshbhaurathod@gmail.com';

interface CachedCredentials {
  email: string;
  password: string;
}

async function saveSecureCredentials(email: string, password: string): Promise<void> {
  const payload = JSON.stringify({ email, password } satisfies CachedCredentials);
  if (Platform.OS === 'web') {
    // On web SecureStore is unavailable; rely on Firebase browserLocalPersistence
    return;
  }
  try {
    await SecureStore.setItemAsync(SECURE_CREDS_KEY, payload);
  } catch {
    // Ignore SecureStore failures on unsupported simulators
  }
}

export async function getSecureCredentials(): Promise<CachedCredentials | null> {
  if (Platform.OS === 'web') return null;
  try {
    const raw = await SecureStore.getItemAsync(SECURE_CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedCredentials;
    if (parsed?.email && parsed?.password) return parsed;
    return null;
  } catch {
    return null;
  }
}

export async function clearSecureCredentials(): Promise<void> {
  if (Platform.OS !== 'web') {
    try {
      await SecureStore.deleteItemAsync(SECURE_CREDS_KEY);
    } catch {
      // Ignore
    }
  }
  await AsyncStorage.removeItem(PROFILE_CACHE_KEY).catch(() => {});
}

export async function getCachedUserProfile(): Promise<UserProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export async function fetchOrBootstrapUserProfile(firebaseUser: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const snap = await getDoc(userRef);

  if (snap.exists()) {
    const profile = snap.data() as UserProfile;
    await AsyncStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile)).catch(() => {});
    return profile;
  }

  const email = (firebaseUser.email ?? '').toLowerCase();
  if (email === BOOTSTRAP_ADMIN_EMAIL) {
    const now = Date.now();
    const adminProfile: UserProfile = {
      uid: firebaseUser.uid,
      email,
      displayName: firebaseUser.displayName || 'Mahesh Rathod',
      role: 'admin',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(userRef, adminProfile);
    await AsyncStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(adminProfile)).catch(() => {});
    return adminProfile;
  }

  throw new Error(
    'Your account has not been assigned a role yet. Ask an Admin to activate your user profile.'
  );
}

export async function loginWithEmail(email: string, password: string): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const profile = await fetchOrBootstrapUserProfile(cred.user);
  if (!profile.isActive) {
    await signOut(auth);
    throw new Error('This user account is deactivated. Contact Admin.');
  }
  await saveSecureCredentials(cleanEmail, password);
  return profile;
}

export async function registerInitialAdmin(
  email: string,
  password: string,
  displayName: string
): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail !== BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error(
      `Self-registration is restricted to initial admin (${BOOTSTRAP_ADMIN_EMAIL}). Ask an Admin to create staff accounts.`
    );
  }
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  const now = Date.now();
  const profile: UserProfile = {
    uid: cred.user.uid,
    email: cleanEmail,
    displayName: displayName.trim() || 'Mahesh Rathod',
    role: 'admin',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(doc(db, 'users', cred.user.uid), profile);
  await saveSecureCredentials(cleanEmail, password);
  await AsyncStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile)).catch(() => {});
  return profile;
}

export async function trySilentCachedSignIn(): Promise<UserProfile | null> {
  const creds = await getSecureCredentials();
  if (!creds) return null;
  try {
    return await loginWithEmail(creds.email, creds.password);
  } catch {
    return null;
  }
}

export async function logoutUser(): Promise<void> {
  await clearSecureCredentials();
  await signOut(auth);
}

export async function listUsers(maxCount = 50): Promise<UserProfile[]> {
  const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(maxCount));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as UserProfile);
}

export async function updateUserRoleOrStatus(
  uid: string,
  updates: { role?: UserRole; isActive?: boolean; displayName?: string }
): Promise<void> {
  await updateDoc(doc(db, 'users', uid), {
    ...updates,
    updatedAt: Date.now(),
  });
}

/**
 * Creates a Firebase Auth + Firestore user without signing out the currently logged-in Admin
 * (uses a temporary secondary FirebaseApp instance so Cloud Functions are NOT needed on Spark plan).
 */
export async function adminCreateStaffUser(input: {
  email: string;
  password: string;
  displayName: string;
  role: UserRole;
}): Promise<UserProfile> {
  const secondaryName = `staff-creator-${Date.now()}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  try {
    const secondaryAuth = getAuth(secondaryApp);
    const cleanEmail = input.email.trim().toLowerCase();
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, input.password);
    const now = Date.now();
    const profile: UserProfile = {
      uid: cred.user.uid,
      email: cleanEmail,
      displayName: input.displayName.trim(),
      role: input.role,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    // Write using primary authenticated Admin db instance
    await setDoc(doc(db, 'users', cred.user.uid), profile);
    await signOut(secondaryAuth);
    return profile;
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function deleteUserProfile(uid: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid));
}
