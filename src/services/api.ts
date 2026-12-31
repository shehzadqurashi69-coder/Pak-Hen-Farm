/**
 * Pak Hen Farm - Centralized Cloud Database Client API
 * Powered 100% by Firebase Cloud Database with Free-Tier read optimization,
 * short-lived in-memory + sessionStorage caching, in-flight deduplication,
 * intelligent post-write cache invalidation, and quota circuit-breaker protection.
 */

import {
  UserAccount,
  HenOrder,
  WithdrawalRequest,
  EggCollectionRecord,
  SupportTicket,
  GlobalFarmStats,
  FarmShed,
  UserAlert,
  MedicalPaymentOrder,
  PaymentAccount,
  PaymentMethodType,
  PaymentSettings,
  FarmBanner,
  FarmProfileSettings,
  MudarabahPeriodInput,
  MudarabahPeriodRecord,
  MudarabahReserveState,
  CapitalExitRequest,
  DailyFarmRecordInput,
  DailyFarmRecord,
  AdminNotification,
  AgencyRequest,
  AgencyCommissionRecord,
  AgencyPaymentMethod,
  SosEvaluationBatchState,
  StaffVerificationRecord,
  AdminStaffChatThread,
  AdminStaffChatMessage,
  AssignedSupportOfficerPublicCard,
} from '../types/farm';
import {
  cloudSignIn,
  cloudRegister,
  cloudResetPassword,
  cloudSubmitOrder,
  cloudApproveOrder,
  cloudRejectOrder,
  cloudRequestWithdrawal,
  cloudRequestStaffWithdrawal,
  cloudMarkWithdrawalPaid,
  cloudRejectWithdrawal,
  cloudCollectEggs,
  cloudGetCollections,
  cloudGetGlobalStats,
  cloudUpdateStats,
  cloudSyncGlobalStatsFromSheds,
  cloudCreateTicket,
  cloudReplyTicket,
  cloudGetSheds,
  cloudGetUserAlerts,
  cloudMarkAlertsAsRead,
  cloudApplyShedMortality,
  cloudUpdateShedCracking,
  cloudUpdateShedDailyLog,
  cloudDeclareShedSickness,
  cloudPayMedicalFee,
  cloudSetUserStatus,
  cloudSubmitMedicalPaymentTid,
  cloudApproveMedicalPayment,
  cloudRejectMedicalPayment,
  cloudSendAdminCustomMessage,
  cloudGetPaymentMethods,
  cloudGetPaymentSettings,
  cloudUpdatePaymentSettings,
  cloudAddPaymentMethod,
  cloudUpdatePaymentMethod,
  cloudDeletePaymentMethod,
  cloudGetUserById,
  cloudUpdateUserProfile,
  cloudGetBanners,
  cloudSaveBanners as _cloudSaveBanners,
  cloudUpdateBanner as _cloudUpdateBanner,
  cloudGetFarmProfile,
  cloudSaveFarmProfile as _cloudSaveFarmProfile,
  cleanFakeUsers,
  cloudClaimReferralMilestone,
  cloudToggleTicketRead as _cloudToggleTicketRead,
  cloudGetMyReferrals,
  cloudGetUserOrders,
  cloudGetAdminOrders,
  cloudGetUserWithdrawals,
  cloudGetAdminWithdrawals,
  cloudGetAdminUsers,
  cloudGetAdminUsersWithDiagnostics,
  type AdminUsersDiscoveryResult,
  cloudGetUserTickets,
  cloudGetStaffTickets,
  cloudGetAdminTickets,
  subscribeToStaffTickets,
  subscribeToTickets,
  cloudGetAdminMedicalPayments,
  INITIAL_PAYMENT_METHODS,
  cloudAdminUnlockPayoutAccount,
  cloudGetMudarabahReserve,
  cloudAdjustMudarabahReserve,
  cloudGetMudarabahPeriods,
  cloudSettleMudarabahPeriod,
  cloudGetUserCapitalExits,
  cloudGetAdminCapitalExits,
  cloudRequestCapitalExit,
  cloudCancelCapitalExit,
  cloudSettleCapitalExit,
  cloudGetLatestDailyFarmRecord,
  cloudGetDailyFarmRecords,
  cloudSaveDailyFarmRecord,
  cloudAcceptMudarabahAgreement,
  cloudGetAdminAlerts,
  subscribeToAdminAlerts,
  subscribeToAdminCapitalExits,
  cloudMarkAdminAlertRead,
  cloudMarkAllAdminAlertsRead,
  cloudGetAppConfigVersion,
  cloudBumpAppConfigVersion,
  cloudRegisterStaffMember,
  cloudGetStaffMembers,
  subscribeToStaffMembers,
  subscribeToUserProfile,
  cloudUpdateStaffStatus,
  cloudUpdateStaffSettings,
  cloudSendUserTicketMessage,
  cloudMarkTicketSeenByStaff,
  cloudStaffOpenAndLockTicket,
  cloudAdminUnlockOrReassignTicket,
  cloudStaffReplyTicket,
  cloudProcessTicketSlaBreach,
  cloudStaffMarkTicketSolved,
  cloudSyncPersonalStaffQueue,
  cloudSyncAllPersonalStaffQuotas,
  cloudSubmitAgencyRequest,
  cloudGetUserAgencyRequests,
  cloudGetAdminAgencyRequests,
  cloudGetUserAgencyCommissions,
  cloudApproveAgencyRequest,
  cloudRejectAgencyRequest,
  cloudGetSosEvalBatchState,
  cloudSyncSosEvaluationQueue,
  cloudResetSosEvaluationBatch,
  cloudTriggerEvalUserFollowUp,
  cloudGetStaffVerification,
  cloudGetAllStaffVerifications,
  subscribeToStaffVerification,
  subscribeToAllStaffVerifications,
  cloudSubmitStaffVerification,
  cloudReviewStaffVerification,
  cloudSendAdminStaffChatMessage,
  cloudGetOwnAdminStaffChatThreads,
  cloudGetAdminStaffChats,
  subscribeToAdminStaffChats,
  subscribeToAdminStaffChatThread,
  subscribeToAdminStaffChatMessages,
  subscribeToAdminStaffChatMessagesMulti,
  cloudMarkAdminStaffChatRead,
  cloudGetUserTicketsWithVipContext,
} from './firebase';
import { validateMediaUploadFile } from '../utils/farmRules';
import {
  CACHE_TTL_MS,
  getCachedValue,
  getOrFetchCached,
  setCachedValue,
  invalidateCacheKey,
  invalidateCachePrefix,
  clearAllAppCache,
  classifyFirestoreError,
  getFriendlyErrorMessage,
  isQuotaCooldownActive,
} from '../utils/firestoreCache';
import {
  AppConfigVersionDoc,
  SmartCachedAppConfig,
  SmartConfigSyncResult,
  clearSmartConfigLocalStorage,
  ensureStaticBundlesInLocalStorage,
  readSmartConfigFromLocalStorage,
  resolveSmartConfigWithVersionCheck,
} from '../utils/smartConfigCache';

export {
  cleanFakeUsers,
  INITIAL_PAYMENT_METHODS,
  clearAllAppCache,
  classifyFirestoreError,
  getFriendlyErrorMessage,
  isQuotaCooldownActive,
};

// Cache key registry (centralized so invalidation is exact and bug-free)
export const CACHE_KEYS = {
  user: (userId: string) => `user:${userId}`,
  globalStats: 'global:stats',
  sheds: 'global:sheds',
  paymentMethods: 'global:paymentMethods',
  paymentSettings: 'global:paymentSettings',
  banners: 'global:banners',
  farmProfile: 'global:farmProfile',
  collections: (userId: string) => `collections:${userId}`,
  alerts: (userId: string) => `alerts:${userId}`,
  userOrders: (userId: string) => `orders:user:${userId}`,
  adminOrders: 'orders:admin',
  userWithdrawals: (userId: string) => `withdrawals:user:${userId}`,
  adminWithdrawals: 'withdrawals:admin',
  referrals: (referralCode: string) => `referrals:${referralCode}`,
  userTickets: (userId: string) => `tickets:user:${userId}`,
  staffTickets: (staffId: string) => `tickets:staff:${staffId}`,
  adminTickets: 'tickets:admin',
  adminMedical: 'medical:admin',
  adminUsers: 'users:admin',
  adminStaff: 'staff:admin',
  mudarabahReserve: 'mudarabah:reserve',
  mudarabahPeriods: 'mudarabah:periods',
  userCapitalExits: (userId: string) => `capitalExits:user:${userId}`,
  adminCapitalExits: 'capitalExits:admin',
  latestDailyFarmRecord: 'dailyFarmRecords:latest',
  dailyFarmRecords: 'dailyFarmRecords:list',
  userAgencyRequests: (userId: string) => `agencyRequests:user:${userId}`,
  adminAgencyRequests: 'agencyRequests:admin',
  userAgencyCommissions: (userId: string) => `agencyCommissions:user:${userId}`,
  staffVerifications: 'staff:verifications',
} as const;

