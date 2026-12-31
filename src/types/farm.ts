/**
 * Pak Hen Farm - Core Data Types
 * Strictly production-ready, no mock data flags.
 */

export type UserRole = 'user' | 'admin' | 'staff';

export interface HenPackage {
  id: string;
  hens: number;
  price: number; // in PKR (Rs.)
  dailyEggs: number;
  validityDays: number;
  titleEn: string;
  titleUr: string;
  badgeEn?: string;
  badgeUr?: string;
}

export interface PurchasedPackage {
  id: string;
  packageId: string;
  hens: number;
  purchasePrice: number;
  purchasedAt: string; // ISO string
  approvedAt: string; // ISO string
  activatedAt?: string; // ISO string when package became active / earning cycle started
  expiresAt?: string; // Legacy optional field — ongoing Mudarabah has no fixed 90-day expiry
  tid: string;
  active: boolean;
  shedId?: string; // e.g. 'Shed-101', 'Shed-102', 'Shed-103', 'Shed-104', 'Shed-105'
}

export interface ShedCollectionBreakdown {
  shedId: string;
  userHensInShed: number;
  shedTotalHens: number;
  shedCrackedEggs: number;
  userCrackedEggsLost: number;
  normalIncome: number;
  lossDeductionRs: number;
  netCreditRs: number;
}

export interface EggCollectionRecord {
  id: string;
  userId: string;
  timestamp: string; // ISO string
  date: string; // YYYY-MM-DD
  hensCount: number;
  eggsCollected: number;
  cashEarned: number; // in PKR (final amount credited)
  crackedDeduction?: number; // legacy
  crackedEggsLost?: number; // proportional cracked eggs share deducted
  normalIncome?: number; // User's Active Hens * Rs. 30
  shedLossDeduction?: number; // User's Share of Loss in PKR
  finalCredit?: number; // Normal User Income - User's Share of Loss
  totalShedLossRs?: number;
  lossPerHen?: number;
  shedDeadHens?: number;
  shedCrackedEggs?: number;
  shedBreakdown?: ShedCollectionBreakdown[];
  // Part 2: Actual Farm Performance Mudarabah Audit Fields (strictly additive)
  dailyFarmRecordId?: string;
  dailyFarmRecordDate?: string;
  farmOutcome?: 'profit' | 'loss' | 'breakeven';
  farmGrossRevenuePkr?: number;
  farmTotalExpensesPkr?: number;
  farmNetProfitOrLossPkr?: number;
  farmEggMarketPricePkr?: number;
  mudarabahInvestorPoolPkr?: number;
  mudarabahMudaribSharePkr?: number;
  mudarabahBasis?: 'actual_farm_record';
  // Automatic daily credit on Admin Daily Farm Entry + Shed-specific tracking (strictly additive)
  shedId?: string;
  autoCredited?: boolean;
  activeCapitalInShedPkr?: number;
  activeDays?: number;
  shareRatio?: number;
  walletDeductionPkr?: number; // Amount deducted from walletBalance on a Loss Day (may push balance negative)
  walletBalanceAfterPkr?: number; // Post-entry wallet balance snapshot (can be negative e.g. -200)
  capitalLossDeductionPkr?: number; // Principal capital deducted on heavy mortality or major uncovered loss
  hensReduced?: number; // Active hens reduced proportionally due to heavy mortality / major capital loss
  capitalAdjustmentReason?: 'heavy_mortality' | 'uncovered_loss' | 'both';
  reserveOffsetAppliedPkr?: number;
}

export type UserStatus = 'active' | 'suspended' | 'banned';

