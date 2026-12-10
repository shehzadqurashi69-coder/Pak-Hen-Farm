import React, { useState, useEffect } from 'react';
import { UserAccount, HenPackage, HenOrder, PaymentAccount, PaymentSettings } from '../types/farm';
import { PACKAGES, calculatePackagePrice, isUserLocked, filterActivePaymentMethods, validateOrderSubmissionPayload } from '../utils/farmRules';
import { compressPaymentSlip, uploadPaymentSlipForOrder, formatSlipSize } from '../utils/slipCompression';
import {
  apiCreateOrder,
  apiGetUserOrders,
  apiGetPaymentMethods,
  apiGetPaymentSettings,
  getFriendlyErrorMessage,
} from '../services/api';
import { PaymentLogo } from './PaymentLogos';
import { useActionLock, normalizeTrxId } from '../utils/actionLock';
import { t } from '../utils/translations';
import {
  Check,
  Copy,
  CheckCircle2,
  AlertCircle,
  Feather,
  ShieldCheck,
  ArrowRight,
  Clock,
  Minus,
  Plus,
  Scale,
  Sparkles,
  ArrowLeft,
  Upload,
  Image as ImageIcon,
  QrCode,
  ZoomIn,
  X,
  Trash2,
  Landmark,
  Smartphone,
  FileCheck,
  RefreshCw,
  Loader2,
} from 'lucide-react';

interface PackagesViewProps {
  user: UserAccount;
  onOrderPlaced: (order: HenOrder) => void;
  lang: 'en' | 'ur';
}

