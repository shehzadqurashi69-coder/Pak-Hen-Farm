/**
 * Pak Hen Farm - Pure Automated SOS Evaluation & Training Queue Logic
 *
 * Zero React/Firebase runtime dependencies — 100% deterministic & unit-tested via node:test:
 * - Strict 50-ticket total cap: 3 Immediate Test tickets + 47 Scheduled tickets on 2026-12-17
 * - Scheduled window strictly enforced on 2026-12-17 between 11:00 AM and 11:00 PM PKT (UTC+5)
 *   at 1 new ticket per 1 minute (never generates scheduled tickets on any other date)
 * - 50 completely distinct Pakistani user personas (names, 03xx-xxxxxxx phones, Gmail addresses,
 *   natural Roman Urdu / Urdu-English Pak Hen Farm inquiries, and realistic follow-up replies)
 * - Staff SOS Performance Leaderboard builder (sorted highest Total SOS Solved to lowest)
 */

import {
  SosEvaluationBatchState,
  StaffLeaderboardEntry,
  SupportTicket,
  SupportTicketMessage,
  UserAccount,
} from '../types/farm';
import { STAFF_SOS_SOLVED_BONUS_PKR, isStaffAccountActive } from './staffRules';

export const SOS_EVAL_IMMEDIATE_CAP = 3;
export const SOS_EVAL_SCHEDULED_CAP = 47;
export const SOS_EVAL_TOTAL_CAP = SOS_EVAL_IMMEDIATE_CAP + SOS_EVAL_SCHEDULED_CAP; // 50
export const SOS_EVAL_TARGET_PKT_DATE = '2026-12-17';
export const SOS_EVAL_SCHEDULE_START_PKT_MS = Date.parse('2026-12-17T11:00:00+05:00');
export const SOS_EVAL_SCHEDULE_END_PKT_MS = Date.parse('2026-12-17T23:00:00+05:00');
export const SOS_EVAL_INTERVAL_MS = 60 * 1000; // 1 new ticket every 1 minute
export const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

export interface SosEvalPersona {
  slot: number; // 1..50
  kind: 'immediate' | 'scheduled';
  ticketId: string; // Realistic SOS-PK... document ID (indistinguishable from real tickets)
  userId: string; // Realistic USR-PK... ID
  userName: string;
  userPhone: string;
  userEmail: string;
  subject: string;
  message: string;
  followUpText: string;
}