// ---------------- AUTH ----------------

// In-flight deduplication ONLY for live user balance reads (zero TTL/sessionStorage caching)
const liveUserInFlight = new Map<string, Promise<UserAccount | null>>();

export async function apiLogin(email: string, password: string): Promise<UserAccount> {
  const user = await cloudSignIn(email, password);
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  return user;
}

export async function apiRegister(details: {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  easypaisaTitle?: string;
  easypaisaNumber?: string;
  referralCode?: string;
}): Promise<UserAccount> {
  const user = await cloudRegister(details);
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  if (details.referralCode) {
    invalidateCacheKey(CACHE_KEYS.referrals(details.referralCode.trim().toUpperCase()));
  }
  return user;
}

export async function apiResetPassword(details: {
  email: string;
  phoneOrEasypaisa: string;
  newPassword: string;
}): Promise<UserAccount> {
  const user = await cloudResetPassword(details);
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  return user;
}

export async function apiSyncUser(user: UserAccount, _forceRefresh: boolean = true): Promise<UserAccount> {
  const fresh = await apiGetUserById(user.id, true);
  if (!fresh) {
    throw new Error('Unable to load live user account from the database.');
  }
  return fresh;
}

export async function apiGetUserById(
  userId: string,
  _forceRefresh: boolean = true
): Promise<UserAccount | null> {
  // Always fetch live authoritative wallet balance & active hens directly from Firestore.
  // Never serve stale localStorage, sessionStorage, or TTL-cached balances.
  invalidateCacheKey(CACHE_KEYS.user(userId));
  const existing = liveUserInFlight.get(userId);
  if (existing) return existing;

  const req = cloudGetUserById(userId).finally(() => {
    liveUserInFlight.delete(userId);
  });
  liveUserInFlight.set(userId, req);
  return await req;
}

export async function apiUpdateUserProfile(
  userId: string,
  updates: Partial<UserAccount>
): Promise<UserAccount> {
  const updated = await cloudUpdateUserProfile(userId, updates);
  invalidateCacheKey(CACHE_KEYS.user(userId));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return updated;
}

// ---------------- SMART VERSIONED LOCAL CACHE (NON-FINANCIAL CONFIG ONLY) ----------------

export async function apiGetAppConfigVersion(): Promise<AppConfigVersionDoc> {
  try {
    return await cloudGetAppConfigVersion();
  } catch {
    const local = ensureStaticBundlesInLocalStorage();
    return {
      version: local.version,
      last_updated: local.last_updated,
      last_updated_ms: local.last_updated_ms,
      updatedSection: 'cached_local',
    };
  }
}

export async function apiBumpAppConfigVersion(
  adminUser: Pick<UserAccount, 'email' | 'fullName'>,
  updatedSection: string = 'manual_refresh'
): Promise<AppConfigVersionDoc> {
  const next = await cloudBumpAppConfigVersion({
    updatedBy: adminUser.email || adminUser.fullName || 'admin',
    updatedSection,
  });
  clearSmartConfigLocalStorage();
  invalidateCacheKey(CACHE_KEYS.banners);
  invalidateCacheKey(CACHE_KEYS.farmProfile);
  invalidateCacheKey(CACHE_KEYS.paymentMethods);
  invalidateCacheKey(CACHE_KEYS.paymentSettings);
  return next;
}

/**
 * 1-Read Smart Local Cache Check (`app_config/version`):
 * - Reads ONLY `app_config/version` first.
 * - If localStorage version & last_updated match Firestore, returns cached banners, farmProfile,
 *   paymentMethods, paymentSettings, Terms, and Help/SOS directly from localStorage (0 extra reads).
 * - If version changed, refreshes those non-financial configs once and saves to localStorage.
 */
export async function apiSyncSmartAppConfig(
  forceRefresh: boolean = false
): Promise<SmartConfigSyncResult> {
  const result = await resolveSmartConfigWithVersionCheck({
    forceRefresh,
    fetchRemoteVersion: () => cloudGetAppConfigVersion(),
    fetchFreshConfig: async () => {
      const [banners, farmProfile, paymentMethods, paymentSettings] = await Promise.all([
        cloudGetBanners(),
        cloudGetFarmProfile(),
        cloudGetPaymentMethods(),
        cloudGetPaymentSettings(),
      ]);
      return { banners, farmProfile, paymentMethods, paymentSettings };
    },
  });

  // Prime short in-memory cache so sub-views (PackagesView, Header, TermsView, HelpView) make 0 redundant reads
  const cfg: SmartCachedAppConfig = result.config;
  setCachedValue(CACHE_KEYS.banners, cfg.banners, CACHE_TTL_MS.banners, { persist: false });
  setCachedValue(CACHE_KEYS.farmProfile, cfg.farmProfile, CACHE_TTL_MS.farmProfile, { persist: false });
  setCachedValue(CACHE_KEYS.paymentMethods, cfg.paymentMethods, CACHE_TTL_MS.paymentMethods, { persist: false });
  setCachedValue(CACHE_KEYS.paymentSettings, cfg.paymentSettings, CACHE_TTL_MS.paymentSettings, { persist: false });
  return result;
}

export async function apiGetFarmProfile(forceRefresh: boolean = false): Promise<FarmProfileSettings> {
  if (!forceRefresh) {
    const cached = readSmartConfigFromLocalStorage();
    if (cached?.farmProfile) {
      return cached.farmProfile;
    }
  }
  return await getOrFetchCached(
    CACHE_KEYS.farmProfile,
    () => cloudGetFarmProfile(),
    { ttlMs: CACHE_TTL_MS.farmProfile, forceRefresh, persist: false }
  );
}

export async function cloudSaveFarmProfile(profile: FarmProfileSettings): Promise<void> {
  await _cloudSaveFarmProfile(profile);
  clearSmartConfigLocalStorage();
  setCachedValue(CACHE_KEYS.farmProfile, profile, CACHE_TTL_MS.farmProfile, { persist: false });
}

export async function apiGetBanners(forceRefresh: boolean = false): Promise<FarmBanner[]> {
  if (!forceRefresh) {
    const cached = readSmartConfigFromLocalStorage();
    if (cached?.banners && cached.banners.length > 0) {
      return cached.banners;
    }
  }
  return await getOrFetchCached(
    CACHE_KEYS.banners,
    () => cloudGetBanners(),
    { ttlMs: CACHE_TTL_MS.banners, forceRefresh, persist: false }
  );
}

export async function cloudSaveBanners(banners: FarmBanner[]): Promise<void> {
  await _cloudSaveBanners(banners);
  clearSmartConfigLocalStorage();
  setCachedValue(CACHE_KEYS.banners, banners, CACHE_TTL_MS.banners, { persist: false });
}

export async function cloudUpdateBanner(banner: FarmBanner): Promise<void> {
  await _cloudUpdateBanner(banner);
  clearSmartConfigLocalStorage();
  invalidateCacheKey(CACHE_KEYS.banners);
}

// ---------------- USERS DIRECTORY & REFERRALS ----------------

export type { AdminUsersDiscoveryResult };

export async function apiGetAdminUsersWithDiagnostics(
  limitCount: number = 500,
  options?: { includeSynthetic?: boolean; forceRefresh?: boolean }
): Promise<AdminUsersDiscoveryResult> {
  const result = await cloudGetAdminUsersWithDiagnostics(limitCount, {
    includeSynthetic: options?.includeSynthetic,
  });
  if (result.users.length > 0 && !options?.includeSynthetic) {
    setCachedValue(CACHE_KEYS.adminUsers, result.users, CACHE_TTL_MS.adminUsers, { persist: false });
  }
  return result;
}

