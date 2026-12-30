/**
 * Pak Hen Farm - Rolling 7-Day Automated SOS Auto-Queue (2026-12-26 to 2027-01-01, 430 Total)
 *
 * Completely replaces the old Dec 18–24 (285-ticket) batch and Dec 26 single-day batch.
 * Zero React/Firebase runtime dependencies — 100% deterministic & unit-tested via node:test:
 * - Batch Run Key: 'batch_2026_12_26_7d'
 * - Timezone: PKT / Asia/Karachi (UTC+5)
 * - Exact 7-day daily varying quotas (Total = 430 unique SOS tickets):
 *   Day 1 (2026-12-26): 70 tickets — 14:35 to 23:00 PKT (slots 1..70, immediate staggered release)
 *   Day 2 (2026-12-27): 50 tickets — 11:00 to 23:00 PKT (slots 71..120)
 *   Day 3 (2026-12-28): 60 tickets — 11:00 to 23:00 PKT (slots 121..180)
 *   Day 4 (2026-12-29): 70 tickets — 11:00 to 23:00 PKT (slots 181..250)
 *   Day 5 (2026-12-30): 50 tickets — 11:00 to 23:00 PKT (slots 251..300)
 *   Day 6 (2026-12-31): 60 tickets — 11:00 to 23:00 PKT (slots 301..360)
 *   Day 7 (2027-01-01): 70 tickets — 11:00 to 23:00 PKT (slots 361..430)
 * - Anti-bulk-dump guard: releases at most 1 due ticket per sync with >= 3 min live cooldown.
 * - Deterministic ticket IDs (`SOS-PK26R...`) ensure refreshes/redeploys never duplicate or wipe solved tickets.
 * - 430 completely distinct Pakistani personas (names, 03xx-xxxxxxx phones, Gmail, Roman Urdu queries)
 *   with zero "auto", "bot", "test", or "eval" labels visible to staff.
 */

import {
  SosEvalDayScheduleConfig,
  SosEvalDaySummaryRow,
  SosEvaluationBatchState,
  StaffLeaderboardEntry,
  SupportTicket,
  SupportTicketMessage,
  UserAccount,
} from '../types/farm';
import {
  STAFF_SOS_SOLVED_BONUS_PKR,
  isStaffAccountActive,
  normalizeDailySosQuota,
  resolveStaffSosRewardRate,
} from './staffRules';

export const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
export const SOS_EVAL_ACTIVE_DATE = '2026-12-26';
export const SOS_EVAL_END_DATE = '2027-01-01';
export const SOS_EVAL_SCHEDULE_MODE = '7day_rolling_2026_12_26' as const;
export const SOS_EVAL_BATCH_RUN_KEY = 'batch_2026_12_26_7d';
export const DEFAULT_SCHEDULE_SEED = 'pakhen-rolling-7d-2026-12-26-430';
export const MIN_SLOT_GAP_MS = 3 * 60 * 1000; // Minimum 3 minutes between scheduled slots
export const MIN_LIVE_DRIP_GAP_MS = 3 * 60 * 1000; // Minimum 3 minutes between live releases
export const SOS_EVAL_TICKET_ID_PREFIX = 'SOS-PK26R';

export const SOS_EVAL_7DAY_SCHEDULE: readonly SosEvalDayScheduleConfig[] = [
  {
    dayIndex: 1,
    date: '2026-12-26',
    startTimePkt: '14:35',
    endTimePkt: '23:00',
    labelEn: 'Dec 26',
    labelUr: '26 دسمبر',
    cap: 70,
    startSlot: 1,
    endSlot: 70,
  },
  {
    dayIndex: 2,
    date: '2026-12-27',
    startTimePkt: '11:00',
    endTimePkt: '23:00',
    labelEn: 'Dec 27',
    labelUr: '27 دسمبر',
    cap: 50,
    startSlot: 71,
    endSlot: 120,
  },
  {
    dayIndex: 3,
    date: '2026-12-28',
    startTimePkt: '11:00',
    endTimePkt: '23:00',
    labelEn: 'Dec 28',
    labelUr: '28 دسمبر',
    cap: 60,
    startSlot: 121,
    endSlot: 180,
  },
  {
    dayIndex: 4,
    date: '2026-12-29',
    startTimePkt: '11:00',
    endTimePkt: '23:00',
    labelEn: 'Dec 29',
    labelUr: '29 دسمبر',
    cap: 70,
    startSlot: 181,
    endSlot: 250,
  },
  {
    dayIndex: 5,
    date: '2026-12-30',
    startTimePkt: '11:00',
    endTimePkt: '23:00',
    labelEn: 'Dec 30',
    labelUr: '30 دسمبر',
    cap: 50,
    startSlot: 251,
    endSlot: 300,
  },
  {
    dayIndex: 6,
    date: '2026-12-31',
    startTimePkt: '11:00',
    endTimePkt: '23:00',
    labelEn: 'Dec 31',
    labelUr: '31 دسمبر',
    cap: 60,
    startSlot: 301,
    endSlot: 360,
  },
  {
    dayIndex: 7,
    date: '2027-01-01',
    startTimePkt: '11:00',
    endTimePkt: '23:00',
    labelEn: 'Jan 1',
    labelUr: '1 جنوری',
    cap: 70,
    startSlot: 361,
    endSlot: 430,
  },
] as const;

export const SOS_EVAL_TOTAL_CAP = SOS_EVAL_7DAY_SCHEDULE.reduce((sum, d) => sum + d.cap, 0); // 430

export interface SosEvalPersona {
  slot: number; // 1..430
  dayIndex: number; // 1..7
  dayKey: string; // '2026-12-26' .. '2027-01-01'
  kind: 'rolling_7day_2026_12_26';
  ticketId: string; // e.g. SOS-PK26R001A42
  userId: string; // e.g. USR-PK26R001A
  userName: string;
  userPhone: string;
  userEmail: string;
  subject: string;
  message: string;
  followUpText: string;
}

// ---------------- DETERMINISTIC PRNG & HASH HELPERS ----------------

