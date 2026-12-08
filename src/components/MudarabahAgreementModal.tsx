import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { UserAccount } from '../types/farm';
import {
  MUDARABAH_AGREEMENT_VERSION,
  hasAcceptedCurrentMudarabahAgreement,
} from '../utils/mudarabahRules';
import { apiAcceptMudarabahAgreement, getFriendlyErrorMessage } from '../services/api';
import { useActionLock } from '../utils/actionLock';
import {
  Scale,
  ShieldCheck,
  CheckCircle2,
  X,
  AlertTriangle,
  Users,
  PieChart,
  CalendarClock,
  FileCheck2,
  ShieldAlert,
  Loader2,
  Languages,
} from 'lucide-react';

interface MudarabahAgreementContentProps {
  user?: UserAccount | null;
  lang: 'en' | 'ur';
  onAccepted?: (updatedUser: UserAccount) => void;
  compact?: boolean;
}

const AGREEMENT_CLAUSES = [
  {
    id: 'roles',
    icon: Users,
    titleEn: '1. Partnership Roles: Pak Hen Farm (Mudarib) & Investor (Rab-ul-Maal)',
    titleUr: '1. شراکت داری کے کردار: پاک ہین فارم (مضارب) اور سرمایہ کار (رب المال)',
    bodyEn:
      'Under Islamic Shariah Mudarabah, the Investor (Rab-ul-Maal) contributes verified capital to fund physical poultry flock operations, while Pak Hen Farm (Mudarib) provides physical sheds, flock husbandry, feeding, veterinary care, sales, and day-to-day farm management.',
    bodyUr:
      'اسلامی شرعی مضاربہ کے تحت سرمایہ کار (رب المال) فزیکل پولٹری فارم کے لیے سرمایہ فراہم کرتا ہے، جبکہ پاک ہین فارم (مضارب) فزیکل شیڈز، مرغیوں کی دیکھ بھال، خوراک، ویکسینیشن، فروخت اور روزمرہ انتظامات انجام دیتا ہے۔',
  },
  {
    id: 'profit_split',
    icon: PieChart,
    titleEn: '2. 50/50 Net Profit Sharing (Actual Farm Revenue Minus Real Expenses)',
    titleUr: '2. 50/50 خالص منافع کی تقسیم (حقیقی آمدن منفی حقیقی اخراجات)',
    bodyEn:
      'Net Profit or Loss is computed strictly from actual farm revenue (eggs sold at actual market prices plus other farm income) minus actual farm operational expenses (feed, medicine/vaccines, staff salaries, utilities/other costs, and natural mortality adjustments). When Net Profit > 0, it is shared 50% to Pak Hen Farm (Mudarib) and 50% to the Investor Pool.',
    bodyUr:
      'خالص نفع یا نقصان کا حساب حقیقی فارم آمدن (مارکیٹ قیمت پر فروخت شدہ انڈے اور دیگر فارم آمدن) میں سے حقیقی اخراجات (خوراک/فیڈ، ادویات/ویکسین، عملے کی تنخواہیں، دیگر آپریشنل اخراجات اور قدرتی اموات) منہا کر کے لگایا جاتا ہے۔ خالص منافع ہونے پر 50% پاک ہین فارم (مضارب) اور 50% انویسٹر پول میں تقسیم ہوتا ہے۔',
  },
  {
    id: 'weightage',
    icon: Scale,
    titleEn: '3. Proportional Capital & Active Duration Weightage',
    titleUr: '3. سرمائے اور فعال مدت کے تناسب سے تقسیم (Capital × Active Days)',
    bodyEn:
      'The 50% Investor Pool share is distributed proportionally among active investors according to each investor’s active capital and active participation duration (Capital × Active Days), calculated strictly from package purchase/activation timestamp — never retroactively from account registration date.',
    bodyUr:
      '50% انویسٹر پول تمام فعال سرمایہ کاروں میں ان کے فعال سرمائے اور فعال مدت (سرمایہ × فعال دن) کے تناسب سے تقسیم ہوتا ہے۔ مدت کا شمار صرف پیکج کی خریداری/ایکٹیویشن کی تاریخ سے ہوتا ہے، اکاؤنٹ بنانے کی پرانی تاریخ سے ہرگز نہیں۔',
  },
  {
    id: 'loss_order',
    icon: AlertTriangle,
    titleEn: '4. Shariah Loss Absorption Order (Reserve First, Then Investor Capital)',
    titleUr: '4. نقصان برداشت کرنے کی شرعی ترتیب (پہلے ریزرو، پھر سرمایہ)',
    bodyEn:
      'In the event of a normal business Net Loss (< 0), the loss is first absorbed by any available Undistributed Profit Reserve. If the loss exceeds the reserve, the remaining net loss is deducted proportionally from investors’ active capital. Pak Hen Farm receives Rs. 0 profit and Rs. 0 management fee during a normal business loss.',
    bodyUr:
      'عام کاروباری نقصان (خالص نقصان) کی صورت میں پہلے دستیاب غیر تقسیم شدہ پرافٹ ریزرو (Undistributed Profit Reserve) سے نقصان پورا کیا جائے گا۔ اگر نقصان ریزرو سے زیادہ ہو تو باقی ماندہ نقصان سرمایہ کاروں کے فعال سرمائے سے متناسب طور پر منہا ہوگا۔ عام نقصان میں مضارب (پاک ہین فارم) کو کوئی منافع یا مینجمنٹ فیس نہیں ملتی۔',
  },
  {
    id: 'exit_notice',
    icon: CalendarClock,
    titleEn: '5. Profit Withdrawals & 2-Month (60-Day) Capital Exit Notice',
    titleUr: '5. منافع نکلوائی اور سرمایہ واپسی کے لیے 2 ماہ (60 دن) کا نوٹس',
    bodyEn:
      'Verified available profits may be withdrawn to the investor’s single bound personal Bank/Easypaisa/JazzCash/SadaPay/UPaisa account (One User = One Personal Account). Principal/capital exit requests require a 2-month (60-day) advance notice period so live flock operations remain uninterrupted; during the notice period, the capital remains subject to actual farm profit or loss until final settlement.',
    bodyUr:
      'تصدیق شدہ دستیاب منافع صارف کے اپنے واحد رجسٹرڈ ذاتی بینک یا موبائل والٹ اکاؤنٹ (ایک صارف = ایک ذاتی اکاؤنٹ) میں نکلوایا جا سکتا ہے۔ اصل سرمایہ (پرنسپل) واپس لینے کے لیے 2 ماہ (60 دن) کا پیشگی نوٹس لازمی ہے، اور تکمیل تک سرمایہ حقیقی فارم نفع و نقصان میں شامل رہے گا۔',
  },
  {
    id: 'no_guarantee',
    icon: ShieldCheck,
    titleEn: '6. No Guaranteed Fixed Profit or Capital Guarantee',
    titleUr: '6. کسی مقررہ منافع یا اصل سرمائے کی گارنٹی نہیں',
    bodyEn:
      'Pak Hen Farm strictly does NOT promise or guarantee any fixed daily return (no fixed Rs. 30/egg rate or fixed monthly percentage) and does not guarantee protection against genuine market or agricultural business losses. All distributions depend solely on verified physical farm output, egg market prices, and actual expenses.',
    bodyUr:
      'پاک ہین فارم کسی مقررہ یا گارنٹی شدہ یومیہ منافع (مثلاً فکس 30 روپے فی انڈا) یا اصل سرمائے کی غیر مشروط گارنٹی کا وعدہ نہیں کرتا۔ تمام ادائیگیاں صرف فارم کی حقیقی پیداوار، مارکیٹ ریٹ اور حقیقی اخراجات پر منحصر ہیں۔',
  },
  {
    id: 'negligence',
    icon: ShieldAlert,
    titleEn: '7. Negligence, Misconduct & Breach of Trust Accountability',
    titleUr: '7. غفلت، بددیانتی یا معاہدہ خلاف ورزی کی ذمہ داری',
    bodyEn:
      'If a loss is caused by documented negligence, fraud, misconduct, or breach of Mudarabah terms by Pak Hen Farm (Mudarib), the Mudarib bears full financial liability for that loss and investors’ active capital and profit reserve remain fully protected.',
    bodyUr:
      'اگر کوئی نقصان پاک ہین فارم (مضارب) کی ثابت شدہ غفلت، بددیانتی یا معاہدے کی خلاف ورزی کی وجہ سے ہو تو اس نقصان کی مکمل ذمہ داری مضارب پر عائد ہوگی اور سرمایہ کاروں کا سرمایہ اور پرافٹ ریزرو محفوظ رہے گا۔',
  },
];