export async function apiGetAdminUsers(
  limitCount: number = 500,
  forceRefresh: boolean = false
): Promise<UserAccount[]> {
  const cached = getCachedValue<UserAccount[]>(CACHE_KEYS.adminUsers, { allowStale: false });
  if (Array.isArray(cached) && cached.length === 0) {
    invalidateCacheKey(CACHE_KEYS.adminUsers);
  }
  return await getOrFetchCached(
    CACHE_KEYS.adminUsers,
    () => cloudGetAdminUsers(limitCount),
    { ttlMs: CACHE_TTL_MS.adminUsers, forceRefresh, persist: false, allowStaleFallback: false }
  );
}

export async function apiGetUsers(_adminUser?: UserAccount, forceRefresh: boolean = false): Promise<UserAccount[]> {
  return await apiGetAdminUsers(500, forceRefresh);
}

export async function apiGetMyReferrals(
  referralCode: string,
  forceRefresh: boolean = false
): Promise<UserAccount[]> {
  if (!referralCode) return [];
  const normalized = referralCode.trim().toUpperCase();
  return await getOrFetchCached(
    CACHE_KEYS.referrals(normalized),
    () => cloudGetMyReferrals(normalized),
    { ttlMs: CACHE_TTL_MS.referrals, forceRefresh, persist: true }
  );
}

export async function apiSetUserStatus(
  adminUser: UserAccount,
  targetUserId: string,
  status: 'active' | 'suspended' | 'banned',
  reason?: string
): Promise<void> {
  await cloudSetUserStatus(adminUser, targetUserId, status, reason);
  invalidateCacheKey(CACHE_KEYS.user(targetUserId));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
}

// ---------------- ORDERS (INDEXED + LIMITED + CACHED) ----------------

export async function apiGetUserOrders(
  userId: string,
  forceRefresh: boolean = false
): Promise<HenOrder[]> {
  return await getOrFetchCached(
    CACHE_KEYS.userOrders(userId),
    () => cloudGetUserOrders(userId, 50),
    { ttlMs: 30 * 1000, forceRefresh, persist: false }
  );
}

export async function apiGetAdminOrders(
  limitCount: number = 120,
  forceRefresh: boolean = false
): Promise<HenOrder[]> {
  return await getOrFetchCached(
    CACHE_KEYS.adminOrders,
    () => cloudGetAdminOrders(limitCount),
    { ttlMs: 30 * 1000, forceRefresh, persist: false }
  );
}

export async function apiGetOrders(
  user: UserAccount,
  forceRefresh: boolean = false
): Promise<HenOrder[]> {
  if (user.role === 'admin') {
    return await apiGetAdminOrders(120, forceRefresh);
  }
  return await apiGetUserOrders(user.id, forceRefresh);
}

export async function apiCreateOrder(
  user: UserAccount,
  orderData: {
    packageId: string;
    hensCount: number;
    amount: number;
    senderEasypaisaNumber?: string;
    senderEasypaisaTitle?: string;
    tid: string;
    paymentMethodId?: string;
    paymentMethodTitle?: string;
    proofSlipUrl?: string;
    proofSlipSizeBytes?: number;
  }
): Promise<HenOrder> {
  const created = await cloudSubmitOrder(user, orderData);
  invalidateCacheKey(CACHE_KEYS.userOrders(user.id));
  invalidateCacheKey(CACHE_KEYS.adminOrders);
  return created;
}

export async function apiApproveOrder(
  _adminUser: UserAccount,
  orderId: string,
  adminNote?: string
) {
  const result = await cloudApproveOrder(orderId, adminNote);
  // Invalidate exact affected caches so balances, sheds, and orders stay 100% fresh
  invalidateCacheKey(CACHE_KEYS.adminOrders);
  invalidateCacheKey(CACHE_KEYS.sheds);
  invalidateCacheKey(CACHE_KEYS.globalStats);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  if (result?.updatedUser?.id) {
    invalidateCacheKey(CACHE_KEYS.user(result.updatedUser.id));
    invalidateCacheKey(CACHE_KEYS.userOrders(result.updatedUser.id));
    invalidateCacheKey(CACHE_KEYS.alerts(result.updatedUser.id));
  }
  invalidateCachePrefix('agencyCommissions:user:');
  return result;
}

export async function apiRejectOrder(
  _adminUser: UserAccount,
  orderId: string,
  adminNote?: string
): Promise<void> {
  await cloudRejectOrder(orderId, adminNote);
  invalidateCacheKey(CACHE_KEYS.adminOrders);
  invalidateCachePrefix('orders:user:');
}

// ---------------- DYNAMIC PAYMENT METHODS & SETTINGS ----------------

export async function apiGetPaymentMethods(forceRefresh: boolean = false): Promise<PaymentAccount[]> {
  if (!forceRefresh) {
    const cached = readSmartConfigFromLocalStorage();
    if (cached?.paymentMethods && cached.paymentMethods.length > 0) {
      return cached.paymentMethods;
    }
  }
  return await getOrFetchCached(
    CACHE_KEYS.paymentMethods,
    () => cloudGetPaymentMethods(),
    { ttlMs: CACHE_TTL_MS.paymentMethods, forceRefresh, persist: false }
  );
}

export async function apiGetPaymentSettings(forceRefresh: boolean = false): Promise<PaymentSettings> {
  if (!forceRefresh) {
    const cached = readSmartConfigFromLocalStorage();
    if (cached?.paymentSettings) {
      return cached.paymentSettings;
    }
  }
  return await getOrFetchCached(
    CACHE_KEYS.paymentSettings,
    () => cloudGetPaymentSettings(),
    { ttlMs: CACHE_TTL_MS.paymentSettings, forceRefresh, persist: false }
  );
}

export async function apiAddPaymentMethod(
  _adminUser: UserAccount,
  method: Omit<PaymentAccount, 'id' | 'createdAt'>
): Promise<PaymentAccount> {
  const created = await cloudAddPaymentMethod(method);
  clearSmartConfigLocalStorage();
  invalidateCacheKey(CACHE_KEYS.paymentMethods);
  return created;
}

export async function apiUpdatePaymentMethod(
  _adminUser: UserAccount,
  id: string,
  updates: Partial<PaymentAccount>
): Promise<void> {
  await cloudUpdatePaymentMethod(id, updates);
  clearSmartConfigLocalStorage();
  invalidateCacheKey(CACHE_KEYS.paymentMethods);
}

export async function apiDeletePaymentMethod(_adminUser: UserAccount, id: string): Promise<void> {
  await cloudDeletePaymentMethod(id);
  clearSmartConfigLocalStorage();
  invalidateCacheKey(CACHE_KEYS.paymentMethods);
}

export async function apiUpdatePaymentSettings(
  _adminUser: UserAccount,
  updates: { customGreeting?: string; customGreetingUr?: string }
): Promise<void> {
  await cloudUpdatePaymentSettings(updates);
  clearSmartConfigLocalStorage();
  invalidateCacheKey(CACHE_KEYS.paymentSettings);
}

// ---------------- WITHDRAWALS (LIVE FINANCIAL — NEVER PERSISTED STALE) ----------------

export async function apiGetUserWithdrawals(
  userId: string,
  forceRefresh: boolean = false
): Promise<WithdrawalRequest[]> {
  return await getOrFetchCached(
    CACHE_KEYS.userWithdrawals(userId),
    () => cloudGetUserWithdrawals(userId, 50),
    { ttlMs: 30 * 1000, forceRefresh, persist: false }
  );
}

export async function apiGetAdminWithdrawals(
  limitCount: number = 120,
  forceRefresh: boolean = false
): Promise<WithdrawalRequest[]> {
  return await getOrFetchCached(
    CACHE_KEYS.adminWithdrawals,
    () => cloudGetAdminWithdrawals(limitCount),
    { ttlMs: 30 * 1000, forceRefresh, persist: false }
  );
}

export async function apiGetWithdrawals(
  user: UserAccount,
  forceRefresh: boolean = false
): Promise<WithdrawalRequest[]> {
  if (user.role === 'admin') {
    return await apiGetAdminWithdrawals(120, forceRefresh);
  }
  return await apiGetUserWithdrawals(user.id, forceRefresh);
}

