import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AgencyCommissionRecord,
  AgencyPaymentMethod,
  AgencyRequest,
  PaymentAccount,
  UserAccount,
} from '../types/farm';
import {
  apiGetMyReferrals,
  apiGetPaymentMethods,
  apiGetUserAgencyCommissions,
  apiGetUserAgencyRequests,
  apiSubmitAgencyRequest,
  getFriendlyErrorMessage,
} from '../services/api';
import {
  AGENCY_ACTIVATION_FEE_PKR,
  AGENCY_COMMISSION_RATE_PCT,
  AGENCY_WEEKLY_CYCLE_DAYS,
  AGENCY_WEEKLY_MIN_PURCHASE_PKR,
  STANDARD_INVITE_COMMISSION_RATE_PCT,
  buildAgencyInvitedMembersSummary,
  evaluateAgencyStatus,
  formatRemainingCycleDuration,
  selectAgencyJazzCashMethods,
  validateAgencyRequestSubmission,
} from '../utils/agencyRules';
import { WalletSyncStatus, formatWalletBalanceDisplay } from '../utils/liveBalance';
import { compressPaymentSlip, formatSlipSize, uploadPaymentSlipForOrder } from '../utils/slipCompression';
import { useActionLock } from '../utils/actionLock';
import { PaymentLogo } from './PaymentLogos';
import {
  Crown,
  Wallet,
  Smartphone,
  ShieldCheck,
  Clock,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Copy,
  Check,
  Share2,
  Users,
  Upload,
  Trash2,
  RefreshCw,
  Loader2,
  Calendar,
  XCircle,
  QrCode,
  ArrowRight,
  Info,
} from 'lucide-react';

interface AgencyViewProps {
  user: UserAccount;
  lang: 'en' | 'ur';
  walletSyncStatus: WalletSyncStatus;
  isRefreshingBalance: boolean;
  walletSyncError?: string | null;
  onRefreshBalance: () => void;
  onUserUpdated: (updatedUser: UserAccount) => void;
}

