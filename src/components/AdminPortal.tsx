import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  UserAccount,
  PurchasedPackage,
  HenOrder,
  WithdrawalRequest,
  GlobalFarmStats,
  FarmShed,
  MedicalPaymentOrder,
  PaymentAccount,
  PaymentMethodType,
  SupportTicket,
  FarmBanner,
  FarmProfileSettings,
  MudarabahPeriodRecord,
  MudarabahReserveState,
  CapitalExitRequest,
  DailyFarmRecord,
  AdminNotification,
  AgencyRequest,
  SosEvaluationBatchState,
  StaffVerificationRecord,
  AdminStaffChatThread,
} from '../types/farm';
import {
  apiGetAdminOrders,
  apiApproveOrder,
  apiRejectOrder,
  apiGetAdminWithdrawals,
  apiMarkWithdrawalPaid,
  apiRejectWithdrawal,
  apiGetStats,
  apiUpdateStats,
  apiSyncGlobalStatsFromSheds,
  apiGetAdminUsers,
  apiGetAdminUsersWithDiagnostics,
  type AdminUsersDiscoveryResult,
  apiGetSheds,
  apiGetAdminMedicalPayments,
  apiGetPaymentMethods,
  apiGetPaymentSettings,
  apiGetAdminTickets,
  apiGetBanners,
  apiGetFarmProfile,
  apiGetAppConfigVersion,
  apiBumpAppConfigVersion,
  apiAddPaymentMethod,
  apiUpdatePaymentMethod,
  apiDeletePaymentMethod,
  apiUpdatePaymentSettings,
  apiReplyTicket,
  apiApplyShedMortality,
  apiUpdateShedDailyLog,
  apiDeclareShedSickness,
  apiSetUserStatus,
  apiApproveMedicalPayment,
  apiRejectMedicalPayment,
  apiSendAdminCustomMessage,
  cloudSaveBanners,
  cloudUpdateBanner,
  cloudSaveFarmProfile,
  cloudToggleTicketRead,
  cleanFakeUsers,
  apiUploadMedia,
  apiGetMudarabahReserve,
  apiGetMudarabahPeriods,
  apiGetAdminCapitalExits,
  apiAdminUnlockPayoutAccount,
  apiGetDailyFarmRecords,
  apiSubscribeAdminAlerts,
  apiSubscribeAdminCapitalExits,
  apiMarkAdminAlertRead,
  apiMarkAllAdminAlertsRead,
  apiGetStaffMembers,
  apiSubscribeStaffMembers,
  apiGetAdminAgencyRequests,
  apiAdminUnlockOrReassignTicket,
  apiProcessTicketSlaBreach,
  apiSyncSosEvaluationQueue,
  apiSyncAllPersonalStaffQuotas,
  apiSubscribeAllStaffVerifications,
  apiSubscribeAdminStaffChats,
  apiGetAdminStaffChats,
  apiGetAllStaffVerifications,
  getFriendlyErrorMessage,
} from '../services/api';
import { evaluateTicketSlaStatus, formatSlaCountdown } from '../utils/staffRules';
import { getNextEvaluationCheckDelayMs } from '../utils/sosEvalQueue';
import { normalizeParticipantKey } from '../utils/staffInboxUtils';
import { AppConfigVersionDoc } from '../utils/smartConfigCache';
import { AdminDailyFarmRecordPanel } from './AdminDailyFarmRecordPanel';
import { AdminTransparencyLedger } from './AdminTransparencyLedger';
import { AdminCapitalExitNoticesPanel } from './AdminCapitalExitNoticesPanel';
import { AdminManageStaffPanel } from './AdminManageStaffPanel';
import { AdminAgencyRequestsPanel } from './AdminAgencyRequestsPanel';
import { AdminStaffVerificationPanel } from './AdminStaffVerificationPanel';
import { AdminStaffInboxPanel } from './AdminStaffInboxPanel';
import {
  buildUnreadAdminChatCount,
  mergeStaffVerificationEntries,
  summarizeVerificationCounts,
} from '../utils/staffVerificationRules';
import {
  mergeAndHydrateAdminNotifications,
  summarizeCapitalExitNotices,
} from '../utils/adminAlertRules';
import {
  INITIAL_SHEDS,
  SHED_CAPACITY,
  MEDICAL_FEE_PKR,
  EGG_PRICE_PKR,
  HEN_REPLACEMENT_PRICE_PKR,
  calculateShedDynamicSum,
  mergeAllSheds,
  getUserActiveHensByShed,
  getShedCrackedEggsCount,
  aggregateGlobalStatsFromSheds,
  calculateProportionalFinancialLoss,
  calculateMortalityFinancialDeduction,
  DEFAULT_BANNERS,
  DEFAULT_FARM_PROFILE,
  validateMediaUploadFile,
} from '../utils/farmRules';
import { useKeyedActionLock } from '../utils/actionLock';
import { t } from '../utils/translations';
import { ViewErrorBoundary } from './ViewErrorBoundary';
import { normalizeAdminUsers, normalizePackagesList, safeArray, safeDateString, safeDateTimeString, safeLower, safeMoney, safeNumber } from '../utils/safeFormat';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Wallet,
  Sparkles,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
  Search,
  Feather,
  Mail,
  Phone,
  Calendar,
  CreditCard,
  RefreshCw,
  ChevronRight,
  ArrowLeft,
  Warehouse,
  AlertTriangle,
  HeartPulse,
  Activity,
  Percent,
  UserCheck,
  UserX,
  Ban,
  ShieldAlert,
  Stethoscope,
  Send,
  MessageSquare,
  QrCode,
  Upload,
  ZoomIn,
  X,
  Trash2,
  Edit2,
  Plus,
  LifeBuoy,
  Check,
  AlertCircle,
  Image as ImageIcon,
  Landmark,
  Smartphone,
  Eye,
  EyeOff,
  CheckCheck,
  Filter,
  RotateCcw,
  Loader2,
  Scale,
  Lock,
  Unlock,
  ClipboardList,
  Bell,
  CalendarClock,
  Crown,
} from 'lucide-react';

interface AdminPortalProps {
  adminUser: UserAccount;
  lang: 'en' | 'ur';
  farmProfile?: FarmProfileSettings;
}

type AdminTabId =
  | 'orders'
  | 'withdrawals'
  | 'capital_exits'
  | 'payment_methods'
  | 'banners'
  | 'farm_profile'
  | 'sos_inbox'
  | 'medical'
  | 'sheds'
  | 'daily_farm_entry'
  | 'transparency_ledger'
  | 'manage_staff'
  | 'staff_verification'
  | 'staff_inbox'
  | 'agency_requests'
  | 'users'
  | 'stats';

