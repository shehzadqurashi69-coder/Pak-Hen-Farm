import React, { useState } from 'react';
import { UserAccount, EggCollectionRecord, PurchasedPackage } from '../types/farm';
import { PaymentLogo } from './PaymentLogos';
import { ReferralMilestoneBoard } from './ReferralMilestoneBoard';
import { apiUpdateUserProfile } from '../services/api';
import { setCurrentUser } from '../services/storage';
import { t } from '../utils/translations';
import { calculateActiveHens, validateWithdrawalRecipient } from '../utils/farmRules';
import { WalletSyncStatus, formatWalletBalanceDisplay } from '../utils/liveBalance';
import { ViewErrorBoundary } from './ViewErrorBoundary';
import { safeArray, safeDateString, safeMoney, safeNumber } from '../utils/safeFormat';
import {
  ArrowLeft,
  ArrowDownRight,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Save,
  CreditCard,
  Building2,
  Loader2,
  Egg,
  Gift,
  Lock,
  RefreshCw,
} from 'lucide-react';

interface WalletViewProps {
  user: UserAccount;
  collections: EggCollectionRecord[];
  lang: 'en' | 'ur';
  onNavigate: (screen: string) => void;
  onUserUpdated?: (updatedUser: UserAccount) => void;
  walletSyncStatus?: WalletSyncStatus;
  isRefreshingBalance?: boolean;
  walletSyncError?: string | null;
  onRefreshBalance?: () => Promise<void>;
}