export async function apiCreateWithdrawal(
  user: UserAccount,
  details: {
    amount: number;
    easypaisaNumber: string;
    easypaisaTitle: string;
  }
): Promise<{ withdrawal: WithdrawalRequest; updatedUser: UserAccount }> {
  const result = await cloudRequestWithdrawal(
    user,
    details.amount,
    details.easypaisaNumber,
    details.easypaisaTitle
  );
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  invalidateCacheKey(CACHE_KEYS.userWithdrawals(user.id));
  invalidateCacheKey(CACHE_KEYS.adminWithdrawals);
  return result;
}

export async function apiRequestStaffWithdrawal(
  staffUser: UserAccount,
  details: {
    amount: number;
    payoutMethod: 'JazzCash' | 'Easypaisa';
    accountNumber: string;
    accountTitle: string;
  }
): Promise<{ withdrawal: WithdrawalRequest; updatedUser: UserAccount }> {
  const result = await cloudRequestStaffWithdrawal(staffUser, details);
  invalidateCacheKey(CACHE_KEYS.user(staffUser.id));
  invalidateCacheKey(CACHE_KEYS.userWithdrawals(staffUser.id));
  invalidateCacheKey(CACHE_KEYS.adminWithdrawals);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return result;
}

export async function apiMarkWithdrawalPaid(
  _adminUser: UserAccount,
  id: string,
  adminNote?: string
): Promise<void> {
  await cloudMarkWithdrawalPaid(id, adminNote);
  invalidateCacheKey(CACHE_KEYS.adminWithdrawals);
  invalidateCachePrefix('withdrawals:user:');
}

export async function apiRejectWithdrawal(
  _adminUser: UserAccount,
  id: string,
  reason: string
): Promise<void> {
  await cloudRejectWithdrawal(id, reason);
  invalidateCacheKey(CACHE_KEYS.adminWithdrawals);
  invalidateCachePrefix('withdrawals:user:');
  invalidateCacheKey(CACHE_KEYS.adminUsers);
}

// ---------------- EGG COLLECTIONS ----------------

export async function apiGetCollections(
  user: UserAccount,
  forceRefresh: boolean = false
): Promise<EggCollectionRecord[]> {
  return await getOrFetchCached(
    CACHE_KEYS.collections(user.id),
    () => cloudGetCollections(user.id, 60),
    { ttlMs: 30 * 1000, forceRefresh, persist: false }
  );
}

export async function apiCollectEggs(
  user: UserAccount
): Promise<{
  record: EggCollectionRecord;
  updatedUser: UserAccount;
  missedDays?: number;
  totalProfit?: number;
  records?: EggCollectionRecord[];
}> {
  const result = await cloudCollectEggs(user);
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  invalidateCacheKey(CACHE_KEYS.collections(user.id));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return result;
}

// ---------------- GLOBAL STATS & SHEDS ----------------

export async function apiGetStats(forceRefresh: boolean = false): Promise<GlobalFarmStats> {
  return await getOrFetchCached(
    CACHE_KEYS.globalStats,
    () => cloudGetGlobalStats(),
    { ttlMs: CACHE_TTL_MS.globalStats, forceRefresh, persist: true }
  );
}

export async function apiUpdateStats(
  _adminUser: UserAccount,
  stats: { totalCollected: number; cracked: number; netFresh: number }
): Promise<GlobalFarmStats> {
  const updated = await cloudUpdateStats(stats);
  setCachedValue(CACHE_KEYS.globalStats, updated, CACHE_TTL_MS.globalStats);
  return updated;
}

export async function apiSyncGlobalStatsFromSheds(_adminUser: UserAccount): Promise<GlobalFarmStats> {
  const updated = await cloudSyncGlobalStatsFromSheds();
  setCachedValue(CACHE_KEYS.globalStats, updated, CACHE_TTL_MS.globalStats);
  return updated;
}

export async function cloudSyncGlobalStatsFromShedsWrapper(): Promise<GlobalFarmStats> {
  const updated = await cloudSyncGlobalStatsFromSheds();
  setCachedValue(CACHE_KEYS.globalStats, updated, CACHE_TTL_MS.globalStats);
  return updated;
}
export { cloudSyncGlobalStatsFromShedsWrapper as cloudSyncGlobalStatsFromSheds };

export async function apiGetSheds(forceRefresh: boolean = false): Promise<FarmShed[]> {
  return await getOrFetchCached(
    CACHE_KEYS.sheds,
    () => cloudGetSheds(),
    { ttlMs: CACHE_TTL_MS.sheds, forceRefresh, persist: true }
  );
}

export async function apiApplyShedMortality(
  _adminUser: UserAccount,
  shedId: string,
  deaths: number,
  pricePerHen?: number
): Promise<void> {
  await cloudApplyShedMortality(shedId, deaths, pricePerHen);
  invalidateCacheKey(CACHE_KEYS.sheds);
  invalidateCacheKey(CACHE_KEYS.globalStats);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
}

export async function cloudApplyShedMortalityWrapper(
  shedId: string,
  deaths: number,
  pricePerHen?: number
): Promise<void> {
  await cloudApplyShedMortality(shedId, deaths, pricePerHen);
  invalidateCacheKey(CACHE_KEYS.sheds);
  invalidateCacheKey(CACHE_KEYS.globalStats);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
}
export { cloudApplyShedMortalityWrapper as cloudApplyShedMortality };

export async function apiUpdateShedCracking(
  _adminUser: UserAccount,
  shedId: string,
  crackedEggsCount: number
): Promise<void> {
  await cloudUpdateShedCracking(shedId, crackedEggsCount);
  invalidateCacheKey(CACHE_KEYS.sheds);
  invalidateCacheKey(CACHE_KEYS.globalStats);
}

export async function cloudUpdateShedCrackingWrapper(
  shedId: string,
  crackedEggsCount: number
): Promise<void> {
  await cloudUpdateShedCracking(shedId, crackedEggsCount);
  invalidateCacheKey(CACHE_KEYS.sheds);
  invalidateCacheKey(CACHE_KEYS.globalStats);
}
export { cloudUpdateShedCrackingWrapper as cloudUpdateShedCracking };

export async function apiUpdateShedDailyLog(
  _adminUser: UserAccount,
  shedId: string,
  log: { dailyEggCollection?: number; crackedEggsCount: number }
): Promise<FarmShed> {
  const updated = await cloudUpdateShedDailyLog(shedId, log);
  invalidateCacheKey(CACHE_KEYS.sheds);
  invalidateCacheKey(CACHE_KEYS.globalStats);
  return updated;
}

export async function cloudUpdateShedDailyLogWrapper(
  shedId: string,
  log: { dailyEggCollection?: number; crackedEggsCount: number }
): Promise<FarmShed> {
  const updated = await cloudUpdateShedDailyLog(shedId, log);
  invalidateCacheKey(CACHE_KEYS.sheds);
  invalidateCacheKey(CACHE_KEYS.globalStats);
  return updated;
}
export { cloudUpdateShedDailyLogWrapper as cloudUpdateShedDailyLog };

export async function apiDeclareShedSickness(
  _adminUser: UserAccount,
  shedId: string,
  isSick: boolean
): Promise<void> {
  await cloudDeclareShedSickness(shedId, isSick);
  invalidateCacheKey(CACHE_KEYS.sheds);
}

export async function cloudDeclareShedSicknessWrapper(shedId: string, isSick: boolean): Promise<void> {
  await cloudDeclareShedSickness(shedId, isSick);
  invalidateCacheKey(CACHE_KEYS.sheds);
}
export { cloudDeclareShedSicknessWrapper as cloudDeclareShedSickness };

// ---------------- SUPPORT TICKETS ----------------

export async function apiGetUserTickets(
  userId: string,
  forceRefresh: boolean = false
): Promise<SupportTicket[]> {
  return await getOrFetchCached(
    CACHE_KEYS.userTickets(userId),
    () => cloudGetUserTickets(userId, 50),
    { ttlMs: 15 * 1000, forceRefresh, persist: false }
  );
}

export async function apiGetStaffTickets(
  staffUser: Pick<UserAccount, 'id' | 'email' | 'role' | 'dailySosQuota'>,
  forceRefresh: boolean = false,
  limitCount: number = 250
): Promise<SupportTicket[]> {
  return await getOrFetchCached(
    CACHE_KEYS.staffTickets(staffUser.id),
    () => cloudGetStaffTickets(staffUser, limitCount),
    { ttlMs: 12 * 1000, forceRefresh, persist: false }
  );
}

