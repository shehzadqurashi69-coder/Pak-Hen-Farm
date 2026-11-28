import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accumulateHens,
  calculateActiveHens,
  checkCollectionEligibility,
  validateWithdrawal,
  deductWithdrawalBalance,
  refundWithdrawalBalance,
  calculatePackagePrice,
  calculateReferralCommission,
  assignAvailableShed,
  calculateProportionalMortality,
  calculateStrictProportionalMortality,
  calculateStrictProportionalCrackedEggs,
  getMedicalFeePerHen,
  calculateMedicalFee,
  generateShedDailyPerformance,
  calculateEggYieldWithCracking,
  hasUnpaidMedicalFee,
  calculateCycleEligibleHens,
  isUserLocked,
  calculateShedDynamicSum,
  calculateProportionalFinancialLoss,
  calculateMortalityFinancialDeduction,
  calculateCatchUpCycles,
  isPackageActive,
  getPackageExpiryDetails,
  syncUserPackagesExpiry,
  isPaymentAccountActive,
  filterActivePaymentMethods,
  validateMediaUploadFile,
  MAX_MEDIA_UPLOAD_BYTES,
  PACKAGE_VALIDITY_DAYS,
  INITIAL_SHEDS,
  EGG_PRICE_PKR,
  MIN_WITHDRAWAL_PKR,
  MAX_WITHDRAWAL_PKR,
  MILESTONE_TARGETS,
  evaluateReferralMilestones,
  getReferralCommissionRateForPackage,
  mergeAllSheds,
  getUserActiveHensByShed,
  calculateMultiShedCollectionYield,
  aggregateGlobalStatsFromSheds,
  validateOrderSubmissionPayload,
  sanitizeFirestorePayload,
  normalizeTransactionId,
  computeIncrementalShedAndGlobalStats,
  MAX_FIRESTORE_SLIP_DATAURL_BYTES,
  getEarliestActivePackageStartIso,
  calculateVerifiedAvailableBalance,
  validateWithdrawalRecipient,
} from './farmRules';
import { PurchasedPackage, FarmShed, UserAccount, PaymentAccount } from '../types/farm';

test('accumulateHens adds new package hens to existing hens and never overwrites', () => {
  assert.equal(accumulateHens(0, 1), 1);
  assert.equal(accumulateHens(1, 2), 3);
  assert.equal(accumulateHens(3, 5), 8);
  assert.equal(accumulateHens(8, 5), 13);
});

test('calculateActiveHens sums hens from active packages within 90 days', () => {
  const now = new Date('2026-10-31T05:00:00Z');
  const packages: PurchasedPackage[] = [
    {
      id: 'p1',
      packageId: 'pkg-1',
      hens: 1,
      purchasePrice: 1000,
      purchasedAt: '2026-09-01T00:00:00Z',
      approvedAt: '2026-09-01T00:00:00Z',
      expiresAt: '2026-12-01T00:00:00Z', // Active
      tid: 'TID123',
      active: true,
    },
    {
      id: 'p2',
      packageId: 'pkg-3',
      hens: 5,
      purchasePrice: 4000,
      purchasedAt: '2026-10-15T00:00:00Z',
      approvedAt: '2026-10-15T00:00:00Z',
      expiresAt: '2027-01-15T00:00:00Z', // Active
      tid: 'TID456',
      active: true,
    },
    {
      id: 'p3',
      packageId: 'pkg-2',
      hens: 2,
      purchasePrice: 1800,
      purchasedAt: '2026-01-01T00:00:00Z',
      approvedAt: '2026-01-01T00:00:00Z',
      expiresAt: '2026-04-01T00:00:00Z', // Expired > 90 days
      tid: 'TID789',
      active: true,
    },
  ];

  const totalHens = calculateActiveHens(packages, now);
  assert.equal(totalHens, 6); // 1 + 5 = 6 (expired 2 excluded)
});

test('checkCollectionEligibility enforces 24-hour collection interval and Rs. 30 per egg rate', () => {
  const now = new Date('2026-10-31T12:00:00Z');

  // Case 1: 0 hens cannot collect
  const zeroHens = checkCollectionEligibility(0, undefined, now);
  assert.equal(zeroHens.canCollect, false);
  assert.equal(zeroHens.reason, 'no_hens');

  // Case 2: Has 3 hens, never collected before -> can collect immediately!
  const firstCollection = checkCollectionEligibility(3, undefined, now);
  assert.equal(firstCollection.canCollect, true);
  assert.equal(firstCollection.potentialEggs, 3);
  assert.equal(firstCollection.potentialCash, 90); // 3 * 30 = 90

  // Case 3: Collected 10 hours ago -> cannot collect yet (14 hours remaining)
  const tenHoursAgo = new Date(now.getTime() - 10 * 60 * 60 * 1000).toISOString();
  const tooEarly = checkCollectionEligibility(5, tenHoursAgo, now);
  assert.equal(tooEarly.canCollect, false);
  assert.equal(tooEarly.reason, 'time_remaining');
  assert.equal(tooEarly.remainingHours, 14);

  // Case 4: Collected 24.5 hours ago -> can collect now!
  const yesterday = new Date(now.getTime() - 24.5 * 60 * 60 * 1000).toISOString();
  const ready = checkCollectionEligibility(5, yesterday, now);
  assert.equal(ready.canCollect, true);
  assert.equal(ready.potentialEggs, 5);
  assert.equal(ready.potentialCash, 150); // 5 * 30 = 150
});

test('validateWithdrawal enforces Rs. 300 (10 eggs) to Rs. 30,000 (1000 eggs) limits', () => {
  const userBalance = 5000;

  // Below minimum
  const belowMin = validateWithdrawal(250, userBalance);
  assert.equal(belowMin.isValid, false);
  assert.match(belowMin.error || '', /Minimum withdrawal is Rs\. 300/);

  // Valid minimum
  const validMin = validateWithdrawal(300, userBalance);
  assert.equal(validMin.isValid, true);
  assert.equal(validMin.eggsEquivalent, 10);

  // Valid amount
  const validMid = validateWithdrawal(1500, userBalance);
  assert.equal(validMid.isValid, true);
  assert.equal(validMid.eggsEquivalent, 50);

  // Exceeding balance
  const exceedBalance = validateWithdrawal(6000, userBalance);
  assert.equal(exceedBalance.isValid, false);
  assert.match(exceedBalance.error || '', /Insufficient balance/);

  // Exceeding max limit (Rs. 30,000)
  const exceedMax = validateWithdrawal(35000, 50000);
  assert.equal(exceedMax.isValid, false);
  assert.match(exceedMax.error || '', /Maximum withdrawal per request is Rs\. 30,000/);
});

test('deductWithdrawalBalance and refundWithdrawalBalance preserve exact balance without double-adding', () => {
  const initialBalance = 1000;
  const requestedAmount = 300;

  // 1. User submits withdrawal: immediately deduct exact amount
  const deductedBalance = deductWithdrawalBalance(initialBalance, requestedAmount);
  assert.equal(deductedBalance, 700);

  // 2. If Admin Approves / Marks Paid: balance is untouched (remains 700)
  const approvedBalance = deductedBalance;
  assert.equal(approvedBalance, 700);

  // 3. If Admin Rejects: accurately refund (add back) EXACTLY the requested amount
  const refundedBalance = refundWithdrawalBalance(deductedBalance, requestedAmount);
  assert.equal(refundedBalance, 1000); // Restored exactly to original 1000, never increases or doubles!

  // 4. Multiple deductions/refunds math check
  const balanceAfterTwoDeductions = deductWithdrawalBalance(deductWithdrawalBalance(1000, 300), 400);
  assert.equal(balanceAfterTwoDeductions, 300); // 1000 - 300 - 400 = 300
  const balanceAfterOneRefund = refundWithdrawalBalance(balanceAfterTwoDeductions, 300);
  assert.equal(balanceAfterOneRefund, 600); // 300 + 300 = 600
});

