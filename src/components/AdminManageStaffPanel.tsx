import React, { useState } from 'react';
import {
  SosEvaluationBatchState,
  SupportTicket,
  UserAccount,
} from '../types/farm';
import {
  apiRegisterStaffMember,
  apiUpdateStaffStatus,
  getFriendlyErrorMessage,
} from '../services/api';
import {
  STAFF_INVITE_COMMISSION_RATE_PCT,
  STAFF_SOS_SOLVED_BONUS_PKR,
  isStaffAccountActive,
  validateStaffRegistrationInput,
} from '../utils/staffRules';
import { AdminSosEvaluationPanel } from './AdminSosEvaluationPanel';
import {
  UserPlus,
  Users,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  RefreshCw,
  Wallet,
  LifeBuoy,
  Gift,
  ShieldCheck,
  Search,
  AlertCircle,
  Loader2,
  User,
} from 'lucide-react';

interface AdminManageStaffPanelProps {
  adminUser: UserAccount;
  staffMembers: UserAccount[];
  tickets?: SupportTicket[];
  evalBatchState?: SosEvaluationBatchState | null;
  lang: 'en' | 'ur';
  isRefreshing: boolean;
  onRefresh: () => void;
  onStaffCreated: (staff: UserAccount) => void;
  onStaffUpdated: (staff: UserAccount) => void;
  onEvalBatchUpdated?: (next: SosEvaluationBatchState) => void;
  onTicketsChanged?: () => void;
}

