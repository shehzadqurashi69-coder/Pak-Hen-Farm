/**
 * Pak Hen Farm - Real-time Firebase Cloud Database Integration
 *
 * ======================================================================================
 * FIREBASE CONFIG PLACEHOLDER:
 * You can paste your own Firebase project configuration below.
 * ======================================================================================
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  where,
  limit,
  Timestamp,
  Unsubscribe,
  runTransaction,
  writeBatch,
  increment,
  serverTimestamp,
} from 'firebase/firestore';
import {
  UserAccount,
  HenOrder,
  WithdrawalRequest,
  EggCollectionRecord,
  SupportTicket,
  SupportTicketMessage,
  GlobalFarmStats,
  PurchasedPackage,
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
  PayoutAccountLock,
  DailyFarmRecordInput,
  DailyFarmRecord,
  AdminNotification,
  AgencyRequest,
  AgencyCommissionRecord,
  AgencyPaymentMethod,
  SosEvaluationBatchState,
  StaffVerificationRecord,
  StaffVerificationStatus,
  AdminStaffChatThread,
  AdminStaffChatMessage,
  AssignedSupportOfficerPublicCard,
  PersonalStaffQuotaState,
} from '../types/farm';
import {
  isStaffVerified,
  evaluateStaffVerificationSubmission,
  sanitizeRejectionReason,
  validateDirectChatMessageInput,
  buildChatThreadPreview,
} from '../utils/staffVerificationRules';
import {
  resolveUserHenCountForVip,
  isVipSupportEligible,
  hasStaffRepliedToTicket,
  buildSafePublicOfficerCard,
  sanitizeTicketForPrivacy,
} from '../utils/vipSupportRules';
import {
  AppConfigVersionDoc,
  DEFAULT_APP_CONFIG_VERSION,
  buildNextAppConfigVersion,
  normalizeAppConfigVersion,
} from '../utils/smartConfigCache';
import {
  PACKAGE_VALIDITY_DAYS,
  EGG_PRICE_PKR,
  isAdminEmail,
  OFFICIAL_INFO,
  DEFAULT_BANNERS,
  DEFAULT_FARM_PROFILE,
  calculateReferralCommission,
  deductWithdrawalBalance,
  refundWithdrawalBalance,
  INITIAL_SHEDS,
  assignAvailableShed,
  calculateProportionalMortality,
  calculateStrictProportionalMortality,
  calculateStrictProportionalCrackedEggs,
  calculateMedicalFee,
  getMedicalFeePerHen,
  calculateEggYieldWithCracking,
  hasUnpaidMedicalFee,
  calculateCycleEligibleHens,
  isUserLocked,
  MEDICAL_FEE_PKR,
  HEN_REPLACEMENT_PRICE_PKR,
  calculateProportionalFinancialLoss,
  calculateMortalityFinancialDeduction,
  calculateShedDynamicSum,
  syncUserPackagesExpiry,
  isPaymentAccountActive,
  evaluateReferralMilestones,
  getReferralCommissionRateForPackage,
  mergeAllSheds,
  getUserActiveHensByShed,
  calculateMultiShedCollectionYield,
  aggregateGlobalStatsFromSheds,
  getShedCrackedEggsCount,
  isPackageActive,
  calculateActiveHens,
  getEarliestActivePackageStartIso,
  checkCollectionEligibility,
  validateWithdrawal,
  validateWithdrawalRecipient,
  calculateVerifiedAvailableBalance,
  validateOrderSubmissionPayload,
  sanitizeFirestorePayload,
  estimateUtf8ByteLength,
  MAX_ORDER_DOC_BYTES,
  computeIncrementalShedAndGlobalStats,
} from '../utils/farmRules';
import {
  normalizeTrxId,
  buildUniqueOrderTrxDocId,
  buildUniqueMedicalTrxDocId,
  buildDailyDateKey,
  buildDailyEggCollectDocId,
} from '../utils/actionLock';
import {
  calculateMudarabahDistribution,
  calculateUserActivePrincipalCapital,
  normalizePayoutAccountKey,
  validatePersonalPayoutAccountBinding,
  calculateCapitalExitNoticeSchedule,
  validateCapitalExitRequest,
  calculateCapitalExitSettlement,
  CAPITAL_EXIT_NOTICE_MONTHS,
  calculateDailyFarmRecordFinancials,
  calculateUserDailyCollectionFromFarmRecord,
  calculateDailyAutoDistributions,
  applyShedCapitalAndHenReductionToUser,
  validateDailyFarmEntryTarget,
  resolveCollectionRecordDate,
  getUserAssignedShedIds,
} from '../utils/mudarabahRules';
import {
  DiscoveredUserBatch,
  mergeDiscoveredAdminUsers,
  normalizeAdminUsers,
  normalizePackagesList,
} from '../utils/safeFormat';
import {
  buildAdminAlertFromCapitalExitSubmission,
  buildAdminAlertFromCapitalExitCancellation,
  buildAdminAlertFromWithdrawalSubmission,
} from '../utils/adminAlertRules';
import {
  AGENCY_ACTIVATION_FEE_PKR,
  AGENCY_COMMISSION_RATE_PCT,
  AGENCY_WEEKLY_CYCLE_MS,
  evaluateAgencyStatus,
  applyInvitedPurchaseToAgencyCycle,
  validateAgencyRequestSubmission,
} from '../utils/agencyRules';
import {
  STAFF_INVITE_COMMISSION_RATE_PCT,
  STAFF_SOS_SOLVED_BONUS_PKR,
  STAFF_WITHDRAWAL_WINDOW_LOCKED_EN,
  getStaffWithdrawalDateWindow,
  normalizeStaffPhone,
  looksLikePhoneIdentifier,
  validateStaffRegistrationInput,
  generateStaffReferralCode,
  isStaffAccountActive,
  isStaffBlocked,
  isStaffSuspended,
  resolveStaffSosRewardRate,
  normalizeDailySosQuota,
  validateStaffManagementSettingsInput,
  StaffAccountControlState,
  calculateStaffInviteCommission,
  normalizeTicketMessages,
  evaluateStaffTicketAccess,
  evaluateClaimEligibility,
  evaluateDailyQuotaCap,
  getNextDailyQuotaCounters,
  getTicketPktDateKey,
  isTicketSolvedStatus,
  SOS_AUTO_SUSPEND_REASON,
  computeResponseDeadlineAt,
  evaluateTicketSlaStatus,
  getTicketOwnerStaffId,
  hasStaffOrAdminReply,
  shouldReleaseTicketOnStaffSuspend,
  evaluateSosSolvedBonusEligibility,
  evaluateAdminTicketUnlockOrReassign,
  StaffPayoutMethod,
  evaluateStaffWithdrawalRequest,
  computeStaffWithdrawalRefundBalances,
} from '../utils/staffRules';
import {
  buildPersonalQuotaStateDocId,
  buildPersonalQuotaSupportTicket,
  isTicketVisibleToStaff,
  normalizeStaffKey,
  planDuePersonalStaffRelease,
} from '../utils/personalStaffQueue';
import {
  SOS_EVAL_ACTIVE_DATE,
  SOS_EVAL_BATCH_RUN_KEY,
  SOS_EVAL_SCHEDULE_MODE,
  SOS_EVAL_7DAY_SCHEDULE,
  SOS_EVAL_PERSONAS,
  SOS_EVAL_TICKET_ID_SET,
  SOS_EVAL_TOTAL_CAP,
  DEFAULT_SCHEDULE_SEED,
  getPktDateString,
  isLegacyOrDifferentBatchState,
  planDueEvaluationReleases,
  computePersonaCreatedAtIso,
  buildSupportTicketFromEvalPersona,
  buildFollowUpUserMessageForTicket,
} from '../utils/sosEvalQueue';
import {
  normalizeAdminStaffChatMessage,
  normalizeAdminStaffChatThread,
  normalizeAndSortChatMessages,
  parseFlexibleTimestampMs,
  uniqueNonEmptyExactIds,
  uniqueNormalizedParticipantKeys,
  normalizeParticipantKey,
} from '../utils/staffInboxUtils';

// --------------------------------------------------------------------------------------
// FIREBASE CONFIG PLACEHOLDER (PASTE YOUR KEYS HERE IF USING YOUR OWN PROJECT)
// --------------------------------------------------------------------------------------
export const firebaseConfig = {
  apiKey: "AIzaSyC1GqBfC64fGym9eH_81oVWQf1yKcKtEIM",
  authDomain: "parabolic-period-jpz3c.firebaseapp.com",
  projectId: "parabolic-period-jpz3c",
  storageBucket: "parabolic-period-jpz3c.firebasestorage.app",
  messagingSenderId: "526297033042",
  appId: "1:526297033042:web:850ecafa887e21ef7ff28b",
  firestoreDatabaseId: "ai-studio-pakhenfarm-01f84931-77ef-446e-afe0-84aa77a6bbee",
};

// Initialize Firebase App
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Firestore (targeting configured databaseId if specified, fallback to default)
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

// ---------------- AUTHENTICATION & USERS ----------------

export async function cloudSignIn(emailOrPhone: string, pass: string): Promise<UserAccount> {
  const rawIdentifier = (emailOrPhone || '').trim();
  const cleanEmail = rawIdentifier.toLowerCase();
  const cleanPass = (pass || '').trim();

  if (!rawIdentifier || !cleanPass) {
    throw new Error('Please enter your email or phone number and password.');
  }

  // 1. Admin login check
  if (isAdminEmail(cleanEmail) && cleanPass === 'admin123') {
    const adminRef = doc(db, 'users', 'ADMIN-MASTER');
    const snap = await getDoc(adminRef);
    if (!snap.exists()) {
      const adminData: UserAccount = {
        id: 'ADMIN-MASTER',
        email: cleanEmail,
        password: 'admin123',
        fullName: 'Farm Administrator',
        phone: 'Farm Support',
        easypaisaTitle: 'Official Farm Admin',
        easypaisaNumber: '03000000000',
        role: 'admin',
        walletBalance: 0,
        activeHens: 0,
        referralCode: 'PHF-ADMIN',
        createdAt: new Date().toISOString(),
        packages: [],
      };
      await setDoc(adminRef, adminData);
      return adminData;
    }
    return snap.data() as UserAccount;
  }

  // 2. Built-in default Staff portal login check
  if (cleanEmail === OFFICIAL_INFO.staffEmail && cleanPass === 'staff123') {
    const staffRef = doc(db, 'users', 'STAFF-PORTAL');
    const snap = await getDoc(staffRef);
    if (!snap.exists()) {
      const staffData: UserAccount = {
        id: 'STAFF-PORTAL',
        email: cleanEmail,
        password: 'staff123',
        fullName: 'Farm Helpdesk Staff',
        phone: '03105625924',
        staffNormalizedPhone: '03105625924',
        easypaisaTitle: 'Farm Staff',
        easypaisaNumber: '03105625924',
        role: 'staff',
        status: 'active',
        staffActive: true,
        walletBalance: 0,
        staffInviteWalletBalance: 0,
        staffSosWalletBalance: 0,
        staffCommissionRatePct: STAFF_INVITE_COMMISSION_RATE_PCT,
        staffSolvedTicketsCount: 0,
        activeHens: 0,
        referralCode: 'STF-PORTAL',
        createdAt: new Date().toISOString(),
        packages: [],
      };
      await setDoc(staffRef, staffData);
      return staffData;
    }
    const existingStaff = snap.data() as UserAccount;
    if (isStaffBlocked(existingStaff)) {
      const reasonSuffix = existingStaff.statusReason ? ` Reason: ${existingStaff.statusReason}` : '';
      throw new Error(`Your staff account has been blocked by the Farm Admin.${reasonSuffix}`);
    }
    return {
      ...existingStaff,
      staffActive: existingStaff.staffActive !== false && existingStaff.status !== 'suspended' && existingStaff.status !== 'banned',
      staffInviteWalletBalance: Number(existingStaff.staffInviteWalletBalance ?? 0),
      staffSosWalletBalance: Number(existingStaff.staffSosWalletBalance ?? 0),
      staffCommissionRatePct: Number(existingStaff.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT),
      staffSolvedTicketsCount: Number(existingStaff.staffSolvedTicketsCount ?? 0),
      sosRewardRate: resolveStaffSosRewardRate(existingStaff),
      dailySosQuota: normalizeDailySosQuota(existingStaff.dailySosQuota),
    };
  }

  // 3. Registered Staff (Gmail OR Phone) or Regular Investor Member login (bounded limit(1) queries)
  const usersRef = collection(db, 'users');
  let userDoc = null;

  if (looksLikePhoneIdentifier(rawIdentifier)) {
    const normalizedPhone = normalizeStaffPhone(rawIdentifier);
    const last10 = normalizedPhone.length >= 10 ? normalizedPhone.slice(-10) : normalizedPhone;

    const byStaffPhone = await getDocs(
      query(usersRef, where('staffNormalizedPhone', '==', normalizedPhone), limit(1))
    );
    if (!byStaffPhone.empty) {
      userDoc = byStaffPhone.docs[0];
    } else {
      const byExactPhone = await getDocs(
        query(usersRef, where('phone', '==', rawIdentifier), limit(1))
      );
      if (!byExactPhone.empty) {
        userDoc = byExactPhone.docs[0];
      } else if (last10.length >= 10) {
        const byNorm10 = await getDocs(
          query(usersRef, where('phoneNormalized', '==', last10), limit(1))
        );
        if (!byNorm10.empty) {
          userDoc = byNorm10.docs[0];
        }
      }
    }
  } else {
    const byEmail = await getDocs(query(usersRef, where('email', '==', cleanEmail), limit(1)));
    if (!byEmail.empty) {
      userDoc = byEmail.docs[0];
    }
  }

  if (!userDoc) {
    throw new Error('No account found with this email or phone number. Please check and try again.');
  }

  const userData = userDoc.data() as UserAccount;

  if (userData.password && userData.password !== cleanPass) {
    throw new Error('Incorrect password. Please try again.');
  }

  if (userData.role === 'staff') {
    if (isStaffBlocked(userData)) {
      const reasonSuffix = userData.statusReason ? ` Reason: ${userData.statusReason}` : '';
      throw new Error(`Your staff account has been blocked by the Farm Admin.${reasonSuffix}`);
    }
    return {
      ...userData,
      staffActive: userData.staffActive !== false && userData.status !== 'suspended' && userData.status !== 'banned',
      staffInviteWalletBalance: Number(userData.staffInviteWalletBalance ?? 0),
      staffSosWalletBalance: Number(userData.staffSosWalletBalance ?? 0),
      staffCommissionRatePct: Number(userData.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT),
      staffSolvedTicketsCount: Number(userData.staffSolvedTicketsCount ?? 0),
      sosRewardRate: resolveStaffSosRewardRate(userData),
      dailySosQuota: normalizeDailySosQuota(userData.dailySosQuota),
    };
  }

  return await syncUserAgencyStatusIfNeeded(userData);
}

export async function cloudRegister(details: {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  easypaisaTitle?: string;
  easypaisaNumber?: string;
  referralCode?: string;
}): Promise<UserAccount> {
  const cleanEmail = details.email.trim().toLowerCase();
  const cleanPhone = details.phone.trim();
  const sanitizePhone = (p: string) => p.replace(/[^0-9]/g, '');
  const digitsPhone = sanitizePhone(cleanPhone);

  const usersRef = collection(db, 'users');

  // 1. Strict Unique Email check in Cloud Firestore (bounded to 1 read)
  const emailQuery = query(usersRef, where('email', '==', cleanEmail), limit(1));
  const emailSnap = await getDocs(emailQuery);
  if (!emailSnap.empty) {
    throw new Error('An account with this email address already exists.');
  }

  // 2. Indexed Unique Phone Number check (2 bounded limit(1) queries — zero full-collection scan)
  const last10 = digitsPhone.length >= 10 ? digitsPhone.slice(-10) : digitsPhone;
  const phoneChecks = [
    getDocs(query(usersRef, where('phone', '==', cleanPhone), limit(1))),
  ];
  if (last10.length >= 10) {
    phoneChecks.push(
      getDocs(query(usersRef, where('phoneNormalized', '==', last10), limit(1)))
    );
  }
  const phoneSnaps = await Promise.all(phoneChecks);
  const duplicatePhone = phoneSnaps.some((s) => !s.empty);

  if (duplicatePhone) {
    throw new Error('An account with this phone number already exists.');
  }

  const userId = 'USR-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900);
  const epTitle = (details.easypaisaTitle || details.fullName || '').trim();
  const epNumber = (details.easypaisaNumber || details.phone || '').trim();

  const newUser: Record<string, any> = {
    id: userId,
    email: cleanEmail,
    password: details.password.trim(),
    fullName: details.fullName.trim(),
    phone: cleanPhone,
    phoneNormalized: last10,
    easypaisaTitle: epTitle,
    easypaisaNumber: epNumber,
    paymentGateway: 'easypaisa',
    paymentAccountTitle: epTitle,
    paymentAccountNumber: epNumber,
    role: 'user',
    walletBalance: 0,
    activeHens: 0,
    referralCode: 'PHF-' + cleanEmail.substring(0, 4).toUpperCase() + '-' + Math.floor(1000 + Math.random() * 9000),
    createdAt: new Date().toISOString(),
    packages: [],
  };

  if (details.referralCode && details.referralCode.trim()) {
    newUser.referredBy = details.referralCode.trim();
  }

  await setDoc(doc(db, 'users', userId), newUser);
  return newUser as UserAccount;
}

export async function cloudResetPassword(details: {
  email: string;
  phoneOrEasypaisa: string;
  newPassword: string;
}): Promise<UserAccount> {
  const cleanEmail = details.email.trim().toLowerCase();
  const cleanPhone = details.phoneOrEasypaisa.trim();
  const cleanNewPass = details.newPassword.trim();

  if (!cleanEmail || !cleanPhone || !cleanNewPass) {
    throw new Error('Please fill in all verification fields.');
  }

  if (cleanNewPass.length < 6) {
    throw new Error('New password must be at least 6 characters long.');
  }

  // Master Admin reset support
  if (isAdminEmail(cleanEmail)) {
    const adminRef = doc(db, 'users', 'ADMIN-MASTER');
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      await updateDoc(adminRef, { password: cleanNewPass });
      return { ...(adminSnap.data() as UserAccount), password: cleanNewPass };
    }
  }

  const usersRef = collection(db, 'users');
  const q = query(usersRef, where('email', '==', cleanEmail), limit(1));
  const snap = await getDocs(q);

  if (snap.empty) {
    throw new Error('No registered account found with this email.');
  }

  const userDoc = snap.docs[0];
  const userData = userDoc.data() as UserAccount;

  // Identity verification: Match either phone or easypaisaNumber (ignoring spaces / dashes) or title
  const sanitize = (s?: string) => (s || '').replace(/[^0-9]/g, '');
  const inputPhoneSanitized = sanitize(cleanPhone);
  const userPhoneSanitized = sanitize(userData.phone);
  const userEpSanitized = sanitize(userData.easypaisaNumber);

  const matches =
    (inputPhoneSanitized && (inputPhoneSanitized === userPhoneSanitized || inputPhoneSanitized === userEpSanitized)) ||
    cleanPhone.toLowerCase() === (userData.easypaisaTitle || '').trim().toLowerCase();

  if (!matches) {
    throw new Error('Verification failed: Provided mobile number does not match this account.');
  }

  const userRef = doc(db, 'users', userDoc.id);
  await updateDoc(userRef, {
    password: cleanNewPass,
  });

  return {
    ...userData,
    password: cleanNewPass,
  };
}

// ---------------- REALTIME LISTENERS (CLOUD FETCHING) ----------------

/**
 * Admin live listener: receives updates whenever any user places an order on ANY device
 */
export function subscribeToOrders(
  role: 'admin' | 'staff' | 'user',
  userId: string,
  callback: (orders: HenOrder[]) => void
): Unsubscribe {
  const ordersRef = collection(db, 'orders');

  // Admin gets all orders across all devices. User gets their own orders.
  const q =
    role === 'admin'
      ? query(ordersRef)
      : query(ordersRef, where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const orders: HenOrder[] = [];
      snapshot.forEach((d) => {
        orders.push(d.data() as HenOrder);
      });
      // Sort newest first
      orders.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      callback(orders);
    },
    (err) => {
      console.error('Firestore orders subscription error:', err);
    }
  );
}

/**
 * Admin live listener: receives updates for all registered users (Users Directory)
 */
export function cleanFakeUsers(): UserAccount[] {
  try {
    const raw = localStorage.getItem('pakHenUsers');
    const users: UserAccount[] = raw ? JSON.parse(raw) : [];
    const realUsers = users.filter(
      (user) =>
        user.email &&
        !user.email.toLowerCase().includes('ai-studio-dummy') &&
        !user.email.toLowerCase().includes('dummy') &&
        !user.email.toLowerCase().includes('testmember99@')
    );
    localStorage.setItem('pakHenUsers', JSON.stringify(realUsers));
    return realUsers;
  } catch (e) {
    return [];
  }
}

export function subscribeToUsers(callback: (users: UserAccount[]) => void): Unsubscribe {
  const usersRef = collection(db, 'users');
  return onSnapshot(
    usersRef,
    (snapshot) => {
      const rawUsers: UserAccount[] = [];
      snapshot.forEach((d) => {
        const data = d.data() as UserAccount;
        rawUsers.push({
          ...data,
          id: data?.id || d.id,
          packages: normalizePackagesList<PurchasedPackage>(data?.packages),
        });
      });
      const realUsers = normalizeAdminUsers<UserAccount>(rawUsers);
      try {
        localStorage.setItem('pakHenUsers', JSON.stringify(realUsers));
      } catch (e) {}
      callback(realUsers);
    },
    (err) => {
      console.error('Firestore users subscription error:', err);
    }
  );
}

/**
 * Live listener for single user profile updates (e.g. when Admin approves package on laptop)
 */
export function subscribeToUserDoc(userId: string, callback: (user: UserAccount | null) => void): Unsubscribe {
  const userRef = doc(db, 'users', userId);
  return onSnapshot(userRef, (snap) => {
    if (snap.exists()) {
      callback(snap.data() as UserAccount);
    } else {
      callback(null);
    }
  });
}

export async function cloudGetUserById(userId: string): Promise<UserAccount | null> {
  const userRef = doc(db, 'users', userId);
  const snap = await getDoc(userRef);
  if (snap.metadata?.fromCache) {
    const err: any = new Error(
      'Unable to reach the farm database for your live balance right now. Please check your internet connection and tap Refresh Balance.'
    );
    err.code = 'unavailable';
    throw err;
  }
  if (!snap.exists()) return null;
  const userData = snap.data() as UserAccount;
  return await syncUserAgencyStatusIfNeeded(userData);
}

export async function cloudUpdateUserProfile(
  userId: string,
  updates: Partial<UserAccount>
): Promise<UserAccount> {
  const userRef = doc(db, 'users', userId);
  const cleanUpdates: any = {};
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined) {
      cleanUpdates[k] = v;
    }
  }

  // Enforce One User = One Personal Bank/Wallet Account whenever a payout account number is updated
  const requestedAccountNum = String(
    cleanUpdates.paymentAccountNumber ?? cleanUpdates.easypaisaNumber ?? ''
  ).trim();

  if (requestedAccountNum) {
    const accountKey = normalizePayoutAccountKey(requestedAccountNum);
    if (!accountKey || accountKey.length < 7) {
      throw new Error('Please enter a valid personal Bank / Wallet account number or IBAN.');
    }
    const lockRef = doc(db, 'payoutAccountLocks', accountKey);
    const nowIso = new Date().toISOString();
    let updatedUser: UserAccount | null = null;

    await runTransaction(db, async (transaction) => {
      const [userSnap, lockSnap] = await Promise.all([
        transaction.get(userRef),
        transaction.get(lockRef),
      ]);
      if (!userSnap.exists()) {
        throw new Error('User account not found.');
      }
      const existingUser = userSnap.data() as UserAccount;
      const existingLockOwner = lockSnap.exists()
        ? String((lockSnap.data() as PayoutAccountLock).userId || '')
        : null;

      const bindingCheck = validatePersonalPayoutAccountBinding({
        userId,
        requestedAccountNumber: requestedAccountNum,
        userLockedAccountKey: existingUser.lockedPayoutAccountKey,
        userLockedAccountNumber: existingUser.lockedPayoutAccountNumber,
        existingLockOwnerUserId: existingLockOwner,
      });
      if (!bindingCheck.valid) {
        throw new Error(bindingCheck.error || 'Personal payout account policy violation.');
      }

      const resolvedTitle = String(
        cleanUpdates.paymentAccountTitle ||
          cleanUpdates.easypaisaTitle ||
          existingUser.lockedPayoutAccountTitle ||
          existingUser.fullName ||
          ''
      ).trim();
      const resolvedGateway = String(
        cleanUpdates.paymentGateway || existingUser.lockedPayoutGateway || 'Easypaisa'
      ).trim();
      const resolvedBankName = String(
        cleanUpdates.paymentBankName || existingUser.lockedPayoutBankName || ''
      ).trim();

      const lockPayload: PayoutAccountLock = {
        accountKey: bindingCheck.normalizedKey,
        userId,
        userEmail: existingUser.email || '',
        userName: existingUser.fullName || '',
        accountNumberDisplay: requestedAccountNum,
        accountTitle: resolvedTitle || undefined,
        gateway: resolvedGateway || undefined,
        bankName: resolvedBankName || undefined,
        lockedAt: existingUser.lockedPayoutAccountSetAt || nowIso,
      };

      const userPatch: Record<string, any> = {
        ...cleanUpdates,
        lockedPayoutAccountKey: bindingCheck.normalizedKey,
        lockedPayoutAccountNumber: existingUser.lockedPayoutAccountNumber || requestedAccountNum,
        lockedPayoutAccountTitle: resolvedTitle || existingUser.lockedPayoutAccountTitle || '',
        lockedPayoutGateway: resolvedGateway,
        lockedPayoutBankName: resolvedBankName,
        lockedPayoutAccountSetAt: existingUser.lockedPayoutAccountSetAt || nowIso,
      };

      transaction.set(lockRef, sanitizeFirestorePayload(lockPayload), { merge: true });
      transaction.update(userRef, sanitizeFirestorePayload(userPatch));

      updatedUser = {
        ...existingUser,
        ...userPatch,
      } as UserAccount;
    });

    if (updatedUser) return updatedUser;
  }

  await updateDoc(userRef, cleanUpdates);
  const updatedSnap = await getDoc(userRef);
  return updatedSnap.data() as UserAccount;
}

/**
 * Live listener for withdrawals
 */
export function subscribeToWithdrawals(
  role: 'admin' | 'staff' | 'user',
  userId: string,
  callback: (withdrawals: WithdrawalRequest[]) => void
): Unsubscribe {
  const withdrawalsRef = collection(db, 'withdrawals');
  const q =
    role === 'admin'
      ? query(withdrawalsRef)
      : query(withdrawalsRef, where('userId', '==', userId));

  return onSnapshot(q, (snapshot) => {
    const list: WithdrawalRequest[] = [];
    snapshot.forEach((d) => {
      list.push(d.data() as WithdrawalRequest);
    });
    list.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
    callback(list);
  });
}

/**
 * Live listener for global farm production stats
 */
export function subscribeToGlobalStats(callback: (stats: GlobalFarmStats) => void): Unsubscribe {
  const statsRef = doc(db, 'stats', 'dailyProduction');
  return onSnapshot(statsRef, (snap) => {
    if (snap.exists()) {
      callback(snap.data() as GlobalFarmStats);
    } else {
      callback({
        totalCollected: 0,
        cracked: 0,
        netFresh: 0,
        lastUpdated: new Date().toISOString(),
      });
    }
  });
}

function mapSupportTicketSnapshotDoc(
  docId: string,
  raw: SupportTicket,
  localSOS: any[]
): SupportTicket {
  const ticketId = raw.id || docId;
  const localMatch = localSOS.find((item) => item.id === ticketId);
  const isRead =
    typeof raw.read === 'boolean'
      ? raw.read
      : localMatch
      ? !!localMatch.read
      : raw.status === 'resolved';
  return { ...raw, id: ticketId, read: isRead };
}

function readLocalSosInboxSafe(): any[] {
  try {
    const raw = localStorage.getItem('adminSOSInbox');
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // ignore
  }
  return [];
}

function sortSupportTicketsNewestFirst(list: SupportTicket[]): SupportTicket[] {
  return list.sort(
    (a, b) =>
      parseFlexibleTimestampMs(b.lastActivityAt || b.createdAt) -
      parseFlexibleTimestampMs(a.lastActivityAt || a.createdAt)
  );
}

function buildStaffTicketQueries(
  staffUser: Pick<UserAccount, 'id' | 'email' | 'dailySosQuota'>,
  limitCount: number
) {
  const ticketsRef = collection(db, 'tickets');
  const bounded = Math.max(50, Math.min(300, limitCount));
  const rawId = String(staffUser.id || '').trim();
  const rawEmail = String(staffUser.email || '').trim();
  const emailLower = normalizeStaffKey(rawEmail);

  const queries = [
    query(ticketsRef, where('personalQuotaForStaffId', '==', rawId), limit(bounded)),
    query(ticketsRef, where('lockedByStaffId', '==', rawId), limit(bounded)),
    query(ticketsRef, where('assignedStaffId', '==', rawId), limit(bounded)),
    query(ticketsRef, where('solvedByStaffId', '==', rawId), limit(bounded)),
    // Broadcast Pool: ALL active staff see unassigned open SOS tickets (including short messages like "hello")
    // until claimed by the first officer. Once claimed, `isTicketVisibleToStaff` immediately hides it from others.
    query(ticketsRef, where('status', '==', 'open'), limit(bounded)),
  ];

  const idLower = normalizeStaffKey(rawId);
  if (idLower) {
    queries.push(query(ticketsRef, where('lockedByStaffIdLower', '==', idLower), limit(bounded)));
    queries.push(query(ticketsRef, where('solvedByStaffIdLower', '==', idLower), limit(bounded)));
  }

  if (emailLower) {
    queries.push(query(ticketsRef, where('personalQuotaForStaffEmailLower', '==', emailLower), limit(bounded)));
    queries.push(query(ticketsRef, where('assignedStaffEmailLower', '==', emailLower), limit(bounded)));
  }
  if (rawEmail) {
    queries.push(query(ticketsRef, where('assignedStaffEmail', '==', rawEmail), limit(bounded)));
  }

  return queries;
}

/**
 * Strictly self-scoped live listener for a Staff member's SOS tickets.
 * Zero cross-staff exposure: merges single-field Firestore queries belonging ONLY to this staff
 * (plus open Global Pool tickets ONLY if `dailySosQuota === 0`) and filters with `isTicketVisibleToStaff`.
 */
export function subscribeToStaffTickets(
  staffUser: Pick<UserAccount, 'id' | 'email' | 'role' | 'dailySosQuota'>,
  callback: (tickets: SupportTicket[]) => void,
  onError?: (err: unknown) => void,
  limitCount: number = 250
): Unsubscribe {
  if (!staffUser?.id || staffUser.role !== 'staff') {
    callback([]);
    return () => {};
  }

  const queries = buildStaffTicketQueries(staffUser, limitCount);
  const buckets = queries.map(() => new Map<string, SupportTicket>());
  let isActive = true;

  const emitMerged = () => {
    if (!isActive) return;
    const localSOS = readLocalSosInboxSafe();
    const merged = new Map<string, SupportTicket>();
    for (const bucket of buckets) {
      bucket.forEach((raw, id) => {
        const mapped = mapSupportTicketSnapshotDoc(id, raw, localSOS);
        if (isTicketVisibleToStaff(mapped, staffUser)) {
          merged.set(mapped.id, mapped);
        }
      });
    }
    callback(sortSupportTicketsNewestFirst(Array.from(merged.values())));
  };

  const unsubs = queries.map((q, idx) =>
    onSnapshot(
      q,
      (snap) => {
        const nextBucket = new Map<string, SupportTicket>();
        snap.forEach((d) => {
          nextBucket.set(d.id, d.data() as SupportTicket);
        });
        buckets[idx] = nextBucket;
        emitMerged();
      },
      (err) => {
        console.warn('Staff scoped tickets listener error:', err);
        onError?.(err);
      }
    )
  );

  return () => {
    isActive = false;
    unsubs.forEach((u) => {
      try {
        u();
      } catch {
        // ignore
      }
    });
  };
}

/**
 * Live listener for support tickets.
 * Note: For `role === 'staff'`, strictly delegates to self-scoped `subscribeToStaffTickets`
 * so no other staff member's tickets are ever queried or returned.
 */
