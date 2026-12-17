import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { Platform } from 'react-native';

export const firebaseConfig = {
  apiKey:
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY ??
    'AIzaSyAE3QU7fBIT4aQYl5pX5M_qlbRVNV0znyw',
  authDomain:
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ??
    'gurudatta-treding-company.firebaseapp.com',
  projectId:
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ??
    'gurudatta-treding-company',
  storageBucket:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ??
    'gurudatta-treding-company.firebasestorage.app',
  messagingSenderId:
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '798643658446',
  appId:
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID ??
    '1:798643658446:web:a3d03c21edc81734cbfa9f',
};

const isNewApp = getApps().length === 0;
export const app: FirebaseApp = isNewApp ? initializeApp(firebaseConfig) : getApp();

type AuthModuleWithRN = typeof FirebaseAuth & {
  getReactNativePersistence?: (storage: typeof AsyncStorage) => FirebaseAuth.Persistence;
};

function createAuth(): FirebaseAuth.Auth {
  if (!isNewApp) {
    return FirebaseAuth.getAuth(app);
  }
  try {
    if (Platform.OS !== 'web') {
      const rnPersistenceFactory = (FirebaseAuth as AuthModuleWithRN).getReactNativePersistence;
      if (typeof rnPersistenceFactory === 'function') {
        return FirebaseAuth.initializeAuth(app, {
          persistence: rnPersistenceFactory(AsyncStorage),
        });
      }
    }
    return FirebaseAuth.initializeAuth(app, {
      persistence: FirebaseAuth.browserLocalPersistence,
    });
  } catch {
    return FirebaseAuth.getAuth(app);
  }
}

function createFirestore(): Firestore {
  if (!isNewApp) {
    return getFirestore(app);
  }
  try {
    if (Platform.OS === 'web') {
      return initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    }
    return initializeFirestore(app, {
      experimentalForceLongPolling: true,
      localCache: memoryLocalCache(),
    });
  } catch {
    return getFirestore(app);
  }
}

export const auth: FirebaseAuth.Auth = createAuth();
export const db: Firestore = createFirestore();
