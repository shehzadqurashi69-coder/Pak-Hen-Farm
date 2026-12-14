import React, { useState, useEffect } from 'react';
import { UserAccount, WithdrawalRequest, CapitalExitRequest } from '../types/farm';
import {
  validateWithdrawal,
  validateWithdrawalRecipient,
  calculateVerifiedAvailableBalance,
  EGG_PRICE_PKR,
  MIN_WITHDRAWAL_PKR,
  MAX_WITHDRAWAL_PKR,
  MIN_WITHDRAWAL_EGGS,
  MAX_WITHDRAWAL_EGGS,
  isUserLocked,
} from '../utils/farmRules';
import {
  calculateUserActivePrincipalCapital,
  calculateCapitalExitNoticeSchedule,
  validateCapitalExitRequest,
  calculateCapitalExitSettlement,
  MIN_CAPITAL_EXIT_PKR,
} from '../utils/mudarabahRules';
import {
  apiCreateWithdrawal,
  apiGetUserWithdrawals,
  apiGetUserById,
  apiGetUserCapitalExits,
  apiRequestCapitalExit,
  apiCancelCapitalExit,
  getFriendlyErrorMessage,
} from '../services/api';
import { setCurrentUser } from '../services/storage';
import { WalletSyncStatus, formatWalletBalanceDisplay } from '../utils/liveBalance';
import { PaymentLogo } from './PaymentLogos';
import { useActionLock } from '../utils/actionLock';
import { t } from '../utils/translations';
import {
  Wallet,
  ArrowDownRight,
  Clock,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  Loader2,
  RefreshCw,
  Lock,
  CalendarClock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

interface WithdrawViewProps {
  user: UserAccount;
  onWithdrawalRequested: (req: WithdrawalRequest, updatedUser: UserAccount) => void;
  lang: 'en' | 'ur';
  onUserUpdated?: (updatedUser: UserAccount) => void;
  walletSyncStatus?: WalletSyncStatus;
  isRefreshingBalance?: boolean;
  walletSyncError?: string | null;
  onRefreshBalance?: () => Promise<void>;
}

export const WithdrawView: React.FC<WithdrawViewProps> = ({
  user,
  onWithdrawalRequested,
  lang,
  onUserUpdated,
  walletSyncStatus = 'synced',
  isRefreshingBalance = false,
  walletSyncError = null,
  onRefreshBalance,
}) => {
  const strings = t[lang];
  const isUr = lang === 'ur';

  const lockedAccountNumber = (user.lockedPayoutAccountNumber || '').trim();
  const isPersonalAccountLocked = lockedAccountNumber.length > 0;
  const initialAccountNum =
    lockedAccountNumber || user.paymentAccountNumber || user.easypaisaNumber || '';
  const storedAccountTitle = (
    user.lockedPayoutAccountTitle ||
    user.paymentAccountTitle ||
    user.easypaisaTitle ||
    ''
  ).trim();
  const safeInitialTitle =
    storedAccountTitle &&
    !/^\+?[\d\s\-()]{5,}$/.test(storedAccountTitle) &&
    storedAccountTitle !== initialAccountNum.trim() &&
    storedAccountTitle !== (user.phone || '').trim()
      ? storedAccountTitle
      : '';

  // Live Authoritative Wallet Balance Synced directly with Firestore
  const [liveBalance, setLiveBalance] = useState<number>(Number(user.walletBalance) || 0);
  const [amountStr, setAmountStr] = useState('');
  const [selectedGateway, setSelectedGateway] = useState<string>(
    (user.lockedPayoutGateway || user.paymentGateway || 'easypaisa').toLowerCase()
  );
  const [accountNumber, setAccountNumber] = useState(initialAccountNum);
  const [accountTitle, setAccountTitle] = useState(safeInitialTitle);
  const [bankName, setBankName] = useState(
    user.lockedPayoutBankName || user.paymentBankName || ''
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [userWithdrawals, setUserWithdrawals] = useState<WithdrawalRequest[]>([]);
  const { isSubmitting, runLocked: runWithdrawLocked } = useActionLock();
  const [isRefreshing, setIsRefreshing] = useState(false);

  // 2-Month Capital Exit Notice State
  const [capitalExits, setCapitalExits] = useState<CapitalExitRequest[]>([]);
  const [exitAmountStr, setExitAmountStr] = useState('');
  const [exitNote, setExitNote] = useState('');
  const [exitError, setExitError] = useState('');
  const [exitSuccess, setExitSuccess] = useState('');
  const { isSubmitting: isSubmittingExit, runLocked: runExitLocked } = useActionLock();
  const [cancellingExitId, setCancellingExitId] = useState<string | null>(null);

  const activePrincipalCapitalPkr = calculateUserActivePrincipalCapital(user, new Date());
  const exitEligibilityPreview = validateCapitalExitRequest({
    requestedCapitalPkr: Number(exitAmountStr) || MIN_CAPITAL_EXIT_PKR,
    activePrincipalCapitalPkr,
    existingExitRequests: capitalExits,
  });

  const {
    availableBalance: verifiedAvailableBalance,
    pendingTotal: pendingWithdrawalsTotal,
  } = calculateVerifiedAvailableBalance(liveBalance, userWithdrawals);

  // Dynamic labels and placeholders for payout gateways
  const getGatewayConfig = (gw: string) => {
    switch (gw) {
      case 'jazzcash':
        return {
          name: 'JazzCash',
          titleLabel: isUr ? 'جاز کیش اکاؤنٹ ٹائٹل (وصول کنندہ کا نام) *' : 'JazzCash Account Title (Receiver Name) *',
          titlePlaceholder: isUr ? 'مثلاً محمد علی' : 'e.g. Muhammad Ali',
          numberLabel: isUr ? 'جاز کیش موبائل اکاؤنٹ نمبر *' : 'JazzCash Mobile Account Number *',
          numberPlaceholder: '03XXXXXXXXX',
        };
      case 'sadapay':
        return {
          name: 'SadaPay',
          titleLabel: isUr ? 'سادہ پے اکاؤنٹ ٹائٹل *' : 'SadaPay Account Title *',
          titlePlaceholder: isUr ? 'مثلاً محمد علی' : 'e.g. Muhammad Ali',
          numberLabel: isUr ? 'سادہ پے موبائل / آئی بین نمبر *' : 'SadaPay Mobile / IBAN Number *',
          numberPlaceholder: '03XXXXXXXXX or PK00SADA...',
        };
      case 'upaisa':
        return {
          name: 'UPaisa',
          titleLabel: isUr ? 'یوپیسہ اکاؤنٹ ٹائٹل *' : 'UPaisa Account Title *',
          titlePlaceholder: isUr ? 'مثلاً محمد علی' : 'e.g. Muhammad Ali',
          numberLabel: isUr ? 'یوپیسہ موبائل اکاؤنٹ نمبر *' : 'UPaisa Mobile Account Number *',
          numberPlaceholder: '03XXXXXXXXX',
        };
      case 'bank':
        return {
          name: isUr ? 'بینک / راست' : 'Bank / Raast',
          titleLabel: isUr ? 'بینک اکاؤنٹ ٹائٹل (اکاؤنٹ ہولڈر کا نام) *' : 'Bank Account Title (Account Holder Name) *',
          titlePlaceholder: isUr ? 'مثلاً محمد علی' : 'e.g. Muhammad Ali',
          numberLabel: isUr ? 'بینک اکاؤنٹ نمبر / 24 ہندسوں کا IBAN / راست آئی ڈی *' : 'Bank Account Number / 24-Digit IBAN / Raast ID *',
          numberPlaceholder: 'PK00MEZN00... or Raast ID',
        };
      case 'easypaisa':
      default:
        return {
          name: 'Easypaisa',
          titleLabel: isUr ? 'ایزی پیسہ اکاؤنٹ ٹائٹل (وصول کنندہ کا نام) *' : 'Easypaisa Account Title (Receiver Name) *',
          titlePlaceholder: isUr ? 'مثلاً محمد علی' : 'e.g. Muhammad Ali',
          numberLabel: isUr ? 'ایزی پیسہ موبائل اکاؤنٹ نمبر *' : 'Easypaisa Mobile Account Number *',
          numberPlaceholder: '03XXXXXXXXX',
        };
    }
  };

  const currentGwConfig = getGatewayConfig(selectedGateway);

  const parsedAmount = parseFloat(amountStr) || 0;
  const eggsEquiv = Math.floor(parsedAmount / EGG_PRICE_PKR);

  // Keep balance & locked personal account synced with App.tsx's single authoritative user listener
  useEffect(() => {
    setLiveBalance(Number(user.walletBalance) || 0);
  }, [user.walletBalance]);

  useEffect(() => {
    if (user.lockedPayoutAccountNumber) {
      setAccountNumber(user.lockedPayoutAccountNumber);
      if (user.lockedPayoutGateway) {
        setSelectedGateway(user.lockedPayoutGateway.toLowerCase());
      }
      if (user.lockedPayoutBankName) {
        setBankName(user.lockedPayoutBankName);
      }
    }
  }, [user.lockedPayoutAccountNumber, user.lockedPayoutGateway, user.lockedPayoutBankName]);

  const loadWithdrawals = async (forceRefresh: boolean = false) => {
    if (forceRefresh && isRefreshing) return;
    if (forceRefresh) setIsRefreshing(true);
    try {
      const [wRes, eRes, uRes] = await Promise.allSettled([
        apiGetUserWithdrawals(user.id, forceRefresh),
        apiGetUserCapitalExits(user.id, forceRefresh),
        apiGetUserById(user.id, true),
      ]);
      if (wRes.status === 'fulfilled') {
        setUserWithdrawals(wRes.value);
      } else if (forceRefresh) {
        setErrorMsg(getFriendlyErrorMessage(wRes.reason, lang));
      }
      if (eRes.status === 'fulfilled') {
        setCapitalExits(eRes.value);
      }
      if (uRes.status === 'fulfilled' && uRes.value) {
        setLiveBalance(Number(uRes.value.walletBalance) || 0);
        setCurrentUser(uRes.value);
        if (onUserUpdated) {
          onUserUpdated(uRes.value);
        }
      }
    } finally {
      if (forceRefresh) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadWithdrawals(false);
  }, [user.id]);

  const handleSubmitCapitalExit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runExitLocked(async () => {
      setExitError('');
      setExitSuccess('');

      if (isUserLocked(user)) {
        setExitError(
          isUr
            ? 'آپ کا اکاؤنٹ معطل ہے۔ سرمایہ واپسی کی درخواست بند ہے۔'
            : `Your account is ${user.status || 'suspended'}. Capital exit requests are locked.`
        );
        return;
      }

      const requestedCapitalPkr = Math.round(parseFloat(exitAmountStr) || 0);
      const validation = validateCapitalExitRequest({
        requestedCapitalPkr,
        activePrincipalCapitalPkr,
        existingExitRequests: capitalExits,
      });
      if (!validation.valid) {
        setExitError(isUr ? validation.errorUr || validation.error || '' : validation.error || '');
        return;
      }

      const cleanNum = (lockedAccountNumber || accountNumber).trim();
      const cleanTitle = accountTitle.trim();
      const recipientCheck = validateWithdrawalRecipient(cleanTitle, cleanNum, user.phone);
      if (!recipientCheck.valid) {
        setExitError(
          isUr ? recipientCheck.errorUr || recipientCheck.error || '' : recipientCheck.error || ''
        );
        return;
      }

      try {
        const res = await apiRequestCapitalExit(user, {
          requestedCapitalPkr,
          payoutGateway: currentGwConfig.name,
          payoutAccountNumber: cleanNum,
          payoutAccountTitle: cleanTitle,
          payoutBankName: bankName.trim() || undefined,
          userNote: exitNote.trim() || undefined,
        });

        setCapitalExits((prev) => [res.request, ...prev.filter((r) => r.id !== res.request.id)]);
        setCurrentUser(res.updatedUser);
        if (onUserUpdated) onUserUpdated(res.updatedUser);
        setExitAmountStr('');
        setExitNote('');
        setExitSuccess(
          isUr
            ? `2 ماہ کا سرمایہ واپسی نوٹس (${res.request.id}) کامیابی سے درج ہو گیا۔ تصفیہ کی تاریخ: ${new Date(res.request.noticeEndsAt).toLocaleDateString('ur-PK')}`
            : `2-month capital exit notice (${res.request.id}) submitted! Maturity date: ${new Date(res.request.noticeEndsAt).toLocaleDateString('en-US')}. Your capital remains subject to actual farm profit/loss until settlement.`
        );
      } catch (err: any) {
        setExitError(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const handleCancelCapitalExit = async (requestId: string) => {
    if (cancellingExitId) return;
    setCancellingExitId(requestId);
    setExitError('');
    try {
      await apiCancelCapitalExit(user, requestId, 'Cancelled by investor before settlement');
      setCapitalExits((prev) =>
        prev.map((item) => (item.id === requestId ? { ...item, status: 'cancelled' } : item))
      );
    } catch (err: any) {
      setExitError(getFriendlyErrorMessage(err, lang));
    } finally {
      setCancellingExitId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    await runWithdrawLocked(async () => {
      setErrorMsg('');
      setSuccessMsg('');

      if (walletSyncStatus !== 'synced') {
        setErrorMsg(
          isUr
            ? 'آپ کا لائیو والٹ بیلنس ابھی لوڈ ہو رہا ہے۔ براہ کرم چند سیکنڈ انتظار کریں یا بیلنس ریفریش کریں۔'
            : 'Your live wallet balance is still syncing. Please wait a moment or tap Refresh Balance before submitting.'
        );
        return;
      }

      if (isUserLocked(user)) {
        setErrorMsg(
          `Your account is ${user.status || 'suspended'}. Withdrawals are strictly locked. Please contact Admin.`
        );
        return;
      }

      try {
        // Client-side pre-check using genuine verified available balance; server-side runTransaction verifies authoritatively
        const currentAuthoritativeBalance = verifiedAvailableBalance;

        const validation = validateWithdrawal(parsedAmount, currentAuthoritativeBalance);
        if (!validation.isValid) {
          setErrorMsg(
            (isUr ? validation.errorUrdu || validation.error || '' : validation.error || '') +
              ` (${isUr ? 'دستیاب بیلنس' : 'Verified Available'}: Rs. ${currentAuthoritativeBalance.toLocaleString()})`
          );
          return;
        }

        const cleanNum = accountNumber.trim();
        const cleanTitle = accountTitle.trim();

        const recipientCheck = validateWithdrawalRecipient(cleanTitle, cleanNum, user.phone);
        if (!recipientCheck.valid) {
          setErrorMsg(
            isUr ? recipientCheck.errorUr || recipientCheck.error || '' : recipientCheck.error || ''
          );
          return;
        }

        const res = await apiCreateWithdrawal(user, {
          amount: parsedAmount,
          easypaisaNumber: cleanNum,
          easypaisaTitle: `${cleanTitle} (${currentGwConfig.name}${bankName ? ` - ${bankName.trim()}` : ''})`,
        });

        setLiveBalance(res.updatedUser.walletBalance);
        setUserWithdrawals((prev) => [res.withdrawal, ...prev.filter((w) => w.id !== res.withdrawal.id)]);
        setSuccessMsg(strings.withdrawSubmittedSuccess);
        onWithdrawalRequested(res.withdrawal, res.updatedUser);
        setAmountStr('');

        setTimeout(() => {
          setSuccessMsg('');
        }, 5000);
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Title */}
      <div className="space-y-1 text-center sm:text-left">
        <h2 className="text-2xl sm:text-3xl font-black text-[#d4af37] font-serif">
          {strings.withdrawTitle}
        </h2>
        <p className="text-xs sm:text-sm text-[#f4efe6]/70">
          {strings.withdrawSubtitle}
        </p>
      </div>

      {/* Balance & Rules Card */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Current Available Balance - Dynamic Real-Time */}
        {(() => {
          const display = formatWalletBalanceDisplay({
            balance: liveBalance < 0 ? liveBalance : verifiedAvailableBalance,
            syncStatus: walletSyncStatus,
            lang,
          });
          const refreshingNow = isRefreshing || isRefreshingBalance || display.isSyncing;
          const handleSyncTap = async () => {
            if (onRefreshBalance) {
              await Promise.allSettled([onRefreshBalance(), loadWithdrawals(true)]);
            } else {
              await loadWithdrawals(true);
            }
          };

          return (
            <div className="rounded-3xl border-2 border-[#d4af37]/50 bg-gradient-to-br from-[#0a2618] via-[#0d3420] to-[#051a10] p-5 sm:p-6 shadow-xl">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
                    <Wallet className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#f3df88]/80 block">
                      {strings.walletBalance} ({isUr ? 'لائیو تصدیق شدہ' : 'Live Synced'})
                    </span>
                    {display.isSyncing ? (
                      <div className="space-y-1 pt-1" aria-live="polite" aria-busy="true">
                        <div className="h-7 w-32 rounded-xl bg-[#d4af37]/20 animate-pulse" />
                        <span className="text-xs font-bold text-[#f3df88] inline-flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          <span>{display.text}</span>
                        </span>
                      </div>
                    ) : display.isError ? (
                      <span className="text-lg font-black text-rose-300 block pt-0.5">
                        {display.text}
                      </span>
                    ) : (
                      <span
                        className={`text-2xl sm:text-3xl font-black font-mono ${
                          display.isNegative ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {display.text}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSyncTap}
                  disabled={refreshingNow}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-2.5 py-1.5 text-[11px] font-bold text-[#f3df88] hover:border-[#d4af37] active:scale-95 transition-all cursor-pointer disabled:opacity-60 shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${refreshingNow ? 'animate-spin' : ''}`} />
                  <span>
                    {refreshingNow
                      ? isUr
                        ? 'لوڈ...'
                        : 'Syncing...'
                      : isUr
                      ? 'بیلنس ریفریش'
                      : 'Refresh Balance'}
                  </span>
                </button>
              </div>

              {display.isError ? (
                <p className="text-[11px] text-rose-300 font-semibold">
                  {walletSyncError ||
                    (isUr
                      ? 'سست انٹرنیٹ کے باعث بیلنس لوڈ نہیں ہو سکا۔ براہ کرم بیلنس ریفریش دبائیں۔'
                      : 'Could not sync balance on slow network. Tap Refresh Balance to retry.')}
                </p>
              ) : display.isSyncing ? (
                <p className="text-[11px] text-[#f4efe6]/65">
                  {isUr
                    ? 'سرور سے آپ کا حقیقی والٹ بیلنس تصدیق ہو رہا ہے...'
                    : 'Verifying your exact live wallet balance with the farm server...'}
                </p>
              ) : display.isNegative ? (
                <p className="text-[11px] text-rose-300 font-semibold">
                  {isUr
                    ? `مضاربہ نقصان کٹوتی کے باعث منفی والٹ بیلنس • قابلِ نکلوائی رقم: Rs. 0 (آئندہ فارم منافع پہلے اس کی تلافی کرے گا)`
                    : `Negative balance from Mudarabah loss deduction • Withdrawable: Rs. 0 (future farm profits offset this first)`}
                </p>
              ) : (
                <p className="text-[11px] text-[#f4efe6]/60">
                  {isUr
                    ? 'حقیقی فارم کارکردگی پر مبنی تصدیق شدہ 50/50 مضاربہ بیلنس (کوئی مقررہ ریٹ گارنٹی نہیں)'
                    : 'Verified Mudarabah balance based on actual farm performance (no fixed return guarantee)'}
                </p>
              )}
              {!display.isSyncing && !display.isError && pendingWithdrawalsTotal > 0 && (
                <p className="text-[11px] text-amber-300/90 mt-1 font-mono">
                  {isUr
                    ? `زیرِ التواء درخواستیں: Rs. ${pendingWithdrawalsTotal.toLocaleString()}`
                    : `Pending Requests: Rs. ${pendingWithdrawalsTotal.toLocaleString()}`}
                </p>
              )}
            </div>
          );
        })()}

        {/* Strict Limits Rules Box */}
        <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/70 p-5 shadow-xl flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1 text-xs">
            <h4 className="font-bold text-[#f3df88]">
              {isUr ? 'لازمی نکلوائی حدود' : 'Strict Withdrawal Limits'}
            </h4>
            <p className="text-[#f4efe6]/80 leading-relaxed">
              {isUr
                ? `کم از کم: ${MIN_WITHDRAWAL_EGGS} انڈے (Rs. ${MIN_WITHDRAWAL_PKR})`
                : `Minimum: ${MIN_WITHDRAWAL_EGGS} Eggs (Rs. ${MIN_WITHDRAWAL_PKR})`}
              <br />
              {isUr
                ? `زیادہ سے زیادہ: ${MAX_WITHDRAWAL_EGGS} انڈے (Rs. ${MAX_WITHDRAWAL_PKR.toLocaleString()})`
                : `Maximum: ${MAX_WITHDRAWAL_EGGS} Eggs (Rs. ${MAX_WITHDRAWAL_PKR.toLocaleString()})`}
            </p>
          </div>
        </div>
      </div>

      {/* Withdrawal Form Card */}
      <div className="rounded-3xl border border-[#d4af37]/40 bg-[#0a2618]/95 p-6 sm:p-7 shadow-2xl backdrop-blur-md">
        {isUserLocked(user) && (
          <div className="mb-5 rounded-2xl border border-rose-500/50 bg-rose-950/80 p-4 text-center text-xs text-rose-200 shadow-lg">
            <span className="font-bold block text-rose-300 mb-1">
              {strings.accountLockedBanner.replace(
                '{status}',
                strings[`status${(user.status || 'suspended').charAt(0).toUpperCase() + (user.status || 'suspended').slice(1)}` as keyof typeof strings] || user.status || 'Suspended'
              )}
            </span>
            <p className="text-[11px] text-rose-200/70">
              {isUr
                ? 'اکاؤنٹ معطل یا بند ہونے کے باعث رقم نکالنے کی تمام سہولیات بند کر دی گئی ہیں۔'
                : 'All payout requests are locked while this account is under administrative review.'}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 max-w-xl mx-auto">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-rose-950/70 p-3.5 text-xs text-rose-200 animate-in fade-in">
              <AlertCircle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/70 p-3.5 text-xs text-emerald-200 animate-in fade-in">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* One User = One Personal Bank/Wallet Account Policy Banner */}
          <div
            className={`rounded-2xl border p-3.5 text-xs flex items-start gap-2.5 ${
              isPersonalAccountLocked
                ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-100'
                : 'border-[#d4af37]/30 bg-[#051a10]/80 text-[#f4efe6]/85'
            }`}
          >
            <Lock className="h-4 w-4 shrink-0 text-[#d4af37] mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-[#f3df88]">
                {isUr
                  ? 'ایک صارف = ایک ذاتی بینک / والٹ اکاؤنٹ پالیسی'
                  : 'One User = One Personal Bank / Wallet Account Policy'}
              </div>
              <p className="text-[11px] leading-relaxed text-[#f4efe6]/75">
                {isPersonalAccountLocked
                  ? isUr
                    ? `آپ کا تصدیق شدہ ذاتی اکاؤنٹ (${lockedAccountNumber}) منسلک ہے۔ سیکیورٹی اور شرعی شفافیت کے تحت تمام رقوم صرف اسی اکاؤنٹ میں منتقل ہوں گی۔ تبدیلی کے لیے ایڈمن سے رابطہ کریں۔`
                    : `Verified personal account bound: ${lockedAccountNumber}. All profit payouts and capital exits are sent strictly to your bound personal account. Contact Farm Admin if you need an account change.`
                  : isUr
                  ? 'آپ کی پہلی تصدیق شدہ نکلوائی پر یہ ذاتی اکاؤنٹ آپ کے پروفائل سے منسلک ہو جائے گا۔ کوئی دوسرا صارف یہ اکاؤنٹ نمبر استعمال نہیں کر سکتا۔'
                  : 'Your first verified payout binds this personal account 1-to-1 with your profile. Shared or duplicate payout accounts across members are blocked.'}
              </p>
            </div>
          </div>

          {/* Module 4: Payment Gateway Selector with Official Brand Logos */}
          <div>
            <label className="block text-xs font-bold text-[#f3df88] mb-2">
              {isUr ? 'ادائیگی کا گیٹ وے منتخب کریں:' : 'Select Payout Method / Gateway:'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { id: 'easypaisa', label: 'Easypaisa' },
                { id: 'jazzcash', label: 'JazzCash' },
                { id: 'sadapay', label: 'SadaPay' },
                { id: 'upaisa', label: 'UPaisa' },
                { id: 'bank', label: 'Bank / Raast' },
              ].map((gw) => {
                const isSelected = selectedGateway === gw.id;
                return (
                  <button
                    key={gw.id}
                    type="button"
                    disabled={isPersonalAccountLocked}
                    onClick={() => !isPersonalAccountLocked && setSelectedGateway(gw.id)}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl p-2.5 border transition-all ${
                      isSelected
                        ? 'border-[#d4af37] bg-[#d4af37]/20 shadow-md shadow-[#d4af37]/20 scale-[1.02]'
                        : 'border-[#d4af37]/20 bg-[#051a10] hover:border-[#d4af37]/50'
                    } ${isPersonalAccountLocked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <PaymentLogo method={gw.id} size="sm" />
                    <span className="text-[10px] font-bold text-[#f4efe6]">{gw.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#f3df88] mb-1">
              {strings.withdrawAmountLabel} *
            </label>
            <div
              dir="ltr"
              className="flex items-center rounded-xl border border-[#d4af37]/40 bg-[#051a10] focus-within:border-[#d4af37] focus-within:ring-1 focus-within:ring-[#d4af37] overflow-hidden"
            >
              <input
                type="number"
                min={MIN_WITHDRAWAL_PKR}
                max={MAX_WITHDRAWAL_PKR}
                step="30"
                required
                disabled={isUserLocked(user)}
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder={strings.withdrawAmountPlaceholder}
                className="w-full min-w-0 bg-transparent py-3 pl-4 pr-3 font-mono text-base text-[#f4efe6] placeholder-[#f4efe6]/35 focus:outline-none disabled:opacity-50"
              />
              <span className="shrink-0 select-none border-l border-[#d4af37]/25 bg-[#0a2618]/90 px-3.5 py-3 text-xs font-black tracking-wider text-[#d4af37]">
                PKR
              </span>
            </div>

            <div className="mt-2 flex items-center justify-between text-xs text-[#f3df88]">
              <span>
                {parsedAmount > 0
                  ? strings.equivalentEggsNotice.replace('{eggs}', String(eggsEquiv))
                  : isUr
                  ? `دستیاب بیلنس: Rs. ${verifiedAvailableBalance.toLocaleString()}`
                  : `Available Balance: Rs. ${verifiedAvailableBalance.toLocaleString()}`}
              </span>
              {verifiedAvailableBalance >= MIN_WITHDRAWAL_PKR && !isUserLocked(user) && (
                <button
                  type="button"
                  onClick={() =>
                    setAmountStr(String(Math.min(verifiedAvailableBalance, MAX_WITHDRAWAL_PKR)))
                  }
                  className="text-[11px] underline text-[#f3df88] hover:text-white cursor-pointer font-bold"
                >
                  {isUr ? 'مکمل رقم درج کریں' : 'Max Available'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                {currentGwConfig.titleLabel}
              </label>
              <input
                type="text"
                required
                disabled={isUserLocked(user)}
                value={accountTitle}
                onChange={(e) => setAccountTitle(e.target.value)}
                placeholder={currentGwConfig.titlePlaceholder}
                className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] py-2.5 px-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none focus:ring-1 focus:ring-[#d4af37] disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                {currentGwConfig.numberLabel}
              </label>
              <input
                type="text"
                required
                readOnly={isPersonalAccountLocked}
                disabled={isUserLocked(user)}
                value={isPersonalAccountLocked ? lockedAccountNumber : accountNumber}
                onChange={(e) => !isPersonalAccountLocked && setAccountNumber(e.target.value)}
                placeholder={currentGwConfig.numberPlaceholder}
                className={`w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] py-2.5 px-3 font-mono text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none focus:ring-1 focus:ring-[#d4af37] disabled:opacity-50 ${
                  isPersonalAccountLocked ? 'opacity-80 cursor-not-allowed' : ''
                }`}
              />
            </div>
          </div>

          {selectedGateway === 'bank' && (
            <div>
              <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                {isUr ? 'بینک کا نام (اختیاری)' : 'Bank Name (e.g. Meezan Bank, HBL, Allied Bank)'}
              </label>
              <input
                type="text"
                disabled={isUserLocked(user)}
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g. Meezan Bank Ltd"
                className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] py-2.5 px-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none focus:ring-1 focus:ring-[#d4af37] disabled:opacity-50"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || isUserLocked(user) || verifiedAvailableBalance < MIN_WITHDRAWAL_PKR}
            className={`w-full mt-4 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] py-4 text-sm font-black text-[#051a10] shadow-xl shadow-[#d4af37]/30 transition-all ${
              isSubmitting || isUserLocked(user) || verifiedAvailableBalance < MIN_WITHDRAWAL_PKR
                ? 'opacity-40 cursor-not-allowed'
                : 'hover:brightness-105 active:scale-98 cursor-pointer'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin text-[#051a10]" />
                <span>{isUr ? 'درخواست جمع ہو رہی ہے...' : 'Verifying Balance & Submitting...'}</span>
              </>
            ) : (
              <>
                <ArrowDownRight className="h-5 w-5 text-[#051a10]" />
                <span>{strings.submitWithdrawalBtn}</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* 2-Month Principal / Capital Exit Notice (Shariah Mudarabah Option) */}
      <div className="rounded-3xl border border-[#d4af37]/40 bg-gradient-to-br from-[#0a2618] via-[#0b2b1b] to-[#051a10] p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/25 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
              <CalendarClock className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-[#f3df88]">
                {isUr
                  ? 'اصل سرمایہ واپسی (2 ماہ کا نوٹس پیریڈ)'
                  : 'Principal / Capital Exit Request (2-Month Notice)'}
              </h3>
              <p className="text-xs text-[#f4efe6]/70">
                {isUr
                  ? 'مضاربہ اصولوں کے تحت اصل سرمایہ نکلوانے کے لیے 2 ماہ کا پیشگی نوٹس لازمی ہے۔'
                  : 'Under 50/50 Shariah Mudarabah rules, principal capital exit requires a 2-month advance notice.'}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-xl border border-[#d4af37]/40 bg-[#051a10]/80 px-3 py-1.5 text-[11px] font-bold text-[#f3df88]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>{isUr ? 'شرعی مضاربہ 50/50' : '50/50 Mudarabah Policy'}</span>
          </span>
        </div>

        {/* Principal Capital Summary Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#f3df88]/80 block">
              {isUr ? 'فعال اصل سرمایہ' : 'Active Principal Capital'}
            </span>
            <span className="text-lg font-black font-mono text-[#f4efe6]">
              Rs. {activePrincipalCapitalPkr.toLocaleString()}
            </span>
            {(user.capitalLossAdjustmentsTotal || 0) > 0 && (
              <span className="block text-[10px] text-rose-300 mt-0.5">
                {isUr
                  ? `کل کاروباری نقصان کٹوتی: -Rs. ${(user.capitalLossAdjustmentsTotal || 0).toLocaleString()}`
                  : `Net Mudarabah Loss Adj: -Rs. ${(user.capitalLossAdjustmentsTotal || 0).toLocaleString()}`}
              </span>
            )}
          </div>

          <div className="rounded-2xl border border-emerald-500/30 bg-[#051a10]/80 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80 block">
              {isUr ? 'نوٹس کے لیے دستیاب سرمایہ' : 'Available for Exit Notice'}
            </span>
            <span className="text-lg font-black font-mono text-emerald-400">
              Rs. {exitEligibilityPreview.availableCapitalForExitPkr.toLocaleString()}
            </span>
            {exitEligibilityPreview.alreadyRequestedCapitalPkr > 0 && (
              <span className="block text-[10px] text-amber-300 mt-0.5">
                {isUr
                  ? `زیرِ نوٹس: Rs. ${exitEligibilityPreview.alreadyRequestedCapitalPkr.toLocaleString()}`
                  : `Under Active Notice: Rs. ${exitEligibilityPreview.alreadyRequestedCapitalPkr.toLocaleString()}`}
              </span>
            )}
          </div>

          <div className="rounded-2xl border border-amber-500/30 bg-[#051a10]/80 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300/80 block">
              {isUr ? 'لازمی نوٹس مدت' : 'Mandatory Notice Period'}
            </span>
            <span className="text-lg font-black font-mono text-amber-300">
              {isUr ? '2 ماہ' : '2 Calendar Months'}
            </span>
            <span className="block text-[10px] text-[#f4efe6]/60 mt-0.5">
              {isUr
                ? 'تصفیہ تک اصل نفع و نقصان لاگو رہے گا'
                : 'Subject to actual farm P&L until settlement'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/30 p-3.5 text-[11px] text-amber-100/90 leading-relaxed">
          {isUr
            ? 'اہم شرعی وضاحت: سرمایہ واپسی کی درخواست کے بعد 2 ماہ کی نوٹس مدت کے دوران آپ کا سرمایہ فارم میں فعال رہے گا اور حتمی تصفیہ تک حقیقی فارم کے نفع یا نقصان (50/50 مضاربہ) کے تابع رہے گا۔'
            : 'Mudarabah Settlement Rule: During the 2-month notice period, your capital remains active in farm operations and strictly subject to actual farm profit or loss until final settlement completes. Settlement is sent exclusively to your bound personal account.'}
        </div>

        <form onSubmit={handleSubmitCapitalExit} className="space-y-4 max-w-xl mx-auto">
          {exitError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-rose-950/70 p-3 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{exitError}</span>
            </div>
          )}
          {exitSuccess && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/70 p-3 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
              <span>{exitSuccess}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#f3df88] mb-1">
                {isUr ? 'واپسی سرمایہ رقم (PKR) *' : 'Principal Capital Exit Amount (PKR) *'}
              </label>
              <div
                dir="ltr"
                className="flex items-center rounded-xl border border-[#d4af37]/40 bg-[#051a10] focus-within:border-[#d4af37] overflow-hidden"
              >
                <input
                  type="number"
                  min={Math.min(
                    MIN_CAPITAL_EXIT_PKR,
                    Math.max(1, exitEligibilityPreview.availableCapitalForExitPkr)
                  )}
                  max={Math.max(1, exitEligibilityPreview.availableCapitalForExitPkr)}
                  step="100"
                  disabled={
                    isUserLocked(user) || exitEligibilityPreview.availableCapitalForExitPkr <= 0
                  }
                  value={exitAmountStr}
                  onChange={(e) => setExitAmountStr(e.target.value)}
                  placeholder={isUr ? 'مثلاً 4000' : 'e.g. 4000'}
                  className="w-full min-w-0 bg-transparent py-2.5 pl-3.5 pr-2 font-mono text-sm text-[#f4efe6] placeholder-[#f4efe6]/35 focus:outline-none disabled:opacity-50"
                />
                <span className="shrink-0 select-none border-l border-[#d4af37]/25 bg-[#0a2618]/90 px-3 py-2.5 text-[11px] font-black text-[#d4af37]">
                  PKR
                </span>
              </div>
              {exitEligibilityPreview.availableCapitalForExitPkr > 0 && !isUserLocked(user) && (
                <button
                  type="button"
                  onClick={() =>
                    setExitAmountStr(String(exitEligibilityPreview.availableCapitalForExitPkr))
                  }
                  className="mt-1 text-[11px] underline text-[#f3df88] hover:text-white cursor-pointer font-bold"
                >
                  {isUr ? 'مکمل فعال سرمایہ منتخب کریں' : 'Select Full Available Principal'}
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#f3df88] mb-1">
                {isUr ? 'وضاحتی نوٹ (اختیاری)' : 'Optional Exit Reason / Note'}
              </label>
              <input
                type="text"
                disabled={
                  isUserLocked(user) || exitEligibilityPreview.availableCapitalForExitPkr <= 0
                }
                value={exitNote}
                onChange={(e) => setExitNote(e.target.value)}
                placeholder={isUr ? 'مثلاً ذاتی ضرورت' : 'e.g. Personal family need'}
                className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] py-2.5 px-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={
              isSubmittingExit ||
              isUserLocked(user) ||
              exitEligibilityPreview.availableCapitalForExitPkr <= 0
            }
            className={`w-full flex items-center justify-center gap-2 rounded-2xl border border-[#d4af37]/60 bg-[#051a10] py-3.5 text-xs sm:text-sm font-black text-[#f3df88] shadow-lg transition-all ${
              isSubmittingExit ||
              isUserLocked(user) ||
              exitEligibilityPreview.availableCapitalForExitPkr <= 0
                ? 'opacity-40 cursor-not-allowed'
                : 'hover:bg-[#d4af37] hover:text-[#051a10] cursor-pointer'
            }`}
          >
            {isSubmittingExit ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isUr ? 'نوٹس درج ہو رہا ہے...' : 'Submitting 2-Month Notice...'}</span>
              </>
            ) : (
              <>
                <CalendarClock className="h-4 w-4" />
                <span>
                  {isUr
                    ? '2 ماہ کا سرمایہ واپسی نوٹس جمع کروائیں'
                    : 'Submit 2-Month Capital Exit Notice'}
                </span>
              </>
            )}
          </button>
        </form>

        {/* User Capital Exit Notice History */}
        {capitalExits.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-[#d4af37]/20">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#f3df88]">
              {isUr ? 'آپ کے سرمایہ واپسی نوٹس' : 'Your Capital Exit Notices'}
            </h4>
            {capitalExits.map((req) => {
              const schedule = calculateCapitalExitNoticeSchedule(req.requestedAt, new Date(), req.noticeMonths || 2);
              const settlementPreview = calculateCapitalExitSettlement(
                req.requestedCapitalPkr,
                req.cumulativePnLAdjustmentDuringNoticePkr
              );
              const isActiveNotice =
                req.status === 'notice_active' || req.status === 'ready_for_settlement';

              return (
                <div
                  key={req.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-3.5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-[#f3df88]">
                        Rs. {req.requestedCapitalPkr.toLocaleString()}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg border font-mono font-bold text-[10px] uppercase ${
                          req.status === 'settled'
                            ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                            : req.status === 'cancelled'
                            ? 'border-rose-500/40 bg-rose-500/20 text-rose-300'
                            : 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {req.status === 'notice_active' && schedule.isMaturedForSettlement
                          ? 'READY FOR SETTLEMENT'
                          : req.status.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] font-mono text-[#f4efe6]/50">{req.id}</span>
                    </div>
                    <div className="text-[11px] text-[#f4efe6]/70">
                      {isUr ? 'نوٹس اختتام:' : '2-Month Maturity:'}{' '}
                      <span className="font-semibold text-[#f3df88]">
                        {new Date(req.noticeEndsAt).toLocaleDateString(isUr ? 'ur-PK' : 'en-US')}
                      </span>
                      {isActiveNotice && (
                        <span>
                          {' '}
                          •{' '}
                          {schedule.isMaturedForSettlement
                            ? isUr
                              ? 'تصفیہ کے لیے تیار'
                              : 'Matured — Awaiting Admin Settlement'
                            : isUr
                            ? `${schedule.daysRemaining} دن باقی`
                            : `${schedule.daysRemaining} days remaining`}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#f4efe6]/60">
                      {isUr ? 'نوٹس دوران P&L ایڈجسٹمنٹ:' : 'P&L Adjustment During Notice:'}{' '}
                      <span
                        className={
                          settlementPreview.netPnLAdjustmentDuringNoticePkr < 0
                            ? 'text-rose-300 font-mono font-bold'
                            : 'text-emerald-300 font-mono font-bold'
                        }
                      >
                        {settlementPreview.netPnLAdjustmentDuringNoticePkr >= 0 ? '+' : ''}Rs.{' '}
                        {settlementPreview.netPnLAdjustmentDuringNoticePkr.toLocaleString()}
                      </span>{' '}
                      • {isUr ? 'متوقع/حتمی تصفیہ:' : 'Est./Final Settlement:'}{' '}
                      <span className="font-mono font-bold text-[#f3df88]">
                        Rs.{' '}
                        {(req.finalSettlementPkr ?? settlementPreview.finalSettlementPkr).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {isActiveNotice && (
                    <button
                      type="button"
                      disabled={cancellingExitId === req.id}
                      onClick={() => handleCancelCapitalExit(req.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-[11px] font-bold text-rose-200 hover:bg-rose-900/60 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {cancellingExitId === req.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>{isUr ? 'نوٹس منسوخ کریں' : 'Cancel Notice'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* User Withdrawal Requests History */}
      <div className="rounded-3xl border border-[#d4af37]/25 bg-[#0a2618]/80 p-5 sm:p-6 shadow-xl">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#d4af37]" />
            <h3 className="text-base font-bold text-[#f4efe6]">
              {strings.withdrawalHistoryTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => loadWithdrawals(true)}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
          </button>
        </div>

        {userWithdrawals.length === 0 ? (
          <p className="text-xs text-[#f4efe6]/50 text-center py-4">
            {isUr ? 'ابھی تک کوئی نکلوائی کی درخواست نہیں ہے۔' : 'No withdrawal requests submitted yet.'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {userWithdrawals.map((req) => (
              <div
                key={req.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-bold text-[#f3df88]">
                      Rs. {req.amount.toLocaleString()} ({req.eggsEquivalent} {isUr ? 'انڈے' : 'Eggs'})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-lg border font-mono font-bold text-[10px] uppercase ${
                        req.status === 'paid'
                          ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                          : req.status === 'rejected'
                          ? 'border-rose-500/40 bg-rose-500/20 text-rose-300'
                          : 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#f4efe6]/60">
                    {req.easypaisaTitle} ({req.easypaisaNumber}) • {new Date(req.requestedAt).toLocaleString(isUr ? 'ur-PK' : 'en-US')}
                  </div>
                </div>

                {req.adminNote && (
                  <div className="text-[11px] text-amber-200/80 bg-amber-950/40 px-2 py-1 rounded-lg border border-amber-500/20">
                    Note: {req.adminNote}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
