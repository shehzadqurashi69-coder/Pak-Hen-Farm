import React, { useMemo } from 'react';
import { UserAccount } from '../types/farm';
import { ensureStaticBundlesInLocalStorage } from '../utils/smartConfigCache';
import { t } from '../utils/translations';
import { MudarabahAgreementContent } from './MudarabahAgreementModal';
import { ShieldCheck, MapPin, Clock, Calendar, Scale } from 'lucide-react';

interface TermsViewProps {
  lang: 'en' | 'ur';
  user?: UserAccount | null;
  onUserUpdated?: (updatedUser: UserAccount) => void;
}

export const TermsView: React.FC<TermsViewProps> = ({ lang, user, onUserUpdated }) => {
  const strings = t[lang];
  const isUr = lang === 'ur';
  const cachedTerms = useMemo(() => ensureStaticBundlesInLocalStorage().termsBundle, []);

  return (
    <div className="space-y-6 pb-10">
      <div className="space-y-1 text-center sm:text-left">
        <h2 className="text-2xl sm:text-3xl font-black text-[#d4af37] font-serif">
          {strings.termsTitle}
        </h2>
        <p className="text-xs sm:text-sm text-[#f4efe6]/70">
          {strings.termsSubtitle}
        </p>
      </div>

      {/* Part 3: Full Bilingual 50/50 Shariah Mudarabah Agreement & Acceptance */}
      <div className="rounded-3xl border-2 border-[#d4af37]/45 bg-[#0a2618]/95 p-5 sm:p-7 shadow-2xl backdrop-blur-md">
        <MudarabahAgreementContent
          user={user}
          lang={lang}
          onAccepted={onUserUpdated}
          compact={true}
        />
      </div>

      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-6 sm:p-8 shadow-2xl backdrop-blur-md space-y-6 text-[#f4efe6]">
        {/* Section 1: Physical Farm Identity */}
        <div className="space-y-2 border-b border-[#d4af37]/20 pb-5">
          <div className="flex items-center gap-2 text-[#d4af37]">
            <MapPin className="h-5 w-5" />
            <h3 className="text-lg font-bold">
              {isUr ? '1. فزیکل فارم کا دائرہ کار اور قانونی شناخت' : '1. Physical Farm Operations & Nationwide Identity'}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[#f4efe6]/80 leading-relaxed">
            {isUr ? cachedTerms.aboutFarmUr : cachedTerms.aboutFarmEn}
          </p>
        </div>

        {/* Section 2: Ongoing Mudarabah & Accumulation */}
        <div className="space-y-2 border-b border-[#d4af37]/20 pb-5">
          <div className="flex items-center gap-2 text-[#d4af37]">
            <Calendar className="h-5 w-5" />
            <h3 className="text-lg font-bold">
              {isUr ? '2. مسلسل شرعی مضاربہ شراکت داری اور فلاک میں اضافہ' : '2. Ongoing Mudarabah Participation & Flock Accumulation'}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[#f4efe6]/80 leading-relaxed">
            {isUr
              ? 'تمام فعال پیکجز بغیر کسی مقررہ اختتامی میعاد کے مسلسل شرعی 50/50 مضاربہ کی بنیاد پر جاری رہتے ہیں۔ اگر کوئی ممبر مزید مرغیاں خریدتا ہے تو پچھلی مرغیاں ختم نہیں ہوتیں بلکہ نئی مرغیاں موجودہ فعال فلاک میں جمع ہو جاتی ہیں۔ اصل سرمایہ واپس نکلوانے کے لیے 2 ماہ (60 دن) کا پیشگی نوٹس نافذ العمل ہے۔'
              : 'All active flock packages operate as an ongoing 50/50 Shariah Mudarabah partnership with no fixed expiry date. Subsequent purchases accumulate onto your existing active hens (total_hens = existing_hens + new_hens) without overwriting prior holdings. Full or partial principal capital exit follows the 2-month (60-day) advance notice policy.'}
          </p>
        </div>

        {/* Section 3: Automatic Daily Wallet Credit on Farm Entry */}
        <div className="space-y-2 border-b border-[#d4af37]/20 pb-5">
          <div className="flex items-center gap-2 text-[#d4af37]">
            <Clock className="h-5 w-5" />
            <h3 className="text-lg font-bold">
              {isUr ? '3. یومیہ فارم اندراج پر خودکار والٹ کریڈٹ' : '3. Automatic Daily Wallet Credit on Farm Entry'}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[#f4efe6]/80 leading-relaxed">
            {isUr
              ? 'یومیہ منافع وصول کرنے کے لیے کسی دستی انتظار یا ٹائمر کی ضرورت نہیں ہے۔ جیسے ہی فارم ایڈمن کسی شیڈ کا حقیقی یومیہ فارم ریکارڈ (انڈوں کی فروخت، مارکیٹ قیمت اور حقیقی اخراجات) شائع کرتا ہے، اس شیڈ کے تمام اہل سرمایہ کاروں کا 50/50 شرعی مضاربہ حصہ فعال سرمائے اور فعال دنوں کے تناسب سے فوری طور پر ان کے والٹ بیلنس اور لیجر میں خودکار شامل کر دیا جاتا ہے — کوئی مقررہ یا گارنٹی شدہ ریٹ نہیں ہے۔'
              : 'There is no waiting timer or manual collection requirement. As soon as the Farm Admin publishes a shed\'s actual Daily Farm Entry (real egg sales at market price minus real farm expenses), every eligible investor in that shed automatically receives their proportional 50/50 Shariah Mudarabah share (weighted by active capital and active days) directly into their Wallet Balance with a transparent ledger record — with no fixed or guaranteed daily rate.'}
          </p>
        </div>

        {/* Section 4: Withdrawal Limits & Supported Gateways */}
        <div className="space-y-2 border-b border-[#d4af37]/20 pb-5">
          <div className="flex items-center gap-2 text-[#d4af37]">
            <Scale className="h-5 w-5" />
            <h3 className="text-lg font-bold">
              {isUr ? '4. فنڈز نکلوائی کی حدود و طریقہ کار (تمام گیٹ ویز)' : '4. Fund Withdrawal Policy & Gateway Limits'}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[#f4efe6]/80 leading-relaxed">
            {isUr
              ? `نکلوائی کی رقم کے لیے شفاف قوانین لاگو ہیں: کم از کم رقم ${cachedTerms.minWithdrawalEggs} انڈے (Rs. ${cachedTerms.minWithdrawalPkr}) اور زیادہ سے زیادہ رقم ${cachedTerms.maxWithdrawalEggs} انڈے (Rs. ${cachedTerms.maxWithdrawalPkr.toLocaleString()}) فی درخواست ہے۔ ممبران اپنے تمام فعال پیمنٹ اکاؤنٹس بشمول ایزی پیسہ (Easypaisa)، جاز کیش (JazzCash)، سادہ پے (SadaPay)، یو پیسہ (UPaisa)، اور بینک اکاؤنٹ / راست (Raast) پر بغیر کسی تاخیر کے براہِ راست ادائیگیاں حاصل کر سکتے ہیں۔ ادائیگیاں فارم ایڈمنسٹریشن کی تصدیق کے بعد فوری بھیجی جاتی ہیں۔`
              : `Payouts are subject to clear policy limits: Minimum withdrawal is ${cachedTerms.minWithdrawalEggs} Eggs (Rs. ${cachedTerms.minWithdrawalPkr}) and maximum is ${cachedTerms.maxWithdrawalEggs} Eggs (Rs. ${cachedTerms.maxWithdrawalPkr.toLocaleString()}) per request. Members can request instant payouts to any active payment gateway of their choice, including Easypaisa, JazzCash, SadaPay, UPaisa, or direct Bank Account / Raast. All verified payout requests are processed seamlessly by farm administration.`}
          </p>
        </div>

        {/* Section 5: Deposit Verification & Support */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[#d4af37]">
            <ShieldCheck className="h-5 w-5" />
            <h3 className="text-lg font-bold">
              {isUr ? '5. ڈپازٹ، پیکج ایکٹیویشن اور آفیشل سپورٹ' : '5. Deposit Verification, Package Activation & Support'}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[#f4efe6]/80 leading-relaxed">
            {isUr
              ? `مرغیوں کے پیکج کی خریداری کے لیے تمام ادائیگیاں فارم کی طرف سے فراہم کردہ مصدقہ آفیشل پیمنٹ اکاؤنٹس (جاز کیش، ایزی پیسہ، سادہ پے، یو پیسہ، بینک ٹرانسفر / راست) پر کی جاتی ہیں۔ ادائیگی کے بعد ٹرانزیکشن آئی ڈی (TID) اور رسید کا اسکرین شاٹ پورٹل میں درج کرنا لازمی ہے۔ ایڈمن کی تصدیق کے فوری بعد آپ کا پیکج اور روزانہ کی انڈوں کی پیداوار فعال ہو جاتی ہے۔ کسی بھی مدد کے لیے فارم کے SOS ہیلپ ڈیسک پر رابطہ کریں۔`
              : `Flock package purchases may be funded via any official farm payment gateway displayed during checkout (including JazzCash, Easypaisa, SadaPay, UPaisa, or direct Bank Transfer / Raast). Users must submit their valid Transaction ID (TID) or transfer screenshot for instant verification. Upon administrative approval, your active hens and daily egg yield cycle begin immediately. For any assistance, reach out via our 24/7 Farm SOS Support.`}
          </p>
        </div>
      </div>
    </div>
  );
};