export function apiSubscribeStaffTickets(
  staffUser: Pick<UserAccount, 'id' | 'email' | 'role' | 'dailySosQuota'>,
  callback: (tickets: SupportTicket[]) => void,
  onError?: (err: unknown) => void,
  limitCount: number = 250
) {
  return subscribeToStaffTickets(staffUser, callback, onError, limitCount);
}

export async function apiGetAdminTickets(
  limitCount: number = 450,
  forceRefresh: boolean = false
): Promise<SupportTicket[]> {
  return await getOrFetchCached(
    CACHE_KEYS.adminTickets,
    () => cloudGetAdminTickets(limitCount),
    { ttlMs: 15 * 1000, forceRefresh, persist: false }
  );
}

export function apiSubscribeTickets(
  role: 'admin' | 'staff' | 'user',
  userId: string,
  callback: (tickets: SupportTicket[]) => void,
  onError?: (err: unknown) => void
) {
  return subscribeToTickets(role, userId, callback, onError);
}

export async function apiGetTickets(
  user: UserAccount,
  forceRefresh: boolean = false
): Promise<SupportTicket[]> {
  if (user.role === 'admin') {
    return await apiGetAdminTickets(450, forceRefresh);
  }
  if (user.role === 'staff') {
    return await apiGetStaffTickets(user, forceRefresh);
  }
  return await apiGetUserTickets(user.id, forceRefresh);
}

export async function apiCreateTicket(
  user: UserAccount,
  subject: string,
  message: string
): Promise<SupportTicket> {
  const created = await cloudCreateTicket(user, subject, message);
  invalidateCacheKey(CACHE_KEYS.userTickets(user.id));
  invalidateCacheKey(CACHE_KEYS.adminTickets);
  return created;
}

export async function apiSendUserTicketMessage(
  user: UserAccount,
  ticketId: string,
  text: string
): Promise<SupportTicket> {
  const updated = await cloudSendUserTicketMessage(user, ticketId, text);
  invalidateCacheKey(CACHE_KEYS.userTickets(user.id));
  invalidateCacheKey(CACHE_KEYS.adminTickets);
  return updated;
}

export async function apiMarkTicketSeenByStaff(
  staffUser: UserAccount,
  ticketId: string
): Promise<SupportTicket | null> {
  const updated = await cloudMarkTicketSeenByStaff(staffUser, ticketId);
  if (updated) {
    invalidateCacheKey(CACHE_KEYS.adminTickets);
    invalidateCacheKey(CACHE_KEYS.staffTickets(staffUser.id));
    invalidateCacheKey(CACHE_KEYS.userTickets(updated.userId));
  }
  return updated;
}

export async function apiStaffOpenAndLockTicket(
  staffUser: UserAccount,
  ticketId: string
): Promise<SupportTicket> {
  const updated = await cloudStaffOpenAndLockTicket(staffUser, ticketId);
  invalidateCacheKey(CACHE_KEYS.adminTickets);
  invalidateCacheKey(CACHE_KEYS.staffTickets(staffUser.id));
  invalidateCacheKey(CACHE_KEYS.userTickets(updated.userId));
  return updated;
}

export async function apiAdminUnlockOrReassignTicket(
  adminUser: UserAccount,
  ticketId: string,
  targetStaff?: UserAccount | null
): Promise<SupportTicket> {
  const updated = await cloudAdminUnlockOrReassignTicket(adminUser, ticketId, targetStaff);
  invalidateCacheKey(CACHE_KEYS.adminTickets);
  invalidateCachePrefix('tickets:staff:');
  invalidateCacheKey(CACHE_KEYS.userTickets(updated.userId));
  return updated;
}

export async function apiStaffReplyTicket(
  staffUser: UserAccount,
  ticketId: string,
  replyText: string
): Promise<SupportTicket> {
  const updated = await cloudStaffReplyTicket(staffUser, ticketId, replyText);
  invalidateCacheKey(CACHE_KEYS.adminTickets);
  invalidateCacheKey(CACHE_KEYS.staffTickets(staffUser.id));
  invalidateCacheKey(CACHE_KEYS.userTickets(updated.userId));
  return updated;
}

export async function apiProcessTicketSlaBreach(ticketId: string) {
  const res = await cloudProcessTicketSlaBreach(ticketId);
  if (res.breached) {
    invalidateCacheKey(CACHE_KEYS.adminTickets);
    invalidateCachePrefix('tickets:staff:');
    invalidateCacheKey(CACHE_KEYS.adminStaff);
    invalidateCacheKey(CACHE_KEYS.adminUsers);
    if (res.suspendedStaffId) {
      invalidateCacheKey(CACHE_KEYS.user(res.suspendedStaffId));
    }
  }
  return res;
}

export async function apiStaffMarkTicketSolved(
  staffUser: UserAccount,
  ticketId: string
): Promise<{
  ticket: SupportTicket;
  updatedStaffUser: UserAccount;
  bonusCreditedPkr: number;
}> {
  const res = await cloudStaffMarkTicketSolved(staffUser, ticketId);
  invalidateCacheKey(CACHE_KEYS.adminTickets);
  invalidateCacheKey(CACHE_KEYS.staffTickets(staffUser.id));
  invalidateCacheKey(CACHE_KEYS.userTickets(res.ticket.userId));
  invalidateCacheKey(CACHE_KEYS.user(staffUser.id));
  invalidateCacheKey(CACHE_KEYS.adminStaff);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return res;
}

export async function apiReplyTicket(_staffUser: UserAccount, ticketId: string, reply: string): Promise<void> {
  await cloudReplyTicket(ticketId, reply);
  invalidateCacheKey(CACHE_KEYS.adminTickets);
  invalidateCachePrefix('tickets:staff:');
  invalidateCachePrefix('tickets:user:');
}

export async function cloudToggleTicketRead(ticketId: string, read: boolean): Promise<void> {
  await _cloudToggleTicketRead(ticketId, read);
  invalidateCacheKey(CACHE_KEYS.adminTickets);
}

// ---------------- STAFF MANAGEMENT (ADMIN) ----------------

export async function apiGetStaffMembers(
  limitCount: number = 100,
  forceRefresh: boolean = false
): Promise<UserAccount[]> {
  return await getOrFetchCached(
    CACHE_KEYS.adminStaff,
    () => cloudGetStaffMembers(limitCount),
    { ttlMs: 15 * 1000, forceRefresh, persist: false }
  );
}

export async function apiRegisterStaffMember(
  adminUser: UserAccount,
  input: {
    fullName?: string;
    email: string;
    phone: string;
    password: string;
    active: boolean;
  }
): Promise<UserAccount> {
  const created = await cloudRegisterStaffMember(adminUser, input);
  invalidateCacheKey(CACHE_KEYS.adminStaff);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return created;
}

export async function apiUpdateStaffStatus(
  adminUser: UserAccount,
  staffId: string,
  active: boolean
): Promise<UserAccount> {
  const updated = await cloudUpdateStaffStatus(adminUser, staffId, active);
  invalidateCacheKey(CACHE_KEYS.adminStaff);
  invalidateCacheKey(CACHE_KEYS.user(staffId));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return updated;
}

export function apiSubscribeStaffMembers(
  callback: (staffList: UserAccount[]) => void,
  limitCount: number = 100,
  onError?: (err: unknown) => void
) {
  return subscribeToStaffMembers(callback, limitCount, onError);
}

export function apiSubscribeUserProfile(
  userId: string,
  callback: (user: UserAccount | null) => void,
  onError?: (err: unknown) => void
) {
  return subscribeToUserProfile(userId, callback, onError);
}

export async function apiUpdateStaffSettings(
  adminUser: UserAccount,
  staffId: string,
  input: {
    sosRewardRate: number;
    dailySosQuota: number;
    controlState: 'active' | 'suspended' | 'blocked';
    statusReason?: string;
  }
): Promise<UserAccount> {
  const updated = await cloudUpdateStaffSettings(adminUser, staffId, input);
  invalidateCacheKey(CACHE_KEYS.adminStaff);
  invalidateCacheKey(CACHE_KEYS.user(staffId));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return updated;
}

