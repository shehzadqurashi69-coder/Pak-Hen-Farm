import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { UserAccount, SupportTicket, AssignedSupportOfficerPublicCard } from '../types/farm';
import {
  ensureStaticBundlesInLocalStorage,
  readCachedHelpTickets,
  writeCachedHelpTickets,
} from '../utils/smartConfigCache';
import {
  apiCreateTicket,
  apiGetUserTicketsWithVipContext,
  apiSendUserTicketMessage,
  getFriendlyErrorMessage,
} from '../services/api';
import {
  normalizeTicketMessages,
  getUserMessageDeliveryStatus,
} from '../utils/staffRules';
import {
  resolveUserHenCountForVip,
  resolveTicketSupportDisplay,
  getDisplaySenderLabelForUserTicket,
  sanitizeTicketForPrivacy,
} from '../utils/vipSupportRules';
import { t } from '../utils/translations';
import {
  MessageSquare,
  Send,
  CheckCircle2,
  AlertCircle,
  Headphones,
  Check,
  CheckCheck,
  ExternalLink,
  RefreshCw,
  Plus,
  Loader2,
  ShieldCheck,
  Mail,
  Phone,
  Crown,
} from 'lucide-react';

interface HelpViewProps {
  user: UserAccount;
  lang: 'en' | 'ur';
}