export interface UserAccount {
  id: string;
  email: string;
  password: string; // Stored securely for session matching
  fullName: string;
  phone: string;
  easypaisaTitle: string;
  easypaisaNumber: string;
  paymentGateway?: string; // 'easypaisa' | 'jazzcash' | 'sadapay' | 'upaisa' | 'bank'
  paymentAccountTitle?: string;
  paymentAccountNumber?: string;
  paymentBankName?: string;
  role: UserRole;
  status?: UserStatus; // 'active' | 'suspended' | 'banned'
  statusReason?: string;
  statusUpdatedAt?: string;
  walletBalance: number; // in PKR
  activeHens: number;
  referralCode: string;
  referredBy?: string;
  createdAt: string;
  lastEggCollectionAt?: string; // ISO string
  packages: PurchasedPackage[];
  claimedMilestoneTargets?: string[]; // e.g. ['target_a', 'target_b', 'target_c', 'target_d']
  milestoneBonusesEarned?: number; // Total extra PKR milestone bonuses credited
  // Part 1 Mudarabah Additive Fields (never alters existing walletBalance/activeHens/packages)
  lockedPayoutAccountNumber?: string; // Canonical One User = One Personal Bank/Wallet Account
  lockedPayoutAccountKey?: string; // Normalized unique lookup key for payoutAccountLocks
  lockedPayoutAccountTitle?: string;
  lockedPayoutGateway?: string;
  lockedPayoutBankName?: string;
  lockedPayoutAccountSetAt?: string;
  capitalLossAdjustmentsTotal?: number; // Cumulative Mudarabah net capital loss deductions (when loss > reserve)
  // Part 3 Mudarabah Agreement Acceptance Audit Fields (strictly additive)
  mudarabahAgreementAcceptedAt?: string; // ISO timestamp when user accepted the Mudarabah Agreement
  mudarabahAgreementVersion?: string; // e.g. 'v1.0-shariah-50-50'
  // Staff System Additive Fields (never alters existing investor balances or packages)
  staffActive?: boolean; // true = active staff can log in; false = deactivated by Admin
  staffInviteWalletBalance?: number; // Separate Wallet 1: 30% Invite Commission Wallet (PKR)
  staffSosWalletBalance?: number; // Separate Wallet 2: Rs. 50 per Solved SOS Bonus Wallet (PKR)
  staffCommissionRatePct?: number; // Default 30% of qualifying invited purchases
  staffSolvedTicketsCount?: number; // Total SOS tickets marked Solved by this staff member
  staffRegisteredBy?: string;
  staffRegisteredAt?: string;
  staffNormalizedPhone?: string; // Canonical digits-only phone key for Gmail/Phone Staff login
  // Mandatory Staff Face Verification Gate (strictly additive)
  verificationStatus?: StaffVerificationStatus; // 'pending_profile' | 'pending_verification' | 'verified' | 'rejected'
  verificationRejectionReason?: string;
  profilePhotoUrl?: string;
  liveCaptureUrl?: string;
  verificationSubmittedAt?: string;
  verificationReviewedAt?: string;
  verificationReviewedBy?: string;
  // Dynamic Manual Staff Management Additive Fields (zero hardcoding; read live via onSnapshot)
  sosRewardRate?: number; // Per-solved-SOS reward in PKR (defaults to 50 when unset)
  dailySosQuota?: number; // Personal daily staggered SOS schedule quota (0 = global pool; 1..200 = hard daily cap in PKT)
  sosDailyQuotaDate?: string; // YYYY-MM-DD in PKT (Asia/Karachi) for daily claim/solve counters
  sosClaimedTodayCount?: number; // Number of SOS tickets claimed/locked by this staff on sosDailyQuotaDate (PKT)
  sosSolvedTodayCount?: number; // Number of SOS tickets solved by this staff on sosDailyQuotaDate (PKT)
  statusUpdatedBy?: string;
  // 3-Minute SOS Reply SLA Auto-Suspend Fields (strictly additive)
  suspendedReason?: string;
  suspendedAt?: string;
  slaBreachCount?: number;
  lastSlaBreachedTicketId?: string;
  // Agency System Additive Fields (never alters existing investor walletBalance/activeHens/packages)
  agencyStatus?: 'none' | 'pending' | 'active' | 'expired';
  agencyWalletBalance?: number; // Separate 30% Agency Commission Wallet (PKR) — NEVER mixed with Main Wallet
  agencyCommissionRatePct?: number; // Default 30% on qualifying invited purchases
  agencyActivatedAt?: string; // ISO timestamp when Admin approved Agency
  agencyCycleStartedAt?: string; // Current 7-day weekly requirement window start (ISO)
  agencyCycleEndsAt?: string; // Current 7-day weekly requirement deadline (ISO)
  agencyCycleQualifyingPurchasesCount?: number; // Qualifying Rs. 1,000+ invited purchases in current 7-day window
  agencyLastQualifyingPurchaseAt?: string;
  agencyExpiredAt?: string;
  agencyPendingRequestId?: string;
}

export interface FarmBanner {
  id: string; // 'banner-1', 'banner-2', 'banner-3', 'banner-4'
  title: string;
  subtitle?: string;
  imageUrl: string;
  linkUrl?: string;
  active: boolean;
  order: number;
}