export async function apiSyncPersonalStaffQueue(staffUser: UserAccount) {
  const res = await cloudSyncPersonalStaffQueue(staffUser);
  if (res.newlyReleasedCount > 0) {
    invalidateCacheKey(CACHE_KEYS.adminTickets);
    invalidateCacheKey(CACHE_KEYS.staffTickets(staffUser.id));
  }
  return res;
}

export async function apiSyncAllPersonalStaffQuotas(
  adminUser: UserAccount,
  staffMembers: UserAccount[]
) {
  const res = await cloudSyncAllPersonalStaffQuotas(adminUser, staffMembers);
  if (res.totalReleasedCount > 0) {
    invalidateCacheKey(CACHE_KEYS.adminTickets);
    res.syncedStaffIds.forEach((id) => invalidateCacheKey(CACHE_KEYS.staffTickets(id)));
  }
  return res;
}

// ---------------- USER ALERTS ----------------

export async function apiGetUserAlerts(
  userId: string,
  forceRefresh: boolean = false
): Promise<UserAlert[]> {
  return await getOrFetchCached(
    CACHE_KEYS.alerts(userId),
    () => cloudGetUserAlerts(userId, 50),
    { ttlMs: CACHE_TTL_MS.alerts, forceRefresh, persist: true }
  );
}

export async function apiMarkAlertsAsRead(userId: string, alertIds?: string[]): Promise<void> {
  await cloudMarkAlertsAsRead(userId, alertIds);
  invalidateCacheKey(CACHE_KEYS.alerts(userId));
}

// ---------------- MEDICAL FEE & APPROVALS ----------------

export async function apiGetAdminMedicalPayments(
  limitCount: number = 100,
  forceRefresh: boolean = false
): Promise<MedicalPaymentOrder[]> {
  return await getOrFetchCached(
    CACHE_KEYS.adminMedical,
    () => cloudGetAdminMedicalPayments(limitCount),
    { ttlMs: CACHE_TTL_MS.medical, forceRefresh, persist: true }
  );
}

export async function apiPayMedicalFee(user: UserAccount, alertId: string): Promise<UserAccount> {
  const updated = await cloudPayMedicalFee(user, alertId);
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  invalidateCacheKey(CACHE_KEYS.alerts(user.id));
  return updated;
}

export async function cloudPayMedicalFeeWrapper(user: UserAccount, alertId: string): Promise<UserAccount> {
  return await apiPayMedicalFee(user, alertId);
}
export { cloudPayMedicalFeeWrapper as cloudPayMedicalFee };

export async function apiSubmitMedicalPaymentTid(params: {
  userId: string;
  userEmail: string;
  userName: string;
  userPhone: string;
  shedId: string;
  alertId?: string;
  hensCount: number;
  perHenRate: number;
  amount: number;
  paymentMethod: 'wallet' | PaymentMethodType;
  tid: string;
  senderName?: string;
  senderNumber?: string;
}): Promise<MedicalPaymentOrder> {
  const order = await cloudSubmitMedicalPaymentTid(params);
  invalidateCacheKey(CACHE_KEYS.adminMedical);
  invalidateCacheKey(CACHE_KEYS.alerts(params.userId));
  return order;
}

export { apiSubmitMedicalPaymentTid as cloudSubmitMedicalPaymentTid };

export async function apiApproveMedicalPayment(_adminUser: UserAccount, orderId: string): Promise<void> {
  await cloudApproveMedicalPayment(orderId);
  invalidateCacheKey(CACHE_KEYS.adminMedical);
  invalidateCachePrefix('alerts:');
}

export async function cloudApproveMedicalPaymentWrapper(orderId: string): Promise<void> {
  await cloudApproveMedicalPayment(orderId);
  invalidateCacheKey(CACHE_KEYS.adminMedical);
  invalidateCachePrefix('alerts:');
}
export { cloudApproveMedicalPaymentWrapper as cloudApproveMedicalPayment };

export async function apiRejectMedicalPayment(
  _adminUser: UserAccount,
  orderId: string,
  adminNote?: string
): Promise<void> {
  await cloudRejectMedicalPayment(orderId, adminNote);
  invalidateCacheKey(CACHE_KEYS.adminMedical);
  invalidateCachePrefix('alerts:');
}

export async function cloudRejectMedicalPaymentWrapper(orderId: string, adminNote?: string): Promise<void> {
  await cloudRejectMedicalPayment(orderId, adminNote);
  invalidateCacheKey(CACHE_KEYS.adminMedical);
  invalidateCachePrefix('alerts:');
}
export { cloudRejectMedicalPaymentWrapper as cloudRejectMedicalPayment };

export async function apiSendAdminCustomMessage(
  adminUser: UserAccount,
  params: {
    targetUserId?: string;
    subject: string;
    message: string;
  }
): Promise<{ count: number }> {
  const target = !params.targetUserId || params.targetUserId === 'ALL' ? 'ALL_USERS' : params.targetUserId;
  const count = await cloudSendAdminCustomMessage(adminUser, {
    targetUserId: target,
    subject: params.subject,
    message: params.message,
  });
  invalidateCachePrefix('alerts:');
  return { count };
}

/**
 * Uploads media files (photos, videos) up to 50MB to the backend server storage.
 * Uses direct binary streaming (/api/upload-raw) for native File objects to avoid
 * the ~33% base64 JSON payload expansion and 413 Payload Too Large errors on videos.
 */
export async function apiUploadMedia(
  file: File | { dataUrl: string; fileName: string; fileType?: string; folder?: string },
  folder: string = 'gallery',
  expectedType?: 'photo' | 'video'
): Promise<{ success: boolean; url: string; size: number; fileName: string }> {
  if (file instanceof File) {
    const inferredKind: 'photo' | 'video' | undefined =
      expectedType ||
      (file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('image/')
        ? 'photo'
        : undefined);

    const validation = validateMediaUploadFile(
      { name: file.name, type: file.type, size: file.size },
      inferredKind
    );
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid media file.');
    }

    const response = await fetch('/api/upload-raw', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'x-file-name': encodeURIComponent(file.name),
        'x-file-type': file.type || '',
        'x-folder': folder,
      },
      body: file,
    });

    if (!response.ok) {
      const errorJson = await response.json().catch(() => ({}));
      throw new Error(errorJson.error || `Upload failed with status ${response.status}`);
    }

    return await response.json();
  }

  const targetFolder = file.folder || folder;
  const response = await fetch('/api/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      file: file.dataUrl,
      fileName: file.fileName,
      fileType: file.fileType || '',
      folder: targetFolder,
    }),
  });

  if (!response.ok) {
    const errorJson = await response.json().catch(() => ({}));
    throw new Error(errorJson.error || `Upload failed with status ${response.status}`);
  }

  return await response.json();
}

export async function apiClaimReferralMilestone(
  userId: string,
  targetId?: string
): Promise<{ updatedUser: UserAccount; creditedAmount: number; claimedIds: string[] }> {
  const result = await cloudClaimReferralMilestone(userId, targetId);
  invalidateCacheKey(CACHE_KEYS.user(userId));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return result;
}

// ---------------- PART 1: 50/50 MUDARABAH & 2-MONTH CAPITAL EXIT ----------------

export async function apiAdminUnlockPayoutAccount(
  adminUser: UserAccount,
  targetUserId: string
): Promise<void> {
  await cloudAdminUnlockPayoutAccount(adminUser, targetUserId);
  invalidateCacheKey(CACHE_KEYS.user(targetUserId));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
}

export async function apiGetMudarabahReserve(
  forceRefresh: boolean = false
): Promise<MudarabahReserveState> {
  return await getOrFetchCached(
    CACHE_KEYS.mudarabahReserve,
    () => cloudGetMudarabahReserve(),
    { ttlMs: 30 * 1000, forceRefresh, persist: false }
  );
}

export async function apiAdjustMudarabahReserve(
  adminUser: UserAccount,
  deltaPkr: number,
  note?: string
): Promise<MudarabahReserveState> {
  const updated = await cloudAdjustMudarabahReserve(adminUser, deltaPkr, note);
  setCachedValue(CACHE_KEYS.mudarabahReserve, updated, 30 * 1000, { persist: false });
  return updated;
}