export const PackagesView: React.FC<PackagesViewProps> = ({ user, onOrderPlaced, lang }) => {
  const strings = t[lang];
  const isUr = lang === 'ur';

  // Checkout flow state
  const [checkoutStep, setCheckoutStep] = useState<'select' | 'payment'>('select');
  const [quantity, setQuantity] = useState<number>(1);
  const [isHalalAgreed, setIsHalalAgreed] = useState<boolean>(false);

  // Dynamic Payment Methods State (Admin Controlled)
  const [paymentMethods, setPaymentMethods] = useState<PaymentAccount[]>([]);
  const [selectedMethodId, setSelectedMethodId] = useState<string>('');

  // Payment slip upload & compression state
  const [proofSlipBase64, setProofSlipBase64] = useState<string>('');
  const [proofSlipFile, setProofSlipFile] = useState<File | null>(null);
  const [proofSlipMeta, setProofSlipMeta] = useState<{ originalBytes: number; compressedBytes: number } | null>(null);
  const [isCompressingSlip, setIsCompressingSlip] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  // Payment form state
  const [tid, setTid] = useState('');
  const [senderTitle, setSenderTitle] = useState(user.easypaisaTitle || '');
  const [senderNumber, setSenderNumber] = useState(user.easypaisaNumber || '');
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [userOrders, setUserOrders] = useState<HenOrder[]>([]);
  const { isSubmitting, runLocked: runSubmitOrderLocked } = useActionLock();
  const { isSubmitting: isContinuingToPayment, runLocked: runContinueLocked } = useActionLock();
  const [submitStage, setSubmitStage] = useState<'' | 'uploading_slip' | 'saving_order'>('');

  const userLocked = isUserLocked(user);

  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings | null>(null);
  const [isRefreshingOrders, setIsRefreshingOrders] = useState(false);

  // Calculate dynamic price based on selected quantity
  const calculatedTotal = calculatePackagePrice(quantity);

  const loadPackageViewData = async (forceRefresh: boolean = false) => {
    if (forceRefresh && isRefreshingOrders) return;
    if (forceRefresh) setIsRefreshingOrders(true);
    try {
      const [ordersRes, pmRes, settingsRes] = await Promise.allSettled([
        apiGetUserOrders(user.id, forceRefresh),
        apiGetPaymentMethods(forceRefresh),
        apiGetPaymentSettings(forceRefresh),
      ]);

      if (ordersRes.status === 'fulfilled') {
        setUserOrders(ordersRes.value);
      }
      if (pmRes.status === 'fulfilled') {
        const activeMethods = filterActivePaymentMethods(pmRes.value);
        setPaymentMethods(activeMethods);
        setSelectedMethodId((prev) => {
          if (activeMethods.length === 0) return '';
          if (prev && activeMethods.some((m) => m.id === prev)) return prev;
          return activeMethods[0].id;
        });
      }
      if (settingsRes.status === 'fulfilled') {
        setPaymentSettings(settingsRes.value);
      }

      const firstErr =
        ordersRes.status === 'rejected'
          ? ordersRes.reason
          : pmRes.status === 'rejected'
          ? pmRes.reason
          : settingsRes.status === 'rejected'
          ? settingsRes.reason
          : null;
      if (firstErr && forceRefresh) {
        setErrorMsg(getFriendlyErrorMessage(firstErr, lang));
      }
    } finally {
      if (forceRefresh) setIsRefreshingOrders(false);
    }
  };

  useEffect(() => {
    loadPackageViewData(false);
  }, [user.id]);

  const activeMethod = paymentMethods.find((m) => m.id === selectedMethodId) || paymentMethods[0] || null;

  const handleCopyAccount = (textToCopy: string) => {
    navigator.clipboard.writeText(textToCopy);
    setCopiedNumber(true);
    setTimeout(() => setCopiedNumber(false), 2500);
  };

  const handleQuickSelect = (q: number) => {
    setQuantity(q);
  };

  const handleIncrement = () => {
    setQuantity((prev) => prev + 1);
  };

  const handleDecrement = () => {
    setQuantity((prev) => (prev > 1 ? prev - 1 : 1));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file after error/remove always triggers onChange
    e.target.value = '';
    if (!file) return;

    setErrorMsg('');
    setIsCompressingSlip(true);

    try {
      const compressed = await compressPaymentSlip(file);
      setProofSlipFile(compressed.compressedFile);
      setProofSlipBase64(compressed.previewDataUrl);
      setProofSlipMeta({
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
      });
    } catch (err: any) {
      setProofSlipFile(null);
      setProofSlipBase64('');
      setProofSlipMeta(null);
      setErrorMsg(
        err?.message ||
          (isUr
            ? 'ادائیگی کی رسید کی تصویر درست نہیں ہے۔ براہ کرم PNG، JPG یا WebP اسکرین شاٹ منتخب کریں۔'
            : 'Invalid payment slip image. Please select a valid PNG, JPG, or WebP screenshot.')
      );
    } finally {
      setIsCompressingSlip(false);
    }
  };

  const handleRemoveProofSlip = () => {
    setProofSlipBase64('');
    setProofSlipFile(null);
    setProofSlipMeta(null);
  };

  const handleSubmitTid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCompressingSlip) return;

    await runSubmitOrderLocked(async () => {
      setErrorMsg('');
      setSuccessMsg('');

      if (userLocked) {
        setErrorMsg(strings.lockedBuyBtn.replace('{status}', user.status || 'suspended'));
        return;
      }

      if (!activeMethod || paymentMethods.length === 0) {
        setErrorMsg(
          isUr
            ? 'اس وقت کوئی فعال ادائیگی اکاؤنٹ دستیاب نہیں ہے۔ براہ کرم ایڈمن سے رابطہ کریں۔'
            : 'No active payment account is currently enabled. Please contact Admin before submitting a deposit.'
        );
        return;
      }

      const cleanTid = normalizeTrxId(tid);
      const cleanTitle = senderTitle.trim();
      const cleanNumber = senderNumber.trim();

      if (!cleanTid || cleanTid.length < 3) {
        setErrorMsg(
          isUr
            ? 'براہ کرم کم از کم 3 حروف یا ہندسوں پر مشتمل درست ٹرانزیکشن ہیش / TID درج کریں۔'
            : 'Please enter a valid Transaction ID (TxID) / Reference number (at least 3 characters).'
        );
        return;
      }

      // MANDATORY REQUIREMENT: Payment Slip / Screenshot upload
      if (!proofSlipBase64 || !proofSlipFile) {
        setErrorMsg(
          isUr
            ? 'براہ کرم ادائیگی کی رسید / اسکرین شاٹ لازمی اپ لوڈ کریں۔'
            : 'Mandatory: Please upload your payment slip / transfer screenshot before submitting.'
        );
        return;
      }

      try {
        setSubmitStage('uploading_slip');

        // Step 1: Upload compressed slip to server (/uploads/slips/...) with automatic size-capped fallback
        const uploadedSlip = await uploadPaymentSlipForOrder(proofSlipFile, proofSlipBase64);

        // Step 2: Validate final order payload before saving to Firestore (works for 1 hen, Rs. 4,000, Rs. 8,000, 100 hens, etc.)
        const validation = validateOrderSubmissionPayload({
          hensCount: quantity,
          amount: calculatedTotal,
          tid: cleanTid,
          proofSlipUrl: uploadedSlip.proofSlipUrl,
        });
        if (!validation.valid) {
          throw new Error(isUr ? (validation.errorUr || validation.error) : validation.error);
        }

        setSubmitStage('saving_order');
        const order = await apiCreateOrder(user, {
          packageId: `partner-flock-${quantity}-hens`,
          hensCount: quantity,
          amount: calculatedTotal,
          senderEasypaisaNumber: cleanNumber || user.phone || '',
          senderEasypaisaTitle: cleanTitle || user.fullName || '',
          tid: cleanTid,
          paymentMethodId: activeMethod.id,
          paymentMethodTitle: activeMethod.title,
          proofSlipUrl: uploadedSlip.proofSlipUrl,
          proofSlipSizeBytes: uploadedSlip.sizeBytes,
        });

        setUserOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
        setSuccessMsg(
          isUr
            ? `${strings.orderSubmittedSuccess} (${quantity} مرغیاں • Rs. ${calculatedTotal.toLocaleString()} • TID: ${cleanTid})`
            : `${strings.orderSubmittedSuccess} (${quantity} ${quantity === 1 ? 'Hen' : 'Hens'} • PKR ${calculatedTotal.toLocaleString()} • TID: ${cleanTid})`
        );
        onOrderPlaced(order);
        setTid('');
        setProofSlipBase64('');
        setProofSlipFile(null);
        setProofSlipMeta(null);
        setSenderTitle(user.easypaisaTitle || '');
        setSenderNumber(user.easypaisaNumber || '');
        setTimeout(() => {
          setCheckoutStep('select');
          setSuccessMsg('');
        }, 4000);
      } catch (err: any) {
        console.error('Order submission error:', err);
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      } finally {
        setSubmitStage('');
      }
    });
  };

  return (
    <div className="space-y-7 pb-10">
      {/* Title & Islamic Finance Header */}
      <div className="space-y-1 text-center sm:text-left">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#d4af37]/15 border border-[#d4af37]/40 px-3 py-1 text-xs font-bold text-[#f3df88] mb-1">
          <Scale className="h-3.5 w-3.5 text-[#d4af37]" />
          <span>
            {isUr
              ? '100٪ اسلامی فنانس شراکت داری (نفع و نقصان)'
              : '100% Islamic Finance Compliance (Profit & Loss Sharing)'}
          </span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-black text-[#d4af37] font-serif">
          {strings.howManyHensTitle}
        </h2>
        <p className="text-xs sm:text-sm text-[#f4efe6]/70">
          {strings.howManyHensSubtitle}
        </p>
      </div>

      {/* Main Flow: Quantity Selection OR Easypaisa Payment Screen */}
      {checkoutStep === 'select' ? (
        <div className="rounded-3xl border-2 border-[#d4af37] bg-gradient-to-b from-[#0d3420] via-[#0a2618] to-[#051a10] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="text-center space-y-1">
            <h3 className="text-xl sm:text-2xl font-black text-[#f3df88] font-serif">
              {strings.howManyHensTitle}
            </h3>
            <p className="text-xs text-[#f4efe6]/70">
              {isUr
                ? 'مرغیوں کی مطلوبہ تعداد منتخب کریں۔ ملک گیر فزیکل فارم میں حقیقی دیکھ بھال کی جائے گی۔'
                : 'Choose your desired flock size. Maintained physically across our verified poultry farm.'}
            </p>
          </div>

          {/* Large Quantity Selector with - and + in the center */}
          <div className="flex flex-col items-center justify-center p-6 rounded-3xl bg-[#051a10]/80 border border-[#d4af37]/35 shadow-inner">
            <div className="flex items-center justify-center gap-6 sm:gap-10">
              {/* Minus Button */}
              <button
                type="button"
                onClick={handleDecrement}
                disabled={quantity <= 1}
                aria-label="Decrease quantity"
                className={`flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border-2 text-2xl font-black transition-all ${
                  quantity <= 1
                    ? 'border-stone-700 bg-stone-900/50 text-stone-600 cursor-not-allowed opacity-40'
                    : 'border-[#d4af37] bg-gradient-to-br from-[#0d3420] to-[#051a10] text-[#f3df88] hover:bg-[#d4af37]/20 active:scale-95 cursor-pointer shadow-lg shadow-[#d4af37]/20'
                }`}
              >
                <Minus className="h-6 w-6 sm:h-7 sm:w-7 stroke-[3]" />
              </button>

              {/* Center Quantity Display (Supports direct numeric input for 1 to 100+ hens) */}
              <div className="flex flex-col items-center min-w-[140px] sm:min-w-[180px] text-center">
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={quantity}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    if (!Number.isNaN(parsed) && parsed >= 1) {
                      setQuantity(Math.min(5000, parsed));
                    } else if (e.target.value === '') {
                      setQuantity(1);
                    }
                  }}
                  aria-label={isUr ? 'مرغیوں کی تعداد' : 'Number of hens'}
                  className="w-28 sm:w-36 bg-transparent text-center text-5xl sm:text-6xl font-black text-[#d4af37] font-serif tracking-tight drop-shadow-md focus:outline-none focus:ring-2 focus:ring-[#d4af37]/50 rounded-xl"
                />
                <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#f4efe6]/80 mt-1">
                  {quantity === 1
                    ? strings.hensCount.replace('{count}', '')
                    : strings.hensCountPlural.replace('{count}', '')}
                </span>

                {/* Yield Description: Estimated Daily 1 Egg (Andazan) */}
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#d4af37]/20 border border-[#d4af37]/40 px-3 py-1 text-[11px] sm:text-xs font-semibold text-[#f3df88]">
                  <Sparkles className="h-3 w-3 text-[#d4af37]" />
                  <span>
                    {isUr
                      ? quantity === 1
                        ? 'اندازاً روزانہ 1 انڈا'
                        : `اندازاً روزانہ ${quantity} انڈے`
                      : quantity === 1
                      ? 'Estimated Daily 1 Egg (Andazan)'
                      : `Estimated Daily ${quantity} Eggs (Andazan)`}
                  </span>
                </div>
              </div>

              {/* Plus Button */}
              <button
                type="button"
                onClick={handleIncrement}
                aria-label="Increase quantity"
                className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border-2 border-[#d4af37] bg-gradient-to-br from-[#0d3420] to-[#051a10] text-2xl font-black text-[#f3df88] hover:bg-[#d4af37]/20 active:scale-95 cursor-pointer shadow-lg shadow-[#d4af37]/20 transition-all"
              >
                <Plus className="h-6 w-6 sm:h-7 sm:w-7 stroke-[3]" />
              </button>
            </div>

            {/* Transparent 50/50 Mudarabah performance disclosure */}
            <div className="mt-5 text-center text-xs text-[#f4efe6]/75">
              <span className="text-[#f3df88] font-bold">
                {isUr
                  ? '50/50 شرعی مضاربہ شراکت داری (حقیقی فارم کارکردگی)'
                  : '50/50 Shariah Mudarabah (Actual Farm Performance)'}
              </span>
              <span className="mx-2">•</span>
              <span>
                {isUr
                  ? 'کوئی مقررہ یا گارنٹی شدہ یومیہ منافع نہیں'
                  : 'Profit & Loss Shared on Actual Results — No Fixed Guaranteed Return'}
              </span>
            </div>
          </div>

          {/* 2x2 Grid of Quick-Select Buttons */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[#f3df88]/80">
              <span>{isUr ? 'فوری انتخاب (Quick Select):' : 'Quick Select Flock Size:'}</span>
              <span className="text-[11px] text-[#f4efe6]/60">
                {isUr
                  ? 'مسلسل شرعی مضاربہ دیکھ بھال (بغیر مقررہ میعاد)'
                  : 'Ongoing Shariah Mudarabah Care (No Fixed Expiry)'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { count: 1, labelEn: '1 Hen', labelUr: '1 مرغی', price: calculatePackagePrice(1) },
                { count: 3, labelEn: '3 Hens', labelUr: '3 مرغیاں', price: calculatePackagePrice(3) },
                { count: 5, labelEn: '5 Hens', labelUr: '5 مرغیاں', price: calculatePackagePrice(5) },
                { count: 10, labelEn: '10 Hens', labelUr: '10 مرغیاں', price: calculatePackagePrice(10) },
                { count: 25, labelEn: '25 Hens', labelUr: '25 مرغیاں', price: calculatePackagePrice(25) },
                { count: 100, labelEn: '100 Hens', labelUr: '100 مرغیاں', price: calculatePackagePrice(100) },
              ].map((item) => {
                const isActive = quantity === item.count;
                return (
                  <button
                    key={item.count}
                    type="button"
                    onClick={() => handleQuickSelect(item.count)}
                    className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      isActive
                        ? 'border-[#f3df88] bg-gradient-to-r from-[#d4af37] to-[#b38f20] text-[#051a10] ring-2 ring-[#f3df88] shadow-lg shadow-[#d4af37]/30 scale-[1.02]'
                        : 'border-[#d4af37]/30 bg-[#051a10]/60 text-[#f4efe6] hover:border-[#d4af37]/70 hover:bg-[#0a2618]'
                    }`}
                  >
                    <span className={`text-base font-black ${isActive ? 'text-[#051a10]' : 'text-[#f3df88]'}`}>
                      {isUr ? item.labelUr : item.labelEn}
                    </span>
                    <span className={`text-xs font-bold mt-0.5 ${isActive ? 'text-[#051a10]/90' : 'text-[#d4af37]'}`}>
                      PKR {item.price.toLocaleString()}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Professional Islamic Finance (Mudarabah) Terms & Conditions Area */}
          <div className="pt-2">
            <div className="rounded-2xl border-2 border-[#d4af37]/60 bg-gradient-to-b from-[#0a2c1b] via-[#051a10] to-[#04140c] p-4 sm:p-5 shadow-xl space-y-3.5 transition-all">
              {/* Highlighted Top Text Line in distinct Gold/Yellow color */}
              <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-[#f3df88] tracking-wide border-b border-[#d4af37]/25 pb-2.5">
                <Scale className="h-4 w-4 text-[#d4af37] shrink-0" />
                <span className={`font-serif drop-shadow-sm ${isUr ? 'text-sm font-bold' : 'italic'}`}>
                  "{strings.halalTopHighlight}"
                </span>
              </div>

              {/* Main Checkbox */}
              <label className="flex items-start gap-3 cursor-pointer select-none group">
                <input
                  type="checkbox"
                  required
                  checked={isHalalAgreed}
                  onChange={(e) => setIsHalalAgreed(e.target.checked)}
                  className="mt-1 h-5 w-5 rounded border-[#d4af37] bg-[#051a10] text-[#d4af37] focus:ring-[#d4af37] focus:ring-offset-0 cursor-pointer shrink-0 accent-[#d4af37]"
                />
                <span className={`text-xs sm:text-sm text-[#f4efe6] font-medium leading-relaxed group-hover:text-[#f3df88] transition-colors ${isUr ? 'font-serif text-right leading-loose' : ''}`}>
                  {strings.halalCheckboxLabel}
                </span>
              </label>
            </div>
          </div>

          {/* Bottom Button: Dynamic Total and Strict Validation */}
          <div>
            <button
              type="button"
              disabled={!isHalalAgreed || userLocked || isContinuingToPayment || isSubmitting}
              onClick={() => {
                if (!isHalalAgreed || userLocked) return;
                void runContinueLocked(async () => {
                  setErrorMsg('');
                  setSuccessMsg('');
                  setCheckoutStep('payment');
                });
              }}
              className={`w-full py-4 px-6 rounded-2xl text-sm sm:text-base font-black tracking-wide uppercase transition-all shadow-xl flex items-center justify-center gap-2 ${
                userLocked
                  ? 'bg-rose-950/60 border border-rose-500/50 text-rose-300/80 cursor-not-allowed opacity-60'
                  : isHalalAgreed && !isContinuingToPayment && !isSubmitting
                  ? 'bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] text-[#051a10] hover:brightness-105 active:scale-98 shadow-[#d4af37]/30 cursor-pointer'
                  : 'bg-stone-800 border border-stone-700 text-stone-500 cursor-not-allowed opacity-50 shadow-none'
              }`}
            >
              {isContinuingToPayment ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{isUr ? 'لوڈ ہو رہا ہے...' : 'Opening Payment...'}</span>
                </>
              ) : (
                <span>
                  {userLocked
                    ? strings.lockedBuyBtn.replace('{status}', user.status || 'suspended')
                    : `CONTINUE TO PAYMENT (PKR ${calculatedTotal.toLocaleString()}) ->`}
                </span>
              )}
            </button>
            {!isHalalAgreed && (
              <p className="text-[11px] text-center text-amber-300/70 mt-2">
                {isUr
                  ? 'براہ کرم آگے بڑھنے کے لیے نفع و نقصان کی شراکت داری کا چیک باکس نشان زد کریں۔'
                  : 'Please check the box above to accept Profit & Loss partnership terms.'}
              </p>
            )}
          </div>
        </div>
      ) : (
        /* Dynamic Payment Method & Checkout Screen */
        <div className="space-y-3 animate-in fade-in slide-in-from-bottom-2">
          {/* Requirement 2: Custom Admin Greeting on Payment Screen (Top-side banner outside details box) */}
          {(paymentSettings?.customGreeting || paymentSettings?.customGreetingUr) && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-[#d4af37]/50 bg-gradient-to-r from-[#0d3420] via-[#124229] to-[#0a2618] px-4 py-3 text-xs sm:text-sm font-bold text-[#f3df88] shadow-lg shadow-[#051a10]/50">
              <Sparkles className="h-4 w-4 text-[#d4af37] shrink-0" />
              <span className="leading-snug">
                {isUr
                  ? paymentSettings.customGreetingUr || paymentSettings.customGreeting
                  : paymentSettings.customGreeting || paymentSettings.customGreetingUr}
              </span>
            </div>
          )}

          <div className="rounded-3xl border-2 border-[#d4af37] bg-gradient-to-b from-[#0d3420] to-[#0a2618] p-6 sm:p-8 shadow-2xl space-y-6">
            {/* Header & Back Button */}
            <div className="flex items-center justify-between border-b border-[#d4af37]/30 pb-4">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-[#d4af37]/20 border border-[#d4af37]/40 px-3 py-0.5 text-[11px] font-black uppercase text-[#f3df88] mb-1">
                  <span>{activeMethod?.title || 'Payment Verification'}</span>
                </div>
              <h3 className="text-xl sm:text-2xl font-black text-[#d4af37] font-serif">
                {activeMethod?.title
                  ? isUr
                    ? `${activeMethod.titleUr || activeMethod.title} کے ذریعے ادائیگی`
                    : `Payment via ${activeMethod.title}`
                  : isUr
                  ? 'پیکج ادائیگی کی تصدیق'
                  : 'Package Payment Verification'}
              </h3>
              <p className="text-xs text-[#f4efe6]/80 mt-0.5">
                {quantity} {quantity === 1 ? 'Hen' : 'Hens'} — Total: <span className="font-bold text-[#f3df88]">PKR {calculatedTotal.toLocaleString()}</span>
              </p>
            </div>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setCheckoutStep('select')}
              className="flex items-center gap-1.5 text-xs text-[#f3df88] hover:text-white cursor-pointer px-3 py-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10]/80 transition-all hover:bg-[#d4af37]/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{isUr ? 'مرغیاں تبدیل کریں' : 'Change Quantity'}</span>
            </button>
          </div>

          {/* Dynamic Payment Method Tabs (Strictly Admin-Enabled Accounts) */}
          {paymentMethods.length > 0 && activeMethod ? (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#f3df88] uppercase tracking-wider">
                  {isUr ? 'طریقہ ادائیگی منتخب کریں:' : 'Select Payment Method:'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {paymentMethods.map((pm) => {
                    const isSelected = activeMethod.id === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => {
                          setSelectedMethodId(pm.id);
                          setErrorMsg('');
                        }}
                        className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#f3df88] bg-gradient-to-r from-[#d4af37] to-[#b38f20] text-[#051a10] shadow-md shadow-[#d4af37]/30 ring-2 ring-[#f3df88]'
                            : 'border-[#d4af37]/30 bg-[#051a10]/70 text-[#f4efe6] hover:border-[#d4af37]/70 hover:bg-[#0a2618]'
                        }`}
                      >
                        <PaymentLogo method={pm.type} size="sm" />
                        <span className="truncate">{isUr && pm.titleUr ? pm.titleUr : pm.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Payment Account Details Card (Strictly from Firestore active record) */}
              <div className="rounded-2xl border border-[#d4af37]/50 bg-[#051a10] p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#d4af37]/20 pb-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#d4af37]/90 block">
                      {isUr ? 'سرکاری فارم اکاؤنٹ' : 'Official Farm Payment Account'}
                    </span>
                    <h4 className="text-base font-bold text-[#f3df88]">
                      {isUr && activeMethod.titleUr ? activeMethod.titleUr : activeMethod.title}
                    </h4>
                    {activeMethod.bankName && (
                      <p className="text-xs text-[#f4efe6]/70">{activeMethod.bankName}</p>
                    )}
                  </div>

                  <div className="text-right sm:text-right">
                    <span className="text-[10px] uppercase text-[#f4efe6]/60 block">
                      {isUr ? 'مطلوبہ رقم' : 'Amount to Pay'}
                    </span>
                    <span className="text-lg font-black text-[#d4af37]">
                      PKR {calculatedTotal.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Account Details & Copy Box */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#0a2618] p-3.5 border border-[#d4af37]/30">
                  <div className="space-y-1 overflow-hidden">
                    <div className="text-[11px] text-[#f4efe6]/70">
                      <span className="text-[#f3df88] font-semibold">{isUr ? 'اکاؤنٹ کا عنوان:' : 'Account Title:'} </span>
                      <span className="font-bold text-[#f4efe6]">{activeMethod.accountTitle}</span>
                    </div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-[#f4efe6] select-all break-all">
                      <span className="text-[#f3df88]/80 text-xs font-sans mr-1">{isUr ? 'نمبر:' : 'Number / Address:'}</span>
                      {activeMethod.accountNumber}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopyAccount(activeMethod.accountNumber)}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-4 py-2.5 text-xs font-bold text-[#051a10] hover:brightness-105 transition-all cursor-pointer active:scale-95 shrink-0 shadow-md shadow-[#d4af37]/20"
                  >
                    {copiedNumber ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedNumber ? (isUr ? 'کاپی ہو گیا' : 'Copied!') : (isUr ? 'کاپی کریں' : 'Copy Number')}</span>
                  </button>
                </div>

                {/* Admin Uploaded QR Code Display (if present) */}
                {activeMethod.qrCodeUrl && (
                  <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl bg-[#0a2618]/70 border border-[#d4af37]/30 p-3.5">
                    <div
                      onClick={() => setZoomImageUrl(activeMethod.qrCodeUrl || null)}
                      className="relative group cursor-pointer shrink-0 rounded-xl overflow-hidden border-2 border-[#d4af37] p-1 bg-white shadow-md"
                    >
                      <img
                        src={activeMethod.qrCodeUrl}
                        alt="Payment QR Code"
                        className="h-28 w-28 object-contain"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                        <ZoomIn className="h-6 w-6" />
                      </div>
                    </div>
                    <div className="space-y-1 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f3df88]">
                        <QrCode className="h-4 w-4 text-[#d4af37]" />
                        <span>{isUr ? 'آفیشل کیو آر کوڈ (Scan & Pay)' : 'Official QR Code (Scan to Pay)'}</span>
                      </div>
                      <p className="text-[11px] text-[#f4efe6]/80 leading-relaxed">
                        {isUr
                          ? 'اپنے موبائل ایپ سے اس کیو آر کوڈ کو اسکین کریں اور درست رقم منتقل کریں۔ کلک کر کے بڑا دیکھیں۔'
                          : 'Scan this QR code from your banking/wallet app to pay instantly. Click image to zoom.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Instructions */}
                <div className="text-[11px] text-[#f4efe6]/70 leading-relaxed bg-[#0a2618]/60 p-2.5 rounded-xl border border-[#d4af37]/15">
                  {isUr
                    ? activeMethod.instructionsUr || `رقم (PKR ${calculatedTotal.toLocaleString()}) اوپر دیے گئے اکاؤنٹ پر منتقل کریں۔ ٹرانسفر مکمل ہونے کے بعد رسید / اسکرین شاٹ اپ لوڈ کریں اور TID درج کریں۔`
                    : activeMethod.instructions || `Transfer PKR ${calculatedTotal.toLocaleString()} to the account above. After payment, upload your receipt screenshot and enter your TID below.`}
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-amber-500/50 bg-amber-950/50 p-5 text-center space-y-2">
              <AlertCircle className="h-8 w-8 text-amber-400 mx-auto" />
              <h4 className="text-sm font-extrabold text-[#f3df88]">
                {isUr ? 'ادائیگی کا کوئی فعال اکاؤنٹ دستیاب نہیں ہے' : 'No Active Payment Accounts Currently Available'}
              </h4>
              <p className="text-xs text-[#f4efe6]/75 max-w-md mx-auto">
                {isUr
                  ? 'ایڈمن نے اس وقت تمام ڈپازٹ اکاؤنٹس عارضی طور پر بند کیے ہوئے ہیں۔ براہ کرم تھوڑی دیر بعد کوشش کریں یا ہیلپ لائن سے رابطہ کریں۔'
                  : 'Deposits are temporarily paused because no payment accounts are currently enabled by the Farm Administrator. Please check back shortly or contact Farm Support.'}
              </p>
            </div>
          )}

          {/* Error & Success notifications */}
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-rose-950/70 p-3 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/70 p-3.5 text-xs text-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400 mt-0.5" />
              <div>
                <p className="font-bold">{successMsg}</p>
                <p className="mt-1 text-[11px] text-emerald-300/80">
                  {isUr
                    ? 'آپ کا آرڈر اور ادائیگی کی رسید کامیابی کے ساتھ جمع ہو گئی ہے۔'
                    : 'Your order and payment slip have been submitted successfully.'}
                </p>
              </div>
            </div>
          )}

          {/* Submission Form: Payment Slip Upload + TxID + Sender Details */}
          <form onSubmit={handleSubmitTid} className="space-y-4">
            {/* MANDATORY PAYMENT SLIP UPLOAD FIELD */}
            <div className="rounded-2xl border-2 border-dashed border-[#d4af37]/50 bg-[#051a10]/80 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-bold text-[#f3df88]">
                  <Upload className="h-4 w-4 text-[#d4af37]" />
                  <span>{isUr ? 'ادائیگی کی رسید / اسکرین شاٹ اپ لوڈ کریں * (لازمی)' : 'Upload Payment Slip / Screenshot * (Mandatory)'}</span>
                </label>
                {proofSlipBase64 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                    <FileCheck className="h-3.5 w-3.5" />
                    <span>{isUr ? 'رسید منتخب شدہ' : 'Slip Attached'}</span>
                  </span>
                )}
              </div>

              {isCompressingSlip ? (
                <div className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border border-[#d4af37]/40 bg-[#0a2618]/80">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#d4af37] border-t-transparent" />
                  <span className="text-xs font-bold text-[#f3df88]">
                    {isUr ? 'رسید کی تصویر کو بہتر اور کمپریس کیا جا رہا ہے...' : 'Optimizing & compressing payment slip for instant delivery...'}
                  </span>
                </div>
              ) : !proofSlipBase64 ? (
                <div>
                  <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border border-[#d4af37]/30 bg-[#0a2618]/60 hover:bg-[#0a2618] cursor-pointer transition-all">
                    <ImageIcon className="h-8 w-8 text-[#d4af37]" />
                    <span className="text-xs font-semibold text-[#f4efe6]">
                      {isUr ? 'رسید کی تصویر منتخب کریں (PNG, JPG, WebP)' : 'Click to browse & select Payment Slip image'}
                    </span>
                    <span className="text-[10px] text-[#f4efe6]/55">
                      {isUr
                        ? 'زیادہ سے زیادہ 15MB (تیز اپ لوڈ کے لیے خودکار کمپریشن)'
                        : 'Up to 15MB supported (auto-compressed for reliable Admin delivery)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0a2618] border border-[#d4af37]/40">
                  <div
                    onClick={() => setZoomImageUrl(proofSlipBase64)}
                    className="flex items-center gap-3 cursor-pointer group"
                  >
                    <img
                      src={proofSlipBase64}
                      alt="Uploaded Slip"
                      className="h-14 w-14 object-cover rounded-lg border border-[#d4af37]/50"
                    />
                    <div>
                      <p className="text-xs font-bold text-[#f3df88] group-hover:underline flex items-center gap-1">
                        <span>{isUr ? 'رسید منسلک ہے (دیکھنے کے لیے کلک کریں)' : 'Payment Slip Attached (Click to preview)'}</span>
                        <ZoomIn className="h-3.5 w-3.5 text-[#d4af37]" />
                      </p>
                      <p className="text-[10px] text-emerald-400">
                        {proofSlipMeta
                          ? isUr
                            ? `کمپریسڈ: ${formatSlipSize(proofSlipMeta.originalBytes)} → ${formatSlipSize(proofSlipMeta.compressedBytes)} • ایڈمن تصدیق کے لیے تیار`
                            : `Optimized: ${formatSlipSize(proofSlipMeta.originalBytes)} → ${formatSlipSize(proofSlipMeta.compressedBytes)} • Ready for admin review`
                          : isUr
                          ? 'ایڈمن تصدیق کے لیے تیار'
                          : 'Ready for admin review'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleRemoveProofSlip}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 text-rose-300 hover:bg-rose-900/60 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{isUr ? 'تبدیل کریں' : 'Remove'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Transaction ID Input */}
            <div>
              <label className="block text-xs font-bold text-[#f3df88] mb-1">
                {isUr ? 'ٹرانزیکشن ہیش / TID / حوالہ نمبر *' : 'Transaction ID (TxID) / Ref Number *'}
              </label>
              <input
                type="text"
                required
                value={tid}
                onChange={(e) => setTid(e.target.value)}
                placeholder={isUr ? 'مثال کے طور پر: 8293847291 یا ٹرانزیکشن ہیش' : 'e.g., 8293847291 or Blockchain Hash'}
                className="w-full rounded-xl border border-[#d4af37]/40 bg-[#051a10] py-3 px-4 font-mono text-xs sm:text-sm text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none focus:ring-1 focus:ring-[#d4af37]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                  {isUr ? 'ارسال کنندہ کا نام / عنوان' : 'Sender Name / Account Title'}
                </label>
                <input
                  type="text"
                  value={senderTitle}
                  onChange={(e) => setSenderTitle(e.target.value)}
                  placeholder={isUr ? 'آپ کا اکاؤنٹ کا نام' : 'Your Account / Wallet Title'}
                  className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 px-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#f3df88] mb-1">
                  {isUr ? 'ارسال کنندہ کا موبائل / والٹ نمبر' : 'Sender Mobile / Wallet Number'}
                </label>
                <input
                  type="text"
                  value={senderNumber}
                  onChange={(e) => setSenderNumber(e.target.value)}
                  placeholder={isUr ? '0300... یا والٹ ایڈریس' : '0300... or Wallet address'}
                  className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] py-2.5 px-3 text-xs text-[#f4efe6] placeholder-[#f4efe6]/30 focus:border-[#d4af37] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isCompressingSlip || paymentMethods.length === 0 || !activeMethod}
              className={`w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] py-3.5 text-sm font-black text-[#051a10] shadow-xl shadow-[#d4af37]/30 transition-all ${
                isSubmitting || isCompressingSlip || paymentMethods.length === 0 || !activeMethod
                  ? 'opacity-50 cursor-not-allowed scale-98'
                  : 'hover:brightness-105 active:scale-98 cursor-pointer'
              }`}
            >
              {isSubmitting ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#051a10] border-t-transparent" />
                  <span>
                    {submitStage === 'uploading_slip'
                      ? isUr
                        ? 'ادائیگی کی رسید اپ لوڈ ہو رہی ہے...'
                        : 'Uploading Payment Slip...'
                      : isUr
                      ? 'آرڈر محفوظ کیا جا رہا ہے...'
                      : 'Saving Order to Admin Panel...'}
                  </span>
                </>
              ) : (
                <>
                  <span>{isUr ? 'ادائیگی کی رسید اور TID جمع کروائیں' : 'Submit Payment Slip & Order'}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
      )}

      {/* Fullscreen Image Preview Modal (for QR Code or Uploaded Slip) */}
      {zoomImageUrl && (
        <div
          onClick={() => setZoomImageUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full rounded-2xl bg-[#0a2618] border-2 border-[#d4af37] p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#d4af37]/30 pb-2">
              <span className="text-xs font-bold text-[#f3df88]">
                {isUr ? 'تصویر کا معائنہ' : 'Full Image View'}
              </span>
              <button
                type="button"
                onClick={() => setZoomImageUrl(null)}
                className="rounded-lg p-1 text-[#f3df88] hover:bg-[#d4af37]/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex items-center justify-center bg-black/40 rounded-xl p-2 max-h-[70vh] overflow-auto">
              <img
                src={zoomImageUrl}
                alt="Enlarged Preview"
                className="max-h-[65vh] w-auto object-contain rounded-lg shadow-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Package Reference Overview Cards */}
      <div className="space-y-3 pt-4">
        <h3 className="text-lg font-bold text-[#f4efe6]">
          {isUr ? 'مقبول پارٹنرشپ پیکجز کا جائزہ' : 'Flock Partnership Tiers Overview'}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {PACKAGES.map((pkg) => {
            const isSelected = quantity === pkg.hens;
            return (
              <div
                key={pkg.id}
                className={`relative flex flex-col justify-between rounded-3xl border p-5 backdrop-blur-md shadow-xl transition-all ${
                  isSelected
                    ? 'border-[#f3df88] bg-gradient-to-b from-[#0f3a24] to-[#0a2618] ring-2 ring-[#d4af37]'
                    : 'border-[#d4af37]/30 bg-[#0a2618]/90 hover:border-[#d4af37]/60'
                }`}
              >
                {/* Badge */}
                {pkg.badgeEn && (
                  <div className="absolute -top-3 right-5 rounded-full bg-gradient-to-r from-[#d4af37] to-[#b38f20] px-3 py-0.5 text-[11px] font-extrabold uppercase text-[#051a10] shadow-md shadow-[#d4af37]/20">
                    {isUr ? pkg.badgeUr : pkg.badgeEn}
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/30 text-[#f3df88]">
                      <Feather className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-base font-bold text-[#f4efe6]">
                        {isUr ? pkg.titleUr : pkg.titleEn}
                      </h4>
                      <span className="text-xs font-semibold text-[#f3df88]">
                        {pkg.hens} {pkg.hens === 1 ? 'Hen' : 'Hens'}
                      </span>
                    </div>
                  </div>

                  {/* Price display */}
                  <div className="rounded-xl bg-[#051a10]/70 p-3 border border-[#d4af37]/20">
                    <div className="text-xl sm:text-2xl font-extrabold text-[#d4af37]">
                      Rs. {pkg.price.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-[#f4efe6]/60 mt-0.5">
                      {isUr
                        ? 'مسلسل 50/50 شرعی مضاربہ شراکت داری'
                        : 'Ongoing 50/50 Shariah Mudarabah partnership'}
                    </div>
                  </div>

                  {/* Perks list with Estimated Daily 1 Egg (Andazan) */}
                  <ul className="space-y-1.5 text-xs text-[#f4efe6]/85">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#d4af37] shrink-0" />
                      <span>
                        {isUr
                          ? pkg.dailyEggs === 1
                            ? 'اندازاً روزانہ 1 انڈا'
                            : `اندازاً روزانہ ${pkg.dailyEggs} انڈے`
                          : pkg.dailyEggs === 1
                          ? 'Estimated Daily 1 Egg (Andazan)'
                          : `Estimated Daily ${pkg.dailyEggs} Eggs (Andazan)`}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#d4af37] shrink-0" />
                      <span>{strings.validityNotice}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#d4af37] shrink-0" />
                      <span>
                        {isUr
                          ? `تخمینی یومیہ آمدن: Rs. ${pkg.dailyEggs * 30}`
                          : `Est. Daily Income: Rs. ${pkg.dailyEggs * 30}`}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span>{isUr ? 'حقیقی فزیکل فارم میں خصوصی دیکھ بھال' : 'Physical flock care across farm sheds'}</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setQuantity(pkg.hens);
                    setCheckoutStep('select');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`mt-4 w-full rounded-xl py-2.5 text-xs font-extrabold transition-all cursor-pointer shadow-md ${
                    isSelected
                      ? 'bg-[#f3df88] text-[#051a10] ring-1 ring-white/50'
                      : 'bg-gradient-to-r from-[#d4af37] to-[#b38f20] text-[#051a10] hover:brightness-105 active:scale-98'
                  }`}
                >
                  {isSelected
                    ? isUr
                      ? 'منتخب شدہ'
                      : 'Selected in Quantity'
                    : isUr
                    ? `یہ منتخب کریں (${pkg.hens} مرغیاں)`
                    : `Select (${pkg.hens} ${pkg.hens === 1 ? 'Hen' : 'Hens'})`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Buy Hen & Order History Section (Scroll down to view orders) */}
      <div className="mt-8 rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#d4af37]/20">
          <div className="flex items-center gap-2">
            <span className="text-lg">⏳</span>
            <h3 className="text-base sm:text-lg font-black text-[#d4af37]">
              {isUr ? 'آپ کے جمع شدہ پارٹنرشپ آرڈرز' : 'Your Submitted Package Orders'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#051a10] border border-[#d4af37]/30 px-3 py-1 text-xs font-bold text-[#f3df88]">
              {userOrders.length} {isUr ? 'آرڈرز' : 'Orders'}
            </span>
            <button
              type="button"
              onClick={() => loadPackageViewData(true)}
              disabled={isRefreshingOrders}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshingOrders ? 'animate-spin' : ''}`} />
              <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {userOrders.length > 0 ? (
          <div className="space-y-3" id="userOrdersList">
            {userOrders.map((ord) => {
              const isApproved = ord.status === 'approved';
              const isRejected = ord.status === 'rejected';
              const statusColor = isApproved ? '#28a745' : isRejected ? '#dc3545' : '#d4af37';
              const statusText = isApproved
                ? (isUr ? 'منظور شدہ اور فعال' : 'Approved & Active')
                : isRejected
                ? (isUr ? 'مسترد شدہ' : 'Rejected')
                : (isUr ? 'زیرِ تصدیق' : 'Pending Verification');

              return (
                <div
                  key={ord.id}
                  className="rounded-xl border border-[#1e4d32] bg-[#112a1d] p-4 text-xs sm:text-sm shadow-md transition-all hover:border-[#d4af37]/40"
                  style={{ borderLeft: `4px solid ${statusColor}` }}
                >
                  <div className="flex items-center justify-between font-bold text-[#f4efe6]">
                    <span className="text-sm font-black text-[#f3df88]">
                      {ord.hensCount} {isUr ? 'مرغیاں' : 'Hens'} (Rs. {ord.amount.toLocaleString()})
                    </span>
                    <span
                      className="font-black text-xs uppercase px-2 py-0.5 rounded-full"
                      style={{
                        color: statusColor,
                        backgroundColor: isApproved ? 'rgba(40,167,69,0.15)' : isRejected ? 'rgba(220,53,69,0.15)' : 'rgba(212,175,55,0.15)',
                        border: `1px solid ${statusColor}40`,
                      }}
                    >
                      {statusText}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] sm:text-xs text-[#b0b0b0] mt-2 pt-2 border-t border-[#1e4d32]/60">
                    <span className="font-mono">
                      TID: {ord.tid}
                    </span>
                    <span>
                      {new Date(ord.submittedAt).toLocaleString(isUr ? 'ur-PK' : 'en-US', {
                        month: 'numeric',
                        day: 'numeric',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: 'numeric',
                        hour12: true,
                      })}
                    </span>
                  </div>

                  {ord.adminNote && (
                    <div className="mt-2 text-[11px] text-[#f4efe6]/60 bg-[#051a10]/60 p-2 rounded-lg">
                      <span className="text-[#d4af37] font-semibold">{isUr ? 'ایڈمن کا نوٹ: ' : 'Admin Note: '}</span>
                      {ord.adminNote}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[#d4af37]/30 bg-[#051a10]/50 p-6 text-center text-xs text-[#b0b0b0]">
            <p className="font-semibold">
              {isUr
                ? 'فی الحال کوئی پیکج آرڈر جمع نہیں کروایا گیا۔ نیا فلاک پیکج خریدنے پر آپ کے تمام آرڈرز یہاں ظاہر ہوں گے۔'
                : 'No package orders submitted yet. When you buy a flock package, your pending, approved, and active orders will appear here automatically.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