export type FarmGalleryMediaType = 'photo' | 'video';

export interface FarmGalleryItem {
  id: string;
  type: FarmGalleryMediaType;
  title: string;
  titleUr?: string;
  caption?: string;
  captionUr?: string;
  mediaUrl: string; // image or video URL (MP4, YouTube embed/link)
  thumbnailUrl?: string; // poster for video
  duration?: string; // e.g. "1:45"
  location?: string; // e.g. "Shed-101, Sargodha, Punjab"
  uploadedAt: string;
  createdAt?: string;
  likesCount?: number;
  viewsCount?: number;
  order?: number;
  active: boolean;
  isActive?: boolean;
}

export type OrderStatus = 'pending' | 'approved' | 'rejected';

export interface HenOrder {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userPhone: string;
  packageId: string;
  hensCount: number;
  amount: number;
  senderEasypaisaNumber?: string;
  senderEasypaisaTitle?: string;
  tid: string; // Transaction ID / Hash
  tidNormalized?: string; // Lowercase trimmed TrxID for indexed duplicate lookups
  status: OrderStatus;
  submittedAt: string;
  reviewedAt?: string;
  adminNote?: string;
  commissionPaid?: boolean;
  shedId?: string;
  paymentMethodId?: string;
  paymentMethodTitle?: string;
  proofSlipUrl?: string; // Server URL (/uploads/slips/...) or compressed JPEG data URL
  proofSlipSizeBytes?: number;
}

export type PaymentMethodType = 'jazzcash' | 'easypaisa' | 'bank' | 'usdt' | 'other';

export interface PaymentAccount {
  id: string; // e.g. 'pm_1', 'pm_2'
  type: PaymentMethodType;
  title: string; // e.g. 'JazzCash Official', 'Easypaisa Official', 'Meezan Bank Ltd', 'USDT TRC-20'
  titleUr?: string;
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
  qrCodeUrl?: string; // Base64 image data URL
  instructions?: string;
  instructionsUr?: string;
  active: boolean;
  isActive?: boolean;
  status?: 'active' | 'disabled' | 'inactive';
  displayOrder: number;
  createdAt: string;
}

export interface PaymentSettings {
  customGreeting?: string;
  customGreetingUr?: string;
  updatedAt?: string;
}

export interface FarmProfileSettings {
  farmName: string;
  farmBio: string;
  farmBioUr?: string;
  location: string; // Fully manual, blank if not set (no forced Sargodha)
  helpline: string;
  avatar: string;
  coverUrl?: string;
  updatedAt?: string;
}

export type WithdrawalStatus = 'pending' | 'paid' | 'rejected';

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amount: number; // in PKR
  eggsEquivalent: number; // amount / 30 (0 for staff combined wallet payouts)
  easypaisaNumber: string;
  easypaisaTitle: string;
  status: WithdrawalStatus;
  requestedAt: string;
  processedAt?: string;
  adminNote?: string;
  deductedFromWallet?: boolean;
  walletType?: 'investor_main' | 'staff_combined';
  payoutMethod?: 'JazzCash' | 'Easypaisa';
  deductedFromInviteWallet?: number;
  deductedFromSosWallet?: number;
}

