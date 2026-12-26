import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AdminStaffChatMessage, AdminStaffChatThread } from '../types/farm';
import {
  apiSubscribeAdminStaffChatMessagesMulti,
  apiSendAdminStaffChatMessage,
  apiMarkAdminStaffChatRead,
  getFriendlyErrorMessage,
} from '../services/api';
import { uploadStaffImageWithProgress } from '../utils/staffMediaUpload';
import { validateDirectChatMessageInput } from '../utils/staffVerificationRules';
import {
  mergeIncomingChatMessage,
  mergeSnapshotWithLocalPending,
  replaceOptimisticChatMessage,
  markOptimisticChatMessageFailed,
  normalizeParticipantKey,
  uniqueNonEmptyExactIds,
} from '../utils/staffInboxUtils';
import {
  Send,
  ImagePlus,
  Loader2,
  X,
  AlertCircle,
  MessageSquare,
  CheckCheck,
  ZoomIn,
  Clock,
  RotateCcw,
} from 'lucide-react';

interface StaffAdminChatPanelProps {
  threadStaffId: string;
  candidateThreadDocIds?: string[];
  staffName: string;
  staffEmail: string;
  staffPhone: string;
  staffProfilePhotoUrl?: string;
  viewerRole: 'staff' | 'admin';
  senderId: string;
  senderName: string;
  lang: 'en' | 'ur';
  headerTitle?: string;
  headerSubtitle?: string;
  compactHeight?: boolean;
  onMessageSent?: (res: { message: AdminStaffChatMessage; thread: AdminStaffChatThread }) => void;
}