export async function apiGetMudarabahPeriods(
  limitCount: number = 40,
  forceRefresh: boolean = false
): Promise<MudarabahPeriodRecord[]> {
  return await getOrFetchCached(
    CACHE_KEYS.mudarabahPeriods,
    () => cloudGetMudarabahPeriods(limitCount),
    { ttlMs: 30 * 1000, forceRefresh, persist: false }
  );
}

export async function apiSettleMudarabahPeriod(
  adminUser: UserAccount,
  input: MudarabahPeriodInput
): Promise<{ record: MudarabahPeriodRecord; reserve: MudarabahReserveState }> {
  const result = await cloudSettleMudarabahPeriod(adminUser, input);
  setCachedValue(CACHE_KEYS.mudarabahReserve, result.reserve, 30 * 1000, { persist: false });
  invalidateCacheKey(CACHE_KEYS.mudarabahPeriods);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  invalidateCacheKey(CACHE_KEYS.adminCapitalExits);
  invalidateCachePrefix('capitalExits:user:');
  invalidateCachePrefix('user:');
  invalidateCachePrefix('alerts:');
  return result;
}

export async function apiGetUserCapitalExits(
  userId: string,
  forceRefresh: boolean = false
): Promise<CapitalExitRequest[]> {
  return await getOrFetchCached(
    CACHE_KEYS.userCapitalExits(userId),
    () => cloudGetUserCapitalExits(userId, 40),
    { ttlMs: 20 * 1000, forceRefresh, persist: false }
  );
}

export async function apiGetAdminCapitalExits(
  limitCount: number = 100,
  forceRefresh: boolean = false
): Promise<CapitalExitRequest[]> {
  return await getOrFetchCached(
    CACHE_KEYS.adminCapitalExits,
    () => cloudGetAdminCapitalExits(limitCount),
    { ttlMs: 20 * 1000, forceRefresh, persist: false }
  );
}

export async function apiRequestCapitalExit(
  user: UserAccount,
  details: {
    requestedCapitalPkr: number;
    payoutGateway: string;
    payoutAccountNumber: string;
    payoutAccountTitle: string;
    payoutBankName?: string;
    userNote?: string;
  }
): Promise<{ request: CapitalExitRequest; updatedUser: UserAccount }> {
  const result = await cloudRequestCapitalExit(user, details);
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  invalidateCacheKey(CACHE_KEYS.userCapitalExits(user.id));
  invalidateCacheKey(CACHE_KEYS.adminCapitalExits);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return result;
}

export async function apiCancelCapitalExit(
  actorUser: UserAccount,
  requestId: string,
  reason?: string
): Promise<void> {
  await cloudCancelCapitalExit(actorUser, requestId, reason);
  invalidateCacheKey(CACHE_KEYS.adminCapitalExits);
  invalidateCachePrefix('capitalExits:user:');
}

export async function apiSettleCapitalExit(
  adminUser: UserAccount,
  requestId: string,
  options?: {
    pnlAdjustmentOverridePkr?: number;
    adminNote?: string;
    allowEarlySettlement?: boolean;
  }
): Promise<CapitalExitRequest> {
  const result = await cloudSettleCapitalExit(adminUser, requestId, options);
  invalidateCacheKey(CACHE_KEYS.adminCapitalExits);
  invalidateCacheKey(CACHE_KEYS.userCapitalExits(result.userId));
  invalidateCacheKey(CACHE_KEYS.alerts(result.userId));
  return result;
}

// ---------------- PART 2: ADMIN DAILY / PERIODIC FARM RECORDS (LIVE FINANCIAL — NEVER STALE) ----------------

export async function apiGetLatestDailyFarmRecord(
  forceRefresh: boolean = false
): Promise<DailyFarmRecord | null> {
  return await getOrFetchCached(
    CACHE_KEYS.latestDailyFarmRecord,
    () => cloudGetLatestDailyFarmRecord(),
    { ttlMs: 20 * 1000, forceRefresh, persist: false, fallbackValue: null }
  );
}

export async function apiGetDailyFarmRecords(
  limitCount: number = 45,
  forceRefresh: boolean = false
): Promise<DailyFarmRecord[]> {
  return await getOrFetchCached(
    CACHE_KEYS.dailyFarmRecords,
    () => cloudGetDailyFarmRecords(limitCount),
    { ttlMs: 20 * 1000, forceRefresh, persist: false, fallbackValue: [] }
  );
}

export async function apiSaveDailyFarmRecord(
  adminUser: UserAccount,
  input: DailyFarmRecordInput
): Promise<DailyFarmRecord> {
  const saved = await cloudSaveDailyFarmRecord(adminUser, input);
  setCachedValue(CACHE_KEYS.latestDailyFarmRecord, saved, 20 * 1000, { persist: false });
  invalidateCacheKey(CACHE_KEYS.dailyFarmRecords);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  invalidateCacheKey(CACHE_KEYS.sheds);
  invalidateCachePrefix('collections:');
  invalidateCachePrefix('user:');
  return saved;
}

// ---------------- PART 3: MUDARABAH AGREEMENT ACCEPTANCE ----------------

export async function apiAcceptMudarabahAgreement(
  user: UserAccount,
  version: string
): Promise<UserAccount> {
  const { acceptedAt, version: savedVersion } = await cloudAcceptMudarabahAgreement(
    user.id,
    version
  );
  const updatedUser: UserAccount = {
    ...user,
    mudarabahAgreementAcceptedAt: acceptedAt,
    mudarabahAgreementVersion: savedVersion,
  };
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return updatedUser;
}

// ---------------- ADMIN REAL-TIME ALERTS & CAPITAL EXIT NOTICES ----------------

export async function apiGetAdminAlerts(limitCount: number = 50): Promise<AdminNotification[]> {
  return await cloudGetAdminAlerts(limitCount);
}

export function apiSubscribeAdminAlerts(
  onUpdate: (alerts: AdminNotification[]) => void,
  limitCount: number = 50
): () => void {
  return subscribeToAdminAlerts(onUpdate, limitCount);
}

export function apiSubscribeAdminCapitalExits(
  onUpdate: (notices: CapitalExitRequest[]) => void,
  limitCount: number = 120
): () => void {
  return subscribeToAdminCapitalExits(onUpdate, limitCount);
}

export async function apiMarkAdminAlertRead(
  alertId: string,
  adminUser: Pick<UserAccount, 'email' | 'fullName'>
): Promise<void> {
  await cloudMarkAdminAlertRead(alertId, adminUser);
}

export async function apiMarkAllAdminAlertsRead(
  alertIds: string[],
  adminUser: Pick<UserAccount, 'email' | 'fullName'>
): Promise<void> {
  await cloudMarkAllAdminAlertsRead(alertIds, adminUser);
}

// ---------------- AGENCY SYSTEM (LIVE FINANCIAL — NEVER CACHED STALE) ----------------

export async function apiSubmitAgencyRequest(
  user: UserAccount,
  details: {
    paymentMethod: AgencyPaymentMethod;
    paymentAccountId?: string;
    paymentAccountTitle?: string;
    paymentAccountNumber?: string;
    senderName?: string;
    senderNumber?: string;
    tid?: string;
    proofSlipUrl?: string;
    proofSlipSizeBytes?: number;
  }
): Promise<{ request: AgencyRequest; updatedUser: UserAccount }> {
  const result = await cloudSubmitAgencyRequest(user, details);
  invalidateCacheKey(CACHE_KEYS.user(user.id));
  invalidateCacheKey(CACHE_KEYS.userAgencyRequests(user.id));
  invalidateCacheKey(CACHE_KEYS.adminAgencyRequests);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  return result;
}

export async function apiGetUserAgencyRequests(
  userId: string,
  forceRefresh: boolean = false
): Promise<AgencyRequest[]> {
  return await getOrFetchCached(
    CACHE_KEYS.userAgencyRequests(userId),
    () => cloudGetUserAgencyRequests(userId, 20),
    { ttlMs: 15 * 1000, forceRefresh, persist: false }
  );
}

export async function apiGetAdminAgencyRequests(
  limitCount: number = 120,
  forceRefresh: boolean = false
): Promise<AgencyRequest[]> {
  return await getOrFetchCached(
    CACHE_KEYS.adminAgencyRequests,
    () => cloudGetAdminAgencyRequests(limitCount),
    { ttlMs: 15 * 1000, forceRefresh, persist: false }
  );
}