export interface SupportTicketMessage {
  id: string;
  senderRole: 'user' | 'staff' | 'admin';
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
  seenByStaffAt?: string;
  seenByUserAt?: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  subject: string;
  message: string;
  status: 'open' | 'locked' | 'in_progress' | 'resolved' | 'solved';
  read?: boolean;
  createdAt: string;
  staffReply?: string;
  repliedAt?: string;
  // Shared First-Claim / First-Solve Broadcast Pool & Exclusive Lock Fields (strictly additive)
  broadcastPool?: boolean; // true = broadcast to ALL active, non-suspended, non-blocked staff queues until claimed
  lockedByStaffId?: string; // Exact UID of first staff member who claimed/locked this ticket
  lockedByStaffIdLower?: string; // Lowercase normalized UID for case-insensitive matching/queries
  lockedAt?: string; // ISO timestamp when ticket was claimed/locked
  claimedAt?: string; // ISO timestamp when ticket was claimed (aliases lockedAt for SLA deadline)
  responseDeadlineAt?: string; // ISO timestamp (createdAt or claimedAt + 180 seconds)
  firstStaffRepliedAt?: string; // ISO timestamp of the first staff/admin reply (clears SLA)
  sla_breached?: boolean; // true once idempotently breached after exceeding 3-minute reply limit
  slaBreachedAt?: string; // ISO timestamp when the SLA breach was recorded
  slaBreachedStaffId?: string; // Staff UID responsible when breached (if claimed/assigned)
  slaCleared?: boolean; // true once a staff/admin reply stopped the SLA timer
  slaMet?: boolean; // true if replied before responseDeadlineAt
  slaReleasedFromStaffId?: string; // Staff UID from whom a stuck ticket was released on auto-suspend
  slaReleasedAt?: string; // ISO timestamp when released back to the open broadcast pool
  rewarded?: boolean; // Strictly synced with sosBonusPaid so no ticket can ever pay twice
  solvedPktDate?: string; // YYYY-MM-DD in PKT (Asia/Karachi) when solved
  // Messenger SOS Chat, Seen Status, First-Reply Lock & Rs. 50 Solved Bonus Fields (strictly additive)
  messages?: SupportTicketMessage[];
  seenByStaff?: boolean;
  seenByStaffAt?: string;
  seenByStaffId?: string;
  seenByStaffName?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignedStaffEmail?: string;
  assignedAt?: string;
  solvedAt?: string;
  solvedByStaffId?: string;
  solvedByStaffName?: string;
  sosBonusPaid?: boolean;
  sosBonusAmountPkr?: number;
  sosBonusCreditedAt?: string;
  sosBonusCreditedToStaffId?: string;
  lastActivityAt?: string;
  // Automated SOS Evaluation & Training Queue metadata (internal only; never shown to staff)
  evalSlot?: number;
  evalDayKey?: string; // e.g. '2026-12-26'
  evalDayIndex?: number; // 1..4 (window index) or legacy 1..7
  evalKind?:
    | 'immediate'
    | 'scheduled'
    | 'staggered_7day'
    | 'single_day_2026_12_26'
    | 'rolling_7day_2026_12_26'
    | 'personal_daily_quota';
  evalFollowUpText?: string;
  evalFollowUpSent?: boolean;
  evalFollowUpSentAt?: string;
  // Dynamic per-staff personal daily staggered SOS quota ownership (strictly isolated to this staff + Admin)
  personalQuotaForStaffId?: string;
  personalQuotaForStaffEmailLower?: string;
  assignedStaffEmailLower?: string;
  solvedByStaffIdLower?: string;
  personalQuotaDate?: string; // YYYY-MM-DD in PKT
  personalQuotaSlot?: number; // 1-indexed slot
  sosRewardRateApplied?: number; // Exact per-ticket reward rate credited when solved
}

export interface PersonalStaffQuotaState {
  id: string; // e.g. personalSosQuota_${staffId}
  staffId: string;
  date: string; // YYYY-MM-DD in PKT (Asia/Karachi)
  dailyQuota: number; // Configured quota (1..200)
  releasedSlots: number[]; // Unique 1..dailyQuota slots already released today
  quotaActivatedAt?: string; // ISO timestamp when current quota became active (supports mid-day start)
  lastTicketReleasedAt?: string; // ISO timestamp for anti-dump cooldown
  lastSyncedAt?: string;
  createdAt: string;
}

/**
 * Narrow public support officer card shown inside SOS Chat ONLY when the ticket
 * creator has strictly more than 500 active hens and a staff member has replied.
 * NEVER includes `liveCaptureUrl` (admin-only verification selfie).
 */
export interface AssignedSupportOfficerPublicCard {
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  profilePhotoUrl?: string;
}

export interface SosEvalDayScheduleConfig {
  dayIndex: number; // 1..7
  date: string; // YYYY-MM-DD in PKT (UTC+5)
  startTimePkt: string; // e.g. '14:35' on Day 1, '11:00' on Days 2..7
  endTimePkt: string; // '23:00'
  labelEn: string;
  labelUr: string;
  cap: number; // Daily varying cap (50, 60, or 70 -> 430 total)
  startSlot: number; // 1-indexed inclusive global slot
  endSlot: number; // 1-indexed inclusive global slot
}

export interface SosEvalWindowConfig {
  windowIndex: number; // 1..4
  key: string; // e.g. 'w1_1430_1630'
  date: string; // '2026-12-26'
  startTimePkt: string; // '14:30'
  endTimePkt: string; // '16:30'
  labelEn: string;
  labelUr: string;
  cap: number;
  startSlot: number;
  endSlot: number;
}