export function subscribeToTickets(
  role: 'admin' | 'staff' | 'user',
  userId: string,
  callback: (tickets: SupportTicket[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  if (role === 'staff') {
    return subscribeToStaffTickets(
      { id: userId, role: 'staff', email: '', dailySosQuota: 0 },
      callback,
      onError,
      250
    );
  }
  const ticketsRef = collection(db, 'tickets');
  const q =
    role === 'admin'
      ? query(ticketsRef, limit(500))
      : query(ticketsRef, where('userId', '==', userId), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const localSOS = readLocalSosInboxSafe();
      const list: SupportTicket[] = [];
      snapshot.forEach((d) => {
        list.push(mapSupportTicketSnapshotDoc(d.id, d.data() as SupportTicket, localSOS));
      });
      callback(sortSupportTicketsNewestFirst(list));
    },
    (err) => {
      console.warn('Tickets listener error:', err);
      onError?.(err);
    }
  );
}

/**
 * Live listener for a user's invited referrals ('My Referrals' list)
 */
export function subscribeToMyReferrals(
  referralCode: string,
  callback: (referrals: UserAccount[]) => void
): Unsubscribe {
  if (!referralCode || !referralCode.trim()) {
    callback([]);
    return () => {};
  }
  const usersRef = collection(db, 'users');
  const q = query(usersRef, where('referredBy', '==', referralCode.trim()));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: UserAccount[] = [];
      snapshot.forEach((d) => {
        list.push(d.data() as UserAccount);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    },
    (err) => {
      console.error('Firestore referrals subscription error:', err);
    }
  );
}

// ---------------- CLOUD SAVING (ORDERS / PACKAGES) ----------------

// ---------------- DYNAMIC PAYMENT METHODS (STRICT ADMIN CONTROL) ----------------

// Strictly empty: zero hardcoded mock accounts or phantom numbers.
// Payment accounts only exist when explicitly created and enabled by Admin.
export const INITIAL_PAYMENT_METHODS: PaymentAccount[] = [];

export function subscribeToPaymentMethods(callback: (methods: PaymentAccount[]) => void): Unsubscribe {
  const pmRef = collection(db, 'paymentMethods');
  return onSnapshot(
    pmRef,
    (snapshot) => {
      try {
        const list: PaymentAccount[] = [];
        snapshot.forEach((d) => {
          // Exclude any non-account docs
          if (d.id !== 'settings' && d.id !== 'customGreeting') {
            const data = d.data() as PaymentAccount;
            if (data.title && data.accountNumber) {
              const normalizedActive = isPaymentAccountActive(data);
              list.push({
                ...data,
                id: data.id || d.id,
                active: normalizedActive,
                isActive: normalizedActive,
                status: normalizedActive ? 'active' : 'disabled',
              });
            }
          }
        });

        list.sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
        callback(list);
      } catch (err) {
        console.warn('subscribeToPaymentMethods warning:', err);
        callback([]);
      }
    },
    (err) => {
      console.warn('subscribeToPaymentMethods error:', err);
      callback([]);
    }
  );
}

export async function cloudAddPaymentMethod(
  method: Omit<PaymentAccount, 'id' | 'createdAt'>
): Promise<PaymentAccount> {
  const pmRef = collection(db, 'paymentMethods');
  const snap = await getDocs(query(pmRef, limit(25)));
  const accountDocs = snap.docs.filter((d) => d.id !== 'settings' && d.id !== 'customGreeting');
  if (accountDocs.length >= 10) {
    throw new Error('Maximum limit of 10 active payment accounts reached. Please edit or delete an existing method.');
  }

  const id = 'pm-' + Date.now().toString(36) + '-' + Math.floor(100 + Math.random() * 900);
  const cleanData: any = {};
  for (const [key, value] of Object.entries(method)) {
    if (value !== undefined) {
      cleanData[key] = value;
    }
  }
  const enabledFlag = Boolean(method.active ?? method.isActive ?? (method.status ? method.status === 'active' : true));
  const newAccount: PaymentAccount = {
    ...cleanData,
    id,
    active: enabledFlag,
    isActive: enabledFlag,
    status: enabledFlag ? 'active' : 'disabled',
    createdAt: new Date().toISOString(),
  };

  await setDoc(doc(db, 'paymentMethods', id), newAccount);
  await cloudBumpAppConfigVersion({ updatedSection: 'payment_methods' }).catch(() => {});
  return newAccount;
}

export async function cloudUpdatePaymentMethod(
  id: string,
  updates: Partial<PaymentAccount>
): Promise<void> {
  const ref = doc(db, 'paymentMethods', id);
  const cleanUpdates: any = {};
  for (const [key, value] of Object.entries(updates)) {
    if (value !== undefined) {
      cleanUpdates[key] = value;
    }
  }
  const hasActiveFlag =
    typeof updates.active === 'boolean' ||
    typeof updates.isActive === 'boolean' ||
    typeof updates.status === 'string';
  if (hasActiveFlag) {
    const enabledFlag =
      typeof updates.active === 'boolean'
        ? updates.active
        : typeof updates.isActive === 'boolean'
        ? updates.isActive
        : updates.status === 'active';
    cleanUpdates.active = enabledFlag;
    cleanUpdates.isActive = enabledFlag;
    cleanUpdates.status = enabledFlag ? 'active' : 'disabled';
  }
  await updateDoc(ref, cleanUpdates);
  await cloudBumpAppConfigVersion({ updatedSection: 'payment_methods' }).catch(() => {});
}

export async function cloudDeletePaymentMethod(id: string): Promise<void> {
  const ref = doc(db, 'paymentMethods', id);
  await deleteDoc(ref);
  await cloudBumpAppConfigVersion({ updatedSection: 'payment_methods' }).catch(() => {});
}

export function subscribeToPaymentSettings(callback: (settings: PaymentSettings) => void): Unsubscribe {
  const settingsRef = doc(db, 'paymentSettings', 'global');
  return onSnapshot(
    settingsRef,
    (snapshot) => {
      if (snapshot.exists()) {
        callback(snapshot.data() as PaymentSettings);
      } else {
        callback({
          customGreeting: 'Thanks for trusting us! We look forward to serving your flock.',
          customGreetingUr: 'ہم پر اعتماد کرنے کا شکریہ! ہم آپ کے فلاک کی دیکھ بھال کے منتظر ہیں۔',
        });
      }
    },
    (err) => {
      console.warn('subscribeToPaymentSettings error:', err);
      callback({
        customGreeting: 'Thanks for trusting us! We look forward to serving your flock.',
        customGreetingUr: 'ہم پر اعتماد کرنے کا شکریہ! ہم آپ کے فلاک کی دیکھ بھال کے منتظر ہیں۔',
      });
    }
  );
}

export async function cloudUpdatePaymentSettings(updates: Partial<PaymentSettings>): Promise<void> {
  const settingsRef = doc(db, 'paymentSettings', 'global');
  await setDoc(settingsRef, { ...updates, updatedAt: new Date().toISOString() }, { merge: true });
  await cloudBumpAppConfigVersion({ updatedSection: 'payment_settings' }).catch(() => {});
}

export function subscribeToFarmProfile(callback: (profile: FarmProfileSettings) => void): Unsubscribe {
  const profileDocRef = doc(db, 'settings', 'farm_profile');
  return onSnapshot(
    profileDocRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as FarmProfileSettings;
        callback({
          ...DEFAULT_FARM_PROFILE,
          ...data,
        });
      } else {
        const localName = localStorage.getItem('adminFarmName') || DEFAULT_FARM_PROFILE.farmName;
        const localBio = localStorage.getItem('adminBio') || DEFAULT_FARM_PROFILE.farmBio;
        const localLocation = localStorage.getItem('adminLocation') !== null ? (localStorage.getItem('adminLocation') || '') : DEFAULT_FARM_PROFILE.location;
        const localHelpline = localStorage.getItem('adminHelpline') || DEFAULT_FARM_PROFILE.helpline;
        const localAvatar = localStorage.getItem('adminAvatar') || DEFAULT_FARM_PROFILE.avatar;
        const localCover = localStorage.getItem('adminCover') || DEFAULT_FARM_PROFILE.coverUrl;
        callback({
          farmName: localName,
          farmBio: localBio,
          location: localLocation,
          helpline: localHelpline,
          avatar: localAvatar,
          coverUrl: localCover,
          updatedAt: new Date().toISOString(),
        });
      }
    },
    (err) => {
      console.warn('subscribeToFarmProfile fallback:', err);
      callback(DEFAULT_FARM_PROFILE);
    }
  );
}

export async function cloudSaveFarmProfile(profile: FarmProfileSettings): Promise<void> {
  const profileDocRef = doc(db, 'settings', 'farm_profile');
  const sanitized = JSON.parse(JSON.stringify(profile));
  await setDoc(profileDocRef, sanitized, { merge: true });
  await cloudBumpAppConfigVersion({ updatedSection: 'farm_profile' }).catch(() => {});
  try {
    localStorage.setItem('adminFarmName', profile.farmName);
    localStorage.setItem('adminBio', profile.farmBio);
    localStorage.setItem('adminLocation', profile.location);
    localStorage.setItem('adminHelpline', profile.helpline);
    localStorage.setItem('adminAvatar', profile.avatar);
    if (profile.coverUrl) localStorage.setItem('adminCover', profile.coverUrl);
  } catch {
    // ignore
  }
}

// ---------------- CLOUD SAVING (ORDERS / PACKAGES) ----------------

/**
 * Pushes checkout deposit order directly to Firebase database
 */
export async function cloudSubmitOrder(
  user: UserAccount,
  orderData: {
    packageId: string;
    hensCount: number;
    amount: number;
    senderEasypaisaNumber?: string;
    senderEasypaisaTitle?: string;
    tid: string; // Transaction Hash / TxID
    paymentMethodId?: string;
    paymentMethodTitle?: string;
    proofSlipUrl?: string; // Server URL (/uploads/slips/...) or size-capped compressed JPEG data URL
    proofSlipSizeBytes?: number;
  }
): Promise<HenOrder> {
  if (isUserLocked(user)) {
    throw new Error('Your account is currently suspended or banned. Purchasing packages is disabled.');
  }

  const hensCount = Math.floor(Number(orderData.hensCount) || 0);
  const amount = Math.round(Number(orderData.amount) || 0);
  const cleanTid = (orderData.tid || '').trim();

  // Validate package quantity, exact price, TrxID, and slip payload bounds for ALL package sizes (1 hen to 100+ hens)
  const validation = validateOrderSubmissionPayload({
    hensCount,
    amount,
    tid: cleanTid,
    proofSlipUrl: orderData.proofSlipUrl,
  });
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid package order details.');
  }

  const lowerTid = normalizeTrxId(cleanTid);
  const deterministicOrderId = buildUniqueOrderTrxDocId(lowerTid);
  const deterministicMedId = buildUniqueMedicalTrxDocId(lowerTid);

  // Targeted O(1) duplicate TID pre-checks against legacy non-deterministic docs (zero full-collection scans)
  const [dupNormSnap, dupExactSnap, dupMedNormSnap, dupMedExactSnap] = await Promise.all([
    getDocs(query(collection(db, 'orders'), where('tidNormalized', '==', lowerTid), limit(1))),
    getDocs(query(collection(db, 'orders'), where('tid', '==', cleanTid), limit(1))),
    getDocs(query(collection(db, 'medicalPayments'), where('tidNormalized', '==', lowerTid), limit(1))),
    getDocs(query(collection(db, 'medicalPayments'), where('tid', '==', cleanTid), limit(1))),
  ]);

  if (!dupNormSnap.empty || !dupExactSnap.empty) {
    throw new Error(
      'This Transaction ID (TxID) has already been processed or submitted. Each transaction ID can only be used once.'
    );
  }

  if (!dupMedNormSnap.empty || !dupMedExactSnap.empty) {
    throw new Error('This Transaction ID (TxID) has already been submitted for a medical fee payment.');
  }

  const newOrder: HenOrder = {
    id: deterministicOrderId,
    userId: user.id,
    userName: user.fullName || 'Investor',
    userEmail: user.email || '',
    userPhone: user.phone || '',
    packageId: orderData.packageId || `partner-flock-${hensCount}-hens`,
    hensCount,
    amount,
    senderEasypaisaNumber: (orderData.senderEasypaisaNumber || user.phone || '').trim(),
    senderEasypaisaTitle: (orderData.senderEasypaisaTitle || user.fullName || '').trim(),
    tid: cleanTid,
    tidNormalized: lowerTid,
    status: 'pending',
    submittedAt: new Date().toISOString(),
    paymentMethodId: orderData.paymentMethodId || '',
    paymentMethodTitle: orderData.paymentMethodTitle || '',
    proofSlipUrl: (orderData.proofSlipUrl || '').trim(),
    proofSlipSizeBytes: orderData.proofSlipSizeBytes || validation.proofSlipBytes,
  };

  // Strip any undefined fields so Firestore never rejects optional keys
  const sanitizedOrder = sanitizeFirestorePayload(newOrder);
  const payloadBytes = estimateUtf8ByteLength(JSON.stringify(sanitizedOrder));
  if (payloadBytes > MAX_ORDER_DOC_BYTES) {
    throw new Error(
      'Payment slip payload exceeds database document size limit. Please upload a smaller or cropped screenshot.'
    );
  }

  // Atomic Firestore transaction on deterministic Trx ID document:
  // Even under slow internet or simultaneous double submissions, ONLY ONE order can ever be created
  // for this normalized Trx ID, and it can never be submitted or accepted again.
  const orderRef = doc(db, 'orders', deterministicOrderId);
  const medLockRef = doc(db, 'medicalPayments', deterministicMedId);

  try {
    await runTransaction(db, async (tx) => {
      const [existingOrderSnap, existingMedSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(medLockRef),
      ]);

      if (existingOrderSnap.exists()) {
        throw new Error(
          'This Transaction ID (TxID) has already been processed or submitted. Each transaction ID can only be used once.'
        );
      }

      if (existingMedSnap.exists()) {
        throw new Error('This Transaction ID (TxID) has already been submitted for a medical fee payment.');
      }

      tx.set(orderRef, sanitizedOrder);
    });
  } catch (err: any) {
    console.error('Firestore cloudSubmitOrder transaction failed:', err);
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota limit exceeded')) {
      throw new Error(
        'Database daily quota limit reached. Please retry shortly or contact Farm Support with your TrxID.'
      );
    }
    throw new Error(
      err?.message?.includes('longer than') || err?.code === 'invalid-argument'
        ? 'Payment slip image was too large for database storage. Please upload a clearer or cropped screenshot.'
        : err?.message || 'Failed to save package order to server. Please check your connection and try again.'
    );
  }

  return newOrder;
}

export interface OrderApprovalSummary {
  orderId: string;
  assignedShedId: string;
  hensCount: number;
  amount: number;
  updatedUser?: UserAccount;
}

/**
 * Optimized Admin Order Approval:
 * Reads and updates ONLY the specific order, buyer user, and assigned shed records needed
 * (plus incremental stats/dailyProduction) without scanning the full `users` or `orders` collections.
 */