export const AdminManageStaffPanel: React.FC<AdminManageStaffPanelProps> = ({
  adminUser,
  staffMembers,
  tickets = [],
  evalBatchState = null,
  lang,
  isRefreshing,
  onRefresh,
  onStaffCreated,
  onStaffUpdated,
  onEvalBatchUpdated,
  onTicketsChanged,
}) => {
  const isUr = lang === 'ur';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [active, setActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [togglingStaffId, setTogglingStaffId] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const handleRegisterStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const check = validateStaffRegistrationInput({
      fullName,
      email,
      phone,
      password,
      active,
    });
    if (!check.valid) {
      setErrorMsg(isUr ? check.errorUr || check.errorEn || '' : check.errorEn || '');
      return;
    }

    try {
      setSubmitting(true);
      const created = await apiRegisterStaffMember(adminUser, {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password: password.trim(),
        active,
      });
      onStaffCreated(created);
      setSuccessMsg(
        isUr
          ? `اسٹاف اکاؤنٹ کامیابی سے رجسٹر ہو گیا! کوڈ: ${created.referralCode} — اب اسٹاف اپنے جی میل یا فون نمبر اور پاس ورڈ سے لاگ اِن کر سکتا ہے۔`
          : `Staff member registered successfully! Invite Code: ${created.referralCode} — Staff can now sign in with Gmail or Phone Number & Password.`
      );
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setActive(true);
    } catch (err: any) {
      setErrorMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStaffActive = async (staff: UserAccount) => {
    if (togglingStaffId) return;
    const currentlyActive = isStaffAccountActive(staff);
    const nextActive = !currentlyActive;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      setTogglingStaffId(staff.id);
      const updated = await apiUpdateStaffStatus(adminUser, staff.id, nextActive);
      onStaffUpdated(updated);
      setSuccessMsg(
        isUr
          ? `${updated.fullName} کا اسٹاف اسٹیٹس ${nextActive ? 'فعال (Active)' : 'غیر فعال (Inactive)'} کر دیا گیا۔`
          : `${updated.fullName} is now ${nextActive ? 'Active (can log in)' : 'Inactive (login blocked)'}.`
      );
    } catch (err: any) {
      setErrorMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setTogglingStaffId(null);
    }
  };

  const handleCopyCode = (staffId: string, code: string) => {
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCodeId(staffId);
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  const filteredStaff = staffMembers.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (s.fullName || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      (s.phone || '').toLowerCase().includes(q) ||
      (s.referralCode || '').toLowerCase().includes(q) ||
      (s.id || '').toLowerCase().includes(q)
    );
  });

  const activeCount = staffMembers.filter((s) => isStaffAccountActive(s)).length;
  const totalInviteWalletPkr = staffMembers.reduce(
    (sum, s) => sum + Number(s.staffInviteWalletBalance ?? 0),
    0
  );
  const totalSosWalletPkr = staffMembers.reduce(
    (sum, s) => sum + Number(s.staffSosWalletBalance ?? 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Summary Header Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/80 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#f4efe6]/70">
            <Users className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>{isUr ? 'کل رجسٹرڈ اسٹاف' : 'Registered Staff'}</span>
          </div>
          <p className="text-2xl font-black text-[#f4efe6] font-mono">{staffMembers.length}</p>
        </div>

        <div className="rounded-2xl border border-emerald-500/35 bg-[#0a2618]/80 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300/90">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>{isUr ? 'فعال اسٹاف' : 'Active Staff'}</span>
          </div>
          <p className="text-2xl font-black text-emerald-300 font-mono">{activeCount}</p>
        </div>

        <div className="rounded-2xl border border-[#d4af37]/35 bg-[#0a2618]/80 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#f3df88]">
            <Gift className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>
              {isUr ? 'انوائٹ کمیشن والٹس (30%)' : `Invite Wallets (${STAFF_INVITE_COMMISSION_RATE_PCT}%)`}
            </span>
          </div>
          <p className="text-xl font-black text-[#f3df88] font-mono">
            Rs. {totalInviteWalletPkr.toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-sky-500/35 bg-[#0a2618]/80 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
            <LifeBuoy className="h-3.5 w-3.5 text-sky-400" />
            <span>
              {isUr
                ? `SOS بونس والٹس (Rs. ${STAFF_SOS_SOLVED_BONUS_PKR})`
                : `SOS Bonus Wallets (Rs. ${STAFF_SOS_SOLVED_BONUS_PKR})`}
            </span>
          </div>
          <p className="text-xl font-black text-sky-300 font-mono">
            Rs. {totalSosWalletPkr.toLocaleString()}
          </p>
        </div>
      </div>

      {/* 50-Ticket SOS Evaluation Queue Controls & Staff SOS Performance Leaderboard */}
      <AdminSosEvaluationPanel
        adminUser={adminUser}
        staffMembers={staffMembers}
        tickets={tickets}
        batchState={evalBatchState}
        lang={lang}
        isRefreshing={isRefreshing}
        onRefreshAll={onRefresh}
        onBatchStateUpdated={(next) => onEvalBatchUpdated?.(next)}
        onTicketsChanged={onTicketsChanged}
      />

      {/* Feedback Alerts */}
      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/50 bg-rose-950/60 px-4 py-3 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/50 bg-emerald-950/60 px-4 py-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Register New Staff Form */}
      <form
        onSubmit={handleRegisterStaff}
        className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/85 p-5 sm:p-6 shadow-xl space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#d4af37]">
              <UserPlus className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#f4efe6] font-serif">
                {isUr ? 'نیا اسٹاف ممبر رجسٹر کریں' : 'Register New Staff Member'}
              </h3>
              <p className="text-[11px] text-[#f4efe6]/65">
                {isUr
                  ? 'اسٹاف اپنے جی میل یا فون نمبر اور پاس ورڈ سے براہ راست اسٹاف پینل میں لاگ اِن کرے گا'
                  : 'Staff logs in with Gmail or Phone Number + Password directly into the dedicated Staff Panel'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span className="rounded-full border border-[#d4af37]/40 bg-[#051a10] px-2.5 py-1 text-[#f3df88]">
              {isUr
                ? `انوائٹ کمیشن: ${STAFF_INVITE_COMMISSION_RATE_PCT}%`
                : `Invite Commission: ${STAFF_INVITE_COMMISSION_RATE_PCT}%`}
            </span>
            <span className="rounded-full border border-sky-400/40 bg-[#051a10] px-2.5 py-1 text-sky-300">
              {isUr
                ? `SOS حل بونس: Rs. ${STAFF_SOS_SOLVED_BONUS_PKR}`
                : `SOS Solved Bonus: Rs. ${STAFF_SOS_SOLVED_BONUS_PKR}`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#f3df88] mb-1">
              {isUr ? 'اسٹاف کا پورا نام (اختیاری)' : 'Staff Full Name (Optional)'}
            </label>
            <div className="relative">
              <User className="absolute left-3 top-3 h-4 w-4 text-[#d4af37]/60" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={isUr ? 'مثلاً علی احمد' : 'e.g. Ali Ahmed'}
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 pl-9 pr-3 text-sm text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#f3df88] mb-1">
              {isUr ? 'اسٹاف جی میل ایڈریس *' : 'Staff Gmail Address *'}
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-3 h-4 w-4 text-[#d4af37]/60" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staffname@gmail.com"
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 pl-9 pr-3 text-sm text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#f3df88] mb-1">
              {isUr ? 'فون نمبر *' : 'Phone Number *'}
            </label>
            <div className="relative">
              <Phone className="absolute left-3 top-3 h-4 w-4 text-[#d4af37]/60" />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="03001234567"
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 pl-9 pr-3 text-sm font-mono text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#f3df88] mb-1">
              {isUr ? 'لاگ اِن پاس ورڈ *' : 'Login Password *'}
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-3 h-4 w-4 text-[#d4af37]/60" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isUr ? 'کم از کم 6 حروف' : 'Minimum 6 characters'}
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 pl-9 pr-10 text-sm text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-2.5 rounded-lg p-1 text-[#d4af37]/70 hover:text-[#f3df88] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Active Status Toggle + Submit */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#d4af37]/15">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[#f4efe6]/80">
              {isUr ? 'اکاؤنٹ اسٹیٹس:' : 'Account Status:'}
            </span>
            <button
              type="button"
              onClick={() => setActive((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                  : 'border-rose-500/50 bg-rose-950/60 text-rose-300'
              }`}
            >
              {active ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{isUr ? 'فعال (Active)' : 'Active (Can Log In)'}</span>
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5" />
                  <span>{isUr ? 'غیر فعال (Inactive)' : 'Inactive (Blocked)'}</span>
                </>
              )}
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-5 py-2.5 text-xs font-black text-[#051a10] shadow-lg shadow-[#d4af37]/25 hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-55"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            <span>
              {submitting
                ? isUr
                  ? 'محفوظ ہو رہا ہے...'
                  : 'Registering Staff...'
                : isUr
                ? 'اسٹاف اکاؤنٹ رجسٹر کریں'
                : 'Register Staff Account'}
            </span>
          </button>
        </div>
      </form>

      {/* Registered Staff List */}
      <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/75 p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#d4af37]" />
            <h3 className="text-base font-bold text-[#f4efe6]">
              {isUr ? 'رجسٹرڈ اسٹاف ڈائریکٹری' : 'Registered Staff Directory'}
            </h3>
            <span className="rounded-full bg-[#051a10] border border-[#d4af37]/30 px-2.5 py-0.5 text-[11px] font-mono text-[#f3df88]">
              {filteredStaff.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#d4af37]/60" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isUr ? 'نام، جی میل، فون تلاش کریں...' : 'Search name, Gmail, phone...'}
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 pl-8 pr-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/35 focus:border-[#d4af37] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isUr ? 'ریفریش' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {filteredStaff.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#d4af37]/25 bg-[#051a10]/50 p-8 text-center text-xs text-[#f4efe6]/60">
            {isUr
              ? 'ابھی کوئی رجسٹرڈ اسٹاف ممبر موجود نہیں۔ اوپر فارم کے ذریعے نیا اسٹاف شامل کریں۔'
              : 'No registered staff members yet. Use the form above to add your first staff member.'}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredStaff.map((staff) => {
              const isActive = isStaffAccountActive(staff);
              const inviteWallet = Number(staff.staffInviteWalletBalance ?? 0);
              const sosWallet = Number(staff.staffSosWalletBalance ?? 0);
              const solvedCount = Number(staff.staffSolvedTicketsCount ?? 0);
              const ratePct = Number(staff.staffCommissionRatePct ?? STAFF_INVITE_COMMISSION_RATE_PCT);
              const isBusy = togglingStaffId === staff.id;

              return (
                <div
                  key={staff.id}
                  className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/85 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-[#f4efe6]">{staff.fullName}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${
                          isActive
                            ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                            : 'border-rose-500/40 bg-rose-950/60 text-rose-300'
                        }`}
                      >
                        {isActive
                          ? isUr
                            ? 'فعال (Active)'
                            : 'Active'
                          : isUr
                          ? 'غیر فعال (Inactive)'
                          : 'Inactive'}
                      </span>
                      <span className="font-mono text-[10px] text-[#f4efe6]/45">{staff.id}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#f4efe6]/75">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-[#d4af37]/75" />
                        <span className="font-mono">{staff.email}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-[#d4af37]/75" />
                        <span className="font-mono">{staff.phone}</span>
                      </span>
                      {staff.referralCode && (
                        <button
                          type="button"
                          onClick={() => handleCopyCode(staff.id, staff.referralCode)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/30 bg-[#0a2618] px-2 py-0.5 font-mono text-[11px] font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
                        >
                          <span>{staff.referralCode}</span>
                          {copiedCodeId === staff.id ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3 text-[#d4af37]" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Two Separate Staff Wallets + Active Toggle */}
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <div className="rounded-xl border border-[#d4af37]/30 bg-[#0a2618]/80 px-3 py-2 text-xs min-w-[140px]">
                      <div className="flex items-center gap-1 text-[10px] text-[#f3df88]/80 font-semibold">
                        <Wallet className="h-3 w-3 text-[#d4af37]" />
                        <span>{isUr ? `انوائٹ والٹ (${ratePct}%)` : `Invite Wallet (${ratePct}%)`}</span>
                      </div>
                      <p className="font-mono font-black text-[#f3df88] mt-0.5">
                        Rs. {inviteWallet.toLocaleString()}
                      </p>
                    </div>

                    <div className="rounded-xl border border-sky-500/30 bg-sky-950/25 px-3 py-2 text-xs min-w-[140px]">
                      <div className="flex items-center gap-1 text-[10px] text-sky-300/85 font-semibold">
                        <LifeBuoy className="h-3 w-3 text-sky-400" />
                        <span>
                          {isUr ? `SOS بونس (${solvedCount} حل)` : `SOS Bonus (${solvedCount} solved)`}
                        </span>
                      </div>
                      <p className="font-mono font-black text-sky-300 mt-0.5">
                        Rs. {sosWallet.toLocaleString()}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleStaffActive(staff)}
                      className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                        isActive
                          ? 'border-rose-500/45 bg-rose-950/40 text-rose-200 hover:bg-rose-950/70'
                          : 'border-emerald-500/45 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-950/70'
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isActive ? (
                        isUr ? 'غیر فعال کریں' : 'Deactivate'
                      ) : isUr ? (
                        'فعال کریں'
                      ) : (
                        'Activate'
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
