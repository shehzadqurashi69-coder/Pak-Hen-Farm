import React, { useMemo, useState } from 'react';
import { AgencyRequest, UserAccount } from '../types/farm';
import {
  apiApproveAgencyRequest,
  apiRejectAgencyRequest,
  getFriendlyErrorMessage,
} from '../services/api';
import { useKeyedActionLock } from '../utils/actionLock';
import {
  Crown,
  CheckCircle2,
  XCircle,
  Clock,
  Wallet,
  Smartphone,
  RefreshCw,
  Search,
  ZoomIn,
  X,
  Mail,
  Phone,
  Hash,
  User,
  Loader2,
  AlertCircle,
  Check,
  Image as ImageIcon,
} from 'lucide-react';

interface AdminAgencyRequestsPanelProps {
  adminUser: UserAccount;
  requests: AgencyRequest[];
  lang: 'en' | 'ur';
  isRefreshing: boolean;
  onRefresh: () => void;
  onRequestUpdated: (updated: AgencyRequest) => void;
}

export const AdminAgencyRequestsPanel: React.FC<AdminAgencyRequestsPanelProps> = ({
  adminUser,
  requests,
  lang,
  isRefreshing,
  onRefresh,
  onRequestUpdated,
}) => {
  const isUr = lang === 'ur';
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [zoomSlipUrl, setZoomSlipUrl] = useState<string | null>(null);

  const { isKeyLocked: isReqLocked, runKeyLocked } = useKeyedActionLock();

  const summary = useMemo(() => {
    const pending = requests.filter((r) => r.status === 'pending').length;
    const approved = requests.filter((r) => r.status === 'approved').length;
    const rejected = requests.filter((r) => r.status === 'rejected').length;
    const approvedTotalPkr = requests
      .filter((r) => r.status === 'approved')
      .reduce((sum, r) => sum + Number(r.feeAmountPkr || 5000), 0);
    return { pending, approved, rejected, approvedTotalPkr };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (req.userName || '').toLowerCase().includes(q) ||
        (req.userId || '').toLowerCase().includes(q) ||
        (req.userEmail || '').toLowerCase().includes(q) ||
        (req.userPhone || '').toLowerCase().includes(q) ||
        (req.tid || '').toLowerCase().includes(q) ||
        (req.id || '').toLowerCase().includes(q)
      );
    });
  }, [requests, statusFilter, searchQuery]);

  const handleApprove = async (req: AgencyRequest) => {
    setActionMessage(null);
    setActionError(null);
    await runKeyLocked(`approve:${req.id}`, async () => {
      try {
        const res = await apiApproveAgencyRequest(adminUser, req.id);
        onRequestUpdated(res.request);
        setActionMessage(
          isUr
            ? `${req.userName} کی ایجنسی فعال کر دی گئی ہے۔ ان کا ڈیش بورڈ اب "میری ایجنسی" دکھائے گا اور 7 دن کا ٹائمر شروع ہو گیا ہے۔`
            : `Approved! ${req.userName}'s Agency is now ACTIVE (30% Separate Agency Wallet + 7-day weekly target timer started).`
        );
      } catch (err: any) {
        setActionError(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const handleConfirmReject = async (req: AgencyRequest) => {
    setActionMessage(null);
    setActionError(null);
    await runKeyLocked(`reject:${req.id}`, async () => {
      try {
        const res = await apiRejectAgencyRequest(adminUser, req.id, rejectReason.trim() || undefined);
        onRequestUpdated(res.request);
        setRejectingId(null);
        setRejectReason('');
        setActionMessage(
          res.request.walletRefunded
            ? isUr
              ? `${req.userName} کی درخواست مسترد کر دی گئی اور 5,000 روپے ان کے مین والٹ میں واپس کر دیے گئے۔`
              : `Rejected ${req.userName}'s request and safely refunded Rs. ${Number(req.feeAmountPkr || 5000).toLocaleString()} back to their Main Wallet.`
            : isUr
            ? `${req.userName} کی ایجنسی درخواست مسترد کر دی گئی۔`
            : `Rejected ${req.userName}'s Agency Request.`
        );
      } catch (err: any) {
        setActionError(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  return (
    <div className="space-y-5" data-testid="admin-agency-requests-panel">
      {/* Header Banner */}
      <div className="rounded-3xl border border-[#d4af37]/40 bg-gradient-to-br from-[#0b2b1a] via-[#0a2618] to-[#06180f] p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/30">
              <Crown className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-[#f3df88] font-serif">
                {isUr ? 'ایجنسی درخواستیں (Rs. 5,000)' : 'Agency Requests (Rs. 5,000)'}
              </h2>
              <p className="text-xs text-[#f4efe6]/75 mt-0.5 leading-relaxed">
                {isUr
                  ? 'صارفین کی 5,000 روپے ایجنسی درخواستیں منظور یا مسترد کریں۔ منظوری پر 30% علیحدہ ایجنسی والٹ اور 7 دن کا ہفتہ وار ہدف فوراً شروع ہو جاتا ہے۔'
                  : 'Review and approve Rs. 5,000 Join Agency requests. Approving activates 30% separate Agency Commission Wallet & starts the 7-day weekly 1-purchase timer immediately.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#d4af37]/50 bg-[#051a10] px-3.5 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] hover:bg-[#0f3422] transition-all cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isUr ? 'ریفریش کریں' : 'Refresh'}</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-amber-500/35 bg-[#051a10]/80 p-3">
            <div className="text-[11px] font-bold uppercase text-amber-300/80">
              {isUr ? 'زیرِ التواء' : 'Pending'}
            </div>
            <div className="mt-1 text-2xl font-black font-mono text-amber-300">
              {summary.pending}
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-500/35 bg-[#051a10]/80 p-3">
            <div className="text-[11px] font-bold uppercase text-emerald-300/80">
              {isUr ? 'منظور شدہ' : 'Approved'}
            </div>
            <div className="mt-1 text-2xl font-black font-mono text-emerald-300">
              {summary.approved}
            </div>
          </div>
          <div className="rounded-2xl border border-rose-500/30 bg-[#051a10]/80 p-3">
            <div className="text-[11px] font-bold uppercase text-rose-300/80">
              {isUr ? 'مسترد شدہ' : 'Rejected'}
            </div>
            <div className="mt-1 text-2xl font-black font-mono text-rose-300">
              {summary.rejected}
            </div>
          </div>
          <div className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/80 p-3">
            <div className="text-[11px] font-bold uppercase text-[#f3df88]/80">
              {isUr ? 'منظور شدہ فیس' : 'Approved Fees'}
            </div>
            <div className="mt-1 text-xl font-black font-mono text-[#f3df88]">
              Rs. {summary.approvedTotalPkr.toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Alerts */}
      {actionMessage && (
        <div className="flex items-start justify-between gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/70 px-4 py-3 text-xs text-emerald-100">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
            <span>{actionMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {actionError && (
        <div className="flex items-start justify-between gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/70 px-4 py-3 text-xs text-rose-100">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#d4af37]/30 bg-[#0a2618] p-1">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                statusFilter === status
                  ? 'bg-[#d4af37] text-[#051a10] shadow-sm'
                  : 'text-[#f4efe6]/75 hover:text-[#f3df88]'
              }`}
            >
              {status === 'all'
                ? isUr
                  ? `سب (${requests.length})`
                  : `All (${requests.length})`
                : status === 'pending'
                ? isUr
                  ? `زیرِ التواء (${summary.pending})`
                  : `Pending (${summary.pending})`
                : status === 'approved'
                ? isUr
                  ? `منظور شدہ (${summary.approved})`
                  : `Approved (${summary.approved})`
                : isUr
                ? `مسترد (${summary.rejected})`
                : `Rejected (${summary.rejected})`}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#d4af37]/70" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isUr ? 'نام، یوزر آئی ڈی، فون یا TID تلاش کریں...' : 'Search name, User ID, phone, or TID...'
            }
            className="w-full rounded-xl border border-[#d4af37]/35 bg-[#051a10] pl-9 pr-3 py-2 text-xs text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
          />
        </div>
      </div>

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <div className="rounded-3xl border border-[#d4af37]/25 bg-[#0a2618]/80 p-8 text-center">
          <Crown className="mx-auto h-10 w-10 text-[#d4af37]/50 mb-3" />
          <div className="text-sm font-bold text-[#f3df88]">
            {isUr ? 'کوئی ایجنسی درخواست موجود نہیں ہے' : 'No Agency Requests Found'}
          </div>
          <p className="mt-1 text-xs text-[#f4efe6]/60">
            {isUr
              ? 'جب کوئی صارف 5,000 روپے ایجنسی فیس جمع کروائے گا تو درخواست یہاں ظاہر ہوگی۔'
              : 'When a user submits a Rs. 5,000 Join Agency request, it will appear here for review.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((req) => {
            const approving = isReqLocked(`approve:${req.id}`);
            const rejecting = isReqLocked(`reject:${req.id}`);
            const isRejectBoxOpen = rejectingId === req.id;

            return (
              <div
                key={req.id}
                className={`rounded-3xl border p-4 sm:p-5 shadow-lg transition-all ${
                  req.status === 'pending'
                    ? 'border-amber-400/50 bg-gradient-to-br from-[#0e2d1d] to-[#081f13]'
                    : req.status === 'approved'
                    ? 'border-emerald-500/40 bg-[#0a2618]/90'
                    : 'border-rose-500/35 bg-[#1a0d10]/70'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  {/* Left: Applicant & Payment Details */}
                  <div className="space-y-3 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase ${
                          req.status === 'pending'
                            ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                            : req.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                        }`}
                      >
                        {req.status === 'pending' && <Clock className="h-3 w-3" />}
                        {req.status === 'approved' && <CheckCircle2 className="h-3 w-3" />}
                        {req.status === 'rejected' && <XCircle className="h-3 w-3" />}
                        {req.status === 'pending'
                          ? isUr
                            ? 'زیرِ التواء'
                            : 'Pending'
                          : req.status === 'approved'
                          ? isUr
                            ? 'منظور شدہ'
                            : 'Approved'
                          : isUr
                          ? 'مسترد شدہ'
                          : 'Rejected'}
                      </span>

                      <span className="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/15 px-2.5 py-0.5 text-[11px] font-black font-mono text-[#f3df88]">
                        Rs. {Number(req.feeAmountPkr || 5000).toLocaleString()}
                      </span>

                      <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#051a10]/80 px-2.5 py-0.5 text-[11px] font-bold text-[#f4efe6]/85">
                        {req.paymentMethod === 'main_wallet' ? (
                          <>
                            <Wallet className="h-3 w-3 text-[#d4af37]" />
                            <span>
                              {isUr ? 'مین والٹ سے کٹوتی' : 'Main Wallet Balance'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Smartphone className="h-3 w-3 text-[#d4af37]" />
                            <span>
                              {isUr ? 'جاز کیش مرچنٹ' : 'JazzCash Merchant'}
                            </span>
                          </>
                        )}
                      </span>

                      <span className="text-[11px] font-mono text-[#f4efe6]/50">
                        {req.id}
                      </span>
                    </div>

                    {/* Applicant Info Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="flex items-center gap-2 text-[#f4efe6]">
                        <User className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                        <span className="font-bold truncate">{req.userName}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[#f4efe6]/80 font-mono">
                        <Hash className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                        <span className="truncate">ID: {req.userId}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[#f4efe6]/80">
                        <Mail className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                        <span className="truncate">{req.userEmail || '—'}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[#f4efe6]/80 font-mono">
                        <Phone className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                        <span className="truncate">{req.userPhone || '—'}</span>
                      </div>
                    </div>

                    {/* Payment Verification Details */}
                    <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/75 p-3 text-xs space-y-1.5">
                      {req.paymentMethod === 'main_wallet' ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-emerald-300 font-bold">
                            {isUr
                              ? '✓ 5,000 روپے صارف کے مین والٹ سے محفوظ طریقے سے منہا ہو چکے ہیں۔'
                              : '✓ Rs. 5,000 safely deducted from user Main Wallet upon submission.'}
                          </span>
                          {req.walletRefunded && (
                            <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                              {isUr ? 'والٹ میں واپس کر دیے گئے' : 'Refunded to Main Wallet'}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <span className="text-[#f4efe6]/55">
                              {isUr ? 'مرچنٹ اکاؤنٹ: ' : 'Merchant Account: '}
                            </span>
                            <span className="font-bold text-[#f3df88]">
                              {req.paymentAccountTitle || 'JazzCash Merchant'}{' '}
                              {req.paymentAccountNumber ? `(${req.paymentAccountNumber})` : ''}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#f4efe6]/55">TID / Ref: </span>
                            <span className="font-mono font-black text-emerald-300">
                              {req.tid || '—'}
                            </span>
                          </div>
                          {(req.senderName || req.senderNumber) && (
                            <div className="sm:col-span-2">
                              <span className="text-[#f4efe6]/55">
                                {isUr ? 'بھیجنے والا: ' : 'Sender: '}
                              </span>
                              <span className="font-semibold text-[#f4efe6]">
                                {[req.senderName, req.senderNumber].filter(Boolean).join(' • ')}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px] text-[#f4efe6]/55">
                        <span>
                          {isUr ? 'جمع کروایا گیا: ' : 'Submitted: '}
                          {req.submittedAt ? new Date(req.submittedAt).toLocaleString() : '—'}
                        </span>
                        {req.processedAt && (
                          <span>
                            {isUr ? 'فیصلہ: ' : 'Processed: '}
                            {new Date(req.processedAt).toLocaleString()}
                            {req.processedBy ? ` (${req.processedBy})` : ''}
                          </span>
                        )}
                      </div>

                      {req.adminNote && (
                        <div className="text-[11px] text-[#f3df88]/85 pt-0.5">
                          <span className="font-bold">{isUr ? 'نوٹ: ' : 'Note: '}</span>
                          {req.adminNote}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Proof Slip + Action Buttons */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0 lg:w-52">
                    {req.proofSlipUrl ? (
                      <button
                        type="button"
                        onClick={() => setZoomSlipUrl(req.proofSlipUrl!)}
                        className="group relative h-28 w-full sm:w-36 lg:w-full overflow-hidden rounded-2xl border border-[#d4af37]/40 bg-[#051a10] cursor-pointer"
                      >
                        <img
                          src={req.proofSlipUrl}
                          alt="Agency Payment Proof"
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[#d4af37] px-2.5 py-1 text-[11px] font-black text-[#051a10]">
                            <ZoomIn className="h-3.5 w-3.5" />
                            {isUr ? 'بڑا دیکھیں' : 'View Slip'}
                          </span>
                        </div>
                      </button>
                    ) : req.paymentMethod === 'jazzcash_merchant' ? (
                      <div className="flex h-20 w-full items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#051a10]/60 text-[11px] text-[#f4efe6]/50">
                        <ImageIcon className="h-4 w-4" />
                        <span>{isUr ? 'رسید موجود نہیں' : 'No slip attached'}</span>
                      </div>
                    ) : null}

                    {req.status === 'pending' && (
                      <div className="flex flex-col gap-2 w-full">
                        <button
                          type="button"
                          onClick={() => handleApprove(req)}
                          disabled={approving || rejecting}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] px-4 py-2.5 text-xs font-black text-[#051a10] shadow-md hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                        >
                          {approving ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Check className="h-4 w-4" />
                          )}
                          <span>{isUr ? 'منظور کریں (فعال)' : 'Accept / Approve'}</span>
                        </button>

                        {!isRejectBoxOpen ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingId(req.id);
                              setRejectReason('');
                            }}
                            disabled={approving || rejecting}
                            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-950/60 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-900/70 transition-all cursor-pointer disabled:opacity-60"
                          >
                            <XCircle className="h-4 w-4" />
                            <span>{isUr ? 'مسترد کریں' : 'Reject'}</span>
                          </button>
                        ) : (
                          <div className="rounded-2xl border border-rose-500/45 bg-[#1c0c10] p-2.5 space-y-2">
                            <input
                              type="text"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder={
                                isUr ? 'وجہ لکھیں (اختیاری)...' : 'Rejection reason (optional)...'
                              }
                              className="w-full rounded-lg border border-rose-500/35 bg-[#0a0507] px-2.5 py-1.5 text-[11px] text-rose-100 placeholder-rose-300/40 focus:outline-none focus:border-rose-400"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleConfirmReject(req)}
                                disabled={rejecting}
                                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-rose-500 cursor-pointer disabled:opacity-60"
                              >
                                {rejecting ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <XCircle className="h-3 w-3" />
                                )}
                                <span>{isUr ? 'تصدیق' : 'Confirm Reject'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setRejectingId(null)}
                                className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-[#f4efe6]/70 hover:text-white cursor-pointer"
                              >
                                {isUr ? 'منسوخ' : 'Cancel'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Zoom Slip Lightbox */}
      {zoomSlipUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setZoomSlipUrl(null)}
        >
          <div
            className="relative max-w-2xl w-full rounded-3xl border border-[#d4af37]/50 bg-[#051a10] p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomSlipUrl(null)}
              className="absolute right-3 top-3 z-10 rounded-full bg-black/70 p-2 text-[#f3df88] hover:bg-black cursor-pointer"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={zoomSlipUrl}
              alt="Agency Payment Proof Full View"
              className="max-h-[80vh] w-full object-contain rounded-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
