/**
 * Pak Hen Farm - Smart Versioned Local Storage Cache (Non-Financial Config, Terms & Help/SOS)
 *
 * Architecture:
 * - Single Firestore version document: `app_config/version` containing `version` & `last_updated`.
 * - On app open/refresh, reads ONLY `app_config/version` (1 Firestore read).
 * - If localStorage's saved version & `last_updated` match Firestore, serves banners, farm profile,
 *   payment methods/settings, Terms, About Farm, and Help/SOS directly from localStorage (0 extra reads).
 * - Whenever Admin updates non-financial content, `app_config/version` is incremented/updated so
 *   all user clients automatically detect the new version and refresh their local cache.
 *
 * STRICT FINANCIAL SAFETY RULE:
 * - Live user wallet balances, active hens, profit/loss distributions, daily farm entries,
 *   orders, withdrawals, and capital exit notices are NEVER cached in localStorage.
 */

import {
  FarmBanner,
  FarmProfileSettings,
  PaymentAccount,
  PaymentSettings,
  SupportTicket,
} from '../types/farm';
import { sanitizeTicketForPrivacy } from './vipSupportRules';
import {
  DEFAULT_BANNERS,
  DEFAULT_FARM_PROFILE,
  OFFICIAL_INFO,
  MIN_WITHDRAWAL_PKR,
  MAX_WITHDRAWAL_PKR,
  MIN_WITHDRAWAL_EGGS,
  MAX_WITHDRAWAL_EGGS,
} from './farmRules';

export const SMART_CONFIG_STORAGE_KEY = 'pakhenfarm_smart_config_cache_v1';
export const HELP_TICKETS_STORAGE_PREFIX = 'pakhenfarm_help_tickets_v1_';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AppConfigVersionDoc {
  version: number;
  last_updated: string;
  last_updated_ms: number;
  updatedBy?: string;
  updatedSection?: string;
}

export interface StaticTermsBundle {
  minWithdrawalPkr: number;
  maxWithdrawalPkr: number;
  minWithdrawalEggs: number;
  maxWithdrawalEggs: number;
  aboutFarmEn: string;
  aboutFarmUr: string;
  shariahBadgeEn: string;
  shariahBadgeUr: string;
  noticeEn?: string;
  noticeUr?: string;
}

export interface StaticHelpBundle {
  helpdeskTitleEn: string;
  helpdeskTitleUr: string;
  helpdeskSubtitleEn: string;
  helpdeskSubtitleUr: string;
  whatsappSupportPhone: string;
  whatsappSupportUrl: string;
  facebookUrl: string;
  tiktokUrl: string;
  aboutFarmEn: string;
  aboutFarmUr: string;
}

export interface SmartCachedAppConfig {
  version: number;
  last_updated: string;
  last_updated_ms: number;
  cachedAt: string;
  banners: FarmBanner[];
  farmProfile: FarmProfileSettings;
  paymentMethods: PaymentAccount[];
  paymentSettings: PaymentSettings;
  termsBundle: StaticTermsBundle;
  helpBundle: StaticHelpBundle;
}

export interface SmartConfigSyncResult {
  source: 'local_cache' | 'firestore_refreshed' | 'offline_fallback' | 'bundled_default';
  config: SmartCachedAppConfig;
  remoteVersion: AppConfigVersionDoc;
  didRefreshFromFirestore: boolean;
}

export const DEFAULT_APP_CONFIG_VERSION: AppConfigVersionDoc = {
  version: 1,
  last_updated: '2026-01-01T00:00:00.000Z',
  last_updated_ms: 1767225600000,
  updatedSection: 'initial',
};

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  customGreeting: 'Thanks for trusting us! We look forward to serving your flock.',
  customGreetingUr: 'ہم پر اعتماد کرنے کا شکریہ! ہم آپ کے فلاک کی دیکھ بھال کے منتظر ہیں۔',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export function buildDefaultTermsBundle(): StaticTermsBundle {
  return {
    minWithdrawalPkr: MIN_WITHDRAWAL_PKR,
    maxWithdrawalPkr: MAX_WITHDRAWAL_PKR,
    minWithdrawalEggs: MIN_WITHDRAWAL_EGGS,
    maxWithdrawalEggs: MAX_WITHDRAWAL_EGGS,
    aboutFarmEn:
      'Pak Hen Farm is a 100% real physical poultry farm providing services all over Pakistan. All flocks are managed on-site with real poultry housing, organic feed, and veterinarian supervision.',
    aboutFarmUr:
      'پاک ہین فارم ایک 100% حقیقی فزیکل پولٹری فارم ہے جو پورے پاکستان میں اپنی خدمات فراہم کر رہا ہے۔ فارم میں فزیکل مرغیوں کے شیڈز، فیڈ کا نظام، اور تربیت یافتہ عملہ موجود ہے۔',
    shariahBadgeEn: '100% Verified Physical Poultry Farming & Shariah Partnership',
    shariahBadgeUr: '100٪ مصدقہ شرعی مضاربہ و فزیکل پولٹری فارمنگ',
  };
}

