/**
 * Shared defensive formatting & coercion helpers to prevent runtime crashes
 * (TypeError on undefined/null strings, NaN numbers, non-arrays, Invalid Date)
 * across investor and admin views.
 */

export function safeNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function safeMoney(value: unknown, fallback = 0): string {
  return safeNumber(value, fallback).toLocaleString();
}

export function safeFixed(value: unknown, digits = 2, fallback = 0): string {
  return safeNumber(value, fallback).toFixed(digits);
}

export function safeArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value.filter((item) => item !== null && item !== undefined) as T[]) : [];
}

/**
 * Normalizes a packages/pkgs field that may be an Array, a Firestore map Object,
 * null, or undefined into a clean array of non-nullish items.
 */
export function normalizePackagesList<T = unknown>(pkgs: unknown): T[] {
  if (Array.isArray(pkgs)) {
    return pkgs.filter((item) => item !== null && item !== undefined) as T[];
  }
  if (pkgs && typeof pkgs === 'object') {
    return Object.values(pkgs as Record<string, unknown>).filter(
      (item) => item !== null && item !== undefined
    ) as T[];
  }
  return [];
}

/**
 * Normalizes raw Firestore `users` documents for Admin User Management:
 * - Preserves documents missing `createdAt`, `role`, `status`, or `email`
 * - Excludes only exact studio test/dummy emails
 * - Normalizes `packages` (array, Firestore map object, or null) to an array
 * - Sorts newest-first safely without throwing on missing/invalid `createdAt`
 */
export function normalizeAdminUsers<
  T extends {
    id?: string;
    email?: string;
    createdAt?: unknown;
    packages?: unknown;
  }
>(rawUsers: unknown): T[] {
  const list = Array.isArray(rawUsers) ? rawUsers : [];
  const cleaned = list
    .filter((u): u is T => {
      if (!u || typeof u !== 'object') return false;
      const emailLower = typeof (u as T).email === 'string' ? (u as T).email!.trim().toLowerCase() : '';
      if (emailLower.includes('ai-studio-dummy') || emailLower.includes('testmember99@')) {
        return false;
      }
      return true;
    })
    .map((u) => ({
      ...u,
      packages: normalizePackagesList(u.packages),
    }));

  cleaned.sort((a, b) => {
    const ta = safeDate(a.createdAt)?.getTime() ?? 0;
    const tb = safeDate(b.createdAt)?.getTime() ?? 0;
    return tb - ta;
  });
  return cleaned;
}

export interface DiscoveredUserBatch {
  collectionName: string;
  docs: unknown[];
  error?: string;
}

export interface MergedDiscoveredUsersResult<T> {
  users: T[];
  syntheticExcludedCount: number;
  sourcesChecked: Array<{
    collection: string;
    count: number;
    error?: string;
  }>;
}

function isSyntheticDummyEmail(email: unknown): boolean {
  const emailLower = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!emailLower) return false;
  return (
    emailLower.includes('ai-studio-dummy') ||
    emailLower.includes('testmember99@') ||
    emailLower.includes('@dummy.') ||
    emailLower === 'dummy@example.com'
  );
}

/**
 * Merges raw user/profile documents from multiple Firestore collections (`users`, `profiles`, `accounts`, etc.)
 * deduplicating by normalized id/uid or email while preserving all real fields and normalizing `packages`.
 */
export function mergeDiscoveredAdminUsers<
  T extends {
    id?: string;
    uid?: string;
    email?: string;
    fullName?: string;
    phone?: string;
    walletBalance?: number;
    activeHens?: number;
    createdAt?: unknown;
    packages?: unknown;
  }