export async function cloudApproveOrder(
  orderOrId: string | HenOrder,
  adminNote?: string
): Promise<OrderApprovalSummary> {
  const orderId = typeof orderOrId === 'string' ? orderOrId : orderOrId.id;
  if (!orderId) {
    throw new Error('Invalid order ID.');
  }

  // 1. Pre-check duplicate approved Trx ID across legacy orders (bounded limit 1)
  const orderRef = doc(db, 'orders', orderId);
  const preOrderSnap = await getDoc(orderRef);
  if (!preOrderSnap.exists()) {
    throw new Error('Order not found in database.');
  }
  const preOrder = preOrderSnap.data() as HenOrder;
  if (preOrder.status !== 'pending') {
    throw new Error(`This order is already ${preOrder.status}.`);
  }

  const cleanTid = (preOrder.tid || '').trim();
  const normalizedTid = normalizeTrxId(cleanTid);
  if (cleanTid) {
    const [approvedExactSnap, approvedNormSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'orders'),
          where('tid', '==', cleanTid),
          where('status', '==', 'approved'),
          limit(1)
        )
      ),
      getDocs(
        query(
          collection(db, 'orders'),
          where('tidNormalized', '==', normalizedTid),
          where('status', '==', 'approved'),
          limit(1)
        )
      ),
    ]);
    if (!approvedExactSnap.empty || !approvedNormSnap.empty) {
      throw new Error(
        `Transaction ID "${cleanTid}" has already been approved for another package. Double approval blocked.`
      );
    }
  }

  // 2. Atomic Firestore Transaction: re-verify pending status, read ONLY buyer user & 5 fixed shed docs,
  //    and commit order + buyer + assigned shed + global stats in one atomic unit so double-clicking Approve
  //    can NEVER approve or credit the same order twice.
  let currentOrder: HenOrder = preOrder;
  let assignedShedId = 'Shed-101';
  let inviterReferralCode: string | undefined;
  let updatedBuyerUser: UserAccount | undefined;

  await runTransaction(db, async (tx) => {
    const freshOrderSnap = await tx.get(orderRef);
    if (!freshOrderSnap.exists()) {
      throw new Error('Order not found in database.');
    }
    currentOrder = freshOrderSnap.data() as HenOrder;
    if (currentOrder.status !== 'pending') {
      throw new Error(`This order is already ${currentOrder.status}.`);
    }

    const userRef = doc(db, 'users', currentOrder.userId);
    const [userSnap, ...shedDocSnaps] = await Promise.all([
      tx.get(userRef),
      ...INITIAL_SHEDS.map((s) => tx.get(doc(db, 'sheds', s.id))),
    ]);

    const rawSheds: FarmShed[] = [];
    shedDocSnaps.forEach((snap) => {
      if (snap.exists()) {
        rawSheds.push(snap.data() as FarmShed);
      }
    });
    const currentSheds = mergeAllSheds(rawSheds);

    const now = new Date();
    const nowIso = now.toISOString();

    assignedShedId = assignAvailableShed(currentSheds, currentOrder.hensCount);

    const { updatedShed, updatedGlobalStats } = computeIncrementalShedAndGlobalStats(
      currentSheds,
      assignedShedId,
      currentOrder.hensCount,
      nowIso
    );

    const newPkg: PurchasedPackage = {
      id: 'PKG-' + Date.now(),
      packageId: currentOrder.packageId,
      hens: currentOrder.hensCount,
      purchasePrice: currentOrder.amount,
      purchasedAt: currentOrder.submittedAt,
      approvedAt: nowIso,
      activatedAt: nowIso,
      tid: currentOrder.tid,
      active: true,
      shedId: assignedShedId,
    };

    tx.update(orderRef, {
      status: 'approved',
      reviewedAt: nowIso,
      adminNote: adminNote || 'Verified and approved on cloud',
      shedId: assignedShedId,
    });

    if (userSnap.exists()) {
      const currentBuyer = userSnap.data() as UserAccount;
      const currentHens = Number(currentBuyer.activeHens) || 0;
      const existingPackages = Array.isArray(currentBuyer.packages) ? currentBuyer.packages : [];
      const nextPackages = [...existingPackages, newPkg];
      const nextHens =
        existingPackages.length === 0 && currentHens > 0
          ? currentHens + currentOrder.hensCount
          : calculateActiveHens(nextPackages, now);
      inviterReferralCode = currentBuyer.referredBy;
      updatedBuyerUser = {
        ...currentBuyer,
        activeHens: nextHens,
        packages: nextPackages,
      };

      tx.update(userRef, {
        activeHens: nextHens,
        packages: nextPackages,
      });
    }

    tx.set(
      doc(db, 'sheds', assignedShedId),
      sanitizeFirestorePayload(updatedShed),
      { merge: true }
    );

    tx.set(
      doc(db, 'stats', 'dailyProduction'),
      sanitizeFirestorePayload(updatedGlobalStats),
      { merge: true }
    );
  });

  // 4. Direct Referral Commission (10% base, or 15% when Target C/D unlocked) & Milestone Target Bonus:
  //    Only executes when buyer was referred, using scoped equality queries (no full collection scan).
  if (inviterReferralCode && inviterReferralCode.trim()) {
    try {
      const cleanRefCode = inviterReferralCode.trim();
      const usersRef = collection(db, 'users');
      const inviterSnap = await getDocs(
        query(usersRef, where('referralCode', '==', cleanRefCode), limit(1))
      );

      if (!inviterSnap.empty) {
        const inviterDoc = inviterSnap.docs[0];
        const inviterRef = doc(db, 'users', inviterDoc.id);
        const inviterData = inviterDoc.data() as UserAccount;

        // 4A. Staff Invite Commission Wallet (30% of qualifying invited purchase, strictly separated from investor wallets & SOS Bonus Wallet)
        if (inviterData.role === 'staff') {
          if (isStaffAccountActive(inviterData)) {
            const staffRatePct = Number(
              inviterData.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT
            );
            const staffCommission = calculateStaffInviteCommission(
              currentOrder.amount,
              staffRatePct
            );
            if (staffCommission > 0) {
              await updateDoc(inviterRef, {
                staffInviteWalletBalance: increment(staffCommission),
              });
              const staffAlertId = `ALT-STF-INV-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
              await setDoc(doc(db, 'alerts', staffAlertId), {
                id: staffAlertId,
                userId: inviterDoc.id,
                shedId: 'Staff Invite Program',
                type: 'admin_message',
                titleEn: `Staff Invite Commission (+Rs. ${staffCommission.toLocaleString()})`,
                titleUr: `اسٹاف انوائٹ کمیشن (+${staffCommission.toLocaleString()} روپے)`,
                messageEn: `You earned ${staffRatePct}% invite commission (Rs. ${staffCommission.toLocaleString()}) in your Invite Commission Wallet from ${currentOrder.userName}'s approved Rs. ${currentOrder.amount.toLocaleString()} purchase.`,
                messageUr: `آپ کے مدعو کردہ صارف ${currentOrder.userName} کے ${currentOrder.amount.toLocaleString()} روپے کے منظور شدہ آرڈر پر ${staffRatePct}% کمیشن (${staffCommission.toLocaleString()} روپے) آپ کے انوائٹ کمیشن والٹ میں جمع کر دیا گیا ہے۔`,
                senderHeader: 'From: Pak Hen Farm',
                createdAt: new Date().toISOString(),
                read: false,
              });
            }
          }
        } else {
          // 4B. Active Agency Member (30% Invite Commission -> separate Agency Commission Wallet + 7-day weekly maintenance tracking)
          const agencyNowMs = Date.now();
          const agencyNowIso = new Date(agencyNowMs).toISOString();
          const agencyPurchase = applyInvitedPurchaseToAgencyCycle(
            inviterData,
            currentOrder.amount,
            agencyNowMs
          );

          if (agencyPurchase.isActiveAgency) {
            const agencyCommission = agencyPurchase.commissionPkr;
            const agencyUpdatePayload: Record<string, unknown> = {
              agencyCycleStartedAt: agencyPurchase.nextCycleStartedAt,
              agencyCycleEndsAt: agencyPurchase.nextCycleEndsAt,
              agencyCycleQualifyingPurchasesCount: agencyPurchase.nextQualifyingCount ?? 0,
            };
            if (agencyCommission > 0) {
              agencyUpdatePayload.agencyWalletBalance = increment(agencyCommission);
            }
            if (agencyPurchase.qualifiesForWeeklyRule) {
              agencyUpdatePayload.agencyLastQualifyingPurchaseAt = agencyNowIso;
            }
            await updateDoc(inviterRef, sanitizeFirestorePayload(agencyUpdatePayload));

            if (agencyCommission > 0) {
              const commRecordId = `AGC-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
              const commissionRecord: AgencyCommissionRecord = {
                id: commRecordId,
                agencyOwnerId: inviterDoc.id,
                agencyOwnerName: inviterData.fullName || inviterData.email,
                agencyOwnerEmail: inviterData.email || '',
                buyerUserId: currentOrder.userId,
                buyerName: currentOrder.userName || currentOrder.userEmail,
                buyerEmail: currentOrder.userEmail || '',
                orderId: currentOrder.id,
                packageId: currentOrder.packageId,
                packageAmountPkr: currentOrder.amount,
                hensCount: currentOrder.hensCount,
                commissionRatePct: agencyPurchase.commissionRatePct,
                commissionAmountPkr: agencyCommission,
                qualifiesForWeeklyMaintenance: agencyPurchase.qualifiesForWeeklyRule,
                createdAt: agencyNowIso,
              };
              await setDoc(
                doc(db, 'agencyCommissions', commRecordId),
                sanitizeFirestorePayload(commissionRecord)
              );

              const agencyAlertId = `ALT-AGC-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
              await setDoc(doc(db, 'alerts', agencyAlertId), {
                id: agencyAlertId,
                userId: inviterDoc.id,
                shedId: 'My Agency Program',
                type: 'admin_message',
                titleEn: `Agency Commission (+Rs. ${agencyCommission.toLocaleString()})`,
                titleUr: `ایجنسی کمیشن (+${agencyCommission.toLocaleString()} روپے)`,
                messageEn: `You earned ${commissionRecord.commissionRatePct}% Agency commission (Rs. ${agencyCommission.toLocaleString()}) in your separate Agency Commission Wallet from ${currentOrder.userName}'s approved Rs. ${currentOrder.amount.toLocaleString()} package.${agencyPurchase.qualifiesForWeeklyRule ? ' Your 7-day weekly target (1+ purchase of Rs. 1,000+) is fulfilled for this week!' : ''}`,
                messageUr: `آپ کے مدعو کردہ صارف ${currentOrder.userName} کے ${currentOrder.amount.toLocaleString()} روپے کے منظور شدہ پیکج پر ${commissionRecord.commissionRatePct}% ایجنسی کمیشن (${agencyCommission.toLocaleString()} روپے) آپ کے علیحدہ ایجنسی کمیشن والٹ میں جمع کر دیا گیا ہے۔${agencyPurchase.qualifiesForWeeklyRule ? ' اس ہفتے کا لازمی 1 خریداری (1,000+ روپے) ہدف مکمل ہو گیا!' : ''}`,
                senderHeader: 'From: Pak Hen Farm',
                createdAt: agencyNowIso,
                read: false,
              });
            }
          } else {
            // If the agency's 7-day cycle lapsed with 0 qualifying purchases, persist expired status while strictly preserving earned Agency Wallet balance.
            if (agencyPurchase.didAutoExpire) {
              await updateDoc(inviterRef, {
                agencyStatus: 'expired',
                agencyExpiredAt: agencyNowIso,
              });
            }

            // 4C. Standard Investor Referral Commission (10% / 15%) & Milestone Bonus — preserved 100% untouched
            const prevClaimed = Array.isArray(inviterData.claimedMilestoneTargets)
              ? inviterData.claimedMilestoneTargets
              : [];

            const commissionRate = getReferralCommissionRateForPackage(
              currentOrder.amount,
              currentOrder.hensCount,
              prevClaimed
            );
            const commissionAmount = calculateReferralCommission(currentOrder.amount, commissionRate);

            const refsSnap = await getDocs(
              query(usersRef, where('referredBy', '==', cleanRefCode), limit(150))
            );
            const allReferrals: UserAccount[] = [];
            refsSnap.forEach((d) => {
              allReferrals.push(d.data() as UserAccount);
            });

            const milestoneEval = evaluateReferralMilestones(allReferrals, prevClaimed);
            const newTargetIds = milestoneEval.newlyUnlockedTargets.map((t) => t.id);
            const milestoneBonus = milestoneEval.pendingBonusTotal;
            const totalCredit = commissionAmount + milestoneBonus;

            if (totalCredit > 0 || newTargetIds.length > 0) {
              const stdUpdatePayload: Record<string, unknown> = {
                claimedMilestoneTargets: Array.from(new Set([...prevClaimed, ...newTargetIds])),
              };
              if (totalCredit > 0) {
                stdUpdatePayload.walletBalance = increment(totalCredit);
              }
              if (milestoneBonus > 0) {
                stdUpdatePayload.milestoneBonusesEarned = increment(milestoneBonus);
              }
              await updateDoc(inviterRef, stdUpdatePayload);
            }

            if (milestoneEval.newlyUnlockedTargets.length > 0) {
              const unlockedNames = milestoneEval.newlyUnlockedTargets
                .map((t) => t.titleEn)
                .join(', ');
              const alertId = `ALT-MS-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
              await setDoc(doc(db, 'alerts', alertId), {
                id: alertId,
                userId: inviterDoc.id,
                shedId: 'Referral Program',
                type: 'admin_message',
                titleEn: `Milestone Target Unlocked (+Rs. ${milestoneBonus.toLocaleString()})`,
                titleUr: `ریفرل ہدف مکمل (+${milestoneBonus.toLocaleString()} روپے بونس)`,
                messageEn: `Congratulations! You achieved ${unlockedNames}. An extra Rs. ${milestoneBonus.toLocaleString()} milestone reward has been credited directly to your wallet.`,
                messageUr: `مبارک ہو! آپ نے ریفرل ہدف مکمل کر لیا ہے اور ${milestoneBonus.toLocaleString()} روپے اضافی بونس آپ کے والٹ میں شامل کر دیا گیا ہے۔`,
                senderHeader: 'From: Pak Hen Farm',
                createdAt: new Date().toISOString(),
                read: false,
              });
            }
          }
        }
      }
    } catch (commErr) {
      console.error('Failed to credit referral commission/milestone bonus:', commErr);
    }
  }

  return {
    orderId,
    assignedShedId,
    hensCount: currentOrder.hensCount,
    amount: currentOrder.amount,
    updatedUser: updatedBuyerUser,
  };
}

/**
 * Safely claims any reached-but-unclaimed Milestone Target bonuses (Target A/B/C/D)
 * inside a Firestore transaction to prevent double-crediting.
 */
export async function cloudClaimReferralMilestone(
  userId: string,
  targetId?: string
): Promise<{ updatedUser: UserAccount; creditedAmount: number; claimedIds: string[] }> {
  const userRef = doc(db, 'users', userId);
  const userSnapInitial = await getDoc(userRef);
  if (!userSnapInitial.exists()) {
    throw new Error('User account not found.');
  }
  const userInitial = userSnapInitial.data() as UserAccount;

  const usersRef = collection(db, 'users');
  const refsQuery = query(usersRef, where('referredBy', '==', userInitial.referralCode), limit(150));
  const refsSnap = await getDocs(refsQuery);
  const allReferrals: UserAccount[] = [];
  refsSnap.forEach((d) => allReferrals.push(d.data() as UserAccount));

  let creditedAmount = 0;
  let claimedIds: string[] = [];

  const updatedUser = await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) throw new Error('User account not found.');
    const freshUser = snap.data() as UserAccount;
    const prevClaimed = Array.isArray(freshUser.claimedMilestoneTargets)
      ? freshUser.claimedMilestoneTargets
      : [];

    const evalRes = evaluateReferralMilestones(allReferrals, prevClaimed);
    const eligibleTargets = targetId
      ? evalRes.newlyUnlockedTargets.filter((t) => t.id === targetId)
      : evalRes.newlyUnlockedTargets;

    if (eligibleTargets.length === 0) {
      creditedAmount = 0;
      claimedIds = [];
      return freshUser;
    }

    creditedAmount = eligibleTargets.reduce((sum, t) => sum + t.bonusAmountPkr, 0);
    claimedIds = eligibleTargets.map((t) => t.id);
    const nextClaimed = Array.from(new Set([...prevClaimed, ...claimedIds]));
    const nextBalance = (Number(freshUser.walletBalance) || 0) + creditedAmount;
    const nextBonusesEarned = (Number(freshUser.milestoneBonusesEarned) || 0) + creditedAmount;

    tx.update(userRef, {
      walletBalance: nextBalance,
      claimedMilestoneTargets: nextClaimed,
      milestoneBonusesEarned: nextBonusesEarned,
    });

    return {
      ...freshUser,
      walletBalance: nextBalance,
      claimedMilestoneTargets: nextClaimed,
      milestoneBonusesEarned: nextBonusesEarned,
    };
  });

  return { updatedUser, creditedAmount, claimedIds };
}

/**
 * Admin rejects order atomically in cloud (prevents double-processing or rejecting an approved order)
 */
export async function cloudRejectOrder(orderId: string, adminNote?: string): Promise<void> {
  const orderRef = doc(db, 'orders', orderId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) {
      throw new Error('Order not found in database.');
    }
    const orderData = snap.data() as HenOrder;
    if (orderData.status !== 'pending') {
      throw new Error(`This order is already ${orderData.status}.`);
    }
    tx.update(orderRef, {
      status: 'rejected',
      reviewedAt: new Date().toISOString(),
      adminNote: adminNote || 'Payment not verified',
    });
  });
}

// ---------------- CLOUD WITHDRAWALS ----------------

export async function cloudRequestWithdrawal(
  user: UserAccount,
  amount: number,
  easypaisaNumber: string,
  easypaisaTitle: string
): Promise<{ withdrawal: WithdrawalRequest; updatedUser: UserAccount }> {
  const cleanNum = easypaisaNumber.trim();
  const cleanTitle = easypaisaTitle.trim();
  const baseReceiverName = cleanTitle.replace(/\s*\([^)]*\)\s*$/, '').trim();

  const recipientCheck = validateWithdrawalRecipient(baseReceiverName, cleanNum, user.phone);
  if (!recipientCheck.valid) {
    throw new Error(recipientCheck.error || 'Invalid receiver name or account number.');
  }

  if (amount < 300) throw new Error('Minimum withdrawal is Rs. 300');
  if (amount > 30000) throw new Error('Maximum withdrawal is Rs. 30,000');

  // Check existing pending withdrawals so any unsettled pending request is respected
  const existingWithdrawalsSnap = await getDocs(
    query(collection(db, 'withdrawals'), where('userId', '==', user.id), limit(50))
  );
  const existingWithdrawals: WithdrawalRequest[] = [];
  existingWithdrawalsSnap.forEach((d) => existingWithdrawals.push(d.data() as WithdrawalRequest));

  const userRef = doc(db, 'users', user.id);
  const wId = 'WDR-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900);
  const wRef = doc(db, 'withdrawals', wId);
  const normalizedPayoutKey = normalizePayoutAccountKey(cleanNum);
  if (!normalizedPayoutKey || normalizedPayoutKey.length < 7) {
    throw new Error('Please enter a valid personal Bank / Wallet account number or IBAN.');
  }
  const lockRef = doc(db, 'payoutAccountLocks', normalizedPayoutKey);

  const nowStr = new Date().toISOString();

  let createdWithdrawal: WithdrawalRequest | null = null;
  let finalUpdatedUser: UserAccount | null = null;

  // Atomic transaction to ensure authoritative Firestore balance deduction
  // AND strict One User = One Personal Bank/Wallet Account enforcement
  await runTransaction(db, async (transaction) => {
    const [userDoc, lockDoc] = await Promise.all([
      transaction.get(userRef),
      transaction.get(lockRef),
    ]);
    if (!userDoc.exists()) {
      throw new Error('User account not found');
    }

    const userData = userDoc.data() as UserAccount;
    if (isUserLocked(userData)) {
      throw new Error(`Your account is ${userData.status || 'suspended'}. Withdrawals are locked. Please contact Admin.`);
    }

    const existingLockOwner = lockDoc.exists()
      ? String((lockDoc.data() as PayoutAccountLock).userId || '')
      : null;

    const bindingCheck = validatePersonalPayoutAccountBinding({
      userId: user.id,
      requestedAccountNumber: cleanNum,
      userLockedAccountKey: userData.lockedPayoutAccountKey,
      userLockedAccountNumber: userData.lockedPayoutAccountNumber,
      existingLockOwnerUserId: existingLockOwner,
    });
    if (!bindingCheck.valid) {
      throw new Error(bindingCheck.error || 'Personal payout account policy violation.');
    }

    const balanceStats = calculateVerifiedAvailableBalance(
      Number(userData.walletBalance) || 0,
      existingWithdrawals
    );
    const amountCheck = validateWithdrawal(amount, balanceStats.availableBalance);
    if (!amountCheck.isValid) {
      throw new Error(
        amountCheck.error || `Insufficient wallet balance. Available: Rs. ${balanceStats.availableBalance}`
      );
    }

    const currentBalance = Number(userData.walletBalance) || 0;
    // Immediately deduct the exact requested amount from active wallet balance
    const newBalance = deductWithdrawalBalance(currentBalance, amount);

    // Bind personal payout account on first verified withdrawal (additive fields only; never alters existing history/packages)
    const userUpdatePayload: Record<string, any> = {
      walletBalance: newBalance,
    };
    if (!userData.lockedPayoutAccountKey) {
      userUpdatePayload.lockedPayoutAccountKey = bindingCheck.normalizedKey;
      userUpdatePayload.lockedPayoutAccountNumber = cleanNum;
      userUpdatePayload.lockedPayoutAccountTitle = baseReceiverName || cleanTitle;
      userUpdatePayload.lockedPayoutGateway = userData.paymentGateway || 'Easypaisa';
      userUpdatePayload.lockedPayoutBankName = userData.paymentBankName || '';
      userUpdatePayload.lockedPayoutAccountSetAt = nowStr;
    }

    transaction.update(userRef, userUpdatePayload);

    if (!lockDoc.exists()) {
      const lockPayload: PayoutAccountLock = {
        accountKey: bindingCheck.normalizedKey,
        userId: user.id,
        userEmail: userData.email || user.email,
        userName: userData.fullName || user.fullName,
        accountNumberDisplay: cleanNum,
        accountTitle: baseReceiverName || cleanTitle,
        gateway: userData.paymentGateway || 'Easypaisa',
        bankName: userData.paymentBankName || undefined,
        lockedAt: nowStr,
      };
      transaction.set(lockRef, sanitizeFirestorePayload(lockPayload));
    }

    const withdrawal: WithdrawalRequest = {
      id: wId,
      userId: user.id,
      userName: userData.fullName || user.fullName,
      userEmail: userData.email || user.email,
      amount: amount,
      eggsEquivalent: Math.floor(amount / EGG_PRICE_PKR),
      easypaisaNumber: cleanNum,
      easypaisaTitle: cleanTitle,
      status: 'pending',
      requestedAt: nowStr,
      deductedFromWallet: true,
    };

    transaction.set(wRef, withdrawal);

    // Persist real-time Admin Alert for new withdrawal request
    const adminAlert = buildAdminAlertFromWithdrawalSubmission(
      withdrawal,
      userData,
      new Date(nowStr)
    );
    transaction.set(
      doc(db, 'adminAlerts', adminAlert.id),
      sanitizeFirestorePayload(adminAlert)
    );

    createdWithdrawal = withdrawal;
    finalUpdatedUser = {
      ...userData,
      ...userUpdatePayload,
      walletBalance: newBalance,
    };
  });

  if (!createdWithdrawal || !finalUpdatedUser) {
    throw new Error('Failed to process withdrawal transaction');
  }

  return { withdrawal: createdWithdrawal, updatedUser: finalUpdatedUser };
}

/**
 * If Admin 'Approves/Marks Paid', do nothing to the user's balance
 * (since it was already deducted upon request).
 */
export async function cloudMarkWithdrawalPaid(id: string, adminNote?: string): Promise<void> {
  const wRef = doc(db, 'withdrawals', id);

  await runTransaction(db, async (transaction) => {
    const wDoc = await transaction.get(wRef);
    if (!wDoc.exists()) throw new Error('Withdrawal not found');
    const wData = wDoc.data() as WithdrawalRequest;

    if (wData.status !== 'pending') {
      throw new Error(`Withdrawal is already ${wData.status}`);
    }

    const currentNote = adminNote || (wData.payoutMethod ? `Paid via ${wData.payoutMethod}` : 'Paid via Easypaisa');

    // Do nothing to the user's balance since it was already deducted
    transaction.update(wRef, {
      status: 'paid',
      processedAt: new Date().toISOString(),
      adminNote: currentNote,
    });
  });
}

/**
 * Atomic Staff Combined Wallet Withdrawal (Invite Commission Wallet + SOS Bonus Wallet):
 * - Validates against live combined balance (Invite + SOS) inside Firestore transaction
 * - Deducts cleanly across staffSosWalletBalance and staffInviteWalletBalance without touching investor walletBalance
 * - Records WithdrawalRequest with status 'pending' and exact split metadata for safe review/refund
 */
export async function cloudRequestStaffWithdrawal(
  staffUser: UserAccount,
  params: {
    amount: number;
    payoutMethod: StaffPayoutMethod;
    accountNumber: string;
    accountTitle: string;
  }
): Promise<{ withdrawal: WithdrawalRequest; updatedUser: UserAccount }> {
  const nowMs = Date.now();
  const dateWindow = getStaffWithdrawalDateWindow(nowMs);
  if (!dateWindow.isOpen) {
    throw new Error(
      `${STAFF_WITHDRAWAL_WINDOW_LOCKED_EN} Next eligible date: ${dateWindow.nextEligibleDateLabelEn}.`
    );
  }

  const userRef = doc(db, 'users', staffUser.id);
  const wId =
    'SWDR-' +
    nowMs.toString(36).toUpperCase() +
    '-' +
    Math.floor(100 + Math.random() * 900);
  const wRef = doc(db, 'withdrawals', wId);
  const nowStr = new Date(nowMs).toISOString();

  let createdWithdrawal: WithdrawalRequest | null = null;
  let finalUpdatedUser: UserAccount | null = null;

  await runTransaction(db, async (transaction) => {
    const userDoc = await transaction.get(userRef);
    if (!userDoc.exists()) {
      throw new Error('Staff account not found.');
    }

    const liveStaff = userDoc.data() as UserAccount;
    const plan = evaluateStaffWithdrawalRequest({
      staffUser: liveStaff,
      amount: params.amount,
      payoutMethod: params.payoutMethod,
      accountNumber: params.accountNumber,
      accountTitle: params.accountTitle,
      nowMs,
    });

    if (!plan.valid) {
      throw new Error(plan.errorEn || 'Invalid staff withdrawal request.');
    }

    transaction.update(userRef, {
      staffSosWalletBalance: plan.nextSosWalletBalance,
      staffInviteWalletBalance: plan.nextInviteWalletBalance,
    });

    const withdrawal: WithdrawalRequest = {
      id: wId,
      userId: liveStaff.id,
      userName: liveStaff.fullName || liveStaff.email,
      userEmail: liveStaff.email || '',
      amount: plan.amount,
      eggsEquivalent: 0,
      easypaisaNumber: plan.cleanAccountNumber,
      easypaisaTitle: plan.cleanAccountTitle,
      status: 'pending',
      requestedAt: nowStr,
      deductedFromWallet: true,
      walletType: 'staff_combined',
      payoutMethod: plan.payoutMethod,
      deductedFromInviteWallet: plan.deductedFromInviteWallet,
      deductedFromSosWallet: plan.deductedFromSosWallet,
    };

    transaction.set(wRef, sanitizeFirestorePayload(withdrawal));

    const adminAlert = buildAdminAlertFromWithdrawalSubmission(
      withdrawal,
      liveStaff,
      new Date(nowStr)
    );
    transaction.set(
      doc(db, 'adminAlerts', adminAlert.id),
      sanitizeFirestorePayload(adminAlert)
    );

    createdWithdrawal = withdrawal;
    finalUpdatedUser = {
      ...liveStaff,
      staffSosWalletBalance: plan.nextSosWalletBalance,
      staffInviteWalletBalance: plan.nextInviteWalletBalance,
    };
  });

  if (!createdWithdrawal || !finalUpdatedUser) {
    throw new Error('Failed to process staff withdrawal request.');
  }

  return { withdrawal: createdWithdrawal, updatedUser: finalUpdatedUser };
}

/**
 * If Admin 'Rejects' the request, accurately REFUND (Add back) EXACTLY the requested amount
 * to the user's wallet balance (or back into Staff Invite + SOS wallets for staff_combined payouts).
 * Ensure the math strictly prevents double-adding.
 */
export async function cloudRejectWithdrawal(wId: string, reason: string): Promise<void> {
  const wRef = doc(db, 'withdrawals', wId);

  await runTransaction(db, async (transaction) => {
    const wDoc = await transaction.get(wRef);
    if (!wDoc.exists()) throw new Error('Withdrawal not found');
    const wData = wDoc.data() as WithdrawalRequest;

    // Strict idempotency: only pending requests can be rejected and refunded
    if (wData.status !== 'pending') {
      throw new Error(`Withdrawal is already ${wData.status}. Cannot refund again.`);
    }

    const userRef = doc(db, 'users', wData.userId);
    const userDoc = await transaction.get(userRef);

    if (userDoc.exists()) {
      const userData = userDoc.data() as UserAccount;
      if (wData.walletType === 'staff_combined' || userData.role === 'staff') {
        const refunded = computeStaffWithdrawalRefundBalances({
          currentInviteWalletBalance: Number(userData.staffInviteWalletBalance) || 0,
          currentSosWalletBalance: Number(userData.staffSosWalletBalance) || 0,
          withdrawalAmount: Number(wData.amount) || 0,
          deductedFromInviteWallet: wData.deductedFromInviteWallet,
          deductedFromSosWallet: wData.deductedFromSosWallet,
        });
        transaction.update(userRef, {
          staffInviteWalletBalance: refunded.inviteWalletBalance,
          staffSosWalletBalance: refunded.sosWalletBalance,
        });
      } else {
        const currentBalance = Number(userData.walletBalance) || 0;
        // Accurately refund EXACTLY the requested amount (strictly prevents double-adding)
        const newBalance = refundWithdrawalBalance(currentBalance, wData.amount);

        transaction.update(userRef, {
          walletBalance: newBalance,
        });
      }
    }

    // Mark as rejected inside the same atomic transaction
    transaction.update(wRef, {
      status: 'rejected',
      processedAt: new Date().toISOString(),
      adminNote: reason || 'Rejected by Admin',
    });
  });
}

// ---------------- CLOUD EGG COLLECTIONS ----------------

export async function cloudCollectEggs(user: UserAccount): Promise<{ record: EggCollectionRecord; updatedUser: UserAccount }> {
  // 1. Pre-check if user has any unpaid medical fees (bounded to 30 alerts)
  const alertsSnap = await getDocs(query(collection(db, 'alerts'), where('userId', '==', user.id), limit(30)));
  const userAlerts: UserAlert[] = [];
  alertsSnap.forEach((d) => userAlerts.push(d.data() as UserAlert));
  if (hasUnpaidMedicalFee(userAlerts)) {
    throw new Error('Daily profit is paused due to an unpaid medical fee. Please pay the Rs. 200 medical charges on your dashboard to resume.');
  }

  const now = new Date();
  const todayDateKey = buildDailyDateKey(now);
  const dailyLockDocId = buildDailyEggCollectDocId(user.id, todayDateKey);
  const userRef = doc(db, 'users', user.id);
  const dailyLockRef = doc(db, 'collections', dailyLockDocId);

  const latestFarmRecordRef = doc(db, 'dailyFarmRecords', 'latest');

  // 2. Atomic Firestore Transaction using deterministic daily document ID:
  //    `collections/eggCollect_${userId}_${dateKey}`
  //    Guarantees strictly once-per-day crediting even under slow internet, retries, or rapid clicks,
  //    and calculates the payout strictly from actual recorded farm performance (50/50 Mudarabah).
  const txResult = await runTransaction(db, async (tx) => {
    // All reads must execute before any writes inside a Firestore transaction
    const [userSnap, dailyLockSnap, latestFarmSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(dailyLockRef),
      tx.get(latestFarmRecordRef),
    ]);

    if (dailyLockSnap.exists()) {
      throw new Error('You have already collected your daily eggs for today. Please wait for the next 24-hour cycle.');
    }

    if (!userSnap.exists()) {
      throw new Error('User account not found.');
    }

    const currentUser = userSnap.data() as UserAccount;

    // Strict User Management Check: Banned/Suspended accounts cannot collect eggs
    if (isUserLocked(currentUser)) {
      throw new Error(`Your account is ${currentUser.status || 'suspended'}. Egg collection is locked. Please contact Admin.`);
    }

    // Ongoing Mudarabah active hens check (no 90-day expiry limit)
    const { updatedUser: userWithSyncedExpiry, hasExpiredChanges } = syncUserPackagesExpiry(currentUser, now);
    const exactActiveHens = Number(userWithSyncedExpiry.activeHens) || 0;
    if (exactActiveHens <= 0) {
      if (hasExpiredChanges) {
        tx.update(userRef, {
          activeHens: userWithSyncedExpiry.activeHens,
          packages: userWithSyncedExpiry.packages,
        });
      }
      throw new Error('No active hens found in your Mudarabah portfolio. Please activate a package to participate in actual farm performance.');
    }

    const earliestPkgStartIso = getEarliestActivePackageStartIso(userWithSyncedExpiry.packages || [], now);
    const eligibility = checkCollectionEligibility(
      exactActiveHens,
      currentUser.lastEggCollectionAt,
      now,
      earliestPkgStartIso
    );
    if (!eligibility.canCollect) {
      throw new Error('24 hours have not elapsed since your package activation or last collection.');
    }

    const cycleSplit = calculateCycleEligibleHens(
      userWithSyncedExpiry.packages || [],
      exactActiveHens,
      currentUser.lastEggCollectionAt,
      now
    );
    if (cycleSplit.eligibleHens <= 0) {
      throw new Error('Your active package must complete its first 24-hour cycle after activation before daily egg collection unlocks.');
    }

    // Strictly require actual recorded farm performance (NO fixed guaranteed Rs. 30/egg payout)
    const latestFarmRecord = latestFarmSnap.exists()
      ? (latestFarmSnap.data() as DailyFarmRecord)
      : null;
    if (!latestFarmRecord || !latestFarmRecord.id) {
      throw new Error(
        'Actual daily farm performance has not been recorded by Farm Admin yet. Under 50/50 Shariah Mudarabah rules, daily distributions reflect actual farm revenue and expenses (no fixed guaranteed payout).'
      );
    }

    const actualShare = calculateUserDailyCollectionFromFarmRecord(
      cycleSplit.eligibleHens,
      latestFarmRecord
    );
    const eggs = actualShare.eggsShare;
    const finalCreditPerDay = actualShare.finalWalletCreditPkr;
    const nowIso = now.toISOString();

    const record: EggCollectionRecord = {
      id: dailyLockDocId,
      userId: user.id,
      timestamp: nowIso,
      date: todayDateKey,
      hensCount: cycleSplit.eligibleHens,
      eggsCollected: eggs,
      cashEarned: finalCreditPerDay,
      crackedDeduction: 0,
      crackedEggsLost: 0,
      normalIncome: finalCreditPerDay,
      shedLossDeduction: actualShare.proportionalFarmLossPkr,
      finalCredit: finalCreditPerDay,
      dailyFarmRecordId: latestFarmRecord.id,
      dailyFarmRecordDate: latestFarmRecord.recordDate,
      farmOutcome: latestFarmRecord.outcome,
      farmGrossRevenuePkr: latestFarmRecord.grossRevenuePkr,
      farmTotalExpensesPkr: latestFarmRecord.totalExpensesPkr,
      farmNetProfitOrLossPkr: latestFarmRecord.netProfitOrLossPkr,
      farmEggMarketPricePkr: latestFarmRecord.eggMarketPricePkr,
      mudarabahInvestorPoolPkr: latestFarmRecord.investorPoolSharePkr,
      mudarabahMudaribSharePkr: latestFarmRecord.mudaribSharePkr,
      mudarabahBasis: 'actual_farm_record',
    };

    tx.set(doc(db, 'collections', dailyLockDocId), sanitizeFirestorePayload(record));

    // Preserve existing user wallet balance intact; strictly add actual profit share (>= 0)
    const newBalance = (Number(currentUser.walletBalance) || 0) + finalCreditPerDay;

    const userUpdatePayload: Record<string, any> = {
      walletBalance: newBalance,
      lastEggCollectionAt: nowIso,
    };
    if (hasExpiredChanges) {
      userUpdatePayload.activeHens = userWithSyncedExpiry.activeHens;
      userUpdatePayload.packages = userWithSyncedExpiry.packages;
    }

    tx.update(userRef, userUpdatePayload);

    const updatedUser: UserAccount = {
      ...userWithSyncedExpiry,
      walletBalance: newBalance,
      lastEggCollectionAt: nowIso,
    };

    return {
      record,
      updatedUser,
      missedDays: 1,
      totalProfit: finalCreditPerDay,
      records: [record],
    };
  });

  return txResult as any;
}

/**
 * Admin User Management: Ban, Suspend, or Restore user status.
 * Banned/Suspended users can log in and view the app, but 'Collect Eggs' and 'Withdraw' buttons are locked.
 */
export async function cloudSetUserStatus(
  adminUser: UserAccount,
  targetUserId: string,
  status: 'active' | 'suspended' | 'banned',
  reason?: string
): Promise<void> {
  if (adminUser.role !== 'admin') {
    throw new Error('Unauthorized: Only administrators can update user status.');
  }
  const userRef = doc(db, 'users', targetUserId);
  await setDoc(
    userRef,
    {
      status,
      statusReason: reason || '',
      statusUpdatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function cloudGetCollections(userId: string, limitCount = 60): Promise<EggCollectionRecord[]> {
  const colsRef = collection(db, 'collections');
  const q = query(colsRef, where('userId', '==', userId), limit(limitCount));
  const snap = await getDocs(q);
  const records: EggCollectionRecord[] = [];
  snap.forEach((d) => records.push(d.data() as EggCollectionRecord));
  records.sort((a, b) => {
    const dateDiff = resolveCollectionRecordDate(b).localeCompare(resolveCollectionRecordDate(a));
    if (dateDiff !== 0) return dateDiff;
    return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
  });
  return records;
}

// ---------------- CLOUD GLOBAL STATS ----------------

export async function cloudUpdateStats(stats: { totalCollected: number; cracked: number; netFresh: number }): Promise<GlobalFarmStats> {
  const statsRef = doc(db, 'stats', 'dailyProduction');
  const data: GlobalFarmStats = {
    ...stats,
    lastUpdated: new Date().toISOString(),
  };
  await setDoc(statsRef, data, { merge: true });
  return data;
}

/**
 * Aggregates live production, flock sizes (25,000 capacity), cracked eggs, net fresh eggs,
 * and mortality across ONLY the 5 fixed shed documents (Shed-101 to Shed-105) — 5 reads total,
 * zero full users-collection scan — and persists to stats/dailyProduction.
 */
export async function cloudSyncGlobalStatsFromSheds(): Promise<GlobalFarmStats> {
  const mergedSheds = await cloudGetSheds();
  const aggregated = aggregateGlobalStatsFromSheds(mergedSheds);
  await setDoc(doc(db, 'stats', 'dailyProduction'), aggregated, { merge: true });
  return aggregated;
}

// ---------------- CLOUD SUPPORT TICKETS ----------------

export async function cloudCreateTicket(
  user: UserAccount,
  subject: string,
  message: string
): Promise<SupportTicket> {
  const ticketId = 'SOS-' + Date.now().toString(36).toUpperCase();
  const nowIso = new Date().toISOString();
  const cleanSubject = subject.trim();
  const cleanMessage = message.trim();

  const initialMsg: SupportTicketMessage = {
    id: `MSG-${Date.now().toString(36).toUpperCase()}`,
    senderRole: 'user',
    senderId: user.id,
    senderName: user.fullName || user.email,
    text: cleanMessage,
    createdAt: nowIso,
  };

  const ticket: SupportTicket = {
    id: ticketId,
    userId: user.id,
    userEmail: user.email,
    userName: user.fullName,
    userPhone: user.phone,
    subject: cleanSubject,
    message: cleanMessage,
    status: 'open',
    broadcastPool: true,
    rewarded: false,
    sosBonusPaid: false,
    createdAt: nowIso,
    responseDeadlineAt: computeResponseDeadlineAt(nowIso),
    sla_breached: false,
    slaCleared: false,
    read: false,
    messages: [initialMsg],
    seenByStaff: false,
    lastActivityAt: nowIso,
  };

  await setDoc(doc(db, 'tickets', ticketId), sanitizeFirestorePayload(ticket));
  return ticket;
}

export async function cloudReplyTicket(ticketId: string, reply: string): Promise<void> {
  const tRef = doc(db, 'tickets', ticketId);
  const nowIso = new Date().toISOString();
  const cleanReply = reply.trim();

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(tRef);
    if (!snap.exists()) {
      throw new Error('Support ticket not found.');
    }
    const existing = snap.data() as SupportTicket;
    const prevMessages = normalizeTicketMessages(existing).map((m) =>
      m.senderRole === 'user' && !m.seenByStaffAt ? { ...m, seenByStaffAt: nowIso } : m
    );
    const adminMsg: SupportTicketMessage = {
      id: `MSG-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      senderRole: 'admin',
      senderId: 'ADMIN-MASTER',
      senderName: 'Farm Admin',
      text: cleanReply,
      createdAt: nowIso,
    };

    tx.update(tRef, sanitizeFirestorePayload({
      staffReply: cleanReply,
      repliedAt: nowIso,
      status: 'resolved',
      read: true,
      seenByStaff: true,
      seenByStaffAt: existing.seenByStaffAt || nowIso,
      seenByStaffName: existing.seenByStaffName || 'Farm Admin',
      lastActivityAt: nowIso,
      messages: [...prevMessages, adminMsg],
    }));
  });

  try {
    const raw = localStorage.getItem('adminSOSInbox');
    let sosList: any[] = raw ? JSON.parse(raw) : [];
    const idx = sosList.findIndex((item) => item.id === ticketId);
    if (idx >= 0) {
      sosList[idx].read = true;
    } else {
      sosList.push({ id: ticketId, read: true });
    }
    localStorage.setItem('adminSOSInbox', JSON.stringify(sosList));
  } catch (e) {}
}

export async function cloudToggleTicketRead(ticketId: string, read: boolean): Promise<void> {
  const tRef = doc(db, 'tickets', ticketId);
  try {
    await updateDoc(tRef, {
      read,
    });
  } catch (e) {
    console.warn('Could not update Firestore ticket read status:', e);
  }

  // Requirement 2: SOS Notification Read/Unread Toggle Logic with localStorage adminSOSInbox
  try {
    const raw = localStorage.getItem('adminSOSInbox');
    let sosList: any[] = raw ? JSON.parse(raw) : [];
    const idx = sosList.findIndex((item) => item.id === ticketId);
    if (idx >= 0) {
      sosList[idx].read = read;
    } else {
      sosList.push({ id: ticketId, read });
    }
    localStorage.setItem('adminSOSInbox', JSON.stringify(sosList));
  } catch (e) {}
}

// ---------------- LIVE SHED MANAGEMENT & USER ALERTS ----------------

export function subscribeToSheds(callback: (sheds: FarmShed[]) => void): Unsubscribe {
  const shedsRef = collection(db, 'sheds');
  // Lightweight listener with ZERO users-collection scan and ZERO write-back loop.
  return onSnapshot(
    shedsRef,
    (snap) => {
      try {
        const rawSheds: FarmShed[] = [];
        snap.forEach((d) => rawSheds.push(d.data() as FarmShed));
        callback(mergeAllSheds(rawSheds));
      } catch (err) {
        console.warn('subscribeToSheds merge warning:', err);
        callback(INITIAL_SHEDS);
      }
    },
    (err) => {
      console.warn('subscribeToSheds snapshot error, using fallback:', err);
      callback(INITIAL_SHEDS);
    }
  );
}

export function subscribeToUserAlerts(userId: string, callback: (alerts: UserAlert[]) => void): Unsubscribe {
  const alertsRef = collection(db, 'alerts');
  const q = query(alertsRef, where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const alerts: UserAlert[] = [];
      snap.forEach((d) => alerts.push(d.data() as UserAlert));
      alerts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(alerts);
    },
    (err) => {
      console.warn('subscribeToUserAlerts error:', err);
      callback([]);
    }
  );
}