export interface SosEvaluationBatchState {
  id: 'sosEvaluationBatch' | string;
  enabled: boolean;
  scheduleMode?: '7day_staggered' | 'single_day_2026_12_26' | '7day_rolling_2026_12_26';
  batchRunKey?: string; // Deterministic run key e.g. 'batch_2026_12_26_7d'
  activeDate?: string; // e.g. '2026-12-26'
  totalCap?: number; // e.g. 430
  scheduleActivatedAt?: string; // ISO timestamp when schedule was activated
  scheduleSeed?: string; // Deterministic seed for randomized natural pacing
  immediateClearedAfterReset?: boolean;
  releasedSlots: number[]; // Unique 1..430 slots already released
  releasedByDay?: Record<string, number>; // e.g. { '2026-12-26': 12, ... }
  releasedByWindow?: Record<string, number>; // legacy optional
  lastTicketReleasedAt?: string; // ISO timestamp of the latest released eval ticket (anti-dump drip)
  lastTicketReleasedDate?: string; // PKT YYYY-MM-DD of latest released eval ticket
  immediateReleasedCount?: number; // legacy optional
  scheduledReleasedCount: number; // Total scheduled slots released (0..430)
  resetCount: number;
  createdAt: string;
  lastSyncedAt?: string;
  lastResetAt?: string;
}

export interface SosEvalDaySummaryRow {
  dayIndex: number;
  date: string;
  labelEn: string;
  labelUr: string;
  timeRangePkt?: string;
  cap: number;
  releasedCount: number;
  solvedCount: number;
  status: 'completed' | 'active_window' | 'upcoming_today' | 'after_window' | 'future' | 'past';
}

export interface StaffLeaderboardEntry {
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  referralCode: string;
  isActive: boolean;
  totalSosSolvedCount: number;
  totalSosBonusEarnedPkr: number;
  currentSosWalletBalancePkr: number;
  evalBatchSolvedCount: number;
  sosRewardRate?: number;
  dailySosQuota?: number;
  rank: number;
}

export interface GlobalFarmStats {
  totalCollected: number;
  cracked: number;
  netFresh: number;
  lastUpdated: string;
  totalActiveHens?: number;
  totalCapacity?: number;
  totalMortality?: number;
  shedCount?: number;
}

// ---------------- ADVANCED REAL-WORLD SHED & MUDARABAH TYPES ----------------

export interface FarmShed {
  id: string; // 'Shed-101' | 'Shed-102' | 'Shed-103' | 'Shed-104' | 'Shed-105'
  nameEn: string;
  nameUr: string;
  name?: string;
  location?: string;
  capacity: number; // 5000
  totalHens: number; // Current active hens in this shed (independent per shed)
  dailyEggCollection?: number; // Independent daily egg collection recorded for this shed
  netFreshEggs?: number; // Computed dailyEggCollection - crackedEggsCount
  mortalityCount: number; // Total deceased hens recorded in this shed
  dailyMortalityCount?: number; // Most recent mortality event count logged
  crackedEggsCount?: number; // Raw Number of Cracked/Damaged Eggs in this shed (e.g. 50)
  crackedEggRate: number; // Percentage 0 - 100 (kept for backwards compatibility)
  hasSicknessAlert: boolean; // Sickness declared
  sicknessMessageEn?: string;
  sicknessMessageUr?: string;
  lastUpdated: string;
}

export type AlertType = 'mortality' | 'sickness' | 'general' | 'admin_message';

export interface UserAlert {
  id: string;
  userId: string;
  shedId: string;
  type: AlertType;
  titleEn: string;
  titleUr: string;
  messageEn: string;
  messageUr: string;
  title?: string;
  titleUrdu?: string;
  message?: string;
  messageUrdu?: string;
  senderHeader?: string; // e.g. 'From: Pak Hen Farm'
  isCustomAdminMessage?: boolean;
  medicalFeeAmount?: number; // Total fee in PKR
  medicalFeeRequired?: number;
  perHenRate?: number; // Tiered rate e.g. 200, 170, 140
  hensCount?: number;
  tierLabel?: string;
  tierLabelUrdu?: string;
  medicalFeePaid?: boolean;
  createdAt: string;
  resolved?: boolean;
  hensDeducted?: number;
  percentageLoss?: number;
  financialLossDeducted?: number;
  amountDeducted?: number;
  read?: boolean;
  readAt?: string;
  paidAt?: string;
  paymentPendingVerification?: boolean;
  pendingTid?: string;
  paymentMethod?: 'wallet' | PaymentMethodType;
}

