import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  UserAccount,
  SupportTicket,
  WithdrawalRequest,
  SosEvaluationBatchState,
  PersonalStaffQuotaState,
  StaffVerificationRecord,
  AdminStaffChatThread,
} from '../types/farm';
import {
  apiGetStaffTickets,
  apiSubscribeStaffTickets,
  apiMarkTicketSeenByStaff,
  apiStaffOpenAndLockTicket,
  apiStaffReplyTicket,
  apiProcessTicketSlaBreach,
  apiStaffMarkTicketSolved,
  apiGetMyReferrals,
  apiGetUserWithdrawals,
  apiRequestStaffWithdrawal,
  apiSyncSosEvaluationQueue,
  apiSyncPersonalStaffQueue,
  apiTriggerEvalUserFollowUp,
  apiSubscribeStaffVerification,
  apiSubscribeAdminStaffChatThread,
  apiGetOwnAdminStaffChatThreads,
  getFriendlyErrorMessage,
} from '../services/api';
import { getNextEvaluationCheckDelayMs } from '../utils/sosEvalQueue';
import {
  getNextPersonalQuotaCheckDelayMs,
  isTicketVisibleToStaff,
  planDuePersonalStaffRelease,
} from '../utils/personalStaffQueue';
import {
  doesThreadMatchStaffUser,
  normalizeParticipantKey,
  parseFlexibleTimestampMs,
  uniqueNonEmptyExactIds,
} from '../utils/staffInboxUtils';
import {
  canStaffAccessSosQueue,
  getVerificationStatusLabel,
  buildUnreadStaffChatCount,
} from '../utils/staffVerificationRules';
import { StaffFaceVerificationGate } from './StaffFaceVerificationGate';
import { StaffAdminChatPanel } from './StaffAdminChatPanel';
import {
  WalletSyncStatus,
  formatWalletBalanceDisplay,
} from '../utils/liveBalance';
import {
  STAFF_INVITE_COMMISSION_RATE_PCT,
  STAFF_MIN_WITHDRAWAL_PKR,
  STAFF_WITHDRAWAL_WINDOW_LOCKED_EN,
  STAFF_WITHDRAWAL_WINDOW_LOCKED_UR,
  getStaffWithdrawalDateWindow,
  isStaffBlocked,
  isStaffSuspended,
  normalizeDailySosQuota,
  resolveStaffSosRewardRate,
  StaffPayoutMethod,
  normalizeTicketMessages,
  evaluateStaffTicketAccess,
  evaluateDailyQuotaCap,
  evaluateTicketSlaStatus,
  formatSlaCountdown,
  isTicketSolvedStatus,
  evaluateSosSolvedBonusEligibility,
  calculateStaffInviteCommission,
  getStaffWalletBreakdown,
  evaluateStaffWithdrawalRequest,
} from '../utils/staffRules';
import {
  Wallet,
  Gift,
  LifeBuoy,
  MessageSquare,
  Send,
  CheckCircle2,
  CheckCheck,
  Lock,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  Share2,
  Users,
  Sparkles,
  AlertCircle,
  Loader2,
  Phone,
  Mail,
  Award,
  ArrowLeft,
  FolderOpen,
  ArrowDownToLine,
  X,
  Clock,
  XCircle,
} from 'lucide-react';

interface StaffPortalProps {
  staffUser: UserAccount;
  lang: 'en' | 'ur';
  walletSyncStatus?: WalletSyncStatus;
  isRefreshingBalance?: boolean;
  walletSyncError?: string | null;
  onRefreshBalance?: () => void;
  onUserUpdated?: (updatedUser: UserAccount) => void;
}

type StaffTabId = 'sos' | 'invite' | 'contact_admin';
type SosFilterId = 'all' | 'unassigned' | 'mine' | 'solved';