export async function cloudMarkAlertsAsRead(userId: string, alertIds?: string[]): Promise<void> {
  try {
    const alertsRef = collection(db, 'alerts');
    const q = query(alertsRef, where('userId', '==', userId), limit(60));
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    let count = 0;
    snap.forEach((d) => {
      const alert = d.data() as UserAlert;
      if (!alert.read && (!alertIds || alertIds.length === 0 || alertIds.includes(alert.id))) {
        batch.update(d.ref, { read: true, readAt: new Date().toISOString() });
        count++;
      }
    });
    if (count > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('cloudMarkAlertsAsRead error:', err);
  }
}

export async function cloudApplyShedMortality(
  shedId: string,
  deaths: number,
  pricePerHen: number = HEN_REPLACEMENT_PRICE_PKR
): Promise<void> {
  if (deaths <= 0) throw new Error('Mortality count must be greater than 0');

  const shedRef = doc(db, 'sheds', shedId);
  const shedSnap = await getDoc(shedRef);
  let shedData: FarmShed;
  if (!shedSnap.exists()) {
    const defaultShed = INITIAL_SHEDS.find((s) => s.id === shedId) || INITIAL_SHEDS[0];
    await setDoc(shedRef, defaultShed);
    shedData = defaultShed;
  } else {
    shedData = shedSnap.data() as FarmShed;
  }

  const now = new Date();

  // 1. Fetch all users to calculate dynamic sum of 90-day-active hens in THIS shed strictly
  const usersSnap = await getDocs(collection(db, 'users'));
  const allUsers: UserAccount[] = [];
  usersSnap.forEach((d) => {
    const data = d.data() as UserAccount;
    allUsers.push({
      ...data,
      id: data?.id || d.id,
      packages: normalizePackagesList<PurchasedPackage>(data?.packages),
    });
  });

  const shedLiveHens = calculateShedDynamicSum(shedId, allUsers, now);
  const currentTotal = Math.max(shedLiveHens, shedData.totalHens || 0);
  if (currentTotal <= 0) {
    throw new Error(`Shed ${shedId} currently has 0 active hens.`);
  }

  // 2. Base value for 1 Hen: fixed constant Rs. 1000 (HEN_REPLACEMENT_PRICE_PKR) or Admin-specified
  const henPrice = Math.max(1, Number(pricePerHen) || HEN_REPLACEMENT_PRICE_PKR);

  // 3. Calculate Total Financial Loss: (Number of Dead Hens entered by Admin * Price per Hen)
  const totalFinancialLoss = deaths * henPrice;

  // 4. Calculate Loss Per Hen: (Total Financial Loss / Total Active Hens in THIS Shed)
  const lossPerHen = totalFinancialLoss / currentTotal;

  // 5. Batch-commit each investor's proportional loss strictly from their active hens in THIS shed
  let batch = writeBatch(db);
  let batchOps = 0;
  const commitBatchIfNeeded = async (force = false) => {
    if ((force && batchOps > 0) || batchOps >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      batchOps = 0;
    }
  };

  for (const userDoc of usersSnap.docs) {
    const rawUserData = userDoc.data() as UserAccount;
    const userData: UserAccount = {
      ...rawUserData,
      id: rawUserData?.id || userDoc.id,
      packages: normalizePackagesList<PurchasedPackage>(rawUserData?.packages),
    };
    const hensByShed = getUserActiveHensByShed(userData, now);
    const userHensInShed = hensByShed[shedId] || 0;

    if (userHensInShed > 0) {
      const userProportionalLoss = Math.round(userHensInShed * lossPerHen);

      if (userProportionalLoss > 0) {
        // Deduct proportional financial loss directly from wallet (allowing negative due balance).
        // CRITICAL MUDARABAH RULE: Do NOT deduct from user's Active Hens count.
        const currentBalance = Number(userData.walletBalance) || 0;
        const newWalletBalance = currentBalance - userProportionalLoss;

        batch.update(userDoc.ref, {
          walletBalance: newWalletBalance,
        });
        batchOps += 1;

        const alertId = 'ALERT-MORT-' + shedId + '-' + userData.id + '-' + Date.now();
        const alertDoc: UserAlert = {
          id: alertId,
          userId: userData.id,
          type: 'mortality',
          shedId: shedId,
          titleEn: 'Natural Flock Mortality Financial Loss',
          titleUr: 'قدرتی اموات مالی نقصان الرٹ',
          messageEn: `Alert: Natural mortality in ${shedId} (${deaths} hens across ${currentTotal.toLocaleString()} hens). Based on your ${userHensInShed.toLocaleString()} active hens in ${shedId}, a proportional financial loss of Rs. ${userProportionalLoss.toLocaleString()} has been deducted from your wallet balance.`,
          messageUr: `انتباہ: ${shedId} میں قدرتی شرح اموات (${deaths} مرغیاں)۔ ${shedId} میں آپ کی ${userHensInShed.toLocaleString()} فعال مرغیوں کے تناسب سے ${userProportionalLoss.toLocaleString()} روپے کا مالی نقصان آپ کے والٹ بیلنس سے منہا کر دیا گیا ہے۔`,
          title: 'Natural Flock Mortality Financial Loss',
          titleUrdu: 'قدرتی اموات مالی نقصان الرٹ',
          message: `Alert: Natural mortality in ${shedId}. A proportional financial loss of Rs. ${userProportionalLoss.toLocaleString()} has been deducted from your wallet balance to maintain Mudarabah partnership.`,
          messageUrdu: `انتباہ: ${shedId} میں قدرتی شرح اموات۔ مضاربہ شراکت داری کے تحت آپ کے والٹ بیلنس سے ${userProportionalLoss.toLocaleString()} روپے کا متناسب مالی نقصان منہا کر دیا گیا ہے۔`,
          financialLossDeducted: userProportionalLoss,
          amountDeducted: userProportionalLoss,
          percentageLoss: Math.round((deaths / currentTotal) * 1000) / 10,
          createdAt: now.toISOString(),
          read: false,
        };
        batch.set(doc(db, 'alerts', alertId), alertDoc);
        batchOps += 1;
        await commitBatchIfNeeded(false);
      }
    }
  }
  await commitBatchIfNeeded(true);

  // Update ONLY this shed doc: record daily and cumulative mortality count, keeping flock active
  await setDoc(
    shedRef,
    {
      ...shedData,
      totalHens: currentTotal,
      dailyMortalityCount: deaths,
      mortalityCount: (shedData.mortalityCount || 0) + deaths,
      lastUpdated: now.toISOString(),
    },
    { merge: true }
  );

  try {
    await cloudSyncGlobalStatsFromSheds();
  } catch (statsErr) {
    console.warn('Syncing global stats after mortality warning:', statsErr);
  }
}

/**
 * Updates daily egg collection and cracked/damaged eggs count for a single shed (Shed-101 to Shed-105)
 * independently (1 shed read, 0 users scan!), computes netFreshEggs and crackedEggRate,
 * and syncs Global Farm Production Stats across the 5 shed docs.
 */
export async function cloudUpdateShedDailyLog(
  shedId: string,
  log: { dailyEggCollection?: number; crackedEggsCount: number }
): Promise<FarmShed> {
  const shedRef = doc(db, 'sheds', shedId);
  const shedSnap = await getDoc(shedRef);
  let baseShed = INITIAL_SHEDS.find((s) => s.id === shedId) || { ...INITIAL_SHEDS[0], id: shedId };
  if (shedSnap.exists()) {
    baseShed = { ...baseShed, ...(shedSnap.data() as FarmShed) };
  }

  // Use the incrementally maintained active hen count on this shed doc (0 users-collection scans)
  const now = new Date();
  const shedHens = Math.max(0, Number(baseShed.totalHens) || 0);

  const cleanCracked = Math.max(0, Math.floor(Number(log.crackedEggsCount) || 0));
  const cleanDailyCollection =
    log.dailyEggCollection !== undefined && !isNaN(Number(log.dailyEggCollection))
      ? Math.max(0, Math.floor(Number(log.dailyEggCollection)))
      : typeof baseShed.dailyEggCollection === 'number'
      ? Math.max(0, baseShed.dailyEggCollection)
      : shedHens;
  const netFresh = Math.max(0, cleanDailyCollection - cleanCracked);
  const calculatedRate = shedHens > 0 ? Math.round((cleanCracked / shedHens) * 1000) / 10 : 0;

  const updatedShed: FarmShed = {
    ...baseShed,
    totalHens: shedHens,
    dailyEggCollection: cleanDailyCollection,
    crackedEggsCount: cleanCracked,
    netFreshEggs: netFresh,
    crackedEggRate: calculatedRate,
    lastUpdated: now.toISOString(),
  };

  await setDoc(shedRef, updatedShed, { merge: true });

  // Sync Global Farm Daily Production across all 5 sheds (Shed-101..Shed-105)
  try {
    await cloudSyncGlobalStatsFromSheds();
  } catch (statsErr) {
    console.warn('Syncing global stats from sheds warning:', statsErr);
  }

  return updatedShed;
}

export async function cloudUpdateShedCracking(shedId: string, crackedEggsCount: number): Promise<void> {
  await cloudUpdateShedDailyLog(shedId, { crackedEggsCount });
}

export async function cloudDeclareShedSickness(shedId: string, isSick: boolean): Promise<void> {
  const shedRef = doc(db, 'sheds', shedId);
  const shedSnap = await getDoc(shedRef);
  if (!shedSnap.exists()) {
    const defaultShed = INITIAL_SHEDS.find((s) => s.id === shedId) || INITIAL_SHEDS[0];
    await setDoc(shedRef, defaultShed);
  }

  const now = new Date();
  await updateDoc(shedRef, {
    hasSicknessAlert: isSick,
    lastUpdated: now.toISOString(),
  });

  if (isSick) {
    const usersSnap = await getDocs(collection(db, 'users'));
    for (const uDoc of usersSnap.docs) {
      const u = uDoc.data() as UserAccount;
      const userHensInShed = normalizePackagesList<PurchasedPackage>(u?.packages).reduce((acc, p) => {
        const pShed = p?.shedId || 'Shed-101';
        return pShed === shedId && p?.active && Number(p?.hens) > 0 ? acc + Number(p.hens) : acc;
      }, 0);

      if (userHensInShed > 0) {
        const existingAlerts = await getDocs(
          query(
            collection(db, 'alerts'),
            where('userId', '==', u.id),
            where('shedId', '==', shedId),
            where('type', '==', 'sickness'),
            where('resolved', '==', false)
          )
        );

        if (existingAlerts.empty) {
          const feeCalc = calculateMedicalFee(userHensInShed);
          const alertId = 'ALERT-SICK-' + shedId + '-' + u.id + '-' + Date.now();
          const alertDoc: UserAlert = {
            id: alertId,
            userId: u.id,
            type: 'sickness',
            shedId: shedId,
            titleEn: 'Urgent Medical Care Required',
            titleUr: 'فوری طبی نگہداشت کی ضرورت',
            messageEn: `Alert: Hens in ${shedId} require urgent medical care. Your flock: ${userHensInShed} hens @ Rs. ${feeCalc.perHenRate}/hen (${feeCalc.tierLabel}). Total Medical Fee: Rs. ${feeCalc.totalFee.toLocaleString()}.`,
            messageUr: `انتباہ: ${shedId} میں مرغیوں کو فوری طبی امداد کی ضرورت ہے۔ آپ کا فلاک: ${userHensInShed} مرغیاں (${feeCalc.perHenRate} روپے فی مرغی)۔ کل میڈیکل فیس: ${feeCalc.totalFee.toLocaleString()} روپے۔`,
            title: 'Urgent Medical Care Required',
            titleUrdu: 'فوری طبی نگہداشت کی ضرورت',
            message: `Alert: Hens in ${shedId} require urgent medical care. Please pay Rs. ${feeCalc.totalFee.toLocaleString()} medical charges.`,
            messageUrdu: `انتباہ: ${shedId} میں مرغیوں کو فوری طبی امداد کی ضرورت ہے۔ براہ کرم ${feeCalc.totalFee.toLocaleString()} روپے میڈیکل فیس ادا کریں۔`,
            medicalFeeAmount: feeCalc.totalFee,
            medicalFeeRequired: feeCalc.totalFee,
            perHenRate: feeCalc.perHenRate,
            hensCount: userHensInShed,
            tierLabel: feeCalc.tierLabel,
            tierLabelUrdu: feeCalc.tierLabelUrdu,
            medicalFeePaid: false,
            resolved: false,
            createdAt: now.toISOString(),
            read: false,
          };
          await setDoc(doc(db, 'alerts', alertId), alertDoc);
        }
      }
    }
  } else {
    const alertsSnap = await getDocs(
      query(collection(db, 'alerts'), where('shedId', '==', shedId), where('type', '==', 'sickness'))
    );
    for (const aDoc of alertsSnap.docs) {
      await updateDoc(aDoc.ref, {
        resolved: true,
      });
    }
  }
}

export async function cloudPayMedicalFee(user: UserAccount, alertId: string): Promise<UserAccount> {
  const alertRef = doc(db, 'alerts', alertId);
  const alertSnap = await getDoc(alertRef);
  if (!alertSnap.exists()) throw new Error('Alert not found');

  const alertData = alertSnap.data() as UserAlert;
  if (alertData.medicalFeePaid) {
    throw new Error('Medical fee is already paid for this alert.');
  }

  const fee = alertData.medicalFeeRequired || alertData.medicalFeeAmount || MEDICAL_FEE_PKR;
  if (user.walletBalance < fee) {
    throw new Error(`Insufficient wallet balance (Rs. ${user.walletBalance.toLocaleString()}). Required: Rs. ${fee.toLocaleString()}. Please pay via JazzCash/USDT or earn from eggs first.`);
  }

  const userRef = doc(db, 'users', user.id);
  const newBalance = user.walletBalance - fee;
  const now = new Date().toISOString();

  await updateDoc(userRef, {
    walletBalance: newBalance,
  });

  await updateDoc(alertRef, {
    medicalFeePaid: true,
    resolved: true,
    paidAt: now,
    paymentMethod: 'wallet',
    paymentPendingVerification: false,
  });

  return {
    ...user,
    walletBalance: newBalance,
  };
}

/**
 * Submits an off-chain medical payment TID (JazzCash or USDT TRC20) when user wallet balance is low.
 */
export async function cloudSubmitMedicalPaymentTid(params: {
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
  const cleanTid = params.tid.trim();
  if (!cleanTid) throw new Error('Transaction ID is required');
  const lowerTid = normalizeTrxId(cleanTid);
  const deterministicMedId = buildUniqueMedicalTrxDocId(lowerTid);
  const deterministicOrderId = buildUniqueOrderTrxDocId(lowerTid);

  // Indexed uniqueness pre-checks against legacy records (bounded limit 1)
  const [medNormSnap, medExactSnap, orderNormSnap, orderExactSnap] = await Promise.all([
    getDocs(query(collection(db, 'medicalPayments'), where('tidNormalized', '==', lowerTid), limit(1))),
    getDocs(query(collection(db, 'medicalPayments'), where('tid', '==', cleanTid), limit(1))),
    getDocs(query(collection(db, 'orders'), where('tidNormalized', '==', lowerTid), limit(1))),
    getDocs(query(collection(db, 'orders'), where('tid', '==', cleanTid), limit(1))),
  ]);

  if (!medNormSnap.empty || !medExactSnap.empty) {
    throw new Error('This Transaction ID (TID) has already been submitted for medical verification.');
  }
  if (!orderNormSnap.empty || !orderExactSnap.empty) {
    throw new Error('This Transaction ID (TID) has already been used for a package order.');
  }

  const now = new Date().toISOString();

  const order: MedicalPaymentOrder = {
    id: deterministicMedId,
    userId: params.userId,
    userEmail: params.userEmail,
    userName: params.userName,
    userPhone: params.userPhone,
    shedId: params.shedId,
    alertId: params.alertId,
    hensCount: params.hensCount,
    perHenRate: params.perHenRate,
    amount: params.amount,
    paymentMethod: params.paymentMethod,
    tid: cleanTid,
    senderName: params.senderName || '',
    senderNumber: params.senderNumber || '',
    status: 'pending',
    submittedAt: now,
  };

  const medRef = doc(db, 'medicalPayments', deterministicMedId);
  const orderLockRef = doc(db, 'orders', deterministicOrderId);
  const alertRef = params.alertId ? doc(db, 'alerts', params.alertId) : null;

  await runTransaction(db, async (tx) => {
    const [existingMedSnap, existingOrderSnap, alertSnap] = await Promise.all([
      tx.get(medRef),
      tx.get(orderLockRef),
      alertRef ? tx.get(alertRef) : Promise.resolve(null),
    ]);

    if (existingMedSnap.exists()) {
      throw new Error('This Transaction ID (TID) has already been submitted for medical verification.');
    }
    if (existingOrderSnap.exists()) {
      throw new Error('This Transaction ID (TID) has already been used for a package order.');
    }

    tx.set(medRef, sanitizeFirestorePayload({ ...order, tidNormalized: lowerTid }));

    if (alertRef && alertSnap && alertSnap.exists()) {
      tx.update(alertRef, {
        paymentPendingVerification: true,
        pendingTid: cleanTid,
        paymentMethod: params.paymentMethod,
      });
    }
  });

  return order;
}

/**
 * Admin: Approves a Medical Payment Order.
 * CRITICAL BUSINESS RULE:
 * Approving this TID ONLY unlocks the user's account/timer and MUST NOT add new hens.
 */
export async function cloudApproveMedicalPayment(orderId: string): Promise<void> {
  const medRef = doc(db, 'medicalPayments', orderId);
  const snap = await getDoc(medRef);
  if (!snap.exists()) throw new Error('Medical payment record not found');
  const order = snap.data() as MedicalPaymentOrder;

  if (order.status === 'approved') return;

  const now = new Date().toISOString();
  await updateDoc(medRef, {
    status: 'approved',
    reviewedAt: now,
    adminNote: 'Medical sickness fee verified and approved by Admin. Timer unlocked.',
  });

  // Resolve user alert to unlock collection timer
  if (order.alertId) {
    const alertRef = doc(db, 'alerts', order.alertId);
    const alertSnap = await getDoc(alertRef);
    if (alertSnap.exists()) {
      await updateDoc(alertRef, {
        medicalFeePaid: true,
        resolved: true,
        paymentPendingVerification: false,
        paidAt: now,
      });
    }
  } else {
    // Fallback: match by userId and shedId
    const alertsQuery = query(
      collection(db, 'alerts'),
      where('userId', '==', order.userId),
      where('shedId', '==', order.shedId),
      where('type', '==', 'sickness')
    );
    const alertsSnap = await getDocs(alertsQuery);
    for (const aDoc of alertsSnap.docs) {
      await updateDoc(aDoc.ref, {
        medicalFeePaid: true,
        resolved: true,
        paymentPendingVerification: false,
        paidAt: now,
      });
    }
  }

  // CRITICAL: Notice that NO packages are added, NO hens are modified.
  // The user's active hens count remains strictly unchanged!
}

/**
 * Admin: Rejects an invalid or unverified Medical Payment TID.
 */
export async function cloudRejectMedicalPayment(orderId: string, adminNote?: string): Promise<void> {
  const medRef = doc(db, 'medicalPayments', orderId);
  const snap = await getDoc(medRef);
  if (!snap.exists()) throw new Error('Medical payment record not found');
  const order = snap.data() as MedicalPaymentOrder;

  const now = new Date().toISOString();
  await updateDoc(medRef, {
    status: 'rejected',
    reviewedAt: now,
    adminNote: adminNote || 'TID not found or payment not received on official farm accounts.',
  });

  // Clear pending flag on alert so user can re-submit with correct TID
  if (order.alertId) {
    const alertRef = doc(db, 'alerts', order.alertId);
    const alertSnap = await getDoc(alertRef);
    if (alertSnap.exists()) {
      await updateDoc(alertRef, {
        paymentPendingVerification: false,
        pendingTid: null,
      });
    }
  }
}

/**
 * Real-time listener for Medical Payment orders (for Admin Medical Approvals tab).
 */
export function subscribeToMedicalPayments(
  callback: (orders: MedicalPaymentOrder[]) => void
): Unsubscribe {
  const q = query(collection(db, 'medicalPayments'), orderBy('submittedAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const orders: MedicalPaymentOrder[] = [];
      snapshot.forEach((doc) => {
        orders.push(doc.data() as MedicalPaymentOrder);
      });
      callback(orders);
    },
    (err) => {
      console.warn('subscribeToMedicalPayments warning:', err);
      callback([]);
    }
  );
}

/**
 * Admin: Sends manual custom text message to specific user or all users.
 * Message displays prominent header "From: Pak Hen Farm" in the user's Farm Inbox.
 */
export async function cloudSendAdminCustomMessage(
  adminUser: UserAccount,
  params: {
    targetUserId: string; // 'ALL_USERS' or specific user.id
    targetUserName?: string;
    subject: string;
    message: string;
  }
): Promise<number> {
  const cleanSubject = params.subject.trim();
  const cleanMessage = params.message.trim();
  if (!cleanSubject || !cleanMessage) {
    throw new Error('Please enter both a subject and message text.');
  }

  const now = new Date().toISOString();
  let dispatched = 0;

  if (params.targetUserId === 'ALL_USERS') {
    const usersSnap = await getDocs(collection(db, 'users'));
    for (const uDoc of usersSnap.docs) {
      const u = uDoc.data() as UserAccount;
      if (u.role !== 'admin') {
        const msgId = 'MSG-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900) + '-' + dispatched;
        const alertDoc: UserAlert = {
          id: msgId,
          userId: u.id,
          shedId: 'Official',
          type: 'admin_message',
          senderHeader: 'From: Pak Hen Farm',
          isCustomAdminMessage: true,
          titleEn: cleanSubject,
          titleUr: cleanSubject,
          messageEn: cleanMessage,
          messageUr: cleanMessage,
          title: cleanSubject,
          titleUrdu: cleanSubject,
          message: cleanMessage,
          messageUrdu: cleanMessage,
          createdAt: now,
          read: false,
        };
        await setDoc(doc(db, 'alerts', msgId), alertDoc);
        dispatched++;
      }
    }
  } else {
    const msgId = 'MSG-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900);
    const alertDoc: UserAlert = {
      id: msgId,
      userId: params.targetUserId,
      shedId: 'Official',
      type: 'admin_message',
      senderHeader: 'From: Pak Hen Farm',
      isCustomAdminMessage: true,
      titleEn: cleanSubject,
      titleUr: cleanSubject,
      messageEn: cleanMessage,
      messageUr: cleanMessage,
      title: cleanSubject,
      titleUrdu: cleanSubject,
      message: cleanMessage,
      messageUrdu: cleanMessage,
      createdAt: now,
      read: false,
    };
    await setDoc(doc(db, 'alerts', msgId), alertDoc);
    dispatched = 1;
  }

  return dispatched;
}

/**
 * Realtime listener for Ads Banner Slider
 */
export function subscribeToBanners(callback: (banners: FarmBanner[]) => void): Unsubscribe {
  const bannersDocRef = doc(db, 'settings', 'ads_banners');
  return onSnapshot(
    bannersDocRef,
    (snap) => {
      if (snap.exists() && snap.data()?.banners && Array.isArray(snap.data().banners)) {
        callback(snap.data().banners as FarmBanner[]);
      } else {
        callback(DEFAULT_BANNERS);
      }
    },
    (err) => {
      console.warn('Banners listener error, using defaults:', err);
      callback(DEFAULT_BANNERS);
    }
  );
}

export async function cloudSaveBanners(banners: FarmBanner[]): Promise<void> {
  const bannersDocRef = doc(db, 'settings', 'ads_banners');
  await setDoc(bannersDocRef, {
    banners,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
  await cloudBumpAppConfigVersion({ updatedSection: 'banners' }).catch(() => {});
}

export async function cloudUpdateBanner(banner: FarmBanner): Promise<void> {
  const bannersDocRef = doc(db, 'settings', 'ads_banners');
  const snap = await getDoc(bannersDocRef);
  let currentList = DEFAULT_BANNERS;
  if (snap.exists() && snap.data()?.banners && Array.isArray(snap.data().banners)) {
    currentList = snap.data().banners as FarmBanner[];
  }
  const idx = currentList.findIndex((b) => b.id === banner.id);
  let updatedList: FarmBanner[];
  if (idx >= 0) {
    updatedList = [...currentList];
    updatedList[idx] = banner;
  } else {
    updatedList = [...currentList, banner];
  }
  await setDoc(bannersDocRef, {
    banners: updatedList,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
  await cloudBumpAppConfigVersion({ updatedSection: 'banners' }).catch(() => {});
}

// ======================================================================================
// PART 2: BOUNDED ONE-TIME FETCHERS (FREE-TIER READ OPTIMIZATION)
// Replaces unnecessary continuous onSnapshot listeners & unscoped full-collection scans.
// ======================================================================================

export async function cloudGetGlobalStats(): Promise<GlobalFarmStats> {
  const statsRef = doc(db, 'stats', 'dailyProduction');
  const snap = await getDoc(statsRef);
  if (snap.exists()) {
    return snap.data() as GlobalFarmStats;
  }
  return {
    totalCollected: 0,
    cracked: 0,
    netFresh: 0,
    lastUpdated: new Date().toISOString(),
  };
}

export async function cloudGetSheds(): Promise<FarmShed[]> {
  // Read strictly the 5 fixed shed documents (Shed-101 to Shed-105) — 5 reads, zero user scans
  const snaps = await Promise.all(
    INITIAL_SHEDS.map((s) => getDoc(doc(db, 'sheds', s.id)))
  );
  const rawSheds: FarmShed[] = [];
  snaps.forEach((snap) => {
    if (snap.exists()) rawSheds.push(snap.data() as FarmShed);
  });
  return mergeAllSheds(rawSheds);
}

export async function cloudGetPaymentMethods(): Promise<PaymentAccount[]> {
  const snap = await getDocs(query(collection(db, 'paymentMethods'), limit(20)));
  const list: PaymentAccount[] = [];
  snap.forEach((d) => {
    if (d.id !== 'settings' && d.id !== 'customGreeting') {
      const data = d.data() as PaymentAccount;
      if (data.title && data.accountNumber) {
        const normalizedActive = isPaymentAccountActive(data);
        list.push({
          ...data,
          id: data.id || d.id,
          active: normalizedActive,
          isActive: normalizedActive,
          status: normalizedActive ? 'active' : 'disabled',
        });
      }
    }
  });
  list.sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
  return list;
}

export async function cloudGetPaymentSettings(): Promise<PaymentSettings> {
  const snap = await getDoc(doc(db, 'paymentSettings', 'global'));
  if (snap.exists()) {
    return snap.data() as PaymentSettings;
  }
  return {
    customGreeting: 'Thanks for trusting us! We look forward to serving your flock.',
    customGreetingUr: 'ہم پر اعتماد کرنے کا شکریہ! ہم آپ کے فلاک کی دیکھ بھال کے منتظر ہیں۔',
  };
}

export async function cloudGetFarmProfile(): Promise<FarmProfileSettings> {
  const snap = await getDoc(doc(db, 'settings', 'farm_profile'));
  if (snap.exists()) {
    return {
      ...DEFAULT_FARM_PROFILE,
      ...(snap.data() as FarmProfileSettings),
    };
  }
  try {
    return {
      farmName: localStorage.getItem('adminFarmName') || DEFAULT_FARM_PROFILE.farmName,
      farmBio: localStorage.getItem('adminBio') || DEFAULT_FARM_PROFILE.farmBio,
      location:
        localStorage.getItem('adminLocation') !== null
          ? localStorage.getItem('adminLocation') || ''
          : DEFAULT_FARM_PROFILE.location,
      helpline: localStorage.getItem('adminHelpline') || DEFAULT_FARM_PROFILE.helpline,
      avatar: localStorage.getItem('adminAvatar') || DEFAULT_FARM_PROFILE.avatar,
      coverUrl: localStorage.getItem('adminCover') || DEFAULT_FARM_PROFILE.coverUrl,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return DEFAULT_FARM_PROFILE;
  }
}

export async function cloudGetBanners(): Promise<FarmBanner[]> {
  const snap = await getDoc(doc(db, 'settings', 'ads_banners'));
  if (snap.exists() && Array.isArray(snap.data()?.banners)) {
    return snap.data().banners as FarmBanner[];
  }
  return DEFAULT_BANNERS;
}

export async function cloudGetUserAlerts(userId: string, limitCount = 50): Promise<UserAlert[]> {
  const snap = await getDocs(
    query(collection(db, 'alerts'), where('userId', '==', userId), limit(limitCount))
  );
  const alerts: UserAlert[] = [];
  snap.forEach((d) => alerts.push(d.data() as UserAlert));
  alerts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return alerts;
}

export async function cloudGetMyReferrals(referralCode: string, limitCount = 100): Promise<UserAccount[]> {
  const cleanCode = (referralCode || '').trim();
  if (!cleanCode) return [];
  const snap = await getDocs(
    query(collection(db, 'users'), where('referredBy', '==', cleanCode), limit(limitCount))
  );
  const list: UserAccount[] = [];
  snap.forEach((d) => list.push(d.data() as UserAccount));
  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return list;
}

export async function cloudGetUserOrders(userId: string, limitCount = 50): Promise<HenOrder[]> {
  const snap = await getDocs(
    query(collection(db, 'orders'), where('userId', '==', userId), limit(limitCount))
  );
  const list: HenOrder[] = [];
  snap.forEach((d) => list.push(d.data() as HenOrder));
  list.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  return list;
}

// ---------------- PART 1: 50/50 MUDARABAH LEDGER, RESERVE & 2-MONTH CAPITAL EXIT ----------------

export async function cloudAdminUnlockPayoutAccount(
  adminUser: UserAccount,
  targetUserId: string
): Promise<void> {
  if (adminUser.role !== 'admin') {
    throw new Error('Only Admin can unlock a bound personal payout account.');
  }
  const userRef = doc(db, 'users', targetUserId);
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists()) {
    throw new Error('Target user account not found.');
  }
  const userData = userSnap.data() as UserAccount;
  const oldKey = userData.lockedPayoutAccountKey
    ? normalizePayoutAccountKey(userData.lockedPayoutAccountKey)
    : userData.lockedPayoutAccountNumber
    ? normalizePayoutAccountKey(userData.lockedPayoutAccountNumber)
    : '';

  const batch = writeBatch(db);
  batch.update(userRef, {
    lockedPayoutAccountKey: '',
    lockedPayoutAccountNumber: '',
    lockedPayoutAccountTitle: '',
    lockedPayoutGateway: '',
    lockedPayoutBankName: '',
    lockedPayoutAccountSetAt: '',
  });
  if (oldKey) {
    batch.delete(doc(db, 'payoutAccountLocks', oldKey));
  }
  await batch.commit();
}

export async function cloudGetMudarabahReserve(): Promise<MudarabahReserveState> {
  const ref = doc(db, 'mudarabahReserve', 'default');
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return snap.data() as MudarabahReserveState;
  }
  return {
    id: 'default',
    balancePkr: 0,
    totalContributionsPkr: 0,
    totalLossOffsetsPkr: 0,
    lastUpdatedAt: new Date().toISOString(),
  };
}

export async function cloudAdjustMudarabahReserve(
  adminUser: UserAccount,
  deltaPkr: number,
  note?: string
): Promise<MudarabahReserveState> {
  if (adminUser.role !== 'admin') {
    throw new Error('Only Admin can adjust the Mudarabah Profit Reserve.');
  }
  const cleanDelta = Math.round(Number(deltaPkr) || 0);
  if (!Number.isFinite(cleanDelta) || cleanDelta === 0) {
    throw new Error('Please enter a non-zero reserve adjustment amount in PKR.');
  }

  const ref = doc(db, 'mudarabahReserve', 'default');
  const nowIso = new Date().toISOString();
  let nextState: MudarabahReserveState | null = null;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current: MudarabahReserveState = snap.exists()
      ? (snap.data() as MudarabahReserveState)
      : {
          id: 'default',
          balancePkr: 0,
          totalContributionsPkr: 0,
          totalLossOffsetsPkr: 0,
          lastUpdatedAt: nowIso,
        };

    const nextBalance = Math.max(0, Math.round((Number(current.balancePkr) || 0) + cleanDelta));
    nextState = {
      id: 'default',
      balancePkr: nextBalance,
      totalContributionsPkr:
        (Number(current.totalContributionsPkr) || 0) + (cleanDelta > 0 ? cleanDelta : 0),
      totalLossOffsetsPkr:
        (Number(current.totalLossOffsetsPkr) || 0) + (cleanDelta < 0 ? Math.abs(cleanDelta) : 0),
      lastUpdatedAt: nowIso,
      lastUpdatedBy: adminUser.email || adminUser.fullName,
      notes: note?.trim() || current.notes,
    };

    tx.set(ref, sanitizeFirestorePayload(nextState));
  });

  if (!nextState) throw new Error('Failed to update Mudarabah reserve.');
  return nextState;
}

export async function cloudGetMudarabahPeriods(limitCount = 40): Promise<MudarabahPeriodRecord[]> {
  const ref = collection(db, 'mudarabahPeriods');
  let snap;
  try {
    snap = await getDocs(query(ref, orderBy('settledAt', 'desc'), limit(limitCount)));
  } catch {
    snap = await getDocs(query(ref, limit(limitCount)));
  }
  const list: MudarabahPeriodRecord[] = [];
  snap.forEach((d) => list.push(d.data() as MudarabahPeriodRecord));
  list.sort((a, b) => new Date(b.settledAt).getTime() - new Date(a.settledAt).getTime());
  return list;
}

/**
 * Settles a Real Farm 50/50 Mudarabah Period:
 * - Strictly preserves all existing user packages, activeHens, referrals, and history.
 * - On Net Profit > 0: credits each eligible investor's proportional 50% pool share to walletBalance.
 * - On Net Loss < 0 (normal business loss): offsets reserve first, then records proportional capital
 *   loss in additive `capitalLossAdjustmentsTotal` (and updates active 2-month Capital Exit notices
 *   so capital under notice stays subject to actual farm P&L). Pak Hen Farm takes Rs. 0 fee.
 * - On Negligence/Breach: records Mudarib liability; investors and reserve remain untouched.
 */
export async function cloudSettleMudarabahPeriod(
  adminUser: UserAccount,
  input: MudarabahPeriodInput
): Promise<{ record: MudarabahPeriodRecord; reserve: MudarabahReserveState }> {
  if (adminUser.role !== 'admin') {
    throw new Error('Only Admin can settle a Mudarabah accounting period.');
  }
  if (!input.periodLabel?.trim()) {
    throw new Error('Please enter a period label (e.g. April 2026 - Cycle 1).');
  }
  if (!input.periodStart || !input.periodEnd || new Date(input.periodEnd) <= new Date(input.periodStart)) {
    throw new Error('Period end date must be after period start date.');
  }
  if (input.mudaribNegligenceRecorded && !input.negligenceNote?.trim()) {
    throw new Error('Please record a brief audit note when marking Mudarib negligence/breach.');
  }

  const [reserve, users, activeExitsSnap] = await Promise.all([
    cloudGetMudarabahReserve(),
    cloudGetAdminUsers(500),
    getDocs(
      query(
        collection(db, 'capitalExitRequests'),
        where('status', 'in', ['notice_active', 'ready_for_settlement']),
        limit(200)
      )
    ),
  ]);

  const activeExitRequests: CapitalExitRequest[] = [];
  activeExitsSnap.forEach((d) => activeExitRequests.push(d.data() as CapitalExitRequest));

  const distribution = calculateMudarabahDistribution(input, users, reserve.balancePkr);
  const nowIso = new Date().toISOString();
  const periodId =
    'MUD-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900);

  const record: MudarabahPeriodRecord = {
    id: periodId,
    periodLabel: input.periodLabel.trim(),
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    eggsSold: Math.max(0, Number(input.eggsSold) || 0),
    actualMarketPricePkr: Math.max(0, Number(input.actualMarketPricePkr) || 0),
    eggRevenuePkr: distribution.financials.eggRevenuePkr,
    otherFarmIncomePkr: distribution.financials.otherFarmIncomePkr,
    totalRevenuePkr: distribution.financials.totalRevenuePkr,
    feedCostPkr: distribution.financials.feedCostPkr,
    medicineVaccinesCostPkr: distribution.financials.medicineVaccinesCostPkr,
    staffSalariesCostPkr: distribution.financials.staffSalariesCostPkr,
    otherOperationalExpensesPkr: distribution.financials.otherOperationalExpensesPkr,
    naturalMortalityLossAdjustmentPkr: distribution.financials.naturalMortalityLossAdjustmentPkr,
    totalExpensesPkr: distribution.financials.totalExpensesPkr,
    netProfitOrLossPkr: distribution.financials.netProfitOrLossPkr,
    outcome: distribution.financials.outcome,
    reserveBeforePkr: distribution.reserveBeforePkr,
    reserveContributionPkr: distribution.reserveContributionPkr,
    reserveOffsetUsedPkr: distribution.reserveOffsetUsedPkr,
    reserveAfterPkr: distribution.reserveAfterPkr,
    distributableNetProfitPkr: distribution.distributableNetProfitPkr,
    mudaribSharePkr: distribution.mudaribSharePkr,
    mudaribManagementFeePkr: distribution.mudaribManagementFeePkr,
    mudaribLiabilityPkr: distribution.mudaribLiabilityPkr,
    investorPoolSharePkr: distribution.investorPoolSharePkr,
    investorCapitalLossPoolPkr: distribution.investorCapitalLossPoolPkr,
    mudaribNegligenceRecorded: !!input.mudaribNegligenceRecorded,
    negligenceNote: input.negligenceNote?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    totalActiveCapitalPkr: distribution.totalActiveCapitalPkr,
    eligibleInvestorCount: distribution.allocations.length,
    allocations: distribution.allocations,
    settledAt: nowIso,
    settledBy: adminUser.email || adminUser.fullName,
  };

  const nextReserve: MudarabahReserveState = {
    id: 'default',
    balancePkr: distribution.reserveAfterPkr,
    totalContributionsPkr:
      (Number(reserve.totalContributionsPkr) || 0) + distribution.reserveContributionPkr,
    totalLossOffsetsPkr:
      (Number(reserve.totalLossOffsetsPkr) || 0) + distribution.reserveOffsetUsedPkr,
    lastUpdatedAt: nowIso,
    lastUpdatedBy: adminUser.email || adminUser.fullName,
    notes: `Updated by period ${record.periodLabel}`,
  };

  // Index users by id for exact additive writes
  const userMap = new Map<string, UserAccount>();
  users.forEach((u) => userMap.set(u.id, u));

  // Index active exit requests by userId so capital under 2-month notice reflects actual farm loss
  const exitsByUser = new Map<string, CapitalExitRequest[]>();
  activeExitRequests.forEach((req) => {
    const arr = exitsByUser.get(req.userId) || [];
    arr.push(req);
    exitsByUser.set(req.userId, arr);
  });

  // Collect write operations and commit in safe batches (< 400 ops per Firestore batch)
  type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
  const ops: BatchOp[] = [];

  ops.push((b) => b.set(doc(db, 'mudarabahPeriods', periodId), sanitizeFirestorePayload(record)));
  ops.push((b) => b.set(doc(db, 'mudarabahReserve', 'default'), sanitizeFirestorePayload(nextReserve)));

  for (const alloc of distribution.allocations) {
    const userDoc = userMap.get(alloc.userId);
    if (!userDoc) continue;

    if (alloc.profitCreditPkr > 0) {
      const nextWallet = Math.round((Number(userDoc.walletBalance) || 0) + alloc.profitCreditPkr);
      ops.push((b) =>
        b.update(doc(db, 'users', alloc.userId), {
          walletBalance: nextWallet,
        })
      );

      const alertId = `ALT-MUD-${periodId}-${alloc.userId.slice(-6)}`;
      const titleEn = `50/50 Mudarabah Profit Credited (${record.periodLabel})`;
      const titleUr = `50/50 مضاربہ منافع شامل کر دیا گیا (${record.periodLabel})`;
      const messageEn = `Your proportional investor pool profit share of Rs. ${alloc.profitCreditPkr.toLocaleString()} (based on Rs. ${alloc.activeCapitalPkr.toLocaleString()} active capital over ${alloc.activeDaysInPeriod} active days) has been credited to your wallet. Farm Net Profit: Rs. ${record.netProfitOrLossPkr.toLocaleString()} (50% Mudarib / 50% Investors).`;
      const messageUr = `آپ کے فعال سرمایہ (${alloc.activeCapitalPkr.toLocaleString()} روپے) اور ${alloc.activeDaysInPeriod} فعال دنوں کے تناسب سے ${alloc.profitCreditPkr.toLocaleString()} روپے مضاربہ منافع آپ کے والٹ میں شامل کر دیا گیا ہے۔ فارم کا خالص منافع: ${record.netProfitOrLossPkr.toLocaleString()} روپے (50/50 مضاربہ)۔`;
      const alert: UserAlert = {
        id: alertId,
        userId: alloc.userId,
        shedId: 'FARM-MUDARABAH',
        type: 'admin_message',
        titleEn,
        titleUr,
        messageEn,
        messageUr,
        title: titleEn,
        titleUrdu: titleUr,
        message: messageEn,
        messageUrdu: messageUr,
        createdAt: nowIso,
        read: false,
      };
      ops.push((b) => b.set(doc(db, 'alerts', alertId), sanitizeFirestorePayload(alert)));
    } else if (alloc.capitalLossDeductionPkr > 0) {
      const nextCapitalLoss = Math.round(
        (Number(userDoc.capitalLossAdjustmentsTotal) || 0) + alloc.capitalLossDeductionPkr
      );
      ops.push((b) =>
        b.update(doc(db, 'users', alloc.userId), {
          capitalLossAdjustmentsTotal: nextCapitalLoss,
        })
      );

      // Keep active 2-month capital exit requests subject to actual farm P&L during notice
      const userActiveExits = exitsByUser.get(alloc.userId) || [];
      if (userActiveExits.length > 0 && alloc.activeCapitalPkr > 0) {
        const lossRate = alloc.capitalLossDeductionPkr / alloc.activeCapitalPkr;
        for (const exitReq of userActiveExits) {
          const exitShareLoss = Math.round(exitReq.requestedCapitalPkr * lossRate);
          if (exitShareLoss > 0) {
            const nextCumAdj =
              Math.round(Number(exitReq.cumulativePnLAdjustmentDuringNoticePkr) || 0) - exitShareLoss;
            ops.push((b) =>
              b.update(doc(db, 'capitalExitRequests', exitReq.id), {
                cumulativePnLAdjustmentDuringNoticePkr: nextCumAdj,
              })
            );
          }
        }
      }

      const alertId = `ALT-MUDL-${periodId}-${alloc.userId.slice(-6)}`;
      const titleEn = `Mudarabah Business Loss Sharing Notice (${record.periodLabel})`;
      const titleUr = `مضاربہ کاروباری نقصان شراکت داری نوٹس (${record.periodLabel})`;
      const messageEn = `Real farm period recorded a Net Loss of Rs. ${Math.abs(record.netProfitOrLossPkr).toLocaleString()}. Reserve offset used: Rs. ${record.reserveOffsetUsedPkr.toLocaleString()}. Your proportional capital loss share is Rs. ${alloc.capitalLossDeductionPkr.toLocaleString()}. Per Shariah Mudarabah rules, Pak Hen Farm received Rs. 0 profit and Rs. 0 management fee.`;
      const messageUr = `اس دورانیے میں فارم کا حقیقی خالص نقصان ${Math.abs(record.netProfitOrLossPkr).toLocaleString()} روپے رہا۔ ریزرو سے ${record.reserveOffsetUsedPkr.toLocaleString()} روپے پورا کیا گیا اور آپ کے سرمایہ کا متناسب حصہ ${alloc.capitalLossDeductionPkr.toLocaleString()} روپے رہا۔ شرعی مضاربہ کے مطابق پاک ہین فارم نے 0 منافع اور 0 فیس لی۔`;
      const alert: UserAlert = {
        id: alertId,
        userId: alloc.userId,
        shedId: 'FARM-MUDARABAH',
        type: 'mortality',
        titleEn,
        titleUr,
        messageEn,
        messageUr,
        title: titleEn,
        titleUrdu: titleUr,
        message: messageEn,
        messageUrdu: messageUr,
        financialLossDeducted: alloc.capitalLossDeductionPkr,
        amountDeducted: alloc.capitalLossDeductionPkr,
        createdAt: nowIso,
        read: false,
      };
      ops.push((b) => b.set(doc(db, 'alerts', alertId), sanitizeFirestorePayload(alert)));
    }
  }

  const BATCH_CHUNK = 350;
  for (let i = 0; i < ops.length; i += BATCH_CHUNK) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + BATCH_CHUNK);
    slice.forEach((op) => op(batch));
    await batch.commit();
  }

  return { record, reserve: nextReserve };
}

export async function cloudGetUserCapitalExits(
  userId: string,
  limitCount = 40
): Promise<CapitalExitRequest[]> {
  const snap = await getDocs(
    query(collection(db, 'capitalExitRequests'), where('userId', '==', userId), limit(limitCount))
  );
  const list: CapitalExitRequest[] = [];
  snap.forEach((d) => list.push(d.data() as CapitalExitRequest));
  list.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
  return list;
}

export async function cloudGetAdminCapitalExits(limitCount = 100): Promise<CapitalExitRequest[]> {
  const ref = collection(db, 'capitalExitRequests');
  let snap;
  try {
    snap = await getDocs(query(ref, orderBy('requestedAt', 'desc'), limit(limitCount)));
  } catch {
    snap = await getDocs(query(ref, limit(limitCount)));
  }
  const list: CapitalExitRequest[] = [];
  snap.forEach((d) => list.push(d.data() as CapitalExitRequest));
  list.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
  return list;
}

export async function cloudRequestCapitalExit(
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
  const cleanNum = (details.payoutAccountNumber || '').trim();
  const cleanTitle = (details.payoutAccountTitle || '').trim();
  const cleanGateway = (details.payoutGateway || 'Easypaisa').trim();
  const cleanBankName = (details.payoutBankName || '').trim();

  const recipientCheck = validateWithdrawalRecipient(cleanTitle, cleanNum, user.phone);
  if (!recipientCheck.valid) {
    throw new Error(recipientCheck.error || 'Please enter a valid personal receiver name and account number.');
  }

  const accountKey = normalizePayoutAccountKey(cleanNum);
  if (!accountKey || accountKey.length < 7) {
    throw new Error('Please enter a valid personal Bank / Wallet account number or IBAN.');
  }

  const existingExits = await cloudGetUserCapitalExits(user.id, 40);
  const userRef = doc(db, 'users', user.id);
  const lockRef = doc(db, 'payoutAccountLocks', accountKey);
  const reqId =
    'CEXIT-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900);
  const reqRef = doc(db, 'capitalExitRequests', reqId);

  const now = new Date();
  const schedule = calculateCapitalExitNoticeSchedule(now, now, CAPITAL_EXIT_NOTICE_MONTHS);

  let createdRequest: CapitalExitRequest | null = null;
  let updatedUser: UserAccount | null = null;

  await runTransaction(db, async (tx) => {
    const [userSnap, lockSnap] = await Promise.all([tx.get(userRef), tx.get(lockRef)]);
    if (!userSnap.exists()) {
      throw new Error('User account not found.');
    }
    const userData = userSnap.data() as UserAccount;
    if (isUserLocked(userData)) {
      throw new Error(`Your account is ${userData.status || 'suspended'}. Capital exit requests are locked.`);
    }

    const existingLockOwner = lockSnap.exists()
      ? String((lockSnap.data() as PayoutAccountLock).userId || '')
      : null;

    const bindingCheck = validatePersonalPayoutAccountBinding({
      userId: user.id,
      requestedAccountNumber: cleanNum,
      userLockedAccountKey: userData.lockedPayoutAccountKey,
      userLockedAccountNumber: userData.lockedPayoutAccountNumber,
      existingLockOwnerUserId: existingLockOwner,
    });
    if (!bindingCheck.valid) {
      throw new Error(bindingCheck.error || 'Personal payout account policy violation.');
    }

    const activePrincipalCapitalPkr = calculateUserActivePrincipalCapital(userData, now);
    const exitCheck = validateCapitalExitRequest({
      requestedCapitalPkr: details.requestedCapitalPkr,
      activePrincipalCapitalPkr,
      existingExitRequests: existingExits,
    });
    if (!exitCheck.valid) {
      throw new Error(exitCheck.error || 'Invalid capital exit request.');
    }

    const userPatch: Record<string, any> = {};
    if (!userData.lockedPayoutAccountKey) {
      userPatch.lockedPayoutAccountKey = bindingCheck.normalizedKey;
      userPatch.lockedPayoutAccountNumber = cleanNum;
      userPatch.lockedPayoutAccountTitle = cleanTitle;
      userPatch.lockedPayoutGateway = cleanGateway;
      userPatch.lockedPayoutBankName = cleanBankName;
      userPatch.lockedPayoutAccountSetAt = schedule.requestedAtIso;
      tx.update(userRef, userPatch);
    }

    if (!lockSnap.exists()) {
      const lockPayload: PayoutAccountLock = {
        accountKey: bindingCheck.normalizedKey,
        userId: user.id,
        userEmail: userData.email || user.email,
        userName: userData.fullName || user.fullName,
        accountNumberDisplay: cleanNum,
        accountTitle: cleanTitle,
        gateway: cleanGateway,
        bankName: cleanBankName || undefined,
        lockedAt: schedule.requestedAtIso,
      };
      tx.set(lockRef, sanitizeFirestorePayload(lockPayload));
    }

    const userShedIds = getUserAssignedShedIds(userData, now);
    const activeHensAtReq = calculateActiveHens(userData.packages || [], now) || Math.max(0, Number(userData.activeHens) || 0);

    const exitRequest: CapitalExitRequest = {
      id: reqId,
      userId: user.id,
      userName: userData.fullName || user.fullName,
      userEmail: userData.email || user.email,
      userPhone: userData.phone || user.phone || cleanNum,
      userShedIds,
      userActiveHens: activeHensAtReq,
      requestedCapitalPkr: Math.round(details.requestedCapitalPkr),
      activeCapitalAtRequestPkr: activePrincipalCapitalPkr,
      noticeMonths: CAPITAL_EXIT_NOTICE_MONTHS,
      requestedAt: schedule.requestedAtIso,
      noticeEndsAt: schedule.noticeEndsAtIso,
      status: 'notice_active',
      subjectToActualFarmPnL: true,
      cumulativePnLAdjustmentDuringNoticePkr: 0,
      payoutGateway: cleanGateway,
      payoutAccountNumber: cleanNum,
      payoutAccountTitle: cleanTitle,
      payoutBankName: cleanBankName || undefined,
      userNote: details.userNote?.trim() || undefined,
    };

    tx.set(reqRef, sanitizeFirestorePayload(exitRequest));

    // Persist real-time Admin Alert for new 2-Month Capital Exit Notice
    const adminAlert = buildAdminAlertFromCapitalExitSubmission(exitRequest, userData, now);
    tx.set(doc(db, 'adminAlerts', adminAlert.id), sanitizeFirestorePayload(adminAlert));

    createdRequest = exitRequest;
    updatedUser = {
      ...userData,
      ...userPatch,
    };
  });

  if (!createdRequest || !updatedUser) {
    throw new Error('Failed to submit 2-month capital exit notice.');
  }

  return { request: createdRequest, updatedUser };
}

export async function cloudCancelCapitalExit(
  actorUser: UserAccount,
  requestId: string,
  reason?: string
): Promise<void> {
  const reqRef = doc(db, 'capitalExitRequests', requestId);
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists()) {
      throw new Error('Capital exit notice not found.');
    }
    const req = snap.data() as CapitalExitRequest;
    if (actorUser.role !== 'admin' && req.userId !== actorUser.id) {
      throw new Error('You do not have permission to cancel this capital exit notice.');
    }
    if (req.status === 'settled' || req.status === 'cancelled') {
      throw new Error(`This capital exit notice is already ${req.status}.`);
    }

    tx.update(reqRef, {
      status: 'cancelled',
      cancelledAt: nowIso,
      adminNote: reason?.trim() || req.adminNote || `Cancelled by ${actorUser.role}`,
    });

    // Persist real-time Admin Alert for Capital Exit Notice cancellation
    const cancelAlert = buildAdminAlertFromCapitalExitCancellation(
      req,
      actorUser,
      reason,
      nowIso
    );
    tx.set(doc(db, 'adminAlerts', cancelAlert.id), sanitizeFirestorePayload(cancelAlert));
  });
}