function hashStringToUint32(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- 430 UNIQUE PAKISTANI PERSONAS ----------------

const FEMALE_FIRST_NAMES = [
  'Soni', 'Javeria', 'Ayesha', 'Hina', 'Zainab', 'Sana', 'Mahnoor', 'Nimra', 'Iqra', 'Komal',
  'Sadia', 'Rabia', 'Sidra', 'Mehwish', 'Kiran', 'Bushra', 'Anam', 'Laiba', 'Amina', 'Maryam',
  'Sobia', 'Farah', 'Shumaila', 'Saba', 'Hira', 'Noreen', 'Fiza', 'Madiha', 'Nadia', 'Kinza',
  'Areeba', 'Rimsha', 'Saira', 'Lubna', 'Samina', 'Uzma', 'Tahira', 'Asma', 'Rukhsar', 'Hafsa',
  'Zoya', 'Alina', 'Mariyam', 'Eman', 'Fatima', 'Anum', 'Quratulain', 'Shazia', 'Rubina', 'Naseem',
];

const MALE_FIRST_NAMES = [
  'Shehzad', 'Usman', 'Bilal', 'Hamza', 'Tariq', 'Kamran', 'Fahad', 'Adnan', 'Daniyal', 'Zeeshan',
  'Waqas', 'Imran', 'Yasir', 'Farhan', 'Noman', 'Arslan', 'Kashif', 'Junaid', 'Rizwan', 'Haris',
  'Umair', 'Adeel', 'Naveed', 'Asif', 'Saad', 'Awais', 'Taimoor', 'Shahid', 'Faisal', 'Zain',
  'Hassan', 'Mubashir', 'Waleed', 'Salman', 'Atif', 'Ahsan', 'Raza', 'Qasim', 'Sajid', 'Mohsin',
  'Babar', 'Shoaib', 'Sohail', 'Amir', 'Zubair', 'Nadeem', 'Khalid', 'Irfan', 'Rehan', 'Talha',
];

const PAK_SURNAMES = [
  'Malik', 'Tariq', 'Raza', 'Siddiqui', 'Qureshi', 'Chaudhary', 'Sheikh', 'Mirza', 'Butt', 'Abbasi',
  'Awan', 'Cheema', 'Gondal', 'Bhatti', 'Hashmi', 'Kazmi', 'Gillani', 'Farooq', 'Nadeem', 'Javed',
  'Akram', 'Iqbal', 'Nawaz', 'Latif', 'Khalid', 'Saeed', 'Ansari', 'Habib', 'Ashraf', 'Mehmood',
  'Yousaf', 'Haider', 'Kamal', 'Sohail', 'Rehman', 'Akhtar', 'Mansoor', 'Kausar', 'Baig', 'Dar',
  'Warraich', 'Bajwa', 'Sandhu', 'Virik', 'Khattak', 'Afridi', 'Yousafzai', 'Jadoon', 'Khokhar', 'Lodhi',
  'Rajput', 'Mughal', 'Jutt', 'Sial', 'Tiwana', 'Niazi', 'Bukhari', 'Zaidi', 'Rana', 'Chishti',
];

const PAK_PREFIXES = [
  '0300', '0301', '0302', '0303', '0304', '0305', '0306', '0307', '0308', '0309',
  '0310', '0311', '0312', '0313', '0314', '0315', '0316', '0317', '0318', '0321',
  '0322', '0323', '0324', '0325', '0331', '0332', '0333', '0334', '0335', '0336',
  '0341', '0342', '0343', '0344', '0345', '0346', '0347', '0348',
];

const PAK_CITIES = [
  'Lahore', 'Karachi', 'Rawalpindi', 'Faisalabad', 'Multan', 'Sargodha', 'Gujranwala',
  'Sialkot', 'Peshawar', 'Islamabad', 'Bahawalpur', 'Sahiwal', 'Jhang', 'Gujrat',
  'Hyderabad', 'Okara', 'Mardan', 'Abbottabad', 'Rahim Yar Khan', 'Sheikhupura',
  'Kasur', 'Sukkur', 'Larkana', 'Quetta', 'Dera Ghazi Khan', 'Chiniot', 'Hafizabad', 'Vehari',
];

const FOLLOW_UP_REPLIES_FEMALE = [
  'Ok thanks bhai, intizar karti hoon.',
  'Theek ha shukriya, samajh aa gai.',
  'Ok thanks, clear ho gaya ab.',
  'JazakAllah, abhi check karti hoon.',
  'Ok thanks for guiding me!',
  'Samajh aa gai thanks a lot!',
  'Theek ha ji, bohat shukriya.',
  'Ok done thanks, try karti hoon.',
];

const FOLLOW_UP_REPLIES_MALE = [
  'Ok thanks bhai, intizar karta hoon.',
  'Theek ha shukriya, samajh aa gaya.',
  'JazakAllah bhai, abhi submit karta hoon.',
  'Ok thanks intizar krta hon update ka.',
  'Samajh aa gai thanks bhai!',
  'Ok done thanks bhai!',
  'Theek ha bhai shukriya, check kar liya.',
  'Ok thanks for the help, clear hai.',
];

interface QueryBuildContext {
  slot: number;
  dayIndex: number;
  dayLabel: string;
  isFemale: boolean;
  city: string;
  gateway: string;
  altGateway: string;
  withdrawAmt: number;
  hensCount: number;
  pkgAmt: number;
  shedId: string;
  hoursAgo: number;
  greeting: string;
  refCount: number;
}

function buildUniqueQueryForSlot(ctx: QueryBuildContext): { subject: string; message: string } {
  const g = ctx.greeting;
  const verbRaha = ctx.isFemale ? 'rahi' : 'raha';
  const verbChahta = ctx.isFemale ? 'chahti' : 'chahta';
  const walletNum = ctx.slot * 145 + 1250;
  const walletAmt = walletNum.toLocaleString();
  const trxSuffix = String(1100 + ((ctx.slot * 83) % 8800));
  const trxPrefix = ['884', '912', '775', '639', '541', '428', '319', '256', '647'][ctx.slot % 9];
  const refTag = `PH${String(100 + ctx.slot)}`;

  const categoryIndex = ctx.slot % 16;
  switch (categoryIndex) {
    case 0:
      return {
        subject: `${ctx.gateway} Withdraw Pending Rs. ${ctx.withdrawAmt.toLocaleString()} (${ctx.city} • ${refTag})`,
        message: `${g}, maine ${ctx.city} se ${ctx.hoursAgo} ghante pehle Rs. ${ctx.withdrawAmt.toLocaleString()} ka withdraw ${ctx.gateway} par lagaya tha (ref ${refTag}) lekin abhi tak Pending show ho raha hai. Please status check kar ke clear karwa dein.`,
      };
    case 1:
      return {
        subject: `${ctx.gateway} Withdraw Limit For Rs. ${walletAmt} (${ctx.city} • ${refTag})`,
        message: `${g}, main ${ctx.city} se apna Rs. ${walletAmt} wallet balance nikalna ${verbChahta} hoon (${refTag}). Kya ${ctx.gateway} se daily withdraw limit aur payout clearing time bata sakte hain?`,
      };
    case 2:
      return {
        subject: `Rejected Rs. ${ctx.withdrawAmt.toLocaleString()} ${ctx.gateway} Payout (${ctx.city} • ${refTag})`,
        message: `${g}, mera Rs. ${ctx.withdrawAmt.toLocaleString()} wala ${ctx.gateway} withdraw (${ctx.dayLabel}, ${refTag}) title mismatch ki wajah se reject ho gaya tha. Wallet mein wapas rakam kab tak show hoti hai?`,
      };
    case 3:
      return {
        subject: `${ctx.hensCount} Hens Order TrxID ${trxPrefix}${trxSuffix} (${ctx.shedId})`,
        message: `${g}, main ${ctx.hensCount} murgiyon wala package (Rs. ${ctx.pkgAmt.toLocaleString()}) buy karna ${verbChahta} hoon. ${ctx.city} se payment bhejne ke baad TrxID ${trxPrefix}***${trxSuffix} upload kar di hai, ${ctx.shedId} mein kab tak active hoga?`,
      };
    case 4:
      return {
        subject: `${ctx.gateway} Slip Upload Help — Rs. ${ctx.withdrawAmt.toLocaleString()} (${ctx.city} • ${refTag})`,
        message: `${g}, main ${ctx.city} se ${ctx.hensCount} hens package (Rs. ${ctx.withdrawAmt.toLocaleString()}, ${refTag}) ke liye ${ctx.gateway} receipt screenshot upload kar ${verbRaha} hoon to size error aa raha hai. Kitne MB tak slip accept hoti hai?`,
      };
    case 5:
      return {
        subject: `${ctx.shedId} Profit Share On Rs. ${ctx.withdrawAmt.toLocaleString()} (${ctx.hensCount} Hens • ${refTag})`,
        message: `${g}, mere ${ctx.hensCount} hens ${ctx.shedId} mein active hain (${ctx.city}, ${refTag}) aur aaj wallet mein Rs. ${ctx.withdrawAmt.toLocaleString()} jama hain. Kya rozana farm entry ke baad 50/50 profit hisab khud hi update hota hai?`,
      };
    case 6:
      return {
        subject: `Switch ${ctx.gateway} To ${ctx.altGateway} (${ctx.city} • ${refTag})`,
        message: `${g}, meri purani ${ctx.gateway} sim ${ctx.city} mein band ho gai hai (${refTag}) is liye ab main Rs. ${ctx.withdrawAmt.toLocaleString()} withdraw ke liye naya ${ctx.altGateway} number lock karwana ${verbChahta} hoon. Kya Admin account unlock kar dega?`,
      };
    case 7:
      return {
        subject: `Wallet Sync Check For Rs. ${walletAmt} (${ctx.city} • ${refTag})`,
        message: `${g}, jab ${ctx.city} mein mera mobile network slow hota hai (${refTag}) to dashboard par syncing likha aata hai. Mera live balance Rs. ${walletAmt} database mein bilkul safe rehta hai na?`,
      };
    case 8:
      return {
        subject: `${ctx.gateway} Account Title Mismatch (${ctx.city} • ${refTag})`,
        message: `${g}, mera ${ctx.gateway} account mere walid ke CNIC par bana hai lekin app par mera naam alag hai (${ctx.city}, ${refTag}). Rs. ${walletAmt} nikalne ke liye kya withdraw form mein unka exact account title likh sakta hoon?`,
      };
    case 9:
      return {
        subject: `${ctx.refCount} Referral Bonus On Rs. ${ctx.withdrawAmt.toLocaleString()} (${ctx.city} • ${refTag})`,
        message: `${g}, mere ${ctx.refCount} dost mere invite code se join hue hain (${refTag}) aur ek ne ${ctx.dayLabel} ko ${ctx.hensCount} hens package (Rs. ${ctx.withdrawAmt.toLocaleString()}) liya hai. Referral commission wallet mein order approve hone par add hoga kya?`,
      };
    case 10:
      return {
        subject: `My Agency 30% Rule & Rs. ${walletAmt} (${ctx.city} • ${refTag})`,
        message: `${g}, main ${ctx.city} se hoon aur mere wallet mein Rs. ${walletAmt} hain (${refTag}). Main My Agency Rs. 5,000 fee ke sath join karna ${verbChahta} hoon taa ke 30% commission mile, har hafte kitni invited purchase honi zaroori hai?`,
      };
    case 11:
      return {
        subject: `WhatsApp Invite Link — ${ctx.refCount} Friends (${ctx.city} • ${refTag})`,
        message: `${g}, main ${ctx.city} se apne ${ctx.refCount} rishtedaron ko WhatsApp par invite link bhejta hoon (${refTag}) aur unhone Rs. ${ctx.withdrawAmt.toLocaleString()} ka package dekh liya hai. Registration page par referral code khud fill hota hai ya type karna parega?`,
      };
    case 12:
      return {
        subject: `Home Screen App Install (${ctx.city} • ${ctx.gateway} • ${refTag})`,
        message: `${g}, main ${ctx.city} mein Chrome par Pak Hen Farm use kar ${verbRaha} hoon (${refTag}) aur mera ${ctx.gateway} account linked hai (wallet Rs. ${walletAmt}). Mobile ki home screen par seedha app icon kaise install hoga?`,
      };
    case 13:
      return {
        subject: `Urdu Mode & ${ctx.shedId} Medical Fee Rs. ${walletAmt} (${refTag})`,
        message: `${g}, meri family ${ctx.city} mein Urdu dashboard dekhna chahti hai (${refTag}) aur mujhe ${ctx.shedId} ka vaccine/medical fee alert bhi aaya hai. Kya Rs. ${walletAmt} main wallet se medical fee pay ho sakti hai?`,
      };
    case 14:
      return {
        subject: `VIP Officer Card For ${ctx.hensCount + 500} Hens (${ctx.city} • ${refTag})`,
        message: `${g}, main ${ctx.city} se hoon (${refTag}) aur maine ${ctx.shedId} mein ${ctx.hensCount + 500} murgiyan active karwani hain (balance Rs. ${walletAmt}). Kya 500 se zyada hens par dedicated support officer ki details chat mein show hoti hain?`,
      };
    default:
      return {
        subject: `Capital Exit For ${ctx.hensCount} Hens / Rs. ${walletAmt} (${ctx.shedId} • ${refTag})`,
        message: `${g}, mere paas ${ctx.hensCount} active hens hain (${ctx.shedId}, ${ctx.city}, ${refTag}) aur Rs. ${walletAmt} wallet mein hain. Agar main 2 mahine ka capital exit notice doon to kya us doran ka profit ya loss final settlement mein adjust hota hai?`,
      };
  }
}

function buildAll430Personas(): readonly SosEvalPersona[] {
  const list: SosEvalPersona[] = [];
  const usedNames = new Set<string>();
  const usedEmails = new Set<string>();
  const usedPhones = new Set<string>();

  const uniqueFemaleFirsts = Array.from(new Set(FEMALE_FIRST_NAMES));
  const uniqueMaleFirsts = Array.from(new Set(MALE_FIRST_NAMES));
  const gateways = ['JazzCash', 'Easypaisa', 'SadaPay', 'Nayapay', 'UPaisa', 'Meezan Bank', 'HBL', 'Allied Bank'];
  const greetings = [
    'Assalam o Alaikum bhai',
    'Salam sir',
    'Assalam o Alaikum',
    'Bhai jan salam',
    'Salam support team',
    'Assalam o Alaikum ji',
    'Hello bhai',
  ];
  const packageOptions = [
    { hens: 5, price: 2500 },
    { hens: 10, price: 5000 },
    { hens: 20, price: 10000 },
    { hens: 50, price: 25000 },
    { hens: 100, price: 50000 },
  ];
  const sheds = ['Shed-101', 'Shed-102', 'Shed-103', 'Shed-104', 'Shed-105', 'Shed-106'];

  let globalSlot = 0;

  for (const dayCfg of SOS_EVAL_7DAY_SCHEDULE) {
    for (let offset = 0; offset < dayCfg.cap; offset++) {
      globalSlot += 1;
      const isFemale = globalSlot % 2 === 1;
      const firstPool = isFemale ? uniqueFemaleFirsts : uniqueMaleFirsts;

      let firstName = firstPool[(globalSlot * 3 + dayCfg.dayIndex * 7) % firstPool.length];
      let surname = PAK_SURNAMES[(globalSlot * 11 + offset * 5 + dayCfg.dayIndex * 3) % PAK_SURNAMES.length];
      let fullName = `${firstName} ${surname}`;
      let attempt = 0;
      while (usedNames.has(fullName.toLowerCase())) {
        attempt += 1;
        firstName = firstPool[(globalSlot * 3 + attempt * 7) % firstPool.length];
        surname = PAK_SURNAMES[(globalSlot * 11 + attempt * 13) % PAK_SURNAMES.length];
        fullName = `${firstName} ${surname}`;
      }
      usedNames.add(fullName.toLowerCase());

      const cleanFirst = firstName.toLowerCase().replace(/[^a-z]/g, '');
      const cleanLast = surname.toLowerCase().replace(/[^a-z]/g, '');
      let emailNum = 10 + ((globalSlot * 17) % 89);
      let email = `${cleanFirst}.${cleanLast}${emailNum}@gmail.com`;
      while (usedEmails.has(email)) {
        emailNum += 1;
        email = `${cleanFirst}.${cleanLast}${emailNum}@gmail.com`;
      }
      usedEmails.add(email);

      const prefix = PAK_PREFIXES[(globalSlot * 5 + offset + dayCfg.dayIndex) % PAK_PREFIXES.length];
      let subscriber = 1000000 + ((globalSlot * 31337 + dayCfg.dayIndex * 9199 + 24681) % 8999999);
      let phone = `${prefix}-${String(subscriber).padStart(7, '0')}`;
      while (usedPhones.has(phone)) {
        subscriber = ((subscriber + 137) % 8999999) + 1000000;
        phone = `${prefix}-${String(subscriber).padStart(7, '0')}`;
      }
      usedPhones.add(phone);

      const city = PAK_CITIES[(globalSlot * 3 + dayCfg.dayIndex) % PAK_CITIES.length];
      const gateway = gateways[globalSlot % gateways.length];
      const altGateway = gateways[(globalSlot + 3) % gateways.length];
      const pkg = packageOptions[globalSlot % packageOptions.length];
      const shedId = sheds[globalSlot % sheds.length];
      const withdrawAmt = 750 + Math.floor((globalSlot - 1) / 6) * 125 + ((globalSlot * 37) % 115);
      const hoursAgo = 2 + (globalSlot % 7);
      const greeting = greetings[(globalSlot + dayCfg.dayIndex) % greetings.length];
      const refCount = 1 + (globalSlot % 9);

      const { subject, message } = buildUniqueQueryForSlot({
        slot: globalSlot,
        dayIndex: dayCfg.dayIndex,
        dayLabel: dayCfg.labelEn,
        isFemale,
        city,
        gateway,
        altGateway,
        withdrawAmt,
        hensCount: pkg.hens,
        pkgAmt: pkg.price,
        shedId,
        hoursAgo,
        greeting,
        refCount,
      });

      const followPool = isFemale ? FOLLOW_UP_REPLIES_FEMALE : FOLLOW_UP_REPLIES_MALE;
      const followUpText = followPool[(globalSlot + dayCfg.dayIndex) % followPool.length];
      const slotPad = String(globalSlot).padStart(3, '0');
      const codeChar = String.fromCharCode(65 + (globalSlot % 26));
      const checkHash = String((hashStringToUint32(`${SOS_EVAL_BATCH_RUN_KEY}:${globalSlot}`) % 90) + 10);

      list.push({
        slot: globalSlot,
        dayIndex: dayCfg.dayIndex,
        dayKey: dayCfg.date,
        kind: 'rolling_7day_2026_12_26',
        ticketId: `${SOS_EVAL_TICKET_ID_PREFIX}${slotPad}${codeChar}${checkHash}`,
        userId: `USR-PK26R${slotPad}${codeChar}`,
        userName: fullName,
        userPhone: phone,
        userEmail: email,
        subject,
        message,
        followUpText,
      });
    }
  }

  return list;
}

export const SOS_EVAL_PERSONAS: readonly SosEvalPersona[] = buildAll430Personas();

export const SOS_EVAL_TICKET_ID_SET: ReadonlySet<string> = new Set(
  SOS_EVAL_PERSONAS.map((p) => p.ticketId)
);

// ---------------- PKT TIME & WINDOW HELPERS ----------------

export function getPktDateString(nowMs: number): string {
  const pktDate = new Date(nowMs + PKT_OFFSET_MS);
  const year = pktDate.getUTCFullYear();
  const month = String(pktDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(pktDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDayScheduleConfigForDate(dateStr: string): SosEvalDayScheduleConfig | null {
  return SOS_EVAL_7DAY_SCHEDULE.find((d) => d.date === dateStr) || null;
}

export function getDayWindowBoundsMs(
  dayOrDate: SosEvalDayScheduleConfig | string
): { startMs: number; endMs: number } {
  const cfg =
    typeof dayOrDate === 'string' ? getDayScheduleConfigForDate(dayOrDate) : dayOrDate;
  const dateStr = typeof dayOrDate === 'string' ? dayOrDate : dayOrDate.date;
  const startTime = cfg?.startTimePkt || '11:00';
  const endTime = cfg?.endTimePkt || '23:00';
  return {
    startMs: Date.parse(`${dateStr}T${startTime}:00+05:00`),
    endMs: Date.parse(`${dateStr}T${endTime}:00+05:00`),
  };
}

/**
 * Returns true if `nowMs` falls inside the active PKT release window for one of the 7 scheduled days.
 */
export function isWithinSosEvalScheduleWindow(nowMs: number): boolean {
  const pktDate = getPktDateString(nowMs);
  const dayCfg = getDayScheduleConfigForDate(pktDate);
  if (!dayCfg) return false;
  const { startMs, endMs } = getDayWindowBoundsMs(dayCfg);
  return nowMs >= startMs && nowMs <= endMs;
}

/**
 * Generates deterministic, naturally staggered timestamps strictly inside one day's PKT window
 * (Day 1: 14:35–23:00 for 70 tickets, starting right at 14:35 for immediate staggered release;
 *  Days 2–7: 11:00–23:00 for 50/60/70 tickets).
 * Every gap is >= 3 minutes with non-uniform randomized spacing and zero overflow.
 */
export function buildDaySlotTimestampsMs(
  dayCfg: SosEvalDayScheduleConfig,
  scheduleSeed: string = DEFAULT_SCHEDULE_SEED
): Map<number, number> {
  const result = new Map<number, number>();
  const { startMs, endMs } = getDayWindowBoundsMs(dayCfg);
  const count = dayCfg.cap;
  if (count <= 0) return result;

  const rng = createMulberry32(hashStringToUint32(`${scheduleSeed}:${dayCfg.date}`));
  // Day 1 starts right at 14:35 PKT so the first ticket is immediately due on launch;
  // subsequent days include a natural 1–4 minute start jitter.
  const startMarginMs = dayCfg.dayIndex === 1 ? 0 : Math.round((1 + rng() * 3) * 60 * 1000);
  const endMarginMs = Math.round((1.5 + rng() * 2.5) * 60 * 1000);
  const firstMs = startMs + startMarginMs;
  const latestAllowedMs = endMs - 60 * 1000;
  const lastMs = Math.max(
    firstMs + (count - 1) * MIN_SLOT_GAP_MS,
    Math.min(latestAllowedMs, endMs - endMarginMs)
  );

  if (count === 1) {
    result.set(dayCfg.startSlot, firstMs);
    return result;
  }

  const gapCount = count - 1;
  const minReservedMs = gapCount * MIN_SLOT_GAP_MS;
  const extraSpanMs = Math.max(0, lastMs - firstMs - minReservedMs);

  const pauseIndex = Math.max(2, Math.floor(gapCount * (0.4 + rng() * 0.2)));
  const weights: number[] = [];
  for (let i = 0; i < gapCount; i++) {
    weights.push(i === pauseIndex ? 1.8 + rng() * 0.6 : 0.45 + rng() * 1.25);
  }
  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;

  let cursorMs = firstMs;
  result.set(dayCfg.startSlot, cursorMs);

  for (let i = 0; i < gapCount; i++) {
    const gapMs = MIN_SLOT_GAP_MS + Math.round((weights[i] / totalWeight) * extraSpanMs);
    cursorMs += gapMs;
    const clampedMs = Math.min(latestAllowedMs, cursorMs);
    result.set(dayCfg.startSlot + i + 1, clampedMs);
  }

  return result;
}

/**
 * Generates the complete deterministic 430-slot schedule map across all 7 days (2026-12-26 .. 2027-01-01).
 */
export function buildFull7DaySlotTimestampsMs(
  scheduleSeed: string = DEFAULT_SCHEDULE_SEED
): Map<number, number> {
  const combined = new Map<number, number>();
  for (const dayCfg of SOS_EVAL_7DAY_SCHEDULE) {
    const sub = buildDaySlotTimestampsMs(dayCfg, scheduleSeed);
    for (const [slot, ms] of sub.entries()) {
      combined.set(slot, ms);
    }
  }
  return combined;
}

export function isLegacyOrDifferentBatchState(
  batchState: SosEvaluationBatchState | null
): boolean {
  if (!batchState) return true;
  return (
    batchState.scheduleMode !== SOS_EVAL_SCHEDULE_MODE ||
    batchState.batchRunKey !== SOS_EVAL_BATCH_RUN_KEY
  );
}

export interface EvalReleasePlan {
  shouldInitOrUpgradeBatchDoc: boolean;
  activeDayConfig: SosEvalDayScheduleConfig | null;
  dueSlotsAvailableCount: number;
  slotToRelease: number | null; // Strict anti-dump: AT MOST 1 slot released per sync
  allSlotsToRelease: number[]; // Either [] or [slotToRelease]
  nextScheduledAtMs: number | null;
}

/**
 * Computes strictly idempotent, daily-cap-enforced, anti-bulk-dump release plan for `nowMs`:
 * - Active from 2026-12-26 to 2027-01-01 PKT (Asia/Karachi)
 * - Replaces any legacy Dec 18–24 (285) or Dec 26 (78) batch cleanly via `batch_2026_12_26_7d`
 * - Enforces exact per-day quotas (70/50/60/70/50/60/70 = 430)
 * - Releases AT MOST 1 due slot per sync with >= 3 min live cooldown
 */
export function planDueEvaluationReleases(params: {
  batchState: SosEvaluationBatchState | null;
  nowMs: number;
}): EvalReleasePlan {
  const { batchState, nowMs } = params;

  const shouldInitOrUpgradeBatchDoc = isLegacyOrDifferentBatchState(batchState);

  if (batchState && !shouldInitOrUpgradeBatchDoc && batchState.enabled === false) {
    return {
      shouldInitOrUpgradeBatchDoc: false,
      activeDayConfig: null,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: null,
    };
  }

  const pktDate = getPktDateString(nowMs);
  const seed =
    !shouldInitOrUpgradeBatchDoc && batchState?.scheduleSeed
      ? batchState.scheduleSeed
      : DEFAULT_SCHEDULE_SEED;

  const alreadyReleased = new Set<number>(
    !shouldInitOrUpgradeBatchDoc && Array.isArray(batchState?.releasedSlots)
      ? batchState!.releasedSlots.filter((s) => Number.isInteger(s) && s >= 1 && s <= SOS_EVAL_TOTAL_CAP)
      : []
  );

  // Before Day 1 starts
  if (pktDate < SOS_EVAL_ACTIVE_DATE) {
    const day1 = SOS_EVAL_7DAY_SCHEDULE[0];
    const day1Schedule = buildDaySlotTimestampsMs(day1, seed);
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig: null,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: day1Schedule.get(day1.startSlot) ?? getDayWindowBoundsMs(day1).startMs,
    };
  }

  // After Day 7 ends
  if (pktDate > SOS_EVAL_END_DATE) {
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig: null,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: null,
    };
  }

  const activeDayConfig = getDayScheduleConfigForDate(pktDate);
  if (!activeDayConfig) {
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig: null,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: null,
    };
  }

  const { startMs: dayStartMs, endMs: dayEndMs } = getDayWindowBoundsMs(activeDayConfig);
  const daySchedule = buildDaySlotTimestampsMs(activeDayConfig, seed);

  // Unreleased slots strictly belonging to today's day config
  const unreleasedToday: number[] = [];
  for (let s = activeDayConfig.startSlot; s <= activeDayConfig.endSlot; s++) {
    if (!alreadyReleased.has(s)) unreleasedToday.push(s);
  }

  // Find next day's start time if today is finished/closed
  const getNextDayFirstSlotMs = (): number | null => {
    const nextDay = SOS_EVAL_7DAY_SCHEDULE.find((d) => d.dayIndex === activeDayConfig.dayIndex + 1);
    if (!nextDay) return null;
    const nextSched = buildDaySlotTimestampsMs(nextDay, seed);
    return nextSched.get(nextDay.startSlot) ?? getDayWindowBoundsMs(nextDay).startMs;
  };

  if (nowMs < dayStartMs) {
    const nextSlot = unreleasedToday[0];
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: nextSlot ? (daySchedule.get(nextSlot) ?? dayStartMs) : getNextDayFirstSlotMs(),
    };
  }

  if (nowMs > dayEndMs || unreleasedToday.length === 0) {
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: getNextDayFirstSlotMs(),
    };
  }

  // Due slots strictly <= nowMs inside today's quota
  const dueSlots = unreleasedToday.filter((slot) => {
    const scheduledMs = daySchedule.get(slot) ?? Number.MAX_SAFE_INTEGER;
    return scheduledMs <= nowMs;
  });

  if (dueSlots.length === 0) {
    const nextSlot = unreleasedToday[0];
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: nextSlot ? (daySchedule.get(nextSlot) ?? getNextDayFirstSlotMs()) : getNextDayFirstSlotMs(),
    };
  }

  // Anti-bulk-dump live cooldown guard (3 minutes between releases)
  const lastReleasedMs =
    !shouldInitOrUpgradeBatchDoc && batchState?.lastTicketReleasedAt
      ? Date.parse(batchState.lastTicketReleasedAt)
      : 0;
  const sameDayAsLast =
    !shouldInitOrUpgradeBatchDoc &&
    Boolean(batchState?.lastTicketReleasedAt) &&
    (batchState?.lastTicketReleasedDate === pktDate ||
      getPktDateString(lastReleasedMs) === pktDate);

  if (sameDayAsLast && Number.isFinite(lastReleasedMs) && nowMs - lastReleasedMs < MIN_LIVE_DRIP_GAP_MS) {
    const cooldownEndMs = lastReleasedMs + MIN_LIVE_DRIP_GAP_MS;
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig,
      dueSlotsAvailableCount: dueSlots.length,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: cooldownEndMs <= dayEndMs ? cooldownEndMs : getNextDayFirstSlotMs(),
    };
  }

  const slotToRelease = dueSlots[0];
  const nextRemainingSlot = unreleasedToday.find((s) => s !== slotToRelease);
  let nextScheduledAtMs: number | null = null;
  if (nextRemainingSlot) {
    const rawNext = daySchedule.get(nextRemainingSlot) ?? dayEndMs;
    nextScheduledAtMs = Math.max(rawNext, nowMs + MIN_LIVE_DRIP_GAP_MS);
    if (nextScheduledAtMs > dayEndMs) nextScheduledAtMs = getNextDayFirstSlotMs();
  } else {
    nextScheduledAtMs = getNextDayFirstSlotMs();
  }

  return {
    shouldInitOrUpgradeBatchDoc,
    activeDayConfig,
    dueSlotsAvailableCount: dueSlots.length,
    slotToRelease,
    allSlotsToRelease: [slotToRelease],
    nextScheduledAtMs,
  };
}