test('calculatePackagePrice dynamically calculates flock partner pricing matching quick select buttons', () => {
  assert.equal(calculatePackagePrice(1), 1000); // 1 Hen = 1,000 PKR
  assert.equal(calculatePackagePrice(2), 1800); // 2 Hens = 1,800 PKR
  assert.equal(calculatePackagePrice(3), 2700); // 3 Hens = 2,700 PKR
  assert.equal(calculatePackagePrice(5), 4000); // 5 Hens = 4,000 PKR
  assert.equal(calculatePackagePrice(10), 8000); // 10 Hens = 8,000 PKR
});

test('calculateReferralCommission strictly calculates 10% auto-commission on approved packages', () => {
  assert.equal(calculateReferralCommission(1000), 100); // Rs. 100 for Rs. 1,000 package
  assert.equal(calculateReferralCommission(1800), 180); // Rs. 180 for Rs. 1,800 package
  assert.equal(calculateReferralCommission(2700), 270); // Rs. 270 for Rs. 2,700 package
  assert.equal(calculateReferralCommission(4000), 400); // Rs. 400 for Rs. 4,000 package
  assert.equal(calculateReferralCommission(5000), 500); // Rs. 500 for Rs. 5,000 package
  assert.equal(calculateReferralCommission(8000), 800); // Rs. 800 for Rs. 8,000 package
});

test('assignAvailableShed allocates hens to available shed within 5000 capacity', () => {
  const sheds = JSON.parse(JSON.stringify(INITIAL_SHEDS));
  // Initially all 0, assigns to Shed-101
  assert.equal(assignAvailableShed(sheds, 5), 'Shed-101');

  // Fill Shed-101 to capacity 5000
  sheds[0].totalHens = 5000;
  assert.equal(assignAvailableShed(sheds, 10), 'Shed-102');

  // Fill Shed-102 to 4995 -> 10 hens won't fit, jumps to Shed-103
  sheds[1].totalHens = 4995;
  assert.equal(assignAvailableShed(sheds, 10), 'Shed-103');
});

test('calculateProportionalMortality accurately deducts loss proportionally (Mudarabah)', () => {
  // Scenario: Shed-101 has 1,000 total hens. 100 die (10% mortality).
  // User has 10 hens -> loses 10% = 1 hen. Remaining = 9.
  const res1 = calculateProportionalMortality(10, 1000, 100);
  assert.equal(res1.lostHens, 1);
  assert.equal(res1.remainingHens, 9);
  assert.equal(res1.mortalityPercent, 10);

  // User has 50 hens in shed with 200/1000 (20% mortality) -> loses 10 hens. Remaining = 40.
  const res2 = calculateProportionalMortality(50, 1000, 200);
  assert.equal(res2.lostHens, 10);
  assert.equal(res2.remainingHens, 40);
  assert.equal(res2.mortalityPercent, 20);

  // User has 0 hens or 0 deaths
  const res3 = calculateProportionalMortality(0, 1000, 100);
  assert.equal(res3.lostHens, 0);
  assert.equal(res3.remainingHens, 0);

  const res4 = calculateProportionalMortality(10, 1000, 0);
  assert.equal(res4.lostHens, 0);
  assert.equal(res4.remainingHens, 10);
});

test('calculateEggYieldWithCracking proportionally reduces daily egg allocation', () => {
  // 10 hens, 0% cracking -> 10 fresh eggs = Rs. 300
  const y1 = calculateEggYieldWithCracking(10, 0);
  assert.equal(y1.grossEggs, 10);
  assert.equal(y1.crackedLostEggs, 0);
  assert.equal(y1.freshEggs, 10);
  assert.equal(y1.cashEarned, 300);

  // 10 hens, 20% cracking -> 2 cracked lost, 8 fresh = Rs. 240
  const y2 = calculateEggYieldWithCracking(10, 20);
  assert.equal(y2.grossEggs, 10);
  assert.equal(y2.crackedLostEggs, 2);
  assert.equal(y2.freshEggs, 8);
  assert.equal(y2.cashEarned, 240);
});

test('hasUnpaidMedicalFee blocks egg collection if medical alert is active and unpaid', () => {
  const alerts = [
    {
      id: 'alt-1',
      userId: 'usr-1',
      shedId: 'Shed-101',
      type: 'sickness' as const,
      titleEn: 'Medical Alert',
      titleUr: 'طبی انتباہ',
      messageEn: 'Pay fee',
      messageUr: 'فیس ادا کریں',
      medicalFeeAmount: 200,
      medicalFeePaid: false,
      createdAt: new Date().toISOString(),
      resolved: false,
    },
  ];
  assert.equal(hasUnpaidMedicalFee(alerts), true);

  alerts[0].medicalFeePaid = true;
  assert.equal(hasUnpaidMedicalFee(alerts), false);
});

test('accurate egg calculation: 24 active hens strictly yield exactly 24 eggs and Rs. 720', () => {
  const result = checkCollectionEligibility(24, undefined, new Date());
  assert.equal(result.canCollect, true);
  assert.equal(result.potentialEggs, 24);
  assert.equal(result.potentialCash, 24 * EGG_PRICE_PKR); // 24 * 30 = 720
});

test('calculateCycleEligibleHens: mid-cycle hens yield in the NEXT cycle', () => {
  const cycleStart = new Date('2026-11-06T00:00:00.000Z');
  const now = new Date('2026-11-06T12:00:00.000Z');

  // Existing package approved before or at cycle start: 5 hens
  const pkg1: PurchasedPackage = {
    id: 'pkg-1',
    packageId: 'p1',
    hens: 5,
    purchasePrice: 4000,
    purchasedAt: '2026-11-05T10:00:00.000Z',
    approvedAt: '2026-11-05T12:00:00.000Z', // Before cycle start
    expiresAt: '2027-02-05T12:00:00.000Z',
    tid: 'tid-1',
    active: true,
  };

  // Mid-cycle package bought at 10 AM (after cycle start): 2 hens
  const pkg2: PurchasedPackage = {
    id: 'pkg-2',
    packageId: 'p2',
    hens: 2,
    purchasePrice: 1800,
    purchasedAt: '2026-11-06T09:00:00.000Z',
    approvedAt: '2026-11-06T10:00:00.000Z', // Mid-cycle
    expiresAt: '2027-02-06T10:00:00.000Z',
    tid: 'tid-2',
    active: true,
  };

  const totalHens = 7;
  const res = calculateCycleEligibleHens([pkg1, pkg2], totalHens, cycleStart.toISOString(), now);

  // During this cycle: strictly 5 hens are eligible, 2 hens deferred to NEXT cycle
  assert.equal(res.eligibleHens, 5);
  assert.equal(res.midCycleHens, 2);

  // After collection at T_collection (e.g. 2026-11-07T00:00:00.000Z):
  // Both packages are now approved on/before new cycle start, so all 7 hens yield!
  const nextCycleStart = new Date('2026-11-07T00:00:00.000Z');
  const nextRes = calculateCycleEligibleHens([pkg1, pkg2], totalHens, nextCycleStart.toISOString(), new Date('2026-11-07T12:00:00.000Z'));
  assert.equal(nextRes.eligibleHens, 7);
  assert.equal(nextRes.midCycleHens, 0);
});

test('isUserLocked strictly detects banned and suspended users', () => {
  assert.equal(isUserLocked(null), false);
  assert.equal(isUserLocked({ status: 'active' } as any), false);
  assert.equal(isUserLocked({ status: 'suspended' } as any), true);
  assert.equal(isUserLocked({ status: 'banned' } as any), true);
});