export async function cloudSettleCapitalExit(
  adminUser: UserAccount,
  requestId: string,
  options?: {
    pnlAdjustmentOverridePkr?: number;
    adminNote?: string;
    allowEarlySettlement?: boolean;
  }
): Promise<CapitalExitRequest> {
  if (adminUser.role !== 'admin') {
    throw new Error('Only Admin can settle a capital exit notice.');
  }
  const reqRef = doc(db, 'capitalExitRequests', requestId);
  const now = new Date();
  const nowIso = now.toISOString();
  let settledReq: CapitalExitRequest | null = null;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists()) {
      throw new Error('Capital exit notice not found.');
    }
    const req = snap.data() as CapitalExitRequest;
    if (req.status === 'settled' || req.status === 'cancelled') {
      throw new Error(`This capital exit notice is already ${req.status}.`);
    }

    const isMatured = now.getTime() >= new Date(req.noticeEndsAt).getTime();
    if (!isMatured && !options?.allowEarlySettlement) {
      throw new Error(
        `2-month notice period ends on ${new Date(req.noticeEndsAt).toLocaleDateString()}. Capital remains active and subject to farm P&L until maturity.`
      );
    }

    const pnlAdj =
      typeof options?.pnlAdjustmentOverridePkr === 'number' && Number.isFinite(options.pnlAdjustmentOverridePkr)
        ? Math.round(options.pnlAdjustmentOverridePkr)
        : Math.round(Number(req.cumulativePnLAdjustmentDuringNoticePkr) || 0);

    const settlement = calculateCapitalExitSettlement(req.requestedCapitalPkr, pnlAdj);

    const updatedFields: Partial<CapitalExitRequest> = {
      status: 'settled',
      cumulativePnLAdjustmentDuringNoticePkr: settlement.netPnLAdjustmentDuringNoticePkr,
      finalSettlementPkr: settlement.finalSettlementPkr,
      settledAt: nowIso,
      settledBy: adminUser.email || adminUser.fullName,
      adminNote: options?.adminNote?.trim() || req.adminNote,
    };

    tx.update(reqRef, sanitizeFirestorePayload(updatedFields));

    const alertId = `ALT-CEXIT-${req.id.slice(-8)}`;
    const titleEn = '2-Month Capital Exit Notice Settled';
    const titleUr = '2 ماہ کا سرمایہ واپسی نوٹس مکمل ہو گیا';
    const messageEn = `Your capital exit request (${req.id}) for Rs. ${req.requestedCapitalPkr.toLocaleString()} has been settled at Rs. ${settlement.finalSettlementPkr.toLocaleString()} (actual farm P&L adjustment during notice: ${settlement.netPnLAdjustmentDuringNoticePkr >= 0 ? '+' : ''}Rs. ${settlement.netPnLAdjustmentDuringNoticePkr.toLocaleString()}) to your personal account ${req.payoutAccountNumber}.`;
    const messageUr = `آپ کی ${req.requestedCapitalPkr.toLocaleString()} روپے سرمایہ واپسی کی درخواست (${req.id}) حقیقی فارم نفع/نقصان ایڈجسٹمنٹ (${settlement.netPnLAdjustmentDuringNoticePkr >= 0 ? '+' : ''}Rs. ${settlement.netPnLAdjustmentDuringNoticePkr.toLocaleString()}) کے بعد ${settlement.finalSettlementPkr.toLocaleString()} روپے پر آپ کے ذاتی اکاؤنٹ ${req.payoutAccountNumber} میں سیٹل کر دی گئی ہے۔`;
    const alert: UserAlert = {
      id: alertId,
      userId: req.userId,
      shedId: 'FARM-MUDARABAH',
      type: 'admin_message',
      titleEn,
      titleUr,
      messageEn,
      messageUr,
      title: titleEn,
      titleUrdu: titleUr,
      message: messageEn,
      messageUrdu: messageUr,
      createdAt: nowIso,
      read: false,
    };
    tx.set(doc(db, 'alerts', alertId), sanitizeFirestorePayload(alert));

    settledReq = {
      ...req,
      ...updatedFields,
    } as CapitalExitRequest;
  });

  if (!settledReq) throw new Error('Failed to settle capital exit notice.');
  return settledReq;
}


export async function cloudGetAdminOrders(limitCount = 100): Promise<HenOrder[]> {
  const ordersRef = collection(db, 'orders');
  let snap;
  try {
    snap = await getDocs(query(ordersRef, orderBy('submittedAt', 'desc'), limit(limitCount)));
  } catch {
    snap = await getDocs(query(ordersRef, limit(limitCount)));
  }
  const list: HenOrder[] = [];
  snap.forEach((d) => list.push(d.data() as HenOrder));
  list.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  return list;
}

export async function cloudGetUserWithdrawals(userId: string, limitCount = 50): Promise<WithdrawalRequest[]> {
  const snap = await getDocs(
    query(collection(db, 'withdrawals'), where('userId', '==', userId), limit(limitCount))
  );
  const list: WithdrawalRequest[] = [];
  snap.forEach((d) => list.push(d.data() as WithdrawalRequest));
  list.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
  return list;
}

export async function cloudGetAdminWithdrawals(limitCount = 100): Promise<WithdrawalRequest[]> {
  const wRef = collection(db, 'withdrawals');
  let snap;
  try {
    snap = await getDocs(query(wRef, orderBy('requestedAt', 'desc'), limit(limitCount)));
  } catch {
    snap = await getDocs(query(wRef, limit(limitCount)));
  }
  const list: WithdrawalRequest[] = [];
  snap.forEach((d) => list.push(d.data() as WithdrawalRequest));
  list.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
  return list;
}

export interface AdminUsersDiscoveryResult {
  users: UserAccount[];
  primaryCollection: string;
  sourcesChecked: Array<{
    collection: string;
    count: number;
    error?: string;
  }>;
  syntheticExcludedCount: number;
  includeSynthetic: boolean;
  permissionDenied: boolean;
  lastError?: string;
}

export async function cloudGetAdminUsersWithDiagnostics(
  limitCount = 500,
  options?: { includeSynthetic?: boolean }
): Promise<AdminUsersDiscoveryResult> {
  const maxDocs = Math.max(limitCount, 500);
  const includeSynthetic = Boolean(options?.includeSynthetic);
  const batches: DiscoveredUserBatch[] = [];
  let permissionDenied = false;
  let lastError: string | undefined;

  const readCollectionSafe = async (collectionName: string, qLimit: number) => {
    try {
      const snap = await getDocs(query(collection(db, collectionName), limit(qLimit)));
      const docs: Record<string, unknown>[] = [];
      snap.forEach((d) => {
        const data = (d.data() || {}) as Record<string, unknown>;
        docs.push({
          ...data,
          id: (typeof data.id === 'string' && data.id.trim()) ? data.id : d.id,
          packages: normalizePackagesList<PurchasedPackage>(data.packages),
        });
      });
      batches.push({ collectionName, docs });
      return docs.length;
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || err || 'Unknown Firestore error');
      const formatted = code ? `[${code}] ${msg}` : msg;
      if (collectionName === 'users') {
        lastError = formatted;
        if (code.includes('permission-denied') || msg.toLowerCase().includes('permission')) {
          permissionDenied = true;
        }
      }
      console.error(`[AdminUsers] Error reading collection "${collectionName}":`, err);
      batches.push({ collectionName, docs: [], error: formatted });
      return 0;
    }
  };

  // 1. Primary collection: `users` (no where / no orderBy so docs missing createdAt/role/status are kept)
  const primaryCount = await readCollectionSafe('users', maxDocs);

  // 2. If `users` returned 0 docs or failed, safely probe fallback collections & staff-role query
  if (primaryCount === 0) {
    try {
      const staffSnap = await getDocs(
        query(collection(db, 'users'), where('role', '==', 'staff'), limit(150))
      );
      const staffDocs: Record<string, unknown>[] = [];
      staffSnap.forEach((d) => {
        const data = (d.data() || {}) as Record<string, unknown>;
        staffDocs.push({
          ...data,
          id: (typeof data.id === 'string' && data.id.trim()) ? data.id : d.id,
          packages: normalizePackagesList<PurchasedPackage>(data.packages),
        });
      });
      batches.push({ collectionName: 'users(role==staff)', docs: staffDocs });
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || err || 'Unknown Firestore error');
      batches.push({
        collectionName: 'users(role==staff)',
        docs: [],
        error: code ? `[${code}] ${msg}` : msg,
      });
    }

    await readCollectionSafe('profiles', maxDocs);
    await readCollectionSafe('accounts', maxDocs);
  }

  const merged = mergeDiscoveredAdminUsers<UserAccount & { uid?: string }>(batches, {
    includeSynthetic,
  });

  console.info(
    `[AdminUsers] Discovery complete: ${merged.users.length} unique user(s) | sources=${merged.sourcesChecked
      .map((s) => `${s.collection}:${s.count}${s.error ? '(err)' : ''}`)
      .join(', ')} | hiddenSynthetic=${merged.syntheticExcludedCount}`
  );

  return {
    users: merged.users,
    primaryCollection: 'users',
    sourcesChecked: merged.sourcesChecked,
    syntheticExcludedCount: merged.syntheticExcludedCount,
    includeSynthetic,
    permissionDenied,
    lastError,
  };
}

export async function cloudGetAdminUsers(limitCount = 500): Promise<UserAccount[]> {
  const res = await cloudGetAdminUsersWithDiagnostics(limitCount, { includeSynthetic: false });
  if (res.users.length === 0 && res.lastError) {
    const err: any = new Error(res.lastError);
    if (res.permissionDenied) err.code = 'permission-denied';
    throw err;
  }
  return res.users;
}

export async function cloudGetUserTickets(userId: string, limitCount = 50): Promise<SupportTicket[]> {
  const snap = await getDocs(
    query(collection(db, 'tickets'), where('userId', '==', userId), limit(limitCount))
  );
  const list: SupportTicket[] = [];
  snap.forEach((d) => {
    const ticket = d.data() as SupportTicket;
    list.push({
      ...ticket,
      read: typeof ticket.read === 'boolean' ? ticket.read : ticket.status === 'resolved',
    });
  });
  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return list;
}

export async function cloudGetStaffTickets(
  staffUser: Pick<UserAccount, 'id' | 'email' | 'role' | 'dailySosQuota'>,
  limitCount = 250
): Promise<SupportTicket[]> {
  if (!staffUser?.id || staffUser.role !== 'staff') return [];
  const queries = buildStaffTicketQueries(staffUser, limitCount);
  const snaps = await Promise.all(
    queries.map((q) =>
      getDocs(q).catch((err) => {
        console.warn('Staff ticket scoped query failed:', err);
        return null;
      })
    )
  );
  const localSOS = readLocalSosInboxSafe();
  const merged = new Map<string, SupportTicket>();
  for (const snap of snaps) {
    if (!snap) continue;
    snap.forEach((d) => {
      const mapped = mapSupportTicketSnapshotDoc(d.id, d.data() as SupportTicket, localSOS);
      if (isTicketVisibleToStaff(mapped, staffUser)) {
        merged.set(mapped.id, mapped);
      }
    });
  }
  return sortSupportTicketsNewestFirst(Array.from(merged.values()));
}

export async function cloudGetAdminTickets(limitCount = 450): Promise<SupportTicket[]> {
  const ticketsRef = collection(db, 'tickets');
  // Intentionally omit Firestore `orderBy('createdAt')` so tickets with missing or
  // mismatched timestamps are NEVER silently excluded from Admin SOS queues.
  const snap = await getDocs(query(ticketsRef, limit(limitCount)));
  const localSOS = readLocalSosInboxSafe();
  const list: SupportTicket[] = [];
  snap.forEach((d) => {
    list.push(mapSupportTicketSnapshotDoc(d.id, d.data() as SupportTicket, localSOS));
  });
  return sortSupportTicketsNewestFirst(list);
}

export async function cloudGetAdminMedicalPayments(limitCount = 100): Promise<MedicalPaymentOrder[]> {
  const medRef = collection(db, 'medicalPayments');
  let snap;
  try {
    snap = await getDocs(query(medRef, orderBy('submittedAt', 'desc'), limit(limitCount)));
  } catch {
    snap = await getDocs(query(medRef, limit(limitCount)));
  }
  const list: MedicalPaymentOrder[] = [];
  snap.forEach((d) => list.push(d.data() as MedicalPaymentOrder));
  list.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  return list;
}

// ---------------- PART 2: ADMIN DAILY / PERIODIC FARM RECORDS ----------------

export async function cloudGetLatestDailyFarmRecord(): Promise<DailyFarmRecord | null> {
  const snap = await getDoc(doc(db, 'dailyFarmRecords', 'latest'));
  if (!snap.exists()) return null;
  const data = snap.data() as DailyFarmRecord;
  return data && data.id ? data : null;
}

export async function cloudGetDailyFarmRecords(limitCount = 45): Promise<DailyFarmRecord[]> {
  const ref = collection(db, 'dailyFarmRecords');
  let snap;
  try {
    snap = await getDocs(query(ref, orderBy('recordedAt', 'desc'), limit(limitCount + 15)));
  } catch {
    snap = await getDocs(query(ref, limit(limitCount + 15)));
  }
  const list: DailyFarmRecord[] = [];
  snap.forEach((d) => {
    if (d.id === 'latest' || d.id.startsWith('latest_') || d.id.startsWith('autoCreditLock_')) {
      return;
    }
    const data = d.data() as DailyFarmRecord;
    if (data && data.id) {
      list.push({
        ...data,
        shedId: data.shedId || 'ALL',
      });
    }
  });
  list.sort((a, b) => {
    const dateDiff = String(b.recordDate || '').localeCompare(String(a.recordDate || ''));
    if (dateDiff !== 0) return dateDiff;
    return new Date(b.recordedAt || 0).getTime() - new Date(a.recordedAt || 0).getTime();
  });
  return list.slice(0, limitCount);
}

/**
 * Records an actual daily or periodic farm performance entry from Admin Portal AND
 * automatically calculates & credits every eligible investor's 50/50 Mudarabah share
 * directly to their Wallet Balance with a transparent ledger/transaction entry.
 *
 * Strict Guarantees:
 * - Mandatory Shed selection (Shed-101 to Shed-105) + any valid past or current YYYY-MM-DD date (backdated catch-up supported; future dates blocked).
 * - Idempotent lock per (recordDate + shedId + periodType) prevents duplicate credits on double-click/slow internet.
 * - Uses ONLY additive `increment(...)` on `walletBalance` — NEVER resets, overwrites, or reduces any existing balance, hens, or history.
 * - Filters eligible investors strictly by the target shed AND strictly active on that selected recordDate (no retroactive profit before package purchase).
 * - Preserves newer `latest` / `latest_<shed>` pointers when submitting older backdated catch-up dates.
 */
export async function cloudSaveDailyFarmRecord(
  adminUser: UserAccount,
  input: DailyFarmRecordInput
): Promise<DailyFarmRecord> {
  if (adminUser.role !== 'admin') {
    throw new Error('Only Admin can record daily/periodic farm figures.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = nowIso.slice(0, 10);

  const targetCheck = validateDailyFarmEntryTarget(input.shedId, input.recordDate, todayStr);
  if (!targetCheck.valid || !targetCheck.shedId || !targetCheck.recordDate) {
    throw new Error(targetCheck.errorEn || 'Please select a valid Shed (Shed 101 to Shed 105) and date.');
  }

  if ((Number(input.aliveHensCount) || 0) <= 0) {
    throw new Error('Alive hens count must be greater than 0.');
  }

  const calc = calculateDailyFarmRecordFinancials(input);
  const cleanDate = targetCheck.recordDate;
  const targetShedId = targetCheck.shedId;
  const shedSlug = targetShedId.replace(/[^A-Za-z0-9_-]/g, '');
  const periodType: 'daily' | 'periodic' = input.periodType === 'periodic' ? 'periodic' : 'daily';

  const recordId =
    `DFR-${cleanDate}-${shedSlug}-` + Date.now().toString(36).toUpperCase().slice(-5);

  // Idempotency lock: prevent duplicate daily auto-credit for the same shed & date
  const lockKey =
    periodType === 'daily'
      ? `autoCreditLock_${cleanDate}_${shedSlug}`
      : `autoCreditLock_${cleanDate}_${shedSlug}_periodic_${Date.now().toString(36)}`;
  const lockRef = doc(db, 'dailyFarmRecords', lockKey);

  await runTransaction(db, async (tx) => {
    const existingLock = await tx.get(lockRef);
    if (existingLock.exists()) {
      throw new Error(
        `A daily farm entry for ${targetShedId} on ${cleanDate} has already been published and auto-credited to wallets. Duplicate credits are prevented.`
      );
    }
    tx.set(lockRef, {
      id: lockKey,
      recordId,
      recordDate: cleanDate,
      shedId: targetShedId,
      periodType,
      lockedAt: nowIso,
      lockedBy: adminUser.email || adminUser.fullName,
    });
  });

  try {
    // 1. Fetch all users & current undistributed profit reserve once to compute exact shed-specific 50/50 Mudarabah distributions
    const [usersSnap, currentReserve] = await Promise.all([
      getDocs(collection(db, 'users')),
      cloudGetMudarabahReserve(),
    ]);
    const allUsers: UserAccount[] = [];
    const usersById = new Map<string, UserAccount>();
    usersSnap.forEach((uDoc) => {
      const rawData = uDoc.data() as UserAccount;
      const uData: UserAccount = {
        ...rawData,
        id: rawData?.id || uDoc.id,
        packages: normalizePackagesList<PurchasedPackage>(rawData?.packages),
      };
      allUsers.push(uData);
      usersById.set(uData.id, uData);
    });

    const draftRecord: DailyFarmRecord = {
      id: recordId,
      shedId: targetShedId,
      recordDate: cleanDate,
      periodType,
      periodLabel:
        input.periodLabel?.trim() ||
        `${cleanDate} • ${targetShedId} (${periodType === 'periodic' ? 'Periodic' : 'Daily'} Farm Record)`,
      aliveHensCount: calc.aliveHensCount,
      naturalMortalityCount: calc.naturalMortalityCount,
      eggsProduced: calc.eggsProduced,
      eggsSold: calc.eggsSold,
      eggMarketPricePkr: calc.eggMarketPricePkr,
      otherFarmIncomePkr: calc.otherFarmIncomePkr,
      eggSalesRevenuePkr: calc.eggSalesRevenuePkr,
      grossRevenuePkr: calc.grossRevenuePkr,
      feedCostPkr: calc.feedCostPkr,
      medicineVaccineCostPkr: calc.medicineVaccineCostPkr,
      staffSalariesPkr: calc.staffSalariesPkr,
      otherFarmExpensesPkr: calc.otherFarmExpensesPkr,
      naturalMortalityLossAdjustmentPkr: calc.naturalMortalityLossAdjustmentPkr,
      totalExpensesPkr: calc.totalExpensesPkr,
      netProfitOrLossPkr: calc.netProfitOrLossPkr,
      outcome: calc.outcome,
      mudaribSharePkr: calc.mudaribSharePkr,
      investorPoolSharePkr: calc.investorPoolSharePkr,
      investorProfitPerAliveHenPkr: calc.investorProfitPerAliveHenPkr,
      netProfitOrLossPerAliveHenPkr: calc.netProfitOrLossPerAliveHenPkr,
      netProfitOrLossPerEggPkr: calc.netProfitOrLossPerEggPkr,
      investorProfitPerEggPkr: calc.investorProfitPerEggPkr,
      eggsProducedPerAliveHen: calc.eggsProducedPerAliveHen,
      mudaribNegligenceRecorded: Boolean(input.mudaribNegligenceRecorded),
      negligenceNote: input.negligenceNote?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      recordedAt: nowIso,
      recordedBy: adminUser.email || adminUser.fullName,
    };

    const plan = calculateDailyAutoDistributions(
      draftRecord,
      allUsers,
      now,
      Number(currentReserve.balancePkr) || 0
    );

    const finalRecord: DailyFarmRecord = {
      ...draftRecord,
      reserveOffsetUsedPkr: plan.reserveOffsetUsedPkr,
      investorCapitalLossPoolPkr: plan.investorCapitalLossPoolPkr,
      mudaribLiabilityPkr: plan.mudaribLiabilityPkr,
      heavyMortalityTriggered: plan.heavyMortalityTriggered,
      totalWalletDeductedPkr: plan.totalWalletDeductionPkr,
      totalCapitalDeductedPkr: plan.totalCapitalLossDeductionPkr,
      totalHensReduced: plan.totalHensReduced,
      autoCreditedInvestorsCount: plan.eligibleInvestorsCount,
      totalAutoCreditedPkr: plan.totalWalletCreditPkr,
      autoCreditedAt: nowIso,
    };

    // 2. Commit DailyFarmRecord + latest pointers (only overwrite latest pointers if cleanDate is >= existing latest recordDate so backdated catch-up entries never clobber newer dates!)
    const [existingGlobalLatestSnap, existingShedLatestSnap] = await Promise.all([
      getDoc(doc(db, 'dailyFarmRecords', 'latest')),
      getDoc(doc(db, 'dailyFarmRecords', `latest_${shedSlug}`)),
    ]);

    const existingGlobalLatestDate = existingGlobalLatestSnap.exists()
      ? String(existingGlobalLatestSnap.data()?.recordDate || '')
      : '';
    const existingShedLatestDate = existingShedLatestSnap.exists()
      ? String(existingShedLatestSnap.data()?.recordDate || '')
      : '';

    const shouldUpdateGlobalLatest = !existingGlobalLatestDate || cleanDate >= existingGlobalLatestDate;
    const shouldUpdateShedLatest = !existingShedLatestDate || cleanDate >= existingShedLatestDate;

    const payload = sanitizeFirestorePayload(finalRecord);
    const metaBatch = writeBatch(db);
    metaBatch.set(doc(db, 'dailyFarmRecords', recordId), payload);
    if (shouldUpdateGlobalLatest) {
      metaBatch.set(doc(db, 'dailyFarmRecords', 'latest'), payload);
    }
    if (shouldUpdateShedLatest) {
      metaBatch.set(doc(db, 'dailyFarmRecords', `latest_${shedSlug}`), payload);
      const shedUpdatePayload: Record<string, any> = {
        id: targetShedId,
        dailyEggCollection: calc.eggsProduced,
        lastUpdated: nowIso,
      };
      if (calc.naturalMortalityCount > 0) {
        shedUpdatePayload.totalHens = calc.aliveHensCount;
        shedUpdatePayload.mortalityCount = increment(calc.naturalMortalityCount);
      }
      metaBatch.set(doc(db, 'sheds', targetShedId), shedUpdatePayload, { merge: true });
    }
    // Deduct normal operational loss from undistributed profit reserve first (never touches user walletBalance)
    if (plan.reserveOffsetUsedPkr > 0) {
      const nextReserve: MudarabahReserveState = {
        id: 'default',
        balancePkr: plan.reserveAfterPkr,
        totalContributionsPkr: Number(currentReserve.totalContributionsPkr) || 0,
        totalLossOffsetsPkr:
          Math.round(((Number(currentReserve.totalLossOffsetsPkr) || 0) + plan.reserveOffsetUsedPkr) * 100) /
          100,
        lastUpdatedAt: nowIso,
        lastUpdatedBy: adminUser.email || adminUser.fullName,
        notes: `Daily Mudarabah loss offset for ${targetShedId} (${cleanDate}): -Rs. ${plan.reserveOffsetUsedPkr.toLocaleString()}`,
      };
      metaBatch.set(doc(db, 'mudarabahReserve', 'default'), sanitizeFirestorePayload(nextReserve));
    }
    await metaBatch.commit();

    // 3. Automatically credit each eligible investor's wallet (or record post-reserve capital loss) & write clear ledger entry
    // Chunked at 180 investors (<= 360 Firestore ops per batch, well under 500-op Firestore limit)
    const CHUNK_SIZE = 180;
    for (let i = 0; i < plan.allocations.length; i += CHUNK_SIZE) {
      const slice = plan.allocations.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const alloc of slice) {
        const ledgerId =
          periodType === 'daily'
            ? `autoDaily_${cleanDate}_${shedSlug}_${alloc.userId}`
            : `autoPeriodic_${recordId}_${alloc.userId}`;

        const ledgerEntry: EggCollectionRecord = {
          id: ledgerId,
          userId: alloc.userId,
          timestamp: nowIso,
          date: cleanDate,
          shedId: targetShedId,
          hensCount: alloc.activeHensInShed,
          eggsCollected: alloc.eggsShare,
          cashEarned: alloc.walletCreditPkr,
          finalCredit: alloc.walletCreditPkr,
          shedLossDeduction: alloc.proportionalLossNotePkr,
          walletDeductionPkr: alloc.walletDeductionPkr > 0 ? alloc.walletDeductionPkr : undefined,
          walletBalanceAfterPkr:
            alloc.walletDeductionPkr > 0 || alloc.walletCreditPkr > 0
              ? alloc.walletBalanceAfterPkr
              : undefined,
          capitalLossDeductionPkr: alloc.capitalLossDeductionPkr,
          hensReduced: alloc.hensReduced > 0 ? alloc.hensReduced : undefined,
          capitalAdjustmentReason: alloc.capitalAdjustmentReason,
          reserveOffsetAppliedPkr: plan.reserveOffsetUsedPkr,
          dailyFarmRecordId: recordId,
          dailyFarmRecordDate: cleanDate,
          farmOutcome: finalRecord.outcome,
          farmGrossRevenuePkr: finalRecord.grossRevenuePkr,
          farmTotalExpensesPkr: finalRecord.totalExpensesPkr,
          farmNetProfitOrLossPkr: finalRecord.netProfitOrLossPkr,
          farmEggMarketPricePkr: finalRecord.eggMarketPricePkr,
          mudarabahInvestorPoolPkr: finalRecord.investorPoolSharePkr,
          mudarabahMudaribSharePkr: finalRecord.mudaribSharePkr,
          mudarabahBasis: 'actual_farm_record',
          autoCredited: true,
          activeCapitalInShedPkr: alloc.activeCapitalInShedPkr,
          activeDays: alloc.activeDays,
          shareRatio: alloc.shareRatio,
        };

        batch.set(doc(db, 'collections', ledgerId), sanitizeFirestorePayload(ledgerEntry));

        const userRef = doc(db, 'users', alloc.userId);
        const userUpdate: Record<string, any> = {
          lastEggCollectionAt: nowIso,
        };

        if (alloc.walletCreditPkr > 0) {
          // Profit Day: strictly additive credit to walletBalance
          userUpdate.walletBalance = increment(alloc.walletCreditPkr);
        } else if (alloc.walletDeductionPkr > 0) {
          // Loss Day: deduct investor's loss share from walletBalance first (may reach 0 or negative -Rs. ...)
          userUpdate.walletBalance = increment(-alloc.walletDeductionPkr);
        }

        if (alloc.hensReduced > 0 || alloc.capitalLossDeductionPkr > 0) {
          const targetUser = usersById.get(alloc.userId);
          if (targetUser) {
            const red = applyShedCapitalAndHenReductionToUser(
              targetUser,
              targetShedId,
              alloc.hensReduced,
              alloc.capitalLossDeductionPkr,
              now
            );
            if (Array.isArray(targetUser.packages) && targetUser.packages.length > 0) {
              userUpdate.packages = sanitizeFirestorePayload(red.updatedPackages);
              userUpdate.activeHens = red.updatedActiveHens;
            } else {
              userUpdate.activeHens = red.updatedActiveHens;
            }
            // Only record unreduced capital loss remainder in capitalLossAdjustmentsTotal so capital is never double-deducted
            const unreducedCapRemainder = Math.max(
              0,
              Math.round((alloc.capitalLossDeductionPkr - red.actualCapitalReducedPkr) * 100) / 100
            );
            if (unreducedCapRemainder > 0) {
              userUpdate.capitalLossAdjustmentsTotal = increment(unreducedCapRemainder);
            }
          } else if (alloc.capitalLossDeductionPkr > 0) {
            userUpdate.capitalLossAdjustmentsTotal = increment(alloc.capitalLossDeductionPkr);
          }
        }

        batch.update(userRef, userUpdate);
      }

      await batch.commit();
    }

    return finalRecord;
  } catch (err) {
    // Release idempotency lock only if record commit failed before completion
    try {
      await deleteDoc(lockRef);
    } catch {
      // Ignore cleanup errors
    }
    throw err;
  }
}

// ---------------- PART 3: MUDARABAH AGREEMENT ACCEPTANCE (ADDITIVE ONLY) ----------------

/**
 * Records a user's acceptance of the Shariah 50/50 Mudarabah Agreement.
 * Strictly uses targeted updateDoc — NEVER overwrites walletBalance, activeHens, or packages.
 */
export async function cloudAcceptMudarabahAgreement(
  userId: string,
  version: string
): Promise<{ acceptedAt: string; version: string }> {
  const cleanUserId = (userId || '').trim();
  const cleanVersion = (version || '').trim();
  if (!cleanUserId) throw new Error('User ID is required to record agreement acceptance.');
  if (!cleanVersion) throw new Error('Agreement version is required.');

  const acceptedAt = new Date().toISOString();
  const userRef = doc(db, 'users', cleanUserId);
  await updateDoc(userRef, {
    mudarabahAgreementAcceptedAt: acceptedAt,
    mudarabahAgreementVersion: cleanVersion,
  });

  return { acceptedAt, version: cleanVersion };
}

// ---------------- ADMIN REAL-TIME ALERTS & LIVE CAPITAL EXIT NOTICES QUEUE ----------------

export async function cloudGetAdminAlerts(limitCount = 50): Promise<AdminNotification[]> {
  const ref = collection(db, 'adminAlerts');
  let snap;
  try {
    snap = await getDocs(query(ref, orderBy('createdAt', 'desc'), limit(limitCount)));
  } catch {
    snap = await getDocs(query(ref, limit(limitCount)));
  }
  const list: AdminNotification[] = [];
  snap.forEach((d) => {
    const data = d.data() as AdminNotification;
    if (data && data.id) list.push(data);
  });
  list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return list;
}

/**
 * Bounded real-time listener for persistent Admin Alerts (capital exit submissions, cancellations, withdrawals).
 */
export function subscribeToAdminAlerts(
  onUpdate: (alerts: AdminNotification[]) => void,
  limitCount = 50
): Unsubscribe {
  const q = query(collection(db, 'adminAlerts'), orderBy('createdAt', 'desc'), limit(limitCount));
  return onSnapshot(
    q,
    (snap) => {
      const list: AdminNotification[] = [];
      snap.forEach((d) => {
        const data = d.data() as AdminNotification;
        if (data && data.id) list.push(data);
      });
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      onUpdate(list);
    },
    (err) => {
      console.warn('subscribeToAdminAlerts listener error:', err);
    }
  );
}

/**
 * Bounded real-time listener for all Capital Exit Notices so both past/existing active notices
 * and newly submitted/cancelled/settled notices appear live in Admin Portal.
 */
export function subscribeToAdminCapitalExits(
  onUpdate: (notices: CapitalExitRequest[]) => void,
  limitCount = 120
): Unsubscribe {
  const q = query(
    collection(db, 'capitalExitRequests'),
    orderBy('requestedAt', 'desc'),
    limit(limitCount)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CapitalExitRequest[] = [];
      snap.forEach((d) => {
        const data = d.data() as CapitalExitRequest;
        if (data && data.id) list.push(data);
      });
      list.sort((a, b) => new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime());
      onUpdate(list);
    },
    (err) => {
      console.warn('subscribeToAdminCapitalExits listener error:', err);
    }
  );
}