export const SOS_EVAL_PERSONAS: readonly SosEvalPersona[] = [
  // ================= IMMEDIATE BATCH (SLOTS 1..3) =================
  {
    slot: 1,
    kind: 'immediate',
    ticketId: 'SOS-PK7M41N9',
    userId: 'USR-PK4101A',
    userName: 'Soni',
    userPhone: '0300-4128931',
    userEmail: 'soni.malik24@gmail.com',
    subject: 'Withdraw Pending Since Morning',
    message:
      'Assalam o Alaikum bhai, maine subah Rs. 1,200 ka withdraw lagaya tha lekin abhi tak JazzCash mein receive nahi hua. Please check kar ke bata dein kab tak clear hoga.',
    followUpText: 'Ok thanks bhai, intizar karti hoon.',
  },
  {
    slot: 2,
    kind: 'immediate',
    ticketId: 'SOS-PK8R25V3',
    userId: 'USR-PK4102B',
    userName: 'Javeria',
    userPhone: '0312-7845120',
    userEmail: 'javeria.tariq88@gmail.com',
    subject: 'EasyPaisa to JazzCash Account Change',
    message:
      'Salam, mera pehla EasyPaisa account sim block hone ki wajah se band ho gaya hai. Main apna naya JazzCash number profile mein update karwana chahti hoon, kya process hai?',
    followUpText: 'Theek ha shukriya, samajh aa gai.',
  },
  {
    slot: 3,
    kind: 'immediate',
    ticketId: 'SOS-PK9D63W7',
    userId: 'USR-PK4103C',
    userName: 'Shehzad',
    userPhone: '0321-5590214',
    userEmail: 'shehzad.raza71@gmail.com',
    subject: '20 Hens Package Activation Process',
    message:
      'Assalam o Alaikum, main 20 murgiyon wala package buy karna chahta hoon. Payment bhejne ke baad TrxID aur slip kahan upload karni hoti hai aur kitni dair mein active hota hai?',
    followUpText: 'JazakAllah bhai, abhi submit karta hoon.',
  },

  // ================= SCHEDULED BATCH ON 2026-12-17 (SLOTS 4..50) =================
  {
    slot: 4,
    kind: 'scheduled',
    ticketId: 'SOS-PK2F84L6',
    userId: 'USR-PK4104D',
    userName: 'Ayesha',
    userPhone: '0333-9182745',
    userEmail: 'ayesha.siddiqui91@gmail.com',
    subject: 'Minimum Withdraw Limit Guide',
    message:
      'Salam bhai, Pak Hen Farm se kam az kam kitne rupay withdraw ho sakte hain aur payout kitne ghante mein aata hai? Please guide kar dein.',
    followUpText: 'Ok thanks for guiding me!',
  },
  {
    slot: 5,
    kind: 'scheduled',
    ticketId: 'SOS-PK3H19P2',
    userId: 'USR-PK4105E',
    userName: 'Usman',
    userPhone: '0301-6643819',
    userEmail: 'usman.ghani52@gmail.com',
    subject: 'Referral Commission Not Added Yet',
    message:
      'Assalam o Alaikum, mere dost ne aaj mere invite link se 10 hens package liya hai lekin mera invite commission wallet abhi zero dikha raha hai. Order approve hone par milega kya?',
    followUpText: 'Ok thanks intizar krta hon approval ka.',
  },
  {
    slot: 6,
    kind: 'scheduled',
    ticketId: 'SOS-PK5J72K8',
    userId: 'USR-PK4106F',
    userName: 'Bilal',
    userPhone: '0345-2398471',
    userEmail: 'bilal.ahmed109@gmail.com',
    subject: 'Mobile App Home Screen Install Help',
    message:
      'Bhai jan, main Android mobile par Chrome use kar raha hoon. Pak Hen Farm ka app icon home screen par kaise add hoga taa ke bar bar link na kholna pare?',
    followUpText: 'Samajh aa gai thanks bhai!',
  },
  {
    slot: 7,
    kind: 'scheduled',
    ticketId: 'SOS-PK6L34Q5',
    userId: 'USR-PK4107G',
    userName: 'Hina',
    userPhone: '0315-8023946',
    userEmail: 'hina.fatima33@gmail.com',
    subject: 'Daily Profit Timing Inquiry',
    message:
      'Assalam o Alaikum, hamare active hens ka daily farm profit wallet mein kis time credit hota hai aur kya Sunday ko bhi entry hoti hai?',
    followUpText: 'Theek ha shukriya ji.',
  },
  {
    slot: 8,
    kind: 'scheduled',
    ticketId: 'SOS-PK4N51T9',
    userId: 'USR-PK4108H',
    userName: 'Zainab',
    userPhone: '0322-4471820',
    userEmail: 'zainab.noor67@gmail.com',
    subject: 'Forgot Login Password Recovery',
    message:
      'Salam, meri cousin ka password bhool gaya hai aur usay sign in karne mein problem ho rahi hai. Kya Forgot Password se registered phone number par reset ho sakta hai?',
    followUpText: 'Ok thanks, abhi unko bata deti hoon.',
  },
  {
    slot: 9,
    kind: 'scheduled',
    ticketId: 'SOS-PK1P68R4',
    userId: 'USR-PK4109J',
    userName: 'Hamza',
    userPhone: '0302-9931054',
    userEmail: 'hamza.sheikh41@gmail.com',
    subject: 'Deposit TrxID Under Review',
    message:
      'Assalam o Alaikum sir, maine 3 ghante pehle EasyPaisa se Rs. 5,000 bhej kar TrxID submit ki thi, abhi tak pending aa rahi hai. Please thora jaldi check karwa dein.',
    followUpText: 'JazakAllah bhai, shukriya.',
  },
  {
    slot: 10,
    kind: 'scheduled',
    ticketId: 'SOS-PK8S93M2',
    userId: 'USR-PK4110K',
    userName: 'Sana',
    userPhone: '0334-1185732',
    userEmail: 'sana.mirza79@gmail.com',
    subject: 'Wallet Balance Sync Delay on Slow Net',
    message:
      'Salam, jab mera mobile internet slow hota hai to dashboard par syncing likha aata hai. Kya meri rakam bilkul safe rehti hai database mein?',
    followUpText: 'Ok thanks, tasalli ho gai.',
  },
  {
    slot: 11,
    kind: 'scheduled',
    ticketId: 'SOS-PK7T47W1',
    userId: 'USR-PK4111L',
    userName: 'Tariq',
    userPhone: '0346-7520193',
    userEmail: 'tariq.mahmood15@gmail.com',
    subject: '2-Month Capital Exit Notice Question',
    message:
      'Assalam o Alaikum bhai, agar mujhe apni asal sarmaya kari wapas chahiye ho to 2-month capital exit notice kahan se aur kaise submit karna hoga?',
    followUpText: 'Samajh aa gai, bohat shukriya!',
  },
  {
    slot: 12,
    kind: 'scheduled',
    ticketId: 'SOS-PK9V20X6',
    userId: 'USR-PK4112M',
    userName: 'Mahnoor',
    userPhone: '0311-6094382',
    userEmail: 'mahnoor.ali64@gmail.com',
    subject: 'Join Agency 30% Commission Details',
    message:
      'Salam, My Agency join karne ke liye Rs. 5,000 fee main wallet se pay ho sakti hai ya sirf JazzCash merchant ke zariye send karni hogi?',
    followUpText: 'Ok thanks, abhi apply karti hoon.',
  },
  {
    slot: 13,
    kind: 'scheduled',
    ticketId: 'SOS-PK4W85Y3',
    userId: 'USR-PK4113N',
    userName: 'Kamran',
    userPhone: '0305-3318927',
    userEmail: 'kamran.qureshi82@gmail.com',
    subject: 'Shed-101 vs Shed-102 Profit Difference',
    message:
      'Bhai assalam o alaikum, maine dekha mere kuch hens Shed-101 mein hain aur naye Shed-102 mein. Kya har shed ka daily hisab alag hota hai?',
    followUpText: 'Theek ha bhai thanks.',
  },
  {
    slot: 14,
    kind: 'scheduled',
    ticketId: 'SOS-PK6X14Z8',
    userId: 'USR-PK4114P',
    userName: 'Nimra',
    userPhone: '0313-5209461',
    userEmail: 'nimra.zafar29@gmail.com',
    subject: 'Account Verification Document Required?',
    message:
      'Assalam o Alaikum, withdraw lagane ke liye kya CNIC upload karna zaroori hai ya sirf personal bank/wallet title match hona kafi hai?',
    followUpText: 'Ok thanks, clear ho gaya.',
  },
  {
    slot: 15,
    kind: 'scheduled',
    ticketId: 'SOS-PK2Y76B5',
    userId: 'USR-PK4115Q',
    userName: 'Fahad',
    userPhone: '0300-8874129',
    userEmail: 'fahad.mustafa93@gmail.com',
    subject: 'Weekly Agency Purchase Rule Clarification',
    message:
      'Salam sir, meri agency active ho gai hai. Har hafte kam az kam kitne rupay ki invited purchase honi chahiye taa ke 30% status active rahe?',
    followUpText: 'JazakAllah bhai, note kar liya.',
  },
  {
    slot: 16,
    kind: 'scheduled',
    ticketId: 'SOS-PK5Z39C4',
    userId: 'USR-PK4116R',
    userName: 'Iqra',
    userPhone: '0321-7045618',
    userEmail: 'iqra.nadeem48@gmail.com',
    subject: 'Wrong TrxID Entered By Mistake',
    message:
      'Help please! Maine package order mein ghalti se TrxID ka akhri digit galat type kar diya aur ab submit ho gaya hai. Main sahi TrxID kaise update karoon?',
    followUpText: 'Ok thanks, ab sahi slip bhejti hoon.',
  },
  {
    slot: 17,
    kind: 'scheduled',
    ticketId: 'SOS-PK8A62D7',
    userId: 'USR-PK4117S',
    userName: 'Adnan',
    userPhone: '0333-4190852',
    userEmail: 'adnan.siddiq17@gmail.com',
    subject: 'USDT Payment Option Guide',
    message:
      'Assalam o Alaikum, main Dubai mein hota hoon aur USDT TRC-20 se 50 hens lena chahta hoon. Kya USDT rate app par khud bakhud calculate hota hai?',
    followUpText: 'Ok thanks bhai, checkout check karta hoon.',
  },
  {
    slot: 18,
    kind: 'scheduled',
    ticketId: 'SOS-PK3B91E6',
    userId: 'USR-PK4118T',
    userName: 'Komal',
    userPhone: '0312-9462038',
    userEmail: 'komal.rashid55@gmail.com',
    subject: 'Mudarabah 50/50 Agreement Summary',
    message:
      'Salam, main pehli baar invest kar rahi hoon. Kya aap asaan alfaaz mein samjha sakti hain ke 50/50 Mudarabah profit aur loss sharing kaise kaam karti hai?',
    followUpText: 'Samajh aa gai thanks a lot!',
  },
  {
    slot: 19,
    kind: 'scheduled',
    ticketId: 'SOS-PK7C53F9',
    userId: 'USR-PK4119U',
    userName: 'Daniyal',
    userPhone: '0345-6129384',
    userEmail: 'daniyal.hassan74@gmail.com',
    subject: 'Withdrawal Rejected Balance Not Returned?',
    message:
      'Bhai mera kal wala Rs. 2,000 withdraw title mismatch ki wajah se reject hua tha. Mujhe batayein mera balance wallet mein wapas show kahan hoga?',
    followUpText: 'G mil gaya wallet mein, thanks!',
  },
  {
    slot: 20,
    kind: 'scheduled',
    ticketId: 'SOS-PK1D84G2',
    userId: 'USR-PK4120V',
    userName: 'Sadia',
    userPhone: '0301-7392056',
    userEmail: 'sadia.javed36@gmail.com',
    subject: 'Sickness / Medical Fee Alert Explanation',
    message:
      'Assalam o Alaikum, mujhe shed ke liye vaccine/medical alert aaya hai. Agar main wallet se medical fee pay kar doon to kya hens safe rehti hain?',
    followUpText: 'Theek ha shukriya, abhi pay karti hoon.',
  },
  {
    slot: 21,
    kind: 'scheduled',
    ticketId: 'SOS-PK9E27H5',
    userId: 'USR-PK4121W',
    userName: 'Zeeshan',
    userPhone: '0315-4810293',
    userEmail: 'zeeshan.akram88@gmail.com',
    subject: 'Invite Link Copy Not Working on iPhone',
    message:
      'Salam bhai, main iPhone Safari use kar raha hoon aur Invite & Earn wala referral code friends ko WhatsApp par share karna hai. Direct code type karwa sakta hoon register time?',
    followUpText: 'Ok thanks bhai, WhatsApp par code bhej deta hoon.',
  },
  {
    slot: 22,
    kind: 'scheduled',
    ticketId: 'SOS-PK6F40J8',
    userId: 'USR-PK4122X',
    userName: 'Rabia',
    userPhone: '0322-8539140',
    userEmail: 'rabia.bashir12@gmail.com',
    subject: 'Bank Account IBAN For Payout',
    message:
      'Assalam o Alaikum, mere paas EasyPaisa ki limit poori ho gai hai. Kya main apna Meezan Bank account withdraw ke liye lock kar sakti hoon?',
    followUpText: 'Ok thanks, Meezan Bank add karti hoon.',
  },
  {
    slot: 23,
    kind: 'scheduled',
    ticketId: 'SOS-PK4G65K1',
    userId: 'USR-PK4123Y',
    userName: 'Waqas',
    userPhone: '0302-1947625',
    userEmail: 'waqas.iqbal61@gmail.com',
    subject: 'Referral Milestone Bonus Target Inquiry',
    message:
      'Bhai mere 5 active referrals complete ho gaye hain. Referral milestone board par jo extra bonus hota hai wo khud bakhud milta hai ya claim karna parta hai?',
    followUpText: 'Ok done thanks bhai!',
  },
  {
    slot: 24,
    kind: 'scheduled',
    ticketId: 'SOS-PK2H98L4',
    userId: 'USR-PK4124Z',
    userName: 'Sidra',
    userPhone: '0334-6208417',
    userEmail: 'sidra.nawaz27@gmail.com',
    subject: 'Can One Person Have Two Accounts?',
    message:
      'Salam, kya main aur mera bhai ek hi mobile phone par apne alag alag Pak Hen Farm accounts login kar sakte hain ya har user ka apna payout account hona chahiye?',
    followUpText: 'Samajh aa gai thanks!',
  },
  {
    slot: 25,
    kind: 'scheduled',
    ticketId: 'SOS-PK8J12M7',
    userId: 'USR-PK4125A',
    userName: 'Imran',
    userPhone: '0346-9053178',
    userEmail: 'imran.latif45@gmail.com',
    subject: 'Maximum Withdraw Per Request',
    message:
      'Assalam o Alaikum, ek baar mein zyada se zyada kitna withdraw lag sakta hai? Mere wallet mein Rs. 35,000 jama ho chuke hain.',
    followUpText: 'Ok thanks intizar krta hon split kar ke lagata hoon.',
  },
  {
    slot: 26,
    kind: 'scheduled',
    ticketId: 'SOS-PK5K54N3',
    userId: 'USR-PK4126B',
    userName: 'Mehwish',
    userPhone: '0311-3782904',
    userEmail: 'mehwish.khalid96@gmail.com',
    subject: 'Urdu Language Mode Setting',
    message:
      'Salam, meri walida bhi dashboard dekhna chahti hain lekin unhein English parhni mushkil lagti hai. App ko Urdu mein kaise switch karein?',
    followUpText: 'Theek ha shukriya, upar button mil gaya.',
  },
  {
    slot: 27,
    kind: 'scheduled',
    ticketId: 'SOS-PK7L83P9',
    userId: 'USR-PK4127C',
    userName: 'Yasir',
    userPhone: '0305-5491206',
    userEmail: 'yasir.arafat38@gmail.com',
    subject: 'Physical Farm Visit Information',
    message:
      'Assalam o Alaikum bhai, kya investors aap ka real poultry farm visit kar sakte hain? Location aur helpline details kahan se milengi?',
    followUpText: 'JazakAllah bhai, location note kar li.',
  },
  {
    slot: 28,
    kind: 'scheduled',
    ticketId: 'SOS-PK3M17Q6',
    userId: 'USR-PK4128D',
    userName: 'Kiran',
    userPhone: '0313-8620495',
    userEmail: 'kiran.shahzad51@gmail.com',
    subject: 'Order Slip Image Too Large Error',
    message:
      'Sir jab main payment screenshot upload karti hoon to file size error aa raha hai. Kitne MB tak ki photo upload ho sakti hai?',
    followUpText: 'Ok thanks, screenshot crop kar ke bhejti hoon.',
  },
  {
    slot: 29,
    kind: 'scheduled',
    ticketId: 'SOS-PK9N42R2',
    userId: 'USR-PK4129E',
    userName: 'Farhan',
    userPhone: '0300-2175839',
    userEmail: 'farhan.saeed84@gmail.com',
    subject: 'Profit View Date-Wise Graph Check',
    message:
      'Salam, Profit View mein jo date-wise graph show hota hai us mein mujhe kal ki entry nazar kyun nahi aa rahi? Kya shaam ko update hoti hai?',
    followUpText: 'Ok thanks intizar krta hon shaam ki entry ka.',
  },
  {
    slot: 30,
    kind: 'scheduled',
    ticketId: 'SOS-PK6P79S5',
    userId: 'USR-PK4130F',
    userName: 'Bushra',
    userPhone: '0321-4893021',
    userEmail: 'bushra.ansari63@gmail.com',
    subject: 'Reinvest From Main Wallet Query',
    message:
      'Assalam o Alaikum, mere main wallet mein Rs. 4,500 profit jama hai. Kya main bina withdraw kiye isi balance se naya hen package purchase kar sakti hoon?',
    followUpText: 'Theek ha shukriya!',
  },
  {
    slot: 31,
    kind: 'scheduled',
    ticketId: 'SOS-PK4Q31T8',
    userId: 'USR-PK4131G',
    userName: 'Noman',
    userPhone: '0333-7641980',
    userEmail: 'noman.habib22@gmail.com',
    subject: 'One User One Payout Account Lock Rule',
    message:
      'Bhai mera withdraw screen par account number locked dikha raha hai. Agar mujhe number change karwana ho to sirf Admin hi unlock kar sakta hai na?',
    followUpText: 'Ok thanks, ab samajh aa gaya.',
  },
  {
    slot: 32,
    kind: 'scheduled',
    ticketId: 'SOS-PK1R64U4',
    userId: 'USR-PK4132H',
    userName: 'Anam',
    userPhone: '0312-2359071',
    userEmail: 'anam.ashraf77@gmail.com',
    subject: 'Agency Commission Separate Wallet Withdraw',
    message:
      'Salam, meri Agency wallet mein Rs. 1,500 jama ho gaye hain. Kya main inhein apne main profit wallet ke saath withdraw kar sakti hoon ya alag se request bhejni hogi?',
    followUpText: 'Ok thanks, Agency screen se check karti hoon.',
  },
  {
    slot: 33,
    kind: 'scheduled',
    ticketId: 'SOS-PK8S88V7',
    userId: 'USR-PK4133J',
    userName: 'Arslan',
    userPhone: '0345-9180432',
    userEmail: 'arslan.butt19@gmail.com',
    subject: 'App Sound Mute Setting Not Saving?',
    message:
      'Assalam o Alaikum, jab main app open karta hoon to hen farm sound bajti hai. Agar main upar Sound toggle band kar doon to kya next time silent rahega?',
    followUpText: 'Samajh aa gai thanks bhai!',
  },
  {
    slot: 34,
    kind: 'scheduled',
    ticketId: 'SOS-PK5T25W3',
    userId: 'USR-PK4134K',
    userName: 'Laiba',
    userPhone: '0301-4528790',
    userEmail: 'laiba.khan40@gmail.com',
    subject: '100 Hens Package Discount Or Bonus?',
    message:
      'Salam, main 100 murgiyon ka package lena chahti hoon. Kya itne bade package par shed alag select hota hai ya automatic assign hota hai?',
    followUpText: 'JazakAllah, bohat shukriya!',
  },
  {
    slot: 35,
    kind: 'scheduled',
    ticketId: 'SOS-PK7U59X6',
    userId: 'USR-PK4135L',
    userName: 'Kashif',
    userPhone: '0315-6703824',
    userEmail: 'kashif.mehmood95@gmail.com',
    subject: 'Loss Day Wallet Deduction Question',
    message:
      'Bhai aaj market egg rate kam hone ki wajah se wallet mein minor deduction show hui hai. Kya ye 50/50 Mudarabah rule ke mutabiq automatic hoti hai?',
    followUpText: 'Ok thanks bhai, transparency ledger mein dekh liya.',
  },
  {
    slot: 36,
    kind: 'scheduled',
    ticketId: 'SOS-PK3V94Y9',
    userId: 'USR-PK4136M',
    userName: 'Amina',
    userPhone: '0322-1467905',
    userEmail: 'amina.farooq31@gmail.com',
    subject: 'JazzCash Merchant Payment Instructions',
    message:
      'Assalam o Alaikum, jab hum JazzCash merchant par payment bhejte hain to sender number mein apna number likhna hai ya receiver ka?',
    followUpText: 'Ok thanks, apna sender number likh diya.',
  },
  {
    slot: 37,
    kind: 'scheduled',
    ticketId: 'SOS-PK9W18Z2',
    userId: 'USR-PK4137N',
    userName: 'Junaid',
    userPhone: '0302-8235614',
    userEmail: 'junaid.jamshed68@gmail.com',
    subject: 'Package Validity & Ongoing Mudarabah',
    message:
      'Salam bhai, kya Pak Hen Farm mein murgiyan 90 din baad expire ho jati hain ya ongoing Shariah Mudarabah chalti rehti hai jab tak capital exit na lein?',
    followUpText: 'Samajh aa gai thanks, boht achi baat hai.',
  },
  {
    slot: 38,
    kind: 'scheduled',
    ticketId: 'SOS-PK6X47A5',
    userId: 'USR-PK4138P',
    userName: 'Maryam',
    userPhone: '0334-5091836',
    userEmail: 'maryam.yousaf58@gmail.com',
    subject: 'SadaPay Account For Receiving Payouts',
    message:
      'Assalam o Alaikum, kya withdraw ke liye SadaPay ya Nayapay wallet use kiya ja sakta hai ya sirf EasyPaisa aur JazzCash chalta hai?',
    followUpText: 'Ok thanks, SadaPay add kar leti hoon.',
  },
  {
    slot: 39,
    kind: 'scheduled',
    ticketId: 'SOS-PK4Y73B8',
    userId: 'USR-PK4139Q',
    userName: 'Rizwan',
    userPhone: '0346-3849201',
    userEmail: 'rizwan.haider87@gmail.com',
    subject: 'Duplicate TrxID Warning Message',
    message:
      'Sir maine ghalti se wahi order form dobara submit kar diya to Duplicate TrxID error aaya. Kya mera pehla order abhi bhi pending queue mein hai?',
    followUpText: 'Theek ha shukriya bhai, orders mein check kar liya.',
  },
  {
    slot: 40,
    kind: 'scheduled',
    ticketId: 'SOS-PK2Z16C1',
    userId: 'USR-PK4140R',
    userName: 'Sobia',
    userPhone: '0311-9724058',
    userEmail: 'sobia.kamal44@gmail.com',
    subject: 'Egg Collection Card Manual Click Needed?',
    message:
      'Salam, kya daily profit lene ke liye rozana Collect Egg button dabana zaroori hota hai ya Admin ki daily farm entry ke baad khud bakhud wallet mein aa jata hai?',
    followUpText: 'Ok thanks, ab roz tension nahi rahegi.',
  },
  {
    slot: 41,
    kind: 'scheduled',
    ticketId: 'SOS-PK8A39D4',
    userId: 'USR-PK4141S',
    userName: 'Haris',
    userPhone: '0305-1607492',
    userEmail: 'haris.sohail23@gmail.com',
    subject: 'Withdraw Status Still Pending After 4 Hours',
    message:
      'Assalam o Alaikum bhai, aaj dopeher Rs. 850 withdraw lagaya tha abhi tak Pending show ho raha hai. Payouts kis time process kiye jate hain?',
    followUpText: 'Ok thanks intizar krta hon.',
  },
  {
    slot: 42,
    kind: 'scheduled',
    ticketId: 'SOS-PK5B62E7',
    userId: 'USR-PK4142T',
    userName: 'Farah',
    userPhone: '0313-4082759',
    userEmail: 'farah.naz76@gmail.com',
    subject: 'Invite Commission Rate 10% vs 30%',
    message:
      'Salam, meri friend ko 30% commission show ho raha hai jabke mujhe 10% dikha raha hai. Kya 30% rate sirf active Agency lene ke baad milta hai?',
    followUpText: 'Samajh aa gai thanks!',
  },
  {
    slot: 43,
    kind: 'scheduled',
    ticketId: 'SOS-PK7C85F2',
    userId: 'USR-PK4143U',
    userName: 'Umair',
    userPhone: '0300-6931548',
    userEmail: 'umair.anjum11@gmail.com',
    subject: 'Gmail Address Change In Profile',
    message:
      'Assalam o Alaikum sir, mera purana Gmail account mobile se remove ho gaya hai. Kya main apni profile mein backup phone number verify karwa sakta hoon?',
    followUpText: 'JazakAllah bhai, boht shukriya.',
  },
  {
    slot: 44,
    kind: 'scheduled',
    ticketId: 'SOS-PK3D24G9',
    userId: 'USR-PK4144V',
    userName: 'Shumaila',
    userPhone: '0321-3158476',
    userEmail: 'shumaila.rehman53@gmail.com',
    subject: 'Farm Gallery Videos Not Playing',
    message:
      'Salam, main farm ke live shed videos dekhna chahti hoon. Internet slow hone par video buffer kar rahi hai, kya photos tab mein bhi updates milti hain?',
    followUpText: 'Ok thanks, gallery check kar leti hoon.',
  },
  {
    slot: 45,
    kind: 'scheduled',
    ticketId: 'SOS-PK9E57H6',
    userId: 'USR-PK4145W',
    userName: 'Adeel',
    userPhone: '0333-8420917',
    userEmail: 'adeel.choudhary80@gmail.com',
    subject: 'Capital Exit 2-Month Settlement Calculation',
    message:
      'Bhai agar maine Rs. 20,000 lagaye hon aur 2 mahine baad exit notice doon to kya un 2 mahinon ka profit ya loss final settlement mein adjust hota hai?',
    followUpText: 'Theek ha shukriya bhai, clear samajh aa gaya.',
  },
  {
    slot: 46,
    kind: 'scheduled',
    ticketId: 'SOS-PK6F80J3',
    userId: 'USR-PK4146X',
    userName: 'Saba',
    userPhone: '0312-5693140',
    userEmail: 'saba.parveen39@gmail.com',
    subject: 'Payment Account Title Mismatch Help',
    message:
      'Assalam o Alaikum, mera JazzCash account mere husband ke CNIC par bana hai lekin mera naam different hai. Kya main withdraw par unka exact account title likh sakti hoon?',
    followUpText: 'Ok thanks, exact title likh kar submit karti hoon.',
  },
  {
    slot: 47,
    kind: 'scheduled',
    ticketId: 'SOS-PK4G13K5',
    userId: 'USR-PK4147Y',
    userName: 'Naveed',
    userPhone: '0345-7902643',
    userEmail: 'naveed.akhtar62@gmail.com',
    subject: 'How To Check Order Approval Status',
    message:
      'Salam bhai, maine 5 hens ka order bheja tha, mujhe kahan se pata chalega ke Admin ne mera order approve kar diya hai aur hens kis shed mein add hui hain?',
    followUpText: 'Ok thanks bhai, dashboard par mil gaya.',
  },
  {
    slot: 48,
    kind: 'scheduled',
    ticketId: 'SOS-PK2H46L8',
    userId: 'USR-PK4148Z',
    userName: 'Hira',
    userPhone: '0301-9284735',
    userEmail: 'hira.mansoor25@gmail.com',
    subject: 'Mortality Loss Adjustment Rule Query',
    message:
      'Assalam o Alaikum, agar kisi shed mein natural mortality ho jaye to kya pehle Mudarabah reserve loss cover karta hai ya seedha hamara capital kam hota hai?',
    followUpText: 'Samajh aa gai thanks, boht acha nizam hai.',
  },
  {
    slot: 49,
    kind: 'scheduled',
    ticketId: 'SOS-PK8J79M1',
    userId: 'USR-PK4149A',
    userName: 'Asif',
    userPhone: '0315-3416890',
    userEmail: 'asif.mahmood73@gmail.com',
    subject: 'UPaisa Wallet Supported For Withdraw?',
    message:
      'Salam sir, kya withdraw methods mein UPaisa ya kisi commercial bank ka IBAN number bhi accept hota hai?',
    followUpText: 'Ok thanks intizar krta hon update ka.',
  },
  {
    slot: 50,
    kind: 'scheduled',
    ticketId: 'SOS-PK5K92N4',
    userId: 'USR-PK4150B',
    userName: 'Noreen',
    userPhone: '0322-6071389',
    userEmail: 'noreen.kausar98@gmail.com',
    subject: 'Negative Wallet Balance Recovery Info',
    message:
      'Assalam o Alaikum, agar farm ke kisi loss day par mera wallet thora minus mein chala jaye to kya aagle profit days se wo khud balance ho jata hai?',
    followUpText: 'Theek ha shukriya, ab poori baat clear hai!',
  },
] as const;