export type MedicalPaymentStatus = 'pending' | 'approved' | 'rejected';

export interface MedicalPaymentOrder {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userPhone: string;
  shedId: string;
  alertId?: string;
  hensCount: number;
  perHenRate: number;
  amount: number; // Tiered total fee in PKR
  paymentMethod: 'wallet' | PaymentMethodType;
  tid?: string; // Transaction ID
  senderName?: string;
  senderNumber?: string;
  status: MedicalPaymentStatus;
  submittedAt: string;
  reviewedAt?: string;
  adminNote?: string;
}

export interface ShedPerformancePoint {
  date: string; // Formatted date e.g. 'Nov 1'
  fullDate: string; // YYYY-MM-DD
  freshEggs: number; // Daily Fresh Egg Yield
  mortalityDeaths: number; // Mortality count
  crackedEggs: number; // Cracked egg count
  totalLoss: number; // mortalityDeaths + crackedEggs
  capacity: number;
  efficiencyPercent: number;
}

// ---------------- PART 1: 50/50 MUDARABAH LEDGER, RESERVE & 2-MONTH CAPITAL EXIT ----------------

export interface MudarabahPeriodInput {
  periodLabel: string; // e.g. 'Dec 2026 Settlement'
  periodStart: string; // ISO string
  periodEnd: string; // ISO string
  eggsSold: number;
  actualMarketPricePkr: number; // Real market price per egg in PKR
  otherFarmIncomePkr: number; // Manure, culled birds, misc farm income
  feedCostPkr: number;
  medicineVaccinesCostPkr: number;
  staffSalariesCostPkr: number;
  otherOperationalExpensesPkr: number;
  naturalMortalityLossAdjustmentPkr: number;
  reserveAllocationPercent?: number; // Optional % of Net Profit retained in undistributed profit reserve (default 0)
  mudaribNegligenceRecorded?: boolean; // Only if negligence/breach is recorded does Mudarib bear capital loss
  negligenceNote?: string;
  notes?: string;
}

export interface MudarabahInvestorAllocation {
  userId: string;
  userName: string;
  userEmail: string;
  activeCapitalPkr: number;
  activeDaysInPeriod: number;
  capitalTimeWeight: number;
  shareRatio: number; // 0..1
  profitCreditPkr: number; // Credited to wallet when Net Profit > 0
  capitalLossDeductionPkr: number; // Deducted from active capital when Net Loss > Reserve (and no negligence)
}

export interface MudarabahPeriodRecord extends MudarabahPeriodInput {
  id: string;
  eggRevenuePkr: number;
  totalRevenuePkr: number;
  totalExpensesPkr: number;
  netProfitOrLossPkr: number; // totalRevenuePkr - totalExpensesPkr
  outcome: 'profit' | 'loss' | 'breakeven';
  reserveBeforePkr: number;
  reserveContributionPkr: number;
  reserveOffsetUsedPkr: number;
  reserveAfterPkr: number;
  distributableNetProfitPkr: number;
  mudaribSharePkr: number; // 50% when Net Profit > 0; 0 during normal loss
  mudaribManagementFeePkr: number; // Strictly 0 during normal business loss
  mudaribLiabilityPkr: number; // > 0 only when negligence/breach is recorded on a loss
  investorPoolSharePkr: number; // 50% of distributable net profit when Net Profit > 0
  investorCapitalLossPoolPkr: number; // Remaining loss after reserve offset when Net Loss < 0
  totalActiveCapitalPkr: number;
  eligibleInvestorCount: number;
  allocations: MudarabahInvestorAllocation[];
  settledAt: string;
  settledBy: string;
}

export interface MudarabahReserveState {
  id: 'default';
  balancePkr: number;
  totalContributionsPkr: number;
  totalLossOffsetsPkr: number;
  lastUpdatedAt: string;
  lastUpdatedBy?: string;
  notes?: string;
}

export type CapitalExitStatus = 'notice_active' | 'ready_for_settlement' | 'settled' | 'cancelled';