export async function cloudMarkAdminAlertRead(
  alertId: string,
  adminUser: Pick<UserAccount, 'email' | 'fullName'>
): Promise<void> {
  const cleanId = (alertId || '').trim();
  if (!cleanId) return;
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, 'adminAlerts', cleanId), {
    read: true,
    readAt: nowIso,
    readBy: adminUser.email || adminUser.fullName || 'admin',
  });
}

export async function cloudMarkAllAdminAlertsRead(
  alertIds: string[],
  adminUser: Pick<UserAccount, 'email' | 'fullName'>
): Promise<void> {
  const validIds = (alertIds || []).map((id) => (id || '').trim()).filter(Boolean);
  if (validIds.length === 0) return;
  const nowIso = new Date().toISOString();
  const readBy = adminUser.email || adminUser.fullName || 'admin';
  const batch = writeBatch(db);
  for (const id of validIds.slice(0, 400)) {
    batch.update(doc(db, 'adminAlerts', id), {
      read: true,
      readAt: nowIso,
      readBy,
    });
  }
  await batch.commit();
}

// ---------------- SMART LOCAL CACHE VERSION CHECK (app_config/version) ----------------

/**
 * Reads ONLY the single `app_config/version` document (1 Firestore read).
 * Users compare `version` & `last_updated` against localStorage before fetching
 * any general/non-financial app config (banners, farm profile, payment settings/methods).
 */
export async function cloudGetAppConfigVersion(): Promise<AppConfigVersionDoc> {
  const ref = doc(db, 'app_config', 'version');
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return normalizeAppConfigVersion(snap.data());
  }
  return { ...DEFAULT_APP_CONFIG_VERSION };
}

/**
 * Increments `version` and updates `last_updated` on `app_config/version` whenever
 * Admin updates general/non-financial content so all users' localStorage caches auto-refresh.
 */
export async function cloudBumpAppConfigVersion(options?: {
  updatedBy?: string;
  updatedSection?: string;
}): Promise<AppConfigVersionDoc> {
  const ref = doc(db, 'app_config', 'version');
  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists() ? normalizeAppConfigVersion(snap.data()) : null;
    const next = buildNextAppConfigVersion(current, options);
    tx.set(ref, next, { merge: true });
    return next;
  });
}

// ======================================================================================
// STAFF MANAGEMENT (ADMIN REGISTRATION, STATUS TOGGLE) & MESSENGER SOS (SEEN + LOCK + RS. 50 BONUS)
// ======================================================================================

export async function cloudRegisterStaffMember(
  adminUser: UserAccount,
  input: {
    fullName?: string;
    email: string;
    phone: string;
    password: string;
    active: boolean;
  }
): Promise<UserAccount> {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new Error('Only the Farm Admin can register staff accounts.');
  }

  const validation = validateStaffRegistrationInput(input);
  if (!validation.valid) {
    throw new Error(validation.errorEn || 'Invalid staff details.');
  }

  const usersRef = collection(db, 'users');
  const cleanEmail = validation.cleanEmail;
  const normalizedPhone = validation.normalizedPhone;
  const cleanPhone = input.phone.trim();
  const last10 = normalizedPhone.length >= 10 ? normalizedPhone.slice(-10) : normalizedPhone;

  // Bounded uniqueness checks (no full collection scans)
  const [emailSnap, staffPhoneSnap, exactPhoneSnap] = await Promise.all([
    getDocs(query(usersRef, where('email', '==', cleanEmail), limit(1))),
    getDocs(query(usersRef, where('staffNormalizedPhone', '==', normalizedPhone), limit(1))),
    getDocs(query(usersRef, where('phone', '==', cleanPhone), limit(1))),
  ]);

  if (!emailSnap.empty) {
    throw new Error('An account with this Gmail address already exists.');
  }
  if (!staffPhoneSnap.empty || !exactPhoneSnap.empty) {
    throw new Error('An account with this phone number already exists.');
  }

  const nowIso = new Date().toISOString();
  const staffId =
    'STF-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900);
  const referralCode = generateStaffReferralCode(validation.cleanName);

  const staffDoc: UserAccount & { phoneNormalized: string } = {
    id: staffId,
    email: cleanEmail,
    password: input.password.trim(),
    fullName: validation.cleanName,
    phone: cleanPhone,
    phoneNormalized: last10,
    staffNormalizedPhone: normalizedPhone,
    easypaisaTitle: validation.cleanName,
    easypaisaNumber: cleanPhone,
    role: 'staff',
    status: input.active ? 'active' : 'suspended',
    staffActive: input.active,
    verificationStatus: 'pending_profile',
    walletBalance: 0,
    staffInviteWalletBalance: 0,
    staffSosWalletBalance: 0,
    staffCommissionRatePct: STAFF_INVITE_COMMISSION_RATE_PCT,
    staffSolvedTicketsCount: 0,
    staffRegisteredBy: adminUser.email || adminUser.id,
    staffRegisteredAt: nowIso,
    activeHens: 0,
    referralCode,
    createdAt: nowIso,
    packages: [],
  };

  await setDoc(doc(db, 'users', staffId), sanitizeFirestorePayload(staffDoc));
  return staffDoc;
}

export async function cloudGetStaffMembers(limitCount: number = 100): Promise<UserAccount[]> {
  const q = query(collection(db, 'users'), where('role', '==', 'staff'), limit(limitCount));
  const snap = await getDocs(q);
  const list: UserAccount[] = [];
  snap.forEach((d) => {
    const data = d.data() as UserAccount;
    list.push({
      ...data,
      id: data.id || d.id,
      packages: normalizePackagesList<PurchasedPackage>(data?.packages),
      staffActive: data.staffActive !== false && data.status !== 'suspended' && data.status !== 'banned',
      staffInviteWalletBalance: Number(data.staffInviteWalletBalance ?? 0),
      staffSosWalletBalance: Number(data.staffSosWalletBalance ?? 0),
      staffCommissionRatePct: Number(data.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT),
      staffSolvedTicketsCount: Number(data.staffSolvedTicketsCount ?? 0),
      sosRewardRate: resolveStaffSosRewardRate(data),
      dailySosQuota: normalizeDailySosQuota(data.dailySosQuota),
    });
  });
  list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return list;
}

/**
 * Bounded real-time listener for all staff accounts (Admin Panel Manage Staff & Verification).
 */
export function subscribeToStaffMembers(
  callback: (staffList: UserAccount[]) => void,
  limitCount: number = 100,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'users'), where('role', '==', 'staff'), limit(limitCount));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: UserAccount[] = [];
      snapshot.forEach((d) => {
        const data = d.data() as UserAccount;
        list.push({
          ...data,
          id: data.id || d.id,
          staffActive:
            data.staffActive !== false && data.status !== 'suspended' && data.status !== 'banned',
          staffInviteWalletBalance: Number(data.staffInviteWalletBalance ?? 0),
          staffSosWalletBalance: Number(data.staffSosWalletBalance ?? 0),
          staffCommissionRatePct: Number(
            data.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT
          ),
          staffSolvedTicketsCount: Number(data.staffSolvedTicketsCount ?? 0),
          sosRewardRate: resolveStaffSosRewardRate(data),
          dailySosQuota: normalizeDailySosQuota(data.dailySosQuota),
        });
      });
      list.sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
      callback(list);
    },
    (err) => {
      console.warn('Staff members listener error:', err);
      onError?.(err);
    }
  );
}

/**
 * Single-document real-time listener for a user/staff profile so Admin changes to
 * sosRewardRate, dailySosQuota, status, statusReason, and wallet balances sync instantly.
 */
export function subscribeToUserProfile(
  userId: string,
  callback: (user: UserAccount | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const cleanId = String(userId || '').trim();
  if (!cleanId) {
    callback(null);
    return () => {};
  }
  const ref = doc(db, 'users', cleanId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      const data = snap.data() as UserAccount;
      if (data.role === 'staff') {
        callback({
          ...data,
          id: data.id || snap.id,
          staffActive:
            data.staffActive !== false && data.status !== 'suspended' && data.status !== 'banned',
          staffInviteWalletBalance: Number(data.staffInviteWalletBalance ?? 0),
          staffSosWalletBalance: Number(data.staffSosWalletBalance ?? 0),
          staffCommissionRatePct: Number(
            data.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT
          ),
          staffSolvedTicketsCount: Number(data.staffSolvedTicketsCount ?? 0),
          sosRewardRate: resolveStaffSosRewardRate(data),
          dailySosQuota: normalizeDailySosQuota(data.dailySosQuota),
        });
        return;
      }
      callback({ ...data, id: data.id || snap.id });
    },
    (err) => {
      console.warn('User profile listener error:', err);
      onError?.(err);
    }
  );
}

export async function cloudUpdateStaffStatus(
  adminUser: UserAccount,
  staffId: string,
  active: boolean
): Promise<UserAccount> {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new Error('Only the Farm Admin can update staff status.');
  }
  const ref = doc(db, 'users', staffId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error('Staff account not found.');
  }
  const existing = snap.data() as UserAccount;
  if (existing.role !== 'staff') {
    throw new Error('Target account is not a staff member.');
  }
  const nowIso = new Date().toISOString();
  const patch = {
    staffActive: active,
    status: active ? ('active' as const) : ('suspended' as const),
    statusUpdatedAt: nowIso,
    statusUpdatedBy: adminUser.email || adminUser.id,
    ...(active
      ? { statusReason: '', suspendedReason: '', suspendedAt: null }
      : { suspendedAt: nowIso, suspendedReason: existing.suspendedReason || 'Suspended by Admin' }),
  };
  await updateDoc(ref, sanitizeFirestorePayload(patch));
  return {
    ...existing,
    ...patch,
    suspendedAt: active ? undefined : (patch.suspendedAt ?? undefined),
    staffInviteWalletBalance: Number(existing.staffInviteWalletBalance ?? 0),
    staffSosWalletBalance: Number(existing.staffSosWalletBalance ?? 0),
    staffCommissionRatePct: Number(existing.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT),
    staffSolvedTicketsCount: Number(existing.staffSolvedTicketsCount ?? 0),
    sosRewardRate: resolveStaffSosRewardRate(existing),
    dailySosQuota: normalizeDailySosQuota(existing.dailySosQuota),
  };
}

/**
 * Persists dynamic per-staff management controls (SOS Reward Rate, Daily Personal Quota,
 * Account Status: Active / Suspend / Block, and optional Reason/Note) directly to Firestore.
 */
export async function cloudUpdateStaffSettings(
  adminUser: UserAccount,
  staffId: string,
  input: {
    sosRewardRate: number;
    dailySosQuota: number;
    controlState: StaffAccountControlState;
    statusReason?: string;
  }
): Promise<UserAccount> {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new Error('Only the Farm Admin can update staff settings.');
  }
  const validation = validateStaffManagementSettingsInput(input);
  if (!validation.valid) {
    throw new Error(validation.errorEn || 'Invalid staff settings.');
  }

  const ref = doc(db, 'users', staffId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error('Staff account not found.');
  }
  const existing = snap.data() as UserAccount;
  if (existing.role !== 'staff') {
    throw new Error('Target account is not a staff member.');
  }

  const nowIso = new Date().toISOString();
  const isActivating = validation.controlState === 'active';
  const isSuspending = validation.controlState === 'suspended';
  const patch = {
    sosRewardRate: validation.cleanRewardRate,
    dailySosQuota: validation.cleanDailyQuota,
    status: validation.cleanStatus,
    staffActive: validation.cleanStaffActive,
    statusReason: isActivating ? '' : validation.cleanStatusReason,
    ...(isActivating
      ? { suspendedReason: '', suspendedAt: null }
      : isSuspending
      ? {
          suspendedReason: validation.cleanStatusReason || 'Suspended by Admin',
          suspendedAt: existing.suspendedAt || nowIso,
        }
      : {}),
    statusUpdatedAt: nowIso,
    statusUpdatedBy: adminUser.email || adminUser.id,
  };

  await updateDoc(ref, sanitizeFirestorePayload(patch));

  return {
    ...existing,
    ...patch,
    suspendedAt: isActivating ? undefined : isSuspending ? existing.suspendedAt || nowIso : existing.suspendedAt,
    id: existing.id || snap.id,
    staffInviteWalletBalance: Number(existing.staffInviteWalletBalance ?? 0),
    staffSosWalletBalance: Number(existing.staffSosWalletBalance ?? 0),
    staffCommissionRatePct: Number(existing.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT),
    staffSolvedTicketsCount: Number(existing.staffSolvedTicketsCount ?? 0),
  };
}

/**
 * User sends a follow-up message in an existing Messenger-style Help/SOS thread.
 */
export async function cloudSendUserTicketMessage(
  user: UserAccount,
  ticketId: string,
  text: string
): Promise<SupportTicket> {
  const cleanText = (text || '').trim();
  if (!cleanText) {
    throw new Error('Please write a message before sending.');
  }
  const tRef = doc(db, 'tickets', ticketId);
  const nowIso = new Date().toISOString();

  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(tRef);
    if (!snap.exists()) {
      throw new Error('Support conversation not found.');
    }
    const existing = snap.data() as SupportTicket;
    if (existing.userId !== user.id) {
      throw new Error('You can only message your own support conversations.');
    }
    if (existing.status === 'resolved') {
      throw new Error('This conversation is already marked Solved. Please open a new SOS inquiry.');
    }

    const prevMessages = normalizeTicketMessages(existing);
    const nextMsg: SupportTicketMessage = {
      id: `MSG-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      senderRole: 'user',
      senderId: user.id,
      senderName: user.fullName || user.email,
      text: cleanText,
      createdAt: nowIso,
    };

    const updatedMessages = [...prevMessages, nextMsg];
    const patch = {
      messages: updatedMessages,
      seenByStaff: false,
      read: false,
      lastActivityAt: nowIso,
    };

    tx.update(tRef, sanitizeFirestorePayload(patch));
    return {
      ...existing,
      ...patch,
    };
  });
}

/**
 * Staff opens an SOS conversation -> marks unseen user messages as "Seen" so the user
 * immediately sees the Seen delivery status in Messenger-style Help / SOS.
 */
export async function cloudMarkTicketSeenByStaff(
  staffUser: UserAccount,
  ticketId: string
): Promise<SupportTicket | null> {
  if (!staffUser || (staffUser.role !== 'staff' && staffUser.role !== 'admin')) {
    return null;
  }
  const tRef = doc(db, 'tickets', ticketId);
  const nowIso = new Date().toISOString();

  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(tRef);
    if (!snap.exists()) return null;
    const existing = snap.data() as SupportTicket;

    // Never allow another staff member to mark/touch a ticket locked to someone else
    if (
      staffUser.role === 'staff' &&
      existing.assignedStaffId &&
      normalizeParticipantKey(existing.assignedStaffId) !== normalizeParticipantKey(staffUser.id)
    ) {
      return null;
    }

    const prevMessages = normalizeTicketMessages(existing);
    const hasUnseenUserMsg = prevMessages.some(
      (m) => m.senderRole === 'user' && !m.seenByStaffAt
    );

    if (!hasUnseenUserMsg && existing.seenByStaff && existing.read) {
      return { ...existing, messages: prevMessages };
    }

    const updatedMessages = prevMessages.map((m) =>
      m.senderRole === 'user' && !m.seenByStaffAt ? { ...m, seenByStaffAt: nowIso } : m
    );

    const patch = {
      messages: updatedMessages,
      seenByStaff: true,
      seenByStaffAt: nowIso,
      seenByStaffName: staffUser.fullName || staffUser.email,
      read: true,
    };

    tx.update(tRef, sanitizeFirestorePayload(patch));
    return {
      ...existing,
      ...patch,
    };
  });
}

/**
 * Atomic Lock-on-Open Transaction for Staff SOS Messenger Queue:
 * - As soon as a staff member clicks "Open" on an unassigned SOS ticket, this atomically locks
 *   `assignedStaffId` / `assignedStaffName` / `assignedAt` to that staff member, moves status to
 *   `in_progress`, and marks user messages as Seen.
 * - If another staff member already locked it first (even milliseconds earlier), throws immediately
 *   with "Locked by [Staff Name]" so other staff can NEVER open or reply to it.
 */
export async function cloudStaffOpenAndLockTicket(
  staffUser: UserAccount,
  ticketId: string
): Promise<SupportTicket> {
  if (!staffUser || staffUser.role !== 'staff') {
    throw new Error('Only active staff accounts can open and lock SOS tickets.');
  }
  if (!isStaffAccountActive(staffUser)) {
    throw new Error('Your staff account is inactive. Please contact Admin.');
  }

  const tRef = doc(db, 'tickets', ticketId);
  const staffRef = doc(db, 'users', staffUser.id);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  return await runTransaction(db, async (tx) => {
    const [snap, staffSnap] = await Promise.all([tx.get(tRef), tx.get(staffRef)]);
    if (!snap.exists()) {
      throw new Error('Support inquiry not found.');
    }
    if (!staffSnap.exists()) {
      throw new Error('Staff account record not found.');
    }
    const freshStaff = staffSnap.data() as UserAccount;
    if (isStaffBlocked(freshStaff)) {
      throw new Error('Your staff account has been blocked by the Farm Admin.');
    }
    if (isStaffSuspended(freshStaff) || !isStaffAccountActive(freshStaff)) {
      throw new Error('Your ID is suspended. You cannot claim or lock new SOS tickets.');
    }
    if (!isStaffVerified(freshStaff)) {
      throw new Error(
        'Face verification required. Complete Profile Photo & Live Selfie verification and wait for Admin approval before claiming SOS tickets.'
      );
    }
    const existing = snap.data() as SupportTicket;
    const claimCheck = evaluateClaimEligibility(existing, freshStaff, nowMs);
    if (!claimCheck.allowed) {
      throw new Error(
        claimCheck.errorEn || 'This SOS ticket has already been claimed or your daily quota is full.'
      );
    }

    const prevMessages = normalizeTicketMessages(existing);
    const updatedMessages = prevMessages.map((m) =>
      m.senderRole === 'user' && !m.seenByStaffAt ? { ...m, seenByStaffAt: nowIso } : m
    );

    // Solved ticket owned by this staff: allow read-only open without mutating assignment
    if (isTicketSolvedStatus(existing.status)) {
      return {
        ...existing,
        messages: prevMessages,
      };
    }

    const staffDisplayName = freshStaff.fullName || freshStaff.email || staffUser.fullName || staffUser.email;
    const lockedByStaffId = existing.lockedByStaffId || existing.assignedStaffId || staffUser.id;
    const lockedByStaffIdLower =
      existing.lockedByStaffIdLower || normalizeStaffKey(lockedByStaffId) || undefined;
    const lockedAt = existing.lockedAt || existing.assignedAt || nowIso;
    const assignedStaffId = existing.assignedStaffId || lockedByStaffId;
    const assignedStaffName = existing.assignedStaffName || staffDisplayName;
    const assignedStaffEmail = existing.assignedStaffEmail || freshStaff.email || staffUser.email;
    const assignedStaffEmailLower =
      existing.assignedStaffEmailLower || normalizeStaffKey(assignedStaffEmail) || undefined;
    const assignedAt = existing.assignedAt || lockedAt;

    const patch: Partial<SupportTicket> = {
      messages: updatedMessages,
      lockedByStaffId,
      lockedByStaffIdLower,
      lockedAt,
      claimedAt: existing.claimedAt || lockedAt,
      assignedStaffId,
      assignedStaffName,
      assignedStaffEmail,
      assignedStaffEmailLower,
      assignedAt,
      // Start a fresh 3-minute reply SLA timer when a staff member newly claims an unreplied ticket
      ...(claimCheck.isNewClaim && !hasStaffOrAdminReply(existing)
        ? {
            responseDeadlineAt: computeResponseDeadlineAt(nowMs),
            sla_breached: false,
            slaCleared: false,
          }
        : {}),
      // Keep status 'locked' on fresh claim; preserve 'in_progress' if already replied
      status: existing.status === 'in_progress' ? 'in_progress' : 'locked',
      seenByStaff: true,
      seenByStaffAt: existing.seenByStaffAt || nowIso,
      seenByStaffName: existing.seenByStaffName || staffDisplayName,
      read: true,
    };

    tx.update(tRef, sanitizeFirestorePayload(patch));

    // Atomically increment this staff member's PKT daily claim counter ONLY on a new claim
    if (claimCheck.isNewClaim) {
      const nextCounters = getNextDailyQuotaCounters(freshStaff, 'claim', nowMs);
      tx.update(staffRef, sanitizeFirestorePayload(nextCounters));
    }

    return {
      ...existing,
      ...patch,
    };
  });
}

/**
 * Admin-only Unlock / Reassign SOS Ticket so no locked ticket ever gets stuck permanently.
 * - Unlock (targetStaff omitted): clears assignedStaffId/Name/Email/At and returns ticket to `open`.
 * - Reassign (targetStaff provided): transfers lock cleanly to the chosen active staff member.
 */
export async function cloudAdminUnlockOrReassignTicket(
  adminUser: UserAccount,
  ticketId: string,
  targetStaff?: UserAccount | null
): Promise<SupportTicket> {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new Error('Only the Farm Admin can unlock or reassign an SOS ticket.');
  }

  const tRef = doc(db, 'tickets', ticketId);
  const nowIso = new Date().toISOString();

  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(tRef);
    if (!snap.exists()) {
      throw new Error('Support inquiry not found.');
    }
    const existing = snap.data() as SupportTicket;

    const check = evaluateAdminTicketUnlockOrReassign(existing, adminUser, targetStaff);
    if (!check.allowed) {
      throw new Error(check.errorEn || 'Cannot unlock or reassign this ticket.');
    }

    if (check.mode === 'unlock') {
      const freshDeadline = computeResponseDeadlineAt(nowIso);
      tx.update(tRef, {
        lockedByStaffId: null,
        lockedByStaffIdLower: null,
        lockedAt: null,
        claimedAt: null,
        assignedStaffId: null,
        assignedStaffName: null,
        assignedStaffEmail: null,
        assignedStaffEmailLower: null,
        assignedAt: null,
        responseDeadlineAt: freshDeadline,
        sla_breached: false,
        slaCleared: false,
        status: 'open',
      });
      return {
        ...existing,
        lockedByStaffId: undefined,
        lockedByStaffIdLower: undefined,
        lockedAt: undefined,
        claimedAt: undefined,
        assignedStaffId: undefined,
        assignedStaffName: undefined,
        assignedStaffEmail: undefined,
        assignedStaffEmailLower: undefined,
        assignedAt: undefined,
        responseDeadlineAt: freshDeadline,
        sla_breached: false,
        slaCleared: false,
        status: 'open',
      };
    }

    const nextStaff = targetStaff!;
    const nextStaffName = nextStaff.fullName || nextStaff.email;
    const freshDeadline = computeResponseDeadlineAt(nowIso);
    const patch = {
      lockedByStaffId: nextStaff.id,
      lockedByStaffIdLower: normalizeStaffKey(nextStaff.id) || undefined,
      lockedAt: nowIso,
      claimedAt: nowIso,
      assignedStaffId: nextStaff.id,
      assignedStaffName: nextStaffName,
      assignedStaffEmail: nextStaff.email,
      assignedStaffEmailLower: normalizeStaffKey(nextStaff.email) || undefined,
      assignedAt: nowIso,
      responseDeadlineAt: freshDeadline,
      sla_breached: false,
      slaCleared: false,
      status: 'locked' as const,
    };
    tx.update(tRef, sanitizeFirestorePayload(patch));
    return {
      ...existing,
      ...patch,
    };
  });
}

/**
 * Staff replies to an SOS inquiry inside an atomic Firestore transaction:
 * - First staff member to reply atomically locks/assigns `assignedStaffId` to themselves.
 * - Any other staff member attempting to reply or take over is rejected immediately.
 * - Marks all unseen user messages as Seen and keeps status as `in_progress` until Solved.
 */
export async function cloudStaffReplyTicket(
  staffUser: UserAccount,
  ticketId: string,
  replyText: string
): Promise<SupportTicket> {
  if (!staffUser || staffUser.role !== 'staff') {
    throw new Error('Only active staff accounts can reply from the Staff SOS queue.');
  }
  if (!isStaffAccountActive(staffUser)) {
    throw new Error('Your staff account is inactive. Please contact Admin.');
  }
  const cleanReply = (replyText || '').trim();
  if (!cleanReply) {
    throw new Error('Please write a reply before sending.');
  }

  const tRef = doc(db, 'tickets', ticketId);
  const staffRef = doc(db, 'users', staffUser.id);
  const nowIso = new Date().toISOString();

  return await runTransaction(db, async (tx) => {
    const [snap, staffSnap] = await Promise.all([tx.get(tRef), tx.get(staffRef)]);
    if (!snap.exists()) {
      throw new Error('Support inquiry not found.');
    }
    if (!staffSnap.exists()) {
      throw new Error('Staff account record not found.');
    }
    const freshStaff = staffSnap.data() as UserAccount;
    if (isStaffBlocked(freshStaff)) {
      throw new Error('Your staff account has been blocked by the Farm Admin.');
    }
    if (isStaffSuspended(freshStaff) || !isStaffAccountActive(freshStaff)) {
      throw new Error('Your ID is suspended. You cannot reply to SOS tickets right now.');
    }
    if (!isStaffVerified(freshStaff)) {
      throw new Error(
        'Face verification required. Only Admin-verified staff members can reply to SOS tickets.'
      );
    }
    const existing = snap.data() as SupportTicket;
    const nowMs = Date.now();
    const claimCheck = evaluateClaimEligibility(existing, freshStaff, nowMs);
    if (!claimCheck.allowed) {
      throw new Error(claimCheck.errorEn || 'This SOS ticket is not available for reply in your queue.');
    }
    const access = evaluateStaffTicketAccess(existing, freshStaff);
    if (!access.canReply) {
      throw new Error('This SOS ticket is not available for reply in your queue.');
    }

    const prevMessages = normalizeTicketMessages(existing).map((m) =>
      m.senderRole === 'user' && !m.seenByStaffAt ? { ...m, seenByStaffAt: nowIso } : m
    );

    const staffMsg: SupportTicketMessage = {
      id: `MSG-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      senderRole: 'staff',
      senderId: staffUser.id,
      senderName: freshStaff.fullName || freshStaff.email || staffUser.fullName || staffUser.email,
      text: cleanReply,
      createdAt: nowIso,
    };

    const updatedMessages = [...prevMessages, staffMsg];
    const lockedByStaffId = existing.lockedByStaffId || existing.assignedStaffId || staffUser.id;
    const lockedByStaffIdLower =
      existing.lockedByStaffIdLower || normalizeStaffKey(lockedByStaffId) || undefined;
    const lockedAt = existing.lockedAt || existing.assignedAt || nowIso;
    const assignedStaffId = existing.assignedStaffId || lockedByStaffId;
    const assignedStaffName = existing.assignedStaffName || freshStaff.fullName || freshStaff.email || staffUser.fullName || staffUser.email;
    const assignedStaffEmail = existing.assignedStaffEmail || freshStaff.email || staffUser.email;
    const assignedStaffEmailLower =
      existing.assignedStaffEmailLower || normalizeStaffKey(assignedStaffEmail) || undefined;
    const assignedAt = existing.assignedAt || lockedAt;

    const patch: Partial<SupportTicket> = {
      messages: updatedMessages,
      lockedByStaffId,
      lockedByStaffIdLower,
      lockedAt,
      claimedAt: existing.claimedAt || lockedAt,
      assignedStaffId,
      assignedStaffName,
      assignedStaffEmail,
      assignedStaffEmailLower,
      assignedAt,
      staffReply: cleanReply,
      repliedAt: nowIso,
      firstStaffRepliedAt: existing.firstStaffRepliedAt || nowIso,
      slaCleared: true,
      slaMet: existing.sla_breached === true ? false : true,
      status: 'in_progress',
      seenByStaff: true,
      seenByStaffAt: nowIso,
      seenByStaffName: freshStaff.fullName || freshStaff.email || staffUser.fullName || staffUser.email,
      read: true,
      lastActivityAt: nowIso,
    };

    tx.update(tRef, sanitizeFirestorePayload(patch));
    if (claimCheck.isNewClaim) {
      const nextCounters = getNextDailyQuotaCounters(freshStaff, 'claim', nowMs);
      tx.update(staffRef, sanitizeFirestorePayload(nextCounters));
    }
    return {
      ...existing,
      ...patch,
    };
  });
}