export const SOS_EVAL_TICKET_ID_SET: ReadonlySet<string> = new Set(
  SOS_EVAL_PERSONAS.map((p) => p.ticketId)
);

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

/**
 * Returns true ONLY during December 17, 2026 between 11:00 AM and 11:00 PM PKT (UTC+5).
 */
export function isWithinSosEvalScheduleWindow(nowMs: number): boolean {
  if (getPktDateString(nowMs) !== SOS_EVAL_TARGET_PKT_DATE) {
    return false;
  }
  return nowMs >= SOS_EVAL_SCHEDULE_START_PKT_MS && nowMs <= SOS_EVAL_SCHEDULE_END_PKT_MS;
}

/**
 * Computes how many of the 47 scheduled SOS tickets should be released by `nowMs`:
 * - Strictly 0 on any PKT date other than 2026-12-17 or outside 11:00 AM - 11:00 PM PKT
 * - Inside the 2026-12-17 11:00 AM - 11:00 PM PKT window: 1 new ticket every 1 minute,
 *   starting with 1 ticket at 11:00:00 PKT, capped strictly at 47.
 */
export function computeDueScheduledEvalCount(nowMs: number): number {
  if (!isWithinSosEvalScheduleWindow(nowMs)) {
    return 0;
  }
  const elapsedMinutes = Math.floor((nowMs - SOS_EVAL_SCHEDULE_START_PKT_MS) / SOS_EVAL_INTERVAL_MS);
  return Math.max(0, Math.min(SOS_EVAL_SCHEDULED_CAP, elapsedMinutes + 1));
}