export function getNextEvaluationCheckDelayMs(
  batchState: SosEvaluationBatchState | null,
  nowMs: number = Date.now()
): number | null {
  const plan = planDueEvaluationReleases({ batchState, nowMs });
  if (plan.slotToRelease !== null) {
    return 1000;
  }
  if (!plan.nextScheduledAtMs) {
    return null;
  }
  const delta = Math.max(5000, plan.nextScheduledAtMs - nowMs + 1500);
  // Cap sleep at 5 minutes so long timers stay reliable across browser sleep/wake
  return Math.min(delta, 5 * 60 * 1000);
}

export function computePersonaCreatedAtIso(_persona: SosEvalPersona, nowMs: number): string {
  return new Date(nowMs).toISOString();
}

/**
 * Builds a clean SupportTicket document from a persona.
 * Zero "auto", "bot", "eval", or "test" labels appear in any staff-facing field.
 */
export function buildSupportTicketFromEvalPersona(
  persona: SosEvalPersona,
  createdAtIso: string
): SupportTicket {
  const initialMsg: SupportTicketMessage = {
    id: `${persona.ticketId}-M1`,
    senderRole: 'user',
    senderId: persona.userId,
    senderName: persona.userName,
    text: persona.message,
    createdAt: createdAtIso,
  };

  return {
    id: persona.ticketId,
    userId: persona.userId,
    userName: persona.userName,
    userEmail: persona.userEmail,
    userPhone: persona.userPhone,
    subject: persona.subject,
    message: persona.message,
    status: 'open',
    read: false,
    seenByStaff: false,
    createdAt: createdAtIso,
    lastActivityAt: createdAtIso,
    messages: [initialMsg],
    evalSlot: persona.slot,
    evalDayKey: persona.dayKey,
    evalDayIndex: persona.dayIndex,
    evalKind: persona.kind,
    evalFollowUpText: persona.followUpText,
    evalFollowUpSent: false,
  };
}