/**
 * Releases any stuck/unreplied SOS tickets held by an auto-suspended staff member
 * back to the open broadcast pool so other active officers can claim and reply.
 * Each ticket is checked and released inside an idempotent Firestore transaction.
 */
async function releaseStuckTicketsForStaff(staffId: string, nowMs: number): Promise<number> {
  if (!staffId) return 0;
  const ticketsRef = collection(db, 'tickets');
  const [lockedSnap, assignedSnap] = await Promise.all([
    getDocs(query(ticketsRef, where('lockedByStaffId', '==', staffId), limit(50))).catch(() => null),
    getDocs(query(ticketsRef, where('assignedStaffId', '==', staffId), limit(50))).catch(() => null),
  ]);

  const candidateIds = new Set<string>();
  [lockedSnap, assignedSnap].forEach((snap) => {
    if (!snap) return;
    snap.forEach((d) => {
      const data = d.data() as SupportTicket;
      if (shouldReleaseTicketOnStaffSuspend(data, staffId)) {
        candidateIds.add(d.id);
      }
    });
  });

  if (candidateIds.size === 0) return 0;
  const nowIso = new Date(nowMs).toISOString();
  let releasedCount = 0;

  for (const tid of candidateIds) {
    try {
      const tRef = doc(db, 'tickets', tid);
      const didRelease = await runTransaction(db, async (tx) => {
        const snap = await tx.get(tRef);
        if (!snap.exists()) return false;
        const current = snap.data() as SupportTicket;
        if (!shouldReleaseTicketOnStaffSuspend(current, staffId)) return false;
        tx.update(tRef, {
          lockedByStaffId: null,
          lockedByStaffIdLower: null,
          lockedAt: null,
          claimedAt: null,
          assignedStaffId: null,
          assignedStaffName: null,
          assignedStaffEmail: null,
          assignedStaffEmailLower: null,
          assignedAt: null,
          personalQuotaForStaffId: null,
          personalQuotaForStaffEmailLower: null,
          status: 'open',
          broadcastPool: true,
          slaReleasedFromStaffId: staffId,
          slaReleasedAt: nowIso,
          responseDeadlineAt: computeResponseDeadlineAt(nowMs),
        });
        return true;
      });
      if (didRelease) releasedCount += 1;
    } catch {
      // Ignore individual contention; another listener or retry will handle it safely
    }
  }
  return releasedCount;
}

/**
 * Idempotent 3-Minute SOS Reply SLA Breach Handler:
 * - Verifies `nowMs >= responseDeadlineAt`, no staff/admin reply yet, not solved, and `sla_breached !== true`.
 * - Marks `sla_breached: true` strictly ONCE inside a Firestore transaction.
 * - If a staff member owns/claimed the ticket, auto-suspends them (`status: 'suspended'`,
 *   `suspendedReason: 'Auto-suspended: SOS reply exceeded 3 minutes'`, `suspendedAt`) and releases
 *   the breached ticket plus any other unreplied/stuck tickets back to the open broadcast pool.
 */
export async function cloudProcessTicketSlaBreach(ticketId: string): Promise<{
  breached: boolean;
  suspendedStaffId: string | null;
  releasedCount: number;
  updatedTicket: SupportTicket | null;
  updatedStaffUser: UserAccount | null;
}> {
  if (!ticketId) {
    return {
      breached: false,
      suspendedStaffId: null,
      releasedCount: 0,
      updatedTicket: null,
      updatedStaffUser: null,
    };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const tRef = doc(db, 'tickets', ticketId);

  const txResult = await runTransaction(db, async (tx) => {
    const tSnap = await tx.get(tRef);
    if (!tSnap.exists()) {
      return {
        breached: false,
        suspendedStaffId: null as string | null,
        updatedTicket: null as SupportTicket | null,
        updatedStaffUser: null as UserAccount | null,
      };
    }

    const existing = tSnap.data() as SupportTicket;
    const sla = evaluateTicketSlaStatus(existing, nowMs);
    if (!sla.shouldTriggerBreach) {
      return {
        breached: false,
        suspendedStaffId: null,
        updatedTicket: null,
        updatedStaffUser: null,
      };
    }

    const responsibleStaffId = sla.responsibleStaffId || getTicketOwnerStaffId(existing) || null;
    let staffSnap = null;
    const staffRef = responsibleStaffId ? doc(db, 'users', responsibleStaffId) : null;
    if (staffRef) {
      staffSnap = await tx.get(staffRef);
    }

    const ticketPatch: Record<string, any> = {
      sla_breached: true,
      slaBreachedAt: nowIso,
      slaBreachedStaffId: responsibleStaffId || null,
      slaMet: false,
    };

    let suspendedStaffId: string | null = null;
    let updatedStaffUser: UserAccount | null = null;

    if (responsibleStaffId) {
      // Release the breached unreplied ticket back to the open broadcast pool
      ticketPatch.lockedByStaffId = null;
      ticketPatch.lockedByStaffIdLower = null;
      ticketPatch.lockedAt = null;
      ticketPatch.claimedAt = null;
      ticketPatch.assignedStaffId = null;
      ticketPatch.assignedStaffName = null;
      ticketPatch.assignedStaffEmail = null;
      ticketPatch.assignedStaffEmailLower = null;
      ticketPatch.assignedAt = null;
      ticketPatch.personalQuotaForStaffId = null;
      ticketPatch.personalQuotaForStaffEmailLower = null;
      ticketPatch.status = 'open';
      ticketPatch.broadcastPool = true;
      ticketPatch.slaReleasedFromStaffId = responsibleStaffId;
      ticketPatch.slaReleasedAt = nowIso;

      if (staffRef && staffSnap && staffSnap.exists()) {
        const freshStaff = staffSnap.data() as UserAccount;
        if (freshStaff.role === 'staff' && !isStaffBlocked(freshStaff)) {
          const nextBreachCount = Number(freshStaff.slaBreachCount ?? 0) + 1;
          const staffPatch = {
            status: 'suspended' as const,
            staffActive: false,
            suspendedReason: SOS_AUTO_SUSPEND_REASON,
            statusReason: SOS_AUTO_SUSPEND_REASON,
            suspendedAt: nowIso,
            statusUpdatedAt: nowIso,
            statusUpdatedBy: 'system:sla_watch',
            slaBreachCount: nextBreachCount,
            lastSlaBreachedTicketId: ticketId,
          };
          tx.update(staffRef, sanitizeFirestorePayload(staffPatch));
          suspendedStaffId = responsibleStaffId;
          updatedStaffUser = {
            ...freshStaff,
            ...staffPatch,
            id: freshStaff.id || staffSnap.id,
          };
        }
      }
    }

    tx.update(tRef, sanitizeFirestorePayload(ticketPatch));

    return {
      breached: true,
      suspendedStaffId,
      updatedTicket: {
        ...existing,
        sla_breached: true,
        slaBreachedAt: nowIso,
        slaBreachedStaffId: responsibleStaffId || undefined,
        slaMet: false,
        ...(responsibleStaffId
          ? {
              lockedByStaffId: undefined,
              lockedByStaffIdLower: undefined,
              lockedAt: undefined,
              claimedAt: undefined,
              assignedStaffId: undefined,
              assignedStaffName: undefined,
              assignedStaffEmail: undefined,
              assignedStaffEmailLower: undefined,
              assignedAt: undefined,
              personalQuotaForStaffId: undefined,
              personalQuotaForStaffEmailLower: undefined,
              status: 'open' as const,
              broadcastPool: true,
              slaReleasedFromStaffId: responsibleStaffId,
              slaReleasedAt: nowIso,
            }
          : {}),
      },
      updatedStaffUser,
    };
  });

  let releasedCount = txResult.breached && txResult.suspendedStaffId ? 1 : 0;
  if (txResult.breached && txResult.suspendedStaffId) {
    const extraReleased = await releaseStuckTicketsForStaff(txResult.suspendedStaffId, nowMs);
    releasedCount += extraReleased;
  }

  return {
    ...txResult,
    releasedCount,
  };
}

/**
 * Assigned staff marks their locked SOS inquiry as "Solved" inside a single atomic Firestore
 * transaction, crediting Rs. 50 to their separate SOS Bonus Wallet STRICTLY ONCE.
 */
export async function cloudStaffMarkTicketSolved(
  staffUser: UserAccount,
  ticketId: string
): Promise<{
  ticket: SupportTicket;
  updatedStaffUser: UserAccount;
  bonusCreditedPkr: number;
}> {
  if (!staffUser || staffUser.role !== 'staff') {
    throw new Error('Only the assigned staff member can mark an SOS inquiry as Solved.');
  }

  const tRef = doc(db, 'tickets', ticketId);
  const staffRef = doc(db, 'users', staffUser.id);
  const nowIso = new Date().toISOString();

  return await runTransaction(db, async (tx) => {
    const [ticketSnap, staffSnap] = await Promise.all([tx.get(tRef), tx.get(staffRef)]);

    if (!ticketSnap.exists()) {
      throw new Error('Support inquiry not found.');
    }
    if (!staffSnap.exists()) {
      throw new Error('Staff account record not found.');
    }

    const existingTicket = ticketSnap.data() as SupportTicket;
    const freshStaff = staffSnap.data() as UserAccount;

    if (isStaffBlocked(freshStaff)) {
      throw new Error('Your staff account has been blocked by the Farm Admin.');
    }
    if (isStaffSuspended(freshStaff) || !isStaffAccountActive(freshStaff)) {
      throw new Error('Your ID is suspended. You cannot solve SOS tickets right now.');
    }
    if (!isStaffVerified(freshStaff)) {
      throw new Error(
        'Face verification required. Only Admin-verified staff members can mark SOS tickets as Solved.'
      );
    }

    const nowMs = Date.now();
    const todayPkt = getTicketPktDateKey(nowMs);
    const quotaCap = evaluateDailyQuotaCap(freshStaff, nowMs);
    const effectiveRewardRate = resolveStaffSosRewardRate(freshStaff);
    const eligibility = evaluateSosSolvedBonusEligibility(
      existingTicket,
      staffUser.id,
      effectiveRewardRate,
      quotaCap
    );
    if (!eligibility.eligible) {
      throw new Error(eligibility.errorEn || 'You cannot mark this ticket as Solved.');
    }

    const prevMessages = normalizeTicketMessages(existingTicket).map((m) =>
      m.senderRole === 'user' && !m.seenByStaffAt ? { ...m, seenByStaffAt: nowIso } : m
    );

    const bonusToCredit = eligibility.bonusPkr;
    const nextCounters = getNextDailyQuotaCounters(freshStaff, 'solve', nowMs);

    const ticketPatch: Partial<SupportTicket> = {
      messages: prevMessages,
      status: 'resolved',
      solvedAt: nowIso,
      solvedPktDate: todayPkt,
      solvedByStaffId: staffUser.id,
      solvedByStaffIdLower: normalizeStaffKey(staffUser.id) || undefined,
      solvedByStaffName: freshStaff.fullName || freshStaff.email,
      rewarded: true,
      sosBonusPaid: true,
      sosBonusAmountPkr: existingTicket.sosBonusAmountPkr || bonusToCredit,
      sosBonusCreditedAt: nowIso,
      sosBonusCreditedToStaffId: staffUser.id,
      sosRewardRateApplied: effectiveRewardRate,
      seenByStaff: true,
      seenByStaffAt: existingTicket.seenByStaffAt || nowIso,
      read: true,
      lastActivityAt: nowIso,
    };

    tx.update(tRef, sanitizeFirestorePayload(ticketPatch));

    let updatedStaffUser: UserAccount = {
      ...freshStaff,
      staffInviteWalletBalance: Number(freshStaff.staffInviteWalletBalance ?? 0),
      staffSosWalletBalance: Number(freshStaff.staffSosWalletBalance ?? 0),
      staffCommissionRatePct: Number(freshStaff.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT),
      staffSolvedTicketsCount: Number(freshStaff.staffSolvedTicketsCount ?? 0),
      sosDailyQuotaDate: nextCounters.sosDailyQuotaDate,
      sosClaimedTodayCount: nextCounters.sosClaimedTodayCount,
      sosSolvedTodayCount: nextCounters.sosSolvedTodayCount,
    };

    const nextSosWallet = updatedStaffUser.staffSosWalletBalance! + (bonusToCredit > 0 ? bonusToCredit : 0);
    const nextSolvedCount = updatedStaffUser.staffSolvedTicketsCount! + (bonusToCredit > 0 ? 1 : 0);
    tx.update(
      staffRef,
      sanitizeFirestorePayload({
        staffSosWalletBalance: nextSosWallet,
        staffSolvedTicketsCount: nextSolvedCount,
        sosDailyQuotaDate: nextCounters.sosDailyQuotaDate,
        sosClaimedTodayCount: nextCounters.sosClaimedTodayCount,
        sosSolvedTodayCount: nextCounters.sosSolvedTodayCount,
      })
    );
    updatedStaffUser = {
      ...updatedStaffUser,
      staffSosWalletBalance: nextSosWallet,
      staffSolvedTicketsCount: nextSolvedCount,
    };

    return {
      ticket: {
        ...existingTicket,
        ...ticketPatch,
      },
      updatedStaffUser,
      bonusCreditedPkr: bonusToCredit,
    };
  });
}

/**
 * Atomically & idempotently syncs a staff member's personal daily staggered SOS schedule
 * (11:00–23:00 PKT) when their `dailySosQuota > 0`. Releases at most 1 due ticket per sync.
 */
export async function cloudSyncPersonalStaffQueue(
  staffUser: UserAccount
): Promise<{
  quotaState: PersonalStaffQuotaState | null;
  newlyReleasedCount: number;
  nextScheduledAtMs: number | null;
}> {
  if (!staffUser?.id || staffUser.role !== 'staff') {
    return { quotaState: null, newlyReleasedCount: 0, nextScheduledAtMs: null };
  }
  const quota = normalizeDailySosQuota(staffUser.dailySosQuota);
  if (quota <= 0 || !isStaffAccountActive(staffUser) || !isStaffVerified(staffUser)) {
    return { quotaState: null, newlyReleasedCount: 0, nextScheduledAtMs: null };
  }

  const stateDocId = buildPersonalQuotaStateDocId(staffUser.id);
  const stateRef = doc(db, 'settings', stateDocId);

  const preSnap = await getDoc(stateRef);
  const preState = preSnap.exists() ? (preSnap.data() as PersonalStaffQuotaState) : null;
  const prePlan = planDuePersonalStaffRelease({
    staffUser,
    quotaState: preState,
    nowMs: Date.now(),
  });

  if (!prePlan.shouldInitOrResetState && prePlan.slotToRelease === null && preState) {
    return {
      quotaState: preState,
      newlyReleasedCount: 0,
      nextScheduledAtMs: prePlan.nextScheduledAtMs,
    };
  }

  return await runTransaction(db, async (tx) => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const [freshStaffSnap, freshStateSnap] = await Promise.all([
      tx.get(doc(db, 'users', staffUser.id)),
      tx.get(stateRef),
    ]);
    if (!freshStaffSnap.exists()) {
      return { quotaState: null, newlyReleasedCount: 0, nextScheduledAtMs: null };
    }
    const freshStaff = freshStaffSnap.data() as UserAccount;
    if (!isStaffAccountActive(freshStaff) || !isStaffVerified(freshStaff)) {
      return { quotaState: null, newlyReleasedCount: 0, nextScheduledAtMs: null };
    }
    const existingState = freshStateSnap.exists()
      ? (freshStateSnap.data() as PersonalStaffQuotaState)
      : null;

    const plan = planDuePersonalStaffRelease({
      staffUser: freshStaff,
      quotaState: existingState,
      nowMs,
    });

    if (!plan.shouldInitOrResetState && plan.slotToRelease === null && existingState) {
      return {
        quotaState: existingState,
        newlyReleasedCount: 0,
        nextScheduledAtMs: plan.nextScheduledAtMs,
      };
    }

    const nextReleased = new Set<number>(plan.releasedSlotsToday);
    let newlyReleasedCount = 0;
    let lastTicketReleasedAt =
      !plan.shouldInitOrResetState ? existingState?.lastTicketReleasedAt : undefined;

    if (plan.slotToRelease !== null) {
      const quotaCap = evaluateDailyQuotaCap(freshStaff, nowMs);
      if (quotaCap.hasCap && (quotaCap.capReachedForClaim || quotaCap.capReachedForSolve)) {
        // Hard daily quota cap reached via pool claims or solves — do NOT release more tickets today.
        return {
          quotaState: existingState,
          newlyReleasedCount: 0,
          nextScheduledAtMs: null,
        };
      }
      const candidateTicket = buildPersonalQuotaSupportTicket({
        staffUser: freshStaff,
        pktDateStr: plan.pktDateStr,
        slot: plan.slotToRelease,
        createdAtIso: nowIso,
      });
      const ticketRef = doc(db, 'tickets', candidateTicket.id);
      const ticketSnap = await tx.get(ticketRef);
      nextReleased.add(plan.slotToRelease);
      if (!ticketSnap.exists()) {
        tx.set(ticketRef, sanitizeFirestorePayload(candidateTicket));
        newlyReleasedCount = 1;
        lastTicketReleasedAt = nowIso;
      }
    }

    const nextState: PersonalStaffQuotaState = {
      id: stateDocId,
      staffId: freshStaff.id,
      date: plan.pktDateStr,
      dailyQuota: plan.dailyQuota,
      releasedSlots: Array.from(nextReleased).sort((a, b) => a - b),
      lastSyncedAt: nowIso,
      createdAt:
        !plan.shouldInitOrResetState && existingState?.createdAt
          ? existingState.createdAt
          : nowIso,
      ...(lastTicketReleasedAt ? { lastTicketReleasedAt } : {}),
      ...(plan.quotaActivatedAtIso ? { quotaActivatedAt: plan.quotaActivatedAtIso } : {}),
    };

    tx.set(stateRef, sanitizeFirestorePayload(nextState));
    return {
      quotaState: nextState,
      newlyReleasedCount,
      nextScheduledAtMs: plan.nextScheduledAtMs,
    };
  });
}

/**
 * Admin-side background scheduler: syncs staggered personal daily SOS schedules
 * for ALL active, verified staff accounts configured with `dailySosQuota > 0`.
 * Automatically skips suspended or blocked staff.
 */
export async function cloudSyncAllPersonalStaffQuotas(
  adminUser: UserAccount,
  staffMembers: UserAccount[]
): Promise<{
  totalReleasedCount: number;
  syncedStaffIds: string[];
}> {
  if (!adminUser || adminUser.role !== 'admin' || !Array.isArray(staffMembers)) {
    return { totalReleasedCount: 0, syncedStaffIds: [] };
  }

  const eligible = staffMembers.filter(
    (s) =>
      s &&
      s.id &&
      s.role === 'staff' &&
      isStaffAccountActive(s) &&
      isStaffVerified(s) &&
      normalizeDailySosQuota(s.dailySosQuota) > 0
  );

  let totalReleasedCount = 0;
  const syncedStaffIds: string[] = [];

  for (const staff of eligible) {
    try {
      const res = await cloudSyncPersonalStaffQueue(staff);
      if (res.newlyReleasedCount > 0) {
        totalReleasedCount += res.newlyReleasedCount;
        syncedStaffIds.push(staff.id);
      }
    } catch (err) {
      console.warn(`Personal quota sync skipped for staff ${staff.id}:`, err);
    }
  }

  return { totalReleasedCount, syncedStaffIds };
}

// ---------------- AGENCY SYSTEM (RS. 5,000 FEE + 30% SEPARATE WALLET + WEEKLY 1-PURCHASE RULE) ----------------

/**
 * Evaluates a user's 7-day rolling Agency cycle on live fetch/login.
 * - If 7 days elapsed with 0 qualifying Rs. 1,000+ invited purchases: persists `agencyStatus: 'expired'`
 *   while strictly preserving `agencyWalletBalance` and all investor balances/assets untouched.
 * - If 7 days elapsed WITH >= 1 qualifying purchase: cleanly rolls over into the next 7-day window.
 */
async function syncUserAgencyStatusIfNeeded(userData: UserAccount): Promise<UserAccount> {
  if (!userData?.id || userData.role === 'admin' || userData.role === 'staff') {
    return userData;
  }
  if (userData.agencyStatus !== 'active') {
    return userData;
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const evalRes = evaluateAgencyStatus(userData, nowMs);

  if (evalRes.didAutoExpire) {
    try {
      await updateDoc(doc(db, 'users', userData.id), {
        agencyStatus: 'expired',
        agencyExpiredAt: nowIso,
      });
    } catch (err) {
      console.warn('Could not persist auto-expired agency status:', err);
    }
    return {
      ...userData,
      agencyStatus: 'expired',
      agencyExpiredAt: nowIso,
      agencyWalletBalance: evalRes.agencyWalletBalance,
    };
  }

  if (evalRes.didRollOverWeek && evalRes.cycleStartedAt && evalRes.cycleEndsAt) {
    try {
      await updateDoc(doc(db, 'users', userData.id), {
        agencyCycleStartedAt: evalRes.cycleStartedAt,
        agencyCycleEndsAt: evalRes.cycleEndsAt,
        agencyCycleQualifyingPurchasesCount: 0,
      });
    } catch (err) {
      console.warn('Could not persist rolled-over agency week:', err);
    }
    return {
      ...userData,
      agencyCycleStartedAt: evalRes.cycleStartedAt,
      agencyCycleEndsAt: evalRes.cycleEndsAt,
      agencyCycleQualifyingPurchasesCount: 0,
      agencyWalletBalance: evalRes.agencyWalletBalance,
    };
  }

  return userData;
}

export async function cloudSubmitAgencyRequest(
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
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cleanTid = String(details.tid || '').trim();
  const normalizedTid = cleanTid ? normalizeTrxId(cleanTid) : '';

  if (details.paymentMethod === 'jazzcash_merchant' && normalizedTid) {
    const dupSnap = await getDocs(
      query(
        collection(db, 'agencyRequests'),
        where('tidNormalized', '==', normalizedTid),
        limit(5)
      )
    );
    const hasActiveOrApprovedDup = dupSnap.docs.some((d) => {
      const st = (d.data() as AgencyRequest).status;
      return st === 'pending' || st === 'approved';
    });
    if (hasActiveOrApprovedDup) {
      throw new Error(
        `Transaction ID "${cleanTid}" has already been submitted for an Agency Request.`
      );
    }
  }

  const requestId = `AGREQ-${nowMs}-${Math.floor(100 + Math.random() * 900)}`;
  const userRef = doc(db, 'users', user.id);
  const reqRef = doc(db, 'agencyRequests', requestId);

  return await runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) {
      throw new Error('User account not found.');
    }
    const freshUser = userSnap.data() as UserAccount;

    const validation = validateAgencyRequestSubmission({
      user: freshUser,
      paymentMethod: details.paymentMethod,
      tid: cleanTid,
      proofSlipUrl: details.proofSlipUrl,
      paymentAccountId: details.paymentAccountId,
      nowMs,
    });
    if (!validation.valid) {
      throw new Error(validation.errorEn || 'Invalid Agency Request submission.');
    }

    let nextWalletBalance = Number(freshUser.walletBalance ?? 0);
    let walletDeducted = false;

    if (details.paymentMethod === 'main_wallet') {
      if (nextWalletBalance < AGENCY_ACTIVATION_FEE_PKR) {
        throw new Error(
          `Insufficient Main Wallet balance. You need at least Rs. ${AGENCY_ACTIVATION_FEE_PKR.toLocaleString()} (available: Rs. ${Math.max(0, nextWalletBalance).toLocaleString()}).`
        );
      }
      nextWalletBalance = Number((nextWalletBalance - AGENCY_ACTIVATION_FEE_PKR).toFixed(2));
      walletDeducted = true;
    }

    const newRequest: AgencyRequest = {
      id: requestId,
      userId: freshUser.id,
      userName: freshUser.fullName || freshUser.email,
      userEmail: freshUser.email || '',
      userPhone: freshUser.phone || '',
      feeAmountPkr: AGENCY_ACTIVATION_FEE_PKR,
      paymentMethod: details.paymentMethod,
      walletDeducted,
      walletRefunded: false,
      paymentAccountId: details.paymentAccountId,
      paymentAccountTitle: details.paymentAccountTitle,
      paymentAccountNumber: details.paymentAccountNumber,
      senderName: details.senderName?.trim() || undefined,
      senderNumber: details.senderNumber?.trim() || undefined,
      tid: cleanTid || undefined,
      tidNormalized: normalizedTid || undefined,
      proofSlipUrl: details.proofSlipUrl || undefined,
      proofSlipSizeBytes: details.proofSlipSizeBytes,
      status: 'pending',
      submittedAt: nowIso,
    };

    const payloadBytes = estimateUtf8ByteLength(JSON.stringify(newRequest));
    if (payloadBytes > MAX_ORDER_DOC_BYTES) {
      throw new Error(
        'Payment proof image is too large to save. Please select a clearer or smaller screenshot.'
      );
    }

    tx.set(reqRef, sanitizeFirestorePayload(newRequest));

    const userPatch: Record<string, unknown> = {
      agencyStatus: 'pending',
      agencyPendingRequestId: requestId,
    };
    if (walletDeducted) {
      userPatch.walletBalance = nextWalletBalance;
    }
    tx.update(userRef, sanitizeFirestorePayload(userPatch));

    const updatedUser: UserAccount = {
      ...freshUser,
      walletBalance: walletDeducted ? nextWalletBalance : freshUser.walletBalance,
      agencyStatus: 'pending',
      agencyPendingRequestId: requestId,
    };

    return { request: newRequest, updatedUser };
  });
}

export async function cloudGetUserAgencyRequests(
  userId: string,
  limitCount: number = 20
): Promise<AgencyRequest[]> {
  if (!userId) return [];
  const snap = await getDocs(
    query(collection(db, 'agencyRequests'), where('userId', '==', userId), limit(limitCount))
  );
  const items: AgencyRequest[] = [];
  snap.forEach((d) => items.push(d.data() as AgencyRequest));
  return items.sort(
    (a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime()
  );
}

export async function cloudGetAdminAgencyRequests(
  limitCount: number = 120
): Promise<AgencyRequest[]> {
  const snap = await getDocs(query(collection(db, 'agencyRequests'), limit(limitCount)));
  const items: AgencyRequest[] = [];
  snap.forEach((d) => items.push(d.data() as AgencyRequest));
  return items.sort(
    (a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime()
  );
}

export async function cloudGetUserAgencyCommissions(
  agencyOwnerId: string,
  limitCount: number = 150
): Promise<AgencyCommissionRecord[]> {
  if (!agencyOwnerId) return [];
  const snap = await getDocs(
    query(
      collection(db, 'agencyCommissions'),
      where('agencyOwnerId', '==', agencyOwnerId),
      limit(limitCount)
    )
  );
  const items: AgencyCommissionRecord[] = [];
  snap.forEach((d) => items.push(d.data() as AgencyCommissionRecord));
  return items.sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

export async function cloudApproveAgencyRequest(
  adminUser: UserAccount,
  requestId: string,
  adminNote?: string
): Promise<{ request: AgencyRequest; updatedUser: UserAccount }> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cycleEndsAt = new Date(nowMs + AGENCY_WEEKLY_CYCLE_MS).toISOString();
  const reqRef = doc(db, 'agencyRequests', requestId);

  const result = await runTransaction(db, async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) {
      throw new Error('Agency request not found.');
    }
    const existingReq = reqSnap.data() as AgencyRequest;
    if (existingReq.status !== 'pending') {
      throw new Error(`This agency request is already ${existingReq.status}.`);
    }

    const userRef = doc(db, 'users', existingReq.userId);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) {
      throw new Error('Applicant user account not found.');
    }
    const freshUser = userSnap.data() as UserAccount;

    const updatedReq: AgencyRequest = {
      ...existingReq,
      status: 'approved',
      processedAt: nowIso,
      processedBy: adminUser.email || adminUser.fullName || 'Admin',
      adminNote: adminNote?.trim() || 'Agency approved and activated by Admin',
    };

    const preservedAgencyWallet = Math.max(0, Number(freshUser.agencyWalletBalance ?? 0) || 0);

    const userPatch = {
      agencyStatus: 'active' as const,
      agencyWalletBalance: preservedAgencyWallet,
      agencyCommissionRatePct: AGENCY_COMMISSION_RATE_PCT,
      agencyActivatedAt: nowIso,
      agencyCycleStartedAt: nowIso,
      agencyCycleEndsAt: cycleEndsAt,
      agencyCycleQualifyingPurchasesCount: 0,
      agencyPendingRequestId: null,
      agencyExpiredAt: null,
    };

    tx.update(reqRef, sanitizeFirestorePayload(updatedReq));
    tx.update(userRef, sanitizeFirestorePayload(userPatch));

    const updatedUser: UserAccount = {
      ...freshUser,
      agencyStatus: 'active',
      agencyWalletBalance: preservedAgencyWallet,
      agencyCommissionRatePct: AGENCY_COMMISSION_RATE_PCT,
      agencyActivatedAt: nowIso,
      agencyCycleStartedAt: nowIso,
      agencyCycleEndsAt: cycleEndsAt,
      agencyCycleQualifyingPurchasesCount: 0,
      agencyPendingRequestId: undefined,
      agencyExpiredAt: undefined,
    };

    return { request: updatedReq, updatedUser };
  });

  try {
    const alertId = `ALT-AG-APR-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    await setDoc(doc(db, 'alerts', alertId), {
      id: alertId,
      userId: result.updatedUser.id,
      shedId: 'My Agency Program',
      type: 'admin_message',
      titleEn: 'My Agency Activated! (30% Invite Commission)',
      titleUr: 'میری ایجنسی فعال ہو گئی! (30% انوائٹ کمیشن)',
      messageEn:
        'Congratulations! Your Pak Hen Farm Agency has been approved by Admin. Your dashboard now shows "My Agency", you earn 30% invite commission in your separate Agency Commission Wallet, and your 7-day weekly target window (at least 1 invited Rs. 1,000+ package) has started.',
      messageUr:
        'مبارک ہو! ایڈمن نے آپ کی ایجنسی منظور کر کے فعال کر دی ہے۔ اب آپ کے ڈیش بورڈ پر "میری ایجنسی" ظاہر ہوگا، آپ کو اپنے علیحدہ ایجنسی کمیشن والٹ میں 30% کمیشن ملے گا، اور آپ کا 7 دن کا ہفتہ وار ہدف (کم از کم 1 مدعو رکن کا 1,000+ روپے کا پیکج) شروع ہو گیا ہے۔',
      senderHeader: 'From: Pak Hen Farm',
      createdAt: nowIso,
      read: false,
    });
  } catch (alertErr) {
    console.warn('Could not write agency activation alert:', alertErr);
  }

  return result;
}

export async function cloudRejectAgencyRequest(
  adminUser: UserAccount,
  requestId: string,
  adminNote?: string
): Promise<{ request: AgencyRequest; updatedUser: UserAccount }> {
  const nowIso = new Date().toISOString();
  const reqRef = doc(db, 'agencyRequests', requestId);

  const result = await runTransaction(db, async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) {
      throw new Error('Agency request not found.');
    }
    const existingReq = reqSnap.data() as AgencyRequest;
    if (existingReq.status !== 'pending') {
      throw new Error(`This agency request is already ${existingReq.status}.`);
    }

    const userRef = doc(db, 'users', existingReq.userId);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) {
      throw new Error('Applicant user account not found.');
    }
    const freshUser = userSnap.data() as UserAccount;

    const shouldRefundWallet = Boolean(existingReq.walletDeducted && !existingReq.walletRefunded);
    const refundAmount = shouldRefundWallet
      ? Number(existingReq.feeAmountPkr || AGENCY_ACTIVATION_FEE_PKR)
      : 0;
    const nextWalletBalance = shouldRefundWallet
      ? Number(((Number(freshUser.walletBalance ?? 0) || 0) + refundAmount).toFixed(2))
      : Number(freshUser.walletBalance ?? 0);

    const restoredStatus: 'none' | 'expired' = freshUser.agencyActivatedAt ? 'expired' : 'none';

    const updatedReq: AgencyRequest = {
      ...existingReq,
      status: 'rejected',
      walletRefunded: shouldRefundWallet ? true : Boolean(existingReq.walletRefunded),
      processedAt: nowIso,
      processedBy: adminUser.email || adminUser.fullName || 'Admin',
      adminNote: adminNote?.trim() || 'Agency request rejected by Admin',
    };

    const userPatch: Record<string, unknown> = {
      agencyStatus: restoredStatus,
      agencyPendingRequestId: null,
    };
    if (shouldRefundWallet) {
      userPatch.walletBalance = nextWalletBalance;
    }

    tx.update(reqRef, sanitizeFirestorePayload(updatedReq));
    tx.update(userRef, sanitizeFirestorePayload(userPatch));

    const updatedUser: UserAccount = {
      ...freshUser,
      walletBalance: nextWalletBalance,
      agencyStatus: restoredStatus,
      agencyPendingRequestId: undefined,
    };

    return { request: updatedReq, updatedUser, refundedAmount: refundAmount };
  });

  try {
    const alertId = `ALT-AG-REJ-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const reasonText = adminNote?.trim() ? ` Reason: ${adminNote.trim()}` : '';
    const refundTextEn =
      result.refundedAmount > 0
        ? ` Your Rs. ${result.refundedAmount.toLocaleString()} activation fee has been safely refunded to your Main Wallet.`
        : '';
    const refundTextUr =
      result.refundedAmount > 0
        ? ` آپ کی ${result.refundedAmount.toLocaleString()} روپے فیس بحفاظت آپ کے مین والٹ میں واپس کر دی گئی ہے۔`
        : '';
    await setDoc(doc(db, 'alerts', alertId), {
      id: alertId,
      userId: result.updatedUser.id,
      shedId: 'My Agency Program',
      type: 'admin_message',
      titleEn: 'Agency Request Rejected',
      titleUr: 'ایجنسی درخواست مسترد کر دی گئی',
      messageEn: `Your Rs. 5,000 Agency Request was not approved by Admin.${reasonText}${refundTextEn}`,
      messageUr: `آپ کی 5,000 روپے کی ایجنسی درخواست ایڈمن کی جانب سے منظور نہیں کی گئی۔${reasonText}${refundTextUr}`,
      senderHeader: 'From: Pak Hen Farm',
      createdAt: nowIso,
      read: false,
    });
  } catch (alertErr) {
    console.warn('Could not write agency rejection alert:', alertErr);
  }

  return { request: result.request, updatedUser: result.updatedUser };
}