export interface CapitalExitRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  userShedIds?: string[];
  userActiveHens?: number;
  requestedCapitalPkr: number;
  activeCapitalAtRequestPkr: number;
  requestedAt: string; // ISO string
  noticeEndsAt: string; // ISO string (strictly 2 calendar months from requestedAt)
  noticeMonths: number; // 2
  status: CapitalExitStatus;
  payoutGateway: string;
  payoutAccountNumber: string;
  payoutAccountTitle: string;
  payoutBankName?: string;
  subjectToActualFarmPnL: true;
  cumulativePnLAdjustmentDuringNoticePkr: number; // Net capital adjustment (+profit / -loss) accrued during 2-month notice
  finalSettlementPkr?: number;
  settledAt?: string;
  settledBy?: string;
  cancelledAt?: string;
  adminNote?: string;
  userNote?: string;
}

export type AdminNotificationType =
  | 'capital_exit_submitted'
  | 'capital_exit_cancelled'
  | 'withdrawal_submitted';

export interface AdminNotification {
  id: string;
  type: AdminNotificationType;
  referenceId: string; // e.g., CEXIT-... or WDR-...
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  amountPkr: number;
  payoutGateway?: string;
  payoutAccountNumber?: string;
  payoutAccountTitle?: string;
  noticeEndsAt?: string; // Maturity date ISO string for capital exit notices
  shedIds?: string[];
  activeHens?: number;
  titleEn: string;
  titleUr: string;
  messageEn: string;
  messageUr: string;
  createdAt: string;
  read: boolean;
  readAt?: string;
  readBy?: string;
  syntheticBackfill?: boolean; // True only when synthesized client-side for legacy active notices without a persisted adminAlerts doc
}

export interface PayoutAccountLock {
  accountKey: string; // Normalized account key (Firestore doc ID)
  userId: string;
  userEmail: string;
  userName: string;
  gateway?: string;
  accountNumberDisplay: string;
  accountTitle?: string;
  bankName?: string;
  lockedAt: string;
  updatedAt?: string;
}

// ---------------- PART 2: ADMIN DAILY / PERIODIC REAL FARM RECORD ----------------

export type DailyFarmRecordType = 'daily' | 'periodic';

export interface DailyFarmRecordInput {
  recordDate: string; // YYYY-MM-DD (or period end date)
  shedId?: string; // 'Shed-101'..'Shed-105' or 'ALL' for farm-wide
  periodType: DailyFarmRecordType; // 'daily' | 'periodic'
  periodLabel?: string; // Optional custom label e.g. 'Dec 10, 2026 Shed-101 Farm Log'
  aliveHensCount: number; // Actual alive hens in target shed/farm
  naturalMortalityCount: number; // Dead hens (natural mortality)
  eggsProduced: number; // Total physical eggs produced
  eggsSold: number; // Total physical eggs sold
  eggMarketPricePkr: number; // Actual market price per egg in PKR
  otherFarmIncomePkr?: number; // Optional misc farm income
  feedCostPkr: number; // Actual feed cost
  medicineVaccineCostPkr: number; // Actual medicine/vaccine cost
  staffSalariesPkr: number; // Actual staff salaries
  otherFarmExpensesPkr: number; // Actual other operational farm expenses
  naturalMortalityLossAdjustmentPkr?: number; // Optional financial loss adjustment for natural mortality
  mudaribNegligenceRecorded?: boolean; // True ONLY if proven Mudarib negligence/breach caused loss
  negligenceNote?: string; // Optional audit note when negligence is recorded
  notes?: string;
}

export interface DailyFarmRecord extends DailyFarmRecordInput {
  id: string; // e.g. 'DFR-2026-12-10-Shed-101-...'
  shedId: string; // Target shed ('Shed-101'..'Shed-105' or 'ALL')
  eggSalesRevenuePkr: number; // eggsSold * eggMarketPricePkr
  grossRevenuePkr: number; // eggSalesRevenuePkr + otherFarmIncomePkr
  totalExpensesPkr: number; // feed + medicine/vaccines + staff salaries + other farm expenses + mortality adjustment
  netProfitOrLossPkr: number; // grossRevenuePkr - totalExpensesPkr
  outcome: 'profit' | 'loss' | 'breakeven';
  mudaribSharePkr: number; // 50% of Net Profit when > 0; Rs. 0 on loss/break-even
  investorPoolSharePkr: number; // 50% of Net Profit when > 0; Rs. 0 on loss/break-even
  investorProfitPerAliveHenPkr: number; // investorPoolSharePkr / aliveHensCount (exact float rounded to 2 decimals)
  netProfitOrLossPerAliveHenPkr?: number; // netProfitOrLossPkr / aliveHensCount
  netProfitOrLossPerEggPkr?: number; // netProfitOrLossPkr / (eggsSold || eggsProduced)
  investorProfitPerEggPkr?: number; // investorPoolSharePkr / (eggsSold || eggsProduced)
  eggsProducedPerAliveHen: number; // eggsProduced / aliveHensCount
  reserveOffsetUsedPkr?: number; // Amount deducted from undistributed profit reserve on a Net Loss day
  investorCapitalLossPoolPkr?: number; // Remaining normal loss borne proportionally by active investors' capital/wallet
  mudaribLiabilityPkr?: number; // Loss borne by Pak Hen Farm if proven negligence/breach was recorded
  heavyMortalityTriggered?: boolean; // True when single-entry mortality triggered proportional hen & capital adjustment
  totalWalletDeductedPkr?: number; // Total PKR deducted across affected investor wallets on a Loss Day
  totalCapitalDeductedPkr?: number; // Total Principal Capital deducted across affected investors
  totalHensReduced?: number; // Total active hens proportionally reduced on heavy mortality / major capital loss
  autoCreditedInvestorsCount?: number; // Number of eligible investors auto-credited on publish
  totalAutoCreditedPkr?: number; // Total PKR automatically credited across eligible wallets
  autoCreditedAt?: string; // ISO timestamp when auto-credit completed
  recordedAt: string; // ISO string
  recordedBy: string; // Admin email/name
}

