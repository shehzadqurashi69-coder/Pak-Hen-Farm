import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AgencyCommissionRecord, UserAccount } from '../types/farm';
import { t } from '../utils/translations';
import {
  apiGetMyReferrals,
  apiGetUserAgencyCommissions,
  apiGetUserById,
  getFriendlyErrorMessage,
} from '../services/api';
import { evaluateReferralMilestones } from '../utils/farmRules';
import {
  AGENCY_WEEKLY_MIN_PURCHASE_PKR,
  calculateReferralRowCommission,
  formatRemainingCycleDuration,
  resolveEffectiveInviteCommissionPlan,
} from '../utils/agencyRules';
import { WalletSyncStatus, formatWalletBalanceDisplay } from '../utils/liveBalance';
import { ReferralMilestoneBoard } from './ReferralMilestoneBoard';
import {
  Copy,
  Check,
  Share2,
  Users,
  Award,
  ShieldCheck,
  Coins,
  CheckCircle2,
  Clock,
  UserCheck,
  RefreshCw,
  Crown,
  Wallet,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';

interface InviteViewProps {
  user: UserAccount;
  lang: 'en' | 'ur';
  walletSyncStatus?: WalletSyncStatus;
  isRefreshingBalance?: boolean;
  onRefreshBalance?: () => void;
  onNavigateToAgency?: () => void;
  onUserUpdated?: (updatedUser: UserAccount) => void;
}

export const InviteView: React.FC<InviteViewProps> = ({
  user,
  lang,
  walletSyncStatus = 'synced',
  isRefreshingBalance = false,
  onRefreshBalance,
  onNavigateToAgency,
  onUserUpdated,
}) => {
  const strings = t[lang];
  const isUr = lang === 'ur';

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [referrals, setReferrals] = useState<UserAccount[]>([]);
  const [agencyCommissions, setAgencyCommissions] = useState<AgencyCommissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Tick every 30s so active agency expiry automatically reverts the screen from 30% -> 10% in real time
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const invitePlan = useMemo(
    () => resolveEffectiveInviteCommissionPlan(user, nowMs),
    [user, nowMs]
  );

  const isAgencyActive = invitePlan.isAgencyActive;
  const isAgencyExpired = invitePlan.isAgencyExpired;
  const activeRatePct = invitePlan.activeRatePct;
  const agencyWalletDisplay = formatWalletBalanceDisplay({
    balance: invitePlan.preservedAgencyWalletBalance,
    syncStatus: walletSyncStatus,
    lang,
  });

  const referralUrl = `${window.location.origin}/?ref=${user.referralCode}`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    isUr
      ? `السلام علیکم! پاک ہین فارم میں شامل ہوں اور حقیقی فزیکل مرغیوں کے ذریعے روزانہ انڈے وصول کریں۔ اس لنک سے اکاؤنٹ بنائیں: ${referralUrl}`
      : `Join Pak Hen Farm (Real physical poultry farming across Pakistan) and collect fresh daily eggs directly to your wallet! Sign up with my link: ${referralUrl}`
  )}`;

  const loadInviteData = useCallback(
    async (forceRefresh: boolean = false) => {
      if (forceRefresh && isRefreshing) return;
      setErrorMsg(null);
      if (forceRefresh) setIsRefreshing(true);

      try {
        // Always fetch fresh live user profile + referrals (+ agency commission records if applicable)
        // so live Agency active/expired status is never read from stale local cache.
        const shouldFetchAgencyLogs =
          user.agencyStatus === 'active' ||
          user.agencyStatus === 'expired' ||
          Number(user.agencyWalletBalance || 0) > 0;

        const [freshUserRes, refListRes, agencyLogsRes] = await Promise.allSettled([
          apiGetUserById(user.id, true),
          apiGetMyReferrals(user.referralCode, forceRefresh),
          shouldFetchAgencyLogs
            ? apiGetUserAgencyCommissions(user.id, forceRefresh)
            : Promise.resolve<AgencyCommissionRecord[]>([]),
        ]);

        if (freshUserRes.status === 'fulfilled' && freshUserRes.value && onUserUpdated) {
          onUserUpdated(freshUserRes.value);
          // If live fetch revealed newly activated or expired agency with balance, fetch agency logs too
          const fresh = freshUserRes.value;
          if (
            !shouldFetchAgencyLogs &&
            (fresh.agencyStatus === 'active' ||
              fresh.agencyStatus === 'expired' ||
              Number(fresh.agencyWalletBalance || 0) > 0)
          ) {
            apiGetUserAgencyCommissions(fresh.id, true)
              .then((logs) => setAgencyCommissions(logs))
              .catch(() => {});
          }
        }

        if (refListRes.status === 'fulfilled') {
          setReferrals(refListRes.value);
        } else {
          setErrorMsg(getFriendlyErrorMessage(refListRes.reason, lang));
        }

        if (agencyLogsRes.status === 'fulfilled') {
          setAgencyCommissions(agencyLogsRes.value);
        }
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      } finally {
        setLoading(false);
        if (forceRefresh) setIsRefreshing(false);
      }
    },
    [
      user.id,
      user.referralCode,
      user.agencyStatus,
      user.agencyWalletBalance,
      isRefreshing,
      lang,
      onUserUpdated,
    ]
  );

  useEffect(() => {
    loadInviteData(false);
    // Intentionally keyed on user.id / user.referralCode on mount so live agency status syncs immediately
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, user.referralCode]);

  const handleCopy = () => {
    navigator.clipboard.writeText(referralUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const milestoneEval = evaluateReferralMilestones(referrals, user.claimedMilestoneTargets || []);
  const unlockedTargetIds = milestoneEval.items
    .filter((item) => item.isReached || item.isClaimed)
    .map((item) => item.target.id);

  // Total referral earnings across recorded 30% Agency commissions + standard 10%/15% commissions
  const earningsSummary = useMemo(() => {
    let agencyTotal = 0;
    let standardTotal = 0;
    for (const refUser of referrals) {
      const row = calculateReferralRowCommission(refUser, agencyCommissions, unlockedTargetIds);
      agencyTotal += row.agencyEarnedPkr;
      standardTotal += row.standardEarnedPkr;
    }
    return {
      agencyTotal,
      standardTotal,
      combinedTotal: agencyTotal + standardTotal,
    };
  }, [referrals, agencyCommissions, unlockedTargetIds]);

  const example1000Commission = Math.round((1000 * activeRatePct) / 100);
  const example5000Commission = Math.round((5000 * activeRatePct) / 100);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-center sm:text-left">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-3xl font-black text-[#d4af37] font-serif">
            {strings.inviteTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#f4efe6]/70">
            {isAgencyActive
              ? isUr
                ? `آپ کی ایجنسی فعال ہے — اہل خریداریوں پر ${activeRatePct}% کمیشن براہِ راست آپ کے علیحدہ ایجنسی کمیشن والٹ میں جمع ہوتا ہے۔`
                : `Your Agency is active — earn ${activeRatePct}% commission into your separate Agency Commission Wallet on qualifying invited purchases.`
              : strings.inviteSubtitle}
          </p>
        </div>

        {onRefreshBalance && (
          <button
            type="button"
            onClick={() => {
              onRefreshBalance();
              loadInviteData(true);
            }}
            disabled={isRefreshing || isRefreshingBalance}
            className="inline-flex items-center justify-center gap-1.5 self-center sm:self-auto rounded-xl border border-[#d4af37]/40 bg-[#0a2618] px-3.5 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] active:scale-95 transition-all cursor-pointer disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#d4af37] ${
                isRefreshing || isRefreshingBalance ? 'animate-spin' : ''
              }`}
            />
            <span>{isUr ? 'اسٹیٹس ریفریش کریں' : 'Sync Rate'}</span>
          </button>
        )}
      </div>

      {/* Hero Card */}
      <div
        data-testid="invite-hero-card"
        className={`relative overflow-hidden rounded-3xl border p-6 sm:p-8 shadow-2xl backdrop-blur-md ${
          isAgencyActive
            ? 'border-[#d4af37]/65 bg-gradient-to-br from-[#143d25] via-[#0a2618] to-[#051a10]'
            : 'border-[#d4af37]/40 bg-gradient-to-br from-[#0d3420] via-[#0a2618] to-[#051a10]'
        }`}
      >
        <div className="flex flex-col md:flex-row items-center justify-between gap-6 relative z-10">
          <div className="space-y-3 text-center md:text-left">
            {isAgencyActive ? (
              <span
                data-testid="invite-active-rate-badge"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-3.5 py-1 text-xs font-black text-[#051a10] shadow-md shadow-[#d4af37]/25"
              >
                <Crown className="h-4 w-4" />
                <span>
                  {isUr
                    ? `${activeRatePct}% فعال ایجنسی ریٹ • ایجنسی کمیشن والٹ`
                    : `${activeRatePct}% Active Agency Invite Rate • Agency Commission Wallet`}
                </span>
              </span>
            ) : (
              <span
                data-testid="invite-active-rate-badge"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#d4af37]/20 border border-[#d4af37]/40 px-3 py-1 text-xs font-bold text-[#f3df88]"
              >
                <Award className="h-4 w-4" />
                <span>
                  {isUr ? '10٪ بیس + 15٪ VIP مائل اسٹون پروگرام' : '10% Base + 15% Milestone Tiers'}
                </span>
              </span>
            )}

            <h3 className="text-xl sm:text-2xl font-black text-[#f4efe6]">
              {isAgencyActive
                ? isUr
                  ? `آپ کی ایجنسی فعال ہے: ${activeRatePct}% انوائٹ کمیشن`
                  : `Active Agency Boost: ${activeRatePct}% Invite Commission`
                : isUr
                ? 'دوستوں کو پولٹری فارمنگ سے جوڑیں'
                : 'Grow the Farm Community'}
            </h3>

            <p className="text-xs sm:text-sm text-[#f4efe6]/80 max-w-lg leading-relaxed">
              {isAgencyActive
                ? isUr
                  ? `جب تک آپ کی ایجنسی فعال ہے، آپ کے مدعو کردہ اراکین کی ہر منظور شدہ فلاک خریداری پر 10٪ کے بجائے ${activeRatePct}% کمیشن براہِ راست آپ کے علیحدہ ایجنسی کمیشن والٹ میں جمع ہو گا (اور کم از کم Rs. ${AGENCY_WEEKLY_MIN_PURCHASE_PKR.toLocaleString()} کی خریداری آپ کا ہفتہ وار ہدف بھی پورا کرتی ہے)۔`
                  : `While your Agency is active, every qualifying approved flock package purchased by your invited members earns ${activeRatePct}% commission (replacing the standard 10% rate) credited directly to your separate Agency Commission Wallet.`
                : isUr
                ? 'اپنے دوستوں کو پاک ہین فارم پر مدعو کریں۔ ہر منظور شدہ فلاک پیکج پر 10٪ براہِ راست کمیشن (مین والٹ میں) اور ہدف A–D مکمل کر کے اضافی نقد بونس و 15٪ VIP کمیشن پائیں۔'
                : 'Invite friends to Pak Hen Farm across Pakistan. Receive the standard 10% auto-commission directly to your Main Wallet on every approved flock deposit, plus unlock cash milestone bonuses and 15% enhanced commissions via Targets A–D.'}
            </p>

            {/* Active Agency Live Wallet Strip OR Expired Agency Preserved Balance Notice */}
            {isAgencyActive && (
              <div
                data-testid="invite-agency-active-strip"
                className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 pt-1"
              >
                <div className="inline-flex items-center gap-2 rounded-xl border border-[#d4af37]/45 bg-[#051a10]/85 px-3 py-1.5 text-xs">
                  <Wallet className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span className="text-[#f4efe6]/70">
                    {isUr ? 'ایجنسی والٹ:' : 'Agency Wallet:'}
                  </span>
                  <span className="font-mono font-black text-[#f3df88]">
                    {agencyWalletDisplay.text}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-3 py-1.5 text-[11px] font-bold text-emerald-200">
                  <Clock className="h-3.5 w-3.5 text-emerald-400" />
                  <span>
                    {invitePlan.agencyEval.weeklyTargetMet
                      ? isUr
                        ? 'ہفتہ وار 1 خریداری ہدف مکمل ✓'
                        : 'Weekly Target Met ✓'
                      : isUr
                      ? `${formatRemainingCycleDuration(invitePlan.agencyEval.remainingMs, 'ur')} باقی`
                      : `${formatRemainingCycleDuration(invitePlan.agencyEval.remainingMs, 'en')} left in cycle`}
                  </span>
                </div>
                {onNavigateToAgency && (
                  <button
                    type="button"
                    onClick={onNavigateToAgency}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#d4af37]/50 bg-[#d4af37]/15 px-3 py-1.5 text-[11px] font-black text-[#f3df88] hover:bg-[#d4af37]/25 transition-all cursor-pointer"
                  >
                    <span>{isUr ? 'میری ایجنسی کھولیں' : 'Open My Agency'}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            {isAgencyExpired && (
              <div
                data-testid="invite-agency-expired-notice"
                className="rounded-2xl border border-amber-500/45 bg-amber-950/45 p-3 text-left text-xs text-amber-100 space-y-1.5 max-w-lg"
              >
                <div className="flex items-center gap-2 font-black text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {isUr
                      ? 'ایجنسی ایکسپائر — انوائٹ ریٹ خودکار طور پر 10٪ (مین والٹ) پر بحال ہو گیا ہے'
                      : 'Agency Expired — Invite Rate Reverted to 10% (Main Wallet)'}
                  </span>
                </div>
                <p className="text-[11px] text-amber-100/85 leading-relaxed">
                  {invitePlan.preservedAgencyWalletBalance > 0
                    ? isUr
                      ? `آپ کا پہلے کمایا گیا ایجنسی کمیشن والٹ بیلنس (${agencyWalletDisplay.text}) مکمل طور پر محفوظ ہے۔ دوبارہ 30٪ ریٹ حاصل کرنے کے لیے ایجنسی کی تجدید کریں۔`
                      : `Your previously earned Agency Commission Wallet balance (${agencyWalletDisplay.text}) remains completely intact and safe. Renew your Agency anytime to restore the 30% rate.`
                    : isUr
                    ? 'آپ کا انوائٹ کمیشن اب دوبارہ معیاری 10٪ (مین والٹ) پر کام کر رہا ہے۔ 30٪ ریٹ کے لیے دوبارہ ایجنسی جوائن کریں۔'
                    : 'Your referrals now earn the standard 10% rate credited to your Main Wallet. Re-join Agency anytime to restore the 30% rate.'}
                </p>
                {onNavigateToAgency && (
                  <button
                    type="button"
                    onClick={onNavigateToAgency}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#d4af37] px-3 py-1 text-[11px] font-black text-[#051a10] hover:brightness-110 transition-all cursor-pointer"
                  >
                    <Crown className="h-3 w-3" />
                    <span>{isUr ? 'ایجنسی دوبارہ فعال کریں (30%)' : 'Renew Agency (30% Rate)'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border-2 border-[#d4af37] bg-[#051a10] p-4 text-center min-w-[220px] shadow-xl shadow-[#d4af37]/20 space-y-1.5">
            <span className="text-[10px] font-bold uppercase text-[#f3df88]/80 block">
              {strings.yourReferralCode}
            </span>
            <div className="text-xl font-mono font-black text-[#d4af37] tracking-wider">
              {user.referralCode}
            </div>
            <div
              data-testid="invite-rate-pill-summary"
              className={`inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black border ${
                isAgencyActive
                  ? 'border-[#d4af37]/60 bg-[#d4af37]/20 text-[#f3df88]'
                  : 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
              }`}
            >
              <span>
                {isAgencyActive
                  ? isUr
                    ? `فعال ریٹ: ${activeRatePct}% (ایجنسی والٹ)`
                    : `Active Rate: ${activeRatePct}% (Agency Wallet)`
                  : isUr
                  ? `فعال ریٹ: ${activeRatePct}% (مین والٹ)`
                  : `Active Rate: ${activeRatePct}% (Main Wallet)`}
              </span>
            </div>
            {(earningsSummary.combinedTotal > 0 || (user.milestoneBonusesEarned || 0) > 0) && (
              <div className="mt-2 pt-2 border-t border-[#d4af37]/30 text-xs text-emerald-400 font-bold">
                +{isUr ? 'کمیشن و بونس' : 'Earned'}: Rs.{' '}
                {(earningsSummary.combinedTotal + (user.milestoneBonusesEarned || 0)).toLocaleString()}
              </div>
            )}
          </div>
        </div>

        {/* Share inputs */}
        <div className="mt-8 pt-6 border-t border-[#d4af37]/25 space-y-4">
          <label className="block text-xs font-bold text-[#f3df88]">
            {strings.referralLink}
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              readOnly
              value={referralUrl}
              className="flex-1 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-4 py-3 font-mono text-xs text-[#f4efe6] select-all outline-none"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-5 py-3 text-xs font-black text-[#051a10] hover:brightness-105 active:scale-98 transition-all cursor-pointer shadow-lg shadow-[#d4af37]/20 shrink-0"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? strings.linkCopied : strings.copyLink}</span>
            </button>
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 text-xs font-black text-white hover:bg-[#20ba5a] active:scale-98 transition-all cursor-pointer shadow-lg shadow-emerald-900/30 shrink-0"
            >
              <Share2 className="h-4 w-4" />
              <span>{strings.shareWhatsApp}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Dynamic Milestone & Target Bonus System */}
      <ReferralMilestoneBoard
        user={user}
        lang={lang}
        onUserUpdated={onUserUpdated}
        referralsOverride={referrals}
      />

      {/* Dynamic 30% Active Agency OR 10% Standard Auto-Commission Policy Box */}
      <div
        data-testid="invite-commission-policy-card"
        className={`rounded-2xl border p-4 sm:p-5 shadow-lg flex items-start gap-3.5 ${
          isAgencyActive
            ? 'border-[#d4af37]/60 bg-gradient-to-r from-[#133a24] via-[#0d3420] to-[#0a2618]'
            : 'border-[#d4af37]/40 bg-gradient-to-r from-[#0a2618] via-[#0d3420] to-[#0a2618]'
        }`}
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
          {isAgencyActive ? <Crown className="h-5 w-5" /> : <Coins className="h-5 w-5" />}
        </div>
        <div className="space-y-1">
          <h4 className="text-xs sm:text-sm font-bold text-[#f3df88]">
            {isAgencyActive
              ? isUr
                ? `${activeRatePct}% فعال ایجنسی خودکار کمیشن (علیحدہ ایجنسی والٹ)`
                : `${activeRatePct}% Active Agency Auto-Commission (Agency Commission Wallet)`
              : isUr
              ? '10٪ خودکار کمیشن پالیسی (مین والٹ)'
              : '10% Auto-Commission Guarantee (Main Wallet)'}
          </h4>
          <p className="text-xs text-[#f4efe6]/80 leading-relaxed">
            {isAgencyActive
              ? isUr
                ? `آپ کی ایجنسی فعال ہونے کی وجہ سے آپ کے مدعو اراکین کی ہر منظور شدہ خریداری پر ${activeRatePct}% کمیشن براہِ راست آپ کے علیحدہ ایجنسی کمیشن والٹ میں جمع ہوتا ہے۔ اگر ایجنسی ایکسپائر ہو جائے تو ریٹ خودکار طور پر 10٪ (مین والٹ) پر واپس آ جائے گا اور آپ کا پہلے سے کمایا گیا ایجنسی والٹ بیلنس مکمل محفوظ رہے گا۔`
                : `Because your Agency is active, every qualifying approved package purchase by your invited members automatically credits ${activeRatePct}% to your separate Agency Commission Wallet. If your Agency expires, the invite rate automatically reverts to 10% (Main Wallet) while preserving your previously earned Agency Wallet balance.`
              : strings.referralCommissionNotice}
          </p>
        </div>
      </div>

      {/* 'My Referrals' List Section */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-6 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-center justify-between border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d4af37]/20 border border-[#d4af37]/30 text-[#f3df88]">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-[#d4af37]">
                {strings.myReferralsTitle}
              </h3>
              <p className="text-[11px] text-[#f4efe6]/60">
                {isUr
                  ? `کل مدعو اراکین: ${referrals.length}`
                  : `Total Invited Members: ${referrals.length}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#051a10] border border-[#d4af37]/40 px-3 py-1 text-xs font-mono font-bold text-[#f3df88]">
              {referrals.length} {isUr ? 'اراکین' : 'Members'}
            </span>
            <button
              type="button"
              onClick={() => loadInviteData(true)}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/60 p-3 text-xs text-amber-200">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="py-8 text-center text-xs text-[#f4efe6]/60 animate-pulse">
            {isUr ? 'ریفرلز لوڈ ہو رہے ہیں...' : 'Loading your referrals...'}
          </div>
        ) : referrals.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#d4af37]/30 bg-[#051a10]/50 p-8 text-center space-y-2">
            <UserCheck className="h-8 w-8 text-[#d4af37]/40 mx-auto" />
            <p className="text-xs sm:text-sm text-[#f4efe6]/70 max-w-md mx-auto">
              {isAgencyActive
                ? isUr
                  ? `ابھی کوئی ریفرل موجود نہیں۔ اپنا لنک شیئر کریں اور ہر منظور شدہ پیکج پر ${activeRatePct}% ایجنسی کمیشن کمائیں!`
                  : `No referrals yet. Share your link above to invite friends and earn ${activeRatePct}% Agency commission into your Agency Commission Wallet!`
                : strings.noReferralsYet}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#f4efe6]">
              <thead>
                <tr className="border-b border-[#d4af37]/20 text-[11px] font-bold text-[#f3df88] uppercase tracking-wider">
                  <th className="py-2.5 px-3">{strings.colName}</th>
                  <th className="py-2.5 px-3">{strings.colDate}</th>
                  <th className="py-2.5 px-3 text-center">{strings.colStatus}</th>
                  <th className="py-2.5 px-3 text-right">
                    {isUr
                      ? `${activeRatePct}% کمیشن`
                      : `${activeRatePct}% Commission`}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d4af37]/10">
                {referrals.map((refUser) => {
                  const hasPurchased =
                    (refUser.packages && refUser.packages.length > 0) ||
                    (refUser.activeHens && refUser.activeHens > 0);

                  const rowComm = calculateReferralRowCommission(
                    refUser,
                    agencyCommissions,
                    unlockedTargetIds
                  );

                  const dateFormatted = refUser.createdAt
                    ? new Date(refUser.createdAt).toLocaleDateString(isUr ? 'ur-PK' : 'en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                    : '-';

                  return (
                    <tr
                      key={refUser.id}
                      className="hover:bg-[#0d3420]/50 transition-colors"
                    >
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#f4efe6]">{refUser.fullName}</div>
                        <div className="text-[10px] text-[#f4efe6]/50 font-mono">
                          {refUser.email}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[#f4efe6]/75 whitespace-nowrap">
                        {dateFormatted}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {hasPurchased ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>{strings.statusPackageBought}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                            <Clock className="h-3 w-3" />
                            <span>{strings.statusPendingRef}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap font-mono font-bold">
                        {hasPurchased ? (
                          <div className="flex flex-col items-end">
                            <span className="text-emerald-400">
                              +Rs. {rowComm.totalEarnedPkr.toLocaleString()}
                            </span>
                            {rowComm.agencyEarnedPkr > 0 && (
                              <span className="text-[10px] font-sans font-semibold text-[#f3df88]/80">
                                {isUr
                                  ? `ایجنسی والٹ: Rs. ${rowComm.agencyEarnedPkr.toLocaleString()}`
                                  : `Agency Wallet: Rs. ${rowComm.agencyEarnedPkr.toLocaleString()}`}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#f4efe6]/45 text-[11px]">
                            {isAgencyActive
                              ? isUr
                                ? `${activeRatePct}% زیرِ التواء (ایجنسی)`
                                : `${activeRatePct}% Pending (Agency)`
                              : isUr
                              ? '10٪ زیرِ التواء'
                              : '10% Pending'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Perks Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div
          data-testid="invite-perk-rate-card"
          className="rounded-3xl border border-[#d4af37]/25 bg-[#0a2618]/80 p-5 shadow-xl flex items-start gap-3.5"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/30 text-[#f3df88]">
            {isAgencyActive ? <Crown className="h-5 w-5" /> : <Coins className="h-5 w-5" />}
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[#f4efe6]">
              {isAgencyActive
                ? isUr
                  ? `تمام منظور شدہ فلاک پیکجز پر ${activeRatePct}% فوری ایجنسی کمیشن`
                  : `${activeRatePct}% Instant Agency Referral Commission (Agency Wallet)`
                : strings.invitePerk1}
            </h4>
            <p className="text-xs text-[#f4efe6]/65 leading-relaxed">
              {isAgencyActive
                ? isUr
                  ? `ہر پیکج جیسے کہ 1,000 روپے پر ${example1000Commission.toLocaleString()} روپے، 5,000 روپے پر ${example5000Commission.toLocaleString()} روپے فوری آپ کے علیحدہ ایجنسی کمیشن والٹ میں جمع ہوتے ہیں۔`
                  : `Earn Rs. ${example1000Commission.toLocaleString()} on a Rs. 1,000 flock, Rs. ${example5000Commission.toLocaleString()} on a Rs. 5,000 flock, credited to your separate Agency Commission Wallet.`
                : isUr
                ? `ہر پیکج جیسے کہ 1,000 روپے پر ${example1000Commission.toLocaleString()} روپے، 5,000 روپے پر ${example5000Commission.toLocaleString()} روپے فوری مین والٹ میں کریڈٹ ہوتے ہیں۔`
                : `Earn Rs. ${example1000Commission.toLocaleString()} on a Rs. 1,000 flock, Rs. ${example5000Commission.toLocaleString()} on a Rs. 5,000 flock, directly credited to your Main Wallet.`}
            </p>
          </div>
        </div>

        <div className="rounded-3xl border border-[#d4af37]/25 bg-[#0a2618]/80 p-5 shadow-xl flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[#f4efe6]">{strings.invitePerk2}</h4>
            <p className="text-xs text-[#f4efe6]/60 leading-relaxed">
              {isUr
                ? 'فارم ماہرین کی طرف سے آپ کے دوستوں کو مکمل رہنمائی اور معاونت۔'
                : 'Dedicated customer guidance for all referred farm flock owners.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
