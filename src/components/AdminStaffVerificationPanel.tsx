import React, { useMemo, useState } from 'react';
import { StaffVerificationRecord, UserAccount } from '../types/farm';
import { apiReviewStaffVerification, getFriendlyErrorMessage } from '../services/api';
import {
  mergeStaffVerificationEntries,
  summarizeVerificationCounts,
  detectDuplicateVerificationFlags,
  getVerificationStatusLabel,
} from '../utils/staffVerificationRules';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  RefreshCw,
  Loader2,
  UserCheck,
  ZoomIn,
  Camera,
  Image as ImageIcon,
  Phone,
  Mail,
} from 'lucide-react';

interface AdminStaffVerificationPanelProps {
  adminUser: UserAccount;
  staffMembers: UserAccount[];
  verificationRecords: StaffVerificationRecord[];
  lang: 'en' | 'ur';
  isRefreshing: boolean;
  onRefresh: () => void;
  onReviewed: (record: StaffVerificationRecord, updatedStaff: UserAccount) => void;
}

type VerifFilter = 'pending_verification' | 'pending_profile' | 'verified' | 'rejected' | 'all';

export const AdminStaffVerificationPanel: React.FC<AdminStaffVerificationPanelProps> = ({
  adminUser,
  staffMembers,
  verificationRecords,
  lang,
  isRefreshing,
  onRefresh,
  onReviewed,
}) => {
  const isUr = lang === 'ur';
  const [filter, setFilter] = useState<VerifFilter>('all');
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [zoomImage, setZoomImage] = useState<{ url: string; label: string } | null>(null);

  const mergedRecords = useMemo(
    () => mergeStaffVerificationEntries(staffMembers, verificationRecords),
    [staffMembers, verificationRecords]
  );

  const summary = useMemo(() => summarizeVerificationCounts(mergedRecords), [mergedRecords]);

  const filteredRecords = useMemo(() => {
    if (filter === 'all') return mergedRecords;
    return mergedRecords.filter((r) => r.status === filter);
  }, [mergedRecords, filter]);

  const handleDecision = async (staffId: string, decision: 'verified' | 'rejected') => {
    setFeedback(null);
    setBusyStaffId(staffId);
    try {
      const reason = decision === 'rejected' ? rejectionReasons[staffId] || '' : '';
      const res = await apiReviewStaffVerification(adminUser, staffId, decision, reason);
      onReviewed(res.record, res.updatedStaffUser);
      setFeedback({
        type: 'success',
        text:
          decision === 'verified'
            ? isUr
              ? `${res.record.staffName} کو کامیابی سے تصدیق شدہ قرار دے دیا گیا ہے۔ اب وہ SOS قطار استعمال کر سکتے ہیں۔`
              : `${res.record.staffName} has been verified and unlocked for SOS Queue access.`
            : isUr
            ? `${res.record.staffName} کی تصدیق مسترد کر دی گئی ہے۔ دوبارہ جمع کروانے تک SOS بند رہے گا۔`
            : `${res.record.staffName}'s verification was rejected. SOS access remains blocked until re-submitted.`,
      });
      if (decision === 'rejected') {
        setRejectionReasons((prev) => ({ ...prev, [staffId]: '' }));
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: getFriendlyErrorMessage(err, lang),
      });
    } finally {
      setBusyStaffId(null);
    }
  };

  return (
    <div data-testid="admin-staff-verification-panel" className="space-y-5">
      {/* Header & Summary */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-gradient-to-br from-[#0d3320] via-[#0a2618] to-[#051a10] p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/45 text-[#d4af37]">
              <ShieldCheck className="h-5.5 w-5.5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-[#f3df88] font-serif">
                {isUr ? 'اسٹاف شناختی تصدیق (Face Verification)' : 'Staff Verification'}
              </h2>
              <p className="text-xs text-[#f4efe6]/70 mt-0.5">
                {isUr
                  ? 'پروفائل تصویر اور لائیو کیمرہ سیلفی کا موازنہ کر کے منظور یا مسترد کریں۔'
                  : 'Compare Profile Photo vs. Live Camera Selfie side-by-side before granting SOS Queue access.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3.5 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50 self-start"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-amber-400/35 bg-[#051a10]/85 p-3">
            <span className="block text-[10px] font-bold uppercase text-amber-300">
              {isUr ? 'تصدیق زیرِ التواء' : 'Pending Review'}
            </span>
            <span className="text-2xl font-black font-mono text-amber-200">
              {summary.pendingVerification}
            </span>
          </div>
          <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/85 p-3">
            <span className="block text-[10px] font-bold uppercase text-[#d4af37]">
              {isUr ? 'پروفائل نامکمل' : 'Pending Profile'}
            </span>
            <span className="text-2xl font-black font-mono text-[#f3df88]">
              {summary.pendingProfile}
            </span>
          </div>
          <div className="rounded-2xl border border-emerald-400/35 bg-[#051a10]/85 p-3">
            <span className="block text-[10px] font-bold uppercase text-emerald-300">
              {isUr ? 'تصدیق شدہ' : 'Verified'}
            </span>
            <span className="text-2xl font-black font-mono text-emerald-200">
              {summary.verified}
            </span>
          </div>
          <div className="rounded-2xl border border-rose-400/35 bg-[#051a10]/85 p-3">
            <span className="block text-[10px] font-bold uppercase text-rose-300">
              {isUr ? 'مسترد / پرچم زدہ' : 'Rejected'}
            </span>
            <span className="text-2xl font-black font-mono text-rose-200">
              {summary.rejected}
            </span>
          </div>
        </div>

        {/* Filter Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {(
            [
              { id: 'all', label: isUr ? `سب (${summary.totalStaff})` : `All (${summary.totalStaff})` },
              {
                id: 'pending_verification',
                label: isUr
                  ? `زیرِ جائزہ (${summary.pendingVerification})`
                  : `Pending Review (${summary.pendingVerification})`,
              },
              {
                id: 'pending_profile',
                label: isUr
                  ? `پروفائل باقی (${summary.pendingProfile})`
                  : `Pending Profile (${summary.pendingProfile})`,
              },
              { id: 'verified', label: isUr ? `تصدیق شدہ (${summary.verified})` : `Verified (${summary.verified})` },
              { id: 'rejected', label: isUr ? `مسترد (${summary.rejected})` : `Rejected (${summary.rejected})` },
            ] as Array<{ id: VerifFilter; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-black transition-all cursor-pointer ${
                filter === item.id
                  ? 'bg-[#d4af37] text-[#051a10] shadow-md'
                  : 'border border-[#d4af37]/30 bg-[#051a10]/70 text-[#f4efe6]/75 hover:text-[#f4efe6]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-500/50 bg-emerald-950/65 text-emerald-100'
              : 'border-rose-500/50 bg-rose-950/65 text-rose-100'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Records List */}
      {filteredRecords.length === 0 ? (
        <div className="rounded-3xl border border-[#d4af37]/25 bg-[#0a2618]/60 p-10 text-center space-y-2">
          <UserCheck className="h-8 w-8 mx-auto text-[#d4af37]/50" />
          <p className="text-sm font-bold text-[#f4efe6]/80">
            {isUr ? 'اس فلٹر میں کوئی اسٹاف ریکارڈ نہیں ہے' : 'No staff records in this filter'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRecords.map((rec) => {
            const label = getVerificationStatusLabel(rec.status);
            const dupFlags = detectDuplicateVerificationFlags(rec, mergedRecords);
            const isBusy = busyStaffId === rec.staffId;

            const statusBadgeClass =
              rec.status === 'verified'
                ? 'border-emerald-400/50 bg-emerald-950/75 text-emerald-200'
                : rec.status === 'pending_verification'
                ? 'border-amber-400/50 bg-amber-950/75 text-amber-200'
                : rec.status === 'rejected'
                ? 'border-rose-400/50 bg-rose-950/75 text-rose-200'
                : 'border-[#d4af37]/40 bg-[#051a10] text-[#f3df88]';

            return (
              <div
                key={rec.staffId}
                data-testid={`staff-verif-card-${rec.staffId}`}
                className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 shadow-lg space-y-4"
              >
                {/* Staff Meta Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/20 pb-3.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-black text-[#f4efe6]">{rec.staffName}</h3>
                      <span className="rounded-lg bg-[#051a10] border border-[#d4af37]/25 px-2 py-0.5 text-[10px] font-mono text-[#f3df88]">
                        {rec.staffId}
                      </span>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${statusBadgeClass}`}>
                        {rec.status === 'verified' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : rec.status === 'rejected' ? (
                          <XCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {isUr ? label.ur : label.en}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#f4efe6]/70 font-mono">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3 text-[#d4af37]" />
                        {rec.staffEmail}
                      </span>
                      {rec.staffPhone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 text-[#d4af37]" />
                          {rec.staffPhone}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-[11px] text-[#f4efe6]/55 font-mono sm:text-right space-y-0.5">
                    {rec.submittedAt && (
                      <div>
                        {isUr ? 'جمع:' : 'Submitted:'} {new Date(rec.submittedAt).toLocaleString()}
                      </div>
                    )}
                    {rec.reviewedAt && (
                      <div>
                        {isUr ? 'جائزہ:' : 'Reviewed:'} {new Date(rec.reviewedAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Non-blocking Duplicate Face / Photo Review Warning Badge */}
                {dupFlags.length > 0 && (
                  <div className="rounded-2xl border border-amber-400/55 bg-amber-950/65 p-3 flex items-start gap-2.5 text-xs text-amber-100">
                    <AlertTriangle className="h-4.5 w-4.5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-black text-amber-200">
                        {isUr
                          ? 'انتباہ: ممکنہ ڈپلیکیٹ تصویر (دستی جائزہ لیں — خودکار پابندی نہیں)'
                          : 'Duplicate Photo Warning — Manual Review Flag (No Auto-Ban)'}
                      </p>
                      {dupFlags.map((flag, idx) => (
                        <p key={idx} className="text-[11px] leading-relaxed">
                          • {isUr ? flag.reasonUr : flag.reasonEn}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {/* Side-by-Side Comparison */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/80 p-3 space-y-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-[#d4af37]">
                      <ImageIcon className="h-3.5 w-3.5" />
                      {isUr ? 'پروفائل تصویر (Uploaded Profile)' : 'Profile Photo (Uploaded)'}
                    </span>
                    <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#d4af37]/20 bg-black/45 flex items-center justify-center relative group">
                      {rec.profilePhotoUrl ? (
                        <>
                          <img
                            src={rec.profilePhotoUrl}
                            alt={`${rec.staffName} profile`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setZoomImage({
                                url: rec.profilePhotoUrl!,
                                label: `${rec.staffName} — Profile Photo`,
                              })
                            }
                            className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer"
                          >
                            <ZoomIn className="h-3 w-3" />
                            {isUr ? 'بڑا کریں' : 'Zoom'}
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-[#f4efe6]/45">
                          {isUr ? 'ابھی اپ لوڈ نہیں ہوئی' : 'Not uploaded yet'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-emerald-400/30 bg-[#051a10]/80 p-3 space-y-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-emerald-300">
                      <Camera className="h-3.5 w-3.5" />
                      {isUr ? 'لائیو کیمرہ سیلفی (Live Capture)' : 'Live Camera Capture'}
                    </span>
                    <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-emerald-400/20 bg-black/45 flex items-center justify-center relative group">
                      {rec.liveCaptureUrl ? (
                        <>
                          <img
                            src={rec.liveCaptureUrl}
                            alt={`${rec.staffName} live capture`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setZoomImage({
                                url: rec.liveCaptureUrl!,
                                label: `${rec.staffName} — Live Capture`,
                              })
                            }
                            className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer"
                          >
                            <ZoomIn className="h-3 w-3" />
                            {isUr ? 'بڑا کریں' : 'Zoom'}
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-[#f4efe6]/45">
                          {isUr ? 'ابھی کیپچر نہیں ہوئی' : 'Not captured yet'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Previous Rejection Reason */}
                {rec.rejectionReason && rec.status === 'rejected' && (
                  <p className="text-[11px] text-rose-200 bg-rose-950/50 border border-rose-500/30 rounded-xl px-3 py-2">
                    <span className="font-black">
                      {isUr ? 'مسترد کرنے کی وجہ:' : 'Rejection Reason:'}
                    </span>{' '}
                    {rec.rejectionReason}
                  </p>
                )}

                {/* Admin Decision Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-[#d4af37]/20">
                  <input
                    type="text"
                    value={rejectionReasons[rec.staffId] || ''}
                    onChange={(e) =>
                      setRejectionReasons((prev) => ({
                        ...prev,
                        [rec.staffId]: e.target.value,
                      }))
                    }
                    placeholder={
                      isUr
                        ? 'مسترد کرنے کی اختیاری وجہ (مثلاً تصویر دھندلی ہے)...'
                        : 'Optional rejection reason (e.g., blurry selfie, face mismatch)...'
                    }
                    className="flex-1 rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2.5 text-xs text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
                  />

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`admin-verify-staff-btn-${rec.staffId}`}
                      disabled={isBusy || rec.status === 'verified'}
                      onClick={() => handleDecision(rec.staffId, 'verified')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-[#051a10] hover:bg-emerald-400 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>{isUr ? 'تصدیق کریں (Verify)' : 'Verify'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`admin-reject-staff-btn-${rec.staffId}`}
                      disabled={isBusy}
                      onClick={() => handleDecision(rec.staffId, 'rejected')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-950/75 px-4 py-2.5 text-xs font-black text-rose-200 hover:bg-rose-800/75 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>{isUr ? 'مسترد کریں (Reject)' : 'Reject'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox */}
      {zoomImage && (
        <div
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomImage(null)}
        >
          <div className="relative max-w-3xl w-full flex flex-col items-center gap-3">
            <div className="w-full flex items-center justify-between text-[#f3df88] text-xs font-black">
              <span>{zoomImage.label}</span>
              <button
                type="button"
                onClick={() => setZoomImage(null)}
                className="rounded-xl bg-[#0a2618] border border-[#d4af37]/50 px-3 py-1.5 cursor-pointer"
              >
                {isUr ? 'بند کریں' : 'Close'}
              </button>
            </div>
            <img
              src={zoomImage.url}
              alt={zoomImage.label}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[82vh] w-auto max-w-full rounded-2xl border border-[#d4af37]/45 shadow-2xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