>(
  batches: DiscoveredUserBatch[],
  options?: { includeSynthetic?: boolean }
): MergedDiscoveredUsersResult<T> {
  const includeSynthetic = Boolean(options?.includeSynthetic);
  const sourcesChecked: Array<{ collection: string; count: number; error?: string }> = [];
  const mergedByKey = new Map<string, T>();
  const keyByEmail = new Map<string, string>();
  let syntheticExcludedCount = 0;

  for (const batch of Array.isArray(batches) ? batches : []) {
    const docs = Array.isArray(batch?.docs) ? batch.docs : [];
    sourcesChecked.push({
      collection: batch.collectionName,
      count: docs.length,
      ...(batch.error ? { error: batch.error } : {}),
    });

    for (const raw of docs) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as T & { displayName?: string; name?: string; phoneNumber?: string };
      const idRaw = String(item.id || item.uid || '').trim();
      const emailRaw = typeof item.email === 'string' ? item.email.trim().toLowerCase() : '';

      if (!includeSynthetic && isSyntheticDummyEmail(emailRaw)) {
        syntheticExcludedCount += 1;
        continue;
      }

      const canonicalId = idRaw || (emailRaw ? `email:${emailRaw}` : `anon:${mergedByKey.size + 1}`);
      const existingKey =
        (mergedByKey.has(canonicalId) ? canonicalId : undefined) ||
        (emailRaw ? keyByEmail.get(emailRaw) : undefined);

      const normalizedPkgs = normalizePackagesList(item.packages);

      if (existingKey && mergedByKey.has(existingKey)) {
        const prev = mergedByKey.get(existingKey)!;
        const prevPkgs = normalizePackagesList(prev.packages);
        mergedByKey.set(existingKey, {
          ...item,
          ...prev,
          id: prev.id || idRaw || existingKey,
          fullName: prev.fullName || item.fullName || item.displayName || item.name || '',
          email: prev.email || item.email || '',
          phone: prev.phone || item.phone || item.phoneNumber || '',
          walletBalance: Number.isFinite(Number(prev.walletBalance))
            ? Number(prev.walletBalance)
            : safeNumber(item.walletBalance, 0),
          activeHens: Number.isFinite(Number(prev.activeHens))
            ? Number(prev.activeHens)
            : safeNumber(item.activeHens, 0),
          packages: prevPkgs.length > 0 ? prevPkgs : normalizedPkgs,
        });
      } else {
        const record: T = {
          ...item,
          id: idRaw || canonicalId,
          fullName: item.fullName || item.displayName || item.name || '',
          email: item.email || '',
          phone: item.phone || item.phoneNumber || '',
          walletBalance: safeNumber(item.walletBalance, 0),
          activeHens: safeNumber(item.activeHens, 0),
          packages: normalizedPkgs,
        };
        mergedByKey.set(canonicalId, record);
        if (emailRaw) keyByEmail.set(emailRaw, canonicalId);
      }
    }
  }

  const users = Array.from(mergedByKey.values());
  users.sort((a, b) => {
    const ta = safeDate(a.createdAt)?.getTime() ?? 0;
    const tb = safeDate(b.createdAt)?.getTime() ?? 0;
    return tb - ta;
  });

  return { users, syntheticExcludedCount, sourcesChecked };
}

export function safeLower(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase() : String(value ?? '').toLowerCase();
}

export function safeString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return fallback;
  return String(value);
}

export function safeDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'object' && value !== null) {
    const maybeTs = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        const d = maybeTs.toDate();
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      const d = new Date(maybeTs.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  return null;
}

export function safeDateString(
  value: unknown,
  locale = 'en-PK',
  options?: Intl.DateTimeFormatOptions,
  fallback = '—'
): string {
  const d = safeDate(value);
  if (!d) return fallback;
  try {
    return d.toLocaleDateString(locale, options);
  } catch {
    try {
      return d.toLocaleDateString();
    } catch {
      return fallback;
    }
  }
}

export function safeDateTimeString(
  value: unknown,
  locale = 'en-PK',
  options?: Intl.DateTimeFormatOptions,
  fallback = '—'
): string {
  const d = safeDate(value);
  if (!d) return fallback;
  try {
    return d.toLocaleString(locale, options);
  } catch {
    try {
      return d.toLocaleString();
    } catch {
      return fallback;
    }
  }
}

export async function safeCopyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    if (typeof document !== 'undefined') {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(el);
      return ok;
    }
  } catch {
    // ignore
  }
  return false;
}