/**
 * Strictly idempotent one-time user follow-up reply (e.g. "Ok thanks") after a staff reply.
 */
export function buildFollowUpUserMessageForTicket(
  ticket: SupportTicket,
  nowIso: string
): SupportTicketMessage | null {
  if (!ticket || ticket.status === 'resolved') return null;
  if (!ticket.evalFollowUpText || !ticket.evalFollowUpText.trim()) return null;
  if (ticket.evalFollowUpSent === true) return null;

  return {
    id: `${ticket.id}-FU-${Date.now().toString(36).toUpperCase()}`,
    senderRole: 'user',
    senderId: ticket.userId,
    senderName: ticket.userName,
    text: ticket.evalFollowUpText.trim(),
    createdAt: nowIso,
  };
}

export interface EvalBatchProgressSummary {
  days: SosEvalDaySummaryRow[]; // All 7 rolling days (2026-12-26 .. 2027-01-01)
  activeDay: SosEvalDaySummaryRow | null; // Current PKT day (never 0/0 on 2026-12-26)
  totalReleased: number;
  totalCap: number; // 430
  evalBatchSolvedCount: number;
  totalSolvedAllStaff: number;
  isScheduleWindowActiveNow: boolean;
  windowStatusKind: 'active_window' | 'upcoming_today' | 'after_window' | 'before_start' | 'completed';
  pktDateNow: string;
  activeDate: string;
  batchRunKey: string;
  nextScheduledAtMs: number | null;
}