export const StaffPortal: React.FC<StaffPortalProps> = ({
  staffUser,
  lang,
  walletSyncStatus = 'synced',
  isRefreshingBalance = false,
  walletSyncError = null,
  onRefreshBalance,
  onUserUpdated,
}) => {
  const isUr = lang === 'ur';

  const [activeTab, setActiveTab] = useState<StaffTabId>('sos');
  const [sosFilter, setSosFilter] = useState<SosFilterId>('all');

  // Live Staff Face Verification & Direct Admin Chat Thread State
  const [verificationRecord, setVerificationRecord] = useState<StaffVerificationRecord | null>(
    null
  );
  const [adminChatThread, setAdminChatThread] = useState<AdminStaffChatThread | null>(null);
  const [verificationLoaded, setVerificationLoaded] = useState(false);

  const effectiveStaffUser = useMemo<UserAccount>(() => {
    if (!verificationRecord) return staffUser;
    return {
      ...staffUser,
      verificationStatus: verificationRecord.status,
      verificationRejectionReason:
        verificationRecord.rejectionReason ?? staffUser.verificationRejectionReason,
      profilePhotoUrl: verificationRecord.profilePhotoUrl ?? staffUser.profilePhotoUrl,
      liveCaptureUrl: verificationRecord.liveCaptureUrl ?? staffUser.liveCaptureUrl,
      verificationSubmittedAt:
        verificationRecord.submittedAt ?? staffUser.verificationSubmittedAt,
      verificationReviewedAt: verificationRecord.reviewedAt ?? staffUser.verificationReviewedAt,
      verificationReviewedBy: verificationRecord.reviewedBy ?? staffUser.verificationReviewedBy,
    };
  }, [staffUser, verificationRecord]);

  const staffSuspended = isStaffSuspended(effectiveStaffUser);
  const staffBlocked = isStaffBlocked(effectiveStaffUser);
  const effectiveSosRewardRate = resolveStaffSosRewardRate(effectiveStaffUser);
  const personalDailyQuota = normalizeDailySosQuota(effectiveStaffUser.dailySosQuota);

  const sosAccess = useMemo(
    () => canStaffAccessSosQueue(effectiveStaffUser),
    [effectiveStaffUser]
  );
  const isVerifiedForSos = sosAccess.allowed && !staffSuspended && !staffBlocked;
  const unreadAdminChatCount = buildUnreadStaffChatCount(adminChatThread);
  const verifStatusLabel = getVerificationStatusLabel(sosAccess.status);

  // SOS Messenger Queue state
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [openingTicketId, setOpeningTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isMarkingSolved, setIsMarkingSolved] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const seenInFlightRef = useRef<Set<string>>(new Set());
  const slaInFlightRef = useRef<Set<string>>(new Set());
  const followUpTimersRef = useRef<Map<string, number>>(new Map());
  const [slaNowMs, setSlaNowMs] = useState(() => Date.now());

  // Invite & Earn state
  const [referrals, setReferrals] = useState<UserAccount[]>([]);
  const [loadingReferrals, setLoadingReferrals] = useState(false);
  const [referralsLoaded, setReferralsLoaded] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Staff Withdrawal Modal & History state
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawPayoutMethod, setWithdrawPayoutMethod] = useState<StaffPayoutMethod>('JazzCash');
  const [withdrawAccountNumber, setWithdrawAccountNumber] = useState(
    staffUser.easypaisaNumber || staffUser.phone || ''
  );
  const [withdrawAccountTitle, setWithdrawAccountTitle] = useState(
    staffUser.easypaisaTitle || staffUser.fullName || ''
  );
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);
  const [withdrawModalError, setWithdrawModalError] = useState<string | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loadingWithdrawals, setLoadingWithdrawals] = useState(false);

  const staffRatePct = Number(staffUser.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT);
  const walletBreakdown = useMemo(() => getStaffWalletBreakdown(staffUser), [staffUser]);
  const inviteWalletBalance = walletBreakdown.inviteWalletBalance;
  const sosWalletBalance = walletBreakdown.sosWalletBalance;
  const combinedWithdrawableBalance = walletBreakdown.combinedWithdrawableBalance;
  const solvedCount = Number(staffUser.staffSolvedTicketsCount ?? 0);

  const inviteWalletDisplay = formatWalletBalanceDisplay({
    balance: inviteWalletBalance,
    syncStatus: walletSyncStatus,
    lang,
  });
  const sosWalletDisplay = formatWalletBalanceDisplay({
    balance: sosWalletBalance,
    syncStatus: walletSyncStatus,
    lang,
  });
  const combinedWalletDisplay = formatWalletBalanceDisplay({
    balance: combinedWithdrawableBalance,
    syncStatus: walletSyncStatus,
    lang,
  });

  const loadTickets = useCallback(
    async (forceRefresh: boolean = false) => {
      setLoadingTickets(true);
      try {
        const list = await apiGetStaffTickets(staffUser, forceRefresh);
        const scoped = list
          .filter((t) => isTicketVisibleToStaff(t, staffUser))
          .sort(
            (a, b) =>
              parseFlexibleTimestampMs(b.lastActivityAt || b.createdAt) -
              parseFlexibleTimestampMs(a.lastActivityAt || a.createdAt)
          );
        setTickets(scoped);
        // Keep the current isolated chat open ONLY if this staff still owns it (or it is an openable solved chat owned by them).
        setSelectedTicketId((prev) => {
          if (!prev) return null;
          const found = scoped.find((t) => t.id === prev);
          if (!found) return null;
          const acc = evaluateStaffTicketAccess(found, staffUser);
          if (!acc.canOpen || acc.isLockedToOther || (acc.isUnassigned && !acc.isSolved)) return null;
          return prev;
        });
      } catch (err: any) {
        setFeedbackBanner({
          type: 'error',
          text: getFriendlyErrorMessage(err, lang),
        });
      } finally {
        setLoadingTickets(false);
      }
    },
    [lang, staffUser]
  );

  const loadReferrals = useCallback(
    async (forceRefresh: boolean = false) => {
      if (!staffUser.referralCode) return;
      setLoadingReferrals(true);
      try {
        const list = await apiGetMyReferrals(staffUser.referralCode, forceRefresh);
        setReferrals(list);
        setReferralsLoaded(true);
      } catch (err: any) {
        setFeedbackBanner({
          type: 'error',
          text: getFriendlyErrorMessage(err, lang),
        });
      } finally {
        setLoadingReferrals(false);
      }
    },
    [staffUser.referralCode, lang]
  );

  const loadWithdrawals = useCallback(
    async (forceRefresh: boolean = false) => {
      setLoadingWithdrawals(true);
      try {
        const list = await apiGetUserWithdrawals(staffUser.id, forceRefresh);
        const sorted = [...list].sort(
          (a, b) =>
            new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime()
        );
        setWithdrawals(sorted);
      } catch {
        // Non-blocking history fetch
      } finally {
        setLoadingWithdrawals(false);
      }
    },
    [staffUser.id]
  );

  const [evalBatchState, setEvalBatchState] = useState<SosEvaluationBatchState | null>(null);
  const [personalQuotaState, setPersonalQuotaState] = useState<PersonalStaffQuotaState | null>(null);
  const [discoveredChatDocIds, setDiscoveredChatDocIds] = useState<string[]>([]);
  const staffUserRef = useRef(staffUser);
  useEffect(() => {
    staffUserRef.current = staffUser;
  }, [staffUser]);

  // Live Firestore subscriptions for Verification Gate & Direct Admin Chat unread count
  useEffect(() => {
    if (!staffUser?.id) return;
    const unsubVerif = apiSubscribeStaffVerification(staffUser.id, (rec) => {
      setVerificationRecord(rec);
      setVerificationLoaded(true);
    });
    const unsubChatThread = apiSubscribeAdminStaffChatThread(
      staffUser.id,
      (thread) => {
        setAdminChatThread(thread);
      },
      (err) => {
        setFeedbackBanner({
          type: 'error',
          text: getFriendlyErrorMessage(err as any, lang),
        });
      }
    );
    // Strictly self-scoped lookup for legacy/case-variant/email-keyed chat threads belonging ONLY to this staff
    let cancelled = false;
    apiGetOwnAdminStaffChatThreads(staffUserRef.current)
      .then((ownThreads) => {
        if (cancelled) return;
        const matched = ownThreads.filter((t) => doesThreadMatchStaffUser(t, staffUserRef.current));
        const ids = uniqueNonEmptyExactIds([
          staffUser.id,
          ...matched.map((t) => t.docId || t.staffId),
        ]);
        setDiscoveredChatDocIds(ids);
        if (matched.length > 0) {
          setAdminChatThread((prev) => prev || matched[0]);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setFeedbackBanner({
          type: 'error',
          text: getFriendlyErrorMessage(err as any, lang),
        });
      });
    return () => {
      cancelled = true;
      unsubVerif();
      unsubChatThread();
    };
  }, [staffUser?.id, staffUser?.email, lang]);

  // Only load/sync SOS Queue & strictly self-scoped onSnapshot listener once staff is explicitly verified by Admin
  useEffect(() => {
    loadWithdrawals(false);
    if (!isVerifiedForSos) {
      setTickets([]);
      setSelectedTicketId(null);
      return;
    }

    let cancelled = false;
    setLoadingTickets(true);
    const unsubTickets = apiSubscribeStaffTickets(
      staffUserRef.current,
      (liveList) => {
        if (cancelled) return;
        const scoped = liveList
          .filter((t) => isTicketVisibleToStaff(t, staffUserRef.current))
          .sort(
            (a, b) =>
              parseFlexibleTimestampMs(b.lastActivityAt || b.createdAt) -
              parseFlexibleTimestampMs(a.lastActivityAt || a.createdAt)
          );
        setTickets(scoped);
        setLoadingTickets(false);
        setSelectedTicketId((prev) => {
          if (!prev) return null;
          const found = scoped.find((t) => t.id === prev);
          if (!found) return null;
          const acc = evaluateStaffTicketAccess(found, staffUserRef.current);
          if (!acc.canOpen || acc.isLockedToOther || (acc.isUnassigned && !acc.isSolved)) return null;
          return prev;
        });
      },
      (err) => {
        if (cancelled) return;
        setLoadingTickets(false);
        setFeedbackBanner({
          type: 'error',
          text: getFriendlyErrorMessage(err as any, lang),
        });
      }
    );

    // Personal daily staggered schedule (11:00–23:00 PKT) vs Global pool
    if (personalDailyQuota > 0) {
      apiSyncPersonalStaffQueue(staffUserRef.current)
        .then((res) => {
          if (cancelled) return;
          setPersonalQuotaState(res.quotaState);
          if (res.newlyReleasedCount > 0) {
            loadTickets(true);
          }
        })
        .catch(() => {});
    } else {
      setPersonalQuotaState(null);
      apiSyncSosEvaluationQueue()
        .then((res) => {
          if (cancelled) return;
          setEvalBatchState(res.batchState);
        })
        .catch((err) => {
          if (cancelled) return;
          setFeedbackBanner({
            type: 'error',
            text: getFriendlyErrorMessage(err as any, lang),
          });
        });
    }

    return () => {
      cancelled = true;
      unsubTickets();
    };
  }, [isVerifiedForSos, staffUser.id, staffUser.email, personalDailyQuota, loadWithdrawals, loadTickets, lang]);

  // Smart next-slot release timer (Personal quota 11:00–23:00 PKT OR global 7-day staggered queue)
  useEffect(() => {
    if (!isVerifiedForSos) return;
    let cancelled = false;

    if (personalDailyQuota > 0) {
      const plan = planDuePersonalStaffRelease({
        staffUser: staffUserRef.current,
        quotaState: personalQuotaState,
        nowMs: Date.now(),
      });
      const delayMs = getNextPersonalQuotaCheckDelayMs(plan, Date.now());
      if (delayMs === null) return;
      const timerId = window.setTimeout(() => {
        if (cancelled) return;
        apiSyncPersonalStaffQueue(staffUserRef.current)
          .then((res) => {
            if (cancelled) return;
            setPersonalQuotaState(res.quotaState);
            if (res.newlyReleasedCount > 0) {
              loadTickets(true);
            }
          })
          .catch(() => {});
      }, delayMs);
      return () => {
        cancelled = true;
        window.clearTimeout(timerId);
      };
    }

    const delayMs = getNextEvaluationCheckDelayMs(evalBatchState, Date.now());
    if (delayMs === null) return;
    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      apiSyncSosEvaluationQueue()
        .then((res) => {
          if (cancelled) return;
          setEvalBatchState(res.batchState);
          if (res.newlyReleasedCount > 0) {
            loadTickets(true);
          }
        })
        .catch(() => {});
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [isVerifiedForSos, personalDailyQuota, personalQuotaState, evalBatchState, loadTickets]);

  useEffect(() => {
    const timersMap = followUpTimersRef.current;
    return () => {
      timersMap.forEach((timerId) => window.clearTimeout(timerId));
      timersMap.clear();
    };
  }, []);

  // Real-time 3-minute SLA countdown tick (local memory only; zero Firestore reads per tick)
  const hasActiveSlaTicket = useMemo(
    () =>
      tickets.some((t) => {
        const s = evaluateTicketSlaStatus(t, slaNowMs);
        return s.hasDeadline && !s.slaMet && !s.isBreached;
      }),
    [tickets, slaNowMs]
  );

  useEffect(() => {
    if (!hasActiveSlaTicket) return;
    const id = window.setInterval(() => setSlaNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasActiveSlaTicket]);

  // Real-time idempotent SLA breach watcher for active staff sessions
  useEffect(() => {
    if (!isVerifiedForSos || tickets.length === 0) return;
    const nowMs = Date.now();
    for (const ticket of tickets) {
      if (slaInFlightRef.current.has(ticket.id)) continue;
      const sla = evaluateTicketSlaStatus(ticket, nowMs);
      if (!sla.shouldTriggerBreach) continue;

      slaInFlightRef.current.add(ticket.id);
      apiProcessTicketSlaBreach(ticket.id)
        .then((res) => {
          if (res.breached && res.updatedTicket) {
            setTickets((prev) =>
              prev.map((t) => (t.id === res.updatedTicket!.id ? res.updatedTicket! : t))
            );
          }
          if (
            res.breached &&
            res.suspendedStaffId &&
            res.suspendedStaffId === effectiveStaffUser.id &&
            res.updatedStaffUser
          ) {
            onUserUpdated?.(res.updatedStaffUser);
            setSelectedTicketId(null);
            setFeedbackBanner({
              type: 'error',
              text: isUr
                ? 'خودکار معطلی: SOS جواب کا وقت 3 منٹ سے تجاوز کر گیا۔ آپ کی آئی ڈی عارضی طور پر معطل کر دی گئی ہے اور زیرِ التوا ٹکٹ واپس پول میں بھیج دیے گئے ہیں۔'
                : 'Auto-suspended: SOS reply exceeded 3 minutes. Your stuck unreplied tickets have been released back to the pool. Please contact Admin to reactivate.',
            });
          }
        })
        .catch(() => {})
        .finally(() => {
          slaInFlightRef.current.delete(ticket.id);
        });
    }
  }, [isVerifiedForSos, tickets, slaNowMs, effectiveStaffUser.id, onUserUpdated, isUr]);

  useEffect(() => {
    if (activeTab === 'invite' && !referralsLoaded) {
      loadReferrals(false);
    }
  }, [activeTab, referralsLoaded, loadReferrals]);

  useEffect(() => {
    if (!showWithdrawModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmittingWithdraw) {
        setShowWithdrawModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showWithdrawModal, isSubmittingWithdraw]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) || null,
    [tickets, selectedTicketId]
  );

  // Auto-mark user messages as "Seen" ONLY when this staff owns the opened isolated chat
  useEffect(() => {
    if (!selectedTicket) return;
    if (
      normalizeParticipantKey(selectedTicket.assignedStaffId) !==
      normalizeParticipantKey(staffUser.id)
    )
      return;
    const msgs = normalizeTicketMessages(selectedTicket);
    const hasUnseenUserMsg = msgs.some((m) => m.senderRole === 'user' && !m.seenByStaffAt);
    if (!hasUnseenUserMsg && selectedTicket.seenByStaff) return;
    if (seenInFlightRef.current.has(selectedTicket.id)) return;

    seenInFlightRef.current.add(selectedTicket.id);
    apiMarkTicketSeenByStaff(staffUser, selectedTicket.id)
      .then((updated) => {
        if (updated) {
          setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        }
      })
      .catch(() => {
        // Non-blocking seen receipt
      })
      .finally(() => {
        seenInFlightRef.current.delete(selectedTicket.id);
      });
  }, [selectedTicket?.id, selectedTicket?.assignedStaffId, selectedTicket?.seenByStaff, staffUser]);

  // Explicit "Open" handler: immediately locks unassigned SOS tickets atomically to this staff,
  // moves them under "My Locked", and opens the single isolated Messenger chat box.
  const handleOpenTicket = async (ticket: SupportTicket) => {
    if (openingTicketId) return;
    setFeedbackBanner(null);

    const access = evaluateStaffTicketAccess(ticket, staffUser);
    if (!isTicketVisibleToStaff(ticket, staffUser) || access.isLockedToOther || !access.canOpen) {
      setFeedbackBanner({
        type: 'error',
        text: isUr
          ? 'یہ SOS ٹکٹ آپ کی تفویض کردہ قطار میں دستیاب نہیں ہے۔'
          : 'This SOS ticket is not available in your assigned queue.',
      });
      return;
    }

    // Already locked to me or openable solved ticket -> open isolated chat directly
    if (access.isOwnedByMe || access.isSolved) {
      setSelectedTicketId(ticket.id);
      setReplyText('');
      return;
    }

    // Unassigned broadcast ticket -> check personal PKT daily quota cap before claiming
    const currentQuotaCap = evaluateDailyQuotaCap(effectiveStaffUser, Date.now());
    if (currentQuotaCap.hasCap && !currentQuotaCap.canClaim) {
      setFeedbackBanner({
        type: 'error',
        text:
          (isUr ? currentQuotaCap.reasonUr : currentQuotaCap.reasonEn) ||
          'Your daily SOS quota has been reached.',
      });
      return;
    }

    // Unassigned ticket -> atomically claim & lock on server right now!
    try {
      setOpeningTicketId(ticket.id);
      const locked = await apiStaffOpenAndLockTicket(effectiveStaffUser, ticket.id);
      setTickets((prev) => {
        const exists = prev.some((t) => t.id === locked.id);
        return exists ? prev.map((t) => (t.id === locked.id ? locked : t)) : [locked, ...prev];
      });
      if (onUserUpdated) {
        const freshCap = evaluateDailyQuotaCap(effectiveStaffUser, Date.now());
        onUserUpdated({
          ...effectiveStaffUser,
          sosDailyQuotaDate: freshCap.todayPkt,
          sosClaimedTodayCount: freshCap.claimedToday + 1,
          sosSolvedTodayCount: freshCap.solvedToday,
        });
      }
      setSosFilter('mine');
      setSelectedTicketId(locked.id);
      setReplyText('');
      setFeedbackBanner({
        type: 'success',
        text: isUr
          ? `یہ SOS ٹکٹ فوراً آپ کے نام لاک کر کے "میری لاک چیٹس" میں منتقل کر دیا گیا ہے۔ اب آپ جواب دے سکتے ہیں اور حل ہونے پر "Mark as Solved (+Rs. ${effectiveSosRewardRate})" دبا سکتے ہیں۔`
          : `SOS ticket claimed & locked to you. You can now reply and click "Mark as Solved (+Rs. ${effectiveSosRewardRate})" once resolved.`,
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        text: getFriendlyErrorMessage(err, lang),
      });
      // Immediately remove/refresh claimed ticket if another officer claimed it first
      loadTickets(true);
    } finally {
      setOpeningTicketId(null);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim() || isSendingReply) return;
    setFeedbackBanner(null);

    try {
      setIsSendingReply(true);
      const updated = await apiStaffReplyTicket(staffUser, selectedTicket.id, replyText.trim());
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setReplyText('');
      setFeedbackBanner({
        type: 'success',
        text: isUr ? 'پیغام صارف کو کامیابی سے بھیج دیا گیا۔' : 'Reply sent to user.',
      });

      // Trigger realistic user follow-up reply (e.g. "Ok thanks") after 2-3 seconds once per ticket
      if (
        updated.evalFollowUpText &&
        updated.evalFollowUpSent !== true &&
        updated.status !== 'resolved' &&
        !followUpTimersRef.current.has(updated.id)
      ) {
        const timerId = window.setTimeout(() => {
          followUpTimersRef.current.delete(updated.id);
          apiTriggerEvalUserFollowUp(staffUser, updated.id)
            .then((followUpTicket) => {
              if (followUpTicket) {
                setTickets((prev) =>
                  prev.map((t) => (t.id === followUpTicket.id ? followUpTicket : t))
                );
              }
            })
            .catch(() => {});
        }, 2400);
        followUpTimersRef.current.set(updated.id, timerId);
      }
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        text: getFriendlyErrorMessage(err, lang),
      });
      // Re-sync queue in case an Admin unlocked or reassigned this ticket
      loadTickets(true);
    } finally {
      setIsSendingReply(false);
    }
  };

  const handleMarkSolved = async () => {
    if (!selectedTicket || isMarkingSolved) return;
    setFeedbackBanner(null);

    try {
      setIsMarkingSolved(true);
      const result = await apiStaffMarkTicketSolved(staffUser, selectedTicket.id);
      setTickets((prev) => prev.map((t) => (t.id === result.ticket.id ? result.ticket : t)));
      if (onUserUpdated && result.updatedStaffUser) {
        onUserUpdated(result.updatedStaffUser);
      }
      setFeedbackBanner({
        type: 'success',
        text:
          result.bonusCreditedPkr > 0
            ? isUr
              ? `مسئلہ حل (Solved) کر دیا گیا! Rs. ${result.bonusCreditedPkr} آپ کے SOS بونس والٹ میں جمع ہو گئے۔`
              : `Marked as Solved! +Rs. ${result.bonusCreditedPkr} credited to your SOS Bonus Wallet.`
            : isUr
            ? 'یہ SOS چیٹ حل شدہ (Solved) ہے۔'
            : 'SOS inquiry marked as Solved.',
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        text: getFriendlyErrorMessage(err, lang),
      });
    } finally {
      setIsMarkingSolved(false);
    }
  };

  const [withdrawDateNowMs, setWithdrawDateNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setWithdrawDateNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const staffWithdrawalWindow = useMemo(
    () => getStaffWithdrawalDateWindow(withdrawDateNowMs),
    [withdrawDateNowMs]
  );

  const handleOpenWithdrawModal = () => {
    const currentWindow = getStaffWithdrawalDateWindow(Date.now());
    setWithdrawDateNowMs(Date.now());
    if (!currentWindow.isOpen) {
      setFeedbackBanner({
        type: 'error',
        text: isUr
          ? `${STAFF_WITHDRAWAL_WINDOW_LOCKED_UR} اگلی مقررہ تاریخ: ${currentWindow.nextEligibleDateLabelUr}۔`
          : `${STAFF_WITHDRAWAL_WINDOW_LOCKED_EN} Next eligible date: ${currentWindow.nextEligibleDateLabelEn}.`,
      });
      return;
    }

    setWithdrawModalError(null);
    if (!withdrawAccountNumber.trim()) {
      setWithdrawAccountNumber(staffUser.easypaisaNumber || staffUser.phone || '');
    }
    if (!withdrawAccountTitle.trim()) {
      setWithdrawAccountTitle(staffUser.easypaisaTitle || staffUser.fullName || '');
    }
    if (!withdrawAmount && combinedWithdrawableBalance >= STAFF_MIN_WITHDRAWAL_PKR) {
      setWithdrawAmount(String(combinedWithdrawableBalance));
    }
    setShowWithdrawModal(true);
    loadWithdrawals(true);
  };

  const liveWithdrawPreview = useMemo(
    () =>
      evaluateStaffWithdrawalRequest({
        staffUser,
        amount: Number(withdrawAmount) || 0,
        payoutMethod: withdrawPayoutMethod,
        accountNumber: withdrawAccountNumber,
        accountTitle: withdrawAccountTitle,
        nowMs: withdrawDateNowMs,
      }),
    [staffUser, withdrawAmount, withdrawPayoutMethod, withdrawAccountNumber, withdrawAccountTitle, withdrawDateNowMs]
  );

  const handleSubmitStaffWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingWithdraw) return;
    setWithdrawModalError(null);

    const submitNowMs = Date.now();
    const currentWindow = getStaffWithdrawalDateWindow(submitNowMs);
    setWithdrawDateNowMs(submitNowMs);
    if (!currentWindow.isOpen) {
      setWithdrawModalError(
        isUr
          ? `${STAFF_WITHDRAWAL_WINDOW_LOCKED_UR} اگلی مقررہ تاریخ: ${currentWindow.nextEligibleDateLabelUr}۔`
          : `${STAFF_WITHDRAWAL_WINDOW_LOCKED_EN} Next eligible date: ${currentWindow.nextEligibleDateLabelEn}.`
      );
      return;
    }

    if (walletSyncStatus === 'syncing') {
      setWithdrawModalError(
        isUr
          ? 'آپ کے والٹ بیلنس ابھی سنک ہو رہے ہیں۔ براہ کرم چند سیکنڈ انتظار کریں۔'
          : 'Your live wallet balances are still syncing. Please wait a moment.'
      );
      return;
    }

    const plan = evaluateStaffWithdrawalRequest({
      staffUser,
      amount: Number(withdrawAmount) || 0,
      payoutMethod: withdrawPayoutMethod,
      accountNumber: withdrawAccountNumber,
      accountTitle: withdrawAccountTitle,
      nowMs: submitNowMs,
    });

    if (!plan.valid) {
      setWithdrawModalError(
        (isUr ? plan.errorUr : plan.errorEn) || 'Invalid withdrawal request.'
      );
      return;
    }

    try {
      setIsSubmittingWithdraw(true);
      const res = await apiRequestStaffWithdrawal(staffUser, {
        amount: plan.amount,
        payoutMethod: plan.payoutMethod,
        accountNumber: plan.cleanAccountNumber,
        accountTitle: plan.cleanAccountTitle,
      });

      setWithdrawals((prev) => [res.withdrawal, ...prev]);
      if (onUserUpdated && res.updatedUser) {
        onUserUpdated(res.updatedUser);
      }
      setWithdrawAmount('');
      setShowWithdrawModal(false);
      setFeedbackBanner({
        type: 'success',
        text: isUr
          ? `آپ کی Rs. ${res.withdrawal.amount.toLocaleString()} کی اسٹاف نکلوائی درخواست (${res.withdrawal.payoutMethod || withdrawPayoutMethod}) جمع ہو گئی ہے اور اس کا اسٹیٹس "Pending" ہے۔`
          : `Staff withdraw request for Rs. ${res.withdrawal.amount.toLocaleString()} via ${res.withdrawal.payoutMethod || withdrawPayoutMethod} submitted with status "Pending".`,
      });
    } catch (err: any) {
      setWithdrawModalError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSubmittingWithdraw(false);
    }
  };

  // Filtered tickets for Staff SOS Queue (strict zero cross-staff exposure)
  const staffIdKey = normalizeParticipantKey(staffUser.id);
  const staffEmailKey = normalizeParticipantKey(staffUser.email);
  const isAssignedToMe = useCallback(
    (t: SupportTicket) => {
      const lockedId = normalizeParticipantKey(t.lockedByStaffIdLower || t.lockedByStaffId);
      const assignedId = normalizeParticipantKey(t.assignedStaffId);
      const assignedEmail = normalizeParticipantKey(t.assignedStaffEmailLower || t.assignedStaffEmail);
      const personalId = normalizeParticipantKey(t.personalQuotaForStaffId);
      const personalEmail = normalizeParticipantKey(t.personalQuotaForStaffEmailLower);
      return Boolean(
        (lockedId && lockedId === staffIdKey) ||
          (assignedId && assignedId === staffIdKey) ||
          (assignedEmail && staffEmailKey && assignedEmail === staffEmailKey) ||
          (personalId && personalId === staffIdKey) ||
          (personalEmail && staffEmailKey && personalEmail === staffEmailKey)
      );
    },
    [staffIdKey, staffEmailKey]
  );

  const visibleTickets = useMemo(
    () => tickets.filter((t) => isTicketVisibleToStaff(t, staffUser)),
    [tickets, staffUser]
  );
  const filteredTickets = useMemo(() => {
    return visibleTickets.filter((t) => {
      const ownerKey = normalizeParticipantKey(t.lockedByStaffId || t.assignedStaffId);
      const solved = isTicketSolvedStatus(t.status);
      if (sosFilter === 'unassigned') return !solved && !ownerKey && !normalizeParticipantKey(t.personalQuotaForStaffId);
      if (sosFilter === 'mine') return isAssignedToMe(t) && !solved;
      if (sosFilter === 'solved') return solved;
      return true;
    });
  }, [visibleTickets, sosFilter, isAssignedToMe]);

  const unassignedCount = visibleTickets.filter(
    (t) =>
      !isTicketSolvedStatus(t.status) &&
      !normalizeParticipantKey(t.lockedByStaffId || t.assignedStaffId) &&
      !normalizeParticipantKey(t.personalQuotaForStaffId)
  ).length;
  const myLockedOpenCount = visibleTickets.filter(
    (t) => isAssignedToMe(t) && !isTicketSolvedStatus(t.status)
  ).length;
  const totalSolvedInQueue = visibleTickets.filter((t) => isTicketSolvedStatus(t.status)).length;
  const myReleasedTodayCount = personalQuotaState?.releasedSlots?.length ?? 0;
  const dailyQuotaCap = useMemo(
    () => evaluateDailyQuotaCap(effectiveStaffUser, withdrawDateNowMs),
    [effectiveStaffUser, withdrawDateNowMs]
  );

  // Invite stats derived from referrals
  const inviteMetrics = useMemo(() => {
    let activeBuyers = 0;
    let totalQualifyingSalesPkr = 0;
    for (const refUser of referrals) {
      const pkgs = Array.isArray(refUser.packages) ? refUser.packages : [];
      const userSales = pkgs.reduce((s, p) => s + Number(p.purchasePrice || 0), 0);
      if (userSales > 0 || Number(refUser.activeHens || 0) > 0) {
        activeBuyers += 1;
      }
      totalQualifyingSalesPkr += userSales;
    }
    return {
      totalInvited: referrals.length,
      activeBuyers,
      totalQualifyingSalesPkr,
    };
  }, [referrals]);

  const referralCode = staffUser.referralCode || `STF-${staffUser.id.slice(-6).toUpperCase()}`;
  const shareOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://pakhenfarm.app';
  const referralLink = `${shareOrigin}/?ref=${encodeURIComponent(referralCode)}`;

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(referralCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(referralLink).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleWhatsAppShare = () => {
    const msg = isUr
      ? `پاک ہین فارم (Pak Hen Farm) میں شامل ہوں — 100٪ فزیکل پولٹری فارمنگ اور شرعی مضاربہ شراکت داری!\nمیرا اسٹاف انوائٹ کوڈ: ${referralCode}\nرجسٹریشن لنک: ${referralLink}`
      : `Join Pak Hen Farm — 100% Real Physical Poultry Farming & Shariah Mudarabah Partnership!\nUse my Staff Invite Code: ${referralCode}\nRegister here: ${referralLink}`;
    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.location.href = url;
  };

  const selectedAccess = selectedTicket
    ? evaluateStaffTicketAccess(selectedTicket, staffUser)
    : null;
  const selectedSolvedEligibility = selectedTicket
    ? evaluateSosSolvedBonusEligibility(
        selectedTicket,
        staffUser.id,
        effectiveSosRewardRate,
        dailyQuotaCap
      )
    : null;
  const selectedMessages = selectedTicket ? normalizeTicketMessages(selectedTicket) : [];

  if (staffBlocked) {
    return (
      <div
        data-testid="staff-blocked-screen"
        className="rounded-3xl border-2 border-rose-500/60 bg-rose-950/55 p-8 text-center space-y-3 shadow-2xl"
      >
        <AlertCircle className="h-10 w-10 text-rose-400 mx-auto" />
        <h2 className="text-xl font-black text-rose-200 font-serif">
          {isUr ? 'آپ کا اسٹاف اکاؤنٹ بلاک ہے' : 'Your Staff Account Is Blocked'}
        </h2>
        <p className="text-xs text-rose-100/90 max-w-md mx-auto leading-relaxed">
          {isUr
            ? 'فارم ایڈمن نے آپ کی اسٹاف پینل تک رسائی بند کر دی ہے۔'
            : 'The Farm Admin has locked your access to the Staff Panel.'}
          {effectiveStaffUser.statusReason ? ` (${effectiveStaffUser.statusReason})` : ''}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Prominent Suspended Banner */}
      {staffSuspended && (
        <div
          data-testid="staff-suspended-banner"
          className="rounded-2xl border-2 border-amber-400/60 bg-amber-950/75 px-4 py-3.5 text-xs text-amber-100 flex items-start gap-3 shadow-xl"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-300 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-black text-sm text-amber-200">
              {isUr ? 'آپ کی آئی ڈی معطل ہے (Your ID is suspended)' : 'Your ID is suspended'}
            </p>
            <p className="leading-relaxed text-amber-100/90">
              {isUr
                ? 'آپ اس وقت نئے SOS ٹکٹس وصول یا حل نہیں کر سکتے۔ براہِ کرم ایڈمن سے رابطہ کریں۔'
                : 'You are temporarily stopped from receiving, locking, or solving new SOS tickets. Please contact Admin for more details.'}
              {effectiveStaffUser.suspendedReason || effectiveStaffUser.statusReason ? (
                <span className="block font-semibold text-amber-200 mt-1">
                  {isUr ? 'وجہ: ' : 'Reason: '}
                  {effectiveStaffUser.suspendedReason || effectiveStaffUser.statusReason}
                </span>
              ) : null}
              {effectiveStaffUser.suspendedAt && Number.isFinite(Date.parse(effectiveStaffUser.suspendedAt)) ? (
                <span className="block font-mono text-[10px] text-amber-300/85 mt-0.5">
                  {isUr ? 'معطلی کا وقت: ' : 'Suspended at: '}
                  {new Date(effectiveStaffUser.suspendedAt).toLocaleString('en-PK', {
                    timeZone: 'Asia/Karachi',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  })}{' '}
                  PKT
                </span>
              ) : null}
            </p>
          </div>
        </div>
      )}
      {/* Staff Identity Header */}
      <div className="rounded-3xl border border-[#d4af37]/40 bg-gradient-to-br from-[#0a2618] via-[#0d3320] to-[#051a10] p-5 sm:p-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-lg shadow-[#d4af37]/25">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black text-[#d4af37] font-serif">
                  {isUr ? 'اسٹاف پینل (Staff Portal)' : 'Staff Portal'}
                </h2>
                <span
                  data-testid="staff-verification-status-badge"
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${
                    isVerifiedForSos
                      ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                      : sosAccess.status === 'rejected'
                      ? 'border-rose-500/45 bg-rose-950/65 text-rose-200'
                      : 'border-amber-400/45 bg-amber-950/65 text-amber-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isVerifiedForSos
                        ? 'bg-emerald-400'
                        : sosAccess.status === 'rejected'
                        ? 'bg-rose-400'
                        : 'bg-amber-400'
                    }`}
                  />
                  {isUr ? verifStatusLabel.ur : verifStatusLabel.en}
                </span>
              </div>
              <p className="text-xs text-[#f4efe6]/80 mt-0.5 font-semibold">
                {staffUser.fullName}{' '}
                <span className="font-mono text-[#f3df88]/75 font-normal">
                  • {staffUser.email} {staffUser.phone ? `• ${staffUser.phone}` : ''}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {onRefreshBalance && (
              <button
                type="button"
                onClick={onRefreshBalance}
                disabled={isRefreshingBalance}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/45 bg-[#051a10] px-3.5 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] active:scale-95 transition-all cursor-pointer disabled:opacity-55"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshingBalance ? 'animate-spin' : ''}`}
                />
                <span>
                  {isRefreshingBalance
                    ? isUr
                      ? 'سنک ہو رہا ہے...'
                      : 'Syncing...'
                    : isUr
                    ? 'والٹس ریفریش کریں'
                    : 'Refresh Wallets'}
                </span>
              </button>
            )}
          </div>
        </div>

        {walletSyncError && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-500/45 bg-amber-950/60 px-3.5 py-2.5 text-xs text-amber-100">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>{walletSyncError}</span>
            </div>
            {onRefreshBalance && (
              <button
                type="button"
                onClick={onRefreshBalance}
                className="rounded-lg bg-[#d4af37] px-2.5 py-1 text-[11px] font-black text-[#051a10] cursor-pointer"
              >
                {isUr ? 'دوبارہ کوشش' : 'Retry'}
              </button>
            )}
          </div>
        )}

        {/* TWO CLEARLY SEPARATED LIVE STAFF WALLETS */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Wallet 1: Invite Commission Wallet (30%) */}
          <div
            data-testid="staff-invite-wallet-card"
            className="rounded-2xl border-2 border-[#d4af37]/50 bg-[#051a10]/85 p-5 shadow-lg space-y-2.5 relative overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#d4af37]">
                  <Gift className="h-4.5 w-4.5" />
                </div>
                <div>
                  <span className="block text-[10px] font-black uppercase tracking-wider text-[#d4af37]">
                    {isUr ? 'والٹ 1 • ریفرل کمیشن' : 'Wallet 1 • Referral Earnings'}
                  </span>
                  <h3 className="text-sm font-black text-[#f4efe6]">
                    {isUr ? 'انوائٹ کمیشن والٹ' : 'Invite Commission Wallet'}
                  </h3>
                </div>
              </div>
              <span className="rounded-full border border-[#d4af37]/50 bg-[#0a2618] px-2.5 py-1 text-[11px] font-black text-[#f3df88]">
                {staffRatePct}% {isUr ? 'کمیشن' : 'Commission'}
              </span>
            </div>

            <div className="pt-1">
              {inviteWalletDisplay.isSyncing ? (
                <div className="flex items-center gap-2 py-1">
                  <span className="inline-block h-7 w-36 rounded-lg bg-[#d4af37]/20 animate-pulse" />
                  <span className="text-xs font-bold text-[#f3df88]/75">
                    {inviteWalletDisplay.text}
                  </span>
                </div>
              ) : inviteWalletDisplay.isError ? (
                <p className="text-lg font-black text-amber-300">{inviteWalletDisplay.text}</p>
              ) : (
                <p
                  data-testid="staff-invite-wallet-amount"
                  className="text-2xl sm:text-3xl font-black font-mono text-[#f3df88]"
                >
                  {inviteWalletDisplay.text}
                </p>
              )}
            </div>

            <p className="text-[11px] text-[#f4efe6]/65 leading-relaxed">
              {isUr
                ? `آپ کے ریفرل کوڈ (${referralCode}) سے آنے والے صارفین کی منظور شدہ خریداری پر ${staffRatePct}% کمیشن براہِ راست اس والٹ میں جمع ہوتا ہے۔`
                : `Earns ${staffRatePct}% commission on qualifying approved purchases made by users you invite using code ${referralCode}.`}
            </p>
          </div>

          {/* Wallet 2: SOS Bonus Wallet (Rs. 50 per Solved SOS) */}
          <div
            data-testid="staff-sos-wallet-card"
            className="rounded-2xl border-2 border-emerald-500/45 bg-[#051a10]/85 p-5 shadow-lg space-y-2.5 relative overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                  <LifeBuoy className="h-4.5 w-4.5" />
                </div>
                <div>
                  <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-300">
                    {isUr ? 'والٹ 2 • کسٹمر سپورٹ بونس' : 'Wallet 2 • SOS Support Rewards'}
                  </span>
                  <h3 className="text-sm font-black text-[#f4efe6]">
                    {isUr ? 'SOS بونس والٹ' : 'SOS Bonus Wallet'}
                  </h3>
                </div>
              </div>
              <span
                data-testid="staff-live-sos-rate-badge"
                className="rounded-full border border-emerald-400/45 bg-emerald-950/70 px-2.5 py-1 text-[11px] font-black text-emerald-300"
              >
                Rs. {effectiveSosRewardRate} / {isUr ? 'حل شدہ SOS' : 'Solved SOS'}
              </span>
            </div>

            <div className="pt-1 flex items-baseline justify-between gap-3 flex-wrap">
              {sosWalletDisplay.isSyncing ? (
                <div className="flex items-center gap-2 py-1">
                  <span className="inline-block h-7 w-36 rounded-lg bg-emerald-400/20 animate-pulse" />
                  <span className="text-xs font-bold text-emerald-200/75">
                    {sosWalletDisplay.text}
                  </span>
                </div>
              ) : sosWalletDisplay.isError ? (
                <p className="text-lg font-black text-amber-300">{sosWalletDisplay.text}</p>
              ) : (
                <p
                  data-testid="staff-sos-wallet-amount"
                  className="text-2xl sm:text-3xl font-black font-mono text-emerald-300"
                >
                  {sosWalletDisplay.text}
                </p>
              )}

              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-950/50 px-2.5 py-1 text-[11px] font-bold text-emerald-200">
                <Award className="h-3.5 w-3.5 text-emerald-400" />
                <span>
                  {isUr ? `کل حل شدہ: ${solvedCount}` : `Solved Issues: ${solvedCount}`}
                </span>
              </span>
            </div>

            <p className="text-[11px] text-[#f4efe6]/65 leading-relaxed">
              {isUr
                ? `"Open" دباتے ہی SOS ٹکٹ فوراً آپ کے نام لاک ہو کر "میری لاک چیٹس" میں آ جاتا ہے، اور "Solved" کرنے پر Rs. ${effectiveSosRewardRate} صرف ایک بار اس والٹ میں شامل ہوتے ہیں۔`
                : `Clicking Open immediately locks an unassigned SOS ticket to you under "My Locked". Marking your locked issue Solved credits Rs. ${effectiveSosRewardRate} strictly once to this wallet.`}
              {personalDailyQuota > 0 && (
                <span className="block text-sky-300/90 font-semibold mt-1">
                  {isUr
                    ? `ذاتی یومیہ SOS کوٹہ: ${personalDailyQuota} ٹکٹس/دن (11:00–23:00 PKT)`
                    : `Personal daily SOS quota: ${personalDailyQuota} tickets/day (11:00–23:00 PKT)`}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Combined Total Withdrawable Balance + Prominent Withdraw CTA */}
        <div
          data-testid="staff-combined-withdraw-bar"
          className="mt-4 rounded-2xl border border-[#d4af37]/45 bg-[#051a10]/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#d4af37]">
                {isUr
                  ? 'مجموعی قابلِ نکلوائی بیلنس (انوائٹ + SOS)'
                  : 'Combined Total Withdrawable Balance (Invite + SOS)'}
              </span>
              {withdrawals.filter((w) => w.status === 'pending').length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-950/60 px-2 py-0.5 text-[10px] font-black text-amber-200">
                  <Clock className="h-3 w-3" />
                  <span>
                    {withdrawals.filter((w) => w.status === 'pending').length}{' '}
                    {isUr ? 'زیرِ التواء' : 'Pending'}
                  </span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span
                data-testid="staff-combined-wallet-amount"
                className="text-2xl sm:text-3xl font-black font-mono text-[#f4efe6]"
              >
                {combinedWalletDisplay.text}
              </span>
              {walletSyncStatus === 'synced' && (
                <span className="text-[11px] text-[#f4efe6]/65 font-mono">
                  ({isUr ? 'انوائٹ' : 'Invite'}: Rs. {inviteWalletBalance.toLocaleString()} + SOS: Rs.{' '}
                  {sosWalletBalance.toLocaleString()})
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            data-testid="staff-open-withdraw-btn"
            disabled={!staffWithdrawalWindow.isOpen}
            onClick={handleOpenWithdrawModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-5 py-3 text-xs sm:text-sm font-black text-[#051a10] shadow-lg shadow-[#d4af37]/25 hover:brightness-105 active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100"
          >
            {staffWithdrawalWindow.isOpen ? (
              <ArrowDownToLine className="h-4 w-4" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            <span>
              {staffWithdrawalWindow.isOpen
                ? isUr
                  ? 'رقم نکلوائیں (Withdraw)'
                  : 'Withdraw'
                : isUr
                ? 'نکلوائی بند ہے'
                : 'Withdraw Locked'}
            </span>
          </button>
        </div>

        {/* Staff Monthly Withdrawal Schedule Notice (15th & 25th PKT Only) */}
        {!staffWithdrawalWindow.isOpen ? (
          <div
            data-testid="staff-withdraw-locked-notice"
            className="mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-400/45 bg-amber-950/50 px-4 py-3 text-xs text-amber-100"
          >
            <Clock className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
            <div className="space-y-0.5 leading-relaxed">
              <p className="font-bold text-amber-200">
                {isUr ? STAFF_WITHDRAWAL_WINDOW_LOCKED_UR : STAFF_WITHDRAWAL_WINDOW_LOCKED_EN}
              </p>
              <p className="text-[11px] text-amber-100/80 font-mono">
                {isUr
                  ? `اگلی مقررہ نکلوائی تاریخ: ${staffWithdrawalWindow.nextEligibleDateLabelUr}`
                  : `Next eligible withdrawal date: ${staffWithdrawalWindow.nextEligibleDateLabelEn}`}
              </p>
            </div>
          </div>
        ) : (
          <div
            data-testid="staff-withdraw-open-notice"
            className="mt-3 flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-950/45 px-4 py-2.5 text-xs text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="font-bold">
              {isUr
                ? `آج (${staffWithdrawalWindow.pktDateStr} PKT) اسٹاف نکلوائی کھلی ہے۔`
                : `Staff withdrawals are open today (${staffWithdrawalWindow.pktDateStr} PKT).`}
            </span>
          </div>
        )}
      </div>

      {/* Staff Portal Section Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/80 p-1.5">
        <button
          type="button"
          data-testid="staff-tab-sos"
          onClick={() => setActiveTab('sos')}
          className={`flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-xs sm:text-sm font-black transition-all cursor-pointer ${
            activeTab === 'sos'
              ? 'bg-gradient-to-r from-[#d4af37] to-[#f3df88] text-[#051a10] shadow-md'
              : 'text-[#f4efe6]/75 hover:text-[#f4efe6]'
          }`}
        >
          {isVerifiedForSos ? (
            <MessageSquare className="h-4 w-4" />
          ) : (
            <Lock className="h-4 w-4" />
          )}
          <span>{isUr ? 'SOS میسنجر قطار' : 'SOS Messenger Queue'}</span>
          {isVerifiedForSos && unassignedCount > 0 && (
            <span className="inline-flex h-5 min-w-5 px-1.5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white">
              {unassignedCount}
            </span>
          )}
        </button>

        <button
          type="button"
          data-testid="staff-tab-invite"
          onClick={() => setActiveTab('invite')}
          className={`flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-xs sm:text-sm font-black transition-all cursor-pointer ${
            activeTab === 'invite'
              ? 'bg-gradient-to-r from-[#d4af37] to-[#f3df88] text-[#051a10] shadow-md'
              : 'text-[#f4efe6]/75 hover:text-[#f4efe6]'
          }`}
        >
          <Gift className="h-4 w-4" />
          <span>{isUr ? `انوائٹ کریں اور کمائیں (${staffRatePct}%)` : `Invite & Earn (${staffRatePct}%)`}</span>
        </button>

        <button
          type="button"
          data-testid="staff-tab-contact-admin"
          onClick={() => setActiveTab('contact_admin')}
          className={`flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-xs sm:text-sm font-black transition-all cursor-pointer ${
            activeTab === 'contact_admin'
              ? 'bg-gradient-to-r from-[#d4af37] to-[#f3df88] text-[#051a10] shadow-md'
              : 'text-[#f4efe6]/75 hover:text-[#f4efe6]'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>{isUr ? 'ایڈمن سے رابطہ' : 'Contact Admin'}</span>
          {unreadAdminChatCount > 0 && (
            <span className="inline-flex h-5 min-w-5 px-1.5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white animate-pulse">
              {unreadAdminChatCount}
            </span>
          )}
        </button>
      </div>

      {/* Feedback Toast Banner */}
      {feedbackBanner && (
        <div
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs ${
            feedbackBanner.type === 'success'
              ? 'border-emerald-500/50 bg-emerald-950/65 text-emerald-100'
              : 'border-rose-500/50 bg-rose-950/65 text-rose-100'
          }`}
        >
          {feedbackBanner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          )}
          <span className="leading-relaxed">{feedbackBanner.text}</span>
        </div>
      )}

      {/* TAB 1: SUSPENDED NOTICE, MANDATORY FACE VERIFICATION GATE, OR VERIFIED MESSENGER SOS QUEUE */}
      {activeTab === 'sos' && staffSuspended && (
        <div
          data-testid="staff-sos-suspended-lock"
          className="rounded-3xl border-2 border-amber-400/50 bg-amber-950/40 p-8 text-center space-y-3"
        >
          <Lock className="h-9 w-9 text-amber-300 mx-auto" />
          <h3 className="text-lg font-black text-amber-200">
            {isUr ? 'آپ کی آئی ڈی معطل ہے' : 'Your ID is suspended'}
          </h3>
          <p className="text-xs text-amber-100/85 max-w-md mx-auto leading-relaxed">
            {isUr
              ? 'جب تک ایڈمن آپ کا اکاؤنٹ دوبارہ فعال نہیں کرتا، SOS قطار عارضی طور پر بند ہے۔'
              : 'Access to receive, lock, or solve SOS tickets is paused until Admin reactivates your account.'}
            {effectiveStaffUser.statusReason ? (
              <span className="block font-semibold text-amber-200 mt-1.5">
                {isUr ? 'وجہ: ' : 'Note: '}
                {effectiveStaffUser.statusReason}
              </span>
            ) : null}
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('contact_admin')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-4 py-2 text-xs font-black text-[#051a10] cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{isUr ? 'ایڈمن سے رابطہ کریں' : 'Contact Admin'}</span>
          </button>
        </div>
      )}

      {activeTab === 'sos' && !staffSuspended && !isVerifiedForSos && (
        verificationLoaded || walletSyncStatus !== 'syncing' ? (
          <StaffFaceVerificationGate
            staffUser={effectiveStaffUser}
            verificationRecord={verificationRecord}
            lang={lang}
            onSubmitted={(updatedUser, record) => {
              setVerificationRecord(record);
              onUserUpdated?.(updatedUser);
            }}
            onOpenContactAdmin={() => setActiveTab('contact_admin')}
          />
        ) : (
          <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/80 p-10 text-center space-y-2">
            <Loader2 className="h-6 w-6 animate-spin text-[#d4af37] mx-auto" />
            <p className="text-xs font-bold text-[#f3df88]">
              {isUr ? 'اسٹاف تصدیق اسٹیٹس لوڈ ہو رہا ہے...' : 'Checking verification status...'}
            </p>
          </div>
        )
      )}

      {activeTab === 'sos' && isVerifiedForSos && (
        <div className="space-y-4">
          {/* Personal-Only SOS Stats Strip (Zero Leaderboard / Zero Other Staff Visibility) */}
          <div
            data-testid="staff-personal-stats-strip"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
          >
            <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/85 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#f3df88]/75">
                {isUr ? 'میرے کھلے ٹکٹ' : 'My Assigned'}
              </p>
              <p className="text-lg font-black text-[#f4efe6] font-mono mt-0.5">
                {myLockedOpenCount}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-500/30 bg-[#0a2618]/85 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80">
                {isUr ? 'میرے حل شدہ' : 'My Solved'}
              </p>
              <p className="text-lg font-black text-emerald-300 font-mono mt-0.5">
                {solvedCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/85 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#f3df88]/75">
                {isUr ? 'میرا فی ٹکٹ ریٹ' : 'My Rate'}
              </p>
              <p className="text-lg font-black text-[#f3df88] font-mono mt-0.5">
                Rs. {effectiveSosRewardRate}
              </p>
            </div>
            <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/85 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#f3df88]/75">
                {isUr ? 'میرا یومیہ کوٹہ' : 'My Daily Quota'}
              </p>
              <p
                data-testid="staff-daily-quota-display"
                className="text-sm sm:text-base font-black text-[#f4efe6] font-mono mt-0.5"
              >
                {dailyQuotaCap.hasCap
                  ? `${dailyQuotaCap.solvedToday} / ${dailyQuotaCap.dailyQuota}`
                  : isUr
                  ? 'گلوبل پول'
                  : 'Global Pool'}
              </p>
              {dailyQuotaCap.hasCap && (
                <p className="text-[10px] text-[#f3df88]/70 font-mono mt-0.5">
                  {isUr
                    ? `کلیم: ${dailyQuotaCap.claimedToday}/${dailyQuotaCap.dailyQuota} • حل: ${dailyQuotaCap.solvedToday}/${dailyQuotaCap.dailyQuota}`
                    : `Claimed: ${dailyQuotaCap.claimedToday}/${dailyQuotaCap.dailyQuota} • Auto: ${myReleasedTodayCount}`}
                </p>
              )}
            </div>
          </div>

          {dailyQuotaCap.hasCap && (!dailyQuotaCap.canClaim || !dailyQuotaCap.canSolve) && (
            <div
              data-testid="staff-daily-quota-locked-notice"
              className="rounded-2xl border border-amber-500/45 bg-amber-950/45 px-4 py-3 text-xs font-semibold text-amber-200 flex items-center gap-2"
            >
              <Lock className="h-4 w-4 text-amber-300 shrink-0" />
              <span>
                {isUr ? dailyQuotaCap.reasonUr : dailyQuotaCap.reasonEn}
              </span>
            </div>
          )}

          {/* Filter Bar + Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: isUr ? `سب (${visibleTickets.length})` : `All (${visibleTickets.length})` },
                  {
                    id: 'unassigned',
                    label: isUr ? `نئے / کھلے (${unassignedCount})` : `Unassigned (${unassignedCount})`,
                  },
                  {
                    id: 'mine',
                    label: isUr ? `میری لاک چیٹس (${myLockedOpenCount})` : `My Locked (${myLockedOpenCount})`,
                  },
                  {
                    id: 'solved',
                    label: isUr ? `حل شدہ (${totalSolvedInQueue})` : `Solved (${totalSolvedInQueue})`,
                  },
                ] as { id: SosFilterId; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSosFilter(f.id);
                    setSelectedTicketId(null);
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    sosFilter === f.id
                      ? 'border-[#d4af37] bg-[#d4af37] text-[#051a10]'
                      : 'border-[#d4af37]/30 bg-[#0a2618] text-[#f4efe6]/80 hover:border-[#d4af37]/60'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadTickets(true)}
              disabled={loadingTickets}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#0a2618] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingTickets ? 'animate-spin' : ''}`} />
              <span>{isUr ? 'قطار ریفریش کریں' : 'Refresh Queue'}</span>
            </button>
          </div>

          {/* Single Isolated Messenger Chat Box vs Queue List */}
          {selectedTicket &&
          selectedAccess &&
          selectedAccess.canOpen &&
          (!selectedAccess.isUnassigned || selectedAccess.isSolved) ? (
            <div
              data-testid="staff-isolated-chat-box"
              className="rounded-3xl border-2 border-[#d4af37]/45 bg-[#0a2618]/90 flex flex-col min-h-[540px] max-h-[680px] overflow-hidden shadow-2xl"
            >
              {/* Isolated Thread Header */}
              <div className="border-b border-[#d4af37]/25 bg-[#051a10]/90 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="staff-chat-back-btn"
                    onClick={() => {
                      setSelectedTicketId(null);
                      setReplyText('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#0a2618] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] active:scale-95 transition-all cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 text-[#d4af37]" />
                    <span>{isUr ? 'قطار پر واپس جائیں' : 'Back to SOS Queue'}</span>
                  </button>

                  {/* Mark as Solved (+Configured Rate) Button */}
                  {isTicketSolvedStatus(selectedTicket.status) ? (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-950/60 px-3 py-1.5 text-[11px] font-black text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        {selectedTicket.sosBonusPaid || selectedTicket.rewarded
                          ? isUr
                            ? `حل شدہ • +Rs. ${selectedTicket.sosBonusAmountPkr || effectiveSosRewardRate} ادا شدہ`
                            : `Solved • +Rs. ${selectedTicket.sosBonusAmountPkr || effectiveSosRewardRate} Credited`
                          : isUr
                          ? 'حل شدہ'
                          : 'Solved'}
                      </span>
                    </span>
                  ) : selectedSolvedEligibility?.eligible ? (
                    <button
                      type="button"
                      data-testid="staff-mark-solved-btn"
                      onClick={handleMarkSolved}
                      disabled={isMarkingSolved}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 px-3.5 py-2 text-xs font-black text-[#051a10] shadow-md hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-55"
                    >
                      {isMarkingSolved ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isUr
                          ? `حل شدہ نشان زد کریں (+Rs. ${effectiveSosRewardRate})`
                          : `Mark as Solved (+Rs. ${effectiveSosRewardRate})`}
                      </span>
                    </button>
                  ) : selectedAccess.isOwnedByMe && dailyQuotaCap.hasCap && !dailyQuotaCap.canSolve ? (
                    <span
                      data-testid="staff-solve-cap-reached-badge"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-950/55 px-3 py-1.5 text-[11px] font-black text-amber-200"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>
                        {isUr
                          ? `کوٹہ مکمل (${dailyQuotaCap.solvedToday}/${dailyQuotaCap.dailyQuota})`
                          : `Daily Cap Reached (${dailyQuotaCap.solvedToday}/${dailyQuotaCap.dailyQuota})`}
                      </span>
                    </span>
                  ) : null}
                </div>

                <div>
                  <h3 className="text-sm sm:text-base font-black text-[#f3df88]">
                    {selectedTicket.subject}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#f4efe6]/75 mt-0.5">
                    <span className="font-bold text-[#f4efe6]">
                      {selectedTicket.userName}
                    </span>
                    {selectedTicket.userPhone && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="h-3 w-3 text-[#d4af37]/70" />
                        {selectedTicket.userPhone}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Mail className="h-3 w-3 text-[#d4af37]/70" />
                      {selectedTicket.userEmail}
                    </span>
                    <span className="font-mono text-[10px] text-[#f4efe6]/50">
                      #{selectedTicket.id}
                    </span>
                    {(() => {
                      const sla = evaluateTicketSlaStatus(selectedTicket, slaNowMs);
                      if (sla.urgency === 'none' || sla.urgency === 'met') return null;
                      return (
                        <span
                          data-testid="staff-chat-sla-timer"
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black font-mono ${
                            sla.isBreached
                              ? 'border-rose-500/60 bg-rose-950/75 text-rose-200'
                              : sla.urgency === 'critical'
                              ? 'border-rose-400/60 bg-rose-950/65 text-rose-200 animate-pulse'
                              : sla.urgency === 'warning'
                              ? 'border-amber-400/55 bg-amber-950/60 text-amber-200'
                              : 'border-emerald-400/45 bg-emerald-950/50 text-emerald-200'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          <span>
                            {sla.isBreached
                              ? isUr
                                ? 'SLA ختم'
                                : 'SLA Breached'
                              : `SLA ${formatSlaCountdown(sla.remainingSeconds)}`}
                          </span>
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* Lock Status Strip */}
                <div
                  className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-semibold ${
                    selectedAccess.isSolved
                      ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                      : 'border-[#d4af37]/45 bg-[#d4af37]/15 text-[#f3df88]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {selectedAccess.isSolved
                      ? isUr
                        ? 'یہ SOS چیٹ آپ نے حل کر دی ہے۔'
                        : 'Solved by You.'
                      : isUr
                      ? `یہ نجی SOS چیٹ صرف آپ کے نام لاک ہے۔ مکمل حل پر "Mark as Solved (+Rs. ${effectiveSosRewardRate})" دبائیں۔`
                      : `Isolated Chat Locked to You. Tap "Mark as Solved (+Rs. ${effectiveSosRewardRate})" once resolved.`}
                  </span>
                </div>
              </div>

              {/* Messenger Bubbles */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#051a10]/50">
                {selectedMessages.map((msg) => {
                  const isUserMsg = msg.senderRole === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUserMsg ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 shadow-md ${
                          isUserMsg
                            ? 'rounded-tl-sm border border-[#d4af37]/25 bg-[#0a2618] text-[#f4efe6]'
                            : 'rounded-tr-sm border border-[#d4af37]/50 bg-gradient-to-br from-[#d4af37]/25 to-[#0d3420] text-[#f4efe6]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 text-[10px] font-bold">
                          <span className={isUserMsg ? 'text-[#f3df88]' : 'text-emerald-300'}>
                            {msg.senderName}
                          </span>
                          <span className="font-mono text-[#f4efe6]/45">
                            {new Date(msg.createdAt).toLocaleTimeString(
                              isUr ? 'ur-PK' : 'en-US',
                              { hour: '2-digit', minute: '2-digit' }
                            )}
                          </span>
                        </div>
                        <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                        {isUserMsg && (
                          <div className="flex items-center justify-end gap-1 text-[10px] text-sky-300/85 pt-0.5">
                            <CheckCheck className="h-3 w-3" />
                            <span>{isUr ? 'دیکھ لیا گیا (Seen)' : 'Seen by Staff'}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reply Composer */}
              <form
                onSubmit={handleSendReply}
                className="border-t border-[#d4af37]/25 bg-[#051a10]/95 p-3 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  disabled={!selectedAccess.canReply || isSendingReply}
                  placeholder={
                    selectedAccess.isSolved
                      ? isUr
                        ? 'یہ SOS چیٹ حل ہو چکی ہے'
                        : 'This SOS inquiry is already Solved'
                      : isUr
                      ? 'صارف کے لیے جواب لکھیں...'
                      : 'Write your Messenger reply to the user...'
                  }
                  className="flex-1 rounded-xl border border-[#d4af37]/30 bg-[#0a2618] py-2.5 px-3.5 text-xs sm:text-sm text-[#f4efe6] placeholder-[#f4efe6]/35 focus:border-[#d4af37] focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  disabled={!selectedAccess.canReply || !replyText.trim() || isSendingReply}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-4 py-2.5 text-xs font-black text-[#051a10] hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isSendingReply ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>{isUr ? 'بھیجیں' : 'Send'}</span>
                </button>
              </form>
            </div>
          ) : (
            /* Structured SOS Queue List — click "Open" to immediately lock & enter isolated chat */
            <div
              data-testid="staff-sos-queue-list"
              className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/80 p-3.5 sm:p-4 space-y-2.5 max-h-[640px] overflow-y-auto"
            >
              {loadingTickets && tickets.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#f4efe6]/60 flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
                  <span>{isUr ? 'SOS پیغامات لوڈ ہو رہے ہیں...' : 'Loading SOS queue...'}</span>
                </div>
              ) : filteredTickets.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#f4efe6]/55">
                  {isUr
                    ? 'اس فلٹر میں کوئی SOS پیغام موجود نہیں۔'
                    : 'No SOS inquiries in this filter.'}
                </div>
              ) : (
                filteredTickets.map((ticket) => {
                  const access = evaluateStaffTicketAccess(ticket, staffUser);
                  if (access.isLockedToOther || !isTicketVisibleToStaff(ticket, staffUser)) {
                    return null;
                  }
                  const isSolved = isTicketSolvedStatus(ticket.status);
                  const isUnseen = !ticket.seenByStaff && !isSolved;
                  const isOpeningThis = openingTicketId === ticket.id;

                  return (
                    <div
                      key={ticket.id}
                      data-testid={`staff-sos-ticket-${ticket.id}`}
                      className={`rounded-2xl border p-3.5 sm:p-4 transition-all space-y-2 ${
                        access.isOwnedByMe && !isSolved
                          ? 'border-[#d4af37]/60 bg-[#051a10]/90 shadow-md shadow-[#d4af37]/10'
                          : isSolved
                          ? 'border-emerald-500/30 bg-[#051a10]/65'
                          : 'border-[#d4af37]/30 bg-[#051a10]/75 hover:border-[#d4af37]/55'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {isUnseen && (
                              <span
                                title="Unseen by Staff"
                                className="h-2.5 w-2.5 rounded-full bg-rose-500 shrink-0"
                              />
                            )}
                            <span className="font-bold text-xs sm:text-sm text-[#f4efe6] truncate">
                              {ticket.userName || ticket.userEmail}
                            </span>

                            {/* Status Badge (Strictly Self-Scoped — Zero Cross-Staff Badges) */}
                            {isSolved ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>{isUr ? 'حل شدہ' : 'Solved'}</span>
                              </span>
                            ) : access.isOwnedByMe ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/55 bg-[#d4af37]/20 px-2.5 py-0.5 text-[10px] font-black text-[#f3df88]">
                                <Lock className="h-3 w-3 text-[#d4af37]" />
                                <span>{isUr ? 'آپ کو تفویض شدہ' : 'Assigned to You'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-950/55 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
                                <span>{isUr ? 'نیا / کھلا' : 'Unassigned'}</span>
                              </span>
                            )}
                            {(() => {
                              const sla = evaluateTicketSlaStatus(ticket, slaNowMs);
                              if (sla.urgency === 'none' || sla.urgency === 'met') return null;
                              return (
                                <span
                                  data-testid={`staff-ticket-sla-${ticket.id}`}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black font-mono ${
                                    sla.isBreached
                                      ? 'border-rose-500/60 bg-rose-950/75 text-rose-200'
                                      : sla.urgency === 'critical'
                                      ? 'border-rose-400/60 bg-rose-950/65 text-rose-200 animate-pulse'
                                      : sla.urgency === 'warning'
                                      ? 'border-amber-400/55 bg-amber-950/60 text-amber-200'
                                      : 'border-emerald-400/45 bg-emerald-950/50 text-emerald-200'
                                  }`}
                                >
                                  <Clock className="h-3 w-3" />
                                  <span>
                                    {sla.isBreached
                                      ? isUr
                                        ? 'SLA ختم'
                                        : 'SLA Breached'
                                      : formatSlaCountdown(sla.remainingSeconds)}
                                  </span>
                                </span>
                              );
                            })()}
                          </div>

                          <p className="text-xs font-semibold text-[#f3df88] truncate">
                            {ticket.subject}
                          </p>
                          <p className="text-[11px] text-[#f4efe6]/65 line-clamp-1">
                            {ticket.message}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#f4efe6]/45 font-mono pt-0.5">
                            <span>{ticket.id}</span>
                            <span>
                              {new Date(ticket.lastActivityAt || ticket.createdAt).toLocaleString(
                                isUr ? 'ur-PK' : 'en-US',
                                { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
                              )}
                            </span>
                          </div>
                        </div>

                        {/* Explicit Right-Side Action Control */}
                        <div className="shrink-0 flex items-center gap-2 self-end sm:self-center">
                          {access.isUnassigned ? (
                            <button
                              type="button"
                              data-testid={`sos-open-btn-${ticket.id}`}
                              onClick={() => handleOpenTicket(ticket)}
                              disabled={Boolean(openingTicketId) || (dailyQuotaCap.hasCap && !dailyQuotaCap.canClaim)}
                              title={
                                dailyQuotaCap.hasCap && !dailyQuotaCap.canClaim
                                  ? dailyQuotaCap.reasonEn
                                  : undefined
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-4 py-2 text-xs font-black text-[#051a10] shadow-md shadow-[#d4af37]/20 hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              {isOpeningThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : dailyQuotaCap.hasCap && !dailyQuotaCap.canClaim ? (
                                <Lock className="h-3.5 w-3.5" />
                              ) : (
                                <FolderOpen className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {isOpeningThis
                                  ? isUr
                                    ? 'لاک ہو رہا ہے...'
                                    : 'Claiming...'
                                  : dailyQuotaCap.hasCap && !dailyQuotaCap.canClaim
                                  ? isUr
                                    ? 'کوٹہ مکمل'
                                    : 'Cap Reached'
                                  : isUr
                                  ? 'لاک / کلیم کریں'
                                  : 'Lock / Claim'}
                              </span>
                            </button>
                          ) : access.isOwnedByMe && !isSolved ? (
                            <button
                              type="button"
                              data-testid={`sos-open-mine-btn-${ticket.id}`}
                              onClick={() => handleOpenTicket(ticket)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37] bg-[#d4af37]/15 px-3.5 py-2 text-xs font-black text-[#f3df88] hover:bg-[#d4af37]/25 active:scale-95 transition-all cursor-pointer"
                            >
                              <MessageSquare className="h-3.5 w-3.5 text-[#d4af37]" />
                              <span>{isUr ? 'چیٹ کھولیں' : 'Open Chat'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid={`sos-view-solved-btn-${ticket.id}`}
                              onClick={() => handleOpenTicket(ticket)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-xs font-bold text-emerald-200 hover:border-emerald-400 active:scale-95 transition-all cursor-pointer"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              <span>{isUr ? 'دیکھیں' : 'View'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: STAFF INVITE & EARN (30% COMMISSION -> INVITE COMMISSION WALLET) */}
      {activeTab === 'invite' && (
        <div className="space-y-5">
          {/* Referral Code & Share Link Card */}
          <div className="rounded-3xl border-2 border-[#d4af37]/45 bg-gradient-to-br from-[#0a2618] via-[#0e3622] to-[#051a10] p-6 shadow-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/40 bg-[#051a10] px-3 py-1 text-[11px] font-black text-[#f3df88]">
                  <Sparkles className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>
                    {isUr
                      ? `اسٹاف انوائٹ پروگرام • ${staffRatePct}% کمیشن`
                      : `Staff Invite Program • ${staffRatePct}% Commission`}
                  </span>
                </div>
                <h3 className="text-xl font-black text-[#f4efe6] font-serif">
                  {isUr
                    ? 'صارفین کو مدعو کریں اور 30% کمیشن کمائیں'
                    : 'Invite Investors & Earn 30% Commission'}
                </h3>
                <p className="text-xs text-[#f4efe6]/70">
                  {isUr
                    ? 'آپ کے لنک یا کوڈ سے رجسٹر ہونے والے ہر صارف کے منظور شدہ پیکج آرڈر کا 30% آپ کے انوائٹ کمیشن والٹ میں جمع ہو گا۔'
                    : 'Every qualifying approved package purchased by users who sign up with your code/link credits 30% directly to your Invite Commission Wallet.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Code Box */}
              <div className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/85 p-4 space-y-2">
                <span className="block text-[11px] font-bold text-[#f3df88]/80">
                  {isUr ? 'آپ کا اسٹاف ریفرل کوڈ' : 'Your Staff Referral Code'}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xl font-black font-mono tracking-wider text-[#d4af37]">
                    {referralCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#d4af37] px-3 py-2 text-xs font-black text-[#051a10] hover:brightness-110 cursor-pointer"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedCode ? (isUr ? 'کاپی ہو گیا' : 'Copied') : isUr ? 'کاپی' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Share Link Box */}
              <div className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/85 p-4 space-y-2">
                <span className="block text-[11px] font-bold text-[#f3df88]/80">
                  {isUr ? 'براہِ راست رجسٹریشن لنک' : 'Direct Invite Share Link'}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={referralLink}
                    className="flex-1 min-w-0 rounded-xl border border-[#d4af37]/25 bg-[#0a2618] px-3 py-2 text-xs font-mono text-[#f4efe6]/85 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-[#d4af37]/50 bg-[#0a2618] px-3 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedLink ? (isUr ? 'کاپی' : 'Copied') : isUr ? 'لنک' : 'Link'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 px-5 py-2.5 text-xs font-black text-[#051a10] shadow-lg hover:brightness-110 cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                <span>{isUr ? 'واٹس ایپ پر شیئر کریں' : 'Share on WhatsApp'}</span>
              </button>
              <button
                type="button"
                onClick={() => loadReferrals(true)}
                disabled={loadingReferrals}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-4 py-2.5 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingReferrals ? 'animate-spin' : ''}`} />
                <span>{isUr ? 'انوائٹ اسٹیٹس ریفریش کریں' : 'Refresh Invite Stats'}</span>
              </button>
            </div>
          </div>

          {/* Live Invite Stats Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/80 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#f4efe6]/70">
                <Users className="h-3.5 w-3.5 text-[#d4af37]" />
                <span>{isUr ? 'کل مدعو صارفین' : 'Total Invited'}</span>
              </div>
              <p className="text-2xl font-black font-mono text-[#f4efe6]">
                {inviteMetrics.totalInvited}
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-500/35 bg-[#0a2618]/80 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>{isUr ? 'فعال خریدار' : 'Active Buyers'}</span>
              </div>
              <p className="text-2xl font-black font-mono text-emerald-300">
                {inviteMetrics.activeBuyers}
              </p>
            </div>

            <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/80 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#f3df88]/85">
                <Wallet className="h-3.5 w-3.5 text-[#d4af37]" />
                <span>{isUr ? 'کل کوالیفائنگ خریداری' : 'Qualifying Purchases'}</span>
              </div>
              <p className="text-lg sm:text-xl font-black font-mono text-[#f3df88]">
                Rs. {inviteMetrics.totalQualifyingSalesPkr.toLocaleString()}
              </p>
            </div>

            <div className="rounded-2xl border border-[#d4af37]/45 bg-[#0a2618]/90 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#f3df88]">
                <Gift className="h-3.5 w-3.5 text-[#d4af37]" />
                <span>{isUr ? 'انوائٹ کمیشن والٹ' : 'Invite Commission Wallet'}</span>
              </div>
              <p className="text-lg sm:text-xl font-black font-mono text-[#d4af37]">
                {inviteWalletDisplay.text}
              </p>
            </div>
          </div>

          {/* Referred Users List */}
          <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/80 p-5 space-y-3">
            <h4 className="text-sm font-black text-[#f4efe6] flex items-center gap-2">
              <Users className="h-4 w-4 text-[#d4af37]" />
              <span>{isUr ? 'آپ کے مدعو کردہ صارفین' : 'Users Invited by You'}</span>
            </h4>

            {loadingReferrals && !referralsLoaded ? (
              <div className="p-6 text-center text-xs text-[#f4efe6]/60 flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
                <span>{isUr ? 'ریفرل فہرست لوڈ ہو رہی ہے...' : 'Loading invited users...'}</span>
              </div>
            ) : referrals.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#d4af37]/25 bg-[#051a10]/60 p-6 text-center text-xs text-[#f4efe6]/55">
                {isUr
                  ? 'ابھی تک آپ کے لنک سے کوئی صارف رجسٹر نہیں ہوا۔ اپنا کوڈ شیئر کریں اور 30% کمیشن کمائیں!'
                  : 'No invited users yet. Share your staff referral link above to start earning 30% invite commission!'}
              </div>
            ) : (
              <div className="space-y-2">
                {referrals.map((refUser) => {
                  const pkgs = Array.isArray(refUser.packages) ? refUser.packages : [];
                  const totalBought = pkgs.reduce((s, p) => s + Number(p.purchasePrice || 0), 0);
                  const estCommission = calculateStaffInviteCommission(totalBought, staffRatePct);

                  return (
                    <div
                      key={refUser.id}
                      className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/80 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#f4efe6]">{refUser.fullName}</p>
                        <p className="text-[11px] text-[#f4efe6]/55 font-mono">
                          {refUser.email} •{' '}
                          {new Date(refUser.createdAt).toLocaleDateString(isUr ? 'ur-PK' : 'en-US')}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span className="block text-[10px] text-[#f4efe6]/55">
                            {isUr ? 'کل خریداری' : 'Purchases'}
                          </span>
                          <span className="font-mono font-bold text-[#f4efe6]">
                            Rs. {totalBought.toLocaleString()}
                          </span>
                        </div>
                        <div className="text-right rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3 py-1.5">
                          <span className="block text-[10px] text-[#f3df88]/80">
                            {isUr ? `${staffRatePct}% کمیشن` : `${staffRatePct}% Earned`}
                          </span>
                          <span className="font-mono font-black text-[#f3df88]">
                            Rs. {estCommission.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: STAFF-TO-ADMIN DIRECT MESSAGING ("CONTACT ADMIN" WITH PHOTOS) */}
      {activeTab === 'contact_admin' && (
        <StaffAdminChatPanel
          threadStaffId={adminChatThread?.docId || discoveredChatDocIds[0] || staffUser.id}
          candidateThreadDocIds={uniqueNonEmptyExactIds([
            adminChatThread?.docId,
            ...discoveredChatDocIds,
            staffUser.id,
          ])}
          staffName={staffUser.fullName || staffUser.email}
          staffEmail={staffUser.email}
          staffPhone={staffUser.phone || ''}
          staffProfilePhotoUrl={effectiveStaffUser.profilePhotoUrl}
          viewerRole="staff"
          senderId={staffUser.id}
          senderName={staffUser.fullName || staffUser.email}
          lang={lang}
          onMessageSent={(res) => setAdminChatThread(res.thread)}
        />
      )}

      {/* STAFF WITHDRAW MODAL (Combined Invite Commission Wallet + SOS Bonus Wallet) */}
      {showWithdrawModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-withdraw-modal-title"
          data-testid="staff-withdraw-modal"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
        >
          <div className="w-full max-w-lg rounded-3xl border-2 border-[#d4af37]/60 bg-gradient-to-b from-[#0d3320] via-[#0a2618] to-[#051a10] p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 my-auto max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#d4af37]/25 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-md">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h3
                    id="staff-withdraw-modal-title"
                    className="text-lg font-black text-[#f3df88] font-serif"
                  >
                    {isUr ? 'اسٹاف بیلنس نکلوائیں' : 'Staff Wallet Withdraw'}
                  </h3>
                  <p className="text-[11px] text-[#f4efe6]/70">
                    {isUr
                      ? 'انوائٹ کمیشن والٹ + SOS بونس والٹ سے مشترکہ نکلوائی'
                      : 'Withdraw from your combined Invite Commission + SOS Bonus wallets'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={isUr ? 'بند کریں' : 'Close'}
                disabled={isSubmittingWithdraw}
                onClick={() => setShowWithdrawModal(false)}
                className="rounded-xl border border-[#d4af37]/30 bg-[#051a10] p-2 text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 3 Wallet Breakdown Summary Cards */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div
                  data-testid="staff-withdraw-invite-bal"
                  className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/85 p-3.5 space-y-0.5"
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#d4af37]">
                    {isUr ? '1. انوائٹ کمیشن والٹ' : '1. Invite Commission Wallet'}
                  </span>
                  <p className="text-lg font-black font-mono text-[#f3df88]">
                    {inviteWalletDisplay.text}
                  </p>
                </div>

                <div
                  data-testid="staff-withdraw-sos-bal"
                  className="rounded-2xl border border-emerald-500/40 bg-[#051a10]/85 p-3.5 space-y-0.5"
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {isUr ? '2. SOS بونس والٹ' : '2. SOS Bonus Wallet'}
                  </span>
                  <p className="text-lg font-black font-mono text-emerald-300">
                    {sosWalletDisplay.text}
                  </p>
                </div>
              </div>

              <div
                data-testid="staff-withdraw-combined-bal"
                className="rounded-2xl border-2 border-[#d4af37]/60 bg-gradient-to-r from-[#0e3823] to-[#051a10] p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <span className="block text-[11px] font-black uppercase tracking-wider text-[#f3df88]">
                    {isUr
                      ? '3. مجموعی قابلِ نکلوائی بیلنس'
                      : '3. Combined Total Withdrawable Balance'}
                  </span>
                  <span className="text-[11px] text-[#f4efe6]/65">
                    {isUr
                      ? 'انوائٹ کمیشن والٹ + SOS بونس والٹ'
                      : 'Invite Commission Wallet + SOS Bonus Wallet'}
                  </span>
                </div>
                <span className="text-xl sm:text-2xl font-black font-mono text-[#d4af37] whitespace-nowrap shrink-0">
                  {combinedWalletDisplay.text}
                </span>
              </div>
            </div>

            {!staffWithdrawalWindow.isOpen && (
              <div
                data-testid="staff-withdraw-modal-locked-notice"
                className="flex items-start gap-2 rounded-2xl border border-amber-400/45 bg-amber-950/60 p-3 text-xs text-amber-100"
              >
                <Clock className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-amber-200">
                    {isUr ? STAFF_WITHDRAWAL_WINDOW_LOCKED_UR : STAFF_WITHDRAWAL_WINDOW_LOCKED_EN}
                  </p>
                  <p className="text-[11px] text-amber-100/80 font-mono">
                    {isUr
                      ? `اگلی مقررہ نکلوائی تاریخ: ${staffWithdrawalWindow.nextEligibleDateLabelUr}`
                      : `Next eligible withdrawal date: ${staffWithdrawalWindow.nextEligibleDateLabelEn}`}
                  </p>
                </div>
              </div>
            )}

            {withdrawModalError && (
              <div className="flex items-start gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/70 p-3 text-xs text-rose-100">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{withdrawModalError}</span>
              </div>
            )}

            {/* Staff Withdrawal Form */}
            <form onSubmit={handleSubmitStaffWithdraw} className="space-y-4">
              {/* Payout Method Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#f3df88]">
                  {isUr ? 'ادائیگی کا طریقہ منتخب کریں' : 'Payout Method'}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['JazzCash', 'Easypaisa'] as StaffPayoutMethod[]).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setWithdrawPayoutMethod(method)}
                      className={`rounded-xl border py-2.5 px-3 text-xs font-black transition-all cursor-pointer ${
                        withdrawPayoutMethod === method
                          ? 'border-[#d4af37] bg-[#d4af37] text-[#051a10] shadow-md'
                          : 'border-[#d4af37]/30 bg-[#051a10] text-[#f4efe6]/80 hover:border-[#d4af37]/60'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="staff-withdraw-account-title"
                    className="block text-xs font-bold text-[#f3df88]"
                  >
                    {isUr ? 'اکاؤنٹ ہولڈر کا نام' : 'Account Title / Name'}
                  </label>
                  <input
                    id="staff-withdraw-account-title"
                    type="text"
                    required
                    value={withdrawAccountTitle}
                    onChange={(e) => setWithdrawAccountTitle(e.target.value)}
                    placeholder={isUr ? 'مثلاً بلال احمد' : 'e.g. Bilal Staff'}
                    className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] px-3.5 py-2.5 text-xs sm:text-sm text-[#f4efe6] placeholder-[#f4efe6]/35 focus:border-[#d4af37] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="staff-withdraw-account-number"
                    className="block text-xs font-bold text-[#f3df88]"
                  >
                    {isUr ? `${withdrawPayoutMethod} نمبر` : `${withdrawPayoutMethod} Account Number`}
                  </label>
                  <input
                    id="staff-withdraw-account-number"
                    type="tel"
                    required
                    value={withdrawAccountNumber}
                    onChange={(e) => setWithdrawAccountNumber(e.target.value)}
                    placeholder="03001234567"
                    className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] px-3.5 py-2.5 text-xs sm:text-sm font-mono text-[#f4efe6] placeholder-[#f4efe6]/35 focus:border-[#d4af37] focus:outline-none"
                  />
                </div>
              </div>

              {/* Amount Input + Max Button */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="staff-withdraw-amount"
                    className="block text-xs font-bold text-[#f3df88]"
                  >
                    {isUr
                      ? `رقم (کم از کم Rs. ${STAFF_MIN_WITHDRAWAL_PKR})`
                      : `Withdraw Amount (Min Rs. ${STAFF_MIN_WITHDRAWAL_PKR})`}
                  </label>
                  {combinedWithdrawableBalance >= STAFF_MIN_WITHDRAWAL_PKR && (
                    <button
                      type="button"
                      onClick={() => setWithdrawAmount(String(combinedWithdrawableBalance))}
                      className="text-[11px] font-black text-[#d4af37] hover:underline cursor-pointer"
                    >
                      {isUr
                        ? `مکمل رقم: Rs. ${combinedWithdrawableBalance.toLocaleString()}`
                        : `Use Max (Rs. ${combinedWithdrawableBalance.toLocaleString()})`}
                    </button>
                  )}
                </div>
                <input
                  id="staff-withdraw-amount"
                  type="number"
                  min={STAFF_MIN_WITHDRAWAL_PKR}
                  max={Math.max(STAFF_MIN_WITHDRAWAL_PKR, combinedWithdrawableBalance)}
                  step={1}
                  required
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder={
                    combinedWithdrawableBalance >= STAFF_MIN_WITHDRAWAL_PKR
                      ? String(combinedWithdrawableBalance)
                      : String(STAFF_MIN_WITHDRAWAL_PKR)
                  }
                  className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] px-3.5 py-2.5 text-sm font-mono font-bold text-[#f4efe6] placeholder-[#f4efe6]/35 focus:border-[#d4af37] focus:outline-none"
                />

                {liveWithdrawPreview.valid && (
                  <p className="text-[11px] text-emerald-300/90 font-mono">
                    {isUr
                      ? `کٹوتی تفصیل: SOS والٹ -Rs. ${liveWithdrawPreview.deductedFromSosWallet.toLocaleString()} • انوائٹ والٹ -Rs. ${liveWithdrawPreview.deductedFromInviteWallet.toLocaleString()}`
                      : `Wallet Deduction: SOS Wallet -Rs. ${liveWithdrawPreview.deductedFromSosWallet.toLocaleString()} • Invite Wallet -Rs. ${liveWithdrawPreview.deductedFromInviteWallet.toLocaleString()}`}
                  </p>
                )}
              </div>

              <button
                type="submit"
                data-testid="staff-submit-withdraw-btn"
                disabled={
                  !staffWithdrawalWindow.isOpen ||
                  isSubmittingWithdraw ||
                  combinedWithdrawableBalance < STAFF_MIN_WITHDRAWAL_PKR
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-5 py-3 text-sm font-black text-[#051a10] shadow-lg shadow-[#d4af37]/25 hover:brightness-105 active:scale-98 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isSubmittingWithdraw ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{isUr ? 'درخواست جمع ہو رہی ہے...' : 'Submitting Request...'}</span>
                  </>
                ) : !staffWithdrawalWindow.isOpen ? (
                  <>
                    <Lock className="h-4 w-4" />
                    <span>{isUr ? 'نکلوائی صرف 15 اور 25 کو کھلتی ہے' : 'Withdrawals Locked (15th & 25th Only)'}</span>
                  </>
                ) : (
                  <>
                    <ArrowDownToLine className="h-4 w-4" />
                    <span>{isUr ? 'نکلوائی کی درخواست جمع کروائیں' : 'Submit Withdraw Request'}</span>
                  </>
                )}
              </button>
            </form>

            {/* Recent Staff Withdrawals History */}
            <div className="border-t border-[#d4af37]/20 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#f3df88]">
                  {isUr ? 'اسٹاف نکلوائی کا ریکارڈ' : 'Recent Staff Withdrawals'}
                </h4>
                <button
                  type="button"
                  onClick={() => loadWithdrawals(true)}
                  disabled={loadingWithdrawals}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#d4af37] hover:underline cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingWithdrawals ? 'animate-spin' : ''}`} />
                  <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
                </button>
              </div>

              {loadingWithdrawals && withdrawals.length === 0 ? (
                <div className="py-4 text-center text-xs text-[#f4efe6]/55">
                  {isUr ? 'ریکارڈ لوڈ ہو رہا ہے...' : 'Loading withdrawal history...'}
                </div>
              ) : withdrawals.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d4af37]/25 bg-[#051a10]/55 p-4 text-center text-xs text-[#f4efe6]/55">
                  {isUr
                    ? 'ابھی تک کوئی اسٹاف نکلوائی کی درخواست موجود نہیں۔'
                    : 'No staff withdrawal requests submitted yet.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                  {withdrawals.slice(0, 10).map((w) => (
                    <div
                      key={w.id}
                      className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/80 p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-[#f3df88]">
                            Rs. {Number(w.amount || 0).toLocaleString()}
                          </span>
                          <span className="text-[10px] text-[#f4efe6]/65">
                            • {w.payoutMethod || 'Easypaisa'} ({w.easypaisaNumber})
                          </span>
                        </div>
                        <p className="text-[10px] text-[#f4efe6]/50 font-mono truncate">
                          {new Date(w.requestedAt).toLocaleString(isUr ? 'ur-PK' : 'en-US')}
                        </p>
                      </div>

                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black ${
                          w.status === 'paid'
                            ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                            : w.status === 'rejected'
                            ? 'border-rose-500/45 bg-rose-950/60 text-rose-300'
                            : 'border-amber-500/45 bg-amber-950/60 text-amber-300'
                        }`}
                      >
                        {w.status === 'paid' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : w.status === 'rejected' ? (
                          <XCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        <span>
                          {w.status === 'paid'
                            ? isUr
                              ? 'ادا شدہ'
                              : 'Paid'
                            : w.status === 'rejected'
                            ? isUr
                              ? 'مسترد و واپس'
                              : 'Rejected'
                            : isUr
                            ? 'زیرِ التواء'
                            : 'Pending'}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