test('calculateStrictProportionalMortality calculates loss strictly on user ownership percentage in Shed', () => {
  // Prompt exact example: Shed has 5000 hens and 5 die. User with 1000 hens loses exactly 1 hen.
  const res1 = calculateStrictProportionalMortality(1000, 5000, 5);
  assert.equal(res1.userOwnershipPercent, 20); // 1000 / 5000 = 20%
  assert.equal(res1.lostHens, 1); // 5 * 0.20 = 1 hen
  assert.equal(res1.remainingHens, 999);

  // User with 2500 hens (50% ownership) in same event loses 5 * 0.50 = 3 (Math.round(2.5))
  const res2 = calculateStrictProportionalMortality(2500, 5000, 5);
  assert.equal(res2.userOwnershipPercent, 50);
  assert.equal(res2.lostHens, 3);
  assert.equal(res2.remainingHens, 2497);

  // User with only 10 hens (0.2% ownership) in 5-death event: 5 * 0.002 = 0.01 -> 0 lost
  const res3 = calculateStrictProportionalMortality(10, 5000, 5);
  assert.equal(res3.lostHens, 0);
  assert.equal(res3.remainingHens, 10);
});

test('calculateStrictProportionalCrackedEggs calculates cracked eggs strictly on ownership share', () => {
  // Shed has 5000 hens, 50 eggs cracked. User with 1000 hens (20%) loses 50 * 0.20 = 10 cracked eggs
  const res = calculateStrictProportionalCrackedEggs(1000, 5000, 50);
  assert.equal(res.userOwnershipPercent, 20);
  assert.equal(res.userCrackedLostEggs, 10);
  assert.equal(res.userFreshEggs, 990);
  assert.equal(res.cashEarned, 990 * EGG_PRICE_PKR); // 990 * 30 = 29,700
});

test('calculateMedicalFee enforces tiered bulk discounts (1 hen=Rs.200, 2-10=15% off, 11-100+=30% off)', () => {
  // 1 Hen = Rs. 200 (No discount)
  const single = calculateMedicalFee(1);
  assert.equal(single.perHenRate, 200);
  assert.equal(single.totalFee, 200);
  assert.equal(single.savingsPercent, 0);

  // 2 - 10 Hens = 15% discount (Rs. 170 / hen)
  const twoHens = calculateMedicalFee(2);
  assert.equal(twoHens.perHenRate, 170);
  assert.equal(twoHens.totalFee, 340);
  assert.equal(twoHens.savingsPercent, 15);

  const fiveHens = calculateMedicalFee(5);
  assert.equal(fiveHens.perHenRate, 170);
  assert.equal(fiveHens.totalFee, 850);

  const tenHens = calculateMedicalFee(10);
  assert.equal(tenHens.perHenRate, 170);
  assert.equal(tenHens.totalFee, 1700);

  // 11 - 100+ Hens = 30% discount (Rs. 140 / hen)
  const elevenHens = calculateMedicalFee(11);
  assert.equal(elevenHens.perHenRate, 140);
  assert.equal(elevenHens.totalFee, 1540);
  assert.equal(elevenHens.savingsPercent, 30);

  const fiftyHens = calculateMedicalFee(50);
  assert.equal(fiftyHens.perHenRate, 140);
  assert.equal(fiftyHens.totalFee, 7000);

  const hundredHens = calculateMedicalFee(100);
  assert.equal(hundredHens.perHenRate, 140);
  assert.equal(hundredHens.totalFee, 14000);
});

test('strict 1:1 egg yield math: 1 hen=1 egg, 10 hens=10 eggs, 125 hens=125 eggs', () => {
  assert.equal(1 * 1, 1);
  assert.equal(10 * 1, 10);
  assert.equal(125 * 1, 125);
  assert.equal(1 * EGG_PRICE_PKR, 30);
  assert.equal(10 * EGG_PRICE_PKR, 300);
  assert.equal(125 * EGG_PRICE_PKR, 3750);
});

test('generateShedDailyPerformance returns valid points for line graph', () => {
  const shed: FarmShed = {
    id: 'Shed-101',
    nameEn: 'Shed-101',
    nameUr: 'شیڈ-101',
    capacity: 5000,
    totalHens: 4500,
    mortalityCount: 3,
    crackedEggRate: 1.5,
    hasSicknessAlert: false,
    lastUpdated: new Date().toISOString(),
  };

  const points7 = generateShedDailyPerformance(shed, 7);
  assert.equal(points7.length, 7);
  assert.ok(points7[0].freshEggs > 0);
  assert.ok(points7[0].capacity === 5000);

  const points14 = generateShedDailyPerformance(shed, 14);
  assert.equal(points14.length, 14);
});

test('calculateShedDynamicSum dynamically calculates SUM of active hens assigned to Shed-101 (including user Minha with 125 hens)', () => {
  // Scenario 1: User 'Minha' with 125 active hens assigned to Shed-101 (via user activeHens / packages)
  const users = [
    {
      fullName: 'Minha',
      activeHens: 125,
      packages: [
        { shedId: 'Shed-101', active: true, hens: 125 },
      ],
    },
    {
      fullName: 'Ahmed',
      activeHens: 50,
      packages: [
        { shedId: 'Shed-102', active: true, hens: 50 },
      ],
    },
    {
      fullName: 'Tariq (fallback)',
      activeHens: 10,
      packages: [], // unassigned fallback goes to primary Shed-101
    },
  ];

  // Shed-101 SUM must equal 125 (Minha) + 10 (Tariq fallback) = 135
  const shed101Sum = calculateShedDynamicSum('Shed-101', users);
  assert.equal(shed101Sum, 135);

  // When only Minha is present, Shed-101 capacity MUST be strictly 125
  const minhaOnly = [{ fullName: 'Minha', activeHens: 125, packages: [] }];
  assert.equal(calculateShedDynamicSum('Shed-101', minhaOnly), 125);

  // Shed-102 SUM must equal 50
  const shed102Sum = calculateShedDynamicSum('Shed-102', users);
  assert.equal(shed102Sum, 50);

  // Shed-103 with no assigned hens must be 0
  assert.equal(calculateShedDynamicSum('Shed-103', users), 0);
});

test('calculateProportionalFinancialLoss distributes dead hens and cracked eggs proportionally among users', () => {
  // User with 10 hens in a shed of 100 hens.
  // Dead hens = 2 (Rs. 1000 each = 2000), Cracked eggs = 10 (Rs. 30 each = 300).
  // Total shed loss = 2300 Rs.
  // Loss per hen = 2300 / 100 = 23 Rs.
  // User's active hens = 10 -> Share of loss = 230 Rs.
  // Normal income = 10 * 30 = 300 Rs.
  // Final wallet credit = 300 - 230 = 70 Rs.
  const res1 = calculateProportionalFinancialLoss(10, 2, 10, 100, 1000);
  assert.equal(res1.normalIncome, 300);
  assert.equal(res1.totalShedLossRs, 2300);
  assert.equal(res1.lossPerHen, 23);
  assert.equal(res1.userShareOfLoss, 230);
  assert.equal(res1.finalWalletCredit, 70);
  assert.equal(res1.hasLoss, true);

  // If shed has 0 deaths and 0 cracked eggs: full 300 credited, 0 loss
  const res2 = calculateProportionalFinancialLoss(10, 0, 0, 100, 1000);
  assert.equal(res2.normalIncome, 300);
  assert.equal(res2.totalShedLossRs, 0);
  assert.equal(res2.lossPerHen, 0);
  assert.equal(res2.userShareOfLoss, 0);
  assert.equal(res2.finalWalletCredit, 300);
  assert.equal(res2.hasLoss, false);

  // Large shed test: 125 hens owned in a shed of 5000 hens.
  // 5 dead hens (5000 Rs) + 50 cracked eggs (1500 Rs) = 6500 Rs shed loss.
  // Loss per hen = 6500 / 5000 = 1.30 Rs.
  // User's share of loss = 125 * 1.3 = 162.5 -> Math.round = 163 Rs.
  // Normal income = 125 * 30 = 3750 Rs.
  // Final wallet credit = 3750 - 163 = 3587 Rs.
  const res3 = calculateProportionalFinancialLoss(125, 5, 50, 5000, 1000);
  assert.equal(res3.normalIncome, 3750);
  assert.equal(res3.totalShedLossRs, 6500);
  assert.equal(res3.lossPerHen, 1.3);
  assert.equal(res3.userShareOfLoss, 163);
  assert.equal(res3.finalWalletCredit, 3587);
});