/**
 * Summarizes live 7-day rolling (430-ticket) queue progress across 2026-12-26 .. 2027-01-01.
 */
export function summarizeEvalBatchProgress(params: {
  batchState: SosEvaluationBatchState | null;
  tickets: SupportTicket[];
  staffMembers: UserAccount[];
  nowMs?: number;
}): EvalBatchProgressSummary {
  const { batchState, tickets, staffMembers, nowMs = Date.now() } = params;
  const isLegacy = isLegacyOrDifferentBatchState(batchState);

  const releasedSlots =
    !isLegacy && Array.isArray(batchState?.releasedSlots)
      ? batchState!.releasedSlots.filter((s) => Number.isInteger(s) && s >= 1 && s <= SOS_EVAL_TOTAL_CAP)
      : [];
  const uniqueReleasedSet = new Set<number>(releasedSlots);

  const pktDateNow = getPktDateString(nowMs);
  const todayConfig = getDayScheduleConfigForDate(pktDateNow);
  const isScheduleWindowActiveNow = isWithinSosEvalScheduleWindow(nowMs);

  const ticketById = new Map<string, SupportTicket>();
  for (const t of tickets) {
    ticketById.set(t.id, t);
  }

  const days: SosEvalDaySummaryRow[] = SOS_EVAL_7DAY_SCHEDULE.map((dayCfg) => {
    let releasedCount = 0;
    let solvedCount = 0;

    for (let slot = dayCfg.startSlot; slot <= dayCfg.endSlot; slot++) {
      const persona = SOS_EVAL_PERSONAS[slot - 1];
      const liveTicket = persona ? ticketById.get(persona.ticketId) : undefined;
      if (uniqueReleasedSet.has(slot) || liveTicket) {
        releasedCount += 1;
      }
      if (liveTicket && liveTicket.status === 'resolved') {
        solvedCount += 1;
      }
    }

    releasedCount = Math.min(dayCfg.cap, releasedCount);
    solvedCount = Math.min(dayCfg.cap, solvedCount);

    const bounds = getDayWindowBoundsMs(dayCfg);
    let status: SosEvalDaySummaryRow['status'];
    if (releasedCount >= dayCfg.cap && solvedCount >= dayCfg.cap) {
      status = 'completed';
    } else if (pktDateNow < dayCfg.date) {
      status = 'future';
    } else if (pktDateNow > dayCfg.date) {
      status = releasedCount >= dayCfg.cap ? 'completed' : 'past';
    } else if (nowMs < bounds.startMs) {
      status = 'upcoming_today';
    } else if (nowMs <= bounds.endMs) {
      status = 'active_window';
    } else {
      status = releasedCount >= dayCfg.cap ? 'completed' : 'after_window';
    }

    return {
      dayIndex: dayCfg.dayIndex,
      date: dayCfg.date,
      labelEn: dayCfg.labelEn,
      labelUr: dayCfg.labelUr,
      timeRangePkt: `${dayCfg.startTimePkt}–${dayCfg.endTimePkt}`,
      cap: dayCfg.cap,
      releasedCount,
      solvedCount,
      status,
    };
  });

  const activeDay =
    days.find((d) => d.date === pktDateNow) ||
    days.find((d) => d.status === 'active_window') ||
    days.find((d) => d.status === 'future') ||
    days[days.length - 1] ||
    null;

  const totalReleased = Math.min(
    SOS_EVAL_TOTAL_CAP,
    days.reduce((sum, d) => sum + d.releasedCount, 0)
  );
  const evalBatchSolvedCount = days.reduce((sum, d) => sum + d.solvedCount, 0);

  const totalSolvedAllStaff = staffMembers.reduce(
    (sum, s) => sum + Math.max(0, Number(s.staffSolvedTicketsCount ?? 0)),
    0
  );

  let windowStatusKind: EvalBatchProgressSummary['windowStatusKind'];
  if (pktDateNow < SOS_EVAL_ACTIVE_DATE) {
    windowStatusKind = 'before_start';
  } else if (pktDateNow > SOS_EVAL_END_DATE) {
    windowStatusKind = 'completed';
  } else if (totalReleased >= SOS_EVAL_TOTAL_CAP && evalBatchSolvedCount >= SOS_EVAL_TOTAL_CAP) {
    windowStatusKind = 'completed';
  } else if (isScheduleWindowActiveNow) {
    windowStatusKind = 'active_window';
  } else if (todayConfig) {
    const todayBounds = getDayWindowBoundsMs(todayConfig);
    windowStatusKind = nowMs < todayBounds.startMs ? 'upcoming_today' : 'after_window';
  } else {
    windowStatusKind = 'completed';
  }

  const plan = planDueEvaluationReleases({ batchState, nowMs });

  return {
    days,
    activeDay,
    totalReleased,
    totalCap: SOS_EVAL_TOTAL_CAP,
    evalBatchSolvedCount,
    totalSolvedAllStaff,
    isScheduleWindowActiveNow,
    windowStatusKind,
    pktDateNow,
    activeDate: todayConfig?.date || SOS_EVAL_ACTIVE_DATE,
    batchRunKey: SOS_EVAL_BATCH_RUN_KEY,
    nextScheduledAtMs: plan.nextScheduledAtMs,
  };
}

