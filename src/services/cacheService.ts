import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_PREFIX = '@gtc_cache_v1:';

interface CacheEnvelope<T> {
  updatedAt: number;
  data: T;
}

export async function getCachedValue<T>(key: string): Promise<{ data: T; updatedAt: number } | null> {
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.updatedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setCachedValue<T>(key: string, data: T): Promise<void> {
  try {
    const payload: CacheEnvelope<T> = {
      updatedAt: Date.now(),
      data,
    };
    await AsyncStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(payload));
  } catch {
    // Ignore cache write errors
  }
}

export async function getAllCacheStats(): Promise<{ keys: string[]; totalBytes: number }> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const gtcKeys = allKeys.filter((k) => k.startsWith(CACHE_PREFIX));
    if (gtcKeys.length === 0) return { keys: [], totalBytes: 0 };
    const pairs = await AsyncStorage.multiGet(gtcKeys);
    const totalBytes = pairs.reduce((acc, [, v]) => acc + (v ? v.length : 0), 0);
    return {
      keys: gtcKeys.map((k) => k.replace(CACHE_PREFIX, '')),
      totalBytes,
    };
  } catch {
    return { keys: [], totalBytes: 0 };
  }
}

export async function clearAppCache(): Promise<void> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const gtcKeys = allKeys.filter((k) => k.startsWith(CACHE_PREFIX));
    if (gtcKeys.length > 0) {
      await AsyncStorage.multiRemove(gtcKeys);
    }
  } catch {
    // Ignore
  }
}