export const MudarabahAgreementContent: React.FC<MudarabahAgreementContentProps> = ({
  user,
  lang,
  onAccepted,
  compact = false,
}) => {
  const [docLang, setDocLang] = useState<'en' | 'ur'>(lang);
  const [agreedCheckbox, setAgreedCheckbox] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [acceptSuccess, setAcceptSuccess] = useState(false);
  const { isSubmitting: isAccepting, runLocked: runAcceptLocked } = useActionLock();

  useEffect(() => {
    setDocLang(lang);
  }, [lang]);

  const isUr = docLang === 'ur';
  const alreadyAccepted = hasAcceptedCurrentMudarabahAgreement(user);

  const handleAccept = async () => {
    if (!user || !agreedCheckbox || alreadyAccepted) return;
    setAcceptError(null);
    await runAcceptLocked(async () => {
      try {
        const updatedUser = await apiAcceptMudarabahAgreement(
          user,
          MUDARABAH_AGREEMENT_VERSION
        );
        setAcceptSuccess(true);
        if (onAccepted) onAccepted(updatedUser);
      } catch (err: any) {
        setAcceptError(getFriendlyErrorMessage(err, docLang));
      }
    });
  };

  return (
    <div dir={isUr ? 'rtl' : 'ltr'} className="space-y-4 text-[#f4efe6]">
      {/* Agreement Header Bar with Language Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/85 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-lg shadow-[#d4af37]/25">
            <Scale className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-black text-[#f3df88] font-serif">
                {isUr
                  ? 'پاک ہین فارم — 50/50 شرعی مضاربہ معاہدہ'
                  : 'Pak Hen Farm — 50/50 Shariah Mudarabah Agreement'}
              </h3>
              <span className="rounded-md border border-[#d4af37]/40 bg-[#d4af37]/15 px-2 py-0.5 text-[10px] font-mono font-bold text-[#f3df88]">
                {MUDARABAH_AGREEMENT_VERSION}
              </span>
            </div>
            <p className="text-xs text-[#f4efe6]/70 mt-0.5">
              {isUr
                ? 'شفاف نفع و نقصان شراکت داری • کوئی مقررہ یا گارنٹی شدہ منافع نہیں'
                : 'Transparent Actual-Performance Profit & Loss Sharing • No Fixed Return Guarantee'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDocLang((prev) => (prev === 'en' ? 'ur' : 'en'))}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/45 bg-[#0a2618] px-3 py-1.5 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] hover:bg-[#0f3422] transition-all cursor-pointer"
        >
          <Languages className="h-3.5 w-3.5 text-[#d4af37]" />
          <span>{isUr ? 'Read in English' : 'اردو میں پڑھیں'}</span>
        </button>
      </div>

      {/* 7 Mandatory Clauses */}
      <div className={`space-y-3 ${compact ? '' : 'max-h-[38vh] overflow-y-auto pr-1'}`}>
        {AGREEMENT_CLAUSES.map((clause) => {
          const Icon = clause.icon;
          return (
            <div
              key={clause.id}
              className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2 text-[#f3df88]">
                <Icon className="h-4 w-4 shrink-0 text-[#d4af37]" />
                <h4 className="text-xs sm:text-sm font-extrabold">
                  {isUr ? clause.titleUr : clause.titleEn}
                </h4>
              </div>
              <p className="text-xs text-[#f4efe6]/80 leading-relaxed">
                {isUr ? clause.bodyUr : clause.bodyEn}
              </p>
            </div>
          );
        })}
      </div>

      {/* Acceptance Controls (Shown when an investor user is signed in) */}
      {user && user.role === 'user' && (
        <div className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/90 p-4 space-y-3">
          {acceptError && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-950/75 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{acceptError}</span>
            </div>
          )}

          {alreadyAccepted || acceptSuccess ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/45 bg-emerald-950/55 px-4 py-3 text-emerald-200">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs sm:text-sm font-black text-emerald-300">
                    {isUr
                      ? 'آپ نے 50/50 شرعی مضاربہ معاہدہ قبول کر لیا ہے ✓'
                      : 'You have accepted the 50/50 Shariah Mudarabah Agreement ✓'}
                  </p>
                  <p className="text-[11px] text-emerald-200/75 font-mono">
                    {isUr ? 'ورژن:' : 'Version:'}{' '}
                    {user.mudarabahAgreementVersion || MUDARABAH_AGREEMENT_VERSION}
                    {user.mudarabahAgreementAcceptedAt && (
                      <>
                        {' '}
                        • {isUr ? 'تاریخ:' : 'Accepted:'}{' '}
                        {new Date(user.mudarabahAgreementAcceptedAt).toLocaleString(
                          isUr ? 'ur-PK' : 'en-US'
                        )}
                      </>
                    )}
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-emerald-400/40 bg-emerald-900/50 px-2.5 py-1 text-[10px] font-black uppercase text-emerald-200">
                {isUr ? 'تصدیق شدہ' : 'VERIFIED'}
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer select-none text-xs text-[#f4efe6]/90">
                <input
                  type="checkbox"
                  checked={agreedCheckbox}
                  onChange={(e) => setAgreedCheckbox(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#d4af37]/60 accent-[#d4af37] cursor-pointer shrink-0"
                />
                <span className="leading-relaxed">
                  {isUr
                    ? 'میں نے پاک ہین فارم 50/50 شرعی مضاربہ معاہدے کی تمام شرائط (حقیقی نفع و نقصان، 50/50 تقسیم، ریزرو کے بعد سرمائے پر نقصان، 2 ماہ سرمایہ واپسی نوٹس، کوئی مقررہ منافع نہ ہونا، اور غفلت پر مضارب کی ذمہ داری) پڑھ اور سمجھ لی ہیں اور ان سے اتفاق کرتا/کرتی ہوں۔'
                    : 'I have read, understood, and agree to the Pak Hen Farm 50/50 Shariah Mudarabah Agreement (actual revenue/expense P&L, 50/50 split, proportional capital & duration weightage, reserve-first loss absorption, 2-month capital exit notice, no guaranteed fixed return, and Mudarib negligence accountability).'}
                </span>
              </label>

              <button
                type="button"
                onClick={handleAccept}
                disabled={!agreedCheckbox || isAccepting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] px-5 py-3.5 text-sm font-black text-[#051a10] shadow-lg shadow-[#d4af37]/25 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isAccepting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{isUr ? 'محفوظ کیا جا رہا ہے...' : 'Recording Acceptance...'}</span>
                  </>
                ) : (
                  <>
                    <FileCheck2 className="h-4 w-4" />
                    <span>
                      {isUr
                        ? 'مضاربہ معاہدہ قبول کریں (Accept Agreement)'
                        : 'Accept 50/50 Mudarabah Agreement'}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface MudarabahAgreementModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: UserAccount | null;
  lang: 'en' | 'ur';
  onAccepted?: (updatedUser: UserAccount) => void;
}

export const MudarabahAgreementModal: React.FC<MudarabahAgreementModalProps> = ({
  isOpen,
  onClose,
  user,
  lang,
  onAccepted,
}) => {
  const isUr = lang === 'ur';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isUr ? 'شرعی مضاربہ معاہدہ' : 'Shariah Mudarabah Agreement'}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5 animate-in fade-in"
    >
      <div className="relative w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-3xl border-2 border-[#d4af37]/60 bg-gradient-to-b from-[#0a2618] to-[#051a10] p-4 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[#d4af37]/25 pb-3">
          <div className="flex items-center gap-2 text-[#f3df88]">
            <ShieldCheck className="h-5 w-5 text-[#d4af37]" />
            <span className="text-sm sm:text-base font-black">
              {isUr ? 'شرعی مضاربہ معاہدہ و شفاف شرائط' : 'Shariah Mudarabah Agreement & Disclosure'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isUr ? 'بند کریں' : 'Close agreement modal'}
            className="rounded-xl border border-[#d4af37]/35 bg-[#051a10] p-1.5 text-[#f3df88] hover:bg-[#0d3420] cursor-pointer transition-all"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <MudarabahAgreementContent
          user={user}
          lang={lang}
          onAccepted={onAccepted}
        />

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-4 py-2 text-xs font-bold text-[#f3df88] hover:bg-[#0d3420] cursor-pointer"
          >
            {isUr ? 'بند کریں' : 'Close'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