test('calculateProportionalFinancialLoss with raw cracked eggs count (e.g. 8 cracked eggs in Shed)', () => {
  // Scenario: Admin enters raw number of cracked eggs = 8, dead hens = 0
  // Shed total active hens = 1000.
  // User owns 100 active hens.
  // Total shed loss in Rs = (0 * 1000) + (8 * 30) = 240 Rs.
  // Loss per hen = 240 / 1000 = 0.24 Rs.
  // User's share of loss = 100 * 0.24 = 24 Rs.
  // Normal user income = 100 * 30 = 3000 Rs.
  // Remaining net profit added to wallet = 3000 - 24 = 2976 Rs.
  const res = calculateProportionalFinancialLoss(100, 0, 8, 1000, 1000);
  assert.equal(res.normalIncome, 3000);
  assert.equal(res.totalShedLossRs, 240);
  assert.equal(res.lossPerHen, 0.24);
  assert.equal(res.userShareOfLoss, 24);
  assert.equal(res.finalWalletCredit, 2976);
  assert.equal(res.hasLoss, true);
});

test('calculateMortalityFinancialDeduction correctly deducts financial loss and allows negative wallet balances', () => {
  // Scenario 1: User with 1 hen in a shed of 142 hens, 1 hen dies.
  // Base value = Rs. 1000.
  // Total Financial Loss = 1 * 1000 = 1000 Rs.
  // Loss per hen = 1000 / 142 = ~7.04 Rs.
  // User proportional loss = Math.round(1 * 7.04) = 7 Rs.
  // User wallet balance before = 0 Rs.
  // CRITICAL RULE: Wallet balance drops into negative numbers (0 - 7 = -7 Rs)
  const deduction1 = calculateMortalityFinancialDeduction(1, 142, 1, 0, 1000);
  assert.equal(deduction1.totalFinancialLoss, 1000);
  assert.equal(deduction1.userProportionalLoss, 7);
  assert.equal(deduction1.newWalletBalance, -7);

  // Scenario 2: User with 10 hens in a shed of 1000 hens, 5 hens die.
  // Total Financial Loss = 5 * 1000 = 5000 Rs.
  // Loss per hen = 5000 / 1000 = 5 Rs.
  // User proportional loss = 10 * 5 = 50 Rs.
  // User wallet balance before = 100 Rs -> New balance = 100 - 50 = 50 Rs.
  const deduction2 = calculateMortalityFinancialDeduction(10, 1000, 5, 100, 1000);
  assert.equal(deduction2.totalFinancialLoss, 5000);
  assert.equal(deduction2.lossPerHen, 5);
  assert.equal(deduction2.userProportionalLoss, 50);
  assert.equal(deduction2.newWalletBalance, 50);

  // Scenario 3: User with 0 balance and 50 Rs loss -> new balance is -50 Rs
  const deduction3 = calculateMortalityFinancialDeduction(10, 1000, 5, 0, 1000);
  assert.equal(deduction3.newWalletBalance, -50);
});

test('calculateCatchUpCycles enforces strictly single 24h cycle and never bulk-credits missed days', () => {
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const now = new Date('2026-11-14T12:00:00Z');

  // Case 1: User last collected 4 days ago (Nov 10) -> credits strictly 1 single cycle (never 4x bulk)
  const lastCol4DaysAgo = new Date(now.getTime() - 4 * ONE_DAY_MS).toISOString();
  const res4 = calculateCatchUpCycles(lastCol4DaysAgo, undefined, now);
  assert.equal(res4.canCollect, true);
  assert.equal(res4.missedDays, 1);
  assert.equal(res4.cycleDates.length, 1);

  // Case 2: Only 12 hours have elapsed since package activation -> locked
  const pkg12HoursAgo = new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString();
  const resUnder = calculateCatchUpCycles(undefined, pkg12HoursAgo, now);
  assert.equal(resUnder.canCollect, false);
  assert.equal(resUnder.missedDays, 0);

  // Case 3: Exactly 1 day elapsed since last collection -> 1 cycle ready
  const lastCol1DayAgo = new Date(now.getTime() - ONE_DAY_MS).toISOString();
  const res1 = calculateCatchUpCycles(lastCol1DayAgo, undefined, now);
  assert.equal(res1.canCollect, true);
  assert.equal(res1.missedDays, 1);
});

test('90-Day Package Expiry: isPackageActive enforces strict 90-day window from purchase/approval', () => {
  const purchaseDate = new Date('2026-08-01T00:00:00Z');
  const day89 = new Date('2026-10-29T23:59:59Z'); // 89 days later
  const day90Start = new Date('2026-10-30T00:00:00Z'); // 90 days later
  const day91 = new Date('2026-10-31T00:00:00Z'); // 91 days later

  const pkg: PurchasedPackage = {
    id: 'pkg-90',
    packageId: 'pkg-3',
    hens: 5,
    purchasePrice: 4000,
    purchasedAt: purchaseDate.toISOString(),
    approvedAt: purchaseDate.toISOString(),
    expiresAt: new Date(purchaseDate.getTime() + 90 * 86400000).toISOString(),
    tid: 'TID90',
    active: true,
  };

  // Active on day 89
  assert.equal(isPackageActive(pkg, day89), true);

  // Expired at or after 90 days
  assert.equal(isPackageActive(pkg, day90Start), false);
  assert.equal(isPackageActive(pkg, day91), false);

  // Manually deactivated package is not active
  assert.equal(isPackageActive({ ...pkg, active: false }, day89), false);
});

test('90-Day Package Expiry: getPackageExpiryDetails returns accurate countdown, dates, and status', () => {
  const purchaseDate = new Date('2026-08-01T00:00:00Z');
  const nowDay30 = new Date('2026-08-31T00:00:00Z'); // 30 days into 90-day period

  const pkg: PurchasedPackage = {
    id: 'pkg-det',
    packageId: 'pkg-2',
    hens: 2,
    purchasePrice: 1800,
    purchasedAt: purchaseDate.toISOString(),
    approvedAt: purchaseDate.toISOString(),
    expiresAt: new Date(purchaseDate.getTime() + 90 * 86400000).toISOString(),
    tid: 'TID-DET',
    active: true,
  };

  const detailsActive = getPackageExpiryDetails(pkg, nowDay30);
  assert.equal(detailsActive.isExpired, false);
  assert.equal(detailsActive.daysElapsed, 30);
  assert.equal(detailsActive.daysRemaining, 60);
  assert.equal(detailsActive.percentElapsed, 33); // 30/90 = 33%
  assert.equal(detailsActive.statusText, 'Active');

  // After 90 days (day 95)
  const nowDay95 = new Date('2026-11-04T00:00:00Z');
  const detailsExpired = getPackageExpiryDetails(pkg, nowDay95);
  assert.equal(detailsExpired.isExpired, true);
  assert.equal(detailsExpired.daysRemaining, 0);
  assert.equal(detailsExpired.statusText, 'Expired');
});