export const AdminPortal: React.FC<AdminPortalProps> = ({ adminUser, lang, farmProfile }) => {
  const strings = t[lang];
  const isUr = lang === 'ur';

  const [activeTab, setActiveTab] = useState<AdminTabId>('orders');

  const [orders, setOrders] = useState<HenOrder[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [globalStats, setGlobalStats] = useState<GlobalFarmStats>({
    totalCollected: 0,
    cracked: 0,
    netFresh: 0,
    lastUpdated: new Date().toISOString(),
  });
  const [usersList, setUsersList] = useState<UserAccount[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersFetchError, setUsersFetchError] = useState<string | null>(null);
  const [usersDiagnostics, setUsersDiagnostics] = useState<AdminUsersDiscoveryResult | null>(null);
  const [includeSyntheticUsers, setIncludeSyntheticUsers] = useState(false);
  const [staffMembers, setStaffMembers] = useState<UserAccount[]>([]);
  const [staffVerifications, setStaffVerifications] = useState<StaffVerificationRecord[]>([]);
  const [staffChatThreads, setStaffChatThreads] = useState<AdminStaffChatThread[]>([]);
  const [staffChatsError, setStaffChatsError] = useState<string | null>(null);
  const [agencyRequests, setAgencyRequests] = useState<AgencyRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [isRefreshingTab, setIsRefreshingTab] = useState(false);
  const [tabError, setTabError] = useState<string | null>(null);
  const [loadedTabs, setLoadedTabs] = useState<Partial<Record<AdminTabId, boolean>>>({});
  const inFlightTabRef = useRef<Partial<Record<AdminTabId, boolean>>>({});
  const [orderActionMessage, setOrderActionMessage] = useState<string | null>(null);
  const [orderActionError, setOrderActionError] = useState<string | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  // Dynamic Payment Methods State (Admin Control)
  const [paymentMethods, setPaymentMethods] = useState<PaymentAccount[]>([]);
  const [isEditingPm, setIsEditingPm] = useState(false);
  const [editingPmId, setEditingPmId] = useState<string | null>(null);
  const [pmType, setPmType] = useState<PaymentMethodType>('jazzcash');
  const [pmTitle, setPmTitle] = useState('');
  const [pmTitleUr, setPmTitleUr] = useState('');
  const [pmAccountTitle, setPmAccountTitle] = useState('');
  const [pmAccountNumber, setPmAccountNumber] = useState('');
  const [pmBankName, setPmBankName] = useState('');
  const [pmInstructions, setPmInstructions] = useState('');
  const [pmInstructionsUr, setPmInstructionsUr] = useState('');
  const [pmQrCodeBase64, setPmQrCodeBase64] = useState('');
  const [pmActive, setPmActive] = useState(true);
  const [pmActionMessage, setPmActionMessage] = useState<string | null>(null);
  const [pmErrorMessage, setPmErrorMessage] = useState<string | null>(null);
  const [isSavingPm, setIsSavingPm] = useState(false);

  // Ads Banner Management State (Requirement 1: Admin Image Banner Slider / Ads System)
  const [bannersList, setBannersList] = useState<FarmBanner[]>(DEFAULT_BANNERS);
  const [isSavingBanners, setIsSavingBanners] = useState(false);
  const [bannerFeedbackMsg, setBannerFeedbackMsg] = useState<string | null>(null);
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);

  // Smart Local Cache Version Control State (app_config/version)
  const [appConfigVersion, setAppConfigVersion] = useState<AppConfigVersionDoc | null>(null);
  const [isBumpingConfigVersion, setIsBumpingConfigVersion] = useState(false);
  const [cacheVersionMsg, setCacheVersionMsg] = useState<string | null>(null);

  // Farm Profile & Header State (Requirement 1: Fully Manual Admin Profile - No Forced Sargodha)
  const [profileFarmName, setProfileFarmName] = useState(farmProfile?.farmName || 'Pak Hen Farm');
  const [profileBio, setProfileBio] = useState(farmProfile?.farmBio || 'Real Physical Poultry Farming Across Pakistan • 100% Shariah Mudarabah Partnership');
  const [profileBioUr, setProfileBioUr] = useState(farmProfile?.farmBioUr || 'پاکستان بھر میں حقیقی فارمنگ • 100٪ شرعی مضاربہ شراکت داری');
  const [profileLocation, setProfileLocation] = useState(farmProfile?.location || '');
  const [profileHelpline, setProfileHelpline] = useState(farmProfile?.helpline || '03105625924');
  const [profileAvatar, setProfileAvatar] = useState(farmProfile?.avatar || '/golden-hen.svg');
  const [profileCover, setProfileCover] = useState(farmProfile?.coverUrl || '/banners/banner-1.jpg');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileFeedbackMsg, setProfileFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    if (farmProfile) {
      setProfileFarmName(farmProfile.farmName || 'Pak Hen Farm');
      setProfileBio(farmProfile.farmBio || '');
      setProfileBioUr(farmProfile.farmBioUr || '');
      setProfileLocation(farmProfile.location || '');
      setProfileHelpline(farmProfile.helpline || '03105625924');
      setProfileAvatar(farmProfile.avatar || '/golden-hen.svg');
      setProfileCover(farmProfile.coverUrl || '/banners/banner-1.jpg');
    }
  }, [farmProfile]);

  // Custom Admin Greeting for User Checkout Screen (Requirement 2)
  const [customGreeting, setCustomGreeting] = useState('');
  const [customGreetingUr, setCustomGreetingUr] = useState('');
  const [isSavingGreeting, setIsSavingGreeting] = useState(false);
  const [greetingActionMessage, setGreetingActionMessage] = useState<string | null>(null);

  // SOS Helpdesk Tickets State (Admin SOS Inbox)
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [sosFilter, setSosFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [selectedTicketForReply, setSelectedTicketForReply] = useState<SupportTicket | null>(null);
  const [ticketReplyText, setTicketReplyText] = useState('');
  const [isReplyingTicket, setIsReplyingTicket] = useState(false);
  const [ticketSuccessMsg, setTicketSuccessMsg] = useState<string | null>(null);
  const [ticketLockActionId, setTicketLockActionId] = useState<string | null>(null);
  const [reassignStaffMap, setReassignStaffMap] = useState<Record<string, string>>({});
  const [evalBatchState, setEvalBatchState] = useState<SosEvaluationBatchState | null>(null);

  // Search filter for Orders (Search by TxID / Name)
  const [orderTxidSearch, setOrderTxidSearch] = useState('');
  const [slipZoomUrl, setSlipZoomUrl] = useState<string | null>(null);

  // In-App Action Modals (REPLACE BLOCKING window.prompt)
  const [rejectOrderTarget, setRejectOrderTarget] = useState<HenOrder | null>(null);
  const [rejectWithdrawalTarget, setRejectWithdrawalTarget] = useState<WithdrawalRequest | null>(null);
  const [markPaidTarget, setMarkPaidTarget] = useState<WithdrawalRequest | null>(null);
  const [actionReasonNote, setActionReasonNote] = useState('');
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  // Shed Management State (Part 1: Multi-Shed Shed-101 to Shed-105 & Proportional Loss)
  const [sheds, setSheds] = useState<FarmShed[]>(INITIAL_SHEDS);
  const [selectedShedId, setSelectedShedId] = useState<string>('Shed-101');
  const [mortalityDeathsInput, setMortalityDeathsInput] = useState<string>('');
  const [dailyEggCollectionInput, setDailyEggCollectionInput] = useState<string>('0');
  const [crackedRateInput, setCrackedRateInput] = useState<string>('0');
  const [shedActionLoading, setShedActionLoading] = useState(false);
  const [shedSuccessMessage, setShedSuccessMessage] = useState<string | null>(null);
  const [shedErrorMessage, setShedErrorMessage] = useState<string | null>(null);

  // Live stats form state
  const [totalCollectedInput, setTotalCollectedInput] = useState('0');
  const [crackedInput, setCrackedInput] = useState('0');
  const [statsSuccess, setStatsSuccess] = useState(false);
  const [statsSyncMessage, setStatsSyncMessage] = useState<string | null>(null);
  const [isSyncingStatsFromSheds, setIsSyncingStatsFromSheds] = useState(false);

  // Search filter for Users Directory
  const [searchQuery, setSearchQuery] = useState('');

  // Prevent multiple package/withdrawal approvals or rejections from rapid double-clicks
  const { isKeyLocked: isOrderLocked, runKeyLocked: runOrderLocked } = useKeyedActionLock();
  const { isKeyLocked: isWithdrawalLocked, runKeyLocked: runWithdrawalLocked } = useKeyedActionLock();

  // User Management state
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [userActionMessage, setUserActionMessage] = useState<string | null>(null);

  // Custom Admin Message Modal state
  const [messageModalTarget, setMessageModalTarget] = useState<UserAccount | 'ALL' | null>(null);
  const [customMsgSubject, setCustomMsgSubject] = useState('');
  const [customMsgBody, setCustomMsgBody] = useState('');
  const [isSendingCustomMsg, setIsSendingCustomMsg] = useState(false);

  // Phase 3: Medical Approvals state
  const [medicalPayments, setMedicalPayments] = useState<MedicalPaymentOrder[]>([]);
  const [approvingMedId, setApprovingMedId] = useState<Record<string, boolean>>({});
  const [medicalActionMessage, setMedicalActionMessage] = useState<string | null>(null);

  // Part 1: 50/50 Mudarabah Ledger, Profit Reserve & 2-Month Capital Exits (Lazy-loaded on tab open)
  const [mudarabahReserve, setMudarabahReserve] = useState<MudarabahReserveState>({
    id: 'default',
    balancePkr: 0,
    totalContributionsPkr: 0,
    totalLossOffsetsPkr: 0,
    lastUpdatedAt: new Date().toISOString(),
  });
  const [mudarabahPeriods, setMudarabahPeriods] = useState<MudarabahPeriodRecord[]>([]);
  const [capitalExits, setCapitalExits] = useState<CapitalExitRequest[]>([]);
  // Part 2: Admin Daily Farm Record (Actual Revenue, Mortality & Expenses)
  const [dailyFarmRecords, setDailyFarmRecords] = useState<DailyFarmRecord[]>([]);
  // Real-Time Admin Notifications Queue (Capital Exit Notices + Withdrawal Requests)
  const [adminAlerts, setAdminAlerts] = useState<AdminNotification[]>([]);
  const [dismissedSyntheticAlertIds, setDismissedSyntheticAlertIds] = useState<string[]>([]);
  const [showAlertsDrawer, setShowAlertsDrawer] = useState(false);
  const [liveAlertToast, setLiveAlertToast] = useState<AdminNotification | null>(null);
  const [highlightedExitId, setHighlightedExitId] = useState<string | null>(null);
  const knownAlertIdsRef = useRef<Set<string> | null>(null);

  const selectedShedIdRef = useRef(selectedShedId);
  selectedShedIdRef.current = selectedShedId;

  /**
   * TAB-BASED LAZY LOADING (Firebase Free-Tier Optimization):
   * Fetches ONLY the active tab's Firestore records (cached with short-lived TTL).
   * Never preloads all 10 admin collections on login or on manual Refresh.
   */
  const loadTabData = useCallback(
    async (tab: AdminTabId, forceRefresh: boolean = false) => {
      if (inFlightTabRef.current[tab]) return;
      inFlightTabRef.current[tab] = true;
      setTabError(null);
      if (forceRefresh) {
        setIsRefreshingTab(true);
      } else {
        setLoading(true);
      }

      try {
        switch (tab) {
          case 'orders': {
            const fetchedOrders = await apiGetAdminOrders(120, forceRefresh);
            setOrders(fetchedOrders);
            break;
          }
          case 'withdrawals': {
            const fetchedWithdrawals = await apiGetAdminWithdrawals(120, forceRefresh);
            setWithdrawals(fetchedWithdrawals);
            break;
          }
          case 'capital_exits': {
            const [liveExits, liveUsers] = await Promise.all([
              apiGetAdminCapitalExits(120, forceRefresh),
              apiGetAdminUsers(500, forceRefresh),
            ]);
            setCapitalExits(safeArray<CapitalExitRequest>(liveExits));
            setUsersList(normalizeAdminUsers<UserAccount>(liveUsers));
            break;
          }
          case 'payment_methods': {
            const [methods, settings] = await Promise.all([
              apiGetPaymentMethods(forceRefresh),
              apiGetPaymentSettings(forceRefresh),
            ]);
            setPaymentMethods(methods);
            if (settings) {
              setCustomGreeting(settings.customGreeting || '');
              setCustomGreetingUr(settings.customGreetingUr || '');
            }
            break;
          }
          case 'banners': {
            const liveBanners = await apiGetBanners(forceRefresh);
            if (liveBanners && liveBanners.length > 0) {
              setBannersList(liveBanners);
            }
            break;
          }
          case 'farm_profile': {
            const [liveProfile, versionDoc] = await Promise.all([
              apiGetFarmProfile(forceRefresh),
              apiGetAppConfigVersion(),
            ]);
            if (liveProfile) {
              setProfileFarmName(liveProfile.farmName || 'Pak Hen Farm');
              setProfileBio(liveProfile.farmBio || '');
              setProfileBioUr(liveProfile.farmBioUr || '');
              setProfileLocation(liveProfile.location || '');
              setProfileHelpline(liveProfile.helpline || '03105625924');
              setProfileAvatar(liveProfile.avatar || '/golden-hen.svg');
              setProfileCover(liveProfile.coverUrl || '/banners/banner-1.jpg');
            }
            setAppConfigVersion(versionDoc);
            break;
          }
          case 'sos_inbox': {
            const syncRes = await apiSyncSosEvaluationQueue();
            setEvalBatchState(syncRes.batchState);
            const [liveTickets, liveStaff] = await Promise.all([
              apiGetAdminTickets(450, forceRefresh || syncRes.newlyReleasedCount > 0),
              apiGetStaffMembers(100, forceRefresh),
            ]);
            setTickets(liveTickets);
            setStaffMembers(liveStaff);
            break;
          }
          case 'medical': {
            const liveMed = await apiGetAdminMedicalPayments(100, forceRefresh);
            setMedicalPayments(liveMed);
            break;
          }
          case 'sheds': {
            // Reads ONLY the 5 fixed shed documents (Shed-101..Shed-105) — 0 users scan
            const liveSheds = await apiGetSheds(forceRefresh);
            setSheds(liveSheds);
            const current = liveSheds.find((s) => s.id === selectedShedIdRef.current) || liveSheds[0];
            if (current) {
              setCrackedRateInput(String(getShedCrackedEggsCount(current)));
              setDailyEggCollectionInput(String(current.dailyEggCollection ?? current.totalHens ?? 0));
            }
            break;
          }
          case 'daily_farm_entry': {
            const [liveRecords, liveSheds] = await Promise.all([
              apiGetDailyFarmRecords(45, forceRefresh),
              apiGetSheds(forceRefresh),
            ]);
            setDailyFarmRecords(liveRecords);
            if (liveSheds.length > 0) {
              setSheds(liveSheds);
            }
            break;
          }
          case 'transparency_ledger': {
            const [
              liveReserve,
              livePeriods,
              liveExits,
              liveUsers,
              liveDailyRecords,
              liveWithdrawals,
              liveOrders,
            ] = await Promise.all([
              apiGetMudarabahReserve(forceRefresh),
              apiGetMudarabahPeriods(40, forceRefresh),
              apiGetAdminCapitalExits(100, forceRefresh),
              apiGetAdminUsers(500, forceRefresh),
              apiGetDailyFarmRecords(45, forceRefresh),
              apiGetAdminWithdrawals(120, forceRefresh),
              apiGetAdminOrders(120, forceRefresh),
            ]);
            setMudarabahReserve(liveReserve);
            setMudarabahPeriods(livePeriods);
            setCapitalExits(liveExits);
            setUsersList(normalizeAdminUsers<UserAccount>(liveUsers));
            setDailyFarmRecords(safeArray<DailyFarmRecord>(liveDailyRecords));
            setWithdrawals(safeArray<WithdrawalRequest>(liveWithdrawals));
            setOrders(safeArray<HenOrder>(liveOrders));
            break;
          }
          case 'manage_staff': {
            const syncRes = await apiSyncSosEvaluationQueue();
            setEvalBatchState(syncRes.batchState);
            const [liveStaff, liveTickets] = await Promise.all([
              apiGetStaffMembers(100, forceRefresh),
              apiGetAdminTickets(450, forceRefresh || syncRes.newlyReleasedCount > 0),
            ]);
            setStaffMembers(liveStaff);
            setTickets(liveTickets);
            break;
          }
          case 'staff_verification': {
            const [liveStaff, liveVerifs] = await Promise.all([
              apiGetStaffMembers(100, forceRefresh),
              apiGetAllStaffVerifications(150, forceRefresh),
            ]);
            setStaffMembers(liveStaff);
            setStaffVerifications(liveVerifs);
            break;
          }
          case 'staff_inbox': {
            setStaffChatsError(null);
            const [liveStaff, liveThreads] = await Promise.all([
              apiGetStaffMembers(100, forceRefresh),
              apiGetAdminStaffChats(250),
            ]);
            setStaffMembers(liveStaff);
            setStaffChatThreads(liveThreads);
            break;
          }
          case 'agency_requests': {
            const liveAgencyReqs = await apiGetAdminAgencyRequests(120, forceRefresh);
            setAgencyRequests(liveAgencyReqs);
            break;
          }
          case 'users': {
            setUsersLoading(true);
            setUsersFetchError(null);
            try {
              const diag = await apiGetAdminUsersWithDiagnostics(500, {
                includeSynthetic: includeSyntheticUsers,
                forceRefresh,
              });
              setUsersDiagnostics(diag);
              setUsersList(normalizeAdminUsers<UserAccount>(diag.users));
              if (diag.lastError) {
                const prefix = diag.permissionDenied ? 'Permission denied reading users: ' : '';
                const errText = `${prefix}${diag.lastError}`;
                console.error('[AdminPortal Users]', errText, diag.sourcesChecked);
                setUsersFetchError(errText);
                setTabError(errText);
              }
            } finally {
              setUsersLoading(false);
            }
            break;
          }
          case 'stats': {
            const [liveStats, liveSheds] = await Promise.all([
              apiGetStats(forceRefresh),
              apiGetSheds(forceRefresh),
            ]);
            const safeStats: GlobalFarmStats = liveStats || {
              totalCollected: 0,
              cracked: 0,
              netFresh: 0,
              lastUpdated: new Date().toISOString(),
            };
            setGlobalStats(safeStats);
            setTotalCollectedInput(String(safeNumber(safeStats.totalCollected, 0)));
            setCrackedInput(String(safeNumber(safeStats.cracked, 0)));
            setSheds(safeArray<FarmShed>(liveSheds));
            break;
          }
        }
        setLoadedTabs((prev) => ({ ...prev, [tab]: true }));
      } catch (err: any) {
        console.error(`Error loading admin tab [${tab}]:`, err);
        const friendly = getFriendlyErrorMessage(err, lang);
        const rawCode = err?.code ? `[${String(err.code)}] ` : '';
        const rawMessage = err?.message ? String(err.message) : '';
        const detailed =
          rawMessage && !friendly.includes(rawMessage)
            ? `${friendly} (${rawCode}${rawMessage})`
            : rawCode
            ? `${rawCode}${friendly}`
            : friendly;
        setTabError(detailed);
        if (tab === 'users') {
          setUsersFetchError(detailed);
        }
        if (tab === 'staff_inbox') {
          setStaffChatsError(friendly);
        }
      } finally {
        inFlightTabRef.current[tab] = false;
        setLoading(false);
        setIsRefreshingTab(false);
      }
    },
    [lang, includeSyntheticUsers]
  );

  // Load ONLY the currently active tab on mount and on tab switches (reusing cache automatically)
  useEffect(() => {
    loadTabData(activeTab, false);
  }, [activeTab, adminUser.id, loadTabData]);

  // Activate & sync 7-day staggered SOS Evaluation schedule immediately on Admin mount
  useEffect(() => {
    if (!adminUser?.id || adminUser.role !== 'admin') return;
    let cancelled = false;
    apiSyncSosEvaluationQueue()
      .then((res) => {
        if (!cancelled) setEvalBatchState(res.batchState);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [adminUser.id, adminUser.role]);

  // Smart continuous next-slot release scheduler across all Admin views (PKT windows with anti-dump pacing)
  useEffect(() => {
    if (!adminUser?.id || adminUser.role !== 'admin') return;
    const delayMs = getNextEvaluationCheckDelayMs(evalBatchState, Date.now());
    if (delayMs === null) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      apiSyncSosEvaluationQueue()
        .then((res) => {
          if (cancelled) return;
          setEvalBatchState(res.batchState);
          if (res.newlyReleasedCount > 0 && (activeTab === 'manage_staff' || activeTab === 'sos_inbox')) {
            loadTabData(activeTab, true);
          }
        })
        .catch(() => {});
    }, delayMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [adminUser.id, adminUser.role, activeTab, evalBatchState, loadTabData]);

  // Continuous background per-staff daily quota scheduler (11:00–23:00 PKT) for active staff with dailySosQuota > 0
  const staffMembersRef = useRef<UserAccount[]>([]);
  useEffect(() => {
    staffMembersRef.current = staffMembers;
  }, [staffMembers]);

  useEffect(() => {
    if (!adminUser?.id || adminUser.role !== 'admin') return;
    if (staffMembers.length === 0) return;

    let cancelled = false;
    const runSync = () => {
      if (cancelled) return;
      apiSyncAllPersonalStaffQuotas(adminUser, staffMembersRef.current)
        .then((res) => {
          if (cancelled) return;
          if (res.totalReleasedCount > 0 && (activeTab === 'manage_staff' || activeTab === 'sos_inbox')) {
            loadTabData(activeTab, true);
          }
        })
        .catch(() => {});
    };

    runSync();
    const intervalId = window.setInterval(runSync, 90 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [adminUser, staffMembers.length, activeTab, loadTabData]);

  // Real-time 3-minute SOS reply SLA watch for active Admin sessions (checks loaded tickets in memory)
  const adminSlaInFlightRef = useRef<Set<string>>(new Set());
  const ticketsRef = useRef<SupportTicket[]>([]);
  useEffect(() => {
    ticketsRef.current = tickets;
  }, [tickets]);
  const [adminSlaNowMs, setAdminSlaNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!adminUser?.id || adminUser.role !== 'admin') return;
    let cancelled = false;

    const runSlaCheck = () => {
      if (cancelled) return;
      const nowMs = Date.now();
      setAdminSlaNowMs(nowMs);
      for (const tkt of ticketsRef.current) {
        if (adminSlaInFlightRef.current.has(tkt.id)) continue;
        const sla = evaluateTicketSlaStatus(tkt, nowMs);
        if (!sla.shouldTriggerBreach) continue;
        adminSlaInFlightRef.current.add(tkt.id);
        apiProcessTicketSlaBreach(tkt.id)
          .then((res) => {
            if (cancelled || !res.breached) return;
            if (res.updatedTicket) {
              setTickets((prev) =>
                prev.map((item) => (item.id === res.updatedTicket!.id ? res.updatedTicket! : item))
              );
            }
            if (res.updatedStaffUser) {
              setStaffMembers((prev) =>
                prev.map((s) => (s.id === res.updatedStaffUser!.id ? res.updatedStaffUser! : s))
              );
            }
            if (activeTab === 'manage_staff' || activeTab === 'sos_inbox') {
              loadTabData(activeTab, true);
            }
          })
          .catch(() => {})
          .finally(() => {
            adminSlaInFlightRef.current.delete(tkt.id);
          });
      }
    };

    const intervalId = window.setInterval(runSlaCheck, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [adminUser?.id, adminUser?.role, activeTab, loadTabData]);

  // Bounded real-time listeners for Admin Alerts & Capital Exit Notices (surfaces existing active notices + live submissions/cancellations immediately)
  useEffect(() => {
    if (!adminUser?.id || adminUser.role !== 'admin') return;

    const unsubAlerts = apiSubscribeAdminAlerts((liveAlerts) => {
      setAdminAlerts(liveAlerts);
      if (knownAlertIdsRef.current === null) {
        knownAlertIdsRef.current = new Set(liveAlerts.map((a) => a.id));
        return;
      }
      const brandNewUnread = liveAlerts.find(
        (a) => !a.read && !knownAlertIdsRef.current!.has(a.id)
      );
      for (const a of liveAlerts) {
        knownAlertIdsRef.current.add(a.id);
      }
      if (brandNewUnread) {
        setLiveAlertToast(brandNewUnread);
      }
    }, 50);

    const unsubExits = apiSubscribeAdminCapitalExits((liveExits) => {
      setCapitalExits(liveExits);
    }, 120);

    const unsubVerifs = apiSubscribeAllStaffVerifications((liveVerifs) => {
      setStaffVerifications(liveVerifs);
    }, 150);

    const unsubStaffChats = apiSubscribeAdminStaffChats(
      (liveThreads) => {
        setStaffChatsError(null);
        setStaffChatThreads(liveThreads);
      },
      250,
      (err) => {
        setStaffChatsError(getFriendlyErrorMessage(err as any, lang));
      }
    );

    const unsubStaffMembers = apiSubscribeStaffMembers((liveStaff) => {
      setStaffMembers(liveStaff);
    }, 100);

    return () => {
      unsubAlerts();
      unsubExits();
      unsubVerifs();
      unsubStaffChats();
      unsubStaffMembers();
    };
  }, [adminUser?.id, adminUser?.role]);

  const pendingVerificationCount = React.useMemo(() => {
    const merged = mergeStaffVerificationEntries(staffMembers, staffVerifications);
    return summarizeVerificationCounts(merged).pendingVerification;
  }, [staffMembers, staffVerifications]);
  const unreadStaffChatCount = React.useMemo(
    () => buildUnreadAdminChatCount(staffChatThreads),
    [staffChatThreads]
  );

  // Financial calculations
  const totalApprovedDeposits = orders
    .filter((o) => o.status === 'approved')
    .reduce((sum, o) => sum + o.amount, 0);

  const totalPaidOut = withdrawals
    .filter((w) => w.status === 'paid')
    .reduce((sum, w) => sum + w.amount, 0);

  const pendingPayouts = withdrawals
    .filter((w) => w.status === 'pending')
    .reduce((sum, w) => sum + w.amount, 0);

  const openTicketsList = tickets.filter((t) => t.status === 'open');
  const unreadTicketsList = tickets.filter((t) => !t.read && t.status === 'open');
  const readTicketsList = tickets.filter((t) => !!t.read || t.status === 'resolved');

  const filteredTickets = tickets.filter((t) => {
    if (sosFilter === 'unread') return !t.read && t.status === 'open';
    if (sosFilter === 'read') return !!t.read || t.status === 'resolved';
    return true;
  });

  const netFarmBalance = totalApprovedDeposits - totalPaidOut;

  // Actions without window.prompt or window.alert, updating local tab state directly (0 full reloads)
  const handleApproveMedical = async (orderId: string) => {
    if (approvingMedId[orderId]) return;
    setApprovingMedId((prev) => ({ ...prev, [orderId]: true }));
    setMedicalActionMessage(null);
    setTabError(null);
    try {
      await apiApproveMedicalPayment(adminUser, orderId);
      setMedicalPayments((prev) =>
        prev.map((m) =>
          m.id === orderId ? { ...m, status: 'approved', processedAt: new Date().toISOString() } : m
        )
      );
      setMedicalActionMessage(strings.medicalTidApprovedSuccess);
    } catch (err: any) {
      setTabError(getFriendlyErrorMessage(err, lang));
    } finally {
      setApprovingMedId((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
  };

  const handleRejectMedical = async (orderId: string) => {
    setTabError(null);
    try {
      await apiRejectMedicalPayment(adminUser, orderId, 'Payment could not be verified on farm accounts');
      setMedicalPayments((prev) =>
        prev.map((m) =>
          m.id === orderId
            ? {
                ...m,
                status: 'rejected',
                adminNote: 'Payment could not be verified on farm accounts',
                processedAt: new Date().toISOString(),
              }
            : m
        )
      );
      setMedicalActionMessage(strings.medicalTidRejectedSuccess);
    } catch (err: any) {
      setTabError(getFriendlyErrorMessage(err, lang));
    }
  };

  const handleApproveOrder = async (orderId: string) => {
    await runOrderLocked(orderId, async () => {
      setOrderActionMessage(null);
      setOrderActionError(null);
      setTabError(null);
      try {
        // Optimized approval: reads & updates ONLY the specific order, buyer user, and assigned shed.
        const summary = await apiApproveOrder(adminUser, orderId, 'Verified and approved by Admin');
        const nowIso = new Date().toISOString();
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? { ...o, status: 'approved', processedAt: nowIso, adminNote: 'Verified and approved by Admin' }
              : o
          )
        );
        const updatedBuyer = summary?.updatedUser;
        if (updatedBuyer?.id) {
          setUsersList((prev) =>
            prev.map((u) => (u.id === updatedBuyer.id ? updatedBuyer : u))
          );
        }
        setOrderActionMessage(
          isUr
            ? `آرڈر منظور ہو گیا! +${summary.hensCount} مرغیاں (Rs. ${summary.amount.toLocaleString()}) کو ${summary.assignedShedId} میں شامل کر دیا گیا۔`
            : `Order approved! +${summary.hensCount} ${summary.hensCount === 1 ? 'Hen' : 'Hens'} (PKR ${summary.amount.toLocaleString()}) assigned to ${summary.assignedShedId}.`
        );
        setTimeout(() => setOrderActionMessage(null), 5000);
      } catch (err: any) {
        setOrderActionError(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const handleOpenRejectOrder = (order: HenOrder) => {
    if (isOrderLocked(order.id)) return;
    setOrderActionError(null);
    setRejectOrderTarget(order);
    setActionReasonNote('Payment slip or TxID could not be verified');
  };

  const handleConfirmRejectOrder = async () => {
    const target = rejectOrderTarget;
    if (!target) return;
    await runOrderLocked(target.id, async () => {
      setOrderActionMessage(null);
      setOrderActionError(null);
      try {
        setIsProcessingAction(true);
        const note = actionReasonNote || 'Payment not verified';
        await apiRejectOrder(adminUser, target.id, note);
        const rejectedId = target.id;
        setOrders((prev) =>
          prev.map((o) =>
            o.id === rejectedId
              ? { ...o, status: 'rejected', processedAt: new Date().toISOString(), adminNote: note }
              : o
          )
        );
        setRejectOrderTarget(null);
        setOrderActionMessage(
          isUr
            ? `آرڈر (${rejectedId}) مسترد کر دیا گیا۔`
            : `Order (${rejectedId}) marked as rejected.`
        );
        setTimeout(() => setOrderActionMessage(null), 4000);
      } catch (err: any) {
        setOrderActionError(getFriendlyErrorMessage(err, lang));
      } finally {
        setIsProcessingAction(false);
      }
    });
  };

  const handleOpenMarkPaid = (w: WithdrawalRequest) => {
    if (isWithdrawalLocked(w.id)) return;
    setMarkPaidTarget(w);
    setActionReasonNote(`Dispatched via Easypaisa to ${w.easypaisaNumber}`);
  };

  const handleConfirmMarkPaid = async () => {
    const target = markPaidTarget;
    if (!target) return;
    await runWithdrawalLocked(target.id, async () => {
      setTabError(null);
      try {
        setIsProcessingAction(true);
        const note = actionReasonNote || 'Dispatched via Easypaisa';
        await apiMarkWithdrawalPaid(adminUser, target.id, note);
        const paidId = target.id;
        setWithdrawals((prev) =>
          prev.map((w) =>
            w.id === paidId ? { ...w, status: 'paid', processedAt: new Date().toISOString(), adminNote: note } : w
          )
        );
        setMarkPaidTarget(null);
      } catch (err: any) {
        setTabError(getFriendlyErrorMessage(err, lang));
      } finally {
        setIsProcessingAction(false);
      }
    });
  };

  const handleOpenRejectWithdrawal = (w: WithdrawalRequest) => {
    if (isWithdrawalLocked(w.id)) return;
    setRejectWithdrawalTarget(w);
    setActionReasonNote('Account details mismatched or verification failed');
  };

  const handleConfirmRejectWithdrawal = async () => {
    const target = rejectWithdrawalTarget;
    if (!target) return;
    await runWithdrawalLocked(target.id, async () => {
      setTabError(null);
      try {
        setIsProcessingAction(true);
        const reason = actionReasonNote || 'Rejected by Admin';
        await apiRejectWithdrawal(adminUser, target.id, reason);
        const rejectedId = target.id;
        setWithdrawals((prev) =>
          prev.map((w) =>
            w.id === rejectedId
              ? { ...w, status: 'rejected', processedAt: new Date().toISOString(), adminNote: reason }
              : w
          )
        );
        setRejectWithdrawalTarget(null);
      } catch (err: any) {
        setTabError(getFriendlyErrorMessage(err, lang));
      } finally {
        setIsProcessingAction(false);
      }
    });
  };

  // Payment Methods Form Actions
  const handleOpenNewPaymentMethod = () => {
    setPmErrorMessage(null);
    if (paymentMethods.length >= 10) {
      setPmErrorMessage('Maximum of 10 payment accounts allowed. Please delete or edit an existing account.');
      return;
    }
    setEditingPmId(null);
    setPmType('jazzcash');
    setPmTitle('');
    setPmTitleUr('');
    setPmAccountTitle('');
    setPmAccountNumber('');
    setPmBankName('');
    setPmInstructions('');
    setPmInstructionsUr('');
    setPmQrCodeBase64('');
    setPmActive(true);
    setIsEditingPm(true);
  };

  const handleOpenEditPaymentMethod = (pm: PaymentAccount) => {
    setPmErrorMessage(null);
    setEditingPmId(pm.id);
    setPmType(pm.type);
    setPmTitle(pm.title);
    setPmTitleUr(pm.titleUr || '');
    setPmAccountTitle(pm.accountTitle);
    setPmAccountNumber(pm.accountNumber);
    setPmBankName(pm.bankName || '');
    setPmInstructions(pm.instructions || '');
    setPmInstructionsUr(pm.instructionsUr || '');
    setPmQrCodeBase64(pm.qrCodeUrl || '');
    setPmActive(pm.active);
    setIsEditingPm(true);
  };

  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPmErrorMessage('Please upload an image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPmQrCodeBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSavePaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingPm) return; // Strict debouncing
    setPmErrorMessage(null);
    if (!pmTitle.trim() || !pmAccountTitle.trim() || !pmAccountNumber.trim()) {
      setPmErrorMessage('Please fill in Title, Account Title, and Account Number.');
      return;
    }

    try {
      setIsSavingPm(true);
      if (editingPmId) {
        const updates: Partial<PaymentAccount> = {
          type: pmType,
          title: pmTitle.trim(),
          titleUr: pmTitleUr.trim(),
          accountTitle: pmAccountTitle.trim(),
          accountNumber: pmAccountNumber.trim(),
          bankName: pmBankName.trim() || undefined,
          instructions: pmInstructions.trim(),
          instructionsUr: pmInstructionsUr.trim(),
          qrCodeUrl: pmQrCodeBase64 || undefined,
          active: pmActive,
          isActive: pmActive,
          status: pmActive ? 'active' : 'disabled',
        };
        await apiUpdatePaymentMethod(adminUser, editingPmId, updates);
        setPaymentMethods((prev) =>
          prev.map((pm) => (pm.id === editingPmId ? { ...pm, ...updates } : pm))
        );
        setPmActionMessage('Payment method updated successfully.');
      } else {
        const created = await apiAddPaymentMethod(adminUser, {
          type: pmType,
          title: pmTitle.trim(),
          titleUr: pmTitleUr.trim(),
          accountTitle: pmAccountTitle.trim(),
          accountNumber: pmAccountNumber.trim(),
          bankName: pmBankName.trim() || undefined,
          instructions: pmInstructions.trim(),
          instructionsUr: pmInstructionsUr.trim(),
          qrCodeUrl: pmQrCodeBase64 || undefined,
          active: pmActive,
          isActive: pmActive,
          status: pmActive ? 'active' : 'disabled',
          displayOrder: paymentMethods.length + 1,
        });
        setPaymentMethods((prev) => [...prev, created]);
        setPmActionMessage('New payment method added successfully.');
      }
      setIsEditingPm(false);
      setTimeout(() => setPmActionMessage(null), 3500);
    } catch (err: any) {
      setPmErrorMessage(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSavingPm(false);
    }
  };

  const handleSaveCustomGreeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setPmErrorMessage(null);
    try {
      setIsSavingGreeting(true);
      await apiUpdatePaymentSettings(adminUser, {
        customGreeting: customGreeting.trim(),
        customGreetingUr: customGreetingUr.trim(),
      });
      setGreetingActionMessage('Custom checkout greeting saved live!');
      setTimeout(() => setGreetingActionMessage(null), 3500);
    } catch (err: any) {
      setPmErrorMessage(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSavingGreeting(false);
    }
  };

  const handleDeletePaymentMethod = async (id: string) => {
    setPmErrorMessage(null);
    try {
      await apiDeletePaymentMethod(adminUser, id);
      setPaymentMethods((prev) => prev.filter((pm) => pm.id !== id));
      setPmActionMessage('Payment account deleted.');
      setTimeout(() => setPmActionMessage(null), 3500);
    } catch (err: any) {
      setPmErrorMessage(getFriendlyErrorMessage(err, lang));
    }
  };

  const handleTogglePaymentMethodActive = async (pm: PaymentAccount) => {
    const nextActive = !pm.active;
    try {
      await apiUpdatePaymentMethod(adminUser, pm.id, {
        active: nextActive,
        isActive: nextActive,
        status: nextActive ? 'active' : 'disabled',
      });
      setPaymentMethods((prev) =>
        prev.map((item) =>
          item.id === pm.id
            ? { ...item, active: nextActive, isActive: nextActive, status: nextActive ? 'active' : 'disabled' }
            : item
        )
      );
    } catch (err: any) {
      setPmErrorMessage(getFriendlyErrorMessage(err, lang));
    }
  };

  // Ads Banner Management Handlers (Requirement 1: Admin Panel Ads System)
  const handleUpdateBannerField = (bannerId: string, field: keyof FarmBanner, value: any) => {
    setBannersList((prev) =>
      prev.map((b) => (b.id === bannerId ? { ...b, [field]: value } : b))
    );
  };

  const handleBannerFileUpload = async (bannerId: string, file: File) => {
    if (!file) return;
    const validation = validateMediaUploadFile(file, 'photo');
    if (!validation.valid) {
      setBannerFeedbackMsg(isUr ? (validation.errorUrdu || validation.error || '') : (validation.error || 'Invalid file.'));
      return;
    }
    try {
      const res = await apiUploadMedia(file, 'banners', 'photo');
      if (res && res.url) {
        handleUpdateBannerField(bannerId, 'imageUrl', res.url);
        setBannerFeedbackMsg(isUr ? 'بینر تصویر سرور پر اپ لوڈ ہو گئی!' : 'Banner image uploaded to server.');
        setTimeout(() => setBannerFeedbackMsg(null), 3500);
        return;
      }
    } catch (err: any) {
      setBannerFeedbackMsg(err?.message || 'Banner upload failed.');
    }
  };

  const handleSaveBanner = async (banner: FarmBanner) => {
    try {
      setIsSavingBanners(true);
      await cloudUpdateBanner(banner);
      setBannerFeedbackMsg(isUr ? 'بینر کامیابی سے اپ ڈیٹ ہو گیا!' : `Banner #${banner.order} saved successfully!`);
      setTimeout(() => setBannerFeedbackMsg(null), 3500);
    } catch (err: any) {
      setBannerFeedbackMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSavingBanners(false);
    }
  };

  const handleSaveAllBanners = async () => {
    try {
      setIsSavingBanners(true);
      await cloudSaveBanners(bannersList);
      setBannerFeedbackMsg(isUr ? 'تمام بینرز کامیابی سے محفوظ ہو گئے!' : 'All 4 banners saved and synced live!');
      setTimeout(() => setBannerFeedbackMsg(null), 3500);
    } catch (err: any) {
      setBannerFeedbackMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSavingBanners(false);
    }
  };

  const handleResetBanners = async () => {
    try {
      setIsSavingBanners(true);
      await cloudSaveBanners(DEFAULT_BANNERS);
      setBannersList(DEFAULT_BANNERS);
      setBannerFeedbackMsg(isUr ? 'بینرز اصل حالت پر بحال کر دیے گئے۔' : 'Banners reset to default high-definition images.');
      setTimeout(() => setBannerFeedbackMsg(null), 3500);
    } catch (err: any) {
      setBannerFeedbackMsg(err.message || 'Error resetting banners');
    } finally {
      setIsSavingBanners(false);
    }
  };

  // Smart Local Cache Version Bump Handler (forces all investor apps to refresh local non-financial cache)
  const handleBumpCacheVersion = async () => {
    setIsBumpingConfigVersion(true);
    setCacheVersionMsg(null);
    try {
      const nextVersion = await apiBumpAppConfigVersion(adminUser, 'manual_refresh');
      setAppConfigVersion(nextVersion);
      setCacheVersionMsg(
        isUr
          ? `ایپ کیش ورژن v${nextVersion.version} پر اپ ڈیٹ ہو گیا۔ تمام صارفین کا لوکل کیش خودکار تازہ ہو جائے گا۔`
          : `App config cache bumped to v${nextVersion.version}. User apps will automatically refresh local content on next open/refresh.`
      );
      setTimeout(() => setCacheVersionMsg(null), 4500);
    } catch (err: any) {
      setCacheVersionMsg(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsBumpingConfigVersion(false);
    }
  };

  // Farm Profile Actions (Requirement 1: Fully Manual Admin Profile & Header - No forced Sargodha)
  const handleSaveFarmProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setProfileFeedbackMsg(null);
    try {
      const updatedProfile: FarmProfileSettings = {
        farmName: profileFarmName.trim() || 'Pak Hen Farm',
        farmBio: profileBio.trim(),
        farmBioUr: profileBioUr.trim(),
        location: profileLocation.trim(), // Blank if empty: strictly NO FORCED SARGODHA!
        helpline: profileHelpline.trim() || '03105625924',
        avatar: profileAvatar.trim() || '/golden-hen.svg',
        coverUrl: profileCover.trim() || '/banners/banner-1.jpg',
        updatedAt: new Date().toISOString(),
      };
      await cloudSaveFarmProfile(updatedProfile);
      const latestVersion = await apiGetAppConfigVersion().catch(() => null);
      if (latestVersion) setAppConfigVersion(latestVersion);
      setProfileFeedbackMsg(isUr ? 'فارم پروفائل اور ہیڈر کامیابی سے محفوظ ہو گیا!' : 'Official farm profile & header saved successfully!');
      setTimeout(() => setProfileFeedbackMsg(null), 4000);
    } catch (err: any) {
      console.error('Failed to save farm profile', err);
      setProfileFeedbackMsg(err.message || 'Error saving farm profile');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleResetProfileToDefaults = async () => {
    try {
      setIsSavingProfile(true);
      await cloudSaveFarmProfile(DEFAULT_FARM_PROFILE);
      const latestVersion = await apiGetAppConfigVersion().catch(() => null);
      if (latestVersion) setAppConfigVersion(latestVersion);
      setProfileFarmName(DEFAULT_FARM_PROFILE.farmName);
      setProfileBio(DEFAULT_FARM_PROFILE.farmBio);
      setProfileBioUr(DEFAULT_FARM_PROFILE.farmBioUr || '');
      setProfileLocation(DEFAULT_FARM_PROFILE.location);
      setProfileHelpline(DEFAULT_FARM_PROFILE.helpline);
      setProfileAvatar(DEFAULT_FARM_PROFILE.avatar);
      setProfileCover(DEFAULT_FARM_PROFILE.coverUrl || '');
      setProfileFeedbackMsg(isUr ? 'فارم پروفائل اصل حالت پر بحال ہو گئی!' : 'Farm profile reset to clean defaults (location blank).');
      setTimeout(() => setProfileFeedbackMsg(null), 3500);
    } catch (err: any) {
      setProfileFeedbackMsg(err.message || 'Error resetting farm profile');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleAvatarFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateMediaUploadFile(file, 'photo');
    if (!validation.valid) {
      setProfileFeedbackMsg(isUr ? (validation.errorUrdu || validation.error || '') : (validation.error || 'Invalid file.'));
      return;
    }
    try {
      const res = await apiUploadMedia(file, 'profile', 'photo');
      if (res && res.url) {
        setProfileAvatar(res.url);
        return;
      }
    } catch (err: any) {
      setProfileFeedbackMsg(err?.message || 'Error uploading avatar');
    }
  };

  const handleCoverFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateMediaUploadFile(file, 'photo');
    if (!validation.valid) {
      setProfileFeedbackMsg(isUr ? (validation.errorUrdu || validation.error || '') : (validation.error || 'Invalid file.'));
      return;
    }
    try {
      const res = await apiUploadMedia(file, 'profile', 'photo');
      if (res && res.url) {
        setProfileCover(res.url);
        return;
      }
    } catch (err: any) {
      setProfileFeedbackMsg(err?.message || 'Error uploading cover photo');
    }
  };

  // 2. SOS Notification Read/Unread Toggle Logic (Requirement 2)
  const markSOSAsRead = async (notificationId: string, readState: boolean = true) => {
    setTickets((prev) =>
      prev.map((item) => (item.id === notificationId ? { ...item, read: readState } : item))
    );

    try {
      let sosList: any[] = JSON.parse(localStorage.getItem('adminSOSInbox') || '[]');
      const idx = sosList.findIndex((item) => item.id === notificationId);
      if (idx >= 0) {
        sosList[idx].read = readState;
      } else {
        sosList.push({ id: notificationId, read: readState });
      }
      localStorage.setItem('adminSOSInbox', JSON.stringify(sosList));
    } catch (e) {}

    try {
      await cloudToggleTicketRead(notificationId, readState);
    } catch (e) {
      console.warn('Error syncing SOS read status to cloud:', e);
    }
  };

  const markAllSOSAsRead = async () => {
    const updated = tickets.map((t) => ({ ...t, read: true }));
    setTickets(updated);
    try {
      localStorage.setItem(
        'adminSOSInbox',
        JSON.stringify(updated.map((t) => ({ id: t.id, read: true })))
      );
    } catch (e) {}

    const unreadOnes = tickets.filter((t) => !t.read);
    for (const t of unreadOnes) {
      cloudToggleTicketRead(t.id, true).catch(() => {});
    }
  };

  // 3. Remove Fake Demo Users & Keep Only Real Registered Users (Requirement 3)
  const handleCleanFakeUsers = () => {
    cleanFakeUsers();
    setUsersList((prev) => normalizeAdminUsers<UserAccount>(prev));
    setUserActionMessage(
      isUr
        ? 'جعلی اور ڈمی صارفین کامیابی سے صاف کر دیے گئے۔ صرف حقیقی رجسٹرڈ سرمایہ کار باقی ہیں۔'
        : 'Fake and dummy studio users cleaned successfully. Only verified real registered accounts preserved.'
    );
    setTimeout(() => setUserActionMessage(null), 4000);
  };

  // SOS Ticket Reply Action
  const handleSendTicketReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketForReply || !ticketReplyText.trim()) return;
    setTabError(null);

    try {
      setIsReplyingTicket(true);
      const replyBody = ticketReplyText.trim();
      await apiReplyTicket(adminUser, selectedTicketForReply.id, replyBody);
      const repliedId = selectedTicketForReply.id;
      const repliedAt = new Date().toISOString();
      setTickets((prev) =>
        prev.map((tk) =>
          tk.id === repliedId
            ? { ...tk, status: 'resolved', staffReply: replyBody, repliedAt, read: true }
            : tk
        )
      );
      setTicketSuccessMsg('Reply sent and ticket resolved successfully!');
      setSelectedTicketForReply(null);
      setTicketReplyText('');
      setTimeout(() => setTicketSuccessMsg(null), 4000);
    } catch (err: any) {
      setTabError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsReplyingTicket(false);
    }
  };

  // Admin SOS Lock Controls: Unlock back to unassigned or Reassign to another active staff
  const handleAdminUnlockTicket = async (tkt: SupportTicket) => {
    if (ticketLockActionId) return;
    setTabError(null);
    try {
      setTicketLockActionId(tkt.id);
      const updated = await apiAdminUnlockOrReassignTicket(adminUser, tkt.id);
      setTickets((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setTicketSuccessMsg(
        isUr
          ? `ٹکٹ ${tkt.id} کا لاک کھول دیا گیا ہے — اب یہ دوبارہ تمام فعال اسٹاف کے لیے دستیاب ہے۔`
          : `Ticket ${tkt.id} unlocked and returned to the unassigned SOS queue.`
      );
      setTimeout(() => setTicketSuccessMsg(null), 4500);
    } catch (err: any) {
      setTabError(getFriendlyErrorMessage(err, lang));
    } finally {
      setTicketLockActionId(null);
    }
  };

  const handleAdminReassignTicket = async (tkt: SupportTicket) => {
    if (ticketLockActionId) return;
    const chosenStaffId = reassignStaffMap[tkt.id];
    const targetStaff = staffMembers.find(
      (s) =>
        s.id === chosenStaffId &&
        s.staffActive !== false &&
        s.status !== 'banned' &&
        s.status !== 'suspended'
    );
    if (!targetStaff) {
      setTabError(
        isUr
          ? 'براہ کرم ری-اسائن کرنے کے لیے پہلے ایک فعال اسٹاف ممبر منتخب کریں۔'
          : 'Please select an active staff member to reassign this ticket to.'
      );
      return;
    }

    setTabError(null);
    try {
      setTicketLockActionId(tkt.id);
      const updated = await apiAdminUnlockOrReassignTicket(adminUser, tkt.id, targetStaff);
      setTickets((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setReassignStaffMap((prev) => {
        const next = { ...prev };
        delete next[tkt.id];
        return next;
      });
      setTicketSuccessMsg(
        isUr
          ? `ٹکٹ ${tkt.id} کامیابی سے ${targetStaff.fullName} کو ری-اسائن کر دیا گیا۔`
          : `Ticket ${tkt.id} reassigned and locked to ${targetStaff.fullName}.`
      );
      setTimeout(() => setTicketSuccessMsg(null), 4500);
    } catch (err: any) {
      setTabError(getFriendlyErrorMessage(err, lang));
    } finally {
      setTicketLockActionId(null);
    }
  };

  const handleUpdateStats = async (e: React.FormEvent) => {
    e.preventDefault();
    setTabError(null);
    const total = parseInt(totalCollectedInput, 10) || 0;
    const cracked = parseInt(crackedInput, 10) || 0;
    const net = Math.max(0, total - cracked);

    try {
      const updated = await apiUpdateStats(adminUser, {
        totalCollected: total,
        cracked: cracked,
        netFresh: net,
      });
      setGlobalStats(updated);
      setStatsSuccess(true);
      setStatsSyncMessage(null);
      setTimeout(() => setStatsSuccess(false), 3000);
    } catch (err: any) {
      setTabError(getFriendlyErrorMessage(err, lang));
    }
  };

  const handleSyncStatsFromSheds = async () => {
    try {
      setIsSyncingStatsFromSheds(true);
      setStatsSuccess(false);
      const synced = await apiSyncGlobalStatsFromSheds(adminUser);
      setGlobalStats(synced);
      setTotalCollectedInput(String(synced.totalCollected || 0));
      setCrackedInput(String(synced.cracked || 0));
      setStatsSyncMessage(strings.statsSyncedFromShedsSuccess);
      setTimeout(() => setStatsSyncMessage(null), 4000);
    } catch (err: any) {
      setStatsSyncMessage(err?.message || 'Error syncing global stats from sheds');
    } finally {
      setIsSyncingStatsFromSheds(false);
    }
  };

  // Shed Management Handlers - Independent 5-Shed Tracking (Shed-101 to Shed-105)
  const nowShedCalc = new Date();
  const safeShedsList = safeArray<FarmShed>(sheds);
  const safeUsersForSheds = safeArray<UserAccount>(usersList).map((u) => ({
    ...u,
    packages: normalizePackagesList<PurchasedPackage>(u?.packages),
  }));
  const shedHensSumMap: Record<string, number> = {};
  for (const baseShed of INITIAL_SHEDS) {
    shedHensSumMap[baseShed.id] = calculateShedDynamicSum(baseShed.id, safeUsersForSheds, nowShedCalc);
  }
  const normalizedSheds = mergeAllSheds(safeShedsList, shedHensSumMap).map((merged) => {
    const rawMatch = safeShedsList.find((s) => s.id === merged.id);
    const liveHens = Math.max(safeNumber(merged?.totalHens, 0), safeNumber(rawMatch?.totalHens, 0));
    const cracked = getShedCrackedEggsCount({ ...merged, totalHens: liveHens });
    const dailyEggs =
      typeof rawMatch?.dailyEggCollection === 'number' && Number.isFinite(rawMatch.dailyEggCollection)
        ? rawMatch.dailyEggCollection
        : liveHens;
    return {
      ...merged,
      totalHens: liveHens,
      dailyEggCollection: dailyEggs,
      crackedEggsCount: cracked,
      netFreshEggs: Math.max(0, dailyEggs - cracked),
    };
  });

  const selectedShed = normalizedSheds.find((s) => s.id === selectedShedId) || normalizedSheds[0] || INITIAL_SHEDS[0];

  const handleSelectShed = (shedId: string) => {
    setSelectedShedId(shedId);
    const target = normalizedSheds.find((s) => s.id === shedId);
    if (target) {
      setCrackedRateInput(String(getShedCrackedEggsCount(target)));
      setDailyEggCollectionInput(String(target.dailyEggCollection ?? target.totalHens ?? 0));
    }
    setMortalityDeathsInput('');
    setShedSuccessMessage(null);
    setShedErrorMessage(null);
  };

  const handleApplyMortality = async (e: React.FormEvent) => {
    e.preventDefault();
    setShedSuccessMessage(null);
    setShedErrorMessage(null);
    const deaths = parseInt(mortalityDeathsInput, 10);
    if (isNaN(deaths) || deaths <= 0) {
      setShedErrorMessage(isUr ? 'براہ کرم درست تعداد درج کریں۔' : 'Please enter a valid death count greater than 0.');
      return;
    }
    try {
      setShedActionLoading(true);
      await apiApplyShedMortality(adminUser, selectedShedId, deaths);
      // Reload ONLY the 5 shed docs (5 reads) so updated mortality & totalHens display accurately
      const freshSheds = await apiGetSheds(true);
      setSheds(freshSheds);
      setShedSuccessMessage(
        strings.mortalityAppliedSuccess.replace('{count}', String(deaths))
      );
      setMortalityDeathsInput('');
    } catch (err: any) {
      setShedErrorMessage(getFriendlyErrorMessage(err, lang));
    } finally {
      setShedActionLoading(false);
    }
  };

  const handleUpdateCracking = async (e: React.FormEvent) => {
    e.preventDefault();
    setShedSuccessMessage(null);
    setShedErrorMessage(null);
    const crackedCount = parseInt(crackedRateInput, 10);
    const dailyEggsCount =
      dailyEggCollectionInput.trim() === ''
        ? selectedShed.dailyEggCollection ?? selectedShed.totalHens ?? 0
        : parseInt(dailyEggCollectionInput, 10);

    if (isNaN(crackedCount) || crackedCount < 0) {
      setShedErrorMessage(isUr ? 'براہ کرم ٹوٹے ہوئے انڈوں کی درست تعداد درج کریں (مثلاً: 50)' : 'Please enter a valid number of cracked eggs (e.g. 50).');
      return;
    }
    if (isNaN(dailyEggsCount) || dailyEggsCount < 0) {
      setShedErrorMessage(isUr ? 'براہ کرم روزانہ جمع شدہ انڈوں کی درست تعداد درج کریں' : 'Please enter a valid daily egg collection count.');
      return;
    }
    try {
      setShedActionLoading(true);
      const updatedShed = await apiUpdateShedDailyLog(adminUser, selectedShedId, {
        dailyEggCollection: dailyEggsCount,
        crackedEggsCount: crackedCount,
      });
      setSheds((prev) =>
        mergeAllSheds(prev).map((s) => (s.id === selectedShedId ? { ...s, ...updatedShed } : s))
      );
      setShedSuccessMessage(
        strings.crackingUpdatedSuccess
          .replace(/\{shedId\}/g, selectedShedId)
          .replace('{cracked}', String(crackedCount))
      );
    } catch (err: any) {
      setShedErrorMessage(getFriendlyErrorMessage(err, lang));
    } finally {
      setShedActionLoading(false);
    }
  };

  const handleToggleSickness = async (isSick: boolean) => {
    setShedSuccessMessage(null);
    setShedErrorMessage(null);
    try {
      setShedActionLoading(true);
      await apiDeclareShedSickness(adminUser, selectedShedId, isSick);
      setSheds((prev) =>
        mergeAllSheds(prev).map((s) =>
          s.id === selectedShedId ? { ...s, hasSicknessAlert: isSick } : s
        )
      );
      if (isSick) {
        setShedSuccessMessage(
          strings.sicknessAlertSentSuccess.replace('{shedId}', selectedShedId)
        );
      } else {
        setShedSuccessMessage(
          strings.sicknessResolvedSuccess.replace('{shedId}', selectedShedId)
        );
      }
    } catch (err: any) {
      setShedErrorMessage(getFriendlyErrorMessage(err, lang));
    } finally {
      setShedActionLoading(false);
    }
  };

  const handleSetUserStatus = async (targetUser: UserAccount, newStatus: 'active' | 'suspended' | 'banned') => {
    if (targetUser.role === 'admin') {
      setUserActionMessage('Cannot change status of an Administrator account.');
      setTimeout(() => setUserActionMessage(null), 3000);
      return;
    }

    const defaultReason =
      newStatus === 'banned'
        ? 'Account banned by Administrator (Violation of Farm Terms)'
        : newStatus === 'suspended'
        ? 'Account suspended by Administrator'
        : '';

    try {
      setUpdatingUserId(targetUser.id);
      // Direct backend Firestore database workflow
      await apiSetUserStatus(adminUser, targetUser.id, newStatus, defaultReason);
      
      const msg = isUr
        ? `صارف ${targetUser.fullName} کی حیثیت کامیابی سے ${newStatus === 'active' ? 'بحال' : newStatus === 'suspended' ? 'معطل' : 'بین'} کر دی گئی۔`
        : `User ${targetUser.fullName} status updated to ${newStatus.toUpperCase()}.`;
      setUserActionMessage(msg);
      
      // Update UI state immediately
      setUsersList((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, status: newStatus, statusReason: defaultReason } : u))
      );
      setTimeout(() => setUserActionMessage(null), 4000);
    } catch (err: any) {
      console.error('Failed to update user status:', err);
      setUserActionMessage(err.message || 'Error updating user status');
      setTimeout(() => setUserActionMessage(null), 4000);
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleSendCustomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setTabError(null);
    if (!customMsgSubject.trim() || !customMsgBody.trim()) {
      setTabError(isUr ? 'براہ کرم عنوان اور پیغام درج کریں۔' : 'Please provide both subject and message body.');
      return;
    }
    try {
      setIsSendingCustomMsg(true);
      const targetUserId = messageModalTarget === 'ALL' ? 'ALL' : messageModalTarget?.id;
      const res = await apiSendAdminCustomMessage(adminUser, {
        targetUserId,
        subject: customMsgSubject.trim(),
        message: customMsgBody.trim(),
      });
      setUserActionMessage(
        isUr
          ? `پیغام کامیابی سے ${res.count} صارف(ین) کے ان باکس میں بھیج دیا گیا!`
          : `Official message dispatched to ${res.count} user inbox(es)!`
      );
      setMessageModalTarget(null);
      setCustomMsgSubject('');
      setCustomMsgBody('');
      setTimeout(() => setUserActionMessage(null), 4000);
    } catch (err: any) {
      setTabError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSendingCustomMsg(false);
    }
  };

  const pendingOrders = orders.filter((o) => o.status === 'pending');
  const pendingWithdrawalsList = withdrawals.filter((w) => w.status === 'pending');
  const pendingMedicalList = medicalPayments.filter((m) => m.status === 'pending');

  // Merged real-time Admin Alerts (persisted alerts + backfill hydration for pre-existing active capital exit notices)
  const usersByIdMap = new Map<string, UserAccount>();
  for (const u of safeUsersForSheds) {
    if (u && u.id) usersByIdMap.set(u.id, u);
  }
  const mergedAdminAlerts = mergeAndHydrateAdminNotifications(
    adminAlerts,
    capitalExits,
    withdrawals,
    usersByIdMap,
    new Set(dismissedSyntheticAlertIds)
  );
  const unreadAdminAlerts = mergedAdminAlerts.filter((a) => !a.read);
  const capitalExitSummary = summarizeCapitalExitNotices(capitalExits);

  const handleMarkSingleAlertRead = async (alert: AdminNotification) => {
    if (alert.syntheticBackfill) {
      setDismissedSyntheticAlertIds((prev) =>
        prev.includes(alert.id) ? prev : [...prev, alert.id]
      );
      return;
    }
    setAdminAlerts((prev) =>
      prev.map((a) => (a.id === alert.id ? { ...a, read: true } : a))
    );
    try {
      await apiMarkAdminAlertRead(alert.id, adminUser);
    } catch {
      // Non-blocking read receipt
    }
  };

  const handleMarkAllAlertsRead = async () => {
    const syntheticIds = unreadAdminAlerts
      .filter((a) => a.syntheticBackfill)
      .map((a) => a.id);
    const persistedIds = unreadAdminAlerts
      .filter((a) => !a.syntheticBackfill)
      .map((a) => a.id);

    if (syntheticIds.length > 0) {
      setDismissedSyntheticAlertIds((prev) => Array.from(new Set([...prev, ...syntheticIds])));
    }
    if (persistedIds.length > 0) {
      setAdminAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
      try {
        await apiMarkAllAdminAlertsRead(persistedIds, adminUser);
      } catch {
        // Non-blocking
      }
    }
    setLiveAlertToast(null);
  };

  const handleOpenAdminAlert = async (alert: AdminNotification) => {
    if (!alert.read) {
      void handleMarkSingleAlertRead(alert);
    }
    setShowAlertsDrawer(false);
    setLiveAlertToast(null);
    if (
      alert.type === 'capital_exit_submitted' ||
      alert.type === 'capital_exit_cancelled'
    ) {
      setHighlightedExitId(alert.referenceId);
      setActiveTab('capital_exits');
    } else if (alert.type === 'withdrawal_submitted') {
      setActiveTab('withdrawals');
    }
  };

  // Filtered users for Users Directory (null-safe against incomplete Firestore docs)
  const safeUsersList = safeArray<UserAccount>(usersList);
  const filteredUsers = safeUsersList.filter((u) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      safeLower(u?.fullName).includes(q) ||
      safeLower(u?.email).includes(q) ||
      safeLower(u?.id).includes(q) ||
      String(u?.phone ?? '').includes(q) ||
      String(u?.easypaisaNumber ?? '').includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Real-Time Toast Notification when a brand-new Capital Exit or Withdrawal alert arrives */}
      {liveAlertToast && (
        <div
          role="status"
          className="fixed top-4 right-4 z-50 max-w-md w-[calc(100%-2rem)] rounded-2xl border-2 border-[#d4af37] bg-gradient-to-br from-[#0a2618] via-[#0d3320] to-[#051a10] p-4 shadow-2xl shadow-black/60 text-xs space-y-2.5 animate-in fade-in"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-[#f3df88] font-black">
              <Bell className="h-4 w-4 text-[#d4af37] animate-bounce shrink-0" />
              <span>{isUr ? liveAlertToast.titleUr : liveAlertToast.titleEn}</span>
            </div>
            <button
              type="button"
              onClick={() => setLiveAlertToast(null)}
              aria-label={isUr ? 'بند کریں' : 'Dismiss toast'}
              className="rounded-lg p-1 text-[#f3df88]/70 hover:text-[#f3df88] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="text-[#f4efe6]/85 leading-relaxed">
            {isUr ? liveAlertToast.messageUr : liveAlertToast.messageEn}
          </p>
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="font-mono text-[10px] text-[#f3df88]/75">
              {liveAlertToast.referenceId} • Rs. {safeMoney(liveAlertToast?.amountPkr)}
            </span>
            <button
              type="button"
              onClick={() => handleOpenAdminAlert(liveAlertToast)}
              className="rounded-xl bg-[#d4af37] px-3 py-1.5 text-[11px] font-black text-[#051a10] hover:brightness-110 cursor-pointer"
            >
              {isUr ? 'تفصیل کھولیں →' : 'Inspect Now →'}
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/30 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#d4af37] text-[#051a10]">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-[#d4af37] font-serif">
              {strings.adminPortalTitle}
            </h2>
          </div>
          <p className="text-xs text-[#f4efe6]/70 mt-1">
            {isUr ? 'ایڈمن کنٹرول روم — مرکزی ڈیٹا بیس لائیو مطابقت پذیری (Centralized Cloud Sync)' : 'Admin Control Room — Real-Time Centralized Cloud Sync Across All Devices'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowAlertsDrawer((prev) => !prev)}
            aria-label={isUr ? 'ایڈمن الرٹس' : 'Admin Notifications'}
            className={`relative flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer active:scale-95 transition-all ${
              unreadAdminAlerts.length > 0
                ? 'border-amber-400/70 bg-amber-950/60 text-amber-200 hover:bg-amber-950/85'
                : 'border-[#d4af37]/40 bg-[#0a2618] text-[#f3df88] hover:bg-[#0f3422]'
            }`}
          >
            <Bell className={`h-3.5 w-3.5 ${unreadAdminAlerts.length > 0 ? 'text-amber-300' : 'text-[#d4af37]'}`} />
            <span>{isUr ? 'الرٹس' : 'Alerts'}</span>
            {unreadAdminAlerts.length > 0 && (
              <span className="inline-flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white">
                {unreadAdminAlerts.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => loadTabData(activeTab, true)}
            disabled={isRefreshingTab || loading}
            className="flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#0a2618] px-3.5 py-2 text-xs font-bold text-[#f3df88] hover:bg-[#0f3422] cursor-pointer active:scale-95 transition-all disabled:opacity-55 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingTab || loading ? 'animate-spin' : ''}`} />
            <span>
              {isRefreshingTab || loading
                ? isUr
                  ? 'لوڈ ہو رہا ہے...'
                  : 'Refreshing...'
                : isUr
                ? 'موجودہ ٹیب ریفریش کریں'
                : 'Refresh Tab'}
            </span>
          </button>
        </div>
      </div>

      {/* Persistent Priority Alert Banner when Unread Capital Exit or Withdrawal Alerts Exist */}
      {unreadAdminAlerts.length > 0 && !showAlertsDrawer && (() => {
        const latestUnread = unreadAdminAlerts[0];
        const isExitAlert =
          latestUnread.type === 'capital_exit_submitted' ||
          latestUnread.type === 'capital_exit_cancelled';
        return (
          <div className="rounded-2xl border-2 border-amber-400/55 bg-gradient-to-r from-amber-950/80 via-[#0a2618] to-[#051a10] px-4 py-3.5 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-300">
                <Bell className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded-md bg-rose-500/25 border border-rose-400/45 px-2 py-0.5 text-[10px] font-black uppercase text-rose-200">
                    {unreadAdminAlerts.length}{' '}
                    {isUr ? 'نئے ایڈمن الرٹس' : 'Unread Admin Alert(s)'}
                  </span>
                  <span className="font-black text-[#f3df88]">
                    {isUr ? latestUnread.titleUr : latestUnread.titleEn}
                  </span>
                </div>
                <p className="text-[#f4efe6]/85 mt-1 leading-relaxed">
                  <strong className="text-[#f4efe6]">{latestUnread.userName}</strong>{' '}
                  <span className="font-mono text-[#f3df88]/80">
                    ({latestUnread.userPhone || latestUnread.userEmail} • ID: {latestUnread.userId})
                  </span>{' '}
                  — <strong className="text-amber-300 font-mono">Rs. {safeMoney(latestUnread?.amountPkr)}</strong>
                  {' • '}
                  <span className="font-mono">{latestUnread.referenceId}</span>
                  {latestUnread.noticeEndsAt && (
                    <span className="font-mono text-[#f4efe6]/70">
                      {' • '}
                      {isUr ? 'میچورٹی:' : 'Maturity:'}{' '}
                      {safeDateString(latestUnread.noticeEndsAt)}
                    </span>
                  )}
                  <span className="font-mono text-[#f4efe6]/55">
                    {' • '}
                    {safeDateTimeString(latestUnread.createdAt)}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleOpenAdminAlert(latestUnread)}
                className="rounded-xl bg-[#d4af37] px-3.5 py-2 text-[11px] font-black text-[#051a10] hover:brightness-110 cursor-pointer"
              >
                {isExitAlert
                  ? isUr
                    ? 'کیپٹل ایگزٹ نوٹس کھولیں →'
                    : 'Open Capital Exit Notice →'
                  : isUr
                  ? 'نکلوائی کھولیں →'
                  : 'Open Withdrawal →'}
              </button>
              <button
                type="button"
                onClick={() => setShowAlertsDrawer(true)}
                className="rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-2 text-[11px] font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
              >
                {isUr ? `تمام الرٹس (${mergedAdminAlerts.length})` : `All Alerts (${mergedAdminAlerts.length})`}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Expandable Admin Notification Center Drawer */}
      {showAlertsDrawer && (
        <div className="rounded-3xl border-2 border-[#d4af37]/45 bg-[#0a2618]/95 p-5 shadow-2xl space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d4af37]/25 pb-3">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-[#d4af37]" />
              <div>
                <h3 className="text-sm font-black text-[#f4efe6]">
                  {isUr
                    ? 'ایڈمن ریئل ٹائم نوٹیفکیشن سینٹر (سرمایہ واپسی اور نکلوائی)'
                    : 'Admin Real-Time Alert Queue (Capital Exits & Withdrawals)'}
                </h3>
                <p className="text-[11px] text-[#f4efe6]/60">
                  {isUr
                    ? 'تمام موجودہ فعال نوٹسز اور نئی درخواستیں لائیو محفوظ اور ظاہر ہوتی ہیں'
                    : 'Includes all live submissions, cancellations, and pre-existing active capital exit notices'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {unreadAdminAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllAlertsRead}
                  className="rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-3 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-950 cursor-pointer"
                >
                  {isUr ? 'سب پڑھا ہوا نشان زد کریں' : 'Mark All Read'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAlertsDrawer(false)}
                className="rounded-xl border border-[#d4af37]/30 bg-[#051a10] p-1.5 text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {mergedAdminAlerts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#d4af37]/20 bg-[#051a10]/60 p-6 text-center text-xs text-[#f4efe6]/55">
              {isUr
                ? 'اس وقت کوئی سرمایہ واپسی یا نکلوائی کا الرٹ موجود نہیں۔'
                : 'No capital exit or withdrawal alerts yet.'}
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {mergedAdminAlerts.map((alert) => {
                const typeBadge =
                  alert.type === 'capital_exit_submitted'
                    ? {
                        label: isUr ? 'کیپٹل ایگزٹ نوٹس' : 'Capital Exit Notice',
                        cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
                      }
                    : alert.type === 'capital_exit_cancelled'
                    ? {
                        label: isUr ? 'ایگزٹ منسوخ' : 'Exit Cancelled',
                        cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
                      }
                    : {
                        label: isUr ? 'منافع نکلوائی' : 'Withdrawal Request',
                        cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
                      };
                return (
                  <div
                    key={alert.id}
                    className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      alert.read
                        ? 'border-[#d4af37]/15 bg-[#051a10]/55 opacity-80'
                        : 'border-amber-400/45 bg-[#051a10]/90'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {!alert.read && (
                          <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
                        )}
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${typeBadge.cls}`}
                        >
                          {typeBadge.label}
                        </span>
                        <span className="font-mono font-bold text-[#f3df88]">
                          {alert.referenceId}
                        </span>
                        <span className="font-mono font-black text-amber-300">
                          Rs. {safeMoney(alert?.amountPkr)}
                        </span>
                      </div>
                      <div className="text-[#f4efe6] font-semibold">
                        {alert.userName}{' '}
                        <span className="font-mono text-[11px] text-[#f4efe6]/65 font-normal">
                          ({alert.userPhone || alert.userEmail} • ID: {alert.userId})
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[#f4efe6]/55 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>
                          {isUr ? 'وقت:' : 'Submitted:'}{' '}
                          {safeDateTimeString(alert.createdAt)}
                        </span>
                        {alert.noticeEndsAt && (
                          <span className="text-[#f3df88]/80">
                            {isUr ? 'میچورٹی:' : 'Maturity:'}{' '}
                            {safeDateString(alert.noticeEndsAt)}
                          </span>
                        )}
                        {alert.shedIds && alert.shedIds.length > 0 && (
                          <span className="text-emerald-300/80">
                            {alert.shedIds.join(', ')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!alert.read && (
                        <button
                          type="button"
                          onClick={() => handleMarkSingleAlertRead(alert)}
                          className="rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-2.5 py-1.5 text-[11px] font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
                        >
                          {isUr ? 'پڑھا گیا' : 'Mark Read'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenAdminAlert(alert)}
                        className="rounded-xl bg-[#d4af37] px-3 py-1.5 text-[11px] font-black text-[#051a10] hover:brightness-110 cursor-pointer"
                      >
                        {isUr ? 'کھولیں →' : 'Inspect →'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Graceful Non-Blocking Tab / Quota Error Banner */}
      {tabError && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/50 bg-amber-950/75 px-4 py-3 text-xs text-amber-100 shadow-lg">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <span className="leading-relaxed">{tabError}</span>
          </div>
          <button
            type="button"
            onClick={() => setTabError(null)}
            aria-label={isUr ? 'بند کریں' : 'Dismiss error'}
            className="shrink-0 rounded-lg p-1 text-amber-300 hover:bg-amber-900/50 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Admin Financial Overview ('My Wallet') & Users Statistics Box (Lazy Tab-Aware) */}
      <div className="rounded-3xl border border-[#d4af37]/40 bg-gradient-to-br from-[#0a2618] via-[#0d3420] to-[#051a10] p-6 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-[#d4af37]" />
            <h3 className="text-base font-bold text-[#f4efe6]">{strings.adminWalletOverview}</h3>
          </div>
          <span className="text-[11px] font-semibold text-[#d4af37] bg-[#051a10] px-2.5 py-1 rounded-full border border-[#d4af37]/30">
            {isUr ? 'مرکزی کلاؤڈ ڈیٹا بیس • ٹیب بیسڈ لوڈنگ' : 'Centralized Cloud DB • On-Demand Tab Loading'}
          </span>
        </div>

        {/* 5 Statistics Boxes Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {/* Total Approved Deposits */}
          <div
            onClick={() => setActiveTab('orders')}
            role="button"
            tabIndex={0}
            className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5 space-y-1 cursor-pointer hover:border-[#d4af37]/50 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-400">
              <ArrowDownLeft className="h-3.5 w-3.5" />
              <span>{strings.adminTotalDeposits}</span>
            </div>
            <div className="text-lg sm:text-xl font-black text-emerald-300">
              {loadedTabs.orders ? `Rs. ${totalApprovedDeposits.toLocaleString()}` : isUr ? 'ٹیب کھولیں' : 'Open Orders'}
            </div>
          </div>

          {/* Total Payouts Completed */}
          <div
            onClick={() => setActiveTab('withdrawals')}
            role="button"
            tabIndex={0}
            className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5 space-y-1 cursor-pointer hover:border-[#d4af37]/50 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-400">
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>{strings.adminTotalPaidOut}</span>
            </div>
            <div className="text-lg sm:text-xl font-black text-amber-300">
              {loadedTabs.withdrawals ? `Rs. ${totalPaidOut.toLocaleString()}` : isUr ? 'ٹیب کھولیں' : 'Open Payouts'}
            </div>
          </div>

          {/* Pending Payouts */}
          <div
            onClick={() => setActiveTab('withdrawals')}
            role="button"
            tabIndex={0}
            className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5 space-y-1 cursor-pointer hover:border-[#d4af37]/50 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-400">
              <Clock className="h-3.5 w-3.5" />
              <span>{strings.adminPendingPayouts}</span>
            </div>
            <div className="text-lg sm:text-xl font-black text-rose-300">
              {loadedTabs.withdrawals ? `Rs. ${pendingPayouts.toLocaleString()}` : isUr ? 'ٹیب کھولیں' : 'Open Payouts'}
            </div>
          </div>

          {/* Net Farm Reserve */}
          <div className="rounded-2xl border border-[#d4af37]/40 bg-[#051a10]/90 p-3.5 space-y-1">
            <div className="text-[11px] font-bold text-[#f3df88]">
              {isUr ? 'خالص فارم فنڈز' : 'Net Farm Reserve'}
            </div>
            <div className="text-lg sm:text-xl font-black text-[#d4af37]">
              {loadedTabs.orders && loadedTabs.withdrawals
                ? `Rs. ${netFarmBalance.toLocaleString()}`
                : loadedTabs.orders
                ? `Rs. ${totalApprovedDeposits.toLocaleString()}`
                : '—'}
            </div>
          </div>

          {/* TOTAL USERS STATISTICS BOX WITH LAZY DRILL-DOWN */}
          <div
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setActiveTab('users');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveTab('users');
              }
            }}
            role="button"
            tabIndex={0}
            className={`rounded-2xl border p-3.5 space-y-1 cursor-pointer transition-all duration-200 group active:scale-95 shadow-md ${
              activeTab === 'users'
                ? 'border-[#f3df88] bg-[#0f3823] ring-2 ring-[#d4af37]'
                : 'border-[#d4af37]/50 bg-gradient-to-br from-[#0c311e] to-[#051a10] hover:border-[#d4af37] hover:bg-[#0f3422]'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#f3df88]">
              <div className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-[#d4af37] group-hover:scale-110 transition-transform" />
                <span>{strings.adminTotalUsers}</span>
              </div>
              <ChevronRight className="h-3.5 w-3.5 text-[#d4af37] group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="text-lg sm:text-xl font-black text-white group-hover:text-[#f3df88] transition-colors">
              {loadedTabs.users
                ? `${safeUsersForSheds.length} ${isUr ? 'صارفین' : 'Users'}`
                : isUr
                ? 'لوڈ کریں →'
                : 'View Users →'}
            </div>
            <div className="text-[10px] text-[#d4af37]/80 flex items-center gap-1 font-semibold">
              <span>{strings.clickToViewUsers}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Admin Tabs (Balanced 3-Row Dedicated Control Tabs) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 rounded-2xl bg-[#0a2618] p-1.5 border border-[#d4af37]/30">
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('orders');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'orders'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span>{strings.adminNavOrders}</span>
          {pendingOrders.length > 0 && (
            <span className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white">
              {pendingOrders.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('withdrawals');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'withdrawals'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span>{strings.adminNavWithdrawals}</span>
          {pendingWithdrawalsList.length > 0 && (
            <span className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-black text-[#051a10]">
              {pendingWithdrawalsList.length}
            </span>
          )}
        </button>

        {/* Dedicated Capital Exit Notices Tab */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('capital_exits');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'capital_exits'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <CalendarClock className="h-3.5 w-3.5" />
            <span>{isUr ? 'کیپٹل ایگزٹ نوٹسز' : 'Capital Exit Notices'}</span>
            {capitalExitSummary.openCount > 0 && (
              <span className="inline-flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white">
                {capitalExitSummary.openCount}
              </span>
            )}
          </span>
        </button>

        {/* Dynamic Payment Methods Management Tab (Admin Controlled Accounts) */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('payment_methods');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'payment_methods'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <CreditCard className="h-3.5 w-3.5" />
            <span>{isUr ? 'اکاؤنٹس' : 'Payments'}</span>
            <span className="rounded-full bg-[#051a10]/60 px-1 text-[10px]">
              {paymentMethods.length}
            </span>
          </span>
        </button>

        {/* Ads Banner Management Tab (Requirement 1: Admin Panel Ads System) */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('banners');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'banners'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <ImageIcon className="h-3.5 w-3.5" />
            <span>{isUr ? 'اشتہارات' : 'Banners'}</span>
            <span className="rounded-full bg-[#051a10]/60 px-1 text-[10px]">
              {bannersList.length}
            </span>
          </span>
        </button>

        {/* Farm Profile & Smart Cache Tab */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('farm_profile');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'farm_profile'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <Feather className="h-3.5 w-3.5" />
            <span>{isUr ? 'فارم پروفائل و کیش' : 'Profile & Cache'}</span>
          </span>
        </button>

        {/* Dedicated Admin SOS Inbox Tab */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('sos_inbox');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'sos_inbox'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <LifeBuoy className="h-3.5 w-3.5" />
            <span>{isUr ? 'SOS ان باکس' : 'SOS Inbox'}</span>
            {unreadTicketsList.length > 0 ? (
              <span className="inline-flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white animate-pulse">
                {unreadTicketsList.length}
              </span>
            ) : openTicketsList.length > 0 ? (
              <span className="inline-flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-[#051a10]/60 text-[10px] font-bold text-[#f3df88]">
                {openTicketsList.length}
              </span>
            ) : null}
          </span>
        </button>

        {/* Medical Approvals Tab */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('medical');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'medical'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <Stethoscope className="h-3.5 w-3.5" />
            <span>{isUr ? 'میڈیکل' : 'Medical'}</span>
            {pendingMedicalList.length > 0 && (
              <span className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white">
                {pendingMedicalList.length}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('sheds');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'sheds'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <Warehouse className="h-3.5 w-3.5" />
            <span>{strings.adminNavSheds}</span>
            {sheds.some((s) => s.hasSicknessAlert) && (
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping"></span>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('daily_farm_entry');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'daily_farm_entry'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <ClipboardList className="h-3.5 w-3.5" />
            <span>{isUr ? 'روزانہ فارم ریکارڈ' : 'Daily Farm Entry'}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('transparency_ledger');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'transparency_ledger'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <Scale className="h-3.5 w-3.5" />
            <span>{isUr ? 'شفافیت لیجر' : 'Transparency Ledger'}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('manage_staff');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'manage_staff'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <UserCheck className="h-3.5 w-3.5" />
            <span>{isUr ? 'اسٹاف مینجمنٹ' : 'Manage Staff'}</span>
            {staffMembers.length > 0 && (
              <span className="rounded-full bg-[#051a10]/60 px-1 text-[10px]">
                {staffMembers.length}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          data-testid="admin-tab-staff-verification"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('staff_verification');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'staff_verification'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{isUr ? 'اسٹاف تصدیق' : 'Staff Verification'}</span>
            {pendingVerificationCount > 0 && (
              <span className="inline-flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-amber-400 text-[10px] font-black text-[#051a10] animate-pulse">
                {pendingVerificationCount}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          data-testid="admin-tab-staff-inbox"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('staff_inbox');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'staff_inbox'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{isUr ? 'اسٹاف ان باکس' : 'Staff Inbox'}</span>
            {unreadStaffChatCount > 0 && (
              <span className="inline-flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white animate-pulse">
                {unreadStaffChatCount}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          data-testid="admin-tab-agency-requests"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('agency_requests');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'agency_requests'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <Crown className="h-3.5 w-3.5" />
            <span>{isUr ? 'ایجنسی درخواستیں' : 'Agency Requests'}</span>
            {agencyRequests.filter((r) => r.status === 'pending').length > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-black text-[#051a10]">
                {agencyRequests.filter((r) => r.status === 'pending').length}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setActiveTab('users');
          }}
          className={`relative rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'users'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span className="flex items-center justify-center gap-1">
            <Users className="h-3.5 w-3.5" />
            <span>{isUr ? 'صارفین' : 'Users'}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('stats');
          }}
          className={`rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'stats'
              ? 'bg-[#d4af37] text-[#051a10] shadow-md shadow-[#d4af37]/25'
              : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
          }`}
        >
          <span>{strings.adminNavStats}</span>
        </button>
      </div>

      <ViewErrorBoundary
        viewName={
          activeTab === 'users'
            ? 'Users'
            : activeTab === 'stats'
            ? 'Estimated Earnings'
            : activeTab === 'daily_farm_entry'
            ? 'Daily Farm Entry'
            : activeTab === 'manage_staff'
            ? 'Manage Staff'
            : activeTab === 'transparency_ledger'
            ? 'Transparency Ledger'
            : activeTab === 'orders'
            ? 'Orders'
            : activeTab === 'withdrawals'
            ? 'Withdrawals'
            : activeTab
        }
        lang={lang}
        resetKey={activeTab}
        onBack={activeTab !== 'orders' ? () => setActiveTab('orders') : undefined}
        backLabel={isUr ? 'آرڈرز پر واپس جائیں' : 'Back to Orders'}
        onRetry={() => {
          void loadTabData(activeTab, true);
        }}
      >
      {/* TAB: MANAGE STAFF (ADMIN REGISTRATION + LEADERBOARD + TWO WALLETS OVERVIEW) */}
      {activeTab === 'manage_staff' && (
        <AdminManageStaffPanel
          adminUser={adminUser}
          staffMembers={staffMembers}
          tickets={tickets}
          evalBatchState={evalBatchState}
          lang={lang}
          isRefreshing={isRefreshingTab}
          onRefresh={() => loadTabData('manage_staff', true)}
          onStaffCreated={(created) => {
            setStaffMembers((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
          }}
          onStaffUpdated={(updated) => {
            setStaffMembers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
          }}
          onEvalBatchUpdated={(nextBatch) => setEvalBatchState(nextBatch)}
          onTicketsChanged={() => loadTabData('manage_staff', true)}
        />
      )}

      {/* TAB: STAFF VERIFICATION (PROFILE PHOTO VS LIVE SELFIE REVIEW) */}
      {activeTab === 'staff_verification' && (
        <AdminStaffVerificationPanel
          adminUser={adminUser}
          staffMembers={staffMembers}
          verificationRecords={staffVerifications}
          lang={lang}
          isRefreshing={isRefreshingTab}
          onRefresh={() => loadTabData('staff_verification', true)}
          onReviewed={(record, updatedStaff) => {
            setStaffVerifications((prev) => {
              const exists = prev.some((r) => r.staffId === record.staffId);
              return exists
                ? prev.map((r) => (r.staffId === record.staffId ? record : r))
                : [record, ...prev];
            });
            setStaffMembers((prev) =>
              prev.map((s) => (s.id === updatedStaff.id ? updatedStaff : s))
            );
          }}
        />
      )}

      {/* TAB: STAFF INBOX / CONTACT ADMIN (REAL-TIME DIRECT MESSAGING WITH PHOTOS) */}
      {activeTab === 'staff_inbox' && (
        <AdminStaffInboxPanel
          adminUser={adminUser}
          staffMembers={staffMembers}
          threads={staffChatThreads}
          lang={lang}
          isRefreshing={isRefreshingTab}
          errorMsg={staffChatsError}
          onDismissError={() => setStaffChatsError(null)}
          onRefresh={() => loadTabData('staff_inbox', true)}
          onThreadUpdated={(updatedThread) => {
            setStaffChatThreads((prev) => {
              const targetKeys = new Set(
                [
                  updatedThread.docId,
                  updatedThread.staffId,
                  updatedThread.staffIdLower,
                  updatedThread.staffEmail,
                  updatedThread.staffEmailLower,
                  ...(updatedThread.participantKeys || []),
                ]
                  .map((v) => normalizeParticipantKey(v))
                  .filter(Boolean)
              );
              let replaced = false;
              const next = prev.map((t) => {
                const keys = [
                  t.docId,
                  t.staffId,
                  t.staffIdLower,
                  t.staffEmail,
                  t.staffEmailLower,
                  ...(t.participantKeys || []),
                ].map((v) => normalizeParticipantKey(v));
                if (keys.some((k) => k && targetKeys.has(k))) {
                  replaced = true;
                  return { ...t, ...updatedThread };
                }
                return t;
              });
              return replaced ? next : [updatedThread, ...prev];
            });
          }}
        />
      )}

      {/* TAB: AGENCY REQUESTS (RS. 5,000 JOIN AGENCY APPROVALS) */}
      {activeTab === 'agency_requests' && (
        <AdminAgencyRequestsPanel
          adminUser={adminUser}
          requests={agencyRequests}
          lang={lang}
          isRefreshing={isRefreshingTab}
          onRefresh={() => loadTabData('agency_requests', true)}
          onRequestUpdated={(updated) => {
            setAgencyRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          }}
        />
      )}

      {/* TAB: DEDICATED CAPITAL EXIT NOTICES QUEUE */}
      {activeTab === 'capital_exits' && (
        <AdminCapitalExitNoticesPanel
          adminUser={adminUser}
          lang={lang}
          capitalExits={capitalExits}
          users={usersList}
          highlightedExitId={highlightedExitId}
          isRefreshing={isRefreshingTab}
          onRefresh={() => loadTabData('capital_exits', true)}
          onExitUpdated={(settled) => {
            setCapitalExits((prev) => prev.map((c) => (c.id === settled.id ? settled : c)));
          }}
          onExitCancelled={(reqId) => {
            setCapitalExits((prev) =>
              prev.map((c) =>
                c.id === reqId
                  ? { ...c, status: 'cancelled', cancelledAt: new Date().toISOString() }
                  : c
              )
            );
          }}
        />
      )}

      {/* TAB: PART 2 ADMIN DAILY FARM ENTRY (ACTUAL REVENUE, EXPENSES & 50/50 MUDARABAH) */}
      {activeTab === 'daily_farm_entry' && (
        <AdminDailyFarmRecordPanel
          adminUser={adminUser}
          lang={lang}
          records={dailyFarmRecords}
          sheds={mergeAllSheds(sheds)}
          suggestedAliveHens={aggregateGlobalStatsFromSheds(mergeAllSheds(sheds)).totalActiveHens}
          isRefreshing={isRefreshingTab}
          onRefresh={() => loadTabData('daily_farm_entry', true)}
          onRecordSaved={(savedRecord) => {
            setDailyFarmRecords((prev) =>
              [savedRecord, ...prev.filter((r) => r.id !== savedRecord.id)].sort((a, b) => {
                const dateDiff = String(b.recordDate || '').localeCompare(String(a.recordDate || ''));
                if (dateDiff !== 0) return dateDiff;
                return new Date(b.recordedAt || 0).getTime() - new Date(a.recordedAt || 0).getTime();
              })
            );
          }}
        />
      )}

      {/* TAB: ADMIN TRANSPARENCY LEDGER (READ-ONLY CONSOLIDATED RECORDS — 50/50 ACCOUNTING HANDLED VIA DAILY FARM ENTRY) */}
      {activeTab === 'transparency_ledger' && (
        <AdminTransparencyLedger
          lang={lang}
          usersList={usersList}
          dailyFarmRecords={dailyFarmRecords}
          mudarabahPeriods={mudarabahPeriods}
          withdrawals={withdrawals}
          orders={orders}
          capitalExits={capitalExits}
          reserve={mudarabahReserve}
          isRefreshing={isRefreshingTab}
          onRefresh={() => loadTabData('transparency_ledger', true)}
          onJumpToTab={(tab) => setActiveTab(tab)}
        />
      )}

      {/* TAB: USER MANAGEMENT (REQUIREMENT 3: Ban, Suspend, Search) */}
      {activeTab === 'users' && (
        <ViewErrorBoundary
          viewName="User Management"
          lang={lang}
          resetKey={`users-${safeUsersList.length}-${usersDiagnostics?.sourcesChecked?.length || 0}`}
          onBack={() => setActiveTab('orders')}
          backLabel={isUr ? 'آرڈرز پر واپس جائیں' : 'Back to Orders'}
          onRetry={() => {
            void loadTabData('users', true);
          }}
        >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0a2618]/90 p-4 rounded-3xl border border-[#d4af37]/30">
            <div>
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-[#d4af37]" />
                <h3 className="text-base font-extrabold text-[#f4efe6]">
                  {strings.adminNavUserManagement} ({safeUsersList.length})
                </h3>
              </div>
              <p className="text-xs text-[#f4efe6]/60 mt-0.5">
                {strings.userManagementSubtitle}
              </p>
            </div>

            {/* Refresh, Search filter input, Clean Dummy Users & Broadcast button */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <button
                type="button"
                onClick={() => {
                  void loadTabData('users', true);
                }}
                disabled={usersLoading || isRefreshingTab}
                className="admin-btn text-xs font-bold whitespace-nowrap disabled:opacity-50"
                title="Refresh registered users from Firestore"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${usersLoading || isRefreshingTab ? 'animate-spin' : ''}`} />
                <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={handleCleanFakeUsers}
                className="admin-btn text-xs font-bold whitespace-nowrap"
                title="Remove dummy and fake studio accounts and keep only real registered users"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                <span>{isUr ? 'ڈمی اکاؤنٹس صاف کریں' : 'Clean Dummy Users'}</span>
              </button>

              <button
                type="button"
                onClick={() => setMessageModalTarget('ALL')}
                className="admin-btn-primary text-xs font-bold whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{strings.adminBroadcastBtn}</span>
              </button>

              <div className="relative min-w-[180px] flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#d4af37]/60" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={strings.searchUsersPlaceholder}
                  className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 pl-9 pr-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Diagnostic Line: Collections Read, Counts Returned & Synthetic Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/85 px-4 py-2.5 text-[11px] text-[#f4efe6]/75">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono">
              <span className="font-bold text-[#f3df88]">
                {isUr ? 'ذریعہ:' : 'Source:'}
              </span>
              {usersDiagnostics && usersDiagnostics.sourcesChecked.length > 0 ? (
                usersDiagnostics.sourcesChecked.map((src) => (
                  <span
                    key={src.collection}
                    className={`rounded-md px-2 py-0.5 border ${
                      src.error
                        ? 'border-rose-500/40 bg-rose-950/50 text-rose-200'
                        : src.count > 0
                        ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200'
                        : 'border-white/10 bg-white/5 text-[#f4efe6]/60'
                    }`}
                    title={src.error || `${src.collection}: ${src.count} docs`}
                  >
                    {src.collection}: {src.count}
                    {src.error ? ' (err)' : ''}
                  </span>
                ))
              ) : (
                <span>users ({safeUsersList.length})</span>
              )}
              {usersDiagnostics && usersDiagnostics.syntheticExcludedCount > 0 && (
                <span className="text-amber-300/90">
                  • {usersDiagnostics.syntheticExcludedCount} synthetic hidden
                </span>
              )}
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#f3df88]/90 cursor-pointer shrink-0 select-none">
              <input
                type="checkbox"
                checked={includeSyntheticUsers}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIncludeSyntheticUsers(next);
                  setUsersLoading(true);
                  setUsersFetchError(null);
                  void apiGetAdminUsersWithDiagnostics(500, {
                    includeSynthetic: next,
                    forceRefresh: true,
                  })
                    .then((diag) => {
                      setUsersDiagnostics(diag);
                      setUsersList(normalizeAdminUsers<UserAccount>(diag.users));
                      if (diag.lastError) {
                        setUsersFetchError(diag.lastError);
                      }
                    })
                    .catch((err: any) => {
                      console.error('[AdminPortal Users toggle]', err);
                      setUsersFetchError(err?.message || 'Failed to reload users');
                    })
                    .finally(() => setUsersLoading(false));
                }}
                className="accent-[#d4af37] rounded cursor-pointer"
              />
              <span>{isUr ? 'ٹیسٹ/ڈمی اکاؤنٹس دکھائیں' : 'Include test/dummy accounts'}</span>
            </label>
          </div>

          {/* Visible Firestore Fetch Error Inside Users Panel */}
          {usersFetchError && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-500/50 bg-rose-950/75 p-4 text-xs text-rose-100 shadow-lg">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold text-rose-200">
                    {isUr ? 'Firestore سے صارفین لوڈ کرنے میں خرابی' : 'Failed to load users from Firestore'}
                  </div>
                  <div className="font-mono text-[11px] break-words text-rose-100/90">
                    {usersFetchError}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void loadTabData('users', true);
                }}
                className="shrink-0 rounded-xl border border-rose-400/50 bg-rose-900/60 px-3 py-1.5 text-xs font-bold text-rose-100 hover:bg-rose-800/70 cursor-pointer"
              >
                {isUr ? 'دوبارہ کوشش کریں' : 'Retry'}
              </button>
            </div>
          )}

          {/* User Status Action Toast */}
          {userActionMessage && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/80 p-3.5 text-xs sm:text-sm font-semibold text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{userActionMessage}</span>
            </div>
          )}

          {usersLoading && safeUsersList.length === 0 ? (
            <div className="rounded-3xl border border-[#d4af37]/20 bg-[#0a2618]/60 p-8 text-center text-xs text-[#f3df88]/80 flex items-center justify-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin text-[#d4af37]" />
              <span>{isUr ? 'رجسٹرڈ صارفین لوڈ ہو رہے ہیں...' : 'Loading registered users from Firestore...'}</span>
            </div>
          ) : !usersFetchError && safeUsersList.length === 0 ? (
            <div className="rounded-3xl border border-[#d4af37]/20 bg-[#0a2618]/60 p-8 text-center text-xs text-[#f4efe6]/50 space-y-2">
              <div>{isUr ? 'کوئی صارف رجسٹر نہیں ہوا (ڈیٹا بیس خالی ہے)۔' : 'No registered users in the database yet.'}</div>
              <button
                type="button"
                onClick={() => {
                  void loadTabData('users', true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{isUr ? 'دوبارہ چیک کریں' : 'Reload from Firestore'}</span>
              </button>
            </div>
          ) : safeUsersList.length === 0 ? null : (
            <div className="space-y-3">
              {filteredUsers.map((u, idx) => {
                const isBanned = u?.status === 'banned';
                const isSuspended = u?.status === 'suspended';
                const isUpdating = updatingUserId === u?.id;

                return (
                  <div
                    key={u?.id || `user-${idx}`}
                    className={`rounded-3xl border p-5 shadow-xl space-y-3 transition-all ${
                      isBanned
                        ? 'border-rose-500/50 bg-gradient-to-br from-rose-950/30 via-[#0a2618] to-[#051a10]'
                        : isSuspended
                        ? 'border-amber-500/50 bg-gradient-to-br from-amber-950/30 via-[#0a2618] to-[#051a10]'
                        : 'border-[#d4af37]/30 bg-[#0a2618]/90'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold text-[#f4efe6]">{u?.fullName || 'Unnamed User'}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                              u?.role === 'admin'
                                ? 'bg-[#d4af37] text-[#051a10]'
                                : u?.role === 'staff'
                                ? 'bg-emerald-500 text-[#051a10]'
                                : 'bg-[#051a10] text-[#f3df88] border border-[#d4af37]/30'
                            }`}
                          >
                            {u?.role || 'user'}
                          </span>

                          {/* Account Status Badge */}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase flex items-center gap-1 ${
                              isBanned
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                : isSuspended
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            }`}
                          >
                            {isBanned && <Ban className="h-3 w-3" />}
                            {isSuspended && <ShieldAlert className="h-3 w-3" />}
                            {isBanned
                              ? strings.statusBanned
                              : isSuspended
                              ? strings.statusSuspended
                              : strings.statusActive}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs font-mono text-[#d4af37]">
                          <span>User ID: {u?.id || '—'}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span className="text-[10px] text-[#f4efe6]/60 uppercase block">Active Hens</span>
                          <span className="text-sm font-black text-[#d4af37] flex items-center justify-end gap-1">
                            <Feather className="h-3.5 w-3.5" />
                            {safeNumber(u?.activeHens, 0)}
                          </span>
                        </div>
                        <div className="text-right border-l border-[#d4af37]/20 pl-3">
                          <span className="text-[10px] text-[#f4efe6]/60 uppercase block">
                            {u?.role === 'staff' ? 'Staff / Wallet' : 'Wallet Balance'}
                          </span>
                          <span className="text-sm font-black text-emerald-400">
                            Rs. {safeMoney(u?.walletBalance)}
                          </span>
                          {u?.role === 'staff' && (
                            <span className="text-[10px] text-[#f3df88]/80 font-mono block">
                              Inv: {safeMoney(u?.staffInviteWalletBalance)} • SOS: {safeMoney(u?.staffSosWalletBalance)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-[#f4efe6]/80 pt-1">
                      <div className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                        <span className="truncate">{u?.email || '—'}</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                        <span>{u?.phone || '—'}</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <CreditCard className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                        <span>
                          EP: {u?.easypaisaTitle || '—'} ({u?.easypaisaNumber || '—'})
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between text-[11px] text-[#f4efe6]/50 pt-2 border-t border-white/5 gap-2">
                      <span>
                        Referral Code: <span className="font-mono text-[#f3df88]">{u?.referralCode || '—'}</span>
                      </span>
                      <span>
                        Registered: {safeDateString(u?.createdAt, isUr ? 'ur-PK' : 'en-US')}
                      </span>
                    </div>

                    {/* Admin Action Bar (Requirement 3: Apply Ban or Suspend status) */}
                    {u?.role !== 'admin' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/10">
                        <div className="text-[11px] text-[#f4efe6]/70">
                          {u?.statusReason && (
                            <span>
                              {isUr ? 'نوٹ / وجہ:' : 'Note:'} <span className="text-amber-300 font-mono">{u.statusReason}</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Reset Personal Payout Account Lock (One User = One Personal Account Governance) */}
                          {u?.lockedPayoutAccountNumber && u?.id && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (updatingUserId) return;
                                setUpdatingUserId(u.id);
                                setUserActionMessage(null);
                                try {
                                  await apiAdminUnlockPayoutAccount(adminUser, u.id);
                                  setUsersList((prev) =>
                                    prev.map((item) =>
                                      item.id === u.id
                                        ? {
                                            ...item,
                                            lockedPayoutAccountKey: '',
                                            lockedPayoutAccountNumber: '',
                                            lockedPayoutAccountTitle: '',
                                            lockedPayoutGateway: '',
                                            lockedPayoutBankName: '',
                                            lockedPayoutAccountSetAt: '',
                                          }
                                        : item
                                    )
                                  );
                                  setUserActionMessage(
                                    isUr
                                      ? `${u?.fullName || u?.id} کا ذاتی پے آؤٹ اکاؤنٹ لاک ری سیٹ کر دیا گیا ہے۔`
                                      : `Personal payout account lock reset for ${u?.fullName || u?.id}.`
                                  );
                                } catch (err: any) {
                                  setTabError(getFriendlyErrorMessage(err, lang));
                                } finally {
                                  setUpdatingUserId(null);
                                }
                              }}
                              disabled={isUpdating}
                              className="admin-btn text-xs text-emerald-300 border-emerald-500/40 hover:bg-emerald-950/40 disabled:opacity-50"
                              title={`Locked Payout Account: ${u.lockedPayoutAccountNumber}`}
                            >
                              <Unlock className="h-3 w-3" />
                              <span>
                                {isUr
                                  ? `اکاؤنٹ لاک ری سیٹ (${u.lockedPayoutAccountNumber})`
                                  : `Reset Payout Lock (${u.lockedPayoutAccountNumber})`}
                              </span>
                            </button>
                          )}

                          {/* Send Official Farm Message button */}
                          <button
                            type="button"
                            onClick={() => setMessageModalTarget(u)}
                            className="admin-btn text-xs"
                          >
                            <Send className="h-3 w-3 text-[#d4af37]" />
                            <span>{strings.adminSendMessageBtn}</span>
                          </button>

                          {/* REVERSIBLE TOGGLE 1: SUSPEND <-> UNSUSPEND */}
                          {isSuspended ? (
                            <button
                              type="button"
                              onClick={() => handleSetUserStatus(u, 'active')}
                              disabled={isUpdating}
                              className="admin-btn-primary text-xs disabled:opacity-50"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>{isUpdating ? '...' : strings.actionUnsuspend}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetUserStatus(u, 'suspended')}
                              disabled={isUpdating}
                              className="admin-btn text-xs text-amber-300 border-amber-500/50 hover:bg-amber-950/40 disabled:opacity-50"
                            >
                              <UserX className="h-3.5 w-3.5" />
                              <span>{isUpdating ? '...' : strings.actionSuspend}</span>
                            </button>
                          )}

                          {/* REVERSIBLE TOGGLE 2: BAN <-> UNBAN */}
                          {isBanned ? (
                            <button
                              type="button"
                              onClick={() => handleSetUserStatus(u, 'active')}
                              disabled={isUpdating}
                              className="admin-btn-primary text-xs disabled:opacity-50"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>{isUpdating ? '...' : strings.actionUnban}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetUserStatus(u, 'banned')}
                              disabled={isUpdating}
                              className="admin-btn-danger text-xs disabled:opacity-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>{isUpdating ? '...' : strings.actionBan}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </ViewErrorBoundary>
      )}

      {/* TAB 1: ORDER APPROVALS (TIDs & PROOF SLIPS) */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0a2618]/90 p-4 rounded-3xl border border-[#d4af37]/30">
            <div>
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-[#d4af37]" />
                <h3 className="text-base font-extrabold text-[#f4efe6]">
                  {isUr ? 'جمع شدہ پیکج آرڈرز کی تصدیق (TIDs و رسیدیں)' : 'Submitted Package Orders & Payment Slips'}
                </h3>
              </div>
              <p className="text-xs text-[#f4efe6]/60 mt-0.5">
                {isUr ? 'TxID یا نام سے تلاش کریں، منسلک رسیدوں کا جائزہ لیں اور منظور یا مسترد کریں۔' : 'Search by TxID or Name, inspect attached payment slips, and approve or reject.'}
              </p>
            </div>

            {/* MANDATORY REQUIREMENT: Search by TxID Search Bar */}
            <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#d4af37]/60" />
              <input
                type="text"
                value={orderTxidSearch}
                onChange={(e) => setOrderTxidSearch(e.target.value)}
                placeholder={isUr ? 'TxID، صارف یا نام سے تلاش کریں...' : 'Search by TxID or Name...'}
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 pl-9 pr-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none"
              />
            </div>
          </div>

          {orderActionMessage && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/45 bg-emerald-950/75 px-4 py-3 text-xs font-bold text-emerald-200 shadow-lg">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{orderActionMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setOrderActionMessage(null)}
                className="text-emerald-300/70 hover:text-white cursor-pointer"
                aria-label="Dismiss success message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {orderActionError && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-500/45 bg-rose-950/75 px-4 py-3 text-xs font-bold text-rose-200 shadow-lg">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{orderActionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setOrderActionError(null)}
                className="text-rose-300/70 hover:text-white cursor-pointer"
                aria-label="Dismiss error message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Status filter bar */}
          <div className="flex flex-wrap items-center gap-2">
            {([
              { id: 'all', labelEn: `All (${orders.length})`, labelUr: `تمام (${orders.length})` },
              {
                id: 'pending',
                labelEn: `Pending (${orders.filter((o) => o.status === 'pending').length})`,
                labelUr: `زیرِ التواء (${orders.filter((o) => o.status === 'pending').length})`,
              },
              {
                id: 'approved',
                labelEn: `Approved (${orders.filter((o) => o.status === 'approved').length})`,
                labelUr: `منظور شدہ (${orders.filter((o) => o.status === 'approved').length})`,
              },
              {
                id: 'rejected',
                labelEn: `Rejected (${orders.filter((o) => o.status === 'rejected').length})`,
                labelUr: `مسترد شدہ (${orders.filter((o) => o.status === 'rejected').length})`,
              },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOrderStatusFilter(tab.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition-all cursor-pointer ${
                  orderStatusFilter === tab.id
                    ? 'border-[#f3df88] bg-gradient-to-r from-[#d4af37] to-[#b38f20] text-[#051a10] shadow-md'
                    : 'border-[#d4af37]/30 bg-[#0a2618]/80 text-[#f4efe6]/80 hover:border-[#d4af37]/60'
                }`}
              >
                {isUr ? tab.labelUr : tab.labelEn}
              </button>
            ))}
          </div>

          {orders.length === 0 ? (
            <div className="rounded-3xl border border-[#d4af37]/20 bg-[#0a2618]/60 p-8 text-center text-xs text-[#f4efe6]/50">
              {isUr ? 'کوئی آرڈر جمع نہیں ہوا (ڈیٹا بیس خالی ہے)۔' : 'No package orders submitted yet (Database starts empty).'}
            </div>
          ) : (
            <div className="space-y-3">
              {orders
                .filter((ord) => {
                  if (orderStatusFilter !== 'all' && ord.status !== orderStatusFilter) return false;
                  if (!orderTxidSearch.trim()) return true;
                  const q = orderTxidSearch.trim().toLowerCase();
                  return (
                    (ord.tid || '').toLowerCase().includes(q) ||
                    (ord.userName || '').toLowerCase().includes(q) ||
                    (ord.userEmail || '').toLowerCase().includes(q) ||
                    (ord.userId || '').toLowerCase().includes(q) ||
                    String(ord.amount || '').includes(q)
                  );
                })
                .map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 shadow-xl space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-extrabold text-[#d4af37]">
                            Rs. {safeMoney(ord?.amount)} ({safeNumber(ord?.hensCount, 0)} {isUr ? 'مرغیاں' : 'Hens'})
                          </span>
                          <span className="rounded-lg bg-[#051a10] border border-[#d4af37]/30 px-2 py-0.5 font-mono text-xs text-[#f3df88]">
                            TID: {ord.tid}
                          </span>
                          {ord.paymentMethodTitle && (
                            <span className="rounded-lg bg-[#d4af37]/15 border border-[#d4af37]/30 px-2 py-0.5 text-[10px] font-bold text-[#f3df88]">
                              {ord.paymentMethodTitle}
                            </span>
                          )}
                          {ord.shedId && (
                            <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              {ord.shedId}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#f4efe6]/60 mt-0.5">
                          {ord.userName} ({ord.userEmail}) • User ID: {ord.userId} • Phone: {ord.userPhone}
                        </p>
                      </div>

                      <div>
                        {ord.status === 'pending' && (
                          <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-3 py-1 text-xs font-bold text-amber-300">
                            {strings.statusPending}
                          </span>
                        )}
                        {ord.status === 'approved' && (
                          <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 text-xs font-bold text-emerald-300">
                            Approved
                          </span>
                        )}
                        {ord.status === 'rejected' && (
                          <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-3 py-1 text-xs font-bold text-rose-300">
                            Rejected
                          </span>
                        )}
                      </div>
                    </div>

                    {/* MANDATORY REQUIREMENT: Display Uploaded Payment Slip Thumbnail with Zoom */}
                    {ord.proofSlipUrl ? (
                      <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#051a10] border border-[#d4af37]/40">
                        <div
                          onClick={() => setSlipZoomUrl(ord.proofSlipUrl || null)}
                          className="relative group cursor-pointer shrink-0 rounded-xl overflow-hidden border border-[#d4af37]/60 p-0.5 bg-black"
                        >
                          <img
                            src={ord.proofSlipUrl}
                            alt="Payment Slip"
                            className="h-16 w-16 object-cover rounded-lg group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <ZoomIn className="h-5 w-5" />
                          </div>
                        </div>

                        <div className="flex-1">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#f3df88]">
                            <ImageIcon className="h-3.5 w-3.5 text-[#d4af37]" />
                            <span>{isUr ? 'ادائیگی کی رسید منسلک ہے' : 'Attached Payment Slip / Transfer Screenshot'}</span>
                          </div>
                          <p className="text-[11px] text-[#f4efe6]/70 mt-0.5">
                            {isUr ? 'مکمل تصویر دیکھنے کے لیے کلک کریں۔' : 'Click image to inspect full high-resolution slip.'}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSlipZoomUrl(ord.proofSlipUrl || null)}
                          className="flex items-center gap-1 rounded-xl border border-[#d4af37]/40 bg-[#0a2618] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:bg-[#d4af37]/20 transition-all cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{isUr ? 'بڑا دیکھیں' : 'Zoom Slip'}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#f4efe6]/50 bg-[#051a10]/50 p-2.5 rounded-xl border border-white/5">
                        {isUr ? 'رسید کی تصویر منسلک نہیں ہے۔' : 'No screenshot attached.'}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#f4efe6]/70">
                      <div>
                        <span className="text-[#f4efe6]/50">Sender:</span>{' '}
                        <span className="text-[#f4efe6] font-semibold">{ord.senderEasypaisaTitle} ({ord.senderEasypaisaNumber})</span>
                      </div>
                      <div>
                        <span className="text-[#f4efe6]/50">Submitted At:</span>{' '}
                        <span className="text-[#f4efe6]">{new Date(ord.submittedAt).toLocaleString()}</span>
                      </div>
                    </div>

                    {ord.adminNote && (
                      <div className="text-xs text-amber-300/80 bg-[#051a10]/60 p-2 rounded-xl">
                        Admin Note: {ord.adminNote}
                      </div>
                    )}

                    {ord.status === 'pending' && (
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                        {/* ACTIVATED REJECT BUTTON (NO window.prompt) */}
                        <button
                          type="button"
                          onClick={() => handleOpenRejectOrder(ord)}
                          disabled={isOrderLocked(ord.id)}
                          className="admin-btn-danger text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <XCircle className="h-4 w-4" />
                          <span>{strings.rejectBtn}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleApproveOrder(ord.id)}
                          disabled={isOrderLocked(ord.id)}
                          className="admin-btn-primary text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isOrderLocked(ord.id) ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#051a10]" />
                              <span>{isUr ? 'عمل جاری ہے...' : 'Processing...'}</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-4 w-4" />
                              <span>{strings.approveBtn}</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: WITHDRAWAL REQUESTS */}
      {activeTab === 'withdrawals' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#f4efe6]">
              {isUr ? 'ایزی پیسہ نکلوائی کی درخواستیں' : 'Easypaisa Withdrawal Requests'}
            </h3>
            <span className="text-xs text-amber-300 font-bold">
              {pendingWithdrawalsList.length} {isUr ? 'زیرِ التواء' : 'Pending'}
            </span>
          </div>

          {withdrawals.length === 0 ? (
            <div className="rounded-3xl border border-[#d4af37]/20 bg-[#0a2618]/60 p-8 text-center text-xs text-[#f4efe6]/50">
              {isUr ? 'کوئی نکلوائی کی درخواست موصول نہیں ہوئی۔' : 'No withdrawal requests in database yet.'}
            </div>
          ) : (
            <div className="space-y-3">
              {withdrawals.map((w) => (
                <div
                  key={w.id}
                  className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 shadow-xl space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-extrabold text-[#d4af37]">
                          Rs. {safeMoney(w?.amount)}
                        </span>
                        {w.walletType === 'staff_combined' ? (
                          <span className="rounded-full border border-[#d4af37]/50 bg-[#d4af37]/15 px-2.5 py-0.5 text-[10px] font-black text-[#f3df88]">
                            {isUr ? 'اسٹاف پے آؤٹ (انوائٹ + SOS)' : 'Staff Payout (Invite + SOS)'}
                          </span>
                        ) : (
                          <span className="text-xs text-[#f3df88]">
                            ({w.eggsEquivalent} Eggs)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#f4efe6]/60 mt-0.5">
                        {w.userName} ({w.userEmail}) • User ID: {w.userId}
                      </p>
                    </div>

                    <div>
                      {w.status === 'pending' && (
                        <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-3 py-1 text-xs font-bold text-amber-300">
                          Pending Payout
                        </span>
                      )}
                      {w.status === 'paid' && (
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 text-xs font-bold text-emerald-300">
                          Paid
                        </span>
                      )}
                      {w.status === 'rejected' && (
                        <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-3 py-1 text-xs font-bold text-rose-300">
                          Rejected & Refunded
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#051a10]/70 p-3 text-xs space-y-1">
                    <div className="text-[#f3df88] font-bold">
                      {w.payoutMethod || 'Easypaisa'} Payout Target:
                    </div>
                    <div className="font-mono text-sm text-[#f4efe6] font-bold">
                      {w.easypaisaNumber} ({w.easypaisaTitle})
                    </div>
                    {w.walletType === 'staff_combined' && (
                      <div className="text-[11px] text-emerald-300/90 font-mono">
                        Invite Wallet: -Rs. {Number(w.deductedFromInviteWallet || 0).toLocaleString()} • SOS Wallet: -Rs.{' '}
                        {Number(w.deductedFromSosWallet || 0).toLocaleString()}
                      </div>
                    )}
                    <div className="text-[11px] text-[#f4efe6]/50">
                      Requested: {new Date(w.requestedAt).toLocaleString()}
                    </div>
                  </div>

                  {w.adminNote && (
                    <div className="text-xs text-[#f3df88]/80 bg-[#051a10]/60 p-2 rounded-xl">
                      Payout Note: {w.adminNote}
                    </div>
                  )}

                  {w.status === 'pending' && (
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                      {/* ACTIVATED REJECT & REFUND BUTTON (NO window.prompt) */}
                      <button
                        type="button"
                        disabled={isWithdrawalLocked(w.id)}
                        onClick={() => handleOpenRejectWithdrawal(w)}
                        className="admin-btn-danger text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isWithdrawalLocked(w.id) ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                        <span>{isUr ? 'مسترد اور رقم والٹ میں واپس' : 'Reject & Refund'}</span>
                      </button>

                      {/* ACTIVATED MARK PAID BUTTON (NO window.prompt) */}
                      <button
                        type="button"
                        disabled={isWithdrawalLocked(w.id)}
                        onClick={() => handleOpenMarkPaid(w)}
                        className="admin-btn-primary text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isWithdrawalLocked(w.id) ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>{isUr ? 'عمل جاری ہے...' : 'Processing...'}</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-4 w-4" />
                            <span>{strings.markAsPaidBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DYNAMIC PAYMENT METHODS (ADMIN CONTROL UP TO 10 ACCOUNTS) */}
      {activeTab === 'payment_methods' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0a2618]/90 p-5 rounded-3xl border border-[#d4af37]/30">
            <div>
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-[#d4af37]" />
                <h3 className="text-lg font-extrabold text-[#f4efe6]">
                  {isUr ? 'سرکاری ادائیگی کے اکاؤنٹس اور کیو آر کوڈ (Payment Methods)' : 'Official Payment Methods & QR Code Management'}
                </h3>
              </div>
              <p className="text-xs text-[#f4efe6]/60 mt-1">
                {isUr
                  ? 'زیادہ سے زیادہ 10 فعال اکاؤنٹس (JazzCash, Easypaisa, Bank, USDT)۔ ہر اکاؤنٹ پر اپنا کیو آر کوڈ اپ لوڈ کریں۔'
                  : 'Manage up to 10 active payment accounts with live QR code image upload from PC.'}
              </p>
            </div>

            <button
              onClick={handleOpenNewPaymentMethod}
              disabled={paymentMethods.length >= 10}
              className={`flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b38f20] px-4 py-2.5 text-xs font-black text-[#051a10] shadow-md transition-all ${
                paymentMethods.length >= 10
                  ? 'opacity-40 cursor-not-allowed'
                  : 'hover:brightness-105 active:scale-95 cursor-pointer shadow-[#d4af37]/20'
              }`}
            >
              <Plus className="h-4 w-4 stroke-[3]" />
              <span>{isUr ? 'نیا اکاؤنٹ شامل کریں (میکس 10)' : 'Add Payment Method (Max 10)'}</span>
            </button>
          </div>

          {/* Requirement 2: Custom Admin Greeting on Payment Screen Input Form */}
          <div className="rounded-3xl border border-[#d4af37]/40 bg-gradient-to-r from-[#0d3420] via-[#0a2618] to-[#071d12] p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between border-b border-[#d4af37]/20 pb-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#d4af37]" />
                <h4 className="text-sm font-bold text-[#f3df88]">
                  {isUr ? 'صارفین کی پیمنٹ اسکرین کے لیے کسٹم پیغام (Greeting)' : 'Custom Checkout Greeting (Top of Payment Screen)'}
                </h4>
              </div>
              <span className="text-[11px] text-[#d4af37]/80 font-semibold">
                {isUr ? 'کسٹمر اعتماد و رہنمائی' : 'Builds Customer Trust'}
              </span>
            </div>

            <p className="text-xs text-[#f4efe6]/70 leading-relaxed">
              {isUr
                ? 'یہ پیغام صارف کی پیمنٹ اور چیک آؤٹ اسکرین پر بالکل اوپر نمایاں نظر آئے گا (مثلاً: "Thanks for trusting us!")'
                : 'This custom greeting text appears dynamically at the very top of the user checkout screen outside the main payment details box.'}
            </p>

            <form onSubmit={handleSaveCustomGreeting} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                    Greeting in English
                  </label>
                  <input
                    type="text"
                    value={customGreeting}
                    onChange={(e) => setCustomGreeting(e.target.value)}
                    placeholder="e.g. Thanks for trusting us! We look forward to serving your flock."
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2.5 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                    Greeting in Urdu (Optional)
                  </label>
                  <input
                    type="text"
                    value={customGreetingUr}
                    onChange={(e) => setCustomGreetingUr(e.target.value)}
                    placeholder="e.g. ہم پر اعتماد کرنے کا شکریہ! ہم آپ کے فلاک کی دیکھ بھال کے منتظر ہیں۔"
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2.5 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                {greetingActionMessage ? (
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 animate-in fade-in">
                    <CheckCircle2 className="h-4 w-4" /> {greetingActionMessage}
                  </span>
                ) : (
                  <span className="text-[11px] text-[#f4efe6]/50">
                    Live updates sync instantly across all user devices.
                  </span>
                )}
                <button
                  type="submit"
                  disabled={isSavingGreeting}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b38f20] px-5 py-2 text-xs font-black text-[#051a10] hover:brightness-105 active:scale-95 cursor-pointer shadow-md disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                  <span>{isSavingGreeting ? 'Saving...' : 'Save Greeting'}</span>
                </button>
              </div>
            </form>
          </div>

          {pmActionMessage && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/80 p-3.5 text-xs sm:text-sm font-semibold text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{pmActionMessage}</span>
            </div>
          )}

          {pmErrorMessage && (
            <div className="flex items-center gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/80 p-3.5 text-xs sm:text-sm font-semibold text-rose-200">
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{pmErrorMessage}</span>
            </div>
          )}

          {/* Form to Add / Edit Payment Account */}
          {isEditingPm && (
            <div className="rounded-3xl border-2 border-[#d4af37] bg-gradient-to-b from-[#0d3420] via-[#0a2618] to-[#051a10] p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-[#d4af37]/30 pb-3">
                <h4 className="text-base font-bold text-[#f3df88]">
                  {editingPmId
                    ? isUr ? 'ادائیگی کا اکاؤنٹ تبدیل کریں' : 'Edit Payment Account'
                    : isUr ? 'نیا سرکاری اکاؤنٹ شامل کریں' : 'Add New Official Payment Account'}
                </h4>
                <button
                  type="button"
                  onClick={() => setIsEditingPm(false)}
                  className="rounded-lg p-1 text-[#f3df88] hover:bg-[#d4af37]/20 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSavePaymentMethod} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                      Method Type
                    </label>
                    <select
                      value={pmType}
                      onChange={(e) => setPmType(e.target.value as PaymentMethodType)}
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 px-3 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                    >
                      <option value="jazzcash">JazzCash</option>
                      <option value="easypaisa">Easypaisa</option>
                      <option value="bank">Bank Account / Raast</option>
                      <option value="usdt">USDT (Crypto)</option>
                      <option value="other">Other Official</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                      Account Display Title (En) *
                    </label>
                    <input
                      type="text"
                      required
                      value={pmTitle}
                      onChange={(e) => setPmTitle(e.target.value)}
                      placeholder="e.g. JazzCash Merchant"
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 px-3 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                      Title in Urdu (Optional)
                    </label>
                    <input
                      type="text"
                      value={pmTitleUr}
                      onChange={(e) => setPmTitleUr(e.target.value)}
                      placeholder="e.g. جاز کیش مرچنٹ"
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 px-3 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                      Account Title / Beneficiary Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={pmAccountTitle}
                      onChange={(e) => setPmAccountTitle(e.target.value)}
                      placeholder="e.g. Pak Hen Farm Official"
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 px-3 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                      Account Number / TILL ID / IBAN / TRC20 Address *
                    </label>
                    <input
                      type="text"
                      required
                      value={pmAccountNumber}
                      onChange={(e) => setPmAccountNumber(e.target.value)}
                      placeholder="e.g. 03009988776, Till: 102938, or Address"
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 px-3 text-xs text-[#f4efe6] font-mono focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                      Bank Name (If applicable)
                    </label>
                    <input
                      type="text"
                      value={pmBankName}
                      onChange={(e) => setPmBankName(e.target.value)}
                      placeholder="e.g. Meezan Bank Ltd"
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 px-3 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Upload QR Code Field */}
                <div className="rounded-2xl border-2 border-dashed border-[#d4af37]/40 bg-[#051a10] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#f3df88] flex items-center gap-1.5">
                      <QrCode className="h-4 w-4 text-[#d4af37]" />
                      <span>Upload QR Code Image (PC File Upload)</span>
                    </label>
                    {pmQrCodeBase64 && (
                      <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                        <Check className="h-3 w-3" /> QR Attached
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    {pmQrCodeBase64 ? (
                      <div className="relative group shrink-0">
                        <img
                          src={pmQrCodeBase64}
                          alt="QR Code"
                          className="h-24 w-24 object-contain rounded-xl border-2 border-[#d4af37] p-1 bg-white shadow-md"
                        />
                        <button
                          type="button"
                          onClick={() => setPmQrCodeBase64('')}
                          className="absolute -top-2 -right-2 rounded-full bg-rose-600 p-1 text-white hover:bg-rose-700 shadow"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="h-24 w-24 rounded-xl border border-dashed border-[#d4af37]/30 flex flex-col items-center justify-center text-[#f4efe6]/40 text-center p-2 shrink-0">
                        <QrCode className="h-8 w-8 text-[#d4af37]/50 mb-1" />
                        <span className="text-[10px]">No QR Yet</span>
                      </div>
                    )}

                    <div className="space-y-1.5 flex-1">
                      <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/50 bg-[#0a2618] px-4 py-2 text-xs font-bold text-[#f3df88] hover:bg-[#d4af37]/20 transition-all cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{pmQrCodeBase64 ? 'Change QR Image' : 'Select QR Code from PC'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleQrUpload}
                          className="hidden"
                        />
                      </label>
                      <p className="text-[11px] text-[#f4efe6]/60">
                        Upload official JazzCash/Easypaisa/Bank/USDT QR image. Saved as Base64 in cloud.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Instructions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                      Payment Instructions (English)
                    </label>
                    <input
                      type="text"
                      value={pmInstructions}
                      onChange={(e) => setPmInstructions(e.target.value)}
                      placeholder="e.g. Send to this mobile account and enter TID"
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 px-3 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                      Payment Instructions (Urdu)
                    </label>
                    <input
                      type="text"
                      value={pmInstructionsUr}
                      onChange={(e) => setPmInstructionsUr(e.target.value)}
                      placeholder="e.g. اس اکاؤنٹ پر رقم بھیج کر رسید جمع کروائیں"
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2 px-3 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/10">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pmActive}
                      onChange={(e) => setPmActive(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#d4af37]"
                    />
                    <span className="text-xs font-semibold text-[#f4efe6]">Active for User Checkout</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingPm(false)}
                      className="rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-xs font-bold text-[#f4efe6] hover:bg-white/10 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingPm}
                      className={`rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b38f20] px-5 py-2 text-xs font-black text-[#051a10] shadow-md transition-all ${
                        isSavingPm
                          ? 'opacity-50 cursor-not-allowed'
                          : 'hover:brightness-105 active:scale-95 cursor-pointer'
                      }`}
                    >
                      {isSavingPm ? 'Saving Account...' : 'Save Account'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          {/* List of Configured Payment Methods */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {paymentMethods.map((pm, idx) => (
              <div
                key={pm.id}
                className={`rounded-3xl border p-5 shadow-xl space-y-3 transition-all ${
                  pm.active
                    ? 'border-[#d4af37]/40 bg-[#0a2618]/90'
                    : 'border-stone-700 bg-stone-900/40 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between border-b border-[#d4af37]/20 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#d4af37]/20 text-[#f3df88] font-bold text-xs">
                      #{idx + 1}
                    </span>
                    <div>
                      <h4 className="text-sm font-extrabold text-[#f3df88]">{pm.title}</h4>
                      {pm.bankName && <p className="text-[11px] text-[#f4efe6]/60">{pm.bankName}</p>}
                    </div>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                      pm.active
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-stone-700 text-stone-400'
                    }`}
                  >
                    {pm.active ? 'Active' : 'Disabled'}
                  </span>
                </div>

                <div className="flex items-start gap-4">
                  {pm.qrCodeUrl ? (
                    <div
                      onClick={() => setSlipZoomUrl(pm.qrCodeUrl || null)}
                      className="relative group cursor-pointer shrink-0 rounded-xl overflow-hidden border border-[#d4af37] p-1 bg-white shadow"
                    >
                      <img
                        src={pm.qrCodeUrl}
                        alt="QR"
                        className="h-20 w-20 object-contain"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                        <ZoomIn className="h-4 w-4" />
                      </div>
                    </div>
                  ) : (
                    <div className="h-20 w-20 rounded-xl border border-dashed border-[#d4af37]/20 flex flex-col items-center justify-center text-[#f4efe6]/30 text-center p-1 shrink-0">
                      <QrCode className="h-6 w-6 mb-1 text-[#d4af37]/40" />
                      <span className="text-[9px]">No QR</span>
                    </div>
                  )}

                  <div className="space-y-1 text-xs text-[#f4efe6]/80 flex-1 overflow-hidden">
                    <div>
                      <span className="text-[#f4efe6]/50">Title:</span>{' '}
                      <span className="font-bold text-[#f4efe6]">{pm.accountTitle}</span>
                    </div>
                    <div>
                      <span className="text-[#f4efe6]/50">Number:</span>{' '}
                      <span className="font-mono text-[#f3df88] font-bold break-all">{pm.accountNumber}</span>
                    </div>
                    {pm.instructions && (
                      <p className="text-[11px] text-[#f4efe6]/60 italic truncate mt-1">
                        "{pm.instructions}"
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => handleTogglePaymentMethodActive(pm)}
                    className="rounded-xl border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-semibold text-[#f4efe6] hover:bg-white/10 cursor-pointer"
                  >
                    {pm.active ? 'Disable' : 'Enable'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenEditPaymentMethod(pm)}
                    className="flex items-center gap-1 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:bg-[#d4af37]/20 cursor-pointer"
                  >
                    <Edit2 className="h-3 w-3" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeletePaymentMethod(pm.id)}
                    className="flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: ADS & BANNER SLIDER SYSTEM (Requirement 1: Admin Image Banner Slider) */}
      {activeTab === 'banners' && (
        <div className="space-y-6">
          {/* Header & Status Card */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-[#0a2618] via-[#051a10] to-[#0a2618] p-5 rounded-3xl border border-[#d4af37]/40 shadow-xl">
            <div>
              <div className="flex items-center gap-2">
                <ImageIcon className="h-6 w-6 text-[#d4af37]" />
                <h3 className="text-lg font-extrabold text-[#f4efe6]">
                  {isUr ? 'اشتہارات و بینر سلائیڈر کنٹرول (Ads System)' : 'Ads & Banner Slider Management'}
                </h3>
              </div>
              <p className="text-xs text-[#f4efe6]/70 mt-1 max-w-2xl">
                {isUr
                  ? 'صارفین کی ہوم اسکرین کے ٹاپ پر چلنے والے 4 بینرز کا کنٹرول۔ آپ کسی بھی وقت نئی تصویر اپ لوڈ کر سکتے ہیں، عنوانات تبدیل کر سکتے ہیں یا ڈیفالٹ پر لا سکتے ہیں۔'
                  : 'Manage the 4 top image banner slides displayed in the auto-scrolling carousel on the user home screen. Upload custom images or update URLs.'}
              </p>
              <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-950/40 px-3 py-1 text-[11px] text-emerald-300 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>{isUr ? '100% تصدیق شدہ فزیکل فارم نوٹیفکیشن مستقل فعال ہے' : '100% Verified Physical Farm notification is pinned above'}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetBanners}
                disabled={isSavingBanners}
                className="flex items-center gap-1.5 rounded-xl border border-stone-600 bg-stone-900/60 px-3.5 py-2 text-xs font-bold text-stone-300 hover:bg-stone-800 hover:text-white transition-all cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isUr ? 'ڈیفالٹ پر بحال کریں' : 'Reset Defaults'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveAllBanners}
                disabled={isSavingBanners}
                className="flex items-center gap-2 rounded-xl border border-[#d4af37] bg-gradient-to-r from-[#d4af37] to-[#b38f2a] px-4 py-2 text-xs font-black text-[#051a10] shadow-lg shadow-[#d4af37]/20 hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                {isSavingBanners ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                <span>{isUr ? 'تمام بینرز محفوظ کریں' : 'Save All Banners'}</span>
              </button>
            </div>
          </div>

          {/* Feedback Message */}
          {bannerFeedbackMsg && (
            <div className="rounded-2xl border border-emerald-500/50 bg-emerald-950/50 p-4 text-xs font-bold text-emerald-200 flex items-center gap-2 shadow-lg animate-in fade-in">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{bannerFeedbackMsg}</span>
            </div>
          )}

          {/* 4 Banner Slots Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {bannersList.map((banner, index) => (
              <div
                key={banner.id}
                className={`flex flex-col justify-between rounded-3xl border p-4 sm:p-5 transition-all shadow-xl ${
                  banner.active
                    ? 'border-[#d4af37]/40 bg-[#0a2618]/90'
                    : 'border-white/10 bg-[#071910]/60 opacity-70'
                }`}
              >
                <div className="space-y-4">
                  {/* Slot Header */}
                  <div className="flex items-center justify-between border-b border-[#d4af37]/20 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#d4af37] text-[#051a10] font-black text-xs">
                        #{banner.order || index + 1}
                      </span>
                      <h4 className="text-sm font-extrabold text-[#f3df88]">
                        {isUr ? `بینر سلاٹ #${banner.order || index + 1}` : `Banner Slide #${banner.order || index + 1}`}
                      </h4>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-[#f4efe6]/70 cursor-pointer flex items-center gap-1.5">
                        <span>{banner.active ? (isUr ? 'فعال' : 'Active') : (isUr ? 'غیر فعال' : 'Inactive')}</span>
                        <input
                          type="checkbox"
                          checked={banner.active}
                          onChange={(e) => handleUpdateBannerField(banner.id, 'active', e.target.checked)}
                          className="h-4 w-4 rounded accent-[#d4af37] cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>

                  {/* 16:9 Banner Image Preview */}
                  <div className="relative aspect-video w-full overflow-hidden rounded-2xl border-2 border-[#d4af37]/30 bg-black/60 shadow-inner group">
                    <img
                      src={banner.imageUrl}
                      alt={banner.title}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent flex flex-col justify-end p-3">
                      <span className="text-xs font-bold text-[#f3df88] drop-shadow line-clamp-1">
                        {banner.title}
                      </span>
                      <span className="text-[10px] text-white/80 line-clamp-1">
                        {banner.subtitle}
                      </span>
                    </div>
                  </div>

                  {/* Upload Image / Custom URL Controls */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#d4af37] mb-1">
                        {isUr ? 'نئی تصویر اپ لوڈ کریں (Upload File)' : 'Upload New Image File'}
                      </label>
                      <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#d4af37]/50 bg-[#051a10]/60 p-3 hover:border-[#d4af37] hover:bg-[#051a10] transition-colors cursor-pointer text-xs text-[#f3df88] font-bold">
                        <Upload className="h-4 w-4 text-[#d4af37]" />
                        <span>{isUr ? 'کمپیوٹر / موبائل سے تصویر منتخب کریں' : 'Choose Image from Device'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleBannerFileUpload(banner.id, file);
                          }}
                        />
                      </label>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#d4af37] mb-1">
                        {isUr ? 'یا تصویر کا URL درج کریں' : 'Or Image URL'}
                      </label>
                      <input
                        type="text"
                        value={banner.imageUrl}
                        onChange={(e) => handleUpdateBannerField(banner.id, 'imageUrl', e.target.value)}
                        placeholder="https://... or /banners/banner-1.jpg"
                        className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-[#f4efe6]/80 mb-1">
                          {isUr ? 'سلائیڈ کا عنوان' : 'Slide Title'}
                        </label>
                        <input
                          type="text"
                          value={banner.title}
                          onChange={(e) => handleUpdateBannerField(banner.id, 'title', e.target.value)}
                          placeholder="Slide Title"
                          className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[#f4efe6]/80 mb-1">
                          {isUr ? 'ذیلی عنوان' : 'Subtitle'}
                        </label>
                        <input
                          type="text"
                          value={banner.subtitle}
                          onChange={(e) => handleUpdateBannerField(banner.id, 'subtitle', e.target.value)}
                          placeholder="Subtitle / details"
                          className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Slot Footer Action */}
                <div className="mt-4 pt-3 border-t border-[#d4af37]/20 flex items-center justify-between">
                  <span className="text-[10px] text-[#f4efe6]/50">
                    {isUr ? 'فوری لائیو سنک' : 'Instant Cloud Sync'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSaveBanner(banner)}
                    disabled={isSavingBanners}
                    className="flex items-center gap-1.5 rounded-xl border border-[#d4af37]/50 bg-[#051a10] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:bg-[#d4af37] hover:text-[#051a10] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Check className="h-3 w-3" />
                    <span>{isUr ? 'اس سلاٹ کو محفوظ کریں' : `Save Slot #${banner.order || index + 1}`}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: OFFICIAL FARM PROFILE & SMART LOCAL CACHE VERSION */}
      {activeTab === 'farm_profile' && (
        <div className="space-y-6">
          {/* REQUIREMENT 1: FULLY MANUAL ADMIN FARM PROFILE & HEADER (No forced Sargodha) */}
          <div className="rounded-3xl border-2 border-[#d4af37]/60 bg-gradient-to-b from-[#0e3522] via-[#092618] to-[#051a10] p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/30 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#d4af37] to-[#aa8010] text-[#051a10] shadow-md shadow-[#d4af37]/30">
                    <Feather className="h-5 w-5" />
                  </div>
                  <h3 className="text-lg font-black text-[#f3df88]">
                    {isUr ? 'سرکاری فارم پروفائل اور ہیڈر سیٹنگز' : 'Official Farm Profile & Header Settings'}
                  </h3>
                </div>
                <p className="text-xs text-[#f4efe6]/70 mt-1">
                  {isUr
                    ? 'فارم کا نام، بائیو، ہیلپ لائن (03105625924)، لوگو اور کور کا انتظام کریں۔ لوکیشن خالی رکھی جا سکتی ہے (کوئی جبری سرگودھا نہیں)۔'
                    : 'Configure the public farm name, bio, official helpline (03105625924), avatar/logo, and cover banner. Location is completely optional: leave blank if not needed (no forced Sargodha).'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleResetProfileToDefaults}
                disabled={isSavingProfile}
                className="flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3.5 py-2 text-xs font-bold text-[#d4af37] hover:bg-[#d4af37]/10 transition-colors cursor-pointer self-start sm:self-auto"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isUr ? 'اصل پروفائل پر بحال کریں' : 'Reset Profile Defaults'}</span>
              </button>
            </div>

            {profileFeedbackMsg && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#d4af37]/50 bg-[#0a2618] p-3.5 text-xs sm:text-sm font-semibold text-[#f3df88] shadow-lg animate-in fade-in">
                <CheckCircle2 className="h-4 w-4 text-[#d4af37] shrink-0" />
                <span>{profileFeedbackMsg}</span>
              </div>
            )}

            {/* LIVE MINI PREVIEW OF PROFILE HEADER */}
            <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/80 p-3 sm:p-4 overflow-hidden">
              <span className="text-[10px] uppercase font-black tracking-widest text-[#d4af37]/70 block mb-2">
                {isUr ? 'لائیو پریویو (سوشل ہیڈر)' : 'Live Public Header Preview'}
              </span>
              <div className="relative rounded-xl overflow-hidden border border-[#d4af37]/20 bg-[#0a2618]">
                {/* Cover Banner */}
                <div className="h-24 sm:h-28 w-full bg-[#051a10] relative overflow-hidden">
                  <img
                    src={profileCover || '/banners/banner-1.jpg'}
                    alt="Farm Cover"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = '/banners/banner-1.jpg';
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#051a10] via-black/30 to-transparent" />
                </div>

                {/* Avatar & Info */}
                <div className="p-3 sm:p-4 -mt-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3 relative z-10">
                  <div className="flex items-end gap-3">
                    <img
                      src={profileAvatar || '/golden-hen.svg'}
                      alt="Avatar"
                      className="h-16 w-16 sm:h-18 sm:w-18 rounded-2xl border-2 border-[#d4af37] bg-[#051a10] object-cover shadow-xl p-1"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/golden-hen.svg';
                      }}
                    />
                    <div className="pb-1">
                      <h4 className="text-base sm:text-lg font-black text-[#f3df88] flex items-center gap-1.5">
                        <span>{profileFarmName || 'Pak Hen Farm'}</span>
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      </h4>
                      <p className="text-[11px] text-[#f4efe6]/80 max-w-md line-clamp-1">
                        {isUr && profileBioUr ? profileBioUr : profileBio || 'Real Physical Poultry Farming Across Pakistan'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#f4efe6]/80 pb-1">
                    {profileLocation.trim() && (
                      <span className="flex items-center gap-1 rounded-lg bg-[#0a2618] border border-[#d4af37]/30 px-2.5 py-1 text-[#f3df88]">
                        📍 {profileLocation.trim()}
                      </span>
                    )}
                    <span className="flex items-center gap-1 rounded-lg bg-[#0a2618] border border-[#d4af37]/30 px-2.5 py-1 text-emerald-400">
                      📞 {profileHelpline || '03105625924'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* FORM CONTROLS */}
            <form onSubmit={handleSaveFarmProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* Farm Name */}
                <div>
                  <label className="block text-xs font-bold text-[#f3df88] mb-1">
                    {isUr ? 'فارم کا نام (Farm Name) *' : 'Farm Display Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={profileFarmName}
                    onChange={(e) => setProfileFarmName(e.target.value)}
                    placeholder="Pak Hen Farm"
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2.5 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                </div>

                {/* Helpline */}
                <div>
                  <label className="block text-xs font-bold text-[#f3df88] mb-1">
                    {isUr ? 'سرکاری ہیلپ لائن (Helpline) *' : 'Official Helpline (WhatsApp/Call) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={profileHelpline}
                    onChange={(e) => setProfileHelpline(e.target.value)}
                    placeholder="03105625924"
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2.5 text-xs text-[#f4efe6] font-mono focus:border-[#d4af37] focus:outline-none"
                  />
                </div>

                {/* Location (Completely Optional - No Forced Sargodha) */}
                <div>
                  <label className="block text-xs font-bold text-[#f3df88] mb-1">
                    {isUr ? 'لوکیشن (اختیاری - خالی رہنے دیں اگر شہر نہیں دکھانا)' : 'Location (Optional - Leave blank if none)'}
                  </label>
                  <input
                    type="text"
                    value={profileLocation}
                    onChange={(e) => setProfileLocation(e.target.value)}
                    placeholder="Leave blank or e.g. Islamabad / Nationwide"
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2.5 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                  <p className="text-[10px] text-[#f4efe6]/50 mt-1">
                    {isUr ? 'اگر خالی چھوڑا جائے تو ہیڈر میں کوئی شہر ظاہر نہیں ہوگا (کوئی جبری سرگودھا نہیں)۔' : 'No forced Sargodha! If left blank, location is cleanly hidden.'}
                  </p>
                </div>
              </div>

              {/* Bio English & Urdu */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#f3df88] mb-1">
                    {isUr ? 'بائیو انگریزی میں (Bio in English)' : 'Bio / Motto (English)'}
                  </label>
                  <textarea
                    rows={2}
                    value={profileBio}
                    onChange={(e) => setProfileBio(e.target.value)}
                    placeholder="Real Physical Poultry Farming Across Pakistan • 100% Shariah Mudarabah Partnership"
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none resize-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#f3df88] mb-1">
                    {isUr ? 'بائیو اردو میں (Bio in Urdu - اختیاری)' : 'Bio / Motto (Urdu - Optional)'}
                  </label>
                  <textarea
                    rows={2}
                    value={profileBioUr}
                    onChange={(e) => setProfileBioUr(e.target.value)}
                    placeholder="پاکستان بھر میں حقیقی فارمنگ • 100٪ شرعی مضاربہ شراکت داری"
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none resize-none text-right"
                    dir="rtl"
                  />
                </div>
              </div>

              {/* Avatar & Cover Photos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Avatar / Logo */}
                <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#f3df88]">
                      {isUr ? 'پروفائل اوتار / فارم لوگو' : 'Farm Avatar / Logo'}
                    </label>
                    <label className="flex items-center gap-1 text-[11px] font-bold text-[#d4af37] hover:underline cursor-pointer">
                      <Upload className="h-3 w-3" />
                      <span>{isUr ? 'فائل منتخب کریں' : 'Upload File'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleAvatarFileUpload}
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    value={profileAvatar}
                    onChange={(e) => setProfileAvatar(e.target.value)}
                    placeholder="/golden-hen.svg or image URL"
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                </div>

                {/* Cover Banner */}
                <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#f3df88]">
                      {isUr ? 'کور فوٹو بینر (Cover Banner)' : 'Cover Banner Photo'}
                    </label>
                    <label className="flex items-center gap-1 text-[11px] font-bold text-[#d4af37] hover:underline cursor-pointer">
                      <Upload className="h-3 w-3" />
                      <span>{isUr ? 'فائل منتخب کریں' : 'Upload File'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleCoverFileUpload}
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    value={profileCover}
                    onChange={(e) => setProfileCover(e.target.value)}
                    placeholder="/banners/banner-1.jpg or image URL"
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                </div>
              </div>

              {/* Submit Button */}
              <div className="flex items-center justify-end pt-2">
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#aa8010] px-6 py-2.5 text-xs font-black text-[#051a10] shadow-lg shadow-[#d4af37]/30 hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Check className="h-4 w-4 stroke-[3]" />
                  <span>{isSavingProfile ? (isUr ? 'محفوظ ہو رہا ہے...' : 'Saving Profile...') : (isUr ? 'پروفائل محفوظ کریں' : 'Save Farm Profile & Header')}</span>
                </button>
              </div>
            </form>
          </div>
          {/* SMART LOCAL CACHE VERSION CONTROL (app_config/version) */}
          <div className="rounded-3xl border border-[#d4af37]/40 bg-gradient-to-r from-[#0a2618] via-[#051a10] to-[#0a2618] p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#d4af37] to-[#aa8010] text-[#051a10] shadow-md shadow-[#d4af37]/30">
                    <RefreshCw className="h-5 w-5" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-[#f3df88]">
                    {isUr ? 'سمارٹ لوکل کیش ورژن کنٹرول' : 'Smart Local Cache Version Control'}
                  </h3>
                </div>
                <p className="text-xs text-[#f4efe6]/70 mt-1 max-w-2xl">
                  {isUr
                    ? 'صارفین کی ایپ کھلنے پر صرف app_config/version (1 ریڈ) چیک کرتی ہے۔ بینرز، فارم پروفائل یا پیمنٹ سیٹنگز محفوظ کرنے پر ورژن خودکار بڑھ جاتا ہے۔ لائیو بیلنس، منافع/نقصان اور کیپیٹل ایگزٹ نوٹس کبھی پرانے کیش سے نہیں دکھائے جاتے۔'
                    : 'User apps read only app_config/version (1 read) on open/refresh and serve banners, farm profile, Terms, and Help/SOS from localStorage when versions match. Saving banners, profile, or payment settings auto-bumps this version. Live balances, daily farm entries, and capital exit notices are never served from stale local cache.'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleBumpCacheVersion}
                disabled={isBumpingConfigVersion}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#aa8010] px-4 py-2.5 text-xs font-black text-[#051a10] shadow-lg shadow-[#d4af37]/25 hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-50 self-start sm:self-auto shrink-0"
              >
                <RefreshCw className={`h-4 w-4 ${isBumpingConfigVersion ? 'animate-spin' : ''}`} />
                <span>
                  {isBumpingConfigVersion
                    ? (isUr ? 'اپ ڈیٹ ہو رہا ہے...' : 'Publishing...')
                    : (isUr ? 'کیش ورژن ریفریش کریں' : 'Push Cache Refresh')}
                </span>
              </button>
            </div>

            {cacheVersionMsg && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#d4af37]/50 bg-[#0a2618] p-3 text-xs font-semibold text-[#f3df88]">
                <CheckCircle2 className="h-4 w-4 text-[#d4af37] shrink-0" />
                <span>{cacheVersionMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/90 p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-[#d4af37]/70 font-bold">
                  {isUr ? 'موجودہ ورژن' : 'Active Config Version'}
                </p>
                <p className="mt-1 text-base font-black text-[#f3df88] font-mono">
                  v{appConfigVersion?.version ?? 1}
                </p>
              </div>
              <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/90 p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-[#d4af37]/70 font-bold">
                  {isUr ? 'آخری اپ ڈیٹ وقت' : 'Last Updated Timestamp'}
                </p>
                <p className="mt-1 text-xs font-bold text-[#f4efe6] font-mono truncate">
                  {appConfigVersion?.last_updated
                    ? new Date(appConfigVersion.last_updated).toLocaleString()
                    : 'Not synced yet'}
                </p>
              </div>
              <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/90 p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-[#d4af37]/70 font-bold">
                  {isUr ? 'آخری تبدیلی سیکشن' : 'Last Updated Section'}
                </p>
                <p className="mt-1 text-xs font-bold text-emerald-300 truncate">
                  {appConfigVersion?.updatedSection || 'initial'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: DEDICATED ADMIN SOS INBOX & HELPDESK TICKETS (Requirement 2) */}
      {activeTab === 'sos_inbox' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#0a2618]/90 p-5 rounded-3xl border border-[#d4af37]/30">
            <div>
              <div className="flex items-center gap-2">
                <LifeBuoy className="h-5 w-5 text-[#d4af37]" />
                <h3 className="text-lg font-extrabold text-[#f4efe6]">
                  {isUr ? 'کسٹمر SOS الرٹس اور انکوائری ان باکس' : 'Admin SOS Alerts & Helpdesk Inbox'}
                </h3>
              </div>
              <p className="text-xs text-[#f4efe6]/60 mt-1">
                {isUr
                  ? 'صارفین کی جانب سے SOS یا ہیلپ فارم سے بھیجے گئے تمام پیغامات اور شکایات کا مرکزی ان باکس۔'
                  : 'Central inbox for all user queries, emergency help alerts, and support tickets with read/unread tracking.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Filter Pills */}
              <div className="flex rounded-xl bg-[#051a10] p-1 border border-[#d4af37]/30">
                <button
                  type="button"
                  onClick={() => setSosFilter('all')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    sosFilter === 'all'
                      ? 'bg-[#d4af37] text-[#051a10] shadow'
                      : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
                  }`}
                >
                  {isUr ? 'تمام' : 'All'} ({tickets.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSosFilter('unread')}
                  className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    sosFilter === 'unread'
                      ? 'bg-rose-500 text-white shadow'
                      : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
                  }`}
                >
                  <span>{isUr ? 'ان ریڈ' : 'Unread'}</span>
                  {unreadTicketsList.length > 0 && (
                    <span className="rounded-full bg-rose-950 px-1.5 py-0.2 text-[10px] text-rose-200">
                      {unreadTicketsList.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSosFilter('read')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    sosFilter === 'read'
                      ? 'bg-[#d4af37] text-[#051a10] shadow'
                      : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
                  }`}
                >
                  {isUr ? 'پڑھے ہوئے' : 'Read'} ({readTicketsList.length})
                </button>
              </div>

              {/* Mark All as Read button */}
              {unreadTicketsList.length > 0 && (
                <button
                  type="button"
                  onClick={markAllSOSAsRead}
                  className="admin-btn text-xs font-bold"
                  title="Mark all notifications and tickets as read"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>{isUr ? 'سب پڑھا ہوا نشان زد کریں' : 'Mark All Read'}</span>
                </button>
              )}
            </div>
          </div>

          {ticketSuccessMsg && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/80 p-3.5 text-xs sm:text-sm font-semibold text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{ticketSuccessMsg}</span>
            </div>
          )}

          {/* Ticket Reply Modal */}
          {selectedTicketForReply && (
            <div className="rounded-3xl border-2 border-[#d4af37] bg-gradient-to-b from-[#0d3420] to-[#051a10] p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-[#d4af37]/30 pb-3">
                <h4 className="text-base font-bold text-[#f3df88]">
                  Reply to SOS Ticket from {selectedTicketForReply.userName}
                </h4>
                <button
                  type="button"
                  onClick={() => setSelectedTicketForReply(null)}
                  className="rounded-lg p-1 text-[#f3df88] hover:bg-[#d4af37]/20 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="bg-[#051a10] p-4 rounded-2xl border border-[#d4af37]/20 space-y-1 text-xs">
                <div className="font-bold text-[#f3df88]">Subject: {selectedTicketForReply.subject}</div>
                <div className="text-[#f4efe6]/80 italic">"{selectedTicketForReply.message}"</div>
                <div className="text-[11px] text-[#f4efe6]/50 pt-1">
                  User ID: {selectedTicketForReply.userId} • Phone: {selectedTicketForReply.userPhone} • Email: {selectedTicketForReply.userEmail}
                </div>
              </div>

              <form onSubmit={handleSendTicketReply} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                    Staff / Admin Official Response:
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={ticketReplyText}
                    onChange={(e) => setTicketReplyText(e.target.value)}
                    placeholder="Enter official resolution or assistance message..."
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] p-3 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTicketForReply(null)}
                    className="admin-btn"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isReplyingTicket}
                    className="admin-btn-primary disabled:opacity-50"
                  >
                    {isReplyingTicket ? 'Sending...' : 'Send Reply & Resolve Ticket'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {filteredTickets.length === 0 ? (
            <div className="rounded-3xl border border-[#d4af37]/20 bg-[#0a2618]/60 p-8 text-center text-xs text-[#f4efe6]/50">
              {sosFilter === 'unread'
                ? (isUr ? 'کوئی غیر پڑھا ہوا الرٹ نہیں ہے! تمام حل شدہ یا پڑھے جا چکے ہیں۔' : 'No unread SOS tickets! All inquiries are read or resolved.')
                : sosFilter === 'read'
                ? (isUr ? 'کوئی پڑھا ہوا الرٹ موجود نہیں ہے۔' : 'No read tickets found.')
                : (isUr ? 'کوئی SOS الرٹ موصول نہیں ہوا۔' : 'No SOS inquiries or support tickets submitted yet.')}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTickets.map((tkt) => {
                const isUnread = !tkt.read && tkt.status !== 'resolved';

                return (
                  <div
                    key={tkt.id}
                    className={`rounded-3xl border p-5 shadow-xl space-y-3 transition-all ${
                      isUnread
                        ? 'border-[#d4af37] bg-gradient-to-br from-[#0e3522] via-[#0a2618] to-[#051a10] shadow-[#d4af37]/15 ring-1 ring-[#d4af37]/40'
                        : tkt.status !== 'resolved'
                        ? 'border-[#d4af37]/40 bg-[#0a2618]/90'
                        : 'border-stone-800 bg-stone-900/40 opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-[#f4efe6]">{tkt.subject}</span>

                          {/* Read / Unread Status Badge */}
                          {isUnread ? (
                            <span className="flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase bg-rose-500/25 text-rose-300 border border-rose-500/50 animate-pulse">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-400"></span>
                              <span>{isUr ? 'نیا غیر پڑھا ہوا' : 'New Unread'}</span>
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-emerald-400/80 bg-emerald-950/40 border border-emerald-500/20">
                              <Check className="h-3 w-3" />
                              <span>{isUr ? 'پڑھا ہوا' : 'Read'}</span>
                            </span>
                          )}

                          {/* Ticket Status */}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                              tkt.status === 'open'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : tkt.status === 'locked' || tkt.status === 'in_progress'
                                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/45'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            }`}
                          >
                            {tkt.status === 'open'
                              ? isUr
                                ? 'کھلا ٹکٹ'
                                : 'Open Ticket'
                              : tkt.status === 'locked'
                              ? isUr
                                ? 'لاک شدہ'
                                : 'Locked'
                              : tkt.status === 'in_progress'
                              ? isUr
                                ? 'زیر کارروائی'
                                : 'In Progress'
                              : isUr
                              ? 'حل شدہ'
                              : 'Resolved'}
                          </span>

                          {/* Staff Lock Badge */}
                          {(tkt.lockedByStaffId || tkt.assignedStaffId) &&
                            tkt.status !== 'resolved' &&
                            tkt.status !== 'solved' && (
                            <span
                              data-testid={`admin-sos-locked-badge-${tkt.id}`}
                              className="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/50 bg-[#d4af37]/15 px-2.5 py-0.5 text-[10px] font-black text-[#f3df88]"
                            >
                              <Lock className="h-3 w-3 text-[#d4af37]" />
                              <span>
                                {isUr
                                  ? `${tkt.assignedStaffName || 'اسٹاف'} کے پاس لاک ہے`
                                  : `Locked by ${tkt.assignedStaffName || 'Staff'}`}
                              </span>
                            </span>
                          )}

                          {/* 3-Minute SLA Status Badge */}
                          {(() => {
                            const sla = evaluateTicketSlaStatus(tkt, adminSlaNowMs);
                            if (sla.urgency === 'none' || sla.urgency === 'met') return null;
                            return (
                              <span
                                data-testid={`admin-sos-sla-badge-${tkt.id}`}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black font-mono ${
                                  sla.isBreached
                                    ? 'border-rose-500/60 bg-rose-950/75 text-rose-200'
                                    : sla.urgency === 'critical'
                                    ? 'border-rose-400/60 bg-rose-950/65 text-rose-200 animate-pulse'
                                    : sla.urgency === 'warning'
                                    ? 'border-amber-400/55 bg-amber-950/60 text-amber-200'
                                    : 'border-emerald-400/45 bg-emerald-950/50 text-emerald-200'
                                }`}
                              >
                                <Clock className="h-3 w-3" />
                                <span>
                                  {sla.isBreached
                                    ? isUr
                                      ? 'SLA خلاف ورزی'
                                      : 'SLA Breached'
                                    : `SLA ${formatSlaCountdown(sla.remainingSeconds)}`}
                                </span>
                              </span>
                            );
                          })()}
                        </div>

                        <p className="text-xs text-[#f4efe6]/60">
                          From: <span className="text-[#f3df88] font-bold">{tkt.userName}</span> (ID: {tkt.userId}) • Phone: {tkt.userPhone} • Email: {tkt.userEmail}
                        </p>
                      </div>

                      <span className="text-[11px] text-[#f4efe6]/50">
                        {new Date(tkt.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[#051a10]/70 p-3.5 text-xs text-[#f4efe6]/90 space-y-1">
                      <span className="text-[10px] font-bold uppercase text-[#d4af37] block">User Message:</span>
                      <p className="leading-relaxed">{tkt.message}</p>
                    </div>

                    {tkt.staffReply && (
                      <div className="rounded-2xl bg-emerald-950/40 border border-emerald-500/30 p-3.5 text-xs text-emerald-200 space-y-1">
                        <span className="text-[10px] font-bold uppercase text-emerald-400 block">
                          Admin / Staff Resolution ({tkt.repliedAt ? new Date(tkt.repliedAt).toLocaleString() : ''}):
                        </span>
                        <p className="leading-relaxed">{tkt.staffReply}</p>
                      </div>
                    )}

                    {/* Admin Lock Control Bar: Unlock or Reassign locked SOS tickets */}
                    {tkt.status !== 'resolved' && tkt.assignedStaffId && (
                      <div
                        data-testid={`admin-sos-lock-controls-${tkt.id}`}
                        className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2 text-xs text-[#f3df88]">
                          <Lock className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                          <span>
                            {isUr
                              ? `موجودہ اسٹاف لاک: ${tkt.assignedStaffName || 'اسٹاف'}`
                              : `Staff Lock: ${tkt.assignedStaffName || 'Staff'}`}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid={`admin-sos-unlock-btn-${tkt.id}`}
                            onClick={() => handleAdminUnlockTicket(tkt)}
                            disabled={ticketLockActionId === tkt.id}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-950/55 px-3 py-1.5 text-[11px] font-black text-amber-200 hover:bg-amber-900/60 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                          >
                            {ticketLockActionId === tkt.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Unlock className="h-3.5 w-3.5" />
                            )}
                            <span>{isUr ? 'لاک کھولیں (Unlock)' : 'Unlock Ticket'}</span>
                          </button>

                          {staffMembers.filter(
                            (s) =>
                              s.staffActive !== false &&
                              s.status !== 'banned' &&
                              s.status !== 'suspended' &&
                              s.id !== tkt.assignedStaffId
                          ).length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={reassignStaffMap[tkt.id] || ''}
                                onChange={(e) =>
                                  setReassignStaffMap((prev) => ({
                                    ...prev,
                                    [tkt.id]: e.target.value,
                                  }))
                                }
                                aria-label="Reassign to staff"
                                className="rounded-xl border border-[#d4af37]/35 bg-[#0a2618] px-2.5 py-1.5 text-[11px] font-semibold text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                              >
                                <option value="">
                                  {isUr ? 'اسٹاف منتخب کریں...' : 'Select staff...'}
                                </option>
                                {staffMembers
                                  .filter(
                                    (s) =>
                                      s.staffActive !== false &&
                                      s.status !== 'banned' &&
                                      s.status !== 'suspended' &&
                                      s.id !== tkt.assignedStaffId
                                  )
                                  .map((st) => (
                                    <option key={st.id} value={st.id}>
                                      {st.fullName} ({st.email})
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                data-testid={`admin-sos-reassign-btn-${tkt.id}`}
                                onClick={() => handleAdminReassignTicket(tkt)}
                                disabled={!reassignStaffMap[tkt.id] || ticketLockActionId === tkt.id}
                                className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-3 py-1.5 text-[11px] font-black text-[#051a10] hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-45"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>{isUr ? 'ری-اسائن' : 'Reassign'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Action Bar with Sleek Admin Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5">
                      <div className="flex items-center gap-1.5">
                        {isUnread ? (
                          <button
                            type="button"
                            onClick={() => markSOSAsRead(tkt.id, true)}
                            className="admin-btn text-xs"
                            title="Mark as read in admin inbox"
                          >
                            <Eye className="h-3.5 w-3.5 text-[#d4af37]" />
                            <span>{isUr ? 'پڑھا ہوا نشان زد کریں' : 'Mark as Read'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => markSOSAsRead(tkt.id, false)}
                            className="admin-btn text-xs text-[#f4efe6]/70"
                            title="Mark as unread"
                          >
                            <EyeOff className="h-3.5 w-3.5 text-[#f4efe6]/50" />
                            <span>{isUr ? 'غیر پڑھا ہوا کریں' : 'Mark as Unread'}</span>
                          </button>
                        )}
                      </div>

                      {tkt.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTicketForReply(tkt);
                            setTicketReplyText('');
                          }}
                          className="admin-btn-primary text-xs"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>{isUr ? 'جواب ارسال کریں اور حل کریں' : 'Reply & Resolve'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: MEDICAL APPROVALS (PHASE 3) */}
      {activeTab === 'medical' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0a2618]/90 p-5 rounded-3xl border border-[#d4af37]/30">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-600 text-white shadow-md shadow-rose-900/40">
                  <Stethoscope className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-lg font-extrabold text-[#f4efe6]">
                    {strings.adminNavMedicalApprovals}
                  </h3>
                  <p className="text-xs text-[#f3df88]/80 mt-0.5">
                    {strings.medicalApprovalsSubtitle}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-3 py-1 text-xs font-bold text-rose-300">
                {pendingMedicalList.length} {isUr ? 'زیر التواء درخواستیں' : 'Pending Verification'}
              </span>
            </div>
          </div>

          {/* Critical Guarantee Notice */}
          <div className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-950/40 to-[#0a2618] p-4 text-xs text-[#f3df88]">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#d4af37]" />
            <span>
              {isUr
                ? 'اہم ضابطہ: میڈیکل فیس کی تصدیق سے صارف کا بیماری کا الرٹ ختم ہو جاتا ہے اور یومیہ تقسیم بحال ہو جاتی ہے۔ یہ منظوری صارف کے فلاک میں نئی مرغیاں شامل نہیں کرتی اور اصل سرمایہ کاری برقرار رہتی ہے۔'
                : 'Isolated Medical Protocol: Approving a medical fee clears the sickness alert and resumes daily Mudarabah distributions. It strictly DOES NOT add any new hens or modify package equity.'}
            </span>
          </div>

          {/* Feedback messages */}
          {medicalActionMessage && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/50 bg-emerald-950/80 p-4 text-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              <span className="text-xs sm:text-sm font-semibold">{medicalActionMessage}</span>
            </div>
          )}

          {medicalPayments.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#d4af37]/30 bg-[#051a10]/50 p-12 text-center">
              <Stethoscope className="mx-auto h-12 w-12 text-[#d4af37]/40 mb-3" />
              <h4 className="text-base font-bold text-[#f4efe6]">
                {strings.noPendingMedical}
              </h4>
              <p className="text-xs text-[#f4efe6]/60 mt-1 max-w-md mx-auto">
                {isUr
                  ? 'جب شیڈ میں بیماری کا الرٹ جاری ہوتا ہے اور کم بیلنس والے صارفین جاز کیش یا USDT کے ذریعے فیس ادا کرتے ہیں تو ان کے TID یہاں ظاہر ہوں گے۔'
                  : 'When a shed sickness alert is declared and users with low wallet balances pay via JazzCash or USDT, submitted payment TIDs will appear here for verification.'}
              </p>
            </div>
          ) : (
            <div className="grid gap-4">
              {medicalPayments.map((med) => {
                const isApproving = !!approvingMedId[med.id];
                return (
                  <div
                    key={med.id}
                    className={`rounded-3xl border p-5 backdrop-blur-md transition-all ${
                      med.status === 'pending'
                        ? 'border-amber-500/50 bg-gradient-to-br from-[#0c311e] via-[#082215] to-[#051a10] shadow-lg shadow-amber-500/10'
                        : med.status === 'approved'
                        ? 'border-emerald-500/30 bg-[#051a10]/80 opacity-80'
                        : 'border-rose-500/30 bg-[#051a10]/80 opacity-70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-[#f4efe6] text-base">
                            {med.userName}
                          </span>
                          <span className="rounded-lg bg-[#d4af37]/20 border border-[#d4af37]/40 px-2 py-0.5 text-[11px] font-bold text-[#f3df88]">
                            {med.shedId}
                          </span>
                          <span className="rounded-lg bg-teal-500/20 border border-teal-500/40 px-2 py-0.5 text-[11px] font-bold text-teal-300">
                            {med.paymentMethod.toUpperCase()}
                          </span>
                        </div>
                        <div className="text-xs text-[#f4efe6]/60 mt-0.5 flex items-center gap-3 flex-wrap">
                          <span>{med.userEmail}</span>
                          {med.userPhone && <span>• {med.userPhone}</span>}
                          <span>• {new Date(med.submittedAt).toLocaleString()}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-start sm:self-auto">
                        {med.status === 'pending' && (
                          <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-3 py-1 text-xs font-black text-amber-300 animate-pulse">
                            {isUr ? 'زیر تصدیق' : 'Pending Verification'}
                          </span>
                        )}
                        {med.status === 'approved' && (
                          <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 text-xs font-bold text-emerald-300 flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{isUr ? 'منظور شدہ (ان لاک)' : 'Approved & Unlocked'}</span>
                          </span>
                        )}
                        {med.status === 'rejected' && (
                          <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-3 py-1 text-xs font-bold text-rose-300">
                            {isUr ? 'مسترد شدہ' : 'Rejected'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Tiered Fee Calculation Breakdown */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-3.5">
                      <div className="rounded-2xl bg-[#051a10]/70 p-3 border border-white/5">
                        <div className="text-[10px] text-[#f4efe6]/60 font-medium">
                          {isUr ? 'صارف کی مرغیاں' : 'Flock Size'}
                        </div>
                        <div className="text-sm font-black text-white mt-0.5">
                          {med.hensCount} {isUr ? 'مرغیاں' : 'Hens'}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-[#051a10]/70 p-3 border border-white/5">
                        <div className="text-[10px] text-[#f4efe6]/60 font-medium">
                          {isUr ? 'رعایتی شرح فی مرغی' : 'Tiered Rate / Hen'}
                        </div>
                        <div className="text-sm font-black text-[#f3df88] mt-0.5">
                          Rs. {med.perHenRate}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-[#051a10]/70 p-3 border border-white/5">
                        <div className="text-[10px] text-[#f4efe6]/60 font-medium">
                          {isUr ? 'کل میڈیکل فیس' : 'Total Medical Fee'}
                        </div>
                        <div className="text-sm font-black text-[#d4af37] mt-0.5">
                          Rs. {safeMoney(med?.amount)}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-[#051a10]/70 p-3 border border-white/5">
                        <div className="text-[10px] text-[#f4efe6]/60 font-medium">
                          {isUr ? 'طریقہ ادائیگی' : 'Channel'}
                        </div>
                        <div className="text-sm font-black text-teal-300 mt-0.5 flex items-center gap-1.5">
                          {med.paymentMethod === 'jazzcash' ? (
                            <>
                              <img
                                src="/assets/aistudio/download__2__550d514b.png"
                                alt="JazzCash"
                                className="h-4 w-4 rounded bg-white p-0.5 object-contain shadow-sm"
                              />
                              <span>JazzCash</span>
                            </>
                          ) : (
                            'USDT TRC20'
                          )}
                        </div>
                      </div>
                    </div>

                    {/* TID & Sender Details Box */}
                    <div className="rounded-2xl bg-[#051a10]/90 p-3.5 border border-[#d4af37]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="space-y-0.5">
                        <div className="text-[10px] font-bold text-[#f3df88] uppercase tracking-wider">
                          {isUr ? 'جمع کرائی گئی ٹرانزیکشن شناختی علامت (TID)' : 'Submitted Transaction ID (TID)'}
                        </div>
                        <div className="font-mono text-sm sm:text-base font-black text-[#f4efe6] select-all tracking-wider">
                          {med.tid}
                        </div>
                        {med.senderName && (
                          <div className="text-[11px] text-[#f4efe6]/70">
                            {isUr ? 'بھیجنے والا:' : 'Sender:'} <span className="font-semibold text-white">{med.senderName}</span>
                            {med.senderNumber && <span> ({med.senderNumber})</span>}
                          </div>
                        )}
                      </div>

                      {med.adminNote && (
                        <div className="text-xs text-rose-300 bg-rose-950/40 p-2 rounded-xl border border-rose-500/20">
                          {isUr ? 'ایڈمن نوٹ:' : 'Admin Note:'} {med.adminNote}
                        </div>
                      )}
                    </div>

                    {/* Pending Action Buttons */}
                    {med.status === 'pending' && (
                      <div className="flex items-center justify-end gap-2.5 pt-3 mt-3 border-t border-white/5">
                        <button
                          onClick={() => handleRejectMedical(med.id)}
                          className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-900/60 cursor-pointer active:scale-95 transition-all"
                        >
                          <XCircle className="h-4 w-4" />
                          <span>{strings.rejectMedicalBtn}</span>
                        </button>

                        <button
                          onClick={() => handleApproveMedical(med.id)}
                          disabled={isApproving}
                          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-5 py-2 text-xs font-black text-[#051a10] hover:brightness-105 cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>
                            {isApproving
                              ? isUr ? 'تصدیق ہو رہی ہے...' : 'Unlocking...'
                              : strings.approveMedicalBtn}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: LIVE SHED MANAGEMENT (PART 1: SHED-101 TO SHED-105 & PROPORTIONAL LOSS) */}
      {activeTab === 'sheds' && (() => {
        const previewCracked = Math.max(0, parseInt(crackedRateInput, 10) || 0);
        const previewShedHens = selectedShed.totalHens;
        const previewMortality = Math.max(0, parseInt(mortalityDeathsInput, 10) || 0);

        // Build live per-investor proportional distribution list strictly for selectedShedId
        const shedInvestors = safeUsersForSheds
          .map((u) => {
            const byShed = getUserActiveHensByShed(u, nowShedCalc);
            const hensInShed = byShed[selectedShedId] || 0;
            return { user: u, hensInShed };
          })
          .filter((item) => item.hensInShed > 0)
          .sort((a, b) => b.hensInShed - a.hensInShed);

        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0a2618]/90 p-5 rounded-3xl border border-[#d4af37]/30">
              <div>
                <div className="flex items-center gap-2.5">
                  <Warehouse className="h-6 w-6 text-[#d4af37]" />
                  <h3 className="text-lg font-extrabold text-[#f4efe6]">
                    {strings.shedManagementTitle}
                  </h3>
                </div>
                <p className="text-xs text-[#f3df88]/80 mt-1">
                  {strings.shedManagementSubtitle}
                </p>
              </div>
              <div className="text-xs font-mono text-[#f3df88] bg-[#051a10] border border-[#d4af37]/30 px-3 py-1.5 rounded-xl">
                {isUr ? 'کل 5 شیڈز (101 تا 105)' : '5 Independent Sheds (101–105)'}
              </div>
            </div>

            {/* Feedback messages */}
            {shedSuccessMessage && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/50 bg-emerald-950/80 p-4 text-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                <span className="text-xs sm:text-sm font-semibold">{shedSuccessMessage}</span>
              </div>
            )}
            {shedErrorMessage && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-rose-500/50 bg-rose-950/80 p-4 text-rose-200">
                <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                <span className="text-xs sm:text-sm font-semibold">{shedErrorMessage}</span>
              </div>
            )}

            {/* 5 Virtual Sheds Selector Pills (Shed-101 to Shed-105) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {normalizedSheds.map((shed) => {
                const isSelected = shed.id === selectedShedId;
                const liveHens = shed.totalHens || 0;
                const percent = Math.min(100, Math.round((liveHens / SHED_CAPACITY) * 100));
                const shedCracked = getShedCrackedEggsCount(shed);
                return (
                  <button
                    key={shed.id}
                    type="button"
                    onClick={() => handleSelectShed(shed.id)}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer relative overflow-hidden ${
                      isSelected
                        ? 'border-[#d4af37] bg-gradient-to-b from-[#143d28] to-[#0a2618] shadow-lg shadow-[#d4af37]/20 ring-1 ring-[#d4af37]'
                        : 'border-[#d4af37]/20 bg-[#051a10]/70 hover:border-[#d4af37]/50 hover:bg-[#0a2618]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-mono text-sm font-black text-[#f3df88]">
                        {shed.id}
                      </span>
                      {shed.hasSicknessAlert ? (
                        <span className="flex h-2.5 w-2.5 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span>
                        </span>
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-emerald-400"></span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#f4efe6]/80 font-semibold mb-1">
                      {liveHens.toLocaleString()} / {SHED_CAPACITY.toLocaleString()} {isUr ? 'مرغیاں' : 'Hens'}
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#f4efe6]/60 mb-2">
                      <span>🥚 {(shed.dailyEggCollection ?? liveHens).toLocaleString()}</span>
                      <span className={shedCracked > 0 ? 'text-amber-300' : ''}>⚠️ {shedCracked}</span>
                      <span className={(shed.mortalityCount || 0) > 0 ? 'text-rose-300' : ''}>💀 {shed.mortalityCount || 0}</span>
                    </div>
                    <div className="w-full bg-[#051a10] rounded-full h-1.5 overflow-hidden border border-[#d4af37]/20">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          percent > 85 ? 'bg-amber-400' : 'bg-gradient-to-r from-emerald-500 to-[#d4af37]'
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Shed Overview Card */}
            <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#d4af37]/20 pb-4">
                <div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <h4 className="text-xl font-black text-[#f3df88] font-mono">
                      {selectedShed.id}
                    </h4>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                        selectedShed.hasSicknessAlert
                          ? 'border border-rose-500/50 bg-rose-950/70 text-rose-300'
                          : 'border border-emerald-500/50 bg-emerald-950/70 text-emerald-300'
                      }`}
                    >
                      {selectedShed.hasSicknessAlert ? (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-400 animate-pulse" />
                          <span>{strings.urgentSickness}</span>
                        </>
                      ) : (
                        <>
                          <HeartPulse className="h-3.5 w-3.5 text-emerald-400" />
                          <span>{strings.healthyFlock}</span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-[#f4efe6]/60 mt-1">
                    {isUr ? selectedShed.nameUr : selectedShed.nameEn} • {isUr ? 'گنجائش: 5,000 مرغیاں' : 'Capacity: 5,000 Hens'} • {shedInvestors.length} {isUr ? 'سرمایہ کار' : 'Investors'}
                  </p>
                </div>

                {/* Sickness Action Button */}
                <div>
                  {selectedShed.hasSicknessAlert ? (
                    <button
                      type="button"
                      onClick={() => handleToggleSickness(false)}
                      disabled={shedActionLoading}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-md"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{strings.resolveSicknessBtn}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleSickness(true)}
                      disabled={shedActionLoading}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-md"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      <span>{strings.declareSicknessBtn}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Shed 6-KPI Statistics Grid (Independent Per-Shed Tracking) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-[#f3df88]/80 block mb-1">
                    {strings.shedCurrentHens}
                  </span>
                  <span className="text-lg sm:text-xl font-black text-[#d4af37] font-mono">
                    {selectedShed.totalHens.toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-[#f3df88]/80 block mb-1">
                    {strings.shedAvailableSlots}
                  </span>
                  <span className="text-lg sm:text-xl font-black text-emerald-400 font-mono">
                    {Math.max(0, SHED_CAPACITY - selectedShed.totalHens).toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-[#f3df88]/80 block mb-1">
                    {strings.shedDailyEggsLabel}
                  </span>
                  <span className="text-lg sm:text-xl font-black text-[#f3df88] font-mono">
                    {(selectedShed.dailyEggCollection ?? selectedShed.totalHens).toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-amber-300/80 block mb-1">
                    {strings.shedCrackedEggsLabel}
                  </span>
                  <span className="text-lg sm:text-xl font-black text-amber-300 font-mono">
                    {getShedCrackedEggsCount(selectedShed).toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-emerald-300/80 block mb-1">
                    {strings.shedNetFreshEggsLabel}
                  </span>
                  <span className="text-lg sm:text-xl font-black text-emerald-300 font-mono">
                    {(selectedShed.netFreshEggs ?? Math.max(0, (selectedShed.dailyEggCollection ?? selectedShed.totalHens) - getShedCrackedEggsCount(selectedShed))).toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-rose-300/80 block mb-1">
                    {strings.shedMortalityTotal}
                  </span>
                  <span className="text-lg sm:text-xl font-black text-rose-400 font-mono">
                    {(selectedShed.mortalityCount || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Action Forms Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
                {/* 1. Mortality Input Form (Mudarabah Proportional Wallet Deduction) */}
                <div className="rounded-2xl border border-rose-500/30 bg-[#051a10]/80 p-5 space-y-3.5">
                  <div className="flex items-center gap-2">
                    <HeartPulse className="h-5 w-5 text-rose-400" />
                    <h5 className="text-sm font-bold text-[#f4efe6]">
                      {strings.mortalityInputLabel}
                    </h5>
                  </div>
                  <p className="text-xs text-[#f4efe6]/60 leading-relaxed">
                    {strings.mortalityExplanation}
                  </p>
                  <form onSubmit={handleApplyMortality} className="space-y-3">
                    <div>
                      <input
                        type="number"
                        min="1"
                        max={selectedShed.totalHens || 1}
                        disabled={selectedShed.totalHens <= 0 || shedActionLoading}
                        placeholder={strings.mortalityInputPlaceholder}
                        value={mortalityDeathsInput}
                        onChange={(e) => setMortalityDeathsInput(e.target.value)}
                        className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-rose-400 focus:outline-none font-mono"
                      />
                    </div>
                    {previewMortality > 0 && previewShedHens > 0 && (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-2.5 text-[11px] font-mono text-rose-200 space-y-1">
                        <div className="flex justify-between">
                          <span>{isUr ? 'کل نقصان:' : 'Total Mortality Loss:'}</span>
                          <span>Rs. {(previewMortality * HEN_REPLACEMENT_PRICE_PKR).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>{isUr ? 'فی مرغی کٹوتی:' : 'Loss Per Hen in Shed:'}</span>
                          <span>Rs. {((previewMortality * HEN_REPLACEMENT_PRICE_PKR) / previewShedHens).toFixed(2)}</span>
                        </div>
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={selectedShed.totalHens <= 0 || shedActionLoading || !mortalityDeathsInput}
                      className="w-full rounded-xl bg-gradient-to-r from-rose-700 to-rose-600 py-2.5 px-4 text-xs font-bold text-white hover:brightness-110 active:scale-98 transition-all cursor-pointer shadow-md disabled:opacity-50"
                    >
                      {strings.applyMortalityBtn}
                    </button>
                  </form>
                </div>

                {/* 2. Daily Egg Collection & Cracked Eggs Independent Shed Logging */}
                <div className="rounded-2xl border border-amber-500/30 bg-[#051a10]/80 p-5 space-y-3.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-amber-400" />
                    <h5 className="text-sm font-bold text-[#f4efe6]">
                      {selectedShed.id}: {isUr ? 'روزانہ انڈوں اور ٹوٹے انڈوں کا ریکارڈ' : 'Daily Egg Collection & Cracked Loss Log'}
                    </h5>
                  </div>
                  <p className="text-xs text-[#f4efe6]/60 leading-relaxed">
                    {isUr
                      ? 'اس شیڈ کے روزانہ انڈے اور ٹوٹے ہوئے انڈوں کی تعداد درج کریں۔ حقیقی پیداوار اور نقصان کی تقسیم صرف اسی شیڈ کے فعال سرمایہ کاروں میں فی مرغی تناسب سے ہوتی ہے۔'
                      : 'Log daily collected eggs and cracked/damaged eggs for this shed independently. Actual shed output and loss tracking applies strictly to active investors in this shed on a fair per-hen Mudarabah basis.'}
                  </p>
                  <form onSubmit={handleUpdateCracking} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-[#f3df88] mb-1">
                          {strings.shedDailyEggsInputLabel}
                        </label>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          disabled={shedActionLoading}
                          placeholder={String(selectedShed.totalHens || 0)}
                          value={dailyEggCollectionInput}
                          onChange={(e) => setDailyEggCollectionInput(e.target.value)}
                          className="w-full rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-[#d4af37] focus:outline-none font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-amber-300 mb-1">
                          {strings.shedCrackedCountInputLabel}
                        </label>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          disabled={shedActionLoading}
                          placeholder="e.g. 50"
                          value={crackedRateInput}
                          onChange={(e) => setCrackedRateInput(e.target.value)}
                          className="w-full rounded-xl border border-amber-500/30 bg-[#0a2618] px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-amber-400 focus:outline-none font-mono"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={shedActionLoading}
                      className="w-full rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b38f20] py-2.5 px-4 text-xs font-bold text-[#051a10] hover:brightness-110 active:scale-98 transition-all cursor-pointer shadow-md"
                    >
                      {strings.saveShedDailyLogBtn}
                    </button>
                  </form>
                </div>
              </div>

              {/* Live Mudarabah Proportional Loss Distribution Preview */}
              <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/90 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Percent className="h-4 w-4 text-[#d4af37]" />
                    <h5 className="text-sm font-extrabold text-[#f3df88]">
                      {strings.shedProportionalPreviewTitle} — {selectedShed.id}
                    </h5>
                  </div>
                  <span className="text-[11px] font-mono text-[#f4efe6]/70">
                    {isUr ? 'کل شیڈ مرغیاں:' : 'Shed Total Hens:'} {previewShedHens.toLocaleString()} • {isUr ? 'ٹوٹے انڈے:' : 'Cracked:'} {previewCracked} (Rs. {(previewCracked * EGG_PRICE_PKR).toLocaleString()})
                  </span>
                </div>

                {shedInvestors.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#d4af37]/20 text-[10px] uppercase text-[#f3df88]/80">
                          <th className="py-2 pr-3">{isUr ? 'سرمایہ کار' : 'Investor'}</th>
                          <th className="py-2 px-2">{isUr ? 'شیڈ میں مرغیاں' : 'Hens in Shed'}</th>
                          <th className="py-2 px-2">{isUr ? 'معمول کی آمدن' : 'Gross Yield'}</th>
                          <th className="py-2 px-2">{isUr ? 'کریک نقصان کٹوتی' : 'Cracked Loss'}</th>
                          <th className="py-2 pl-2 text-right">{isUr ? 'خالص کریڈٹ' : 'Net Credit'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono">
                        {shedInvestors.map(({ user: inv, hensInShed }) => {
                          const effectiveTotal = Math.max(previewShedHens, hensInShed);
                          const calc = calculateProportionalFinancialLoss(
                            hensInShed,
                            0,
                            previewCracked,
                            effectiveTotal,
                            HEN_REPLACEMENT_PRICE_PKR
                          );
                          const mortCalc =
                            previewMortality > 0
                              ? calculateMortalityFinancialDeduction(
                                  hensInShed,
                                  effectiveTotal,
                                  previewMortality,
                                  inv.walletBalance,
                                  HEN_REPLACEMENT_PRICE_PKR
                                )
                              : null;
                          const lostEggsShare =
                            effectiveTotal > 0 && previewCracked > 0
                              ? Math.round(((hensInShed / effectiveTotal) * previewCracked) * 100) / 100
                              : 0;

                          return (
                            <tr key={inv.id} className="hover:bg-white/5">
                              <td className="py-2 pr-3 font-sans">
                                <span className="font-bold text-[#f4efe6] block">{inv.fullName}</span>
                                <span className="text-[10px] text-[#f4efe6]/50">{inv.phone}</span>
                              </td>
                              <td className="py-2 px-2 text-[#f3df88] font-bold">
                                {hensInShed.toLocaleString()} ({effectiveTotal > 0 ? Math.round((hensInShed / effectiveTotal) * 1000) / 10 : 0}%)
                              </td>
                              <td className="py-2 px-2 text-emerald-300">
                                Rs. {calc.normalIncome.toLocaleString()}
                              </td>
                              <td className="py-2 px-2 text-rose-300">
                                -{lostEggsShare} eggs (-Rs. {calc.userShareOfLoss.toLocaleString()})
                                {mortCalc && mortCalc.userProportionalLoss > 0 && (
                                  <span className="block text-[10px] text-rose-400">
                                    Mort: -Rs. {mortCalc.userProportionalLoss.toLocaleString()}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 pl-2 text-right font-black text-[#d4af37]">
                                Rs. {calc.finalWalletCredit.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#d4af37]/20 bg-[#0a2618]/60 p-3.5 text-xs text-[#f4efe6]/80 space-y-1.5">
                    <p className="font-bold text-[#f3df88]">
                      {isUr
                        ? `${selectedShed.id} میں فی الحال کوئی فعال سرمایہ کار تفویض نہیں ہے۔ مثالِ تناسب (مضاربہ اصول):`
                        : `No active investors currently assigned to ${selectedShed.id}. Proportional Mudarabah Formula:`}
                    </p>
                    <p className="text-[11px] font-mono text-[#f4efe6]/75">
                      {isUr
                        ? 'اصول: یومیہ فارم انٹری میں حقیقی آمدن مائنس حقیقی اخراجات سے خالص نفع 50/50 تقسیم ہوتا ہے اور ہر شیڈ میں ہر فعال مرغی کو یکساں فی مرغی حصہ ملتا ہے۔'
                        : 'Formula: Daily Farm Entry calculates Actual Revenue minus Actual Expenses, splits Net Profit 50/50, and distributes the 50% Investor Pool equally per active hen in that shed.'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* All 5 Sheds Independent Tracker Overview Table */}
            <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 shadow-xl space-y-3">
              <div className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-[#d4af37]" />
                <h4 className="text-sm sm:text-base font-extrabold text-[#f4efe6]">
                  {strings.shedOverviewTableTitle}
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#d4af37]/25 text-[10px] uppercase text-[#f3df88]/80">
                      <th className="py-2 pr-3">Shed</th>
                      <th className="py-2 px-2">{strings.shedCurrentHens}</th>
                      <th className="py-2 px-2">{strings.shedDailyEggsLabel}</th>
                      <th className="py-2 px-2">{strings.shedCrackedEggsLabel}</th>
                      <th className="py-2 px-2">{strings.shedNetFreshEggsLabel}</th>
                      <th className="py-2 px-2">{strings.shedMortalityTotal}</th>
                      <th className="py-2 pl-2 text-right">{strings.shedHealthStatus}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono">
                    {normalizedSheds.map((s) => {
                      const sCracked = getShedCrackedEggsCount(s);
                      const sDaily = s.dailyEggCollection ?? s.totalHens;
                      const sFresh = s.netFreshEggs ?? Math.max(0, sDaily - sCracked);
                      return (
                        <tr
                          key={s.id}
                          onClick={() => handleSelectShed(s.id)}
                          className={`cursor-pointer transition-colors ${
                            s.id === selectedShedId ? 'bg-[#d4af37]/15' : 'hover:bg-white/5'
                          }`}
                        >
                          <td className="py-2.5 pr-3 font-black text-[#f3df88]">{s.id}</td>
                          <td className="py-2.5 px-2 text-[#f4efe6]">{s.totalHens.toLocaleString()}</td>
                          <td className="py-2.5 px-2 text-[#f3df88]">{sDaily.toLocaleString()}</td>
                          <td className="py-2.5 px-2 text-amber-300">{sCracked.toLocaleString()}</td>
                          <td className="py-2.5 px-2 text-emerald-300 font-bold">{sFresh.toLocaleString()}</td>
                          <td className="py-2.5 px-2 text-rose-300">{(s.mortalityCount || 0).toLocaleString()}</td>
                          <td className="py-2.5 pl-2 text-right font-sans">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                s.hasSicknessAlert
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              }`}
                            >
                              {s.hasSicknessAlert ? (isUr ? 'الرت فعال' : 'Alert') : (isUr ? 'صحتمند' : 'Healthy')}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB: LIVE STATS INPUT & NATIONWIDE SHED-101..105 AGGREGATION */}
      {activeTab === 'stats' && (() => {
        const nationwideAgg = aggregateGlobalStatsFromSheds(normalizedSheds);
        const totalCap = nationwideAgg.totalCapacity || SHED_CAPACITY * 5;
        const totalHens = nationwideAgg.totalActiveHens || 0;
        const totalMort = nationwideAgg.totalMortality || 0;

        return (
          <div className="space-y-6">
            {/* Nationwide Aggregated Live Production Overview */}
            <div className="rounded-3xl border border-[#d4af37]/40 bg-[#0a2618]/95 p-5 sm:p-7 shadow-2xl backdrop-blur-md space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/20 pb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <Activity className="h-6 w-6 text-[#d4af37]" />
                    <h3 className="text-lg font-extrabold text-[#f4efe6]">
                      {strings.globalShedBreakdownTitle}
                    </h3>
                  </div>
                  <p className="text-xs text-[#f4efe6]/65 mt-1">
                    {isUr
                      ? `تمام 5 شیڈز (شیڈ 101 تا شیڈ 105 • کل گنجائش ${totalCap.toLocaleString()} مرغیاں) سے خودکار جمع شدہ پیداوار، ٹوٹے انڈے اور خالص تازہ انڈے۔`
                      : `Transparent farm-wide production aggregated automatically across Shed-101 to Shed-105 (${totalCap.toLocaleString()} total capacity).`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleSyncStatsFromSheds}
                  disabled={isSyncingStatsFromSheds}
                  className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-4 py-2.5 text-xs font-black text-[#051a10] hover:brightness-105 active:scale-95 transition-all cursor-pointer shadow-lg shadow-[#d4af37]/20 disabled:opacity-50 shrink-0"
                >
                  <RefreshCw className={`h-4 w-4 ${isSyncingStatsFromSheds ? 'animate-spin' : ''}`} />
                  <span>{strings.syncStatsFromShedsBtn}</span>
                </button>
              </div>

              {statsSyncMessage && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/70 p-3 text-xs text-emerald-200 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>{statsSyncMessage}</span>
                </div>
              )}

              {/* 5 Nationwide KPI Boxes */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-center">
                <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-[#f3df88]/80 block mb-1">
                    {strings.statActiveHens}
                  </span>
                  <span className="text-xl font-black text-[#f3df88] font-mono">
                    {totalHens.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-[#f4efe6]/50 block font-mono">
                    / {totalCap.toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-[#f4efe6]/70 block mb-1">
                    {strings.statTotalCollected}
                  </span>
                  <span className="text-xl font-black text-[#d4af37] font-mono">
                    {nationwideAgg.totalCollected.toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-amber-500/25 bg-[#051a10]/80 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-amber-300/80 block mb-1">
                    {strings.statCracked}
                  </span>
                  <span className="text-xl font-black text-amber-300 font-mono">
                    {nationwideAgg.cracked.toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-emerald-500/25 bg-[#051a10]/80 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-emerald-300/80 block mb-1">
                    {strings.statNetFresh}
                  </span>
                  <span className="text-xl font-black text-emerald-300 font-mono">
                    {nationwideAgg.netFresh.toLocaleString()}
                  </span>
                </div>

                <div className="rounded-2xl border border-rose-500/25 bg-[#051a10]/80 p-3.5">
                  <span className="text-[10px] uppercase font-bold text-rose-300/80 block mb-1">
                    {strings.statMortality}
                  </span>
                  <span className="text-xl font-black text-rose-400 font-mono">
                    {totalMort.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Per-Shed Breakdown Table (Shed-101 to Shed-105) */}
              <div className="overflow-x-auto rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#d4af37]/20 text-[10px] uppercase text-[#f3df88]/80">
                      <th className="py-2 pr-3">Shed</th>
                      <th className="py-2 px-2">{strings.shedCurrentHens}</th>
                      <th className="py-2 px-2">{strings.statTotalCollected}</th>
                      <th className="py-2 px-2">{strings.statCracked}</th>
                      <th className="py-2 px-2">{strings.statNetFresh}</th>
                      <th className="py-2 pl-2 text-right">{strings.statMortality}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono">
                    {normalizedSheds.map((s) => {
                      const sCracked = safeNumber(getShedCrackedEggsCount(s), 0);
                      const sEggs = Math.max(0, safeNumber(s?.dailyEggCollection, safeNumber(s?.totalHens, 0)));
                      const sFresh = Math.max(0, sEggs - sCracked);
                      return (
                        <tr key={s.id} className="hover:bg-white/5">
                          <td className="py-2 pr-3 font-black text-[#f3df88]">{s.id}</td>
                          <td className="py-2 px-2 text-[#f4efe6]">{safeMoney(s?.totalHens)}</td>
                          <td className="py-2 px-2 text-[#d4af37] font-bold">{safeMoney(sEggs)}</td>
                          <td className="py-2 px-2 text-amber-300">{safeMoney(sCracked)}</td>
                          <td className="py-2 px-2 text-emerald-300 font-bold">{safeMoney(sFresh)}</td>
                          <td className="py-2 pl-2 text-right text-rose-300">{safeMoney(s?.mortalityCount)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Manual Global Override Card */}
            <div className="rounded-3xl border border-[#d4af37]/40 bg-[#0a2618]/95 p-6 sm:p-7 shadow-2xl backdrop-blur-md max-w-xl mx-auto space-y-5">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-[#f4efe6]">
                  {isUr ? 'گلوبل فارم انڈے پروڈکشن کی دستی اپ ڈیٹ' : 'Manual Global Egg Production Override'}
                </h3>
                <p className="text-xs text-[#f4efe6]/60">
                  {isUr
                    ? 'ایڈمن کے درج کردہ اعدادوشمار تمام صارفین کے ڈیش بورڈ پر براہِ راست لائیو فارم گلوبل ڈیٹا کے طور پر ظاہر ہوں گے۔'
                    : 'Inputs here display live to all users on their dashboard as Nationwide Farm Global Stats.'}
                </p>
              </div>

              {statsSuccess && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/70 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span>{isUr ? 'اعدادوشمار کامیابی سے اپ ڈیٹ ہو گئے!' : 'Stats updated globally!'}</span>
                </div>
              )}

              <form onSubmit={handleUpdateStats} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                    {strings.statTotalCollected} (Eggs) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={totalCollectedInput}
                    onChange={(e) => setTotalCollectedInput(e.target.value)}
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 px-3.5 text-sm font-mono text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                    {strings.statCracked} (Eggs) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={crackedInput}
                    onChange={(e) => setCrackedInput(e.target.value)}
                    className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 px-3.5 text-sm font-mono text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                  />
                </div>

                <div className="rounded-2xl bg-[#051a10] p-4 border border-[#d4af37]/20 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#f4efe6]/80">{strings.statNetFresh}:</span>
                  <span className="text-xl font-black text-[#d4af37] font-mono">
                    {Math.max(0, (parseInt(totalCollectedInput, 10) || 0) - (parseInt(crackedInput, 10) || 0)).toLocaleString()} Eggs
                  </span>
                </div>

                <button
                  type="submit"
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] py-3 text-sm font-black text-[#051a10] hover:brightness-105 active:scale-98 transition-all cursor-pointer shadow-lg shadow-[#d4af37]/20"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{strings.updateStatsBtn}</span>
                </button>
              </form>
            </div>
          </div>
        );
      })()}
      </ViewErrorBoundary>

      {/* Requirement 4: Send Official Message Modal */}
      {messageModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-3xl border border-[#d4af37]/50 bg-gradient-to-b from-[#0e3320] to-[#071c11] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#d4af37]/20 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#d4af37]/20 text-[#f3df88] border border-[#d4af37]/30">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#f4efe6]">
                    {strings.adminMessageModalTitle}
                  </h3>
                  <p className="text-[11px] text-[#f3df88]/80">
                    {messageModalTarget === 'ALL'
                      ? isUr ? 'تمام رجسٹرڈ فارم ممبران کے لیے' : 'Broadcasting to ALL registered farm members'
                      : `${isUr ? 'برائے صارف:' : 'Target User:'} ${messageModalTarget.fullName} (${messageModalTarget.email})`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setMessageModalTarget(null)}
                className="rounded-xl p-1.5 text-[#f4efe6]/60 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSendCustomMessage} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#f3df88] mb-1">
                  {strings.messageSubjectLabel} *
                </label>
                <input
                  type="text"
                  required
                  placeholder={isUr ? 'مثلاً: فارم کی اہم پیش رفت و انتظامی نوٹس' : 'e.g. Important Farm Operations Notice'}
                  value={customMsgSubject}
                  onChange={(e) => setCustomMsgSubject(e.target.value)}
                  className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#f3df88] mb-1">
                  {strings.messageBodyLabel} *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder={isUr ? 'سرکاری نوٹس یا پیغام کی تفصیل یہاں درج کریں...' : 'Type official message content here. Will be delivered to user farm inbox with "From: Pak Hen Farm" header.'}
                  value={customMsgBody}
                  onChange={(e) => setCustomMsgBody(e.target.value)}
                  className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-[#d4af37] focus:outline-none resize-none"
                />
              </div>

              <div className="rounded-xl bg-[#051a10]/80 border border-[#d4af37]/20 p-3 text-xs text-[#f4efe6]/80 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#d4af37] shrink-0" />
                <span>
                  {isUr
                    ? 'یہ پیغام صارف کے فارم ان باکس میں سرکاری تصدیقی بیج "From: Pak Hen Farm" کے ساتھ ظاہر ہو گا۔'
                    : 'Recipient inbox displays header: "From: Pak Hen Farm" with official verified badge.'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setMessageModalTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-bold text-[#f4efe6]/70 hover:bg-white/5 transition-colors cursor-pointer"
                >
                  {isUr ? 'منسوخ کریں' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSendingCustomMsg}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-5 py-2.5 text-xs font-black text-[#051a10] hover:brightness-105 active:scale-95 transition-all cursor-pointer shadow-lg disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>{isSendingCustomMsg ? (isUr ? 'ارسال ہو رہا ہے...' : 'Sending...') : strings.sendOfficialNoticeBtn}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Order Modal (No window.prompt) */}
      {rejectOrderTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-3xl border border-rose-500/40 bg-gradient-to-b from-[#1a0a0f] to-[#0d0508] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-rose-500/20 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/30">
                  <XCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-rose-200">
                    {isUr ? 'آرڈر مسترد کریں' : 'Reject Hen Order'}
                  </h3>
                  <p className="text-xs text-rose-300/70 font-mono">
                    ID: {rejectOrderTarget.id.slice(0, 10)}... • {rejectOrderTarget.userName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRejectOrderTarget(null)}
                className="rounded-xl p-1.5 text-white/60 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-[#f4efe6]/80 leading-relaxed">
              {isUr
                ? 'کیا آپ واقعی اس آرڈر کو مسترد کرنا چاہتے ہیں؟ مسترد کرنے پر صارف کے کھاتے میں مرغیاں شامل نہیں ہوں گی۔'
                : 'Are you sure you want to reject this order? The order status will be marked as Rejected and no hens will be added to the user account.'}
            </p>

            <div>
              <label className="block text-xs font-bold text-rose-300 mb-1">
                {isUr ? 'مسترد کرنے کی وجہ / تفتیشی نوٹ:' : 'Reason for Rejection / Note:'}
              </label>
              <input
                type="text"
                value={actionReasonNote}
                onChange={(e) => setActionReasonNote(e.target.value)}
                placeholder="e.g. Invalid TxID or screenshot unreadable"
                className="w-full rounded-xl border border-rose-500/30 bg-black/50 px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-rose-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isProcessingAction || isOrderLocked(rejectOrderTarget.id)}
                onClick={() => setRejectOrderTarget(null)}
                className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-bold text-[#f4efe6]/70 hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUr ? 'منسوخ' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isProcessingAction || isOrderLocked(rejectOrderTarget.id)}
                onClick={handleConfirmRejectOrder}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 px-5 py-2.5 text-xs font-black text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-lg shadow-rose-900/40 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isProcessingAction || isOrderLocked(rejectOrderTarget.id) ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                <span>
                  {isProcessingAction || isOrderLocked(rejectOrderTarget.id)
                    ? isUr
                      ? 'عمل جاری ہے...'
                      : 'Rejecting...'
                    : isUr
                    ? 'تصدیق و مسترد'
                    : 'Confirm Reject'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject & Refund Withdrawal Modal (No window.prompt, atomic balance refund) */}
      {rejectWithdrawalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-3xl border border-amber-500/40 bg-gradient-to-b from-[#1c1204] to-[#0c0802] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-amber-500/20 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  <RotateCcw className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-amber-200">
                    {isUr ? 'رقم کی واپسی و مستردگی' : 'Reject & Refund Withdrawal'}
                  </h3>
                  <p className="text-xs text-amber-300/70 font-mono">
                    Rs. {safeMoney(rejectWithdrawalTarget?.amount)} • {rejectWithdrawalTarget?.userName || '—'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRejectWithdrawalTarget(null)}
                className="rounded-xl p-1.5 text-white/60 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-amber-950/40 border border-amber-500/30 p-3.5 text-xs text-amber-100/90 space-y-1">
              <p className="font-bold flex items-center gap-1.5 text-amber-300">
                <AlertCircle className="h-4 w-4" />
                <span>{isUr ? 'خودکار والیٹ ریفنڈ گارنٹی:' : 'Automatic Balance Refund:'}</span>
              </p>
              <p>
                {isUr
                  ? `مسترد کرنے پر Rs. ${safeMoney(rejectWithdrawalTarget?.amount)} فوراً صارف کے والیٹ میں واپس کریڈٹ کر دیے جائیں گے۔`
                  : `Rejecting this request will immediately credit Rs. ${safeMoney(rejectWithdrawalTarget?.amount)} back to ${rejectWithdrawalTarget?.userName || 'the user'}'s wallet balance.`}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-amber-300 mb-1">
                {isUr ? 'مسترد کرنے کی وجہ:' : 'Rejection Reason:'}
              </label>
              <input
                type="text"
                value={actionReasonNote}
                onChange={(e) => setActionReasonNote(e.target.value)}
                placeholder="e.g. Account name mismatch or phone number inactive"
                className="w-full rounded-xl border border-amber-500/30 bg-black/50 px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isProcessingAction || isWithdrawalLocked(rejectWithdrawalTarget.id)}
                onClick={() => setRejectWithdrawalTarget(null)}
                className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-bold text-[#f4efe6]/70 hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUr ? 'منسوخ' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isProcessingAction || isWithdrawalLocked(rejectWithdrawalTarget.id)}
                onClick={handleConfirmRejectWithdrawal}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 px-5 py-2.5 text-xs font-black text-[#0c0802] hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-lg shadow-amber-900/40 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isProcessingAction || isWithdrawalLocked(rejectWithdrawalTarget.id) ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                <span>
                  {isProcessingAction || isWithdrawalLocked(rejectWithdrawalTarget.id)
                    ? isUr
                      ? 'عمل جاری ہے...'
                      : 'Refunding...'
                    : isUr
                    ? 'مسترد اور ریفنڈ کریں'
                    : 'Confirm Reject & Refund'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mark Paid Withdrawal Modal (No window.prompt) */}
      {markPaidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-3xl border border-emerald-500/40 bg-gradient-to-b from-[#0a1e12] to-[#040e08] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-emerald-200">
                    {isUr ? 'ادائیگی مکمل قرار دیں' : 'Mark Withdrawal as Paid'}
                  </h3>
                  <p className="text-xs text-emerald-300/70 font-mono">
                    Rs. {safeMoney(markPaidTarget?.amount)} • {markPaidTarget?.userName || '—'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setMarkPaidTarget(null)}
                className="rounded-xl p-1.5 text-white/60 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-[#f4efe6]/80 leading-relaxed">
              {isUr
                ? `صارف کے اکاؤنٹ (${markPaidTarget?.easypaisaNumber || '—'}) پر رقم روانہ کر دی گئی ہے۔ کیا آپ اسٹیٹس "Paid" کرنا چاہتے ہیں؟`
                : `Confirm that Rs. ${safeMoney(markPaidTarget?.amount)} has been sent to ${markPaidTarget?.easypaisaTitle || '—'} (${markPaidTarget?.easypaisaNumber || '—'}).`}
            </p>

            <div>
              <label className="block text-xs font-bold text-emerald-300 mb-1">
                {isUr ? 'ادائیگی کی رسید / بینک ٹرانزیکشن نوٹ:' : 'Payout Transaction Reference / Note:'}
              </label>
              <input
                type="text"
                value={actionReasonNote}
                onChange={(e) => setActionReasonNote(e.target.value)}
                placeholder="e.g. Dispatched via Easypaisa TID 9928381923"
                className="w-full rounded-xl border border-emerald-500/30 bg-black/50 px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isProcessingAction || isWithdrawalLocked(markPaidTarget.id)}
                onClick={() => setMarkPaidTarget(null)}
                className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-bold text-[#f4efe6]/70 hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUr ? 'منسوخ' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isProcessingAction || isWithdrawalLocked(markPaidTarget.id)}
                onClick={handleConfirmMarkPaid}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-2.5 text-xs font-black text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-lg shadow-emerald-900/40 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isProcessingAction || isWithdrawalLocked(markPaidTarget.id) ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>
                  {isProcessingAction || isWithdrawalLocked(markPaidTarget.id)
                    ? isUr
                      ? 'محفوظ ہو رہا ہے...'
                      : 'Processing...'
                    : isUr
                    ? 'تصدیق و محفوظ'
                    : 'Confirm Paid'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Slip Zoom Modal */}
      {slipZoomUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-in fade-in duration-200 cursor-pointer"
          onClick={() => setSlipZoomUrl(null)}
        >
          <div
            className="relative max-w-3xl w-full max-h-[90vh] bg-[#0a2618] border border-[#d4af37]/50 rounded-3xl p-4 overflow-hidden flex flex-col items-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between pb-3 border-b border-[#d4af37]/20">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-5 w-5 text-[#d4af37]" />
                <span className="text-sm font-black text-[#f4efe6]">
                  {isUr ? 'صارف کی بھیجی گئی پیمنٹ سلپ' : 'Payment Slip / Transfer Proof'}
                </span>
              </div>
              <button
                onClick={() => setSlipZoomUrl(null)}
                className="rounded-xl p-1.5 text-[#f4efe6]/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <XCircle className="h-6 w-6" />
              </button>
            </div>
            <div className="w-full flex items-center justify-center p-2 overflow-auto max-h-[75vh]">
              <img
                src={slipZoomUrl}
                alt="Payment Slip Full View"
                className="max-h-[70vh] w-auto rounded-xl object-contain border border-[#d4af37]/30 shadow-lg"
              />
            </div>
            <div className="w-full text-center pt-2">
              <button
                onClick={() => setSlipZoomUrl(null)}
                className="rounded-xl bg-[#d4af37] px-5 py-2 text-xs font-black text-[#051a10] hover:brightness-105 cursor-pointer shadow-md"
              >
                {isUr ? 'بند کریں' : 'Close Preview'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