export function buildDefaultHelpBundle(farmProfile?: FarmProfileSettings): StaticHelpBundle {
  const helpline = farmProfile?.helpline?.trim() || OFFICIAL_INFO.whatsappSupportPhone;
  const digits = helpline.replace(/[^0-9]/g, '');
  const waDigits = digits.startsWith('0') ? `92${digits.slice(1)}` : digits || '923105625924';
  return {
    helpdeskTitleEn: '24/7 Farm Customer Helpdesk',
    helpdeskTitleUr: '24/7 فارم کسٹمر ہیلپ ڈیسک',
    helpdeskSubtitleEn: 'Physical poultry farm customer care across Pakistan',
    helpdeskSubtitleUr: 'پورے پاکستان میں حقیقی فزیکل پولٹری فارم کسٹمر سروسز',
    whatsappSupportPhone: helpline,
    whatsappSupportUrl: digits ? `https://wa.me/${waDigits}` : OFFICIAL_INFO.whatsappSupportUrl,
    facebookUrl: OFFICIAL_INFO.facebookUrl,
    tiktokUrl: OFFICIAL_INFO.tiktokUrl,
    aboutFarmEn:
      farmProfile?.farmBio || 'Real Physical Poultry Farming Across Pakistan',
    aboutFarmUr:
      farmProfile?.farmBioUr || 'پورے پاکستان میں حقیقی فزیکل پولٹری فارمنگ',
  };
}

export function buildBundledDefaultSmartConfig(
  versionDoc: AppConfigVersionDoc = DEFAULT_APP_CONFIG_VERSION
): SmartCachedAppConfig {
  return {
    version: versionDoc.version,
    last_updated: versionDoc.last_updated,
    last_updated_ms: versionDoc.last_updated_ms,
    cachedAt: new Date().toISOString(),
    banners: DEFAULT_BANNERS,
    farmProfile: DEFAULT_FARM_PROFILE,
    paymentMethods: [],
    paymentSettings: DEFAULT_PAYMENT_SETTINGS,
    termsBundle: buildDefaultTermsBundle(),
    helpBundle: buildDefaultHelpBundle(DEFAULT_FARM_PROFILE),
  };
}

/**
 * Explicit guardrail: keys matching financial / live ledger data MUST NEVER be persisted
 * inside the smart localStorage config cache.
 */
const FORBIDDEN_FINANCIAL_KEY_PATTERNS = [
  'wallet',
  'balance',
  'dailyfarm',
  'mudarabah',
  'capitalexit',
  'withdrawal',
  'order',
  'collection',
  'profit',
  'loss',
  'ledger',
  'user:',
];

export function isFinancialCacheForbiddenKey(key: string): boolean {
  const normalized = (key || '').trim().toLowerCase();
  return FORBIDDEN_FINANCIAL_KEY_PATTERNS.some((pattern) => normalized.includes(pattern));
}

function getBrowserLocalStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Restricted iframe or SSR
  }
  return null;
}

export function normalizeAppConfigVersion(raw: any): AppConfigVersionDoc {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APP_CONFIG_VERSION };
  }
  const version = Math.max(1, Math.floor(Number(raw.version) || 1));
  const lastUpdatedStr =
    typeof raw.last_updated === 'string' && raw.last_updated.trim()
      ? raw.last_updated.trim()
      : typeof raw.last_updated_ms === 'number' && Number.isFinite(raw.last_updated_ms)
      ? new Date(raw.last_updated_ms).toISOString()
      : DEFAULT_APP_CONFIG_VERSION.last_updated;
  const parsedMs =
    typeof raw.last_updated_ms === 'number' && Number.isFinite(raw.last_updated_ms)
      ? raw.last_updated_ms
      : Date.parse(lastUpdatedStr) || DEFAULT_APP_CONFIG_VERSION.last_updated_ms;

  return {
    version,
    last_updated: lastUpdatedStr,
    last_updated_ms: parsedMs,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : undefined,
    updatedSection: typeof raw.updatedSection === 'string' ? raw.updatedSection : undefined,
  };
}