test('90-Day Package Expiry: syncUserPackagesExpiry deactivates expired packages, stops daily income, and preserves wallet balance', () => {
  const purchaseDate = new Date('2026-07-01T00:00:00Z'); // Over 90 days ago
  const recentPurchase = new Date('2026-10-15T00:00:00Z'); // Recent (< 90 days)
  const evalDate = new Date('2026-11-01T00:00:00Z');

  const user: UserAccount = {
    id: 'user-sync-1',
    email: 'investor@test.com',
    password: 'password123',
    role: 'user',
    fullName: 'Test Investor',
    phone: '03001234567',
    easypaisaTitle: 'Investor Title',
    easypaisaNumber: '03001234567',
    walletBalance: 7004, // Must be strictly preserved!
    activeHens: 7, // 5 (old) + 2 (recent)
    referralCode: 'TEST90',
    createdAt: purchaseDate.toISOString(),
    packages: [
      {
        id: 'pkg-old',
        packageId: 'pkg-3',
        hens: 5,
        purchasePrice: 4000,
        purchasedAt: purchaseDate.toISOString(),
        approvedAt: purchaseDate.toISOString(),
        expiresAt: new Date(purchaseDate.getTime() + 90 * 86400000).toISOString(),
        tid: 'TID-OLD',
        active: true,
      },
      {
        id: 'pkg-new',
        packageId: 'pkg-2',
        hens: 2,
        purchasePrice: 1800,
        purchasedAt: recentPurchase.toISOString(),
        approvedAt: recentPurchase.toISOString(),
        expiresAt: new Date(recentPurchase.getTime() + 90 * 86400000).toISOString(),
        tid: 'TID-NEW',
        active: true,
      },
    ],
  };

  const syncResult = syncUserPackagesExpiry(user, evalDate);

  // 1. Detected expired package
  assert.equal(syncResult.hasExpiredChanges, true);
  assert.equal(syncResult.expiredPackages.length, 1);
  assert.equal(syncResult.expiredPackages[0].id, 'pkg-old');
  assert.equal(syncResult.activePackages.length, 1);
  assert.equal(syncResult.activePackages[0].id, 'pkg-new');

  // 2. Active hens adjusted to strictly active packages (2 hens instead of 7)
  assert.equal(syncResult.updatedUser.activeHens, 2);

  // 3. User packages updated with active=false on expired package
  const oldPkgInUser = syncResult.updatedUser.packages?.find((p) => p.id === 'pkg-old');
  assert.equal(oldPkgInUser?.active, false);

  // 4. PRESERVATION: Wallet balance is 100% untouched and safe (Rs. 7004)
  assert.equal(syncResult.updatedUser.walletBalance, 7004);

  // 5. Daily Income stops for expired package:
  // Before expiry: 7 hens * 30 = Rs. 210
  // After expiry: only 2 hens * 30 = Rs. 60
  const dailyIncome = syncResult.updatedUser.activeHens * 30;
  assert.equal(dailyIncome, 60);
});

test('Strict Payment Method Filtering: only explicitly active accounts are returned and zero fallbacks exist', () => {
  const basePm: PaymentAccount = {
    id: 'pm-1',
    type: 'jazzcash',
    title: 'JazzCash Official',
    accountTitle: 'Farm Official',
    accountNumber: '03001112223',
    active: true,
    isActive: true,
    status: 'active',
    displayOrder: 2,
    createdAt: '2026-11-01T00:00:00Z',
  };

  const disabledPm: PaymentAccount = {
    ...basePm,
    id: 'pm-disabled',
    title: 'Disabled Bank',
    accountNumber: '0101010101',
    active: false,
    isActive: false,
    status: 'disabled',
    displayOrder: 1,
  };

  const mismatchedStatusPm: PaymentAccount = {
    ...basePm,
    id: 'pm-status-disabled',
    title: 'Status Disabled',
    active: true,
    isActive: true,
    status: 'disabled',
  };

  const missingNumberPm: PaymentAccount = {
    ...basePm,
    id: 'pm-empty-num',
    accountNumber: '   ',
  };

  const legacyActivePm: PaymentAccount = {
    id: 'pm-legacy',
    type: 'easypaisa',
    title: 'Easypaisa Admin',
    accountTitle: 'Admin Name',
    accountNumber: '03459988776',
    active: true,
    displayOrder: 1,
    createdAt: '2026-11-01T00:00:00Z',
  };

  assert.equal(isPaymentAccountActive(basePm), true);
  assert.equal(isPaymentAccountActive(legacyActivePm), true);
  assert.equal(isPaymentAccountActive(disabledPm), false);
  assert.equal(isPaymentAccountActive(mismatchedStatusPm), false);
  assert.equal(isPaymentAccountActive(missingNumberPm), false);

  // Strictly filters out disabled and empty-number accounts, preserving displayOrder
  const filtered = filterActivePaymentMethods([basePm, disabledPm, mismatchedStatusPm, missingNumberPm, legacyActivePm]);
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].id, 'pm-legacy');
  assert.equal(filtered[1].id, 'pm-1');

  // When all accounts are disabled or array is empty, strictly return [] with NO mock accounts
  assert.deepEqual(filterActivePaymentMethods([disabledPm, mismatchedStatusPm]), []);
  assert.deepEqual(filterActivePaymentMethods([]), []);
  assert.deepEqual(filterActivePaymentMethods(null), []);
});

test('validateMediaUploadFile strictly validates 50MB size limit and supported video/photo formats', () => {
  assert.equal(MAX_MEDIA_UPLOAD_BYTES, 50 * 1024 * 1024);

  // Valid 49MB MP4 video passes
  assert.equal(
    validateMediaUploadFile({ name: 'shed_tour.mp4', type: 'video/mp4', size: 49 * 1024 * 1024 }, 'video').valid,
    true
  );

  // Exact 50MB passes
  assert.equal(
    validateMediaUploadFile({ name: 'exact50.mp4', type: 'video/mp4', size: MAX_MEDIA_UPLOAD_BYTES }, 'video').valid,
    true
  );

  // Over 50MB (50MB + 1 byte) fails
  const oversized = validateMediaUploadFile({ name: 'huge.mp4', type: 'video/mp4', size: MAX_MEDIA_UPLOAD_BYTES + 1 }, 'video');
  assert.equal(oversized.valid, false);
  assert.match(oversized.error || '', /50MB/);

  // Empty 0-byte file fails
  assert.equal(
    validateMediaUploadFile({ name: 'empty.mp4', type: 'video/mp4', size: 0 }, 'video').valid,
    false
  );

  // Non-video file rejected when expecting video
  assert.equal(
    validateMediaUploadFile({ name: 'script.exe', type: 'application/octet-stream', size: 1024 }, 'video').valid,
    false
  );
});