export const StaffAdminChatPanel: React.FC<StaffAdminChatPanelProps> = ({
  threadStaffId,
  candidateThreadDocIds,
  staffName,
  staffEmail,
  staffPhone,
  staffProfilePhotoUrl,
  viewerRole,
  senderId,
  senderName,
  lang,
  headerTitle,
  headerSubtitle,
  compactHeight = false,
  onMessageSent,
}) => {
  const isUr = lang === 'ur';
  const [messages, setMessages] = useState<AdminStaffChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draftText, setDraftText] = useState('');
  const [pendingImage, setPendingImage] = useState<{
    url: string;
    previewUrl: string;
    sizeBytes: number;
  } | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const localPendingRef = useRef<AdminStaffChatMessage[]>([]);
  const prevThreadKeyRef = useRef<string>('');

  const exactDocIds = useMemo(
    () => uniqueNonEmptyExactIds([threadStaffId, ...(candidateThreadDocIds || [])]),
    [threadStaffId, candidateThreadDocIds]
  );
  const subscriptionKey = exactDocIds.join('||');
  const primaryThreadDocId = exactDocIds[0] || '';

  useEffect(() => {
    const isThreadSwitch = prevThreadKeyRef.current !== primaryThreadDocId;
    prevThreadKeyRef.current = primaryThreadDocId;

    if (isThreadSwitch) {
      setLoading(true);
      setMessages([]);
      setErrorMsg(null);
      localPendingRef.current = [];
    }

    if (exactDocIds.length === 0) {
      setLoading(false);
      return;
    }

    const unsub = apiSubscribeAdminStaffChatMessagesMulti(
      exactDocIds,
      (liveMsgs) => {
        const { merged, remainingPending } = mergeSnapshotWithLocalPending(
          liveMsgs,
          localPendingRef.current
        );
        localPendingRef.current = remainingPending;
        setMessages(merged);
        setLoading(false);
        // Clear unread counts on matching exact docs when viewer has this thread open
        for (const docId of exactDocIds) {
          apiMarkAdminStaffChatRead(docId, viewerRole).catch(() => {});
        }
      },
      300,
      (err) => {
        setLoading(false);
        setErrorMsg(getFriendlyErrorMessage(err as any, lang));
      }
    );

    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscriptionKey, viewerRole]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    setErrorMsg(null);
    setUploadingImage(true);
    setUploadProgress(5);
    try {
      const uploaded = await uploadStaffImageWithProgress(file, 'staff-chat', (pct) =>
        setUploadProgress(pct)
      );
      setPendingImage({
        url: uploaded.url,
        previewUrl: uploaded.previewDataUrl || uploaded.url,
        sizeBytes: uploaded.sizeBytes,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || (isUr ? 'تصویر اپ لوڈ نہیں ہو سکی۔' : 'Could not upload photo.'));
    } finally {
      setUploadingImage(false);
      setUploadProgress(0);
    }
  };

  const dispatchChatMessage = async (payload: {
    text: string;
    imageUrl?: string;
    imageSizeBytes?: number;
    existingOptimisticId?: string;
  }) => {
    setErrorMsg(null);
    const targetThreadId = primaryThreadDocId || threadStaffId;
    const nowIso = new Date().toISOString();
    const optimisticId =
      payload.existingOptimisticId ||
      'OPT-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900);

    const optimisticMsg: AdminStaffChatMessage = {
      id: optimisticId,
      threadStaffId: targetThreadId,
      threadStaffIdLower: normalizeParticipantKey(targetThreadId),
      senderRole: viewerRole,
      senderId,
      senderIdLower: normalizeParticipantKey(senderId),
      senderName,
      text: payload.text,
      imageUrl: payload.imageUrl,
      imageSizeBytes: payload.imageSizeBytes,
      createdAt: nowIso,
      deliveryStatus: 'sending',
    };

    // Immediately show optimistic bubble and clear draft on fresh sends
    localPendingRef.current = payload.existingOptimisticId
      ? localPendingRef.current.map((m) =>
          m.id === optimisticId ? { ...m, deliveryStatus: 'sending' as const } : m
        )
      : mergeIncomingChatMessage(localPendingRef.current, optimisticMsg);
    setMessages((prev) =>
      payload.existingOptimisticId
        ? prev.map((m) => (m.id === optimisticId ? { ...m, deliveryStatus: 'sending' as const } : m))
        : mergeIncomingChatMessage(prev, optimisticMsg)
    );
    setLoading(false);
    if (!payload.existingOptimisticId) {
      setDraftText('');
      setPendingImage(null);
    }

    setSending(true);
    try {
      const res = await apiSendAdminStaffChatMessage({
        threadStaffId: targetThreadId,
        staffName,
        staffEmail,
        staffPhone,
        staffProfilePhotoUrl,
        senderRole: viewerRole,
        senderId,
        senderName,
        text: payload.text,
        imageUrl: payload.imageUrl,
        imageSizeBytes: payload.imageSizeBytes,
      });
      localPendingRef.current = replaceOptimisticChatMessage(
        localPendingRef.current,
        optimisticId,
        res.message
      );
      setMessages((prev) => replaceOptimisticChatMessage(prev, optimisticId, res.message));
      onMessageSent?.(res);
    } catch (err: any) {
      localPendingRef.current = markOptimisticChatMessageFailed(
        localPendingRef.current,
        optimisticId
      );
      setMessages((prev) => markOptimisticChatMessageFailed(prev, optimisticId));
      setErrorMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const check = validateDirectChatMessageInput({
      text: draftText,
      imageUrl: pendingImage?.url,
    });
    if (!check.valid) {
      setErrorMsg(isUr ? check.errorUr || check.errorEn || '' : check.errorEn || '');
      return;
    }

    await dispatchChatMessage({
      text: check.cleanText,
      imageUrl: check.cleanImageUrl,
      imageSizeBytes: pendingImage?.sizeBytes,
    });
  };

  const handleRetryMessage = async (msg: AdminStaffChatMessage) => {
    if (sending) return;
    await dispatchChatMessage({
      text: msg.text || '',
      imageUrl: msg.imageUrl,
      imageSizeBytes: msg.imageSizeBytes,
      existingOptimisticId: msg.id,
    });
  };

  return (
    <div
      data-testid={viewerRole === 'staff' ? 'staff-contact-admin-chat' : 'admin-staff-direct-chat'}
      className={`rounded-3xl border border-[#d4af37]/35 bg-[#051a10]/90 shadow-xl flex flex-col overflow-hidden ${
        compactHeight ? 'h-[500px]' : 'h-[540px] sm:h-[600px]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#d4af37]/25 bg-gradient-to-r from-[#0d3320] to-[#0a2618] px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          {staffProfilePhotoUrl && viewerRole === 'admin' ? (
            <img
              src={staffProfilePhotoUrl}
              alt={staffName}
              className="h-10 w-10 rounded-xl object-cover border border-[#d4af37]/45 shrink-0"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
              <MessageSquare className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-black text-[#f3df88] truncate">
              {headerTitle ||
                (viewerRole === 'staff'
                  ? isUr
                    ? 'ایڈمن سے براہِ راست رابطہ'
                    : 'Contact Admin (Direct Chat)'
                  : staffName)}
            </h3>
            <p className="text-[11px] text-[#f4efe6]/65 truncate font-mono">
              {headerSubtitle ||
                (viewerRole === 'staff'
                  ? isUr
                    ? 'ٹیکسٹ اور اسکرین شاٹ/تصاویر بھیجیں'
                    : 'Direct private thread — send text & screenshots'
                  : `${staffEmail}${staffPhone ? ` • ${staffPhone}` : ''}`)}
            </p>
          </div>
        </div>
      </div>

      {/* Messages List */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#051a10]/65">
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-[#f3df88]/75 text-xs">
            <Loader2 className="h-5 w-5 animate-spin text-[#d4af37]" />
            <span>{isUr ? 'پیغامات لوڈ ہو رہے ہیں...' : 'Loading conversation...'}</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
            <MessageSquare className="h-9 w-9 text-[#d4af37]/45" />
            <p className="text-sm font-bold text-[#f4efe6]/80">
              {isUr ? 'ابھی تک کوئی پیغام نہیں' : 'No messages yet'}
            </p>
            <p className="text-xs text-[#f4efe6]/55 max-w-xs">
              {viewerRole === 'staff'
                ? isUr
                  ? 'تصدیق، SOS ٹکٹ یا کسی بھی مسئلے کے لیے ایڈمن کو پیغام یا تصویر بھیجیں۔'
                  : 'Send a message or screenshot directly to Farm Admin for verification or support help.'
                : isUr
                ? 'اس اسٹاف ممبر کو براہِ راست ہدایت یا تصویر بھیجنے کے لیے نیچے ٹائپ کریں۔'
                : 'Type a reply or attach a photo below to message this staff member directly.'}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderRole === viewerRole;
            return (
              <div
                key={msg.id}
                className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 space-y-2 shadow-md ${
                    isMine
                      ? 'bg-gradient-to-br from-[#d4af37] to-[#e7c962] text-[#051a10] rounded-br-sm'
                      : 'border border-[#d4af37]/30 bg-[#0d3320] text-[#f4efe6] rounded-bl-sm'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[10px] font-black opacity-75">
                    <span>
                      {msg.senderRole === 'admin'
                        ? isUr
                          ? 'ایڈمن'
                          : 'Admin'
                        : msg.senderName || staffName}
                    </span>
                  </div>

                  {msg.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(msg.imageUrl!)}
                      className="group relative block overflow-hidden rounded-xl border border-black/15 cursor-pointer w-full max-w-[260px]"
                    >
                      <img
                        src={msg.imageUrl}
                        alt="Chat attachment"
                        className="max-h-56 w-full object-cover transition-transform group-hover:scale-[1.02]"
                      />
                      <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white">
                        <ZoomIn className="h-3 w-3" />
                        {isUr ? 'بڑا کریں' : 'Zoom'}
                      </span>
                    </button>
                  )}

                  {msg.text && (
                    <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed font-medium">
                      {msg.text}
                    </p>
                  )}

                  <div
                    className={`flex items-center justify-end gap-1.5 text-[10px] ${
                      isMine ? 'text-[#051a10]/70' : 'text-[#f4efe6]/55'
                    }`}
                  >
                    <span>
                      {msg.createdAt
                        ? new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </span>
                    {isMine && msg.deliveryStatus === 'sending' && (
                      <span className="inline-flex items-center gap-0.5 font-bold opacity-80">
                        <Clock className="h-3 w-3 animate-pulse" />
                        <span>{isUr ? 'بھیجا جا رہا ہے' : 'Sending'}</span>
                      </span>
                    )}
                    {isMine && msg.deliveryStatus === 'failed' && (
                      <button
                        type="button"
                        onClick={() => handleRetryMessage(msg)}
                        disabled={sending}
                        className="inline-flex items-center gap-1 rounded-md bg-rose-700 px-1.5 py-0.5 text-[10px] font-black text-white hover:bg-rose-600 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>{isUr ? 'دوبارہ کوشش' : 'Failed • Retry'}</span>
                      </button>
                    )}
                    {isMine && msg.deliveryStatus !== 'sending' && msg.deliveryStatus !== 'failed' && (
                      <CheckCheck className="h-3 w-3" />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Upload / Error Preview */}
      {errorMsg && (
        <div className="mx-3 mt-2 flex items-center gap-2 rounded-xl border border-rose-500/45 bg-rose-950/75 px-3 py-2 text-[11px] text-rose-100">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span className="flex-1">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {uploadingImage && (
        <div className="mx-3 mt-2 rounded-xl border border-[#d4af37]/35 bg-[#0a2618] px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#f3df88]">
            <span className="flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d4af37]" />
              {isUr ? 'تصویر اپ لوڈ ہو رہی ہے...' : 'Uploading photo attachment...'}
            </span>
            <span className="font-mono">{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#d4af37] transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {pendingImage && !uploadingImage && (
        <div className="mx-3 mt-2 flex items-center gap-3 rounded-xl border border-emerald-400/40 bg-emerald-950/50 px-3 py-2">
          <img
            src={pendingImage.previewUrl}
            alt="Pending attachment"
            className="h-12 w-12 rounded-lg object-cover border border-emerald-400/40"
          />
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-black text-emerald-200 truncate">
              {isUr ? 'تصویر بھیجنے کے لیے تیار ہے' : 'Photo attached & ready to send'}
            </p>
            <p className="text-[10px] text-emerald-200/70 font-mono">
              {Math.max(1, Math.round(pendingImage.sizeBytes / 1024))} KB
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPendingImage(null)}
            className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-950/70 cursor-pointer"
            aria-label="Remove attachment"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="border-t border-[#d4af37]/25 bg-[#0a2618] p-3 flex items-end gap-2"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={handleSelectPhoto}
        />
        <button
          type="button"
          data-testid="direct-chat-attach-photo-btn"
          disabled={uploadingImage || sending}
          onClick={() => fileInputRef.current?.click()}
          title={isUr ? 'تصویر منسلک کریں' : 'Attach photo'}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#d4af37]/40 bg-[#051a10] text-[#f3df88] hover:border-[#d4af37] hover:bg-[#d4af37]/15 cursor-pointer disabled:opacity-50"
        >
          <ImagePlus className="h-4.5 w-4.5" />
        </button>

        <textarea
          rows={1}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend(e);
            }
          }}
          placeholder={
            isUr ? 'اپنا پیغام لکھیں...' : 'Type a message or attach a screenshot...'
          }
          className="flex-1 min-h-[40px] max-h-28 resize-none rounded-xl border border-[#d4af37]/35 bg-[#051a10] px-3.5 py-2.5 text-xs sm:text-sm text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
        />

        <button
          type="submit"
          data-testid="direct-chat-send-btn"
          disabled={sending || uploadingImage || (!draftText.trim() && !pendingImage)}
          className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-4 text-xs font-black text-[#051a10] hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span className="hidden sm:inline">{isUr ? 'بھیجیں' : 'Send'}</span>
        </button>
      </form>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-w-3xl w-full max-h-[90vh] flex items-center justify-center">
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute -top-11 right-0 rounded-xl bg-[#0a2618] border border-[#d4af37]/50 px-3 py-1.5 text-xs font-black text-[#f3df88] cursor-pointer"
            >
              {isUr ? 'بند کریں' : 'Close'}
            </button>
            <img
              src={lightboxUrl}
              alt="Full size preview"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85vh] w-auto max-w-full rounded-2xl border border-[#d4af37]/40 shadow-2xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