export interface EvalReleasePlan {
  shouldInitBatchDoc: boolean;
  immediateSlotsToRelease: number[];
  scheduledSlotsToRelease: number[];
  allSlotsToRelease: number[];
}

/**
 * Computes strictly idempotent, cap-enforced slots to release right now:
 * - Immediate batch: slots 1..3 (released automatically once unless cleared by Admin reset)
 * - Scheduled batch: slots 4..50 (released 1/min strictly on 2026-12-17 11:00-23:00 PKT)
 * - Total slots released can NEVER exceed 50 (3 immediate + 47 scheduled).
 */
export function planDueEvaluationReleases(params: {
  batchState: SosEvaluationBatchState | null;
  nowMs: number;
}): EvalReleasePlan {
  const { batchState, nowMs } = params;

  if (batchState && batchState.enabled === false) {
    return {
      shouldInitBatchDoc: false,
      immediateSlotsToRelease: [],
      scheduledSlotsToRelease: [],
      allSlotsToRelease: [],
    };
  }

  const alreadyReleased = new Set<number>(
    Array.isArray(batchState?.releasedSlots)
      ? batchState!.releasedSlots.filter((s) => Number.isInteger(s) && s >= 1 && s <= SOS_EVAL_TOTAL_CAP)
      : []
  );

  // If Admin explicitly reset the batch before tomorrow 11 AM, do not re-seed the 3 immediate tickets
  // automatically until Admin clicks "Release 3 Test Tickets".
  const immediateAllowed = !batchState?.immediateClearedAfterReset;
  const immediateSlotsToRelease: number[] = [];
  if (immediateAllowed) {
    for (let slot = 1; slot <= SOS_EVAL_IMMEDIATE_CAP; slot++) {
      if (!alreadyReleased.has(slot)) {
        immediateSlotsToRelease.push(slot);
      }
    }
  }

  const dueScheduledTarget = computeDueScheduledEvalCount(nowMs);
  const scheduledSlotsToRelease: number[] = [];
  if (dueScheduledTarget > 0) {
    const maxSlotTarget = SOS_EVAL_IMMEDIATE_CAP + dueScheduledTarget; // 4..(3+47=50)
    for (let slot = SOS_EVAL_IMMEDIATE_CAP + 1; slot <= maxSlotTarget; slot++) {
      if (!alreadyReleased.has(slot)) {
        scheduledSlotsToRelease.push(slot);
      }
    }
  }

  return {
    shouldInitBatchDoc: !batchState,
    immediateSlotsToRelease,
    scheduledSlotsToRelease,
    allSlotsToRelease: [...immediateSlotsToRelease, ...scheduledSlotsToRelease],
  };
}