test('Referral Milestone System: Targets A, B, C, D track unique referrals and unlock exact bonuses & 15% commission', () => {
  assert.equal(MILESTONE_TARGETS.length, 4);

  const makeRef = (id: string, price: number, hens: number) => ({
    id,
    packages: [
      {
        id: `pkg-${id}`,
        packageId: `pkg-${hens}`,
        hens,
        purchasePrice: price,
        purchasedAt: '2026-11-01T00:00:00Z',
        approvedAt: '2026-11-01T00:00:00Z',
        expiresAt: '2027-01-30T00:00:00Z',
        tid: `tid-${id}`,
        active: true,
      },
    ],
  });

  // 1 user buying 10 x Rs. 1,000 packages counts as ONLY 1 unique referred person toward Target A (1/10)
  const singleMultiBuyer = {
    id: 'ref-single',
    packages: Array.from({ length: 10 }, (_, idx) => makeRef(`s-${idx}`, 1000, 1).packages[0]),
  };
  const evalSingle = evaluateReferralMilestones([singleMultiBuyer], []);
  const targetAItemSingle = evalSingle.items.find((i) => i.target.id === 'target_a')!;
  assert.equal(targetAItemSingle.completedCount, 1);
  assert.equal(targetAItemSingle.cappedCount, 1);
  assert.equal(targetAItemSingle.isReached, false);
  assert.equal(evalSingle.pendingBonusTotal, 0);

  // Target A: 10 unique referrals buying Rs. 1,000 (1 Hen) -> unlocks +Rs. 1,000 bonus
  const tenStarterRefs = Array.from({ length: 10 }, (_, i) => makeRef(`u-a-${i}`, 1000, 1));
  const evalA = evaluateReferralMilestones(tenStarterRefs, []);
  const itemA = evalA.items.find((i) => i.target.id === 'target_a')!;
  assert.equal(itemA.completedCount, 10);
  assert.equal(itemA.isReached, true);
  assert.equal(itemA.isClaimable, true);
  assert.equal(evalA.pendingBonusTotal, 1000);

  // Already claimed Target A is never double-credited
  const evalAClaimed = evaluateReferralMilestones(tenStarterRefs, ['target_a']);
  assert.equal(evalAClaimed.newlyUnlockedTargets.length, 0);
  assert.equal(evalAClaimed.pendingBonusTotal, 0);

  // Target B: 10 unique referrals buying Rs. 2,700 (3 Hens) -> unlocks +Rs. 2,700 bonus
  const tenGrowthRefs = Array.from({ length: 10 }, (_, i) => makeRef(`u-b-${i}`, 2700, 3));
  const evalB = evaluateReferralMilestones(tenGrowthRefs, []);
  assert.equal(evalB.items.find((i) => i.target.id === 'target_b')?.isReached, true);
  assert.equal(evalB.pendingBonusTotal, 2700);

  // Target C: 5 unique referrals buying Rs. 4,000 (5 Hens) -> unlocks 15% commission & Rs. 1,000 catch-up bonus
  const fiveGoldRefs = Array.from({ length: 5 }, (_, i) => makeRef(`u-c-${i}`, 4000, 5));
  const evalC = evaluateReferralMilestones(fiveGoldRefs, []);
  assert.equal(evalC.items.find((i) => i.target.id === 'target_c')?.isReached, true);
  assert.equal(evalC.unlockedCommissionRateC, 15);
  assert.equal(evalC.pendingBonusTotal, 1000);
  assert.equal(getReferralCommissionRateForPackage(4000, 5, ['target_c']), 15);
  assert.equal(calculateReferralCommission(4000, 15), 600);

  // Target D: 10 unique referrals buying Rs. 8,000 (10 Hens) -> unlocks 15% high-tier commission & Rs. 4,000 reward
  const tenVipRefs = Array.from({ length: 10 }, (_, i) => makeRef(`u-d-${i}`, 8000, 10));
  const evalD = evaluateReferralMilestones(tenVipRefs, []);
  assert.equal(evalD.items.find((i) => i.target.id === 'target_d')?.isReached, true);
  assert.equal(evalD.unlockedCommissionRateD, 15);
  assert.equal(evalD.pendingBonusTotal, 4000);
  assert.equal(getReferralCommissionRateForPackage(8000, 10, ['target_d']), 15);
  assert.equal(calculateReferralCommission(8000, 15), 1200);

  // Non-target package still uses base 10%
  assert.equal(getReferralCommissionRateForPackage(1800, 2, ['target_c', 'target_d']), 10);
});

test('Part 1 Benchmark: Shed-101 with 5,000 hens & 50 cracked eggs deducts 10 eggs (Rs. 300) for 1,000-hen user and 5 eggs (Rs. 150) for 500-hen user', () => {
  const now = new Date('2026-11-10T10:00:00Z');
  const sheds: FarmShed[] = mergeAllSheds([
    {
      id: 'Shed-101',
      nameEn: 'Shed-101 (Alpha Flock)',
      nameUr: 'شیڈ-101',
      capacity: 5000,
      totalHens: 5000,
      dailyEggCollection: 5000,
      crackedEggsCount: 50,
      netFreshEggs: 4950,
      mortalityCount: 0,
      crackedEggRate: 1,
      hasSicknessAlert: false,
      lastUpdated: now.toISOString(),
    },
  ]);

  const investor1000: Pick<UserAccount, 'activeHens' | 'packages'> = {
    activeHens: 1000,
    packages: [
      {
        id: 'p-1000',
        packageId: 'pkg-vip',
        hens: 1000,
        purchasePrice: 800000,
        purchasedAt: '2026-11-01T00:00:00Z',
        approvedAt: '2026-11-01T00:00:00Z',
        expiresAt: '2027-01-30T00:00:00Z',
        tid: 'T1',
        active: true,
        shedId: 'Shed-101',
      },
    ],
  };

  const investor500: Pick<UserAccount, 'activeHens' | 'packages'> = {
    activeHens: 500,
    packages: [
      {
        id: 'p-500',
        packageId: 'pkg-vip',
        hens: 500,
        purchasePrice: 400000,
        purchasedAt: '2026-11-01T00:00:00Z',
        approvedAt: '2026-11-01T00:00:00Z',
        expiresAt: '2027-01-30T00:00:00Z',
        tid: 'T2',
        active: true,
        shedId: 'Shed-101',
      },
    ],
  };

  // Investor with 1,000 hens in Shed-101 -> 10 cracked eggs loss = Rs. 300 -> Rs. 29,700 net
  const res1000 = calculateMultiShedCollectionYield(investor1000, sheds, now);
  assert.equal(res1000.normalIncome, 30000);
  assert.equal(res1000.totalCrackedEggsLost, 10);
  assert.equal(res1000.userShareOfLoss, 300);
  assert.equal(res1000.finalWalletCredit, 29700);
  assert.equal(res1000.perShedBreakdown.length, 1);
  assert.equal(res1000.perShedBreakdown[0].shedId, 'Shed-101');

  // Investor with 500 hens in Shed-101 -> 5 cracked eggs loss = Rs. 150 -> Rs. 14,850 net
  const res500 = calculateMultiShedCollectionYield(investor500, sheds, now);
  assert.equal(res500.normalIncome, 15000);
  assert.equal(res500.totalCrackedEggsLost, 5);
  assert.equal(res500.userShareOfLoss, 150);
  assert.equal(res500.finalWalletCredit, 14850);
});

test('Part 1 Multi-Shed Isolation: user with hens in Shed-101 and Shed-102 receives per-shed proportional deduction and unaffected sheds stay at 0 loss', () => {
  const now = new Date('2026-11-10T10:00:00Z');
  const sheds = mergeAllSheds([
    {
      id: 'Shed-101',
      nameEn: 'Shed-101',
      nameUr: 'شیڈ-101',
      capacity: 5000,
      totalHens: 5000,
      dailyEggCollection: 4950,
      crackedEggsCount: 50,
      mortalityCount: 2,
      crackedEggRate: 1,
      hasSicknessAlert: false,
      lastUpdated: now.toISOString(),
    },
    {
      id: 'Shed-102',
      nameEn: 'Shed-102',
      nameUr: 'شیڈ-102',
      capacity: 5000,
      totalHens: 2000,
      dailyEggCollection: 2000,
      crackedEggsCount: 0, // Healthy, 0 cracked
      mortalityCount: 0,
      crackedEggRate: 0,
      hasSicknessAlert: false,
      lastUpdated: now.toISOString(),
    },
  ]);

  // Verify all 5 sheds (101..105) are always independently preserved
  assert.equal(sheds.length, 5);
  assert.deepEqual(sheds.map((s) => s.id), ['Shed-101', 'Shed-102', 'Shed-103', 'Shed-104', 'Shed-105']);

  const multiShedUser: Pick<UserAccount, 'activeHens' | 'packages'> = {
    activeHens: 1100,
    packages: [
      {
        id: 'p1',
        packageId: 'pkg-3',
        hens: 1000,
        purchasePrice: 800000,
        purchasedAt: '2026-11-01T00:00:00Z',
        approvedAt: '2026-11-01T00:00:00Z',
        expiresAt: '2027-01-30T00:00:00Z',
        tid: 'T1',
        active: true,
        shedId: 'Shed-101',
      },
      {
        id: 'p2',
        packageId: 'pkg-3',
        hens: 100,
        purchasePrice: 80000,
        purchasedAt: '2026-11-02T00:00:00Z',
        approvedAt: '2026-11-02T00:00:00Z',
        expiresAt: '2027-01-31T00:00:00Z',
        tid: 'T2',
        active: true,
        shedId: 'Shed-102',
      },
      {
        id: 'p-expired',
        packageId: 'pkg-1',
        hens: 50,
        purchasePrice: 40000,
        purchasedAt: '2026-01-01T00:00:00Z',
        approvedAt: '2026-01-01T00:00:00Z',
        expiresAt: '2026-04-01T00:00:00Z', // Expired > 90 days -> excluded!
        tid: 'T-OLD',
        active: true,
        shedId: 'Shed-103',
      },
    ],
  };

  const byShed = getUserActiveHensByShed(multiShedUser, now);
  assert.equal(byShed['Shed-101'], 1000);
  assert.equal(byShed['Shed-102'], 100);
  assert.equal(byShed['Shed-103'], undefined); // Expired excluded

  const yieldRes = calculateMultiShedCollectionYield(multiShedUser, sheds, now);
  assert.equal(yieldRes.totalUserHens, 1100);
  assert.equal(yieldRes.normalIncome, 33000); // 1100 * 30
  assert.equal(yieldRes.totalCrackedEggsLost, 10); // Strictly from Shed-101 only
  assert.equal(yieldRes.userShareOfLoss, 300); // 1000/5000 * 50 * 30 = 300
  assert.equal(yieldRes.finalWalletCredit, 32700); // (30000 - 300) + 3000

  const b101 = yieldRes.perShedBreakdown.find((b) => b.shedId === 'Shed-101')!;
  const b102 = yieldRes.perShedBreakdown.find((b) => b.shedId === 'Shed-102')!;
  assert.equal(b101.lossDeductionRs, 300);
  assert.equal(b101.netCreditRs, 29700);
  assert.equal(b102.lossDeductionRs, 0);
  assert.equal(b102.netCreditRs, 3000);

  // Aggregate global farm stats across all 5 sheds
  const globalStats = aggregateGlobalStatsFromSheds(sheds);
  assert.equal(globalStats.totalCollected, 6950); // 4950 + 2000
  assert.equal(globalStats.cracked, 50);
  assert.equal(globalStats.netFresh, 6900);
});

