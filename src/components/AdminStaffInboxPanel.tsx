import React, { useMemo, useState } from 'react';
import { AdminStaffChatThread, UserAccount } from '../types/farm';
import { StaffAdminChatPanel } from './StaffAdminChatPanel';
import { MessageSquare, Search, Image as ImageIcon, RefreshCw } from 'lucide-react';

interface AdminStaffInboxPanelProps {
  adminUser: UserAccount;
  staffMembers: UserAccount[];
  threads: AdminStaffChatThread[];
  lang: 'en' | 'ur';
  isRefreshing: boolean;
  onRefresh: () => void;
}

interface UnifiedThreadItem {
  staffId: string;
  staffName: string;
  staffEmail: string;
  staffPhone: string;
  staffProfilePhotoUrl?: string;
  lastMessageText: string;
  lastMessageHasImage?: boolean;
  lastMessageAt?: string;
  unreadByAdminCount: number;
}

export const AdminStaffInboxPanel: React.FC<AdminStaffInboxPanelProps> = ({
  adminUser,
  staffMembers,
  threads,
  lang,
  isRefreshing,
  onRefresh,
}) => {
  const isUr = lang === 'ur';
  const [search, setSearch] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  const unifiedThreads = useMemo<UnifiedThreadItem[]>(() => {
    const map = new Map<string, UnifiedThreadItem>();

    for (const t of threads) {
      map.set(t.staffId, {
        staffId: t.staffId,
        staffName: t.staffName || t.staffEmail,
        staffEmail: t.staffEmail,
        staffPhone: t.staffPhone || '',
        staffProfilePhotoUrl: t.staffProfilePhotoUrl,
        lastMessageText: t.lastMessageText || '',
        lastMessageHasImage: t.lastMessageHasImage,
        lastMessageAt: t.lastMessageAt,
        unreadByAdminCount: Number(t.unreadByAdminCount || 0),
      });
    }

    for (const s of staffMembers) {
      if (!s?.id || s.role !== 'staff') continue;
      const existing = map.get(s.id);
      if (existing) {
        map.set(s.id, {
          ...existing,
          staffName: existing.staffName || s.fullName || s.email,
          staffEmail: existing.staffEmail || s.email,
          staffPhone: existing.staffPhone || s.phone || '',
          staffProfilePhotoUrl: existing.staffProfilePhotoUrl || s.profilePhotoUrl,
        });
      } else {
        map.set(s.id, {
          staffId: s.id,
          staffName: s.fullName || s.email,
          staffEmail: s.email,
          staffPhone: s.phone || '',
          staffProfilePhotoUrl: s.profilePhotoUrl,
          lastMessageText: '',
          unreadByAdminCount: 0,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.unreadByAdminCount !== a.unreadByAdminCount) {
        return b.unreadByAdminCount - a.unreadByAdminCount;
      }
      const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return timeB - timeA;
    });
  }, [threads, staffMembers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return unifiedThreads;
    return unifiedThreads.filter(
      (t) =>
        t.staffName.toLowerCase().includes(q) ||
        t.staffEmail.toLowerCase().includes(q) ||
        t.staffPhone.toLowerCase().includes(q) ||
        t.staffId.toLowerCase().includes(q)
    );
  }, [unifiedThreads, search]);

  const activeThread =
    unifiedThreads.find((t) => t.staffId === selectedStaffId) || filtered[0] || null;

  return (
    <div data-testid="admin-staff-inbox-panel" className="space-y-4">
      <div className="rounded-3xl border border-[#d4af37]/35 bg-gradient-to-br from-[#0d3320] via-[#0a2618] to-[#051a10] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#d4af37]">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-black text-[#f3df88] font-serif">
              {isUr ? 'اسٹاف ان باکس / ایڈمن رابطہ' : 'Staff Inbox / Contact Admin'}
            </h2>
            <p className="text-xs text-[#f4efe6]/70">
              {isUr
                ? 'اسٹاف ممبران سے ریئل ٹائم چیٹ اور تصاویر کا تبادلہ کریں۔'
                : 'Real-time direct chat threads with staff — supports text & photo replies.'}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Thread List */}
        <div className="lg:col-span-4 rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/85 p-3.5 flex flex-col gap-3 max-h-[600px]">
          <div className="relative">
            <Search className="h-4 w-4 text-[#d4af37]/70 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isUr ? 'اسٹاف تلاش کریں...' : 'Search staff name or email...'}
              className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] pl-9 pr-3 py-2 text-xs text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#f4efe6]/55">
                {isUr ? 'کوئی اسٹاف چیٹ دستیاب نہیں' : 'No staff threads found'}
              </div>
            ) : (
              filtered.map((item) => {
                const isSelected = activeThread?.staffId === item.staffId;
                return (
                  <button
                    key={item.staffId}
                    type="button"
                    data-testid={`admin-inbox-thread-${item.staffId}`}
                    onClick={() => setSelectedStaffId(item.staffId)}
                    className={`w-full text-left rounded-2xl border p-3 transition-all cursor-pointer flex items-start gap-2.5 ${
                      isSelected
                        ? 'border-[#d4af37] bg-[#d4af37]/15 shadow-md'
                        : 'border-[#d4af37]/20 bg-[#051a10]/70 hover:border-[#d4af37]/50'
                    }`}
                  >
                    {item.staffProfilePhotoUrl ? (
                      <img
                        src={item.staffProfilePhotoUrl}
                        alt={item.staffName}
                        className="h-9 w-9 rounded-xl object-cover border border-[#d4af37]/35 shrink-0"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#d4af37]/20 text-xs font-black text-[#f3df88]">
                        {(item.staffName || 'S').charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-[#f4efe6] truncate">
                          {item.staffName}
                        </span>
                        {item.unreadByAdminCount > 0 && (
                          <span className="inline-flex h-5 min-w-5 px-1.5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white">
                            {item.unreadByAdminCount}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#f4efe6]/60 truncate mt-0.5 flex items-center gap-1">
                        {item.lastMessageHasImage && !item.lastMessageText ? (
                          <>
                            <ImageIcon className="h-3 w-3 text-[#d4af37]" />
                            <span>{isUr ? 'تصویر' : 'Photo'}</span>
                          </>
                        ) : item.lastMessageText ? (
                          item.lastMessageText
                        ) : (
                          isUr ? 'نئی چیٹ شروع کریں' : 'Start direct conversation'
                        )}
                      </p>
                      {item.lastMessageAt && (
                        <span className="block text-[10px] text-[#f3df88]/55 font-mono mt-1">
                          {new Date(item.lastMessageAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Direct Chat Panel */}
        <div className="lg:col-span-8">
          {activeThread ? (
            <StaffAdminChatPanel
              key={activeThread.staffId}
              threadStaffId={activeThread.staffId}
              staffName={activeThread.staffName}
              staffEmail={activeThread.staffEmail}
              staffPhone={activeThread.staffPhone}
              staffProfilePhotoUrl={activeThread.staffProfilePhotoUrl}
              viewerRole="admin"
              senderId={adminUser.id}
              senderName={adminUser.fullName || 'Admin'}
              lang={lang}
              headerTitle={activeThread.staffName}
              headerSubtitle={`${activeThread.staffId} • ${activeThread.staffEmail}`}
            />
          ) : (
            <div className="h-[400px] rounded-3xl border border-[#d4af37]/25 bg-[#051a10]/70 flex flex-col items-center justify-center gap-2 text-xs text-[#f4efe6]/60">
              <MessageSquare className="h-8 w-8 text-[#d4af37]/40" />
              <span>
                {isUr ? 'بات چیت دیکھنے کے لیے کسی اسٹاف کو منتخب کریں۔' : 'Select a staff member to open their direct chat.'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