/**
 * Computes realistic staggered `createdAt` timestamp for a persona slot:
 * - Immediate slots 1..3 get clean staggered timestamps right around release time
 * - Scheduled slots 4..50 get their exact scheduled PKT minute timestamp (11:00, 11:01, ..., 11:46 PKT)
 */
export function computePersonaCreatedAtIso(persona: SosEvalPersona, nowMs: number): string {
  if (persona.kind === 'scheduled') {
    const offsetMinutes = Math.max(0, persona.slot - (SOS_EVAL_IMMEDIATE_CAP + 1));
    const scheduledMs = SOS_EVAL_SCHEDULE_START_PKT_MS + offsetMinutes * SOS_EVAL_INTERVAL_MS;
    return new Date(Math.min(nowMs, scheduledMs)).toISOString();
  }
  const immediateOffsetMs = (SOS_EVAL_IMMEDIATE_CAP - persona.slot) * 45 * 1000;
  return new Date(nowMs - immediateOffsetMs).toISOString();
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
  immediateReleased: number;
  immediateCap: number;
  scheduledReleased: number;
  scheduledCap: number;
  totalReleased: number;
  totalCap: number;
  evalBatchSolvedCount: number;
  totalSolvedAllStaff: number;
  isScheduleWindowActiveNow: boolean;
  pktDateNow: string;
}