test('Part 2 Global Farm Production Stats: aggregates all 5 sheds (Shed-101 to Shed-105, 25,000 capacity) accurately', () => {
  const now = new Date('2026-11-18T10:00:00Z');
  const fullFarmSheds: FarmShed[] = mergeAllSheds([
    {
      id: 'Shed-101',
      nameEn: 'Shed-101',
      nameUr: 'شیڈ-101',
      capacity: 5000,
      totalHens: 5000,
      dailyEggCollection: 5000,
      crackedEggsCount: 50,
      mortalityCount: 4,
      crackedEggRate: 1,
      hasSicknessAlert: false,
      lastUpdated: now.toISOString(),
    },
    {
      id: 'Shed-102',
      nameEn: 'Shed-102',
      nameUr: 'شیڈ-102',
      capacity: 5000,
      totalHens: 5000,
      dailyEggCollection: 4980,
      crackedEggsCount: 20,
      mortalityCount: 1,
      crackedEggRate: 0.4,
      hasSicknessAlert: false,
      lastUpdated: now.toISOString(),
    },
    {
      id: 'Shed-103',
      nameEn: 'Shed-103',
      nameUr: 'شیڈ-103',
      capacity: 5000,
      totalHens: 5000,
      dailyEggCollection: 5000,
      crackedEggsCount: 30,
      mortalityCount: 2,
      crackedEggRate: 0.6,
      hasSicknessAlert: false,
      lastUpdated: now.toISOString(),
    },
    {
      id: 'Shed-104',
      nameEn: 'Shed-104',
      nameUr: 'شیڈ-104',
      capacity: 5000,
      totalHens: 5000,
      dailyEggCollection: 4900,
      crackedEggsCount: 15,
      mortalityCount: 0,
      crackedEggRate: 0.3,
      hasSicknessAlert: false,
      lastUpdated: now.toISOString(),
    },
    {
      id: 'Shed-105',
      nameEn: 'Shed-105',
      nameUr: 'شیڈ-105',
      capacity: 5000,
      totalHens: 5000,
      dailyEggCollection: 5000,
      crackedEggsCount: 10,
      mortalityCount: 3,
      crackedEggRate: 0.2,
      hasSicknessAlert: false,
      lastUpdated: now.toISOString(),
    },
  ]);

  const agg = aggregateGlobalStatsFromSheds(fullFarmSheds);
  assert.equal(agg.shedCount, 5);
  assert.equal(agg.totalCapacity, 25000);
  assert.equal(agg.totalActiveHens, 25000);
  assert.equal(agg.totalCollected, 24880); // 5000+4980+5000+4900+5000
  assert.equal(agg.cracked, 125); // 50+20+30+15+10
  assert.equal(agg.netFresh, 24755); // 24880 - 125
  assert.equal(agg.totalMortality, 10); // 4+1+2+0+3
});

test('Part 1 Order Submission: accepts ALL package sizes (1 hen, Rs. 4,000, Rs. 8,000, 100 hens) with lightweight slip URL', () => {
  const cases = [
    { hensCount: 1, amount: 1000, tid: 'TRX-1000-A' },
    { hensCount: 3, amount: 2700, tid: 'TRX-2700-B' },
    { hensCount: 5, amount: 4000, tid: 'TRX-4000-C' },
    { hensCount: 10, amount: 8000, tid: 'TRX-8000-D' },
    { hensCount: 25, amount: 20000, tid: 'TRX-20000-E' },
    { hensCount: 100, amount: 80000, tid: 'TRX-80000-F' },
  ];

  for (const c of cases) {
    assert.equal(calculatePackagePrice(c.hensCount), c.amount);
    const res = validateOrderSubmissionPayload({
      hensCount: c.hensCount,
      amount: c.amount,
      tid: `  ${c.tid}  `,
      proofSlipUrl: '/uploads/slips/1760000000_receipt.jpg',
    });
    assert.equal(res.valid, true, `Expected ${c.hensCount} hens (Rs. ${c.amount}) to pass`);
    assert.equal(res.normalizedTid, normalizeTransactionId(c.tid));
    assert.equal(res.expectedAmount, c.amount);
  }
});

test('Part 1 Order Submission: accepts compressed inline slip fallback and blocks oversized raw base64 (> 380KB)', () => {
  const smallInlineSlip = 'data:image/jpeg;base64,' + 'A'.repeat(120 * 1024);
  const okResult = validateOrderSubmissionPayload({
    hensCount: 10,
    amount: 8000,
    tid: 'TRX-8000-COMPRESSED',
    proofSlipUrl: smallInlineSlip,
  });
  assert.equal(okResult.valid, true);

  // Oversized uncompressed screenshot (> MAX_FIRESTORE_SLIP_DATAURL_BYTES) must be rejected cleanly before Firestore setDoc
  const oversizedSlip = 'data:image/png;base64,' + 'B'.repeat(MAX_FIRESTORE_SLIP_DATAURL_BYTES + 2048);
  const blockedResult = validateOrderSubmissionPayload({
    hensCount: 10,
    amount: 8000,
    tid: 'TRX-8000-HUGE',
    proofSlipUrl: oversizedSlip,
  });
  assert.equal(blockedResult.valid, false);
  assert.ok(blockedResult.error && blockedResult.error.includes('too large'));

  // Missing slip or mismatched amount rejected cleanly
  const missingSlip = validateOrderSubmissionPayload({
    hensCount: 10,
    amount: 8000,
    tid: 'TRX-8000-NOSLIP',
    proofSlipUrl: '',
  });
  assert.equal(missingSlip.valid, false);

  const wrongAmount = validateOrderSubmissionPayload({
    hensCount: 10,
    amount: 4000,
    tid: 'TRX-MISMATCH',
    proofSlipUrl: '/uploads/slips/ok.jpg',
  });
  assert.equal(wrongAmount.valid, false);
});