export const AgencyView: React.FC<AgencyViewProps> = ({
  user,
  lang,
  walletSyncStatus,
  isRefreshingBalance,
  walletSyncError,
  onRefreshBalance,
  onUserUpdated,
}) => {
  const isUr = lang === 'ur';
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Tick live countdown every 30 seconds
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const agencyEval = useMemo(() => evaluateAgencyStatus(user, nowMs), [user, nowMs]);

  // Shared state
  const [userRequests, setUserRequests] = useState<AgencyRequest[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentAccount[]>([]);
  const [referrals, setReferrals] = useState<UserAccount[]>([]);
  const [commissions, setCommissions] = useState<AgencyCommissionRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Join Agency payment form state
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<AgencyPaymentMethod>('main_wallet');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [senderName, setSenderName] = useState<string>(user.fullName || '');
  const [senderNumber, setSenderNumber] = useState<string>(user.phone || '');
  const [tid, setTid] = useState<string>('');
  const [proofSlipFile, setProofSlipFile] = useState<File | null>(null);
  const [proofSlipPreview, setProofSlipPreview] = useState<string>('');
  const [proofSlipBytes, setProofSlipBytes] = useState<number>(0);
  const [compressingSlip, setCompressingSlip] = useState(false);

  // Copy states
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const { isSubmitting, runLocked } = useActionLock();

  const jazzCashMethods = useMemo(
    () => selectAgencyJazzCashMethods(paymentMethods),
    [paymentMethods]
  );

  const selectedAccount = useMemo(
    () => jazzCashMethods.find((m) => m.id === selectedAccountId) || jazzCashMethods[0] || null,
    [jazzCashMethods, selectedAccountId]
  );

  useEffect(() => {
    if (!selectedAccountId && jazzCashMethods.length > 0) {
      setSelectedAccountId(jazzCashMethods[0].id);
    }
  }, [jazzCashMethods, selectedAccountId]);

  const loadAgencyData = useCallback(
    async (forceRefresh: boolean = false) => {
      setLoadingData(true);
      try {
        const [reqs, methods, refs, comms] = await Promise.all([
          apiGetUserAgencyRequests(user.id, forceRefresh).catch(() => [] as AgencyRequest[]),
          apiGetPaymentMethods(false).catch(() => [] as PaymentAccount[]),
          user.referralCode
            ? apiGetMyReferrals(user.referralCode, forceRefresh).catch(() => [] as UserAccount[])
            : Promise.resolve([] as UserAccount[]),
          apiGetUserAgencyCommissions(user.id, forceRefresh).catch(
            () => [] as AgencyCommissionRecord[]
          ),
        ]);
        setUserRequests(reqs);
        setPaymentMethods(methods);
        setReferrals(refs);
        setCommissions(comms);
      } finally {
        setLoadingData(false);
      }
    },
    [user.id, user.referralCode]
  );

  useEffect(() => {
    loadAgencyData(true);
  }, [loadAgencyData, agencyEval.status]);

  const invitedMembersSummary = useMemo(
    () => buildAgencyInvitedMembersSummary(referrals, commissions),
    [referrals, commissions]
  );

  const pendingRequest = useMemo(
    () => userRequests.find((r) => r.status === 'pending') || null,
    [userRequests]
  );

  const referralLink = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?ref=${encodeURIComponent(user.referralCode || '')}`;
  }, [user.referralCode]);

  const handleCopy = (label: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedField(label);
    window.setTimeout(() => setCopiedField((prev) => (prev === label ? null : prev)), 2000);
  };

  const handleWhatsAppShare = () => {
    const message = isUr
      ? `پاک ہین فارم میں شامل ہوں! میرا ایجنسی انوائٹ کوڈ ${user.referralCode} استعمال کریں: ${referralLink}`
      : `Join Pak Hen Farm using my official Agency invite code ${user.referralCode}: ${referralLink}`;
    const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.location.href = url;
  };

  const handleSlipSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setCompressingSlip(true);
    try {
      const compressed = await compressPaymentSlip(file);
      setProofSlipFile(compressed.compressedFile);
      setProofSlipPreview(compressed.previewDataUrl);
      setProofSlipBytes(compressed.compressedBytes);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not process selected screenshot.');
    } finally {
      setCompressingSlip(false);
    }
  };

  const handleSubmitAgencyRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (selectedPaymentMethod === 'main_wallet' && walletSyncStatus !== 'synced') {
      setErrorMsg(
        isUr
          ? 'براہ کرم پہلے اپنا لائیو والٹ بیلنس سنک ہونے دیں یا ریفریش کریں۔'
          : 'Please wait for your live Main Wallet balance to finish syncing before paying.'
      );
      return;
    }

    await runLocked(async () => {
      try {
        let uploadedSlipUrl: string | undefined;
        let uploadedSlipSize: number | undefined;

        if (selectedPaymentMethod === 'jazzcash_merchant') {
          if (!selectedAccount) {
            throw new Error(
              isUr
                ? 'کوئی فعال جاز کیش مرچنٹ اکاؤنٹ دستیاب نہیں ہے۔'
                : 'No active JazzCash Merchant account is configured right now.'
            );
          }

          const preValidation = validateAgencyRequestSubmission({
            user,
            paymentMethod: 'jazzcash_merchant',
            tid,
            proofSlipUrl: proofSlipPreview,
            paymentAccountId: selectedAccount.id,
            nowMs: Date.now(),
          });
          if (!preValidation.valid) {
            throw new Error(isUr ? preValidation.errorUr : preValidation.errorEn);
          }

          if (!proofSlipFile) {
            throw new Error(
              isUr
                ? 'براہ کرم ادائیگی کی رسید / اسکرین شاٹ منتخب کریں۔'
                : 'Please upload your Rs. 5,000 payment proof screenshot.'
            );
          }

          const uploaded = await uploadPaymentSlipForOrder(proofSlipFile, proofSlipPreview);
          uploadedSlipUrl = uploaded.proofSlipUrl;
          uploadedSlipSize = uploaded.sizeBytes;
        } else {
          const preValidation = validateAgencyRequestSubmission({
            user,
            paymentMethod: 'main_wallet',
            nowMs: Date.now(),
          });
          if (!preValidation.valid) {
            throw new Error(isUr ? preValidation.errorUr : preValidation.errorEn);
          }
        }

        const result = await apiSubmitAgencyRequest(user, {
          paymentMethod: selectedPaymentMethod,
          paymentAccountId:
            selectedPaymentMethod === 'jazzcash_merchant' ? selectedAccount?.id : undefined,
          paymentAccountTitle:
            selectedPaymentMethod === 'jazzcash_merchant'
              ? selectedAccount?.accountTitle || selectedAccount?.title
              : undefined,
          paymentAccountNumber:
            selectedPaymentMethod === 'jazzcash_merchant'
              ? selectedAccount?.accountNumber
              : undefined,
          senderName:
            selectedPaymentMethod === 'jazzcash_merchant' ? senderName.trim() : undefined,
          senderNumber:
            selectedPaymentMethod === 'jazzcash_merchant' ? senderNumber.trim() : undefined,
          tid: selectedPaymentMethod === 'jazzcash_merchant' ? tid.trim() : undefined,
          proofSlipUrl: uploadedSlipUrl,
          proofSlipSizeBytes: uploadedSlipSize,
        });

        onUserUpdated(result.updatedUser);
        setUserRequests((prev) => [result.request, ...prev.filter((r) => r.id !== result.request.id)]);
        setTid('');
        setProofSlipFile(null);
        setProofSlipPreview('');
        setProofSlipBytes(0);
        setSuccessMsg(
          selectedPaymentMethod === 'main_wallet'
            ? isUr
              ? 'آپ کی 5,000 روپے کی ایجنسی درخواست کامیابی سے جمع ہو گئی ہے (مین والٹ سے 5,000 روپے منہا ہو گئے)۔ ایڈمن منظوری کے فوراً بعد "میری ایجنسی" فعال ہو جائے گی۔'
              : 'Your Rs. 5,000 Agency Request has been submitted (Rs. 5,000 safely deducted from Main Wallet). Once Admin approves, your dashboard will automatically switch to "My Agency".'
            : isUr
            ? 'آپ کی 5,000 روپے جاز کیش ایجنسی درخواست کامیابی سے جمع ہو گئی ہے اور ایڈمن کی منظوری کے لیے زیرِ جائزہ ہے۔'
            : 'Your Rs. 5,000 JazzCash Merchant Agency Request has been submitted and is now pending Admin approval.'
        );
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const liveMainWallet = Number(user.walletBalance ?? 0);
  const canPayFromMainWallet =
    walletSyncStatus === 'synced' && liveMainWallet >= AGENCY_ACTIVATION_FEE_PKR;

  // ============================================================================
  // ACTIVE AGENCY VIEW — "MY AGENCY" HUB
  // ============================================================================
  if (agencyEval.isActive) {
    const totalAgencyCommissionsPkr = commissions.reduce(
      (sum, c) => sum + Number(c.commissionAmountPkr || 0),
      0
    );
    const totalInvitedPackagesCount = invitedMembersSummary.reduce(
      (sum, m) => sum + m.packagesCount,
      0
    );

    return (
      <div className="space-y-5" data-testid="my-agency-hub">
        {/* Top Active Agency Hero */}
        <div className="rounded-3xl border-2 border-[#d4af37]/60 bg-gradient-to-br from-[#0e3220] via-[#0a2618] to-[#051a10] p-5 sm:p-6 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#d4af37] to-[#f3df88] text-[#051a10] shadow-lg shadow-[#d4af37]/30">
                <Crown className="h-6 w-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl sm:text-2xl font-black text-[#f3df88] font-serif">
                    {isUr ? 'میری ایجنسی ہب' : 'My Agency Hub'}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-black text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isUr ? 'فعال • 30% کمیشن' : `ACTIVE • ${agencyEval.commissionRatePct}% RATE`}
                  </span>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-[#f4efe6]/75 leading-relaxed">
                  {isUr
                    ? 'آپ کی ایجنسی فعال ہے۔ آپ کے مدعو کردہ ممبران کے منظور شدہ پیکجز پر 30% کمیشن براہِ راست آپ کے علیحدہ ایجنسی کمیشن والٹ میں جمع ہوتا ہے۔'
                    : 'Your Agency is active. Every approved package purchased by your invited members earns 30% commission directly into your separate Agency Commission Wallet.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onRefreshBalance();
                loadAgencyData(true);
              }}
              disabled={isRefreshingBalance || loadingData}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#d4af37]/50 bg-[#051a10] px-3.5 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] hover:bg-[#0f3422] transition-all cursor-pointer disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshingBalance || loadingData ? 'animate-spin' : ''}`}
              />
              <span>{isUr ? 'لائیو ریفریش' : 'Refresh Live'}</span>
            </button>
          </div>

          {walletSyncError && (
            <div className="mt-3 rounded-2xl border border-amber-500/40 bg-amber-950/60 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{walletSyncError}</span>
            </div>
          )}
        </div>

        {/* Two Core Live Cards: Separate Agency Commission Wallet + 7-Day Weekly Target */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card 1: Separate Agency Commission Wallet */}
          <div
            data-testid="agency-commission-wallet-card"
            className="rounded-3xl border-2 border-[#fff2b2]/80 bg-gradient-to-br from-[#d4af37] via-[#f3df88] to-[#b38f20] p-5 text-[#051a10] shadow-xl shadow-[#d4af37]/25 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#143d24]">
                  {isUr ? 'ایجنسی کمیشن والٹ (علیحدہ)' : 'Agency Commission Wallet'}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#051a10] text-[#f3df88]">
                  <Wallet className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-3 text-3xl sm:text-4xl font-black font-mono tracking-tight text-[#051a10]">
                {walletSyncStatus === 'synced' ? (
                  `Rs. ${agencyEval.agencyWalletBalance.toLocaleString()}`
                ) : (
                  <span className="inline-flex items-center gap-2 text-lg">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    {isUr ? 'لائیو بیلنس سنک ہو رہا ہے...' : 'Syncing live balance...'}
                  </span>
                )}
              </div>

              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#051a10]/15 px-3 py-1 text-[11px] font-black text-[#051a10]">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {isUr
                    ? 'مین والٹ سے مکمل طور پر علیحدہ • صرف 30% ایجنسی کمیشن'
                    : 'Completely Separate from Main Wallet • 30% Commissions Only'}
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#051a10]/20 flex items-center justify-between text-xs font-bold text-[#143d24]">
              <span>
                {isUr
                  ? `کل کمیشن ریکارڈز: ${commissions.length}`
                  : `Commission Entries: ${commissions.length}`}
              </span>
              <span className="font-mono font-black">
                {isUr ? 'ریٹ: 30%' : `Rate: ${agencyEval.commissionRatePct}%`}
              </span>
            </div>
          </div>

          {/* Card 2: Weekly Maintenance Target Countdown */}
          <div
            data-testid="agency-weekly-target-card"
            className={`rounded-3xl border-2 p-5 shadow-xl flex flex-col justify-between ${
              agencyEval.weeklyTargetMet
                ? 'border-emerald-400/60 bg-gradient-to-br from-[#0c3120] to-[#061c11]'
                : 'border-amber-400/60 bg-gradient-to-br from-[#2b200a] via-[#172613] to-[#071a10]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#f3df88]">
                  {isUr ? 'ہفتہ وار 7 دن کا ہدف' : 'Weekly 7-Day Target Status'}
                </span>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                    agencyEval.weeklyTargetMet
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                  }`}
                >
                  <Clock className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {agencyEval.weeklyTargetMet ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-3 py-1 text-xs font-black text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    {isUr
                      ? `اس ہفتے کا ہدف مکمل ✓ (${agencyEval.qualifyingPurchasesThisWeek} خریداری)`
                      : `Weekly Target Met ✓ (${agencyEval.qualifyingPurchasesThisWeek} qualifying)`}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/50 px-3 py-1 text-xs font-black text-amber-200">
                    <AlertTriangle className="h-4 w-4" />
                    {isUr
                      ? 'اس ہفتے کم از کم 1 خریداری (Rs. 1,000+) درکار ہے'
                      : 'Needs 1 Invited Purchase (Rs. 1,000+) This Week'}
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black font-mono text-[#f3df88]">
                  {formatRemainingCycleDuration(agencyEval.remainingMs, lang)}
                </span>
                <span className="text-xs font-semibold text-[#f4efe6]/70">
                  {isUr ? 'موجودہ ہفتے میں باقی' : 'remaining in current cycle'}
                </span>
              </div>

              <p className="mt-2 text-xs text-[#f4efe6]/75 leading-relaxed">
                {agencyEval.weeklyTargetMet
                  ? isUr
                    ? 'بہترین! موجودہ 7 دن مکمل ہونے پر آپ کی ایجنسی خودکار طور پر اگلے 7 دن کے لیے جاری رہے گی۔'
                    : 'Great work! Your agency is safe for this week and will automatically roll into the next 7-day cycle.'
                  : isUr
                  ? 'اگر 7 دن کے اندر کسی مدعو ممبر نے کم از کم 1,000 روپے کا پیکج نہ خریدا تو ایجنسی خودکار طور پر ختم ہو جائے گی (کمایا گیا ایجنسی بیلنس محفوظ رہے گا)۔'
                  : 'If 7 days pass with 0 invited purchases of Rs. 1,000+, your agency expires automatically (earned Agency Wallet balance stays safe).'}
              </p>
            </div>

            <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-[#f4efe6]/65">
              <span className="flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-[#d4af37]" />
                {isUr ? 'ہفتہ ختم ہونے کی تاریخ:' : 'Cycle Ends:'}
              </span>
              <span className="font-mono font-bold text-[#f3df88]">
                {agencyEval.cycleEndsAt
                  ? new Date(agencyEval.cycleEndsAt).toLocaleString()
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Agency Invite Share Strip */}
        <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618] p-4 sm:p-5 shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-[#d4af37]">
                {isUr ? 'آپ کا ایجنسی انوائٹ کوڈ اور لنک (30% کمیشن)' : 'Your Agency Invite Code & Link (30% Commission)'}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="rounded-xl border border-[#d4af37]/50 bg-[#051a10] px-3 py-1.5 font-mono text-base font-black text-[#f3df88]">
                  {user.referralCode}
                </span>
                <span className="text-xs text-[#f4efe6]/65 truncate max-w-xs sm:max-w-sm">
                  {referralLink}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleCopy('code', user.referralCode)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/50 bg-[#051a10] px-3 py-2 text-xs font-bold text-[#f3df88] hover:bg-[#0f3422] cursor-pointer"
              >
                {copiedField === 'code' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {copiedField === 'code'
                    ? isUr
                      ? 'کاپی ہو گیا'
                      : 'Copied'
                    : isUr
                    ? 'کوڈ کاپی کریں'
                    : 'Copy Code'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy('link', referralLink)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/50 bg-[#051a10] px-3 py-2 text-xs font-bold text-[#f3df88] hover:bg-[#0f3422] cursor-pointer"
              >
                {copiedField === 'link' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {copiedField === 'link'
                    ? isUr
                      ? 'لنک کاپی'
                      : 'Copied'
                    : isUr
                    ? 'لنک کاپی کریں'
                    : 'Copy Link'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-3.5 py-2 text-xs font-black text-[#051a10] hover:brightness-105 cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{isUr ? 'واٹس ایپ شیئر' : 'Share'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Invited Members & 30% Commissions List */}
        <div
          data-testid="agency-invited-members-list"
          className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618] p-4 sm:p-5 shadow-xl space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#d4af37]/15 border border-[#d4af37]/40 text-[#f3df88]">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#f3df88] font-serif">
                  {isUr
                    ? 'مدعو کردہ ممبران اور 30% ایجنسی کمیشن'
                    : 'Invited Members & 30% Agency Commissions'}
                </h3>
                <p className="text-[11px] text-[#f4efe6]/65">
                  {isUr
                    ? 'آپ کے ایجنسی کوڈ سے شامل ہونے والے تمام ممبران، ان کے پیکجز اور ہر خریداری پر حاصل شدہ 30% کمیشن'
                    : 'All members invited by you, their join dates, packages purchased, and 30% commission earned per purchase'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-full border border-[#d4af37]/35 bg-[#051a10] px-2.5 py-1 font-bold text-[#f3df88]">
                {isUr
                  ? `ممبران: ${invitedMembersSummary.length}`
                  : `Members: ${invitedMembersSummary.length}`}
              </span>
              <span className="rounded-full border border-[#d4af37]/35 bg-[#051a10] px-2.5 py-1 font-bold text-[#f4efe6]">
                {isUr
                  ? `پیکجز: ${totalInvitedPackagesCount}`
                  : `Packages: ${totalInvitedPackagesCount}`}
              </span>
              <span className="rounded-full border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-1 font-black font-mono text-emerald-300">
                {isUr
                  ? `کل 30% کمیشن: Rs. ${totalAgencyCommissionsPkr.toLocaleString()}`
                  : `Total 30% Earned: Rs. ${totalAgencyCommissionsPkr.toLocaleString()}`}
              </span>
            </div>
          </div>

          {loadingData ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#f3df88]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{isUr ? 'ایجنسی ریکارڈ لوڈ ہو رہا ہے...' : 'Loading agency members...'}</span>
            </div>
          ) : invitedMembersSummary.length === 0 ? (
            <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/65 p-6 text-center">
              <Users className="mx-auto h-8 w-8 text-[#d4af37]/50 mb-2" />
              <div className="text-sm font-bold text-[#f3df88]">
                {isUr ? 'ابھی تک کوئی مدعو ممبر نہیں ہے' : 'No Invited Members Yet'}
              </div>
              <p className="mt-1 text-xs text-[#f4efe6]/65 max-w-md mx-auto">
                {isUr
                  ? 'اپنا ایجنسی انوائٹ لنک شیئر کریں۔ جب کوئی ممبر کم از کم 1,000 روپے کا پیکج خریدے گا تو آپ کو 30% کمیشن ملے گا اور ہفتہ وار ہدف پورا ہو جائے گا۔'
                  : 'Share your Agency invite link above. As soon as an invited member buys a Rs. 1,000+ package, you earn 30% in your Agency Wallet and fulfill your weekly target!'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {invitedMembersSummary.map((member) => (
                <div
                  key={member.userId}
                  className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/75 p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-[#f4efe6]">{member.fullName}</div>
                      <div className="text-[11px] text-[#f4efe6]/60 flex flex-wrap items-center gap-2">
                        <span>{member.email || member.phone}</span>
                        <span>•</span>
                        <span>
                          {isUr ? 'شامل ہوئے: ' : 'Joined: '}
                          {member.joinedAt
                            ? new Date(member.joinedAt).toLocaleDateString()
                            : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-xl border border-white/15 bg-[#0a2618] px-2.5 py-1 text-[11px] font-bold text-[#f4efe6]/85">
                        {isUr
                          ? `خریداری: Rs. ${member.totalPurchasedPkr.toLocaleString()}`
                          : `Purchased: Rs. ${member.totalPurchasedPkr.toLocaleString()}`}
                      </span>
                      <span className="rounded-xl border border-emerald-400/40 bg-emerald-950/70 px-2.5 py-1 text-[11px] font-black font-mono text-emerald-300">
                        +Rs. {member.commissionEarnedPkr.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {member.purchases.length > 0 ? (
                    <div className="space-y-1.5 pt-2 border-t border-white/10">
                      {member.purchases.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0a2618]/80 px-3 py-2 text-[11px]"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#f3df88]">
                              Rs. {p.amountPkr.toLocaleString()}
                            </span>
                            {p.hensCount > 0 && (
                              <span className="text-[#f4efe6]/65">
                                ({p.hensCount} {isUr ? 'مرغیاں' : 'Hens'})
                              </span>
                            )}
                            {p.qualifiesWeekly && p.commissionPkr > 0 && (
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                {isUr ? 'ہفتہ وار ہدف ✓' : 'Weekly Qualifying ✓'}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[#f4efe6]/55">
                              {p.date ? new Date(p.date).toLocaleDateString() : '—'}
                            </span>
                            {p.commissionPkr > 0 ? (
                              <span className="font-mono font-black text-emerald-300">
                                +Rs. {p.commissionPkr.toLocaleString()} (30%)
                              </span>
                            ) : (
                              <span className="text-[#f4efe6]/45">
                                {isUr ? 'ایجنسی سے قبل (10%)' : 'Pre-Agency (10%)'}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#f4efe6]/50 pt-1 border-t border-white/5">
                      {isUr
                        ? 'اس ممبر نے ابھی تک کوئی پیکج نہیں خریدا۔'
                        : 'No approved packages purchased yet.'}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // JOIN AGENCY VIEW (NON-ACTIVE / PENDING / EXPIRED)
  // ============================================================================
  return (
    <div className="space-y-5" data-testid="join-agency-view">
      {/* Hero Banner */}
      <div className="rounded-3xl border-2 border-[#d4af37]/50 bg-gradient-to-br from-[#0e3220] via-[#0a2618] to-[#051a10] p-5 sm:p-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#d4af37] to-[#f3df88] text-[#051a10] shadow-lg shadow-[#d4af37]/30">
              <Crown className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black text-[#f3df88] font-serif">
                  {agencyEval.isExpired
                    ? isUr
                      ? 'ایجنسی دوبارہ جوائن کریں'
                      : 'Re-Join Pak Hen Farm Agency'
                    : isUr
                    ? 'پاک ہین فارم ایجنسی جوائن کریں'
                    : 'Join Pak Hen Farm Agency'}
                </h2>
                <span className="rounded-full border border-[#d4af37]/60 bg-[#d4af37]/20 px-3 py-0.5 text-xs font-black font-mono text-[#f3df88]">
                  Rs. {AGENCY_ACTIVATION_FEE_PKR.toLocaleString()}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-[#f4efe6]/80 leading-relaxed">
                {isUr
                  ? '30% انوائٹ کمیشن کے ساتھ اپنا علیحدہ ایجنسی کمیشن والٹ حاصل کریں۔ صرف 5,000 روپے ایجنسی فیس اور ایڈمن منظوری کے بعد آپ کی ایجنسی فوراً فعال ہو جائے گی۔'
                  : 'Upgrade from 10% standard referral rate to 30% Agency invite commission paid into your dedicated separate Agency Commission Wallet. Pay the Rs. 5,000 activation fee and start earning once approved by Admin.'}
              </p>
            </div>
          </div>
        </div>

        {/* Expired Notice */}
        {agencyEval.isExpired && (
          <div className="mt-4 rounded-2xl border border-amber-400/50 bg-amber-950/60 p-3.5 text-xs text-amber-100 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div>
              <div className="font-black text-amber-200">
                {isUr
                  ? 'آپ کی پچھلی ایجنسی 7 دن کی میعاد پوری ہونے پر ختم ہو گئی تھی'
                  : 'Your Previous Agency Expired Automatically'}
              </div>
              <p className="mt-0.5 text-amber-100/85">
                {isUr
                  ? '7 دن کے اندر کم از کم 1 مدعو رکن کی 1,000+ روپے کی خریداری نہ ہونے پر ایجنسی ختم ہو جاتی ہے اور نئی انوائٹ کمیشن 10% پر واپس آ جاتی ہے۔ آپ کا پہلے کمایا گیا ایجنسی والٹ بیلنس مکمل محفوظ ہے۔ دوبارہ 30% کمیشن کے لیے Rs. 5,000 فیس کے ساتھ درخواست دیں۔'
                  : 'Because 7 days passed without at least 1 invited Rs. 1,000+ package purchase, your agency expired and invites reverted to 10% Main Wallet. Your previously earned Agency Wallet balance is 100% preserved. Submit a new Rs. 5,000 request below to reactivate 30% commissions.'}
              </p>
            </div>
          </div>
        )}

        {/* Preserved Agency Wallet Balance (if user previously earned before expiry) */}
        {agencyEval.agencyWalletBalance > 0 && (
          <div className="mt-4 rounded-2xl border border-emerald-400/45 bg-emerald-950/50 px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase text-emerald-300">
                {isUr ? 'آپ کا محفوظ شدہ ایجنسی کمیشن والٹ بیلنس' : 'Your Preserved Agency Commission Wallet'}
              </div>
              <div className="text-xs text-emerald-100/80">
                {isUr
                  ? 'پہلے کمایا گیا بیلنس مکمل طور پر محفوظ ہے۔'
                  : 'Previously earned 30% agency commissions remain untouched and safe.'}
              </div>
            </div>
            <div className="text-xl font-black font-mono text-emerald-300 shrink-0">
              Rs. {agencyEval.agencyWalletBalance.toLocaleString()}
            </div>
          </div>
        )}
      </div>

      {/* Clear 10% vs 30% + Weekly Maintenance Rules Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-3xl border border-white/15 bg-[#0a2618]/90 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-[#f4efe6]/70">
              {isUr ? 'عام صارف (بغیر ایجنسی)' : 'Standard User'}
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-black font-mono text-[#f4efe6]">
              {STANDARD_INVITE_COMMISSION_RATE_PCT}%
            </span>
          </div>
          <div className="text-base font-black text-[#f4efe6]">
            {isUr ? '10% انوائٹ کمیشن' : '10% Invite Commission'}
          </div>
          <p className="text-xs text-[#f4efe6]/70 leading-relaxed">
            {isUr
              ? 'بغیر ایجنسی کے صارفین کو مدعو کردہ ممبران کے پیکج پر 10% کمیشن عام مین والٹ میں ملتا ہے۔'
              : 'Standard users without an active agency earn 10% referral commission credited to their Main Wallet.'}
          </p>
        </div>

        <div className="rounded-3xl border-2 border-[#d4af37]/70 bg-gradient-to-br from-[#143d24] to-[#0a2618] p-4 space-y-2 shadow-lg shadow-[#d4af37]/15">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-[#f3df88]">
              {isUr ? 'ایجنسی ممبر (Rs. 5,000)' : 'Agency Member'}
            </span>
            <span className="rounded-full bg-[#d4af37] px-2.5 py-0.5 text-xs font-black font-mono text-[#051a10]">
              {AGENCY_COMMISSION_RATE_PCT}%
            </span>
          </div>
          <div className="text-base font-black text-[#f3df88]">
            {isUr ? '30% علیحدہ ایجنسی والٹ' : '30% Separate Agency Wallet'}
          </div>
          <p className="text-xs text-[#f4efe6]/85 leading-relaxed">
            {isUr
              ? 'ایجنسی ممبران کو مدعو کردہ صارفین کے منظور شدہ پیکجز پر 30% کمیشن ملتا ہے جو مکمل طور پر علیحدہ ایجنسی کمیشن والٹ میں جمع ہوتا ہے۔'
              : 'Active Agency members earn 30% invite commission on qualifying packages bought by invited users, credited strictly to a separate Agency Commission Wallet.'}
          </p>
        </div>

        <div className="rounded-3xl border border-amber-400/45 bg-[#1b1a0c]/90 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-amber-300">
              {isUr ? 'لازمی ہفتہ وار اصول' : 'Weekly Maintenance Rule'}
            </span>
            <Clock className="h-4 w-4 text-amber-300" />
          </div>
          <div className="text-base font-black text-amber-200">
            {isUr
              ? `ہر ${AGENCY_WEEKLY_CYCLE_DAYS} دن میں 1 خریداری (Rs. ${AGENCY_WEEKLY_MIN_PURCHASE_PKR.toLocaleString()}+)`
              : `1+ Purchase (Rs. ${AGENCY_WEEKLY_MIN_PURCHASE_PKR.toLocaleString()}+) / ${AGENCY_WEEKLY_CYCLE_DAYS} Days`}
          </div>
          <p className="text-xs text-amber-100/80 leading-relaxed">
            {isUr
              ? 'ایجنسی فعال رکھنے کے لیے ہر 7 دن میں کم از کم 1 مدعو ممبر کا کم از کم 1,000 روپے یا زیادہ کا پیکج خریدنا ضروری ہے، ورنہ ایجنسی خودکار ختم ہو جائے گی اور دوبارہ 5,000 روپے سے خریدنی ہوگی۔'
              : 'At least 1 invited member must purchase a package of Rs. 1,000 or more every 7 days to keep the agency active; otherwise it expires automatically and must be purchased again.'}
          </p>
        </div>
      </div>

      {/* Status Messages */}
      {successMsg && (
        <div className="rounded-2xl border border-emerald-500/50 bg-emerald-950/75 px-4 py-3 text-xs text-emerald-100 flex items-start gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/50 bg-rose-950/75 px-4 py-3 text-xs text-rose-100 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Pending Request State vs Payment Form */}
      {agencyEval.isPending ? (
        <div
          data-testid="agency-pending-card"
          className="rounded-3xl border-2 border-amber-400/60 bg-gradient-to-br from-[#231d0c] to-[#0a2618] p-5 sm:p-6 shadow-xl space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-400/20 border border-amber-400/50 text-amber-300">
                <Clock className="h-6 w-6 animate-pulse" />
              </div>
              <div>
                <h3 className="text-lg font-black text-amber-200 font-serif">
                  {isUr ? 'ایجنسی درخواست ایڈمن منظوری کے لیے زیرِ التواء ہے' : 'Pending Agency Request'}
                </h3>
                <p className="text-xs text-[#f4efe6]/80 mt-0.5 leading-relaxed">
                  {isUr
                    ? 'آپ کی 5,000 روپے کی ایجنسی درخواست ایڈمن کو موصول ہو گئی ہے۔ منظوری کے فوراً بعد آپ کے ڈیش بورڈ کا بٹن خودکار طور پر "میری ایجنسی" میں تبدیل ہو جائے گا۔'
                    : 'Your Rs. 5,000 Join Agency request has been sent to Admin for verification. Immediately after Admin approves, your dashboard card will automatically change to "My Agency".'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onRefreshBalance();
                loadAgencyData(true);
              }}
              disabled={isRefreshingBalance || loadingData}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-[#051a10] px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-[#0f3422] cursor-pointer disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshingBalance || loadingData ? 'animate-spin' : ''}`}
              />
              <span>{isUr ? 'اسٹیٹس چیک کریں' : 'Check Approval Status'}</span>
            </button>
          </div>

          {pendingRequest && (
            <div className="rounded-2xl border border-white/10 bg-[#051a10]/75 p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <span className="text-[#f4efe6]/55">{isUr ? 'درخواست آئی ڈی: ' : 'Request ID: '}</span>
                <span className="font-mono font-bold text-[#f3df88]">{pendingRequest.id}</span>
              </div>
              <div>
                <span className="text-[#f4efe6]/55">{isUr ? 'فیس: ' : 'Fee: '}</span>
                <span className="font-mono font-black text-emerald-300">
                  Rs. {Number(pendingRequest.feeAmountPkr || 5000).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-[#f4efe6]/55">{isUr ? 'ادائیگی کا طریقہ: ' : 'Payment Method: '}</span>
                <span className="font-bold text-[#f4efe6]">
                  {pendingRequest.paymentMethod === 'main_wallet'
                    ? isUr
                      ? 'مین والٹ بیلنس (5,000 روپے منہا)'
                      : 'Main Wallet Balance (Rs. 5,000 Deducted)'
                    : isUr
                    ? 'جاز کیش مرچنٹ'
                    : 'JazzCash Merchant'}
                </span>
              </div>
              <div>
                <span className="text-[#f4efe6]/55">{isUr ? 'جمع کروایا گیا: ' : 'Submitted: '}</span>
                <span className="text-[#f4efe6]">
                  {new Date(pendingRequest.submittedAt).toLocaleString()}
                </span>
              </div>
              {pendingRequest.tid && (
                <div className="sm:col-span-2">
                  <span className="text-[#f4efe6]/55">TID / Ref: </span>
                  <span className="font-mono font-bold text-emerald-300">{pendingRequest.tid}</span>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <form
          onSubmit={handleSubmitAgencyRequest}
          data-testid="join-agency-payment-form"
          className="rounded-3xl border border-[#d4af37]/40 bg-[#0a2618] p-5 sm:p-6 shadow-2xl space-y-5"
        >
          <div>
            <h3 className="text-lg font-black text-[#f3df88] font-serif">
              {isUr
                ? '5,000 روپے ایجنسی فیس ادائیگی کا طریقہ منتخب کریں'
                : 'Choose Payment Option for Rs. 5,000 Agency Fee'}
            </h3>
            <p className="text-xs text-[#f4efe6]/70 mt-0.5">
              {isUr
                ? 'آپ اپنے مین والٹ بیلنس یا "مرغیاں خریدیں" والے جاز کیش مرچنٹ اکاؤنٹ کے ذریعے ادائیگی کر سکتے ہیں۔'
                : 'Pay directly from your Main Wallet balance or via the official JazzCash Merchant account configured in Buy Hens.'}
            </p>
          </div>

          {/* Two Payment Option Selector Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              data-testid="agency-pay-option-wallet"
              onClick={() => {
                setSelectedPaymentMethod('main_wallet');
                setErrorMsg(null);
              }}
              className={`rounded-2xl border-2 p-4 text-left transition-all cursor-pointer ${
                selectedPaymentMethod === 'main_wallet'
                  ? 'border-[#d4af37] bg-[#123824] shadow-lg shadow-[#d4af37]/20'
                  : 'border-white/15 bg-[#051a10]/70 hover:border-[#d4af37]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d4af37]/20 text-[#f3df88]">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-black text-[#f3df88]">
                      {isUr ? 'مین والٹ بیلنس سے ادائیگی' : 'Pay from Main Wallet'}
                    </div>
                    <div className="text-[11px] text-[#f4efe6]/70">
                      {isUr ? 'فوری محفوظ کٹوتی • کوئی رسید درکار نہیں' : 'Instant safe deduction • No slip needed'}
                    </div>
                  </div>
                </div>
                {selectedPaymentMethod === 'main_wallet' && (
                  <CheckCircle2 className="h-5 w-5 text-[#d4af37] shrink-0" />
                )}
              </div>
            </button>

            <button
              type="button"
              data-testid="agency-pay-option-jazzcash"
              onClick={() => {
                setSelectedPaymentMethod('jazzcash_merchant');
                setErrorMsg(null);
              }}
              className={`rounded-2xl border-2 p-4 text-left transition-all cursor-pointer ${
                selectedPaymentMethod === 'jazzcash_merchant'
                  ? 'border-[#d4af37] bg-[#123824] shadow-lg shadow-[#d4af37]/20'
                  : 'border-white/15 bg-[#051a10]/70 hover:border-[#d4af37]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d4af37]/20 text-[#f3df88]">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-black text-[#f3df88]">
                      {isUr ? 'جاز کیش مرچنٹ (Buy Hens اکاؤنٹ)' : 'JazzCash Merchant'}
                    </div>
                    <div className="text-[11px] text-[#f4efe6]/70">
                      {isUr ? 'TID اور ادائیگی اسکرین شاٹ کے ساتھ' : 'Same Buy Hens merchant account + TID & slip'}
                    </div>
                  </div>
                </div>
                {selectedPaymentMethod === 'jazzcash_merchant' && (
                  <CheckCircle2 className="h-5 w-5 text-[#d4af37] shrink-0" />
                )}
              </div>
            </button>
          </div>

          {/* Option A: Main Wallet Details */}
          {selectedPaymentMethod === 'main_wallet' && (
            <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/85 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase text-[#f4efe6]/60">
                    {isUr ? 'آپ کا موجودہ لائیو مین والٹ بیلنس' : 'Your Live Main Wallet Balance'}
                  </div>
                  <div className="mt-1 text-2xl font-black font-mono text-[#f3df88]">
                    {
                      formatWalletBalanceDisplay({
                        balance: user.walletBalance,
                        syncStatus: walletSyncStatus,
                        lang,
                      }).text
                    }
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onRefreshBalance}
                  disabled={isRefreshingBalance}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#0a2618] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:bg-[#0f3422] cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingBalance ? 'animate-spin' : ''}`} />
                  <span>{isUr ? 'بیلنس ریفریش' : 'Refresh Balance'}</span>
                </button>
              </div>

              {walletSyncStatus === 'synced' && !canPayFromMainWallet ? (
                <div className="rounded-xl border border-rose-500/45 bg-rose-950/60 p-3 text-xs text-rose-100 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                  <div>
                    {isUr
                      ? `مین والٹ میں کم از کم Rs. 5,000 بیلنس درکار ہے (آپ کا موجودہ بیلنس: Rs. ${Math.max(0, liveMainWallet).toLocaleString()})۔ آپ جاز کیش مرچنٹ کے ذریعے ادائیگی منتخب کر سکتے ہیں۔`
                      : `You need at least Rs. 5,000 in your Main Wallet (available: Rs. ${Math.max(0, liveMainWallet).toLocaleString()}). Balance can never go negative — switch to JazzCash Merchant above to pay directly.`}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/45 p-3 text-xs text-emerald-100 flex items-start gap-2">
                  <Info className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                  <span>
                    {isUr
                      ? 'درخواست جمع کروانے پر آپ کے مین والٹ سے 5,000 روپے محفوظ طریقے سے منہا ہوں گے۔ اگر ایڈمن درخواست مسترد کرے تو 5,000 روپے خودکار طور پر آپ کے مین والٹ میں واپس آ جائیں گے۔'
                      : 'Submitting deducts Rs. 5,000 safely from your Main Wallet and sends your Agency Request to Admin. If rejected, Rs. 5,000 is automatically refunded back to your Main Wallet.'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Option B: JazzCash Merchant Details (Same Buy Hens Account) */}
          {selectedPaymentMethod === 'jazzcash_merchant' && (
            <div className="space-y-4">
              {jazzCashMethods.length === 0 ? (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-950/60 p-4 text-xs text-amber-100">
                  {isUr
                    ? 'ابھی کوئی فعال جاز کیش مرچنٹ اکاؤنٹ کنفیگر نہیں ہے۔ براہ کرم ایڈمن سے رابطہ کریں۔'
                    : 'No active JazzCash Merchant account is currently configured in Buy Hens settings. Please contact Admin.'}
                </div>
              ) : (
                <>
                  {jazzCashMethods.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {jazzCashMethods.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setSelectedAccountId(acc.id)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                            selectedAccount?.id === acc.id
                              ? 'border-[#d4af37] bg-[#d4af37] text-[#051a10]'
                              : 'border-[#d4af37]/35 bg-[#051a10] text-[#f3df88]'
                          }`}
                        >
                          {acc.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedAccount && (
                    <div className="rounded-2xl border border-[#d4af37]/40 bg-[#051a10]/90 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <PaymentLogo method={selectedAccount.type} size="md" />
                          <div>
                            <div className="text-xs font-black uppercase text-[#d4af37]">
                              {selectedAccount.bankName || selectedAccount.type.toUpperCase()}
                            </div>
                            <div className="text-sm font-black text-[#f4efe6]">
                              {selectedAccount.accountTitle || selectedAccount.title}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="rounded-xl border border-[#d4af37]/45 bg-[#0a2618] px-3 py-1.5 font-mono text-sm font-black text-[#f3df88]">
                            {selectedAccount.accountNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy('merchantNum', selectedAccount.accountNumber)}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#d4af37] px-2.5 py-1.5 text-xs font-black text-[#051a10] hover:brightness-105 cursor-pointer"
                          >
                            {copiedField === 'merchantNum' ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{copiedField === 'merchantNum' ? (isUr ? 'کاپی' : 'Copied') : isUr ? 'کاپی' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>

                      {selectedAccount.qrCodeUrl && (
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#d4af37]/25 bg-white p-3 max-w-[200px] mx-auto">
                          <img
                            src={selectedAccount.qrCodeUrl}
                            alt="Merchant QR Code"
                            className="h-40 w-40 object-contain"
                          />
                          <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#051a10]">
                            <QrCode className="h-3 w-3" />
                            {isUr ? 'Rs. 5,000 اسکین کر کے بھیجیں' : 'Scan to pay Rs. 5,000'}
                          </span>
                        </div>
                      )}

                      {(selectedAccount.instructions || selectedAccount.instructionsUr) && (
                        <p className="text-xs text-[#f4efe6]/75 leading-relaxed border-t border-white/10 pt-2">
                          {isUr
                            ? selectedAccount.instructionsUr || selectedAccount.instructions
                            : selectedAccount.instructions || selectedAccount.instructionsUr}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Sender & TID Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#f3df88] mb-1">
                        {isUr ? 'بھیجنے والے کا نام' : 'Sender Account Name'}
                      </label>
                      <input
                        type="text"
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        placeholder={isUr ? 'مثال: احمد خان' : 'e.g. Ahmed Khan'}
                        className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] px-3.5 py-2.5 text-sm text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#f3df88] mb-1">
                        {isUr ? 'بھیجنے والا موبائل نمبر' : 'Sender Mobile Number'}
                      </label>
                      <input
                        type="text"
                        value={senderNumber}
                        onChange={(e) => setSenderNumber(e.target.value)}
                        placeholder="03XX-XXXXXXX"
                        className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] px-3.5 py-2.5 text-sm font-mono text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#f3df88] mb-1">
                      {isUr
                        ? 'جاز کیش ٹرانزیکشن آئی ڈی (TID / Reference) *'
                        : 'JazzCash Transaction ID (TID / Reference) *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={tid}
                      onChange={(e) => setTid(e.target.value)}
                      placeholder={isUr ? 'رسید سے TID درج کریں' : 'Enter TID from payment receipt'}
                      className="w-full rounded-xl border border-[#d4af37]/45 bg-[#051a10] px-3.5 py-2.5 text-sm font-mono font-bold text-[#f3df88] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>

                  {/* Payment Proof Slip Upload */}
                  <div>
                    <label className="block text-xs font-bold text-[#f3df88] mb-1.5">
                      {isUr
                        ? '5,000 روپے ادائیگی کی رسید / اسکرین شاٹ اپ لوڈ کریں *'
                        : 'Upload Rs. 5,000 Payment Proof Screenshot *'}
                    </label>
                    {!proofSlipPreview ? (
                      <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#d4af37]/45 bg-[#051a10]/70 p-6 text-center hover:border-[#d4af37] hover:bg-[#082014] transition-all cursor-pointer">
                        {compressingSlip ? (
                          <Loader2 className="h-7 w-7 text-[#d4af37] animate-spin" />
                        ) : (
                          <Upload className="h-7 w-7 text-[#d4af37]" />
                        )}
                        <div className="text-xs font-bold text-[#f3df88]">
                          {compressingSlip
                            ? isUr
                              ? 'تصویر تیار ہو رہی ہے...'
                              : 'Optimizing screenshot...'
                            : isUr
                            ? 'اسکرین شاٹ منتخب کرنے کے لیے یہاں کلک کریں'
                            : 'Tap to upload JazzCash Rs. 5,000 screenshot'}
                        </div>
                        <div className="text-[11px] text-[#f4efe6]/55">
                          JPG, PNG, WebP (Auto-compressed)
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleSlipSelect}
                          className="hidden"
                        />
                      </label>
                    ) : (
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/45 bg-[#051a10] p-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={proofSlipPreview}
                            alt="Uploaded Payment Proof"
                            className="h-16 w-16 rounded-xl object-cover border border-[#d4af37]/40 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-black text-emerald-300 truncate">
                              {isUr ? 'رسید اپ لوڈ کے لیے تیار ہے ✓' : 'Proof screenshot ready ✓'}
                            </div>
                            <div className="text-[11px] text-[#f4efe6]/60 font-mono">
                              {formatSlipSize(proofSlipBytes)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setProofSlipFile(null);
                            setProofSlipPreview('');
                            setProofSlipBytes(0);
                          }}
                          className="rounded-xl border border-rose-500/40 bg-rose-950/60 p-2 text-rose-300 hover:bg-rose-900/70 cursor-pointer"
                          aria-label="Remove screenshot"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={
              isSubmitting ||
              compressingSlip ||
              (selectedPaymentMethod === 'main_wallet' && !canPayFromMainWallet) ||
              (selectedPaymentMethod === 'jazzcash_merchant' && jazzCashMethods.length === 0)
            }
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] px-6 py-3.5 text-sm font-black text-[#051a10] shadow-xl shadow-[#d4af37]/30 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Crown className="h-4 w-4" />
            )}
            <span>
              {isSubmitting
                ? isUr
                  ? 'درخواست جمع ہو رہی ہے...'
                  : 'Submitting Agency Request...'
                : selectedPaymentMethod === 'main_wallet'
                ? isUr
                  ? 'مین والٹ سے Rs. 5,000 ادا کریں اور درخواست جمع کروائیں'
                  : 'Pay Rs. 5,000 from Main Wallet & Submit Request'
                : isUr
                ? 'Rs. 5,000 جاز کیش درخواست جمع کروائیں'
                : 'Submit Rs. 5,000 JazzCash Agency Request'}
            </span>
            {!isSubmitting && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      )}

      {/* Past Agency Requests History (if any) */}
      {userRequests.length > 0 && (
        <div className="rounded-3xl border border-[#d4af37]/25 bg-[#0a2618]/85 p-4 sm:p-5 space-y-3">
          <div className="text-xs font-black uppercase tracking-wider text-[#f3df88]">
            {isUr ? 'آپ کی ایجنسی درخواستوں کی تاریخ' : 'Your Agency Request History'}
          </div>
          <div className="space-y-2">
            {userRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#051a10]/70 px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                      req.status === 'approved'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : req.status === 'pending'
                        ? 'bg-amber-400/20 text-amber-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {req.status === 'approved' && <CheckCircle2 className="h-3 w-3" />}
                    {req.status === 'pending' && <Clock className="h-3 w-3" />}
                    {req.status === 'rejected' && <XCircle className="h-3 w-3" />}
                    {req.status}
                  </span>
                  <span className="font-mono font-bold text-[#f3df88]">
                    Rs. {Number(req.feeAmountPkr || 5000).toLocaleString()}
                  </span>
                  <span className="text-[#f4efe6]/70">
                    {req.paymentMethod === 'main_wallet'
                      ? isUr
                        ? 'مین والٹ'
                        : 'Main Wallet'
                      : `JazzCash (${req.tid || '—'})`}
                  </span>
                </div>
                <div className="text-[11px] text-[#f4efe6]/55">
                  {new Date(req.submittedAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