/**
 * Summarizes live 50-ticket evaluation batch counts and total solved counts across all staff.
 */
export function summarizeEvalBatchProgress(params: {
  batchState: SosEvaluationBatchState | null;
  tickets: SupportTicket[];
  staffMembers: UserAccount[];
  nowMs?: number;
}): EvalBatchProgressSummary {
  const { batchState, tickets, staffMembers, nowMs = Date.now() } = params;
  const releasedSlots = Array.isArray(batchState?.releasedSlots)
    ? batchState!.releasedSlots.filter((s) => Number.isInteger(s) && s >= 1 && s <= SOS_EVAL_TOTAL_CAP)
    : [];

  const uniqueSlots = Array.from(new Set(releasedSlots));
  const immediateReleased = Math.min(
    SOS_EVAL_IMMEDIATE_CAP,
    uniqueSlots.filter((s) => s >= 1 && s <= SOS_EVAL_IMMEDIATE_CAP).length
  );
  const scheduledReleased = Math.min(
    SOS_EVAL_SCHEDULED_CAP,
    uniqueSlots.filter((s) => s > SOS_EVAL_IMMEDIATE_CAP && s <= SOS_EVAL_TOTAL_CAP).length
  );

  const evalBatchSolvedCount = tickets.filter(
    (t) =>
      (SOS_EVAL_TICKET_ID_SET.has(t.id) || typeof t.evalSlot === 'number') &&
      t.status === 'resolved'
  ).length;

  const totalSolvedAllStaff = staffMembers.reduce(
    (sum, s) => sum + Math.max(0, Number(s.staffSolvedTicketsCount ?? 0)),
    0
  );

  return {
    immediateReleased,
    immediateCap: SOS_EVAL_IMMEDIATE_CAP,
    scheduledReleased,
    scheduledCap: SOS_EVAL_SCHEDULED_CAP,
    totalReleased: Math.min(SOS_EVAL_TOTAL_CAP, immediateReleased + scheduledReleased),
    totalCap: SOS_EVAL_TOTAL_CAP,
    evalBatchSolvedCount,
    totalSolvedAllStaff,
    isScheduleWindowActiveNow: isWithinSosEvalScheduleWindow(nowMs),
    pktDateNow: getPktDateString(nowMs),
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
      (SOS_EVAL_TICKET_ID_SET.has(t.id) || typeof t.evalSlot === 'number')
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