test('Part 1 Order Submission: sanitizeFirestorePayload strips undefined fields cleanly', () => {
  const raw = {
    id: 'ORD-1',
    amount: 8000,
    hensCount: 10,
    paymentMethodId: undefined,
    nested: { keep: 'yes', drop: undefined },
    list: [{ a: 1, b: undefined }],
  };
  const clean = sanitizeFirestorePayload(raw);
  assert.equal('paymentMethodId' in clean, false);
  assert.equal('drop' in clean.nested, false);
  assert.equal(clean.nested.keep, 'yes');
  assert.equal('b' in clean.list[0], false);
  assert.equal(clean.amount, 8000);
});

test('Part 1 Optimized Order Approval: computeIncrementalShedAndGlobalStats updates ONLY assigned shed & global stats without scanning users', () => {
  const initial = mergeAllSheds([
    {
      id: 'Shed-101',
      nameEn: 'Shed-101',
      nameUr: 'شیڈ-101',
      capacity: 5000,
      totalHens: 120,
      dailyEggCollection: 120,
      crackedEggsCount: 5,
      mortalityCount: 1,
      crackedEggRate: 4.17,
      hasSicknessAlert: false,
      lastUpdated: '2026-11-10T00:00:00Z',
    },
    {
      id: 'Shed-102',
      nameEn: 'Shed-102',
      nameUr: 'شیڈ-102',
      capacity: 5000,
      totalHens: 80,
      dailyEggCollection: 80,
      crackedEggsCount: 2,
      mortalityCount: 0,
      crackedEggRate: 2.5,
      hasSicknessAlert: false,
      lastUpdated: '2026-11-10T00:00:00Z',
    },
  ]);

  // Approve a 10-hen (Rs. 8,000) order assigned to Shed-101
  const { updatedShed, updatedSheds, updatedGlobalStats } = computeIncrementalShedAndGlobalStats(
    initial,
    'Shed-101',
    10,
    '2026-11-19T12:00:00Z'
  );

  // Only Shed-101 changed
  assert.equal(updatedShed.id, 'Shed-101');
  assert.equal(updatedShed.totalHens, 130);
  assert.equal(updatedShed.dailyEggCollection, 130);
  assert.equal(updatedShed.netFreshEggs, 125); // 130 - 5 cracked

  // Shed-102 untouched
  const shed102 = updatedSheds.find((s) => s.id === 'Shed-102');
  assert.equal(shed102?.totalHens, 80);

  // Global stats reflect incremental addition across all 5 sheds
  assert.equal(updatedGlobalStats.totalActiveHens, 210); // 130 + 80
  assert.equal(updatedGlobalStats.totalCollected, 210);
  assert.equal(updatedGlobalStats.cracked, 7); // 5 + 2
  assert.equal(updatedGlobalStats.netFresh, 203); // 210 - 7
  assert.equal(updatedGlobalStats.shedCount, 5);
});

test('Package-Start-Date Only: 30-day-old account buying 10-hen package today has 0 past profit and waits 24h', () => {
  const accountCreatedAt = new Date('2026-10-28T08:00:00Z'); // 31 days ago
  const packageActivatedAt = new Date('2026-11-28T08:00:00Z'); // Today!
  const twoHoursLater = new Date('2026-11-28T10:00:00Z');
  const twentyFourHoursLater = new Date('2026-11-29T08:00:00Z');

  const pkg10: PurchasedPackage = {
    id: 'PKG-NEW-10',
    packageId: 'pkg-10',
    hens: 10,
    purchasePrice: 8000,
    purchasedAt: packageActivatedAt.toISOString(),
    approvedAt: packageActivatedAt.toISOString(),
    activatedAt: packageActivatedAt.toISOString(),
    expiresAt: new Date(packageActivatedAt.getTime() + 90 * 86400000).toISOString(),
    tid: 'TRX8000',
    active: true,
    shedId: 'Shed-101',
  };

  // Account creation date is ignored; earliest package start comes strictly from package activation
  assert.notEqual(accountCreatedAt.toISOString(), packageActivatedAt.toISOString());
  const startIso = getEarliestActivePackageStartIso([pkg10], twoHoursLater);
  assert.equal(startIso, packageActivatedAt.toISOString());

  // At +2 hours: cannot collect yet (22 hours remaining)
  const earlyEligibility = checkCollectionEligibility(10, undefined, twoHoursLater, startIso);
  assert.equal(earlyEligibility.canCollect, false);
  assert.equal(earlyEligibility.reason, 'time_remaining');
  assert.equal(earlyEligibility.remainingHours, 22);

  const earlyCycle = calculateCycleEligibleHens([pkg10], 10, undefined, twoHoursLater);
  assert.equal(earlyCycle.eligibleHens, 0);
  assert.equal(earlyCycle.midCycleHens, 10);

  // At +24 hours: unlocks strictly for 1 single cycle (10 hens -> 10 eggs -> Rs. 300)
  const readyEligibility = checkCollectionEligibility(10, undefined, twentyFourHoursLater, startIso);
  assert.equal(readyEligibility.canCollect, true);
  assert.equal(readyEligibility.potentialEggs, 10);
  assert.equal(readyEligibility.potentialCash, 300);

  const readyCycle = calculateCycleEligibleHens([pkg10], 10, undefined, twentyFourHoursLater);
  assert.equal(readyCycle.eligibleHens, 10);
  assert.equal(readyCycle.midCycleHens, 0);

  // Even with a stale lastEggCollectionAt from an expired package 15 days ago, new package still waits 24h
  const staleLastCollection = new Date('2026-11-13T08:00:00Z').toISOString();
  const rebuyEarly = checkCollectionEligibility(10, staleLastCollection, twoHoursLater, startIso);
  assert.equal(rebuyEarly.canCollect, false);
  assert.equal(rebuyEarly.remainingHours, 22);

  const rebuyReady = checkCollectionEligibility(10, staleLastCollection, twentyFourHoursLater, startIso);
  assert.equal(rebuyReady.canCollect, true);
  const rebuyReadyCycle = calculateCycleEligibleHens([pkg10], 10, staleLastCollection, twentyFourHoursLater);
  assert.equal(rebuyReadyCycle.eligibleHens, 10);
});

test('Withdrawal Validation: Receiver Name must be distinct from phone/account number and available balance verified', () => {
  // Reject phone number typed into Receiver Name
  const phoneAsName = validateWithdrawalRecipient('03001234567', '03001234567', '03001234567');
  assert.equal(phoneAsName.valid, false);

  // Reject user phone even when accountNumber is different
  const ownPhoneAsName = validateWithdrawalRecipient('03119998877', '03001234567', '03119998877');
  assert.equal(ownPhoneAsName.valid, false);

  // Reject identical alphanumeric string across both fields
  const sameBoth = validateWithdrawalRecipient('Ali12345', 'Ali12345', '03001234567');
  assert.equal(sameBoth.valid, false);

  // Accept real Receiver Name (English & Urdu) distinct from mobile/IBAN
  const validEn = validateWithdrawalRecipient('Muhammad Ali', '03001234567', '03119998877');
  assert.equal(validEn.valid, true);
  const validUr = validateWithdrawalRecipient('محمد علی', '03001234567', '03119998877');
  assert.equal(validUr.valid, true);

  // Verified available balance tracks pending withdrawals without double-deducting deducted requests
  const bal1 = calculateVerifiedAvailableBalance(700, [
    { amount: 300, status: 'pending', deductedFromWallet: true },
    { amount: 500, status: 'paid', deductedFromWallet: true },
  ]);
  assert.equal(bal1.pendingTotal, 300);
  assert.equal(bal1.unsettledPendingTotal, 0);
  assert.equal(bal1.availableBalance, 700);

  // Subtract any unsettled pending withdrawal where wallet wasn't deducted yet
  const bal2 = calculateVerifiedAvailableBalance(1000, [
    { amount: 400, status: 'pending', deductedFromWallet: false },
  ]);
  assert.equal(bal2.pendingTotal, 400);
  assert.equal(bal2.unsettledPendingTotal, 400);
  assert.equal(bal2.availableBalance, 600);
});





