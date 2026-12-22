import React, { useState, useRef, useEffect, useCallback } from 'react';
import { StaffVerificationRecord, UserAccount } from '../types/farm';
import { apiSubmitStaffVerification, getFriendlyErrorMessage } from '../services/api';
import {
  uploadStaffImageWithProgress,
  captureVideoFrameAndUpload,
  UploadedStaffImageResult,
} from '../utils/staffMediaUpload';
import {
  getStaffVerificationStatus,
  evaluateStaffVerificationSubmission,
} from '../utils/staffVerificationRules';
import {
  ShieldAlert,
  Camera,
  Upload,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Loader2,
  AlertCircle,
  MessageSquare,
  RotateCcw,
  UserCheck,
  Sparkles,
} from 'lucide-react';

interface StaffFaceVerificationGateProps {
  staffUser: UserAccount;
  verificationRecord: StaffVerificationRecord | null;
  lang: 'en' | 'ur';
  onSubmitted: (updatedUser: UserAccount, record: StaffVerificationRecord) => void;
  onOpenContactAdmin: () => void;
}

export const StaffFaceVerificationGate: React.FC<StaffFaceVerificationGateProps> = ({
  staffUser,
  verificationRecord,
  lang,
  onSubmitted,
  onOpenContactAdmin,
}) => {
  const isUr = lang === 'ur';
  const effectiveStatus = verificationRecord?.status || getStaffVerificationStatus(staffUser);
  const rejectionReason =
    verificationRecord?.rejectionReason || staffUser.verificationRejectionReason || '';

  const [isEditingResubmit, setIsEditingResubmit] = useState(
    effectiveStatus === 'pending_profile' || effectiveStatus === 'rejected'
  );

  // Sync editing mode when status transitions from Admin live review
  useEffect(() => {
    if (effectiveStatus === 'pending_profile' || effectiveStatus === 'rejected') {
      setIsEditingResubmit(true);
    } else if (effectiveStatus === 'pending_verification') {
      setIsEditingResubmit(false);
    }
  }, [effectiveStatus]);

  // Step A: Profile Photo
  const [profilePhoto, setProfilePhoto] = useState<UploadedStaffImageResult | null>(
    verificationRecord?.profilePhotoUrl || staffUser.profilePhotoUrl
      ? {
          url: verificationRecord?.profilePhotoUrl || staffUser.profilePhotoUrl || '',
          storedVia: 'server',
          sizeBytes: verificationRecord?.profilePhotoSizeBytes || 0,
          previewDataUrl: verificationRecord?.profilePhotoUrl || staffUser.profilePhotoUrl || '',
          perceptualHash: verificationRecord?.profilePhotoHash || '',
        }
      : null
  );
  const [uploadingProfile, setUploadingProfile] = useState(false);
  const [profileProgress, setProfileProgress] = useState(0);
  const profileInputRef = useRef<HTMLInputElement | null>(null);

  // Step B: Live Camera Capture
  const [liveCapture, setLiveCapture] = useState<UploadedStaffImageResult | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [capturingSnapshot, setCapturingSnapshot] = useState(false);
  const [liveProgress, setLiveProgress] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleProfilePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (profileInputRef.current) profileInputRef.current.value = '';
    if (!file) return;

    setErrorMsg(null);
    setSuccessMsg(null);
    setUploadingProfile(true);
    setProfileProgress(5);
    try {
      const uploaded = await uploadStaffImageWithProgress(
        file,
        'staff-verification',
        (pct) => setProfileProgress(pct)
      );
      setProfilePhoto(uploaded);
    } catch (err: any) {
      setErrorMsg(err?.message || (isUr ? 'تصویر اپ لوڈ نہ ہو سکی۔' : 'Could not upload profile photo.'));
    } finally {
      setUploadingProfile(false);
      setProfileProgress(0);
    }
  };

  const triggerAutoSnapshot = useCallback(async () => {
    if (!videoRef.current) return;
    setCapturingSnapshot(true);
    setLiveProgress(10);
    setErrorMsg(null);
    try {
      const captured = await captureVideoFrameAndUpload(
        videoRef.current,
        (pct) => setLiveProgress(pct),
        true
      );
      setLiveCapture(captured);
      stopCamera();
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isUr
            ? 'لائیو تصویر محفوظ نہیں ہو سکی۔ دوبارہ کوشش کریں۔'
            : 'Could not capture live camera snapshot. Please try again.')
      );
      stopCamera();
    } finally {
      setCapturingSnapshot(false);
      setLiveProgress(0);
    }
  }, [isUr, stopCamera]);

  const startLiveCameraAndAutoCapture = async () => {
    setErrorMsg(null);
    setCameraError(null);
    setLiveCapture(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        isUr
          ? 'آپ کے براؤزر میں لائیو کیمرہ دستیاب نہیں ہے۔ براہِ کرم Chrome/Safari HTTPS پر کھولیں۔'
          : 'Live camera is unavailable in this browser. Please open over HTTPS in Chrome or Safari.'
      );
      return;
    }

    setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setCameraActive(true);
      setCameraStarting(false);

      // Attach stream on next frame once <video> mounts
      window.requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });

      // Brief 3-second liveness countdown before automatic snapshot capture
      let remaining = 3;
      setCountdown(remaining);
      countdownTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
          setCountdown(remaining);
        } else {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setCountdown(0);
          triggerAutoSnapshot();
        }
      }, 1000);
    } catch (err: any) {
      setCameraStarting(false);
      const isDenied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setCameraError(
        isDenied
          ? isUr
            ? 'کیمرہ کی اجازت نہیں ملی۔ براؤزر سیٹنگز میں کیمرہ Allow کریں اور دوبارہ کوشش کریں۔'
            : 'Camera permission was denied. Please allow camera access in browser settings and try again.'
          : isUr
          ? 'لائیو کیمرہ شروع نہ ہو سکا۔ براہِ کرم دوبارہ کوشش کریں یا ایڈمن سے رابطہ کریں۔'
          : 'Could not start live camera. Ensure your device has a working front camera or contact Admin.'
      );
    }
  };

  const handleSubmitVerification = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const validation = evaluateStaffVerificationSubmission({
      profilePhotoUrl: profilePhoto?.url,
      liveCaptureUrl: liveCapture?.url,
    });
    if (!validation.valid) {
      setErrorMsg(isUr ? validation.errorUr || validation.errorEn || '' : validation.errorEn || '');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiSubmitStaffVerification(staffUser, {
        profilePhotoUrl: profilePhoto!.url,
        liveCaptureUrl: liveCapture!.url,
        profilePhotoHash: profilePhoto!.perceptualHash,
        liveCaptureHash: liveCapture!.perceptualHash,
        profilePhotoSizeBytes: profilePhoto!.sizeBytes,
        liveCaptureSizeBytes: liveCapture!.sizeBytes,
      });
      setSuccessMsg(
        isUr
          ? 'آپ کی پروفائل تصویر اور لائیو سیلفی ایڈمن کی تصدیق کے لیے جمع ہو گئی ہے۔ منظوری کے بعد SOS قطار خودکار کھل جائے گی۔'
          : 'Your profile photo and live selfie have been submitted for Admin review. Your SOS Queue will unlock automatically once approved.'
      );
      setIsEditingResubmit(false);
      onSubmitted(res.updatedUser, res.record);
    } catch (err: any) {
      setErrorMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSubmitting(false);
    }
  };

  const canSubmit = Boolean(profilePhoto?.url && liveCapture?.url) && !isSubmitting && !uploadingProfile && !capturingSnapshot;

  // Waiting-for-review state (unless user clicked Re-upload)
  if (effectiveStatus === 'pending_verification' && !isEditingResubmit) {
    return (
      <div
        data-testid="staff-verification-pending-view"
        className="rounded-3xl border-2 border-amber-400/45 bg-gradient-to-br from-[#0d3320] via-[#0a2618] to-[#051a10] p-6 sm:p-8 shadow-2xl space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-950/60 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200 mb-1.5">
                {isUr ? 'تصدیق زیرِ جائزہ ہے' : 'Pending Admin Verification'}
              </span>
              <h3 className="text-lg sm:text-xl font-black text-[#f3df88] font-serif">
                {isUr
                  ? 'آپ کی شناختی تصاویر ایڈمن کو موصول ہو چکی ہیں'
                  : 'Verification Submitted — Awaiting Admin Approval'}
              </h3>
              <p className="text-xs text-[#f4efe6]/75 mt-1 leading-relaxed max-w-2xl">
                {isUr
                  ? 'سیکیورٹی کے لیے SOS میسنجر قطار صرف ایڈمن کی تصدیق کے بعد کھلتی ہے۔ یہ اسکرین خودکار طور پر اپ ڈیٹ ہو جائے گی۔'
                  : 'For platform security, the SOS Messenger Queue stays locked until Admin verifies your Profile Photo against your Live Camera Selfie. This page updates automatically once approved.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenContactAdmin}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#d4af37]/50 bg-[#051a10] px-4 py-2.5 text-xs font-black text-[#f3df88] hover:border-[#d4af37] cursor-pointer shrink-0"
          >
            <MessageSquare className="h-4 w-4 text-[#d4af37]" />
            <span>{isUr ? 'ایڈمن سے رابطہ کریں' : 'Contact Admin'}</span>
          </button>
        </div>

        {(verificationRecord?.profilePhotoUrl || verificationRecord?.liveCaptureUrl || staffUser.profilePhotoUrl) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/80 p-3.5 space-y-2">
              <span className="text-[11px] font-bold text-[#d4af37]">
                {isUr ? 'پروفائل تصویر (Step A)' : 'Profile Photo (Step A)'}
              </span>
              <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#d4af37]/25 bg-black/40 flex items-center justify-center">
                <img
                  src={verificationRecord?.profilePhotoUrl || staffUser.profilePhotoUrl}
                  alt="Submitted profile"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-400/30 bg-[#051a10]/80 p-3.5 space-y-2">
              <span className="text-[11px] font-bold text-emerald-300">
                {isUr ? 'لائیو کیمرہ سیلفی (Step B)' : 'Live Camera Selfie (Step B)'}
              </span>
              <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-emerald-400/25 bg-black/40 flex items-center justify-center">
                <img
                  src={verificationRecord?.liveCaptureUrl || staffUser.liveCaptureUrl}
                  alt="Live capture"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-[#f4efe6]/55 font-mono">
            {verificationRecord?.submittedAt
              ? `${isUr ? 'جمع کروایا گیا:' : 'Submitted:'} ${new Date(verificationRecord.submittedAt).toLocaleString()}`
              : ''}
          </span>
          <button
            type="button"
            onClick={() => setIsEditingResubmit(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/35 bg-[#051a10] px-3.5 py-2 text-xs font-bold text-[#f4efe6]/85 hover:border-[#d4af37] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{isUr ? 'تصاویر دوبارہ اپ لوڈ کریں' : 'Re-upload Photos'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="staff-face-verification-gate"
      className="rounded-3xl border-2 border-[#d4af37]/50 bg-gradient-to-br from-[#0d3320] via-[#0a2618] to-[#051a10] p-5 sm:p-7 shadow-2xl space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#d4af37]/25 pb-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-lg shadow-[#d4af37]/20">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/45 bg-[#051a10] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#f3df88] mb-1.5">
              {isUr ? 'لازمی اسٹاف سیکیورٹی تصدیق' : 'Mandatory Staff Identity Gate'}
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-[#f3df88] font-serif">
              {isUr
                ? 'پروفائل تصویر اور لائیو چہرے کی تصدیق'
                : 'Profile Photo & Live Face Verification'}
            </h2>
            <p className="text-xs text-[#f4efe6]/75 mt-1 leading-relaxed max-w-2xl">
              {isUr
                ? 'SOS میسنجر قطار تک رسائی اور ٹکٹ حل کرنے کے لیے براہِ کرم اپنی واضح پروفائل تصویر اپ لوڈ کریں اور لائیو کیمرے سے سیلفی لیں۔'
                : 'Access to the SOS Messenger Queue is restricted to verified staff. Upload a clear profile photo (Step A) and capture a live camera selfie (Step B) for Admin approval.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenContactAdmin}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#d4af37]/45 bg-[#051a10] px-4 py-2.5 text-xs font-black text-[#f3df88] hover:border-[#d4af37] cursor-pointer shrink-0 self-start"
        >
          <MessageSquare className="h-4 w-4 text-[#d4af37]" />
          <span>{isUr ? 'ایڈمن سے رابطہ کریں' : 'Contact Admin'}</span>
        </button>
      </div>

      {/* Rejection Notice */}
      {effectiveStatus === 'rejected' && (
        <div
          data-testid="staff-verification-rejected-banner"
          className="rounded-2xl border border-rose-500/55 bg-rose-950/65 p-4 flex items-start gap-3 text-xs text-rose-100"
        >
          <XCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black text-rose-200">
              {isUr ? 'پچھلی تصدیق مسترد کر دی گئی تھی' : 'Previous Verification Was Rejected'}
            </p>
            <p className="leading-relaxed">
              {rejectionReason
                ? `${isUr ? 'ایڈمن کا تبصرہ:' : 'Admin Reason:'} ${rejectionReason}`
                : isUr
                ? 'براہِ کرم بہتر روشنی میں واضح پروفائل تصویر اور لائیو سیلفی دوبارہ جمع کروائیں۔'
                : 'Please submit a clear profile photo and well-lit live selfie again to unlock SOS access.'}
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/50 bg-rose-950/65 p-3.5 flex items-start gap-2.5 text-xs text-rose-100">
          <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-2xl border border-emerald-500/50 bg-emerald-950/65 p-3.5 flex items-start gap-2.5 text-xs text-emerald-100">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Two-Step Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* STEP A: Upload Profile Photo */}
        <div className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/85 p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#d4af37] text-[#051a10] text-xs font-black">
                A
              </span>
              <div>
                <h3 className="text-sm font-black text-[#f4efe6]">
                  {isUr ? 'پروفائل تصویر اپ لوڈ کریں' : 'Upload Profile Photo'}
                </h3>
                <p className="text-[11px] text-[#f4efe6]/60">
                  {isUr ? 'واضح چہرے والی JPG/PNG تصویر' : 'Clear front-facing JPG, PNG, or WebP'}
                </p>
              </div>
            </div>
            {profilePhoto && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/80 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                {isUr ? 'تیار' : 'Ready'}
              </span>
            )}
          </div>

          <div className="aspect-[4/3] w-full rounded-2xl border-2 border-dashed border-[#d4af37]/35 bg-[#0a2618]/70 overflow-hidden relative flex items-center justify-center">
            {profilePhoto?.previewDataUrl || profilePhoto?.url ? (
              <img
                src={profilePhoto.previewDataUrl || profilePhoto.url}
                alt="Profile preview"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="text-center px-4 space-y-2">
                <Upload className="h-9 w-9 mx-auto text-[#d4af37]/70" />
                <p className="text-xs text-[#f4efe6]/65">
                  {isUr
                    ? 'اپنی پروفائل تصویر منتخب کریں'
                    : 'Choose a clear photo of your face'}
                </p>
              </div>
            )}

            {uploadingProfile && (
              <div className="absolute inset-0 bg-black/70 backdrop-blur-xs flex flex-col items-center justify-center gap-2 p-4">
                <Loader2 className="h-6 w-6 animate-spin text-[#d4af37]" />
                <span className="text-xs font-bold text-[#f3df88]">
                  {isUr ? `اپ لوڈ ہو رہا ہے ${profileProgress}%` : `Uploading ${profileProgress}%`}
                </span>
                <div className="w-40 h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#d4af37] transition-all"
                    style={{ width: `${profileProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <input
            ref={profileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            className="hidden"
            onChange={handleProfilePhotoSelected}
          />
          <button
            type="button"
            data-testid="staff-upload-profile-photo-btn"
            disabled={uploadingProfile || isSubmitting}
            onClick={() => profileInputRef.current?.click()}
            className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl border border-[#d4af37]/50 bg-[#0a2618] px-4 py-2.5 text-xs font-black text-[#f3df88] hover:bg-[#d4af37] hover:text-[#051a10] transition-all cursor-pointer disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            <span>
              {profilePhoto
                ? isUr
                  ? 'پروفائل تصویر تبدیل کریں'
                  : 'Change Profile Photo'
                : isUr
                ? 'پروفائل تصویر منتخب کریں'
                : 'Select Profile Photo'}
            </span>
          </button>
        </div>

        {/* STEP B: Live Camera Auto-Capture */}
        <div className="rounded-2xl border border-emerald-400/35 bg-[#051a10]/85 p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-400 text-[#051a10] text-xs font-black">
                B
              </span>
              <div>
                <h3 className="text-sm font-black text-[#f4efe6]">
                  {isUr ? 'لائیو کیمرہ چہرہ تصدیق' : 'Live Camera Face Capture'}
                </h3>
                <p className="text-[11px] text-[#f4efe6]/60">
                  {isUr
                    ? 'چہرہ دائرے میں رکھیں — 3 سیکنڈ میں خودکار تصویر'
                    : 'Align face in oval — auto-captures in 3 seconds'}
                </p>
              </div>
            </div>
            {liveCapture && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/80 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                {isUr ? 'کیپچر' : 'Captured'}
              </span>
            )}
          </div>

          <div className="aspect-[4/3] w-full rounded-2xl border-2 border-dashed border-emerald-400/35 bg-black/50 overflow-hidden relative flex items-center justify-center">
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover scale-x-[-1]"
                />
                {/* Face alignment oval overlay */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <div className="h-44 w-32 sm:h-48 sm:w-36 rounded-full border-2 border-[#f3df88]/90 shadow-[0_0_0_9999px_rgba(5,26,16,0.45)]" />
                  <div className="mt-3 rounded-full bg-[#051a10]/85 border border-[#d4af37]/50 px-3 py-1 text-[11px] font-black text-[#f3df88] flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#d4af37]" />
                    <span>
                      {countdown && countdown > 0
                        ? isUr
                          ? `کیمرے میں دیکھیں اور مسکرائیں — ${countdown}`
                          : `Look straight & blink — capturing in ${countdown}...`
                        : isUr
                        ? 'تصویر لی جا رہی ہے...'
                        : 'Capturing live selfie...'}
                    </span>
                  </div>
                </div>
              </>
            ) : liveCapture?.previewDataUrl || liveCapture?.url ? (
              <img
                src={liveCapture.previewDataUrl || liveCapture.url}
                alt="Live selfie preview"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="text-center px-4 space-y-2">
                <Camera className="h-9 w-9 mx-auto text-emerald-300/75" />
                <p className="text-xs text-[#f4efe6]/65">
                  {cameraError
                    ? cameraError
                    : isUr
                    ? 'اچھی روشنی میں کیمرہ کھولیں اور چہرہ سیدھا رکھیں'
                    : 'Open live camera in good lighting and center your face'}
                </p>
              </div>
            )}

            {(cameraStarting || capturingSnapshot) && (
              <div className="absolute inset-0 bg-black/70 backdrop-blur-xs flex flex-col items-center justify-center gap-2 p-4">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-300" />
                <span className="text-xs font-bold text-emerald-200">
                  {cameraStarting
                    ? isUr
                      ? 'کیمرہ شروع ہو رہا ہے...'
                      : 'Starting camera...'
                    : isUr
                    ? `محفوظ ہو رہا ہے ${liveProgress}%`
                    : `Saving live snapshot ${liveProgress}%`}
                </span>
              </div>
            )}
          </div>

          <div className="mt-auto flex items-center gap-2">
            {cameraActive ? (
              <>
                <button
                  type="button"
                  onClick={triggerAutoSnapshot}
                  disabled={capturingSnapshot}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-[#051a10] hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  <span>{isUr ? 'ابھی کیپچر کریں' : 'Capture Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="rounded-xl border border-rose-400/40 bg-rose-950/60 px-3.5 py-2.5 text-xs font-bold text-rose-200 cursor-pointer"
                >
                  {isUr ? 'بند' : 'Cancel'}
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="staff-start-live-camera-btn"
                disabled={cameraStarting || capturingSnapshot || isSubmitting}
                onClick={startLiveCameraAndAutoCapture}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-[#0a2618] px-4 py-2.5 text-xs font-black text-emerald-200 hover:bg-emerald-400 hover:text-[#051a10] transition-all cursor-pointer disabled:opacity-50"
              >
                {liveCapture ? (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    <span>{isUr ? 'لائیو سیلفی دوبارہ لیں' : 'Retake Live Selfie'}</span>
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4" />
                    <span>{isUr ? 'لائیو کیمرہ کھولیں' : 'Open Live Camera'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Submit Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#d4af37]/20">
        <p className="text-[11px] text-[#f4efe6]/65">
          {isUr
            ? 'دونوں تصاویر محفوظ طریقے سے صرف ایڈمن کی شناختی تصدیق کے لیے استعمال ہوتی ہیں۔'
            : 'Both photos are securely stored strictly for Admin identity verification before SOS access.'}
        </p>
        <button
          type="button"
          data-testid="staff-submit-verification-btn"
          disabled={!canSubmit}
          onClick={handleSubmitVerification}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-6 py-3 text-xs sm:text-sm font-black text-[#051a10] shadow-lg shadow-[#d4af37]/25 hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{isUr ? 'جمع ہو رہا ہے...' : 'Submitting...'}</span>
            </>
          ) : (
            <>
              <UserCheck className="h-4 w-4" />
              <span>
                {isUr ? 'تصدیق کے لیے جمع کروائیں' : 'Submit for Admin Verification'}
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