export type AgencyStatus = 'none' | 'pending' | 'active' | 'expired';

export type AgencyPaymentMethod = 'main_wallet' | 'jazzcash_merchant';

export type AgencyRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AgencyRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  feeAmountPkr: number;
  paymentMethod: AgencyPaymentMethod;
  walletDeducted: boolean;
  walletRefunded?: boolean;
  paymentAccountId?: string;
  paymentAccountTitle?: string;
  paymentAccountNumber?: string;
  senderName?: string;
  senderNumber?: string;
  tid?: string;
  tidNormalized?: string;
  proofSlipUrl?: string;
  proofSlipSizeBytes?: number;
  status: AgencyRequestStatus;
  submittedAt: string;
  processedAt?: string;
  processedBy?: string;
  adminNote?: string;
}

export interface AgencyCommissionRecord {
  id: string;
  agencyOwnerId: string;
  agencyOwnerName: string;
  agencyOwnerEmail: string;
  buyerUserId: string;
  buyerName: string;
  buyerEmail: string;
  orderId: string;
  packageId: string;
  packageAmountPkr: number;
  hensCount: number;
  commissionRatePct: number;
  commissionAmountPkr: number;
  qualifiesForWeeklyMaintenance: boolean;
  createdAt: string;
}

export type StaffVerificationStatus =
  | 'pending_profile'
  | 'pending_verification'
  | 'verified'
  | 'rejected';

export interface StaffVerificationRecord {
  staffId: string;
  staffName: string;
  staffEmail: string;
  staffPhone: string;
  status: StaffVerificationStatus;
  profilePhotoUrl?: string;
  liveCaptureUrl?: string;
  profilePhotoHash?: string; // 16-char hex 8x8 perceptual aHash for non-blocking duplicate warning
  liveCaptureHash?: string; // 16-char hex 8x8 perceptual aHash for non-blocking duplicate warning
  profilePhotoSizeBytes?: number;
  liveCaptureSizeBytes?: number;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  updatedAt: string;
}

export interface AdminStaffChatThread {
  docId?: string; // Exact Firestore document ID under adminStaffChats/{docId}
  staffId: string;
  staffIdLower?: string;
  staffEmailLower?: string;
  participantKeys?: string[];
  uid?: string; // Optional legacy uid participant alias
  staffName: string;
  staffEmail: string;
  staffPhone: string;
  staffProfilePhotoUrl?: string;
  lastMessageText: string;
  lastMessageHasImage?: boolean;
  lastMessageSenderRole: 'staff' | 'admin';
  lastMessageAt: string;
  unreadByAdminCount: number;
  unreadByStaffCount: number;
  updatedAt: string;
}

export interface AdminStaffChatMessage {
  id: string;
  threadStaffId: string;
  threadStaffIdLower?: string;
  senderRole: 'staff' | 'admin';
  senderId: string;
  senderIdLower?: string;
  senderName: string;
  text: string;
  imageUrl?: string;
  imageSizeBytes?: number;
  createdAt: string;
  readByAdminAt?: string;
  readByStaffAt?: string;
  deliveryStatus?: 'sending' | 'sent' | 'failed'; // Client-only optimistic UI status
}