export function buildNextAppConfigVersion(
  current: AppConfigVersionDoc | null | undefined,
  options?: { updatedBy?: string; updatedSection?: string; now?: Date }
): AppConfigVersionDoc {
  const now = options?.now ?? new Date();
  const prevVersion = current && Number.isFinite(current.version) ? current.version : 0;
  return {
    version: Math.max(1, Math.floor(prevVersion) + 1),
    last_updated: now.toISOString(),
    last_updated_ms: now.getTime(),
    updatedBy: options?.updatedBy || 'admin',
    updatedSection: options?.updatedSection || 'general_config',
  };
}

export function isSmartCacheVersionMatch(
  cached: Pick<SmartCachedAppConfig, 'version' | 'last_updated'> | null | undefined,
  remote: AppConfigVersionDoc | null | undefined
): boolean {
  if (!cached || !remote) return false;
  return (
    Number(cached.version) === Number(remote.version) &&
    String(cached.last_updated || '').trim() === String(remote.last_updated || '').trim()
  );
}

export function readSmartConfigFromLocalStorage(
  storage: StorageLike | null = getBrowserLocalStorage()
): SmartCachedAppConfig | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SMART_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SmartCachedAppConfig>;
    if (!parsed || typeof parsed.version !== 'number' || typeof parsed.last_updated !== 'string') {
      return null;
    }
    const farmProfile = parsed.farmProfile || DEFAULT_FARM_PROFILE;
    return {
      version: parsed.version,
      last_updated: parsed.last_updated,
      last_updated_ms:
        typeof parsed.last_updated_ms === 'number'
          ? parsed.last_updated_ms
          : Date.parse(parsed.last_updated) || 0,
      cachedAt: parsed.cachedAt || new Date().toISOString(),
      banners:
        Array.isArray(parsed.banners) && parsed.banners.length > 0
          ? parsed.banners
          : DEFAULT_BANNERS,
      farmProfile,
      paymentMethods: Array.isArray(parsed.paymentMethods) ? parsed.paymentMethods : [],
      paymentSettings: parsed.paymentSettings || DEFAULT_PAYMENT_SETTINGS,
      termsBundle: parsed.termsBundle || buildDefaultTermsBundle(),
      helpBundle: parsed.helpBundle || buildDefaultHelpBundle(farmProfile),
    };
  } catch {
    return null;
  }
}

