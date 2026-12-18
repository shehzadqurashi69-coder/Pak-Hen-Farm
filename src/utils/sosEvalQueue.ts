/**
 * Pak Hen Farm - Pure 7-Day Staggered Automated SOS Evaluation Queue Logic
 *
 * Zero React/Firebase runtime dependencies — 100% deterministic & unit-tested via node:test:
 * - Strict 7-day schedule (2026-12-18 through 2026-12-24) with daily caps strictly between 32 and 50:
 *   Day 1 (2026-12-18): 40 | Day 2 (2026-12-19): 50 | Day 3 (2026-12-20): 32 | Day 4 (2026-12-21): 44
 *   Day 5 (2026-12-22): 36 | Day 6 (2026-12-23): 48 | Day 7 (2026-12-24): 35 (Total = 285)
 * - Active Window strictly 12:00 PM to 11:00 PM PKT (UTC+5) every day (11 hours = 660 mins)
 * - Anti-pattern natural spacing with randomized inter-arrival gaps (>= 4 mins) + 2-3 quiet pauses/day
 * - Anti-bulk-dump guard: releases at most 1 due ticket per sync with >= 4 min live cooldown,
 *   never backfills past days, never pre-releases future days
 * - 285 completely distinct Pakistani personas (names, 03xx-xxxxxxx phones, Gmail, Roman Urdu queries)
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
import { STAFF_SOS_SOLVED_BONUS_PKR, isStaffAccountActive } from './staffRules';

export const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
export const DEFAULT_SCHEDULE_SEED = 'pakhen-7day-eval-2026-12-18';
export const MIN_SLOT_GAP_MS = 4 * 60 * 1000; // Minimum 4 minutes between consecutive scheduled slots
export const MIN_LIVE_DRIP_GAP_MS = 4 * 60 * 1000; // Minimum 4 minutes between consecutive live releases
export const SOS_EVAL_TICKET_ID_PREFIX = 'SOS-PK7D';

export const SOS_EVAL_7DAY_SCHEDULE: readonly SosEvalDayScheduleConfig[] = [
  {
    dayIndex: 1,
    date: '2026-12-18',
    labelEn: 'Day 1 (Dec 18)',
    labelUr: 'دن 1 (18 دسمبر)',
    cap: 40,
    startSlot: 1,
    endSlot: 40,
  },
  {
    dayIndex: 2,
    date: '2026-12-19',
    labelEn: 'Day 2 (Dec 19)',
    labelUr: 'دن 2 (19 دسمبر)',
    cap: 50,
    startSlot: 41,
    endSlot: 90,
  },
  {
    dayIndex: 3,
    date: '2026-12-20',
    labelEn: 'Day 3 (Dec 20)',
    labelUr: 'دن 3 (20 دسمبر)',
    cap: 32,
    startSlot: 91,
    endSlot: 122,
  },
  {
    dayIndex: 4,
    date: '2026-12-21',
    labelEn: 'Day 4 (Dec 21)',
    labelUr: 'دن 4 (21 دسمبر)',
    cap: 44,
    startSlot: 123,
    endSlot: 166,
  },
  {
    dayIndex: 5,
    date: '2026-12-22',
    labelEn: 'Day 5 (Dec 22)',
    labelUr: 'دن 5 (22 دسمبر)',
    cap: 36,
    startSlot: 167,
    endSlot: 202,
  },
  {
    dayIndex: 6,
    date: '2026-12-23',
    labelEn: 'Day 6 (Dec 23)',
    labelUr: 'دن 6 (23 دسمبر)',
    cap: 48,
    startSlot: 203,
    endSlot: 250,
  },
  {
    dayIndex: 7,
    date: '2026-12-24',
    labelEn: 'Day 7 (Dec 24)',
    labelUr: 'دن 7 (24 دسمبر)',
    cap: 35,
    startSlot: 251,
    endSlot: 285,
  },
] as const;

export const SOS_EVAL_TOTAL_CAP = SOS_EVAL_7DAY_SCHEDULE.reduce((sum, d) => sum + d.cap, 0); // 285

export interface SosEvalPersona {
  slot: number; // 1..285
  dayIndex: number; // 1..7
  dayKey: string; // YYYY-MM-DD
  kind: 'staggered_7day';
  ticketId: string; // e.g. SOS-PK7D001A
  userId: string; // e.g. USR-PK7D001A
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

// ---------------- 285 UNIQUE PAKISTANI PERSONAS ----------------

const FEMALE_FIRST_NAMES = [
  'Soni', 'Javeria', 'Ayesha', 'Hina', 'Zainab', 'Sana', 'Mahnoor', 'Nimra', 'Iqra', 'Komal',
  'Sadia', 'Rabia', 'Sidra', 'Mehwish', 'Kiran', 'Bushra', 'Anam', 'Laiba', 'Amina', 'Maryam',
  'Sobia', 'Farah', 'Shumaila', 'Saba', 'Hira', 'Noreen', 'Ayesha', 'Fiza', 'Madiha', 'Nadia',
  'Kinza', 'Areeba', 'Rimsha', 'Saira', 'Lubna', 'Samina', 'Uzma', 'Tahira', 'Asma', 'Rukhsar',
];

const MALE_FIRST_NAMES = [
  'Shehzad', 'Usman', 'Bilal', 'Hamza', 'Tariq', 'Kamran', 'Fahad', 'Adnan', 'Daniyal', 'Zeeshan',
  'Waqas', 'Imran', 'Yasir', 'Farhan', 'Noman', 'Arslan', 'Kashif', 'Junaid', 'Rizwan', 'Haris',
  'Umair', 'Adeel', 'Naveed', 'Asif', 'Saad', 'Awais', 'Taimoor', 'Shahid', 'Faisal', 'Zain',
  'Hassan', 'Mubashir', 'Waleed', 'Salman', 'Atif', 'Ahsan', 'Raza', 'Qasim', 'Sajid', 'Waseem',
];

const PAK_SURNAMES = [
  'Malik', 'Tariq', 'Raza', 'Siddiqui', 'Qureshi', 'Chaudhary', 'Sheikh', 'Mirza', 'Butt', 'Abbasi',
  'Awan', 'Cheema', 'Gondal', 'Bhatti', 'Hashmi', 'Kazmi', 'Gillani', 'Farooq', 'Nadeem', 'Javed',
  'Akram', 'Iqbal', 'Nawaz', 'Latif', 'Khalid', 'Saeed', 'Ansari', 'Habib', 'Ashraf', 'Mehmood',
  'Yousaf', 'Haider', 'Kamal', 'Sohail', 'Rehman', 'Akhtar', 'Mansoor', 'Kausar', 'Baig', 'Dar',
  'Warraich', 'Bajwa', 'Sandhu', 'Virik', 'Khattak', 'Afridi', 'Yousafzai', 'Jadoon', 'Khokhar', 'Lodhi',
  'Gill', 'Rana', 'Toor', 'Mughal', 'Satti', 'Kiani', 'Chohan', 'Rathore', 'Dogar', 'Bhutta',
];

const PAK_PREFIXES = [
  '0300', '0301', '0302', '0303', '0304', '0305', '0306', '0307', '0308', '0309',
  '0310', '0311', '0312', '0313', '0314', '0315', '0316', '0317', '0318', '0321',
  '0322', '0323', '0324', '0331', '0332', '0333', '0334', '0335', '0336', '0341',
  '0342', '0343', '0344', '0345', '0346', '0347',
];

const PAK_CITIES = [
  'Lahore', 'Karachi', 'Rawalpindi', 'Faisalabad', 'Multan', 'Sargodha', 'Gujranwala',
  'Sialkot', 'Peshawar', 'Islamabad', 'Bahawalpur', 'Sahiwal', 'Jhang', 'Gujrat',
  'Hyderabad', 'Okara', 'Mardan', 'Abbottabad', 'Rahim Yar Khan', 'Sheikhupura',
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
  const walletNum = ctx.slot * 175 + 1250;
  const walletAmt = walletNum.toLocaleString();
  const trxSuffix = String(4100 + ((ctx.slot * 73) % 5800));
  const trxPrefix = ['884', '912', '775', '639', '541', '428', '319'][ctx.slot % 7];

  const categoryIndex = ctx.slot % 15;
  switch (categoryIndex) {
    case 0:
      return {
        subject: `${ctx.gateway} Withdraw Pending Rs. ${ctx.withdrawAmt.toLocaleString()} (${ctx.city})`,
        message: `${g}, maine ${ctx.city} se ${ctx.hoursAgo} ghante pehle Rs. ${ctx.withdrawAmt.toLocaleString()} ka withdraw ${ctx.gateway} par lagaya tha lekin abhi tak Pending show ho raha hai. Please status check kar ke clear karwa dein.`,
      };
    case 1:
      return {
        subject: `${ctx.gateway} Withdraw Limit For Rs. ${walletAmt} (${ctx.city})`,
        message: `${g}, main apna Rs. ${walletAmt} wallet balance nikalna ${verbChahta} hoon. Kya ${ctx.gateway} se daily withdraw limit aur payout clearing time bata sakte hain?`,
      };
    case 2:
      return {
        subject: `Rejected Rs. ${ctx.withdrawAmt.toLocaleString()} ${ctx.gateway} Payout (${ctx.city})`,
        message: `${g}, kal mera Rs. ${ctx.withdrawAmt.toLocaleString()} wala ${ctx.gateway} withdraw title mismatch ki wajah se reject ho gaya tha. Wallet mein wapas rakam kab tak show hoti hai?`,
      };
    case 3:
      return {
        subject: `${ctx.hensCount} Hens Order TrxID ${trxPrefix}${trxSuffix} (${ctx.shedId})`,
        message: `${g}, main ${ctx.hensCount} murgiyon wala package (Rs. ${ctx.pkgAmt.toLocaleString()}) buy karna ${verbChahta} hoon. Payment bhejne ke baad TrxID ${trxPrefix}***${trxSuffix} upload kar di hai, ${ctx.shedId} mein kab tak active hoga?`,
      };
    case 4:
      return {
        subject: `${ctx.gateway} Slip Upload Help — Rs. ${ctx.withdrawAmt.toLocaleString()} (${ctx.city})`,
        message: `${g}, main ${ctx.city} se ${ctx.hensCount} hens package (Rs. ${ctx.withdrawAmt.toLocaleString()} order) ke liye ${ctx.gateway} receipt screenshot upload kar ${verbRaha} hoon to size error aa raha hai. Kitne MB tak slip accept hoti hai?`,
      };
    case 5:
      return {
        subject: `${ctx.shedId} Profit Share On Rs. ${ctx.withdrawAmt.toLocaleString()} (${ctx.hensCount} Hens)`,
        message: `${g}, mere ${ctx.hensCount} hens ${ctx.shedId} mein active hain aur aaj wallet mein Rs. ${ctx.withdrawAmt.toLocaleString()} jama hain. Kya rozana farm entry ke baad 50/50 profit hisab khud hi update hota hai?`,
      };
    case 6:
      return {
        subject: `Switch ${ctx.gateway} To ${ctx.altGateway} (Rs. ${ctx.withdrawAmt.toLocaleString()} • ${ctx.city})`,
        message: `${g}, meri purani ${ctx.gateway} sim ${ctx.city} mein band ho gai hai is liye ab main Rs. ${ctx.withdrawAmt.toLocaleString()} withdraw ke liye naya ${ctx.altGateway} number lock karwana ${verbChahta} hoon. Kya Admin account unlock kar dega?`,
      };
    case 7:
      return {
        subject: `Wallet Sync Check For Rs. ${walletAmt} (${ctx.city})`,
        message: `${g}, jab ${ctx.city} mein mera mobile network slow hota hai to dashboard par syncing likha aata hai. Mera live balance Rs. ${walletAmt} database mein bilkul safe rehta hai na?`,
      };
    case 8:
      return {
        subject: `${ctx.gateway} Account Title Mismatch (${ctx.city} • Rs. ${walletAmt})`,
        message: `${g}, mera ${ctx.gateway} account mere walid ke CNIC par bana hai lekin app par mera naam alag hai. Kya main withdraw form mein unka exact account title likh sakta hoon?`,
      };
    case 9:
      return {
        subject: `${ctx.refCount} Referral Bonus On Rs. ${ctx.withdrawAmt.toLocaleString()} (${ctx.city})`,
        message: `${g}, mere ${ctx.refCount} dost mere invite code se join hue hain aur ek ne aaj ${ctx.hensCount} hens package (Rs. ${ctx.withdrawAmt.toLocaleString()}) liya hai. Referral commission wallet mein order approve hone par add hoga kya?`,
      };
    case 10:
      return {
        subject: `My Agency 30% Rule & Rs. ${walletAmt} Query (${ctx.city})`,
        message: `${g}, main ${ctx.city} se hoon aur mere wallet mein Rs. ${walletAmt} hain. Main My Agency Rs. 5,000 fee ke sath join karna ${verbChahta} hoon taa ke 30% commission mile, har hafte kitni invited purchase honi zaroori hai?`,
      };
    case 11:
      return {
        subject: `WhatsApp Invite Link — ${ctx.refCount} Friends (Rs. ${ctx.withdrawAmt.toLocaleString()} • ${ctx.city})`,
        message: `${g}, main ${ctx.city} se apne ${ctx.refCount} rishtedaron ko WhatsApp par invite link bhejta hoon aur unhone Rs. ${ctx.withdrawAmt.toLocaleString()} ka package dekh liya hai. Registration page par referral code khud fill hota hai ya type karna parega?`,
      };
    case 12:
      return {
        subject: `Home Screen App Install (${ctx.city} • ${ctx.gateway} / Rs. ${walletAmt})`,
        message: `${g}, main ${ctx.city} mein Chrome par Pak Hen Farm use kar ${verbRaha} hoon aur mera ${ctx.gateway} account linked hai (wallet Rs. ${walletAmt}). Mobile ki home screen par seedha app icon kaise install hoga?`,
      };
    case 13:
      return {
        subject: `Urdu Mode & ${ctx.shedId} Medical Fee Rs. ${walletAmt}`,
        message: `${g}, meri family Urdu mein dashboard dekhna chahti hai aur mujhe ${ctx.shedId} ka vaccine/medical fee alert bhi aaya hai. Kya Rs. ${walletAmt} main wallet se medical fee pay ho sakti hai?`,
      };
    default:
      return {
        subject: `Capital Exit For ${ctx.hensCount} Hens / Rs. ${walletAmt} (${ctx.shedId})`,
        message: `${g}, mere paas ${ctx.hensCount} active hens hain (${ctx.shedId}) aur Rs. ${walletAmt} wallet mein hain. Agar main 2 mahine ka capital exit notice doon to kya us doran ka profit ya loss final settlement mein adjust hota hai?`,
      };
  }
}

function buildAll285Personas(): readonly SosEvalPersona[] {
  const list: SosEvalPersona[] = [];
  const usedNames = new Set<string>();
  const usedEmails = new Set<string>();
  const usedPhones = new Set<string>();

  const uniqueFemaleFirsts = Array.from(new Set(FEMALE_FIRST_NAMES));
  const uniqueMaleFirsts = Array.from(new Set(MALE_FIRST_NAMES));
  const gateways = ['JazzCash', 'Easypaisa', 'SadaPay', 'Nayapay', 'UPaisa', 'Meezan Bank', 'HBL'];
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
  const sheds = ['Shed-101', 'Shed-102', 'Shed-103', 'Shed-104', 'Shed-105'];

  let globalSlot = 0;

  for (const dayCfg of SOS_EVAL_7DAY_SCHEDULE) {
    for (let dayOffset = 0; dayOffset < dayCfg.cap; dayOffset++) {
      globalSlot += 1;
      const isFemale = globalSlot % 2 === 1;
      const firstPool = isFemale ? uniqueFemaleFirsts : uniqueMaleFirsts;

      // Deterministic collision-free name selection across all 285 slots
      let firstName = firstPool[(globalSlot * 7 + dayCfg.dayIndex * 3) % firstPool.length];
      let surname = PAK_SURNAMES[(globalSlot * 11 + Math.floor(globalSlot / firstPool.length)) % PAK_SURNAMES.length];
      let fullName = `${firstName} ${surname}`;
      let attempt = 0;
      while (usedNames.has(fullName.toLowerCase())) {
        attempt += 1;
        firstName = firstPool[(globalSlot * 7 + attempt * 5) % firstPool.length];
        surname = PAK_SURNAMES[(globalSlot * 11 + attempt * 13) % PAK_SURNAMES.length];
        fullName = `${firstName} ${surname}`;
      }
      usedNames.add(fullName.toLowerCase());

      // Unique Gmail address
      const cleanFirst = firstName.toLowerCase().replace(/[^a-z]/g, '');
      const cleanLast = surname.toLowerCase().replace(/[^a-z]/g, '');
      let emailNum = 10 + ((globalSlot * 17) % 89);
      let email = `${cleanFirst}.${cleanLast}${emailNum}@gmail.com`;
      while (usedEmails.has(email)) {
        emailNum += 1;
        email = `${cleanFirst}.${cleanLast}${emailNum}@gmail.com`;
      }
      usedEmails.add(email);

      // Unique 03XX-XXXXXXX Pakistani phone number
      const prefix = PAK_PREFIXES[(globalSlot * 5 + dayOffset) % PAK_PREFIXES.length];
      let subscriber = 1000000 + ((globalSlot * 29791 + 13579) % 8999999);
      let phone = `${prefix}-${String(subscriber).padStart(7, '0')}`;
      while (usedPhones.has(phone)) {
        subscriber += 7;
        phone = `${prefix}-${String(subscriber).padStart(7, '0')}`;
      }
      usedPhones.add(phone);

      const city = PAK_CITIES[(globalSlot * 3 + dayCfg.dayIndex) % PAK_CITIES.length];
      const gateway = gateways[globalSlot % gateways.length];
      const altGateway = gateways[(globalSlot + 2) % gateways.length];
      const pkg = packageOptions[globalSlot % packageOptions.length];
      const shedId = sheds[globalSlot % sheds.length];
      const withdrawAmt = 700 + Math.floor((globalSlot - 1) / 15) * 150 + ((globalSlot * 25) % 140);
      const hoursAgo = 2 + (globalSlot % 7);
      const greeting = greetings[(globalSlot + dayCfg.dayIndex) % greetings.length];
      const refCount = 1 + (globalSlot % 9);

      const { subject, message } = buildUniqueQueryForSlot({
        slot: globalSlot,
        dayIndex: dayCfg.dayIndex,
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
      const checkHash = (hashStringToUint32(`${dayCfg.date}:${globalSlot}`) % 90 + 10).toString();

      list.push({
        slot: globalSlot,
        dayIndex: dayCfg.dayIndex,
        dayKey: dayCfg.date,
        kind: 'staggered_7day',
        ticketId: `${SOS_EVAL_TICKET_ID_PREFIX}${slotPad}${codeChar}${checkHash}`,
        userId: `USR-PK7D${slotPad}${codeChar}`,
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

export const SOS_EVAL_PERSONAS: readonly SosEvalPersona[] = buildAll285Personas();

export const SOS_EVAL_TICKET_ID_SET: ReadonlySet<string> = new Set(
  SOS_EVAL_PERSONAS.map((p) => p.ticketId)
);

// ---------------- PKT TIME & WINDOW HELPERS ----------------

/**
 * Formats a UTC epoch ms timestamp into PKT (UTC+5) YYYY-MM-DD string.
 */