// ---------------- AUTOMATED SOS EVALUATION & TRAINING QUEUE ----------------

const SOS_EVAL_BATCH_DOC_REF = () => doc(db, 'settings', SOS_EVAL_BATCH_RUN_KEY);
const SOS_EVAL_LEGACY_POINTER_REF = () => doc(db, 'settings', 'sosEvaluationBatch');

function clearStaleLocalSosEvalState(unsolvedTicketIds?: ReadonlySet<string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && /sos.?eval/i.test(k)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
    const rawInbox = localStorage.getItem('adminSOSInbox');
    if (rawInbox) {
      const parsed = JSON.parse(rawInbox);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((item: any) => {
          const id = String(item?.id || '');
          if (unsolvedTicketIds && unsolvedTicketIds.has(id)) return false;
          if (!unsolvedTicketIds && SOS_EVAL_TICKET_ID_SET.has(id) && item?.status !== 'resolved') {
            return false;
          }
          return true;
        });
        localStorage.setItem('adminSOSInbox', JSON.stringify(filtered));
      }
    }
  } catch {
    // Ignore storage access errors in private/restricted browsers
  }
}

export async function cloudGetSosEvalBatchState(): Promise<SosEvaluationBatchState | null> {
  const newSnap = await getDoc(SOS_EVAL_BATCH_DOC_REF());
  if (newSnap.exists()) {
    return newSnap.data() as SosEvaluationBatchState;
  }
  const legacySnap = await getDoc(SOS_EVAL_LEGACY_POINTER_REF());
  if (!legacySnap.exists()) return null;
  return legacySnap.data() as SosEvaluationBatchState;
}

/**
 * Atomically initializes/overrides & releases AT MOST 1 due ticket from the rolling 7-day
 * PKT schedule (`batch_2026_12_26_7d`: 2026-12-26 to 2027-01-01, 70/50/60/70/50/60/70 = 430):
 * - Hard-overrides legacy Dec 18–24 (285) or single-day (78) batches via new batch key
 * - Strict idempotency per deterministic ticket ID so refreshes/redeploys never duplicate or wipe solved tickets
 * - Enforces anti-bulk-dump cooldown (>= 3 mins)
 */
export async function cloudSyncSosEvaluationQueue(): Promise<{
  batchState: SosEvaluationBatchState;
  newlyReleasedCount: number;
}> {
  const preNowMs = Date.now();
  const preSnap = await getDoc(SOS_EVAL_BATCH_DOC_REF());
  const preExisting = preSnap.exists() ? (preSnap.data() as SosEvaluationBatchState) : null;
  const prePlan = planDueEvaluationReleases({ batchState: preExisting, nowMs: preNowMs });

  if (!prePlan.shouldInitOrUpgradeBatchDoc && prePlan.allSlotsToRelease.length === 0 && preExisting) {
    return { batchState: preExisting, newlyReleasedCount: 0 };
  }

  return await runTransaction(db, async (tx) => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const batchRef = SOS_EVAL_BATCH_DOC_REF();
    const legacyRef = SOS_EVAL_LEGACY_POINTER_REF();
    const batchSnap = await tx.get(batchRef);
    const existingBatch = batchSnap.exists()
      ? (batchSnap.data() as SosEvaluationBatchState)
      : null;

    const isLegacyBatch = isLegacyOrDifferentBatchState(existingBatch);
    const plan = planDueEvaluationReleases({ batchState: existingBatch, nowMs });

    if (!plan.shouldInitOrUpgradeBatchDoc && plan.allSlotsToRelease.length === 0 && existingBatch) {
      return { batchState: existingBatch, newlyReleasedCount: 0 };
    }

    const targetPersona =
      plan.slotToRelease !== null
        ? SOS_EVAL_PERSONAS.find((p) => p.slot === plan.slotToRelease) || null
        : null;

    const existingTicketSnap = targetPersona
      ? await tx.get(doc(db, 'tickets', targetPersona.ticketId))
      : null;

    const prevSlots =
      !isLegacyBatch && Array.isArray(existingBatch?.releasedSlots)
        ? existingBatch!.releasedSlots.filter((s) => Number.isInteger(s) && s >= 1 && s <= SOS_EVAL_TOTAL_CAP)
        : [];
    const nextSlotsSet = new Set<number>(prevSlots);

    let newlyReleasedCount = 0;
    let lastTicketReleasedAt = !isLegacyBatch ? existingBatch?.lastTicketReleasedAt : undefined;
    let lastTicketReleasedDate = !isLegacyBatch ? existingBatch?.lastTicketReleasedDate : undefined;

    if (targetPersona) {
      nextSlotsSet.add(targetPersona.slot);
      // Strict per-ticket idempotency: never overwrite existing/solved ticket doc
      if (existingTicketSnap && !existingTicketSnap.exists()) {
        const createdAtIso = computePersonaCreatedAtIso(targetPersona, nowMs);
        const ticketDoc = buildSupportTicketFromEvalPersona(targetPersona, createdAtIso);
        tx.set(doc(db, 'tickets', targetPersona.ticketId), sanitizeFirestorePayload(ticketDoc));
        newlyReleasedCount = 1;
        lastTicketReleasedAt = nowIso;
        lastTicketReleasedDate = getPktDateString(nowMs);
      }
    }

    const nextReleasedSlots = Array.from(nextSlotsSet).sort((a, b) => a - b);
    const releasedByDay: Record<string, number> = {};
    for (const dayCfg of SOS_EVAL_7DAY_SCHEDULE) {
      let c = 0;
      for (const s of nextReleasedSlots) {
        if (s >= dayCfg.startSlot && s <= dayCfg.endSlot) c += 1;
      }
      releasedByDay[dayCfg.date] = Math.min(dayCfg.cap, c);
    }

    const nextBatchState: SosEvaluationBatchState = {
      id: SOS_EVAL_BATCH_RUN_KEY,
      enabled: isLegacyBatch ? true : (existingBatch?.enabled ?? true),
      scheduleMode: SOS_EVAL_SCHEDULE_MODE,
      batchRunKey: SOS_EVAL_BATCH_RUN_KEY,
      activeDate: getPktDateString(nowMs) >= SOS_EVAL_ACTIVE_DATE ? getPktDateString(nowMs) : SOS_EVAL_ACTIVE_DATE,
      totalCap: SOS_EVAL_TOTAL_CAP,
      scheduleActivatedAt:
        (!isLegacyBatch && existingBatch?.scheduleActivatedAt) || nowIso,
      scheduleSeed:
        (!isLegacyBatch && existingBatch?.scheduleSeed) || DEFAULT_SCHEDULE_SEED,
      releasedSlots: nextReleasedSlots,
      releasedByDay,
      scheduledReleasedCount: Math.min(SOS_EVAL_TOTAL_CAP, nextReleasedSlots.length),
      resetCount: Number(existingBatch?.resetCount ?? 0),
      createdAt: existingBatch?.createdAt || nowIso,
      lastSyncedAt: nowIso,
      ...(lastTicketReleasedAt ? { lastTicketReleasedAt } : {}),
      ...(lastTicketReleasedDate ? { lastTicketReleasedDate } : {}),
      ...(existingBatch?.lastResetAt ? { lastResetAt: existingBatch.lastResetAt } : {}),
    };

    const payload = sanitizeFirestorePayload(nextBatchState);
    tx.set(batchRef, payload);
    tx.set(legacyRef, payload);
    return { batchState: nextBatchState, newlyReleasedCount };
  });
}

/**
 * Admin-only "Reset Evaluation Batch":
 * - Deletes ONLY unsolved tickets belonging to `batch_2026_12_26_7d` (`SOS-PK26R...`) so
 *   already solved tickets and staff wallets are NEVER wiped.
 * - Clears stale localStorage batch cache and resets both `settings/batch_2026_12_26_7d`
 *   and `settings/sosEvaluationBatch` cleanly to 0 / 430.
 */
export async function cloudResetSosEvaluationBatch(
  adminUser: UserAccount
): Promise<SosEvaluationBatchState> {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new Error('Only the Farm Admin can reset the SOS Auto-Queue.');
  }

  const nowIso = new Date().toISOString();
  const prevSnap = await getDoc(SOS_EVAL_BATCH_DOC_REF());
  const prevBatch = prevSnap.exists() ? (prevSnap.data() as SosEvaluationBatchState) : null;

  // Read existing tickets once to preserve resolved tickets & delete only unsolved batch tickets
  const ticketSnap = await getDocs(query(collection(db, 'tickets'), limit(600)));
  const unsolvedIdsToDelete: string[] = [];
  const preservedSolvedSlots: number[] = [];

  for (const d of ticketSnap.docs) {
    const data = d.data() as SupportTicket;
    const tid = data.id || d.id;
    const isCurrentBatch =
      SOS_EVAL_TICKET_ID_SET.has(tid) || data.evalKind === 'rolling_7day_2026_12_26';
    if (!isCurrentBatch) continue;
    if (data.status === 'resolved') {
      if (typeof data.evalSlot === 'number' && data.evalSlot >= 1 && data.evalSlot <= SOS_EVAL_TOTAL_CAP) {
        preservedSolvedSlots.push(data.evalSlot);
      }
    } else {
      unsolvedIdsToDelete.push(d.id);
    }
  }

  // Delete unsolved docs in safe Firestore batch chunks (<= 400 ops per commit)
  const CHUNK_SIZE = 400;
  for (let i = 0; i < unsolvedIdsToDelete.length; i += CHUNK_SIZE) {
    const chunk = unsolvedIdsToDelete.slice(i, i + CHUNK_SIZE);
    const wbDel = writeBatch(db);
    for (const docId of chunk) {
      wbDel.delete(doc(db, 'tickets', docId));
    }
    await wbDel.commit();
  }

  clearStaleLocalSosEvalState(new Set(unsolvedIdsToDelete));

  const uniqueSolvedSlots = Array.from(new Set(preservedSolvedSlots)).sort((a, b) => a - b);
  const releasedByDay: Record<string, number> = {};
  for (const dayCfg of SOS_EVAL_7DAY_SCHEDULE) {
    let c = 0;
    for (const s of uniqueSolvedSlots) {
      if (s >= dayCfg.startSlot && s <= dayCfg.endSlot) c += 1;
    }
    releasedByDay[dayCfg.date] = Math.min(dayCfg.cap, c);
  }

  const resetState: SosEvaluationBatchState = {
    id: SOS_EVAL_BATCH_RUN_KEY,
    enabled: true,
    scheduleMode: SOS_EVAL_SCHEDULE_MODE,
    batchRunKey: SOS_EVAL_BATCH_RUN_KEY,
    activeDate: SOS_EVAL_ACTIVE_DATE,
    totalCap: SOS_EVAL_TOTAL_CAP,
    scheduleActivatedAt: nowIso,
    scheduleSeed: DEFAULT_SCHEDULE_SEED,
    releasedSlots: uniqueSolvedSlots,
    releasedByDay,
    scheduledReleasedCount: uniqueSolvedSlots.length,
    resetCount: Number(prevBatch?.resetCount ?? 0) + 1,
    createdAt: prevBatch?.createdAt || nowIso,
    lastResetAt: nowIso,
    lastSyncedAt: nowIso,
  };

  const payload = sanitizeFirestorePayload(resetState);
  const wbMeta = writeBatch(db);
  wbMeta.set(SOS_EVAL_BATCH_DOC_REF(), payload);
  wbMeta.set(SOS_EVAL_LEGACY_POINTER_REF(), payload);
  await wbMeta.commit();

  return resetState;
}

/**
 * Triggers the realistic user follow-up reply (e.g., "Ok thanks", "Theek ha shukriya")
 * 2-3 seconds after a staff member replies to an evaluation SOS ticket.
 * Runs inside an atomic transaction and triggers strictly once per ticket.
 */
export async function cloudTriggerEvalUserFollowUp(
  staffUser: UserAccount,
  ticketId: string
): Promise<SupportTicket | null> {
  if (!staffUser || (staffUser.role !== 'staff' && staffUser.role !== 'admin')) {
    return null;
  }

  const tRef = doc(db, 'tickets', ticketId);
  const nowIso = new Date().toISOString();

  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(tRef);
    if (!snap.exists()) return null;
    const existing = snap.data() as SupportTicket;

    if (
      staffUser.role === 'staff' &&
      existing.assignedStaffId &&
      existing.assignedStaffId.trim().toLowerCase() !== staffUser.id.trim().toLowerCase()
    ) {
      return null;
    }

    const followUpMsg = buildFollowUpUserMessageForTicket(existing, nowIso);
    if (!followUpMsg) {
      return null;
    }

    const prevMessages = normalizeTicketMessages(existing);
    const updatedMessages = [...prevMessages, followUpMsg];

    const patch: Partial<SupportTicket> = {
      messages: updatedMessages,
      evalFollowUpSent: true,
      evalFollowUpSentAt: nowIso,
      lastActivityAt: nowIso,
    };

    tx.update(tRef, sanitizeFirestorePayload(patch));
    return {
      ...existing,
      ...patch,
    };
  });
}

// ======================================================================================
// MANDATORY STAFF FACE VERIFICATION & STAFF-TO-ADMIN DIRECT MESSAGING
// ======================================================================================

export async function cloudGetStaffVerification(
  staffId: string
): Promise<StaffVerificationRecord | null> {
  if (!staffId) return null;
  const snap = await getDoc(doc(db, 'staffVerifications', staffId));
  if (!snap.exists()) return null;
  return snap.data() as StaffVerificationRecord;
}

export async function cloudGetAllStaffVerifications(
  limitCount: number = 150
): Promise<StaffVerificationRecord[]> {
  const q = query(collection(db, 'staffVerifications'), limit(limitCount));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as StaffVerificationRecord);
}

export function subscribeToStaffVerification(
  staffId: string,
  callback: (record: StaffVerificationRecord | null) => void
): Unsubscribe {
  if (!staffId) {
    callback(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'staffVerifications', staffId),
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      callback(snap.data() as StaffVerificationRecord);
    },
    (err) => {
      console.warn('Staff verification listener error:', err);
    }
  );
}

export function subscribeToAllStaffVerifications(
  callback: (records: StaffVerificationRecord[]) => void,
  limitCount: number = 150
): Unsubscribe {
  const q = query(collection(db, 'staffVerifications'), limit(limitCount));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => d.data() as StaffVerificationRecord));
    },
    (err) => {
      console.warn('All staff verifications listener error:', err);
    }
  );
}

export async function cloudSubmitStaffVerification(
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
  if (!staffUser || staffUser.role !== 'staff') {
    throw new Error('Only staff accounts can submit face verification.');
  }

  const check = evaluateStaffVerificationSubmission({
    profilePhotoUrl: payload.profilePhotoUrl,
    liveCaptureUrl: payload.liveCaptureUrl,
  });
  if (!check.valid) {
    throw new Error(check.errorEn || 'Please provide both a profile photo and a live selfie.');
  }

  const nowIso = new Date().toISOString();
  const verifRef = doc(db, 'staffVerifications', staffUser.id);
  const userRef = doc(db, 'users', staffUser.id);

  return await runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) {
      throw new Error('Staff account record not found.');
    }
    const freshUser = userSnap.data() as UserAccount;

    const record: StaffVerificationRecord = {
      staffId: freshUser.id,
      staffName: freshUser.fullName || freshUser.email,
      staffEmail: freshUser.email,
      staffPhone: freshUser.phone || '',
      status: 'pending_verification',
      profilePhotoUrl: payload.profilePhotoUrl.trim(),
      liveCaptureUrl: payload.liveCaptureUrl.trim(),
      profilePhotoHash: payload.profilePhotoHash || undefined,
      liveCaptureHash: payload.liveCaptureHash || undefined,
      profilePhotoSizeBytes: payload.profilePhotoSizeBytes,
      liveCaptureSizeBytes: payload.liveCaptureSizeBytes,
      submittedAt: nowIso,
      rejectionReason: '',
      updatedAt: nowIso,
    };

    const userPatch: Partial<UserAccount> = {
      verificationStatus: 'pending_verification',
      profilePhotoUrl: record.profilePhotoUrl,
      liveCaptureUrl: record.liveCaptureUrl,
      verificationSubmittedAt: nowIso,
      verificationRejectionReason: '',
    };

    tx.set(verifRef, sanitizeFirestorePayload(record), { merge: true });
    tx.update(userRef, sanitizeFirestorePayload(userPatch));

    return {
      record,
      updatedUser: {
        ...freshUser,
        ...userPatch,
      },
    };
  });
}

export async function cloudReviewStaffVerification(
  adminUser: UserAccount,
  staffId: string,
  decision: 'verified' | 'rejected',
  rejectionReason?: string
): Promise<{
  record: StaffVerificationRecord;
  updatedStaffUser: UserAccount;
}> {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new Error('Only the Farm Admin can verify or reject staff accounts.');
  }
  if (!staffId) {
    throw new Error('Invalid staff member ID.');
  }

  const nowIso = new Date().toISOString();
  const cleanReason = decision === 'rejected' ? sanitizeRejectionReason(rejectionReason) : '';
  const verifRef = doc(db, 'staffVerifications', staffId);
  const userRef = doc(db, 'users', staffId);

  return await runTransaction(db, async (tx) => {
    const [userSnap, verifSnap] = await Promise.all([tx.get(userRef), tx.get(verifRef)]);
    if (!userSnap.exists()) {
      throw new Error('Staff account not found.');
    }
    const freshStaff = userSnap.data() as UserAccount;
    const prevVerif = verifSnap.exists() ? (verifSnap.data() as StaffVerificationRecord) : null;

    const status: StaffVerificationStatus = decision;
    const nextRecord: StaffVerificationRecord = {
      staffId: freshStaff.id,
      staffName: freshStaff.fullName || freshStaff.email,
      staffEmail: freshStaff.email,
      staffPhone: freshStaff.phone || '',
      status,
      profilePhotoUrl: prevVerif?.profilePhotoUrl || freshStaff.profilePhotoUrl,
      liveCaptureUrl: prevVerif?.liveCaptureUrl || freshStaff.liveCaptureUrl,
      profilePhotoHash: prevVerif?.profilePhotoHash,
      liveCaptureHash: prevVerif?.liveCaptureHash,
      profilePhotoSizeBytes: prevVerif?.profilePhotoSizeBytes,
      liveCaptureSizeBytes: prevVerif?.liveCaptureSizeBytes,
      submittedAt: prevVerif?.submittedAt || freshStaff.verificationSubmittedAt,
      reviewedAt: nowIso,
      reviewedBy: adminUser.email || adminUser.id,
      rejectionReason: cleanReason,
      updatedAt: nowIso,
    };

    const userPatch: Partial<UserAccount> = {
      verificationStatus: status,
      verificationReviewedAt: nowIso,
      verificationReviewedBy: adminUser.email || adminUser.id,
      verificationRejectionReason: cleanReason,
    };

    tx.set(verifRef, sanitizeFirestorePayload(nextRecord), { merge: true });
    tx.update(userRef, sanitizeFirestorePayload(userPatch));

    return {
      record: nextRecord,
      updatedStaffUser: {
        ...freshStaff,
        ...userPatch,
      },
    };
  });
}

export async function cloudSendAdminStaffChatMessage(input: {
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
  const exactThreadId = String(input.threadStaffId || '').trim();
  if (!exactThreadId) {
    throw new Error('Missing staff thread ID.');
  }

  const validated = validateDirectChatMessageInput({
    text: input.text,
    imageUrl: input.imageUrl,
  });
  if (!validated.valid) {
    throw new Error(validated.errorEn || 'Invalid message.');
  }

  const nowIso = new Date().toISOString();
  const messageId =
    'ADMMSG-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900);

  const threadRef = doc(db, 'adminStaffChats', exactThreadId);
  const msgRef = doc(db, 'adminStaffChats', exactThreadId, 'messages', messageId);

  const message: AdminStaffChatMessage = {
    id: messageId,
    threadStaffId: exactThreadId,
    threadStaffIdLower: normalizeParticipantKey(exactThreadId),
    senderRole: input.senderRole,
    senderId: String(input.senderId || '').trim(),
    senderIdLower: normalizeParticipantKey(input.senderId),
    senderName: String(input.senderName || '').trim(),
    text: validated.cleanText,
    imageUrl: validated.cleanImageUrl,
    imageSizeBytes: input.imageSizeBytes,
    createdAt: nowIso,
    readByAdminAt: input.senderRole === 'admin' ? nowIso : undefined,
    readByStaffAt: input.senderRole === 'staff' ? nowIso : undefined,
    deliveryStatus: 'sent',
  };

  return await runTransaction(db, async (tx) => {
    const threadSnap = await tx.get(threadRef);
    const prev = threadSnap.exists()
      ? normalizeAdminStaffChatThread(threadSnap.id, threadSnap.data() as Record<string, unknown>)
      : null;

    const nextUnreadAdmin =
      input.senderRole === 'staff' ? Number(prev?.unreadByAdminCount ?? 0) + 1 : 0;
    const nextUnreadStaff =
      input.senderRole === 'admin' ? Number(prev?.unreadByStaffCount ?? 0) + 1 : 0;

    const resolvedStaffId = prev?.staffId || exactThreadId;
    const resolvedStaffEmail = String(input.staffEmail || prev?.staffEmail || '').trim();
    const participantKeys = uniqueNormalizedParticipantKeys([
      exactThreadId,
      resolvedStaffId,
      resolvedStaffEmail,
      prev?.uid,
      ...(Array.isArray(prev?.participantKeys) ? prev!.participantKeys! : []),
    ]);

    const thread: AdminStaffChatThread = {
      docId: exactThreadId,
      staffId: resolvedStaffId,
      staffIdLower: normalizeParticipantKey(resolvedStaffId),
      staffEmailLower: normalizeParticipantKey(resolvedStaffEmail),
      participantKeys,
      staffName: String(input.staffName || prev?.staffName || input.staffEmail || exactThreadId).trim(),
      staffEmail: resolvedStaffEmail,
      staffPhone: String(input.staffPhone || prev?.staffPhone || '').trim(),
      staffProfilePhotoUrl: input.staffProfilePhotoUrl || prev?.staffProfilePhotoUrl,
      lastMessageText: buildChatThreadPreview(validated.cleanText, Boolean(validated.cleanImageUrl)),
      lastMessageHasImage: Boolean(validated.cleanImageUrl),
      lastMessageSenderRole: input.senderRole,
      lastMessageAt: nowIso,
      unreadByAdminCount: nextUnreadAdmin,
      unreadByStaffCount: nextUnreadStaff,
      updatedAt: nowIso,
    };

    // IMPORTANT: Spread serverTimestamp() AFTER sanitizeFirestorePayload so FieldValue is never cloned/corrupted
    tx.set(msgRef, {
      ...sanitizeFirestorePayload(message),
      createdAtServer: serverTimestamp(),
    });
    tx.set(
      threadRef,
      {
        ...sanitizeFirestorePayload(thread),
        lastMessageAtServer: serverTimestamp(),
        updatedAtServer: serverTimestamp(),
      },
      { merge: true }
    );

    return { message, thread };
  });
}

/**
 * Strictly self-scoped chat thread lookup for a single staff member.
 * Queries ONLY Firestore docs belonging to this staff member's exact/normalized ID or email —
 * NEVER scans other staff members' Admin-Staff inbox threads.
 */
export async function cloudGetOwnAdminStaffChatThreads(
  staffUser: Pick<UserAccount, 'id' | 'email' | 'role'>
): Promise<AdminStaffChatThread[]> {
  if (!staffUser?.id || staffUser.role !== 'staff') return [];
  const chatsRef = collection(db, 'adminStaffChats');
  const rawId = String(staffUser.id || '').trim();
  const idLower = normalizeParticipantKey(rawId);
  const emailLower = normalizeParticipantKey(staffUser.email);

  const queries = [
    query(chatsRef, where('staffId', '==', rawId), limit(15)),
    ...(idLower ? [query(chatsRef, where('staffIdLower', '==', idLower), limit(15))] : []),
    ...(emailLower ? [query(chatsRef, where('staffEmailLower', '==', emailLower), limit(15))] : []),
    ...(idLower ? [query(chatsRef, where('participantKeys', 'array-contains', idLower), limit(15))] : []),
    ...(emailLower && emailLower !== idLower
      ? [query(chatsRef, where('participantKeys', 'array-contains', emailLower), limit(15))]
      : []),
  ];

  const byDocId = new Map<string, AdminStaffChatThread>();

  // Always check the canonical direct document ref as well
  const directSnap = await getDoc(doc(db, 'adminStaffChats', rawId)).catch(() => null);
  if (directSnap && directSnap.exists()) {
    byDocId.set(
      directSnap.id,
      normalizeAdminStaffChatThread(directSnap.id, directSnap.data() as Record<string, unknown>)
    );
  }

  const snaps = await Promise.all(
    queries.map((q) =>
      getDocs(q).catch((err) => {
        console.warn('Own staff chat thread query error:', err);
        return null;
      })
    )
  );
  for (const snap of snaps) {
    if (!snap) continue;
    snap.forEach((d) => {
      byDocId.set(d.id, normalizeAdminStaffChatThread(d.id, d.data() as Record<string, unknown>));
    });
  }

  return Array.from(byDocId.values()).sort(
    (a, b) =>
      parseFlexibleTimestampMs(b.lastMessageAt || b.updatedAt) -
      parseFlexibleTimestampMs(a.lastMessageAt || a.updatedAt)
  );
}

export async function cloudGetAdminStaffChats(
  limitCount: number = 250
): Promise<AdminStaffChatThread[]> {
  // Intentionally omit Firestore `orderBy` so threads with empty/missing `updatedAt`/`lastMessageAt` are NEVER hidden.
  const q = query(collection(db, 'adminStaffChats'), limit(limitCount));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => normalizeAdminStaffChatThread(d.id, d.data() as Record<string, unknown>))
    .sort(
      (a, b) =>
        parseFlexibleTimestampMs(b.lastMessageAt || b.updatedAt) -
        parseFlexibleTimestampMs(a.lastMessageAt || a.updatedAt)
    );
}

export function subscribeToAdminStaffChats(
  callback: (threads: AdminStaffChatThread[]) => void,
  limitCount: number = 250,
  onError?: (err: unknown) => void
): Unsubscribe {
  // Intentionally omit Firestore `orderBy` so threads with empty/missing `updatedAt`/`lastMessageAt` are NEVER hidden.
  const q = query(collection(db, 'adminStaffChats'), limit(limitCount));
  return onSnapshot(
    q,
    (snap) => {
      const threads = snap.docs
        .map((d) => normalizeAdminStaffChatThread(d.id, d.data() as Record<string, unknown>))
        .sort(
          (a, b) =>
            parseFlexibleTimestampMs(b.lastMessageAt || b.updatedAt) -
            parseFlexibleTimestampMs(a.lastMessageAt || a.updatedAt)
        );
      callback(threads);
    },
    (err) => {
      console.warn('Admin-staff chats listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeToAdminStaffChatThread(
  staffId: string,
  callback: (thread: AdminStaffChatThread | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const exactId = String(staffId || '').trim();
  if (!exactId) {
    callback(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'adminStaffChats', exactId),
    (snap) => {
      callback(
        snap.exists()
          ? normalizeAdminStaffChatThread(snap.id, snap.data() as Record<string, unknown>)
          : null
      );
    },
    (err) => {
      console.warn('Staff chat thread listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeToAdminStaffChatMessages(
  staffId: string,
  callback: (messages: AdminStaffChatMessage[]) => void,
  limitCount: number = 300,
  onError?: (err: unknown) => void
): Unsubscribe {
  const exactId = String(staffId || '').trim();
  if (!exactId) {
    callback([]);
    return () => {};
  }
  // Intentionally omit Firestore `orderBy('createdAt')` so documents with missing,
  // null, or alternate timestamp fields (`timestamp`/`sentAt`) are NEVER silently dropped.
  const q = query(
    collection(db, 'adminStaffChats', exactId, 'messages'),
    limit(Math.max(1, limitCount))
  );
  return onSnapshot(
    q,
    (snap) => {
      const normalized = snap.docs.map((d) =>
        normalizeAdminStaffChatMessage(d.id, d.data() as Record<string, unknown>, exactId)
      );
      callback(normalizeAndSortChatMessages(normalized));
    },
    (err) => {
      console.warn('Admin-staff chat messages listener error:', err);
      onError?.(err);
    }
  );
}

/**
 * Attaches real-time `onSnapshot` listeners to one or more exact Firestore thread doc IDs
 * matching a single staff member (e.g. primary docId + legacy email/case-variant docId) and
 * emits a single deduplicated, chronologically sorted message stream.
 */
export function subscribeToAdminStaffChatMessagesMulti(
  threadDocIds: string[],
  callback: (messages: AdminStaffChatMessage[]) => void,
  limitCount: number = 300,
  onError?: (err: unknown) => void
): Unsubscribe {
  const exactIds = uniqueNonEmptyExactIds(threadDocIds);
  if (exactIds.length === 0) {
    callback([]);
    return () => {};
  }
  if (exactIds.length === 1) {
    return subscribeToAdminStaffChatMessages(exactIds[0], callback, limitCount, onError);
  }

  const perThread = new Map<string, AdminStaffChatMessage[]>();
  const resolved = new Set<string>();

  const emitMerged = () => {
    const combined: AdminStaffChatMessage[] = [];
    for (const list of perThread.values()) {
      combined.push(...list);
    }
    callback(normalizeAndSortChatMessages(combined));
  };

  const unsubs = exactIds.map((docId) =>
    subscribeToAdminStaffChatMessages(
      docId,
      (msgs) => {
        perThread.set(docId, msgs);
        resolved.add(docId);
        // Wait until at least one doc has messages or all docs have fired once to prevent blank flicker
        if (msgs.length > 0 || resolved.size === exactIds.length) {
          emitMerged();
        }
      },
      limitCount,
      (err) => {
        resolved.add(docId);
        if (resolved.size === exactIds.length) {
          emitMerged();
        }
        onError?.(err);
      }
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

export async function cloudMarkAdminStaffChatRead(
  staffId: string,
  readerRole: 'admin' | 'staff'
): Promise<void> {
  const exactId = String(staffId || '').trim();
  if (!exactId) return;
  const threadRef = doc(db, 'adminStaffChats', exactId);
  try {
    const snap = await getDoc(threadRef);
    if (!snap.exists()) return;
    const data = snap.data() as Record<string, unknown>;
    if (readerRole === 'admin') {
      if (Number(data.unreadByAdminCount ?? 0) > 0) {
        await updateDoc(threadRef, { unreadByAdminCount: 0 });
      }
    } else {
      if (Number(data.unreadByStaffCount ?? 0) > 0) {
        await updateDoc(threadRef, { unreadByStaffCount: 0 });
      }
    }
  } catch (err) {
    console.warn('Could not mark admin-staff chat read:', err);
  }
}

/**
 * Fetches a user's SOS tickets together with their LIVE Firestore hen count.
 * - If userHenCount <= 500: strips all staff PII (name, email, phone, photo) before returning. Zero extra staff reads.
 * - If userHenCount > 500: resolves the assigned staff's public support card ({ staffId, fullName, email, phone, profilePhotoUrl })
 *   strictly EXCLUDING `liveCaptureUrl` (which remains Admin-only inside Staff Verification).
 */
export async function cloudGetUserTicketsWithVipContext(
  userId: string,
  limitCount: number = 50
): Promise<{
  tickets: SupportTicket[];
  userHenCount: number;
  isVipSupport: boolean;
  officerCardsByStaffId: Record<string, AssignedSupportOfficerPublicCard>;
}> {
  const [userSnap, rawTickets] = await Promise.all([
    getDoc(doc(db, 'users', userId)),
    cloudGetUserTickets(userId, limitCount),
  ]);

  const liveUser = userSnap.exists() ? (userSnap.data() as UserAccount) : null;
  const userHenCount = resolveUserHenCountForVip(liveUser);
  const isVipSupport = isVipSupportEligible(userHenCount);

  if (!isVipSupport) {
    return {
      tickets: rawTickets.map((t) => sanitizeTicketForPrivacy(t)),
      userHenCount,
      isVipSupport: false,
      officerCardsByStaffId: {},
    };
  }

  // Deduplicate unique assigned staff IDs for tickets that have received a staff reply
  const staffFallbackById = new Map<string, SupportTicket>();
  for (const t of rawTickets) {
    const staffId = (t.assignedStaffId || '').trim();
    if (staffId && hasStaffRepliedToTicket(t) && !staffFallbackById.has(staffId)) {
      staffFallbackById.set(staffId, t);
    }
  }

  const officerCardsByStaffId: Record<string, AssignedSupportOfficerPublicCard> = {};
  await Promise.all(
    Array.from(staffFallbackById.entries()).map(async ([staffId, fallbackTicket]) => {
      try {
        const staffSnap = await getDoc(doc(db, 'users', staffId));
        if (staffSnap.exists()) {
          const staffData = staffSnap.data() as UserAccount;
          // Strict allowlist projection — NEVER reads/returns liveCaptureUrl, password, or wallets
          const card = buildSafePublicOfficerCard(
            staffId,
            {
              id: staffData.id,
              fullName: staffData.fullName,
              email: staffData.email,
              phone: staffData.phone,
              profilePhotoUrl: staffData.profilePhotoUrl,
            },
            fallbackTicket
          );
          if (card) officerCardsByStaffId[staffId] = card;
        } else {
          const fallbackCard = buildSafePublicOfficerCard(staffId, null, fallbackTicket);
          if (fallbackCard) officerCardsByStaffId[staffId] = fallbackCard;
        }
      } catch {
        const fallbackCard = buildSafePublicOfficerCard(staffId, null, fallbackTicket);
        if (fallbackCard) officerCardsByStaffId[staffId] = fallbackCard;
      }
    })
  );

  return {
    tickets: rawTickets,
    userHenCount,
    isVipSupport: true,
    officerCardsByStaffId,
  };
}