/**
 * Formats a compact live countdown string (e.g. "03:45" or "1h 12m") for the next auto-release.
 */
export function formatNextReleaseCountdown(
  nextScheduledAtMs: number | null | undefined,
  nowMs: number
): string {
  if (!nextScheduledAtMs || !Number.isFinite(nextScheduledAtMs)) return '';
  const diffSec = Math.max(0, Math.ceil((nextScheduledAtMs - nowMs) / 1000));
  if (diffSec === 0) return 'Due now';
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Builds the Staff SOS Performance Leaderboard sorted strictly from highest
 * Total SOS Solved count to lowest, earning Rs. 50 per solved ticket.
 */
export function buildStaffSosLeaderboard(
  staffMembers: UserAccount[],
  tickets: SupportTicket[]
): StaffLeaderboardEntry[] {
  const evalSolvedByStaff = new Map<string, number>();
  const resolvedBonusByStaff = new Map<string, { count: number; sumPkr: number }>();
  for (const t of tickets) {
    if (t.status === 'resolved') {
      const solverId = (t.solvedByStaffId || t.assignedStaffId || '').trim().toLowerCase();
      if (solverId) {
        const prev = resolvedBonusByStaff.get(solverId) || { count: 0, sumPkr: 0 };
        const ticketBonus =
          Number(t.sosBonusAmountPkr) > 0
            ? Math.round(Number(t.sosBonusAmountPkr))
            : STAFF_SOS_SOLVED_BONUS_PKR;
        resolvedBonusByStaff.set(solverId, {
          count: prev.count + 1,
          sumPkr: prev.sumPkr + ticketBonus,
        });
        if (
          SOS_EVAL_TICKET_ID_SET.has(t.id) ||
          (typeof t.evalSlot === 'number' && t.evalKind === 'rolling_7day_2026_12_26')
        ) {
          evalSolvedByStaff.set(solverId, (evalSolvedByStaff.get(solverId) || 0) + 1);
        }
      }
    }
  }

  const rows = staffMembers
    .filter((s) => s.role === 'staff')
    .map((s) => {
      const key = (s.id || '').trim().toLowerCase();
      const totalSosSolvedCount = Math.max(0, Math.round(Number(s.staffSolvedTicketsCount ?? 0) || 0));
      const observed = resolvedBonusByStaff.get(key) || { count: 0, sumPkr: 0 };
      const unmatchedCount = Math.max(0, totalSosSolvedCount - observed.count);
      const totalSosBonusEarnedPkr = observed.sumPkr + unmatchedCount * STAFF_SOS_SOLVED_BONUS_PKR;
      const currentSosWalletBalancePkr = Math.max(
        0,
        Math.round(Number(s.staffSosWalletBalance ?? 0) || 0)
      );
      const evalBatchSolvedCount = evalSolvedByStaff.get(key) || 0;

      return {
        staffId: s.id,
        fullName: s.fullName || s.email || 'Staff Member',
        email: s.email || '',
        phone: s.phone || '',
        referralCode: s.referralCode || '',
        isActive: isStaffAccountActive(s),
        totalSosSolvedCount,
        totalSosBonusEarnedPkr,
        currentSosWalletBalancePkr,
        evalBatchSolvedCount,
        sosRewardRate: resolveStaffSosRewardRate(s),
        dailySosQuota: normalizeDailySosQuota(s.dailySosQuota),
        rank: 0,
      };
    });

  rows.sort((a, b) => {
    if (b.totalSosSolvedCount !== a.totalSosSolvedCount) {
      return b.totalSosSolvedCount - a.totalSosSolvedCount;
    }
    if (b.evalBatchSolvedCount !== a.evalBatchSolvedCount) {
      return b.evalBatchSolvedCount - a.evalBatchSolvedCount;
    }
    if (b.totalSosBonusEarnedPkr !== a.totalSosBonusEarnedPkr) {
      return b.totalSosBonusEarnedPkr - a.totalSosBonusEarnedPkr;
    }
    if (a.isActive !== b.isActive) {
      return a.isActive ? -1 : 1;
    }
    return a.fullName.localeCompare(b.fullName);
  });

  return rows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}