export const WalletView: React.FC<WalletViewProps> = ({
  user,
  collections,
  lang,
  onNavigate,
  onUserUpdated,
  walletSyncStatus = 'synced',
  isRefreshingBalance = false,
  walletSyncError = null,
  onRefreshBalance,
}) => {
  const strings = t[lang];
  const isUr = lang === 'ur';
  const balanceDisplay = formatWalletBalanceDisplay({
    balance: safeNumber(user?.walletBalance, 0),
    syncStatus: walletSyncStatus,
    lang,
  });

  const lockedAccountNumber = String(user?.lockedPayoutAccountNumber || '').trim();
  const isPersonalAccountLocked = lockedAccountNumber.length > 0;
  const initialNumber = lockedAccountNumber || String(user?.paymentAccountNumber || user?.easypaisaNumber || '');
  const storedTitle = String(
    user?.lockedPayoutAccountTitle ||
    user?.paymentAccountTitle ||
    user?.easypaisaTitle ||
    ''
  ).trim();
  const initialSafeTitle =
    storedTitle && !/^\+?[\d\s\-()]{5,}$/.test(storedTitle) && storedTitle !== initialNumber && storedTitle !== String(user?.phone || '').trim()
      ? storedTitle
      : '';

  // Payment method selection state
  const [selectedGateway, setSelectedGateway] = useState<string>(
    String(user?.lockedPayoutGateway || user?.paymentGateway || 'easypaisa').toLowerCase()
  );
  const [accountTitle, setAccountTitle] = useState(initialSafeTitle);
  const [accountNumber, setAccountNumber] = useState(initialNumber);
  const [bankName, setBankName] = useState(String(user?.lockedPayoutBankName || user?.paymentBankName || ''));

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [saveError, setSaveError] = useState('');

  // Dynamic Gateway Labels & Placeholders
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
          numberPlaceholder: 'PK00MEZN00... or 03XXXXXXXXX',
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

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setSaveSuccess('');
    setSaveError('');

    const cleanTitle = accountTitle.trim();
    const cleanNumber = accountNumber.trim();
    const cleanBank = bankName.trim();

    const recipientCheck = validateWithdrawalRecipient(cleanTitle, cleanNumber, user.phone);
    if (!recipientCheck.valid) {
      setSaveError(isUr ? recipientCheck.errorUr || recipientCheck.error || '' : recipientCheck.error || '');
      return;
    }

    try {
      setIsSaving(true);
      const updates = {
        paymentGateway: selectedGateway,
        paymentAccountTitle: cleanTitle,
        paymentAccountNumber: cleanNumber,
        paymentBankName: cleanBank,
        easypaisaTitle: cleanTitle,
        easypaisaNumber: cleanNumber,
      };

      const updatedUser = await apiUpdateUserProfile(user.id, updates);
      setCurrentUser(updatedUser);
      if (onUserUpdated) {
        onUserUpdated(updatedUser);
      }
      setSaveSuccess(isUr ? 'اکاؤنٹ کی تفصیلات کامیابی سے محفوظ ہو گئیں!' : 'Payment account details saved successfully!');
      setTimeout(() => setSaveSuccess(''), 4000);
    } catch (err: any) {
      setSaveError(err.message || 'Error saving payment account');
    } finally {
      setIsSaving(false);
    }
  };

  // Daily yield and loss summary strictly from non-expired active packages
  const safePackages = safeArray<PurchasedPackage>(user?.packages);
  const liveActiveHens =
    safePackages.length > 0
      ? calculateActiveHens(safePackages, new Date())
      : Math.max(0, safeNumber(user?.activeHens, 0));
  const safeCollections = safeArray<EggCollectionRecord>(collections);
  const recentCollections = safeCollections.slice(0, 10);
  const totalCollectionsEarnings = safeCollections.reduce((acc, c) => acc + safeNumber(c?.cashEarned, 0), 0);
  const totalShedDeductions = safeCollections.reduce((acc, c) => acc + safeNumber(c?.shedLossDeduction, 0), 0);

  return (
    <div className="space-y-6 animate-in fade-in max-w-5xl mx-auto pb-12">
      {/* Top Breadcrumb & Navigation */}
      <div className="flex items-center justify-between gap-3">
        <button
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-2 rounded-2xl border border-[#d4af37]/40 bg-[#051a10] px-4 py-2 text-xs font-bold text-[#f3df88] hover:bg-[#0a2618] hover:border-[#d4af37] transition-all cursor-pointer shadow-md"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isUr ? 'ڈیش بورڈ پر واپس جائیں' : 'Back to Dashboard'}</span>
        </button>

        <button
          onClick={() => onNavigate('withdraw')}
          className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-[#d4af37] px-4 py-2 text-xs font-black text-[#051a10] hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-lg shadow-[#d4af37]/25"
        >
          <ArrowDownRight className="h-4 w-4" />
          <span>{strings.navWithdraw}</span>
        </button>
      </div>

      {/* Hero Wallet Balance Card */}
      <div className="rounded-3xl border-2 border-[#fff2b2] bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] p-6 sm:p-8 shadow-2xl text-[#051a10]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#143d24]">
                {strings.walletBalance}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#051a10] text-[#f3df88] text-[10px] font-mono font-bold">
                {balanceDisplay.isSyncing
                  ? isUr
                    ? 'لائیو سنک جاری'
                    : 'SYNCING LIVE'
                  : balanceDisplay.isError
                  ? isUr
                    ? 'ریفریش درکار'
                    : 'SYNC NEEDED'
                  : balanceDisplay.isNegative
                  ? 'DUE / ADJUSTMENT'
                  : 'ACTIVE & VERIFIED'}
              </span>
              {onRefreshBalance && (
                <button
                  type="button"
                  onClick={() => onRefreshBalance()}
                  disabled={isRefreshingBalance || balanceDisplay.isSyncing}
                  className="inline-flex items-center gap-1 rounded-full bg-[#051a10] px-2.5 py-0.5 text-[10px] font-bold text-[#f3df88] hover:bg-[#0d3420] active:scale-95 transition-all cursor-pointer disabled:opacity-60 border border-[#f3df88]/30"
                >
                  <RefreshCw
                    className={`h-3 w-3 text-[#d4af37] ${
                      isRefreshingBalance || balanceDisplay.isSyncing ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {isRefreshingBalance || balanceDisplay.isSyncing
                      ? isUr
                        ? 'بیلنس لوڈ ہو رہا ہے...'
                        : 'Syncing...'
                      : isUr
                      ? 'بیلنس ریفریش کریں'
                      : 'Refresh Balance'}
                  </span>
                </button>
              )}
            </div>

            {balanceDisplay.isSyncing ? (
              <div className="space-y-2 py-1" aria-live="polite" aria-busy="true">
                <div className="h-10 sm:h-12 w-48 sm:w-64 rounded-2xl bg-[#051a10]/20 animate-pulse" />
                <p className="text-xs font-bold text-[#143d24] flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>
                    {isUr
                      ? 'سرور سے حقیقی والٹ بیلنس لوڈ ہو رہا ہے...'
                      : 'Fetching your exact live wallet balance from server...'}
                  </span>
                </p>
              </div>
            ) : balanceDisplay.isError ? (
              <div className="space-y-2 py-1" aria-live="polite">
                <div className="text-xl sm:text-2xl font-black text-rose-950">
                  {balanceDisplay.text}
                </div>
                <p className="text-xs font-bold text-rose-950/85">
                  {walletSyncError ||
                    (isUr
                      ? 'انٹرنیٹ سست ہونے کے باعث بیلنس لوڈ نہیں ہو سکا۔ دوبارہ چیک کرنے کیلئے بیلنس ریفریش کریں۔'
                      : 'Could not reach server due to slow network. Tap Refresh Balance to load your exact balance.')}
                </p>
              </div>
            ) : (
              <>
                <div
                  className={`text-3xl sm:text-5xl font-black font-mono tracking-tight ${
                    balanceDisplay.isNegative ? 'text-rose-950' : 'text-[#051a10]'
                  }`}
                >
                  {balanceDisplay.text}
                </div>
                <p className="text-xs text-[#143d24] font-bold">
                  {balanceDisplay.isNegative
                    ? isUr
                      ? 'نقصان والے دن والٹ سے کٹوتی کے باعث منفی بیلنس — آئندہ فارم منافع پہلے اسے پورا کرے گا (قابلِ نکلوائی: Rs. 0)'
                      : 'Negative balance after Mudarabah loss deduction — future farm profits offset this first (Withdrawable: Rs. 0)'
                    : isUr
                    ? '100% حقیقی نقد رقم • 50/50 شرعی مضاربہ نفع و نقصان شراکت داری (کوئی مقررہ ریٹ نہیں)'
                    : '100% Real Cash Balance • 50/50 Shariah Mudarabah Profit & Loss Sharing'}
                </p>
              </>
            )}
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#143d24]/20">
            <div className="flex items-center gap-4 sm:flex-col sm:items-end sm:gap-1.5">
              <div className="text-left sm:text-right">
                <span className="text-[10px] font-bold uppercase text-[#143d24] block">
                  {isUr ? 'فعال مرغیاں:' : 'Active Flock:'}
                </span>
                <span className="text-base sm:text-lg font-black text-[#051a10]">
                  {liveActiveHens} {isUr ? 'مرغیاں' : 'Hens'}
                </span>
              </div>
              <div className="text-left sm:text-right">
                <span className="text-[10px] font-bold uppercase text-[#143d24] block">
                  {isUr ? 'منافع تقسیم:' : 'Profit Model:'}
                </span>
                <span className="text-base sm:text-lg font-black text-[#051a10]">
                  {isUr ? '50/50 مضاربہ (حقیقی)' : '50/50 Mudarabah'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('invite')}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#051a10] px-4 py-2.5 text-xs font-black text-[#f3df88] border border-[#f3df88]/30 shadow-lg hover:bg-[#0d3420] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Gift className="h-4 w-4 text-[#f3df88]" />
              <span>{strings.navInvite}</span>
              <span className="rounded-md bg-[#d4af37] px-1.5 py-0.5 text-[10px] font-black text-[#051a10]">
                10%
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Invite & Earn — Dynamic Milestone & Target Bonus System */}
      <ViewErrorBoundary viewName="Referral Milestones" lang={lang} compact>
        <ReferralMilestoneBoard
          user={user}
          lang={lang}
          onUserUpdated={onUserUpdated}
          onOpenFullInvite={() => onNavigate('invite')}
          compactShareBar
        />
      </ViewErrorBoundary>

      {/* SECTION A: Account / Payment Method Update Settings */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-7 shadow-xl backdrop-blur-md">
        <div className="flex items-center gap-3 mb-4 pb-3 border-b border-[#d4af37]/20">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
            <CreditCard className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#f4efe6]">
              {isUr ? 'اکاؤنٹ اور ادائیگی کا طریقہ کار اپ ڈیٹ کریں' : 'Account & Payment Method Settings'}
            </h3>
            <p className="text-xs text-[#f4efe6]/60">
              {isUr
                ? 'کسی بھی وقت اپنا جاز کیش، ایزی پیسہ، سادہ پے، یوپیسہ یا بینک اکاؤنٹ تبدیل اور محفوظ کریں۔'
                : 'Update your official payout account at any time for instant, seamless withdrawals.'}
            </p>
          </div>
        </div>

        {saveSuccess && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/80 p-4 text-emerald-200 text-xs sm:text-sm font-semibold">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <span>{saveSuccess}</span>
          </div>
        )}

        {saveError && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/80 p-4 text-rose-200 text-xs sm:text-sm font-semibold">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
            <span>{saveError}</span>
          </div>
        )}

        <form onSubmit={handleSaveAccount} className="space-y-4 max-w-2xl">
          <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/80 p-3 text-[11px] text-[#f4efe6]/80 flex items-start gap-2">
            <Lock className="h-4 w-4 shrink-0 text-[#d4af37] mt-0.5" />
            <span>
              {isPersonalAccountLocked
                ? isUr
                  ? `ایک صارف = ایک ذاتی اکاؤنٹ پالیسی: آپ کا ذاتی اکاؤنٹ (${lockedAccountNumber}) منسلک ہے۔ تبدیلی کے لیے فارم ایڈمن سے رابطہ کریں۔`
                  : `One User = One Personal Account Policy: Bound personal account ${lockedAccountNumber}. Contact Farm Admin if you need an account number change.`
                : isUr
                ? 'ایک صارف = ایک ذاتی اکاؤنٹ پالیسی: محفوظ کرنے کے بعد یہ ذاتی اکاؤنٹ آپ کے نام منسلک ہو جائے گا۔'
                : 'One User = One Personal Account Policy: Saving binds this personal bank/wallet account exclusively to your profile.'}
            </span>
          </div>

          {/* Gateway Selector Buttons */}
          <div>
            <label className="block text-xs font-bold text-[#f3df88] mb-2">
              {isUr ? 'ادائیگی کا گیٹ وے منتخب کریں:' : 'Select Payment Gateway / Method:'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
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
                    className={`flex flex-col items-center justify-center gap-2 rounded-2xl p-3 border transition-all ${
                      isSelected
                        ? 'border-[#d4af37] bg-[#d4af37]/25 shadow-lg shadow-[#d4af37]/20 scale-[1.02]'
                        : 'border-[#d4af37]/20 bg-[#051a10] hover:border-[#d4af37]/50'
                    } ${isPersonalAccountLocked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <PaymentLogo method={gw.id} size="md" />
                    <span className="text-[11px] font-bold text-[#f4efe6] text-center">
                      {gw.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Form Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            <div>
              <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                {currentGwConfig.titleLabel}
              </label>
              <input
                type="text"
                required
                value={accountTitle}
                onChange={(e) => setAccountTitle(e.target.value)}
                placeholder={currentGwConfig.titlePlaceholder}
                className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] py-2.5 px-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none focus:ring-1 focus:ring-[#d4af37]"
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
                value={isPersonalAccountLocked ? lockedAccountNumber : accountNumber}
                onChange={(e) => !isPersonalAccountLocked && setAccountNumber(e.target.value)}
                placeholder={currentGwConfig.numberPlaceholder}
                className={`w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] py-2.5 px-3 font-mono text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none focus:ring-1 focus:ring-[#d4af37] ${
                  isPersonalAccountLocked ? 'opacity-75 cursor-not-allowed' : ''
                }`}
              />
            </div>
          </div>

          {selectedGateway === 'bank' && (
            <div>
              <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                {isUr ? 'بینک کا نام (اختیاری)' : 'Bank Name (e.g. Meezan Bank, HBL, Allied Bank)'}
              </label>
              <div className="relative">
                <Building2 className="absolute left-3 top-2.5 h-4 w-4 text-[#d4af37]/60" />
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. Meezan Bank Ltd"
                  className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] py-2.5 pl-9 pr-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none focus:ring-1 focus:ring-[#d4af37]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-[#d4af37] to-amber-600 px-6 py-3 text-xs font-black text-[#051a10] hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-lg shadow-[#d4af37]/25 disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isUr ? 'محفوظ ہو رہا ہے...' : 'Saving Account...'}</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>{isUr ? 'اکاؤنٹ کی تفصیلات محفوظ کریں' : 'Save Payment Account Details'}</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* SECTION B: Clean Daily Income & Loss Panel / Graph */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-7 shadow-xl backdrop-blur-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#d4af37]/20">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#f4efe6]">
                {isUr ? 'یومیہ آمدنی اور شیڈ نقصانات کا تفصیلی ریکارڈ' : 'Daily Income & Shed Loss Analysis'}
              </h3>
              <p className="text-xs text-[#f4efe6]/60">
                {isUr
                  ? 'انڈوں کی یومیہ پیداوار سے آمدنی اور شراکت دارانہ نقصانات (مرگی اموات و کریک انڈے) کی شفاف کٹوتی۔'
                  : 'Transparent daily egg yield profits and proportional shed loss sharing (mortality & cracked eggs).'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/60 px-3 py-1.5 text-xs text-emerald-300 font-bold">
              +{isUr ? 'کل کمائی:' : 'Earned:'} Rs. {totalCollectionsEarnings.toLocaleString()}
            </div>
            {totalShedDeductions > 0 && (
              <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 px-3 py-1.5 text-xs text-rose-300 font-bold">
                -{isUr ? 'شیڈ نقصان:' : 'Loss Deductions:'} Rs. {totalShedDeductions.toLocaleString()}
              </div>
            )}
          </div>
        </div>

        {/* 3 Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-4">
            <span className="text-[10px] font-bold text-[#f3df88] uppercase block mb-1">
              {isUr ? 'فعال فلاک اور 50/50 مضاربہ' : 'Active Flock (50/50 Mudarabah)'}
            </span>
            <div className="text-xl font-black font-mono text-[#f4efe6]">
              {liveActiveHens.toLocaleString()} {isUr ? 'مرغیاں' : 'Hens'}
            </div>
            <span className="text-[11px] text-[#f4efe6]/60 block mt-0.5">
              {isUr ? 'حقیقی فارم کارکردگی کے مطابق تقسیم (کوئی مقررہ ریٹ نہیں)' : 'Actual farm performance share (no fixed return)'}
            </span>
          </div>

          <div className="rounded-2xl border border-amber-500/30 bg-[#051a10]/80 p-4">
            <span className="text-[10px] font-bold text-amber-300 uppercase block mb-1">
              {isUr ? 'شراکت دارانہ نقصان کی پالیسی' : 'Proportional Loss Policy'}
            </span>
            <div className="text-xl font-black font-mono text-amber-400">
              Mudarabah
            </div>
            <span className="text-[11px] text-[#f4efe6]/60 block mt-0.5">
              {isUr
                ? 'پہلے والٹ سے کٹوتی؛ بڑی اموات یا بڑے نقصان پر سرمایہ اور مرغیاں متناسب ایڈجسٹ'
                : 'Wallet deducted first; heavy mortality or uncovered loss adjusts capital & hens'}
            </span>
          </div>

          <div className="rounded-2xl border border-emerald-500/30 bg-[#051a10]/80 p-4">
            <span className="text-[10px] font-bold text-emerald-300 uppercase block mb-1">
              {isUr ? 'خالص والٹ بیلنس' : 'Net Wallet Balance'}
            </span>
            {balanceDisplay.isSyncing ? (
              <div className="space-y-1.5 py-0.5">
                <div className="h-6 w-28 rounded-lg bg-[#d4af37]/20 animate-pulse" />
                <span className="text-[11px] text-[#f3df88] block">{balanceDisplay.text}</span>
              </div>
            ) : balanceDisplay.isError ? (
              <div className="text-sm font-black text-rose-300">{balanceDisplay.text}</div>
            ) : (
              <>
                <div
                  className={`text-xl font-black font-mono ${
                    balanceDisplay.isNegative ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {balanceDisplay.text}
                </div>
                <span className="text-[11px] text-[#f4efe6]/60 block mt-0.5">
                  {balanceDisplay.isNegative
                    ? isUr
                      ? 'نقصان ایڈجسٹمنٹ باقی (قابلِ نکلوائی: Rs. 0)'
                      : 'Loss adjustment due (Withdrawable: Rs. 0)'
                    : isUr
                    ? 'نکلوائی کیلئے مکمل دستیاب'
                    : 'Ready for Instant Withdrawal'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Recent Collections Log Table */}
        <div className="pt-2">
          <h4 className="text-xs font-bold text-[#f3df88] mb-2 uppercase tracking-wider">
            {isUr ? 'حالیہ یومیہ کلیکشن لاگ' : 'Recent Daily Collection & Deduction Logs'}
          </h4>

          {recentCollections.length === 0 ? (
            <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/60 p-6 text-center text-xs text-[#f4efe6]/50">
              <Egg className="h-6 w-6 text-[#d4af37]/50 mx-auto mb-1.5" />
              <p>{isUr ? 'ابھی تک کوئی یومیہ کلیکشن ریکارڈ موجود نہیں ہے۔' : 'No daily distribution records yet. Entries post automatically whenever Admin submits a Daily Farm Entry.'}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {recentCollections.map((col, idx) => {
                const walletDed = safeNumber(col?.walletDeductionPkr, 0);
                const capDed = safeNumber(col?.capitalLossDeductionPkr, 0);
                const shedLoss = safeNumber(col?.shedLossDeduction, 0);
                const cashEarned = safeNumber(col?.cashEarned, 0);
                const hensRed = safeNumber(col?.hensReduced, 0);
                const isLossDay =
                  col?.farmOutcome === 'loss' ||
                  walletDed > 0 ||
                  capDed > 0;
                const totalLoss = Math.max(shedLoss, walletDed + capDed);
                return (
                  <div
                    key={col?.id || `col-${idx}`}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border p-3.5 text-xs ${
                      isLossDay
                        ? 'border-rose-500/35 bg-rose-950/20'
                        : 'border-[#d4af37]/20 bg-[#051a10]/80'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="font-bold text-[#f3df88]">
                          +{safeNumber(col?.eggsCollected, 0)} {isUr ? 'انڈے' : 'Eggs'}
                        </span>
                        {col?.shedId && (
                          <span className="px-1.5 py-0.5 rounded bg-[#0a2618] border border-[#d4af37]/30 font-mono text-[10px] font-bold text-[#f3df88]">
                            {col.shedId}
                          </span>
                        )}
                        {walletDed > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-950/80 text-rose-300 border border-rose-500/40 text-[10px] font-bold font-mono">
                            {isUr ? 'والٹ کٹوتی:' : 'Wallet:'} -Rs. {safeMoney(walletDed)}
                          </span>
                        )}
                        {capDed > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-950/80 text-amber-200 border border-amber-500/40 text-[10px] font-bold font-mono">
                            {isUr ? 'سرمایہ ایڈجسٹمنٹ:' : 'Capital:'} -Rs. {safeMoney(capDed)}
                          </span>
                        )}
                        {hensRed > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-950/90 text-rose-200 border border-rose-400/50 text-[10px] font-bold font-mono">
                            -{hensRed} {isUr ? 'مرغیاں' : 'Hens'}
                          </span>
                        )}
                        {!isLossDay && shedLoss > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-950/80 text-rose-300 border border-rose-500/40 text-[10px] font-bold">
                            -{safeMoney(shedLoss)} Rs. {isUr ? 'شیڈ نقصان' : 'Shed Loss'}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-[#f4efe6]/50">
                        {col?.dailyFarmRecordDate || col?.date || safeDateString(col?.timestamp, isUr ? 'ur-PK' : 'en-US')} • {safeNumber(col?.hensCount, 0)}{' '}
                        {isUr ? 'مرغیاں' : 'Hens'}
                      </div>
                    </div>

                    <div className="text-right">
                      {isLossDay ? (
                        <>
                          <div className="font-bold text-sm text-rose-400 font-mono">
                            -Rs. {safeMoney(totalLoss)}
                          </div>
                          <span className="text-[10px] text-rose-300/85 font-bold">
                            {isUr ? 'نقصان دن کٹوتی' : 'Loss Day Deduction'}
                          </span>
                        </>
                      ) : (
                        <>
                          <div className="font-bold text-sm text-emerald-400 font-mono">
                            +Rs. {safeMoney(cashEarned)}
                          </div>
                          <span className="text-[10px] text-emerald-300/80 font-bold">
                            {isUr ? 'والٹ میں شامل' : 'Credited to Wallet'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