const WhatsAppBrandIcon: React.FC<{ className?: string }> = ({ className = 'h-5 w-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12.04 2C6.51 2 2 6.51 2 12.04c0 1.77.46 3.5 1.34 5.02L2 22l5.09-1.33a10.02 10.02 0 0 0 4.95 1.31h.01c5.53 0 10.04-4.51 10.04-10.04C22.09 6.51 17.57 2 12.04 2Zm5.84 14.15c-.25.7-1.45 1.34-2 1.42-.51.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.69-.62-2.98-1.29-4.92-4.3-5.07-4.5-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.25.6.84 2.06.91 2.21.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.54-.15.15-.31.31-.13.61.18.3.8 1.32 1.71 2.13 1.18 1.05 2.17 1.38 2.47 1.53.3.15.48.13.66-.07.18-.2.76-.89.96-1.19.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.13.08.73-.17 1.43Z" />
  </svg>
);

const FacebookBrandIcon: React.FC<{ className?: string }> = ({ className = 'h-5 w-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M13.5 22v-8h2.7l.4-3.1h-3.1V8.9c0-.9.25-1.5 1.55-1.5H16.7V4.6c-.29-.04-1.28-.12-2.43-.12-2.41 0-4.06 1.47-4.06 4.17V10.9H7.5V14h2.71v8h3.29Z" />
  </svg>
);

const TikTokBrandIcon: React.FC<{ className?: string }> = ({ className = 'h-5 w-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.02-.07Z" />
  </svg>
);

export const HelpView: React.FC<HelpViewProps> = ({ user, lang }) => {
  const strings = t[lang];
  const isUr = lang === 'ur';
  const cachedHelp = useMemo(() => ensureStaticBundlesInLocalStorage().helpBundle, []);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>(() =>
    readCachedHelpTickets(user.id).map((item) => sanitizeTicketForPrivacy(item))
  );
  const [liveUserHenCount, setLiveUserHenCount] = useState<number>(() =>
    resolveUserHenCountForVip(user)
  );
  const [officerCardsByStaffId, setOfficerCardsByStaffId] = useState<
    Record<string, AssignedSupportOfficerPublicCard>
  >({});
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    () => readCachedHelpTickets(user.id)[0]?.id || null
  );
  const [showNewComposer, setShowNewComposer] = useState(false);
  const [followUpText, setFollowUpText] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isSendingFollowUp, setIsSendingFollowUp] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadTickets = useCallback(
    async (forceRefresh: boolean = false) => {
      setIsRefreshing(true);
      try {
        const ctx = await apiGetUserTicketsWithVipContext(user.id, 50);
        const sorted = [...ctx.tickets].sort(
          (a, b) =>
            new Date(b.lastActivityAt || b.createdAt || 0).getTime() -
            new Date(a.lastActivityAt || a.createdAt || 0).getTime()
        );
        setLiveUserHenCount(ctx.userHenCount);
        setOfficerCardsByStaffId(ctx.isVipSupport ? ctx.officerCardsByStaffId : {});
        setTickets(sorted);
        writeCachedHelpTickets(user.id, sorted);
        setSelectedTicketId((prev) => {
          if (prev && sorted.some((item) => item.id === prev)) return prev;
          return sorted[0]?.id || null;
        });
      } catch (err: any) {
        if (forceRefresh) setErrorMsg(getFriendlyErrorMessage(err, lang));
      } finally {
        setIsRefreshing(false);
      }
    },
    [user.id, lang]
  );

  // Fetch live SOS threads + authoritative user hen count on mount
  useEffect(() => {
    const cached = readCachedHelpTickets(user.id).map((item) => sanitizeTicketForPrivacy(item));
    setTickets(cached);
    setLiveUserHenCount(resolveUserHenCountForVip(user));
    setOfficerCardsByStaffId({});
    setSelectedTicketId(cached[0]?.id || null);
    loadTickets(true);
  }, [user.id, loadTickets]);

  const selectedTicket = useMemo(
    () => tickets.find((item) => item.id === selectedTicketId) || null,
    [tickets, selectedTicketId]
  );

  const selectedMessages = useMemo(
    () => (selectedTicket ? normalizeTicketMessages(selectedTicket) : []),
    [selectedTicket]
  );

  const selectedSupportDisplay = useMemo(
    () =>
      resolveTicketSupportDisplay({
        ticket: selectedTicket,
        userHenCount: liveUserHenCount,
        officerByStaffId: officerCardsByStaffId,
      }),
    [selectedTicket, liveUserHenCount, officerCardsByStaffId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setErrorMsg('');
    setSuccessMsg('');

    const cleanSubject = subject.trim();
    const cleanMsg = message.trim();

    if (!cleanSubject || !cleanMsg) {
      setErrorMsg(isUr ? 'براہ کرم عنوان اور پیغام درج کریں۔' : 'Please provide subject and message.');
      return;
    }

    try {
      setIsCreating(true);
      const created = await apiCreateTicket(user, cleanSubject, cleanMsg);
      setTickets((prev) => {
        const next = [created, ...prev.filter((item) => item.id !== created.id)];
        writeCachedHelpTickets(user.id, next);
        return next;
      });
      setSelectedTicketId(created.id);
      setShowNewComposer(false);
      setSuccessMsg(strings.ticketSubmittedSuccess);
      setSubject('');
      setMessage('');

      setTimeout(() => {
        setSuccessMsg('');
      }, 4000);
    } catch (err: any) {
      setErrorMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsCreating(false);
    }
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !followUpText.trim() || isSendingFollowUp) return;
    setErrorMsg('');

    try {
      setIsSendingFollowUp(true);
      const updated = await apiSendUserTicketMessage(user, selectedTicket.id, followUpText.trim());
      const safeUpdated = selectedSupportDisplay.isVipEligible
        ? updated
        : sanitizeTicketForPrivacy(updated);
      setTickets((prev) => {
        const next = prev.map((item) => (item.id === safeUpdated.id ? safeUpdated : item));
        writeCachedHelpTickets(user.id, next);
        return next;
      });
      setFollowUpText('');
    } catch (err: any) {
      setErrorMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSendingFollowUp(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="space-y-1 text-center sm:text-left">
        <h2 className="text-2xl sm:text-3xl font-black text-[#d4af37] font-serif">
          {strings.helpTitle}
        </h2>
        <p className="text-xs sm:text-sm text-[#f4efe6]/70">
          {strings.helpSubtitle}
        </p>
      </div>

      {/* Prominent Official Helpline Card */}
      <div className="rounded-3xl border-2 border-[#d4af37] bg-gradient-to-r from-[#0a2819] via-[#0f3a24] to-[#0a2819] p-6 shadow-2xl backdrop-blur-md">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-lg shadow-[#d4af37]/30">
              <Headphones className="h-7 w-7" strokeWidth={2.5} />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-[#f3df88]">
                {isUr ? 'سرکاری فارم کسٹمر سپورٹ و ہیلپ ڈیسک' : 'Official Customer Support & SOS Helpdesk'}
              </div>
              <div className="text-xl sm:text-2xl font-black text-white">
                {isUr ? cachedHelp.helpdeskTitleUr : cachedHelp.helpdeskTitleEn}
              </div>
              <p className="text-xs text-[#f4efe6]/70">
                {isUr ? cachedHelp.helpdeskSubtitleUr : cachedHelp.helpdeskSubtitleEn}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowNewComposer(true);
                const el = document.getElementById('sos-messenger');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b38f20] px-5 py-3 text-xs font-bold text-[#051a10] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer"
            >
              <MessageSquare className="h-4 w-4" />
              <span>{isUr ? 'نئی SOS چیٹ شروع کریں' : 'Start SOS Chat'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Direct Support & Official Social Media Links */}
      <div className="rounded-3xl border border-[#d4af37]/40 bg-[#0a2618]/95 p-5 sm:p-6 shadow-xl backdrop-blur-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 border-b border-[#d4af37]/20 pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#f3df88]">
              {isUr ? 'براہِ راست واٹس ایپ سپورٹ اور سرکاری سوشل میڈیا' : 'Direct Support & Official Social Channels'}
            </h3>
            <p className="text-xs text-[#f4efe6]/65">
              {isUr
                ? 'فوری مدد کے لیے واٹس ایپ پر رابطہ کریں یا ہمارے آفیشل فیس بک اور ٹک ٹاک پیجز پر وزٹ کریں۔'
                : 'Message our support team directly on WhatsApp or follow our official Facebook and TikTok channels.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* 1. Prominent WhatsApp Support Button */}
          <a
            href={cachedHelp.whatsappSupportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-3 rounded-2xl border-2 border-[#d4af37] bg-gradient-to-br from-[#12452b] via-[#0a2c1b] to-[#051a10] p-4 shadow-lg shadow-[#d4af37]/15 hover:border-[#f3df88] hover:shadow-[#d4af37]/30 active:scale-[0.99] transition-all"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-md group-hover:scale-105 transition-transform">
                <WhatsAppBrandIcon className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#f3df88]">
                  {isUr ? 'براہِ راست واٹس ایپ سپورٹ' : 'WhatsApp Support'}
                </span>
                <span dir="ltr" className="block text-sm sm:text-base font-black font-mono text-white truncate">
                  {cachedHelp.whatsappSupportPhone}
                </span>
                <span className="block text-[11px] font-semibold text-emerald-300/90">
                  {isUr ? 'ابھی چیٹ کریں' : 'Direct Chat Support'}
                </span>
              </div>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#d4af37]/20 text-[#f3df88] border border-[#d4af37]/40 group-hover:bg-[#d4af37] group-hover:text-[#051a10] transition-colors">
              <ExternalLink className="h-4 w-4" />
            </div>
          </a>

          {/* 2. Official Facebook Page Button */}
          <a
            href={cachedHelp.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-3 rounded-2xl border border-[#d4af37]/45 bg-[#051a10]/90 p-4 shadow-md hover:border-[#f3df88] hover:bg-[#0d3420]/70 active:scale-[0.99] transition-all"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#d4af37]/50 bg-[#0d3420] text-[#f3df88] shadow-inner group-hover:bg-[#d4af37] group-hover:text-[#051a10] transition-colors">
                <FacebookBrandIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#d4af37]">
                  {isUr ? 'آفیشل پیج' : 'Official Page'}
                </span>
                <span className="block text-sm sm:text-base font-black text-[#f4efe6] truncate">
                  {isUr ? 'فیس بک پیج' : 'Facebook Page'}
                </span>
                <span className="block text-[11px] text-[#f4efe6]/65 truncate">
                  {isUr ? 'فارم کی تازہ اپ ڈیٹس' : 'Visit Official Facebook'}
                </span>
              </div>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/30 bg-[#0a2618] text-[#f3df88] group-hover:border-[#d4af37] group-hover:bg-[#d4af37] group-hover:text-[#051a10] transition-colors">
              <ExternalLink className="h-4 w-4" />
            </div>
          </a>

          {/* 3. Official TikTok Account Button */}
          <a
            href={cachedHelp.tiktokUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-3 rounded-2xl border border-[#d4af37]/45 bg-[#051a10]/90 p-4 shadow-md hover:border-[#f3df88] hover:bg-[#0d3420]/70 active:scale-[0.99] transition-all"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#d4af37]/50 bg-[#0d3420] text-[#f3df88] shadow-inner group-hover:bg-[#d4af37] group-hover:text-[#051a10] transition-colors">
                <TikTokBrandIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#d4af37]">
                  {isUr ? 'آفیشل اکاؤنٹ' : 'Official Account'}
                </span>
                <span className="block text-sm sm:text-base font-black text-[#f4efe6] truncate">
                  {isUr ? 'ٹک ٹاک اکاؤنٹ' : 'TikTok Account'}
                </span>
                <span dir="ltr" className="block text-[11px] font-mono text-[#f3df88]/80 truncate">
                  @pakhenfarm
                </span>
              </div>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/30 bg-[#0a2618] text-[#f3df88] group-hover:border-[#d4af37] group-hover:bg-[#d4af37] group-hover:text-[#051a10] transition-colors">
              <ExternalLink className="h-4 w-4" />
            </div>
          </a>
        </div>
      </div>

      {/* Messenger-Style Help / SOS Support Chat */}
      <div
        id="sos-messenger"
        className="rounded-3xl border border-[#d4af37]/40 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl backdrop-blur-md space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d4af37]/20 pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-[#f3df88] flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-[#d4af37]" />
              <span>{isUr ? 'SOS میسنجر سپورٹ چیٹ' : 'SOS Messenger Support Chat'}</span>
            </h3>
            <p className="text-[11px] text-[#f4efe6]/65 mt-0.5">
              {isUr
                ? 'فارم اسٹاف سے براہِ راست چیٹ کریں — اسٹاف کے پیغام دیکھتے ہی "Seen" نشان ظاہر ہو گا۔'
                : 'Chat directly with Farm Staff — messages display live Sent / Seen status as soon as staff opens them.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewComposer((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-3.5 py-2 text-xs font-black text-[#051a10] hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isUr ? 'نئی SOS چیٹ' : 'New SOS Chat'}</span>
            </button>
            <button
              type="button"
              onClick={() => loadTickets(true)}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-rose-950/70 p-3 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/70 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* New SOS Thread Composer (always shown if user has no chats yet or clicked New SOS Chat) */}
        {(showNewComposer || tickets.length === 0) && (
          <form
            id="sos-form"
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/85 p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#f4efe6]">
                {isUr ? 'فارم اسٹاف کو نیا SOS پیغام بھیجیں' : 'Start a New SOS Conversation'}
              </h4>
              {tickets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowNewComposer(false)}
                  className="text-xs font-bold text-[#f3df88]/75 hover:text-[#f3df88] cursor-pointer"
                >
                  {isUr ? 'بند کریں' : 'Close'}
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                {strings.ticketSubjectLabel} *
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={
                  isUr
                    ? 'مثال: آرڈر تصدیق، نکلوائی، یا انڈے جمع کرنے میں رہنمائی'
                    : 'e.g. Order verification, withdrawal inquiry, or egg collection'
                }
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#0a2618] py-2.5 px-3.5 text-sm text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                {strings.ticketMessageLabel} *
              </label>
              <textarea
                rows={3}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  isUr
                    ? 'اپنا پیغام یا مسئلہ تفصیل کے ساتھ بیان کریں...'
                    : 'Describe your question or issue clearly...'
                }
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#0a2618] py-2.5 px-3.5 text-sm text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-5 py-2.5 text-xs sm:text-sm font-extrabold text-[#051a10] hover:brightness-105 active:scale-98 transition-all cursor-pointer shadow-lg shadow-[#d4af37]/20 disabled:opacity-55"
            >
              {isCreating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{strings.ticketSubmitBtn}</span>
            </button>
          </form>
        )}

        {/* Messenger Threads Grid */}
        {tickets.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left Sidebar: User's SOS Conversations */}
            <div className="lg:col-span-4 space-y-2 max-h-[460px] overflow-y-auto pr-0.5">
              {tickets.map((ticket) => {
                const isSelected = ticket.id === selectedTicketId;
                const isSolved = ticket.status === 'resolved';
                const msgs = normalizeTicketMessages(ticket);
                const lastMsg = msgs[msgs.length - 1];
                const lastUserMsg = [...msgs].reverse().find((m) => m.senderRole === 'user');
                const delivery = lastUserMsg
                  ? getUserMessageDeliveryStatus(ticket, lastUserMsg)
                  : 'sent';

                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => setSelectedTicketId(ticket.id)}
                    className={`w-full text-left rounded-2xl border p-3.5 transition-all cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'border-[#d4af37] bg-[#051a10] shadow-md shadow-[#d4af37]/15'
                        : 'border-[#d4af37]/20 bg-[#051a10]/60 hover:border-[#d4af37]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-[#f3df88] truncate">
                        {ticket.subject}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          isSolved
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : ticket.assignedStaffId
                            ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                            : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {isSolved
                          ? isUr
                            ? 'حل شدہ'
                            : 'Solved'
                          : ticket.assignedStaffId
                          ? isUr
                            ? 'جاری چیٹ'
                            : 'In Chat'
                          : isUr
                          ? 'کھلا'
                          : 'Open'}
                      </span>
                    </div>

                    {lastMsg && (
                      <p className="text-[11px] text-[#f4efe6]/65 line-clamp-1">{lastMsg.text}</p>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#f4efe6]/45 font-mono">
                      <span>#{ticket.id}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-sans font-semibold ${
                          delivery === 'seen' ? 'text-sky-300' : 'text-[#f4efe6]/50'
                        }`}
                      >
                        {delivery === 'seen' ? (
                          <>
                            <CheckCheck className="h-3 w-3" />
                            <span>{isUr ? 'دیکھ لیا گیا (Seen)' : 'Seen'}</span>
                          </>
                        ) : (
                          <>
                            <Check className="h-3 w-3" />
                            <span>{isUr ? 'بھیجا گیا (Sent)' : 'Sent'}</span>
                          </>
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Pane: Active Messenger Chat Thread */}
            <div className="lg:col-span-8 rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/85 flex flex-col min-h-[400px] max-h-[480px] overflow-hidden">
              {selectedTicket ? (
                <>
                  {/* Chat Header */}
                  <div className="border-b border-[#d4af37]/20 bg-[#0a2618]/80 px-4 py-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-black text-[#f3df88]">
                          {selectedTicket.subject}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#f4efe6]/65 mt-0.5">
                          <span className="font-mono">#{selectedTicket.id}</span>
                          {!selectedSupportDisplay.showVipCard && selectedTicket.assignedStaffId && (
                            <span
                              data-testid="sos-generic-support-label"
                              className="inline-flex items-center gap-1 text-emerald-300 font-semibold"
                            >
                              <ShieldCheck className="h-3 w-3" />
                              <span>
                                {isUr
                                  ? selectedSupportDisplay.genericLabelUr
                                  : selectedSupportDisplay.genericLabelEn}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-black ${
                          selectedTicket.status === 'resolved'
                            ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                            : 'border-amber-500/45 bg-amber-950/50 text-amber-300'
                        }`}
                      >
                        {selectedTicket.status === 'resolved'
                          ? isUr
                            ? 'حل شدہ (Solved)'
                            : 'Solved'
                          : isUr
                          ? 'اسٹاف سپورٹ فعال'
                          : 'Active Support Chat'}
                      </span>
                    </div>

                    {/* Conditional VIP Assigned Support Officer Card (ONLY hens > 500 & after staff reply; NEVER liveCaptureUrl) */}
                    {selectedSupportDisplay.showVipCard && selectedSupportDisplay.officer && (
                      <div
                        data-testid="vip-assigned-support-officer-card"
                        className="rounded-2xl border border-[#d4af37]/50 bg-gradient-to-r from-[#0d3320] via-[#072114] to-[#051a10] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {selectedSupportDisplay.officer.profilePhotoUrl ? (
                            <img
                              src={selectedSupportDisplay.officer.profilePhotoUrl}
                              alt={selectedSupportDisplay.officer.fullName}
                              className="h-12 w-12 rounded-xl object-cover border-2 border-[#d4af37]/65 shrink-0"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-base font-black text-[#051a10]">
                              {(selectedSupportDisplay.officer.fullName || 'S').charAt(0).toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0 space-y-0.5">
                            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#f3df88]">
                              <Crown className="h-3 w-3 text-[#d4af37]" />
                              {isUr ? 'مقررہ سپورٹ آفیسر' : 'Assigned Support Officer'}
                            </span>
                            <p className="text-sm font-black text-white truncate">
                              {selectedSupportDisplay.officer.fullName}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          {selectedSupportDisplay.officer.email && (
                            <a
                              href={`mailto:${selectedSupportDisplay.officer.email}`}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/35 bg-[#051a10] px-2.5 py-1.5 text-[#f3df88] hover:border-[#d4af37] transition-colors max-w-full"
                            >
                              <Mail className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                              <span className="truncate">{selectedSupportDisplay.officer.email}</span>
                            </a>
                          )}
                          {selectedSupportDisplay.officer.phone && (
                            <a
                              href={`tel:${selectedSupportDisplay.officer.phone}`}
                              dir="ltr"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-[#051a10] px-2.5 py-1.5 text-emerald-200 hover:border-emerald-400 transition-colors"
                            >
                              <Phone className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                              <span>{selectedSupportDisplay.officer.phone}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Chat Bubbles */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {selectedMessages.map((msg) => {
                      const isMine = msg.senderRole === 'user';
                      const delivery = isMine
                        ? getUserMessageDeliveryStatus(selectedTicket, msg)
                        : null;
                      const senderLabel = getDisplaySenderLabelForUserTicket(
                        msg,
                        selectedTicket,
                        liveUserHenCount,
                        lang,
                        officerCardsByStaffId
                      );

                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 shadow-md ${
                              isMine
                                ? 'rounded-tr-sm border border-[#d4af37]/50 bg-gradient-to-br from-[#d4af37]/25 to-[#0d3420] text-[#f4efe6]'
                                : 'rounded-tl-sm border border-emerald-500/35 bg-emerald-950/55 text-emerald-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 text-[10px] font-bold">
                              <span className={isMine ? 'text-[#f3df88]' : 'text-emerald-300'}>
                                {senderLabel}
                              </span>
                              <span className="font-mono text-[#f4efe6]/45">
                                {new Date(msg.createdAt).toLocaleTimeString(
                                  isUr ? 'ur-PK' : 'en-US',
                                  { hour: '2-digit', minute: '2-digit' }
                                )}
                              </span>
                            </div>

                            <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>

                            {isMine && delivery && (
                              <div
                                className={`flex items-center justify-end gap-1 text-[10px] font-semibold pt-0.5 ${
                                  delivery === 'seen' ? 'text-sky-300' : 'text-[#f4efe6]/55'
                                }`}
                              >
                                {delivery === 'seen' ? (
                                  <>
                                    <CheckCheck className="h-3 w-3" />
                                    <span>{isUr ? 'دیکھ لیا گیا • Seen' : 'Seen'}</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-3 w-3" />
                                    <span>{isUr ? 'بھیجا گیا • Sent' : 'Sent'}</span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Follow-Up Composer */}
                  {selectedTicket.status === 'resolved' ? (
                    <div className="border-t border-emerald-500/25 bg-emerald-950/35 px-4 py-3 text-center text-xs font-semibold text-emerald-300">
                      {isUr
                        ? 'یہ SOS چیٹ حل (Solved) کر دی گئی ہے۔ نئے مسئلے کے لیے "نئی SOS چیٹ" شروع کریں۔'
                        : 'This SOS inquiry has been marked Solved. Tap "New SOS Chat" if you need more help.'}
                    </div>
                  ) : (
                    <form
                      onSubmit={handleSendFollowUp}
                      className="border-t border-[#d4af37]/20 bg-[#0a2618]/80 p-3 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={followUpText}
                        onChange={(e) => setFollowUpText(e.target.value)}
                        disabled={isSendingFollowUp}
                        placeholder={
                          isUr
                            ? 'اسٹاف کو مزید پیغام لکھیں...'
                            : 'Type a follow-up message to Farm Staff...'
                        }
                        className="flex-1 rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 px-3.5 text-xs sm:text-sm text-[#f4efe6] placeholder-[#f4efe6]/35 focus:border-[#d4af37] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!followUpText.trim() || isSendingFollowUp}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-4 py-2.5 text-xs font-black text-[#051a10] hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-45"
                      >
                        {isSendingFollowUp ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                        <span>{isUr ? 'بھیجیں' : 'Send'}</span>
                      </button>
                    </form>
                  )}
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