export async function apiGetUserAgencyCommissions(
  agencyOwnerId: string,
  forceRefresh: boolean = false
): Promise<AgencyCommissionRecord[]> {
  return await getOrFetchCached(
    CACHE_KEYS.userAgencyCommissions(agencyOwnerId),
    () => cloudGetUserAgencyCommissions(agencyOwnerId, 150),
    { ttlMs: 15 * 1000, forceRefresh, persist: false }
  );
}

export async function apiApproveAgencyRequest(
  adminUser: UserAccount,
  requestId: string,
  adminNote?: string
): Promise<{ request: AgencyRequest; updatedUser: UserAccount }> {
  const result = await cloudApproveAgencyRequest(adminUser, requestId, adminNote);
  invalidateCacheKey(CACHE_KEYS.adminAgencyRequests);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  invalidateCacheKey(CACHE_KEYS.user(result.updatedUser.id));
  invalidateCacheKey(CACHE_KEYS.userAgencyRequests(result.updatedUser.id));
  invalidateCacheKey(CACHE_KEYS.alerts(result.updatedUser.id));
  return result;
}

export async function apiRejectAgencyRequest(
  adminUser: UserAccount,
  requestId: string,
  adminNote?: string
): Promise<{ request: AgencyRequest; updatedUser: UserAccount }> {
  const result = await cloudRejectAgencyRequest(adminUser, requestId, adminNote);
  invalidateCacheKey(CACHE_KEYS.adminAgencyRequests);
  invalidateCacheKey(CACHE_KEYS.adminUsers);
  invalidateCacheKey(CACHE_KEYS.user(result.updatedUser.id));
  invalidateCacheKey(CACHE_KEYS.userAgencyRequests(result.updatedUser.id));
  invalidateCacheKey(CACHE_KEYS.alerts(result.updatedUser.id));
  return result;
}

// ---------------- AUTOMATED SOS EVALUATION & TRAINING QUEUE API ----------------

export async function apiGetSosEvalBatchState(): Promise<SosEvaluationBatchState | null> {
  return await cloudGetSosEvalBatchState();
}

export async function apiSyncSosEvaluationQueue(): Promise<{
  batchState: SosEvaluationBatchState;
  newlyReleasedCount: number;
}> {
  const res = await cloudSyncSosEvaluationQueue();
  if (res.newlyReleasedCount > 0) {
    invalidateCacheKey(CACHE_KEYS.adminTickets);
  }
  return res;
}

export async function apiResetSosEvaluationBatch(
  adminUser: UserAccount
): Promise<SosEvaluationBatchState> {
  const res = await cloudResetSosEvaluationBatch(adminUser);
  invalidateCacheKey(CACHE_KEYS.adminTickets);
  return res;
}

export async function apiTriggerEvalUserFollowUp(
  staffUser: UserAccount,
  ticketId: string
): Promise<SupportTicket | null> {
  const updated = await cloudTriggerEvalUserFollowUp(staffUser, ticketId);
  if (updated) {
    invalidateCacheKey(CACHE_KEYS.adminTickets);
  }
  return updated;
}

// ---------------- MANDATORY STAFF FACE VERIFICATION & DIRECT ADMIN CHAT ----------------

export async function apiGetStaffVerification(
  staffId: string
): Promise<StaffVerificationRecord | null> {
  return await cloudGetStaffVerification(staffId);
}

export async function apiGetAllStaffVerifications(
  limitCount: number = 150,
  forceRefresh: boolean = false
): Promise<StaffVerificationRecord[]> {
  return await getOrFetchCached(
    CACHE_KEYS.staffVerifications,
    () => cloudGetAllStaffVerifications(limitCount),
    { ttlMs: 15 * 1000, forceRefresh, persist: false }
  );
}

export function apiSubscribeStaffVerification(
  staffId: string,
  callback: (record: StaffVerificationRecord | null) => void
) {
  return subscribeToStaffVerification(staffId, callback);
}

export function apiSubscribeAllStaffVerifications(
  callback: (records: StaffVerificationRecord[]) => void,
  limitCount: number = 150
) {
  return subscribeToAllStaffVerifications(callback, limitCount);
}

export async function apiSubmitStaffVerification(
  staffUser: UserAccount,
  payload: {
    profilePhotoUrl: string;
    liveCaptureUrl: string;
    profilePhotoHash?: string;
    liveCaptureHash?: string;
    profilePhotoSizeBytes?: number;
    liveCaptureSizeBytes?: number;
  }
): Promise<{
  record: StaffVerificationRecord;
  updatedUser: UserAccount;
}> {
  const res = await cloudSubmitStaffVerification(staffUser, payload);
  invalidateCacheKey(CACHE_KEYS.user(staffUser.id));
  invalidateCacheKey(CACHE_KEYS.adminStaff);
  invalidateCacheKey(CACHE_KEYS.staffVerifications);
  return res;
}

export async function apiReviewStaffVerification(
  adminUser: UserAccount,
  staffId: string,
  decision: 'verified' | 'rejected',
  rejectionReason?: string
): Promise<{
  record: StaffVerificationRecord;
  updatedStaffUser: UserAccount;
}> {
  const res = await cloudReviewStaffVerification(adminUser, staffId, decision, rejectionReason);
  invalidateCacheKey(CACHE_KEYS.user(staffId));
  invalidateCacheKey(CACHE_KEYS.adminStaff);
  invalidateCacheKey(CACHE_KEYS.staffVerifications);
  return res;
}

export async function apiSendAdminStaffChatMessage(input: {
  threadStaffId: string;
  staffName: string;
  staffEmail: string;
  staffPhone: string;
  staffProfilePhotoUrl?: string;
  senderRole: 'staff' | 'admin';
  senderId: string;
  senderName: string;
  text?: string;
  imageUrl?: string;
  imageSizeBytes?: number;
}): Promise<{
  message: AdminStaffChatMessage;
  thread: AdminStaffChatThread;
}> {
  return await cloudSendAdminStaffChatMessage(input);
}

export async function apiGetOwnAdminStaffChatThreads(
  staffUser: Pick<UserAccount, 'id' | 'email' | 'role'>
): Promise<AdminStaffChatThread[]> {
  return await cloudGetOwnAdminStaffChatThreads(staffUser);
}

export async function apiGetAdminStaffChats(
  limitCount: number = 250
): Promise<AdminStaffChatThread[]> {
  return await cloudGetAdminStaffChats(limitCount);
}

export function apiSubscribeAdminStaffChats(
  callback: (threads: AdminStaffChatThread[]) => void,
  limitCount: number = 250,
  onError?: (err: unknown) => void
) {
  return subscribeToAdminStaffChats(callback, limitCount, onError);
}

export function apiSubscribeAdminStaffChatThread(
  staffId: string,
  callback: (thread: AdminStaffChatThread | null) => void,
  onError?: (err: unknown) => void
) {
  return subscribeToAdminStaffChatThread(staffId, callback, onError);
}

export function apiSubscribeAdminStaffChatMessages(
  staffId: string,
  callback: (messages: AdminStaffChatMessage[]) => void,
  limitCount: number = 300,
  onError?: (err: unknown) => void
) {
  return subscribeToAdminStaffChatMessages(staffId, callback, limitCount, onError);
}

export function apiSubscribeAdminStaffChatMessagesMulti(
  threadDocIds: string[],
  callback: (messages: AdminStaffChatMessage[]) => void,
  limitCount: number = 300,
  onError?: (err: unknown) => void
) {
  return subscribeToAdminStaffChatMessagesMulti(threadDocIds, callback, limitCount, onError);
}

export async function apiMarkAdminStaffChatRead(
  staffId: string,
  readerRole: 'admin' | 'staff'
): Promise<void> {
  await cloudMarkAdminStaffChatRead(staffId, readerRole);
}

export async function apiGetUserTicketsWithVipContext(
  userId: string,
  limitCount: number = 50
): Promise<{
  tickets: SupportTicket[];
  userHenCount: number;
  isVipSupport: boolean;
  officerCardsByStaffId: Record<string, AssignedSupportOfficerPublicCard>;
}> {
  // Always live (persist: false, no stale localStorage) so user hen count > 500 & officer photo stay accurate
  return await cloudGetUserTicketsWithVipContext(userId, limitCount);
}