export function writeSmartConfigToLocalStorage(
  config: SmartCachedAppConfig,
  storage: StorageLike | null = getBrowserLocalStorage()
): boolean {
  if (!storage) return false;
  try {
    const serialized = JSON.stringify(config);
    // Guard against huge payloads overflowing localStorage
    if (serialized.length > 1024 * 1024) return false;
    storage.setItem(SMART_CONFIG_STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function clearSmartConfigLocalStorage(
  storage: StorageLike | null = getBrowserLocalStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(SMART_CONFIG_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Ensures Terms, Help/SOS, and About Farm are ALWAYS immediately available from localStorage
 * (seeding from static app bundle if localStorage is empty) with 0 Firestore reads.
 */
export function ensureStaticBundlesInLocalStorage(
  storage: StorageLike | null = getBrowserLocalStorage()
): SmartCachedAppConfig {
  const existing = readSmartConfigFromLocalStorage(storage);
  if (existing) {
    return existing;
  }
  const bundled = buildBundledDefaultSmartConfig(DEFAULT_APP_CONFIG_VERSION);
  writeSmartConfigToLocalStorage(bundled, storage);
  return bundled;
}

/**
 * Main Smart Local Caching Orchestrator:
 * 1. Reads ONLY `app_config/version` via `fetchRemoteVersion()` (1 Firestore read).
 * 2. Compares `version` & `last_updated` with `localStorage`.
 * 3. On match (and not forceRefresh), serves cached general/non-financial config + Terms + Help/SOS
 *    directly from localStorage (0 additional Firestore reads).
 * 4. On version/timestamp mismatch, calls `fetchFreshConfig()` once, merges with Terms/Help bundles,
 *    writes to localStorage, and returns the refreshed config.
 */
export async function resolveSmartConfigWithVersionCheck(params: {
  fetchRemoteVersion: () => Promise<AppConfigVersionDoc>;
  fetchFreshConfig: () => Promise<{
    banners: FarmBanner[];
    farmProfile: FarmProfileSettings;
    paymentMethods: PaymentAccount[];
    paymentSettings: PaymentSettings;
  }>;
  forceRefresh?: boolean;
  storage?: StorageLike | null;
}): Promise<SmartConfigSyncResult> {
  const storage = params.storage !== undefined ? params.storage : getBrowserLocalStorage();
  const cached = readSmartConfigFromLocalStorage(storage);

  let remoteVersion: AppConfigVersionDoc;
  try {
    remoteVersion = normalizeAppConfigVersion(await params.fetchRemoteVersion());
  } catch {
    if (cached) {
      return {
        source: 'offline_fallback',
        config: cached,
        remoteVersion: {
          version: cached.version,
          last_updated: cached.last_updated,
          last_updated_ms: cached.last_updated_ms,
        },
        didRefreshFromFirestore: false,
      };
    }
    const bundled = ensureStaticBundlesInLocalStorage(storage);
    return {
      source: 'bundled_default',
      config: bundled,
      remoteVersion: DEFAULT_APP_CONFIG_VERSION,
      didRefreshFromFirestore: false,
    };
  }

  // Exact match: reuse localStorage without re-reading banners/farmProfile/paymentMethods/paymentSettings
  if (!params.forceRefresh && isSmartCacheVersionMatch(cached, remoteVersion) && cached) {
    return {
      source: 'local_cache',
      config: cached,
      remoteVersion,
      didRefreshFromFirestore: false,
    };
  }

  // Version changed or first load: fetch fresh non-financial config and persist to localStorage
  try {
    const fresh = await params.fetchFreshConfig();
    const farmProfile = fresh.farmProfile || DEFAULT_FARM_PROFILE;
    const nextConfig: SmartCachedAppConfig = {
      version: remoteVersion.version,
      last_updated: remoteVersion.last_updated,
      last_updated_ms: remoteVersion.last_updated_ms,
      cachedAt: new Date().toISOString(),
      banners: fresh.banners && fresh.banners.length > 0 ? fresh.banners : DEFAULT_BANNERS,
      farmProfile,
      paymentMethods: Array.isArray(fresh.paymentMethods) ? fresh.paymentMethods : [],
      paymentSettings: fresh.paymentSettings || DEFAULT_PAYMENT_SETTINGS,
      termsBundle: buildDefaultTermsBundle(),
      helpBundle: buildDefaultHelpBundle(farmProfile),
    };
    writeSmartConfigToLocalStorage(nextConfig, storage);
    return {
      source: 'firestore_refreshed',
      config: nextConfig,
      remoteVersion,
      didRefreshFromFirestore: true,
    };
  } catch {
    if (cached) {
      return {
        source: 'offline_fallback',
        config: cached,
        remoteVersion,
        didRefreshFromFirestore: false,
      };
    }
    const bundled = ensureStaticBundlesInLocalStorage(storage);
    return {
      source: 'bundled_default',
      config: bundled,
      remoteVersion,
      didRefreshFromFirestore: false,
    };
  }
}

/**
 * Local Storage persistence for user's own Help / SOS ticket list so opening or refreshing
 * Help/SOS serves instantaneously with 0 Firestore reads until the user submits or taps Refresh.
 */
export function readCachedHelpTickets(
  userId: string,
  storage: StorageLike | null = getBrowserLocalStorage()
): SupportTicket[] {
  if (!userId || !storage) return [];
  try {
    const raw = storage.getItem(`${HELP_TICKETS_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SupportTicket[]) : [];
  } catch {
    return [];
  }
}

export function writeCachedHelpTickets(
  userId: string,
  tickets: SupportTicket[],
  storage: StorageLike | null = getBrowserLocalStorage()
): void {
  if (!userId || !storage) return;
  try {
    // Keep only most recent 30 tickets in localStorage and strip staff PII
    const trimmed = Array.isArray(tickets)
      ? tickets.slice(0, 30).map((t) => sanitizeTicketForPrivacy(t))
      : [];
    storage.setItem(`${HELP_TICKETS_STORAGE_PREFIX}${userId}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}