export function getPktDateString(nowMs: number): string {
  const pktDate = new Date(nowMs + PKT_OFFSET_MS);
  const year = pktDate.getUTCFullYear();
  const month = String(pktDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(pktDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDayConfigByDate(dateStr: string): SosEvalDayScheduleConfig | null {
  return SOS_EVAL_7DAY_SCHEDULE.find((d) => d.date === dateStr) || null;
}

export function getDayWindowBoundsMs(dateStr: string): { startMs: number; endMs: number } {
  return {
    startMs: Date.parse(`${dateStr}T12:00:00+05:00`),
    endMs: Date.parse(`${dateStr}T23:00:00+05:00`),
  };
}

/**
 * Returns true ONLY on an active 7-day evaluation date (2026-12-18..2026-12-24)
 * between 12:00 PM and 11:00 PM PKT (UTC+5).
 */
export function isWithinSosEvalScheduleWindow(nowMs: number): boolean {
  const pktDate = getPktDateString(nowMs);
  const dayCfg = getDayConfigByDate(pktDate);
  if (!dayCfg) return false;
  const { startMs, endMs } = getDayWindowBoundsMs(pktDate);
  return nowMs >= startMs && nowMs <= endMs;
}

/**
 * Generates deterministic, anti-pattern staggered timestamps across 12:00 PM – 11:00 PM PKT
 * for every slot in a given day:
 * - Guaranteed >= 4 minutes between any two consecutive slots on that day
 * - Includes 2-3 randomized quiet pauses (~26-42 mins) and variable gaps (~5-22 mins)
 *   so staff never observe a rigid 1-minute wave or simultaneous dump
 */
export function buildDaySlotTimestampsMs(
  dayCfg: SosEvalDayScheduleConfig,
  scheduleSeed: string = DEFAULT_SCHEDULE_SEED
): Map<number, number> {
  const result = new Map<number, number>();
  const { startMs, endMs } = getDayWindowBoundsMs(dayCfg.date);
  const count = dayCfg.cap;
  if (count <= 0) return result;

  const rng = createMulberry32(hashStringToUint32(`${scheduleSeed}:${dayCfg.date}`));
  // First ticket arrives 3..11 mins after 12:00 PM; last ends 4..11 mins before 11:00 PM
  const startMarginMs = Math.round((3 + rng() * 8) * 60 * 1000);
  const endMarginMs = Math.round((4 + rng() * 7) * 60 * 1000);
  const firstMs = startMs + startMarginMs;
  const lastMs = Math.max(firstMs + (count - 1) * MIN_SLOT_GAP_MS, endMs - endMarginMs);

  if (count === 1) {
    result.set(dayCfg.startSlot, firstMs);
    return result;
  }

  const gapCount = count - 1;
  const pauseIndexes = new Set<number>([
    Math.max(2, Math.floor(gapCount * (0.22 + rng() * 0.1))),
    Math.max(4, Math.floor(gapCount * (0.52 + rng() * 0.1))),
    Math.min(gapCount - 2, Math.floor(gapCount * (0.78 + rng() * 0.08))),
  ]);

  const weights: number[] = [];
  for (let i = 0; i < gapCount; i++) {
    if (pauseIndexes.has(i)) {
      weights.push(2.4 + rng() * 1.1); // Natural quiet pause
    } else {
      weights.push(0.3 + rng() * 1.45); // Randomized normal spacing
    }
  }

  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
  const minReservedMs = gapCount * MIN_SLOT_GAP_MS;
  const extraSpanMs = Math.max(0, lastMs - firstMs - minReservedMs);

  let cursorMs = firstMs;
  result.set(dayCfg.startSlot, cursorMs);

  for (let i = 0; i < gapCount; i++) {
    const gapMs = MIN_SLOT_GAP_MS + Math.round((weights[i] / totalWeight) * extraSpanMs);
    cursorMs += gapMs;
    const clampedMs = Math.min(endMs - 60 * 1000, cursorMs);
    result.set(dayCfg.startSlot + i + 1, clampedMs);
  }

  return result;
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
 * Computes strictly idempotent, cap-enforced, anti-bulk-dump release plan for `nowMs`:
 * - Releases ONLY on active dates (2026-12-18..2026-12-24) between 12:00 PM and 11:00 PM PKT
 * - Never dumps past missed days, never releases future days
 * - Enforces each day's strict cap (40, 50, 32, 44, 36, 48, 35)
 * - Releases AT MOST 1 due slot per sync, respecting a minimum 4-minute live drip cooldown
 */
export function planDueEvaluationReleases(params: {
  batchState: SosEvaluationBatchState | null;
  nowMs: number;
}): EvalReleasePlan {
  const { batchState, nowMs } = params;

  const isLegacyBatch = Boolean(batchState && batchState.scheduleMode !== '7day_staggered');
  const shouldInitOrUpgradeBatchDoc = !batchState || isLegacyBatch;

  if (batchState && batchState.enabled === false) {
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
  const activeDayConfig = getDayConfigByDate(pktDate);

  // If upgrading from legacy Dec 17 batchState, start cleanly with 0 slots from the 7-day 285-slot range
  const alreadyReleased = new Set<number>(
    !isLegacyBatch && Array.isArray(batchState?.releasedSlots)
      ? batchState!.releasedSlots.filter((s) => Number.isInteger(s) && s >= 1 && s <= SOS_EVAL_TOTAL_CAP)
      : []
  );

  if (!activeDayConfig) {
    // Check if there is a future day upcoming (for smart timer scheduling)
    const nextFutureDay = SOS_EVAL_7DAY_SCHEDULE.find((d) => d.date > pktDate);
    const nextScheduledAtMs = nextFutureDay
      ? buildDaySlotTimestampsMs(
          nextFutureDay,
          batchState?.scheduleSeed || DEFAULT_SCHEDULE_SEED
        ).get(nextFutureDay.startSlot) ?? null
      : null;

    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig: null,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs,
    };
  }

  const seed = batchState?.scheduleSeed || DEFAULT_SCHEDULE_SEED;
  const daySchedule = buildDaySlotTimestampsMs(activeDayConfig, seed);
  const { startMs, endMs } = getDayWindowBoundsMs(activeDayConfig.date);

  // Count how many slots for TODAY have already been released (capped strictly to dayCfg.cap)
  let releasedTodayCount = 0;
  for (let slot = activeDayConfig.startSlot; slot <= activeDayConfig.endSlot; slot++) {
    if (alreadyReleased.has(slot)) releasedTodayCount += 1;
  }

  // Find unreleased slots for today
  const unreleasedTodaySlots: number[] = [];
  for (let slot = activeDayConfig.startSlot; slot <= activeDayConfig.endSlot; slot++) {
    if (!alreadyReleased.has(slot)) {
      unreleasedTodaySlots.push(slot);
    }
  }

  // Outside 12:00 PM – 11:00 PM PKT today
  if (nowMs < startMs || nowMs > endMs || releasedTodayCount >= activeDayConfig.cap) {
    let nextScheduledAtMs: number | null = null;
    if (nowMs < startMs && unreleasedTodaySlots.length > 0) {
      nextScheduledAtMs = daySchedule.get(unreleasedTodaySlots[0]) ?? startMs;
    } else if (nowMs > endMs || releasedTodayCount >= activeDayConfig.cap) {
      const nextDay = SOS_EVAL_7DAY_SCHEDULE.find((d) => d.dayIndex === activeDayConfig.dayIndex + 1);
      if (nextDay) {
        nextScheduledAtMs =
          buildDaySlotTimestampsMs(nextDay, seed).get(nextDay.startSlot) ?? null;
      }
    }
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs,
    };
  }

  // Inside active window (12:00 PM – 11:00 PM PKT) on activeDayConfig
  const dueSlots = unreleasedTodaySlots.filter((slot) => {
    const scheduledMs = daySchedule.get(slot) ?? Number.MAX_SAFE_INTEGER;
    return scheduledMs <= nowMs;
  });

  if (dueSlots.length === 0) {
    const nextSlot = unreleasedTodaySlots[0];
    const nextScheduledAtMs = nextSlot ? (daySchedule.get(nextSlot) ?? null) : null;
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig,
      dueSlotsAvailableCount: 0,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs,
    };
  }

  // Anti-Bulk-Dump Cooldown Guard: enforce MIN_LIVE_DRIP_GAP_MS between live releases on same day
  const lastReleasedMs =
    !isLegacyBatch && batchState?.lastTicketReleasedAt
      ? Date.parse(batchState.lastTicketReleasedAt)
      : 0;
  const sameDayAsLast =
    !isLegacyBatch &&
    Boolean(batchState?.lastTicketReleasedAt) &&
    (batchState?.lastTicketReleasedDate === activeDayConfig.date ||
      getPktDateString(lastReleasedMs) === activeDayConfig.date);

  if (sameDayAsLast && Number.isFinite(lastReleasedMs) && nowMs - lastReleasedMs < MIN_LIVE_DRIP_GAP_MS) {
    const cooldownEndMs = lastReleasedMs + MIN_LIVE_DRIP_GAP_MS;
    return {
      shouldInitOrUpgradeBatchDoc,
      activeDayConfig,
      dueSlotsAvailableCount: dueSlots.length,
      slotToRelease: null,
      allSlotsToRelease: [],
      nextScheduledAtMs: cooldownEndMs <= endMs ? cooldownEndMs : null,
    };
  }

  // Release strictly ONLY 1 due slot per sync
  const slotToRelease = dueSlots[0];
  const nextRemainingSlot = unreleasedTodaySlots.find((s) => s !== slotToRelease);
  let nextScheduledAtMs: number | null = null;
  if (nextRemainingSlot) {
    const rawNext = daySchedule.get(nextRemainingSlot) ?? endMs;
    nextScheduledAtMs = Math.max(rawNext, nowMs + MIN_LIVE_DRIP_GAP_MS);
    if (nextScheduledAtMs > endMs) nextScheduledAtMs = null;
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

/**
 * Computes optimal delay in ms before the next scheduled check on Admin/Staff portals.
 * Keeps Firestore reads minimal during quiet pauses while picking up due tickets on time.
 */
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
 * Builds a clean SupportTicket document from an evaluation persona.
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
 * Determines whether a realistic user follow-up reply (e.g. "Ok thanks") should be
 * appended after a staff member replies to an evaluation ticket.
 * Strictly idempotent: fires AT MOST ONCE per ticket, and never on resolved tickets.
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
  days: SosEvalDaySummaryRow[];
  activeDay: SosEvalDaySummaryRow | null;
  totalReleased: number;
  totalCap: number;
  evalBatchSolvedCount: number;
  totalSolvedAllStaff: number;
  isScheduleWindowActiveNow: boolean;
  windowStatusKind: 'active_window' | 'upcoming_today' | 'after_window' | 'before_start' | 'completed';
  pktDateNow: string;
  nextScheduledAtMs: number | null;
}

/**
 * Summarizes live 7-day evaluation batch counts (released vs. solved per day) and total solved across all staff.
 */
export function summarizeEvalBatchProgress(params: {
  batchState: SosEvaluationBatchState | null;
  tickets: SupportTicket[];
  staffMembers: UserAccount[];
  nowMs?: number;
}): EvalBatchProgressSummary {
  const { batchState, tickets, staffMembers, nowMs = Date.now() } = params;
  const isLegacy = Boolean(batchState && batchState.scheduleMode !== '7day_staggered');

  const releasedSlots =
    !isLegacy && Array.isArray(batchState?.releasedSlots)
      ? batchState!.releasedSlots.filter((s) => Number.isInteger(s) && s >= 1 && s <= SOS_EVAL_TOTAL_CAP)
      : [];
  const uniqueReleasedSet = new Set<number>(releasedSlots);

  const pktDateNow = getPktDateString(nowMs);
  const { startMs: todayStartMs, endMs: todayEndMs } = getDayWindowBoundsMs(pktDateNow);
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

    // Clamp to strict daily cap
    releasedCount = Math.min(dayCfg.cap, releasedCount);
    solvedCount = Math.min(dayCfg.cap, solvedCount);

    let status: SosEvalDaySummaryRow['status'];
    if (releasedCount >= dayCfg.cap && solvedCount >= dayCfg.cap) {
      status = 'completed';
    } else if (dayCfg.date < pktDateNow) {
      status = 'past';
    } else if (dayCfg.date > pktDateNow) {
      status = 'future';
    } else if (nowMs < todayStartMs) {
      status = 'upcoming_today';
    } else if (nowMs <= todayEndMs) {
      status = releasedCount >= dayCfg.cap ? 'completed' : 'active_window';
    } else {
      status = 'after_window';
    }

    return {
      dayIndex: dayCfg.dayIndex,
      date: dayCfg.date,
      labelEn: dayCfg.labelEn,
      labelUr: dayCfg.labelUr,
      cap: dayCfg.cap,
      releasedCount,
      solvedCount,
      status,
    };
  });

  const activeDay = days.find((d) => d.date === pktDateNow) || null;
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
  if (pktDateNow < SOS_EVAL_7DAY_SCHEDULE[0].date) {
    windowStatusKind = 'before_start';
  } else if (pktDateNow > SOS_EVAL_7DAY_SCHEDULE[SOS_EVAL_7DAY_SCHEDULE.length - 1].date) {
    windowStatusKind = 'completed';
  } else if (isScheduleWindowActiveNow) {
    windowStatusKind = 'active_window';
  } else if (nowMs < todayStartMs) {
    windowStatusKind = 'upcoming_today';
  } else {
    windowStatusKind = 'after_window';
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
    nextScheduledAtMs: plan.nextScheduledAtMs,
  };
}

/**
 * Builds the Staff SOS Performance Leaderboard sorted strictly from highest
 * Total SOS Solved count to lowest so Admin can pick top performers for permanent hiring.
 */
export function buildStaffSosLeaderboard(
  staffMembers: UserAccount[],
  tickets: SupportTicket[]
): StaffLeaderboardEntry[] {
  const evalSolvedByStaff = new Map<string, number>();
  for (const t of tickets) {
    if (
      t.status === 'resolved' &&
      (SOS_EVAL_TICKET_ID_SET.has(t.id) || (typeof t.evalSlot === 'number' && t.evalKind === 'staggered_7day'))
    ) {
      const solverId = (t.solvedByStaffId || t.assignedStaffId || '').trim();
      if (solverId) {
        evalSolvedByStaff.set(solverId, (evalSolvedByStaff.get(solverId) || 0) + 1);
      }
    }
  }

  const rows = staffMembers
    .filter((s) => s.role === 'staff')
    .map((s) => {
      const totalSosSolvedCount = Math.max(0, Math.round(Number(s.staffSolvedTicketsCount ?? 0) || 0));
      const totalSosBonusEarnedPkr = totalSosSolvedCount * STAFF_SOS_SOLVED_BONUS_PKR;
      const currentSosWalletBalancePkr = Math.max(
        0,
        Math.round(Number(s.staffSosWalletBalance ?? 0) || 0)
      );
      const evalBatchSolvedCount = evalSolvedByStaff.get(s.id) || 0;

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
