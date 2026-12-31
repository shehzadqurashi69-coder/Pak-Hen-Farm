/**
 * Pak Hen Farm - Main Application Root
 * Optimized for Firebase Free Tier:
 * - Zero Firestore listeners before sign-in
 * - Single targeted user doc listener for active investors (no collection scans inside callbacks)
 * - Short-lived cached one-time fetches for banners, stats, farm profile, alerts, collections, and lazy gallery
 * - Admin/Staff sessions skip investor-only reads completely
 * - Preserves auth session on temporary Firestore quota/network errors
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  UserAccount,
  EggCollectionRecord,
  GlobalFarmStats,
  UserAlert,
  FarmBanner,
  FarmProfileSettings,
} from './types/farm';
import { ensureStaticBundlesInLocalStorage } from './utils/smartConfigCache';
import {
  WalletSyncStatus,
  resolveInitialWalletSyncStatus,
} from './utils/liveBalance';
import {
  getBrowserFarmSoundController,
  isSoundToggleEventTarget,
  readFarmSoundMuted,
} from './utils/farmSound';
import {
  getCurrentUser,
  setCurrentUser,
  getLanguagePreference,
  setLanguagePreference,
} from './services/storage';
import {
  apiGetUserById,
  apiGetCollections,
  apiGetStats,
  apiSyncSmartAppConfig,
  apiGetUserAlerts,
  apiMarkAlertsAsRead,
  apiSubscribeUserProfile,
  clearAllAppCache,
  classifyFirestoreError,
  getFriendlyErrorMessage,
} from './services/api';
import { isStaffBlocked } from './utils/staffRules';
import { Header } from './components/Header';
import { AuthScreen } from './components/AuthScreen';
import { UserDashboard } from './components/UserDashboard';
import { PackagesView } from './components/PackagesView';
import { WithdrawView } from './components/WithdrawView';
import { ProfileView } from './components/ProfileView';
import { InviteView } from './components/InviteView';
import { HelpView } from './components/HelpView';
import { TermsView } from './components/TermsView';
import { NotificationsView } from './components/NotificationsView';
import { WalletView } from './components/WalletView';
import { ProfitView } from './components/ProfitView';
import { AdminPortal } from './components/AdminPortal';
import { StaffPortal } from './components/StaffPortal';
import { AgencyView } from './components/AgencyView';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import { safeArray } from './utils/safeFormat';
import { AlertTriangle, X } from 'lucide-react';

export default function App() {
  const initialSmartConfig = ensureStaticBundlesInLocalStorage();
  const [currentUser, setCurrentUserState] = useState<UserAccount | null>(() => getCurrentUser());
  const [lang, setLang] = useState<'en' | 'ur'>(() => getLanguagePreference());
  const [activeScreen, setActiveScreen] = useState<string>(() => {
    const u = getCurrentUser();
    if (u?.role === 'admin') return 'admin';
    if (u?.role === 'staff') return 'staff';
    return 'dashboard';
  });

  const [collections, setCollections] = useState<EggCollectionRecord[]>([]);
  const [userAlerts, setUserAlerts] = useState<UserAlert[]>([]);
  const [readAlertIds, setReadAlertIds] = useState<Set<string>>(() => {
    try {
      const u = getCurrentUser();
      if (!u) return new Set();
      const raw = localStorage.getItem(`pakhen_read_alerts_${u.id}`);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  });
  const [globalStats, setGlobalStats] = useState<GlobalFarmStats>({
    totalCollected: 0,
    cracked: 0,
    netFresh: 0,
    lastUpdated: new Date().toISOString(),
  });
  const [banners, setBanners] = useState<FarmBanner[]>(initialSmartConfig.banners);
  const [farmProfile, setFarmProfile] = useState<FarmProfileSettings>(initialSmartConfig.farmProfile);
  const [dbNotice, setDbNotice] = useState<string | null>(null);
  const [isRefreshingDashboard, setIsRefreshingDashboard] = useState(false);
  const [walletSyncStatus, setWalletSyncStatus] = useState<WalletSyncStatus>(() =>
    resolveInitialWalletSyncStatus(getCurrentUser())
  );
  const [isRefreshingBalance, setIsRefreshingBalance] = useState(false);
  const [walletSyncError, setWalletSyncError] = useState<string | null>(null);
  const [blockedLogoutNotice, setBlockedLogoutNotice] = useState<string | null>(null);
  const freshLoginUserIdRef = useRef<string | null>(null);
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const [isSoundMuted, setIsSoundMuted] = useState<boolean>(() => readFarmSoundMuted());

  // Natural 5-second real hen farm clucking sound once per session on app open (or first user interaction if autoplay is blocked)
  useEffect(() => {
    const controller = getBrowserFarmSoundController();
    let listenersAttached = false;

    const detachUnlockListeners = () => {
      if (!listenersAttached) return;
      listenersAttached = false;
      window.removeEventListener('pointerdown', onFirstInteraction, true);
      window.removeEventListener('keydown', onFirstInteraction, true);
    };

    const onFirstInteraction = (ev: Event) => {
      const isToggleClick = isSoundToggleEventTarget(ev.target);
      if (isToggleClick) return;
      controller.handleFirstUserInteraction(false).then((result) => {
        if (result === 'played' || controller.isMuted() || controller.hasPlayedThisSession()) {
          detachUnlockListeners();
        }
      });
    };

    controller.attemptOnAppOpen().then((result) => {
      if (result === 'deferred' && !controller.isMuted() && !controller.hasPlayedThisSession()) {
        listenersAttached = true;
        window.addEventListener('pointerdown', onFirstInteraction, { capture: true, passive: true });
        window.addEventListener('keydown', onFirstInteraction, { capture: true });
      }
    });

    return () => {
      detachUnlockListeners();
    };
  }, []);

  const handleToggleSound = useCallback(() => {
    const controller = getBrowserFarmSoundController();
    controller.toggleMuted().then(({ muted }) => {
      setIsSoundMuted(muted);
    });
  }, []);

  // Keep HTML lang and dir attribute synced with selected language
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    if (lang === 'ur') {
      document.documentElement.classList.add('lang-ur');
    } else {
      document.documentElement.classList.remove('lang-ur');
    }
  }, [lang]);

  // Surface quota/network errors gracefully without logging out or crashing the UI
  const reportDbError = useCallback(
    (err: any) => {
      const classified = classifyFirestoreError(err, lang);
      if (classified.kind === 'quota' || classified.kind === 'network' || classified.kind === 'permission') {
        setDbNotice(getFriendlyErrorMessage(err, lang));
      }
    },
    [lang]
  );

  // Load initial data strictly AFTER sign-in, scoped to the user's role
  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;

    // 1. Smart Local Cache Check (1 Firestore read: `app_config/version`)
    //    Reuses localStorage for banners, farm profile, payment methods/settings, Terms & Help/SOS
    //    when version/timestamp matches — 0 extra reads!
    apiSyncSmartAppConfig(false)
      .then((syncRes) => {
        if (cancelled) return;
        if (syncRes.config.farmProfile) setFarmProfile(syncRes.config.farmProfile);
        if (syncRes.config.banners && syncRes.config.banners.length > 0) {
          setBanners(syncRes.config.banners);
        }
      })
      .catch(() => {
        // Non-fatal: localStorage/bundled defaults already loaded
      });

    // Admin loads data lazily per tab — skip all App-level investor/staff wallet reads!
    if (currentUser.role === 'admin') {
      setWalletSyncStatus('synced');
      setWalletSyncError(null);
      return () => {
        cancelled = true;
      };
    }

    // 2. Live authoritative user/staff balance fetch (runs independently — never displays stale localStorage balance)
    const isJustSignedIn = freshLoginUserIdRef.current === currentUser.id;
    freshLoginUserIdRef.current = null;
    const isAlreadySyncedForUser = lastSyncedUserIdRef.current === currentUser.id;
    if (!isJustSignedIn && !isAlreadySyncedForUser) {
      setWalletSyncStatus('syncing');
      setWalletSyncError(null);
    }

    let didResolveProfileSync = false;
    apiGetUserById(currentUser.id, true)
      .then((freshUser) => {
        if (cancelled) return;
        didResolveProfileSync = true;
        if (freshUser) {
          lastSyncedUserIdRef.current = freshUser.id;
          setCurrentUserState(freshUser);
          setCurrentUser(freshUser);
          setWalletSyncStatus('synced');
          setWalletSyncError(null);
        } else if (!isJustSignedIn && !isAlreadySyncedForUser) {
          setWalletSyncStatus('error');
          setWalletSyncError(
            lang === 'ur'
              ? 'لائیو بیلنس نہیں مل سکا۔ براہ کرم ریفریش بیلنس دبائیں۔'
              : 'Unable to load live balance. Please tap Refresh Balance.'
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        didResolveProfileSync = true;
        const friendly = getFriendlyErrorMessage(err, lang);
        setWalletSyncError(friendly);
        if (!isJustSignedIn && !isAlreadySyncedForUser) {
          setWalletSyncStatus('error');
        }
        reportDbError(err);
      })
      .finally(() => {
        if (!cancelled && !didResolveProfileSync && !isJustSignedIn && !isAlreadySyncedForUser) {
          setWalletSyncStatus('error');
        }
      });

    // Staff portal skips investor-only stats, collections, and user alerts reads.
    // Attach a single-doc real-time listener so Admin changes to sosRewardRate, dailySosQuota,
    // status (Active / Suspend / Block), statusReason, and wallets take effect immediately.
    if (currentUser.role === 'staff') {
      const unsubStaffProfile = apiSubscribeUserProfile(currentUser.id, (freshStaff) => {
        if (cancelled || !freshStaff) return;
        if (isStaffBlocked(freshStaff)) {
          const reason = freshStaff.statusReason ? ` (${freshStaff.statusReason})` : '';
          clearAllAppCache();
          freshLoginUserIdRef.current = null;
          setCurrentUser(null);
          setCurrentUserState(null);
          setActiveScreen('dashboard');
          setBlockedLogoutNotice(
            lang === 'ur'
              ? `آپ کا اسٹاف اکاؤنٹ فارم ایڈمن کی جانب سے بلاک کر دیا گیا ہے${reason}۔`
              : `Your staff account has been blocked by the Farm Admin${reason}.`
          );
          return;
        }
        setCurrentUserState(freshStaff);
        setCurrentUser(freshStaff);
        setWalletSyncStatus('synced');
        setWalletSyncError(null);
      });
      return () => {
        cancelled = true;
        unsubStaffProfile();
      };
    }

    // 3. Secondary dashboard reads run in parallel without delaying live wallet balance display
    Promise.allSettled([
      apiGetStats(false),
      apiGetCollections(currentUser, true),
      apiGetUserAlerts(currentUser.id, false),
    ]).then(([statsRes, colsRes, alertsRes]) => {
      if (cancelled) return;
      let firstErr: any = null;

      if (statsRes.status === 'fulfilled' && statsRes.value) {
        setGlobalStats(statsRes.value);
      } else if (statsRes.status === 'rejected') {
        firstErr = firstErr || statsRes.reason;
      }

      if (colsRes.status === 'fulfilled') {
        setCollections(safeArray<EggCollectionRecord>(colsRes.value));
      } else if (colsRes.status === 'rejected') {
        firstErr = firstErr || colsRes.reason;
      }

      if (alertsRes.status === 'fulfilled') {
        setUserAlerts(safeArray<UserAlert>(alertsRes.value));
      } else if (alertsRes.status === 'rejected') {
        firstErr = firstErr || alertsRes.reason;
      }

      if (firstErr) {
        reportDbError(firstErr);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.role, lang, reportDbError]);

  // Dedicated 1-read Refresh Balance action so users on slow connections can re-sync anytime
  const handleRefreshBalance = useCallback(async () => {
    if (!currentUser?.id || isRefreshingBalance) return;
    setIsRefreshingBalance(true);
    setWalletSyncError(null);
    if (walletSyncStatus !== 'synced') {
      setWalletSyncStatus('syncing');
    }
    try {
      const freshUser = await apiGetUserById(currentUser.id, true);
      if (freshUser) {
        setCurrentUserState(freshUser);
        setCurrentUser(freshUser);
        setWalletSyncStatus('synced');
        setWalletSyncError(null);
        setDbNotice(null);
      } else {
        const msg =
          lang === 'ur'
            ? 'لائیو بیلنس نہیں مل سکا۔ براہ کرم دوبارہ کوشش کریں۔'
            : 'Unable to fetch live balance right now. Please try again.';
        setWalletSyncError(msg);
        if (walletSyncStatus !== 'synced') {
          setWalletSyncStatus('error');
        }
      }
    } catch (err: any) {
      const friendly = getFriendlyErrorMessage(err, lang);
      setWalletSyncError(friendly);
      if (walletSyncStatus !== 'synced') {
        setWalletSyncStatus('error');
      }
      reportDbError(err);
    } finally {
      setIsRefreshingBalance(false);
    }
  }, [currentUser?.id, isRefreshingBalance, walletSyncStatus, lang, reportDbError]);

  // Targeted manual Refresh for User Dashboard (reloads ONLY dashboard data, never full DB)
  const handleRefreshDashboard = useCallback(async () => {
    if (!currentUser?.id || isRefreshingDashboard) return;
    setIsRefreshingDashboard(true);
    setIsRefreshingBalance(true);
    setDbNotice(null);
    setWalletSyncError(null);
    if (walletSyncStatus !== 'synced') {
      setWalletSyncStatus('syncing');
    }
    try {
      const [userRes, statsRes, colsRes, alertsRes] = await Promise.allSettled([
        apiGetUserById(currentUser.id, true),
        apiGetStats(true),
        apiGetCollections(currentUser, true),
        apiGetUserAlerts(currentUser.id, true),
      ]);

      let firstErr: any = null;
      if (userRes.status === 'fulfilled' && userRes.value) {
        setCurrentUserState(userRes.value);
        setCurrentUser(userRes.value);
        setWalletSyncStatus('synced');
        setWalletSyncError(null);
      } else if (userRes.status === 'rejected') {
        firstErr = firstErr || userRes.reason;
        setWalletSyncError(getFriendlyErrorMessage(userRes.reason, lang));
        if (walletSyncStatus !== 'synced') {
          setWalletSyncStatus('error');
        }
      }

      if (statsRes.status === 'fulfilled' && statsRes.value) {
        setGlobalStats(statsRes.value);
      } else if (statsRes.status === 'rejected') {
        firstErr = firstErr || statsRes.reason;
      }

      if (colsRes.status === 'fulfilled') {
        setCollections(safeArray<EggCollectionRecord>(colsRes.value));
      } else if (colsRes.status === 'rejected') {
        firstErr = firstErr || colsRes.reason;
      }

      if (alertsRes.status === 'fulfilled') {
        setUserAlerts(safeArray<UserAlert>(alertsRes.value));
      } else if (alertsRes.status === 'rejected') {
        firstErr = firstErr || alertsRes.reason;
      }

      if (firstErr) {
        reportDbError(firstErr);
      }
    } finally {
      setIsRefreshingDashboard(false);
      setIsRefreshingBalance(false);
    }
  }, [currentUser, isRefreshingDashboard, walletSyncStatus, lang, reportDbError]);

  const handleToggleLang = () => {
    const nextLang = lang === 'en' ? 'ur' : 'en';
    setLang(nextLang);
    setLanguagePreference(nextLang);
  };

  const handleMarkAllAlertsRead = () => {
    if (!currentUser?.id) return;
    const allIds = userAlerts.map((a) => a.id);
    setReadAlertIds((prev) => {
      const next = new Set([...prev, ...allIds]);
      try {
        localStorage.setItem(`pakhen_read_alerts_${currentUser.id}`, JSON.stringify(Array.from(next)));
      } catch {
        // ignore
      }
      return next;
    });
    if (allIds.length > 0) {
      apiMarkAlertsAsRead(currentUser.id, allIds).catch(() => {});
    }
  };

  const handleNavigate = (screen: string) => {
    if (screen === 'notifications') {
      handleMarkAllAlertsRead();
    }
    setActiveScreen(screen);
  };

  const unreadAlertsCount =
    activeScreen === 'notifications'
      ? 0
      : userAlerts.filter((a) => !a.read && !readAlertIds.has(a.id)).length;

  const handleLoginSuccess = async (user: UserAccount) => {
    setDbNotice(null);
    setWalletSyncError(null);
    setBlockedLogoutNotice(null);
    freshLoginUserIdRef.current = user.id;
    lastSyncedUserIdRef.current = user.id;
    setWalletSyncStatus('synced');
    setCurrentUserState(user);
    setCurrentUser(user);
    try {
      const raw = localStorage.getItem(`pakhen_read_alerts_${user.id}`);
      if (raw) setReadAlertIds(new Set(JSON.parse(raw)));
    } catch {
      // ignore
    }
    if (user.role === 'admin') {
      setActiveScreen('admin');
    } else if (user.role === 'staff') {
      setActiveScreen('staff');
    } else {
      setActiveScreen('dashboard');
    }
  };

  const handleLogout = () => {
    clearAllAppCache();
    freshLoginUserIdRef.current = null;
    lastSyncedUserIdRef.current = null;
    setDbNotice(null);
    setWalletSyncError(null);
    setWalletSyncStatus('synced');
    setIsRefreshingBalance(false);
    setCollections([]);
    setUserAlerts([]);
    setCurrentUser(null);
    setCurrentUserState(null);
    setActiveScreen('dashboard');
  };

  // If not authenticated, show Clean Sign In / Register Screen with ZERO Firestore reads
  if (!currentUser) {
    return (
      <>
        {blockedLogoutNotice && (
          <div
            data-testid="staff-blocked-logout-notice"
            className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] w-[92%] max-w-lg rounded-2xl border border-rose-500/60 bg-rose-950/95 px-4 py-3 text-xs font-bold text-rose-100 shadow-2xl flex items-start justify-between gap-3"
          >
            <span>{blockedLogoutNotice}</span>
            <button
              type="button"
              onClick={() => setBlockedLogoutNotice(null)}
              aria-label="Dismiss notice"
              className="rounded-lg p-0.5 text-rose-300 hover:bg-rose-900/60 cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <AuthScreen
          onSuccess={handleLoginSuccess}
          lang={lang}
          onToggleLang={handleToggleLang}
          isSoundMuted={isSoundMuted}
          onToggleSound={handleToggleSound}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#051a10] text-[#f4efe6] flex flex-col font-sans selection:bg-[#d4af37] selection:text-[#051a10]">
      {/* App Header with Back button, Logo, Sound Toggle, Language Toggle, Sign Out */}
      <Header
        user={currentUser}
        activeScreen={activeScreen}
        onNavigate={handleNavigate}
        lang={lang}
        onToggleLang={handleToggleLang}
        isSoundMuted={isSoundMuted}
        onToggleSound={handleToggleSound}
        onLogout={handleLogout}
        unreadAlertsCount={unreadAlertsCount}
      />

      {/* Non-blocking Graceful Quota / Network Notice (Preserves Active Session) */}
      {dbNotice && (
        <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 pt-3">
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/50 bg-amber-950/75 px-4 py-3 text-xs text-amber-100 shadow-lg">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <span className="leading-relaxed">{dbNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setDbNotice(null)}
              aria-label={lang === 'ur' ? 'بند کریں' : 'Dismiss notice'}
              className="shrink-0 rounded-lg p-1 text-amber-300 hover:bg-amber-900/50 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area with padding-bottom for sticky bottom bar */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-6 pt-5 pb-28 sm:pb-32">
        {currentUser.role === 'admin' ? (
          <ViewErrorBoundary
            viewName="Admin Portal"
            lang={lang}
            resetKey={currentUser.id}
            onRetry={handleRefreshBalance}
          >
            <AdminPortal adminUser={currentUser} farmProfile={farmProfile} lang={lang} />
          </ViewErrorBoundary>
        ) : currentUser.role === 'staff' ? (
          <ViewErrorBoundary
            viewName="Staff Portal"
            lang={lang}
            resetKey={currentUser.id}
            onRetry={handleRefreshBalance}
          >
            <StaffPortal
              staffUser={currentUser}
              lang={lang}
              walletSyncStatus={walletSyncStatus}
              isRefreshingBalance={isRefreshingBalance}
              walletSyncError={walletSyncError}
              onRefreshBalance={handleRefreshBalance}
              onUserUpdated={(updatedUser) => {
                setCurrentUserState(updatedUser);
                setCurrentUser(updatedUser);
                setWalletSyncStatus('synced');
              }}
            />
          </ViewErrorBoundary>
        ) : (
          <ViewErrorBoundary
            viewName={
              activeScreen === 'wallet'
                ? 'Wallet'
                : activeScreen === 'profile'
                ? 'My Profile'
                : activeScreen === 'profit'
                ? 'Est. Daily Income'
                : activeScreen === 'packages'
                ? 'Packages'
                : activeScreen === 'withdraw'
                ? 'Withdraw'
                : activeScreen === 'invite'
                ? 'Invite & Earn'
                : activeScreen === 'agency'
                ? 'Agency'
                : activeScreen === 'help'
                ? 'Help / SOS'
                : activeScreen === 'terms'
                ? 'Terms'
                : activeScreen === 'notifications'
                ? 'Notifications'
                : 'Dashboard'
            }
            lang={lang}
            resetKey={activeScreen}
            onBack={activeScreen !== 'dashboard' ? () => setActiveScreen('dashboard') : undefined}
            backLabel={lang === 'ur' ? 'ہوم پر واپس جائیں' : 'Back to Home'}
            onRetry={() => {
              void handleRefreshBalance();
            }}
          >
            {activeScreen === 'dashboard' && (
              <UserDashboard
                user={currentUser}
                collections={collections}
                globalStats={globalStats}
                alerts={userAlerts}
                onNavigate={handleNavigate}
                unreadAlertsCount={unreadAlertsCount}
                banners={banners}
                onRefreshDashboard={handleRefreshDashboard}
                isRefreshingDashboard={isRefreshingDashboard}
                walletSyncStatus={walletSyncStatus}
                isRefreshingBalance={isRefreshingBalance}
                walletSyncError={walletSyncError}
                onRefreshBalance={handleRefreshBalance}
                onCollectedEggs={(record, updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                  setWalletSyncStatus('synced');
                  setCollections((prev) => [record, ...prev]);
                }}
                onUserUpdated={(updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                  setWalletSyncStatus('synced');
                }}
                lang={lang}
              />
            )}

            {activeScreen === 'wallet' && (
              <WalletView
                user={currentUser}
                collections={collections}
                lang={lang}
                onNavigate={handleNavigate}
                walletSyncStatus={walletSyncStatus}
                isRefreshingBalance={isRefreshingBalance}
                walletSyncError={walletSyncError}
                onRefreshBalance={handleRefreshBalance}
                onUserUpdated={(updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                  setWalletSyncStatus('synced');
                }}
              />
            )}

            {activeScreen === 'profit' && (
              <ProfitView
                user={currentUser}
                collections={collections}
                lang={lang}
                onNavigate={handleNavigate}
                walletSyncStatus={walletSyncStatus}
                isRefreshingBalance={isRefreshingBalance}
                onRefreshBalance={handleRefreshBalance}
                onUserUpdated={(updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                  setWalletSyncStatus('synced');
                }}
              />
            )}

            {activeScreen === 'packages' && (
              <PackagesView
                user={currentUser}
                onOrderPlaced={() => {
                  // Notification handled in component
                }}
                lang={lang}
              />
            )}

            {activeScreen === 'withdraw' && (
              <WithdrawView
                user={currentUser}
                walletSyncStatus={walletSyncStatus}
                isRefreshingBalance={isRefreshingBalance}
                walletSyncError={walletSyncError}
                onRefreshBalance={handleRefreshBalance}
                onWithdrawalRequested={(_req, updatedUser) => {
                  if (updatedUser) {
                    setCurrentUserState(updatedUser);
                    setCurrentUser(updatedUser);
                    setWalletSyncStatus('synced');
                  }
                }}
                onUserUpdated={(updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                  setWalletSyncStatus('synced');
                }}
                lang={lang}
              />
            )}

            {activeScreen === 'profile' && (
              <ProfileView
                user={currentUser}
                lang={lang}
                walletSyncStatus={walletSyncStatus}
                isRefreshingBalance={isRefreshingBalance}
                onRefreshBalance={handleRefreshBalance}
                onNavigate={(tab) => setActiveScreen(tab as any)}
              />
            )}

            {activeScreen === 'invite' && (
              <InviteView
                user={currentUser}
                lang={lang}
                walletSyncStatus={walletSyncStatus}
                isRefreshingBalance={isRefreshingBalance}
                onRefreshBalance={handleRefreshBalance}
                onNavigateToAgency={() => setActiveScreen('agency')}
                onUserUpdated={(updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                  setWalletSyncStatus('synced');
                }}
              />
            )}

            {activeScreen === 'agency' && (
              <AgencyView
                user={currentUser}
                lang={lang}
                walletSyncStatus={walletSyncStatus}
                isRefreshingBalance={isRefreshingBalance}
                walletSyncError={walletSyncError}
                onRefreshBalance={handleRefreshBalance}
                onUserUpdated={(updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                  setWalletSyncStatus('synced');
                }}
              />
            )}

            {activeScreen === 'help' && (
              <HelpView user={currentUser} lang={lang} />
            )}

            {activeScreen === 'terms' && (
              <TermsView
                lang={lang}
                user={currentUser}
                onUserUpdated={(updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                }}
              />
            )}

            {activeScreen === 'notifications' && (
              <NotificationsView
                user={currentUser}
                alerts={userAlerts}
                lang={lang}
                onMarkAllRead={handleMarkAllAlertsRead}
                onUserUpdated={(updatedUser) => {
                  setCurrentUserState(updatedUser);
                  setCurrentUser(updatedUser);
                }}
              />
            )}
          </ViewErrorBoundary>
        )}
      </main>

      {/* Clean Farm Footer */}
      <footer className="border-t border-[#d4af37]/20 bg-[#051a10] py-6 px-4 text-center text-xs text-[#f4efe6]/50 mb-14 sm:mb-16">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#d4af37] font-semibold">
            <img src="/golden-hen.svg" alt="Golden Hen" className="h-5 w-5" />
            <span>
              {farmProfile.farmName || 'Pak Hen Farm'} •{' '}
              {lang === 'ur'
                ? farmProfile.farmBioUr || 'پورے پاکستان میں حقیقی فزیکل پولٹری فارمنگ'
                : farmProfile.farmBio || 'Real Physical Poultry Farming Across Pakistan'}
            </span>
          </div>
          <div className="text-xs text-[#f3df88]/80 font-medium">
            {lang === 'ur'
              ? '100٪ مصدقہ شرعی مضاربہ و فزیکل پولٹری فارمنگ'
              : '100% Verified Physical Poultry Farming & Shariah Partnership'}
          </div>
        </div>
      </footer>

      {/* Fixed Bottom Navigation Bar (Sticky - Always visible without scrolling) */}
      <nav
        aria-label="Bottom Navigation"
        className="fixed bottom-0 left-0 right-0 z-50 bg-[#08130e]/95 backdrop-blur-md border-t border-[#d4af37] px-3 py-2 shadow-[0_-10px_25px_rgba(0,0,0,0.5)]"
      >
        <div className="max-w-md mx-auto flex items-center justify-around">
          <a
            href="#dashboard"
            onClick={(e) => {
              e.preventDefault();
              handleNavigate('dashboard');
            }}
            className={`flex flex-col items-center gap-0.5 text-xs font-bold transition-all cursor-pointer ${
              activeScreen === 'dashboard' ? 'text-[#d4af37]' : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
            }`}
          >
            <span className="text-base">🏠</span>
            <span className="text-[11px]">{lang === 'ur' ? 'ہوم' : 'Home'}</span>
          </a>

          <a
            href="#sos"
            onClick={(e) => {
              e.preventDefault();
              handleNavigate('help');
            }}
            className={`flex flex-col items-center gap-0.5 text-xs font-bold transition-all cursor-pointer ${
              activeScreen === 'help' ? 'text-[#d4af37]' : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
            }`}
          >
            <span className="text-base">🚨</span>
            <span className="text-[11px]">{lang === 'ur' ? 'ہیلپ / SOS' : 'Help / SOS'}</span>
          </a>

          <a
            href="#terms"
            onClick={(e) => {
              e.preventDefault();
              handleNavigate('terms');
            }}
            className={`flex flex-col items-center gap-0.5 text-xs font-bold transition-all cursor-pointer ${
              activeScreen === 'terms' ? 'text-[#d4af37]' : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
            }`}
          >
            <span className="text-base">📜</span>
            <span className="text-[11px]">{lang === 'ur' ? 'قواعد' : 'Terms'}</span>
          </a>

          <a
            href="#profile"
            onClick={(e) => {
              e.preventDefault();
              handleNavigate('profile');
            }}
            className={`flex flex-col items-center gap-0.5 text-xs font-bold transition-all cursor-pointer ${
              activeScreen === 'profile' ? 'text-[#d4af37]' : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
            }`}
          >
            <span className="text-base">👤</span>
            <span className="text-[11px]">{lang === 'ur' ? 'میری پروفائل' : 'My Profile'}</span>
          </a>
        </div>
      </nav>
    </div>
  );
}
