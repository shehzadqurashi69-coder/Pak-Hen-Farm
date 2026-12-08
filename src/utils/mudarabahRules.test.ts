import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMudarabahPeriodFinancials,
  calculateUserActivePrincipalCapital,
  calculatePackageActiveDaysInPeriod,
  calculateMudarabahDistribution,
  normalizePayoutAccountKey,
  validatePersonalPayoutAccountBinding,
  addCalendarMonthsUtc,
  calculateCapitalExitNoticeSchedule,
  validateCapitalExitRequest,
  calculateCapitalExitSettlement,
  calculateDailyFarmRecordFinancials,
  calculateUserDailyCollectionFromFarmRecord,
  MUDARABAH_AGREEMENT_VERSION,
  hasAcceptedCurrentMudarabahAgreement,
  buildUserTransparencySummary,
  buildAdminTransparencySummary,
} from './mudarabahRules';
import {
  PurchasedPackage,
  UserAccount,
  DailyFarmRecord,
  EggCollectionRecord,
  WithdrawalRequest,
  HenOrder,
  CapitalExitRequest,
  MudarabahPeriodRecord,
} from '../types/farm';

function makePkg(overrides: Partial<PurchasedPackage> = {}): PurchasedPackage {
  return {
    id: 'PKG-1',
    packageId: 'pkg-10',
    hens: 10,
    purchasePrice: 8000,
    purchasedAt: '2026-11-01T00:00:00.000Z',
    approvedAt: '2026-11-01T00:00:00.000Z',
    activatedAt: '2026-11-01T00:00:00.000Z',
    expiresAt: '2027-01-30T00:00:00.000Z',
    tid: 'TID-1',
    active: true,
    shedId: 'Shed-101',
    ...overrides,
  };
}

function makeInvestor(overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    id: 'USR-1',
    email: 'inv1@pakhen.test',
    password: 'pass',
    fullName: 'Investor One',
    phone: '03001112222',
    easypaisaTitle: 'Investor One',
    easypaisaNumber: '03001112222',
    role: 'user',
    walletBalance: 1000,
    activeHens: 10,
    referralCode: 'PHF-INV1-1234',
    createdAt: '2026-10-01T00:00:00.000Z',
    packages: [makePkg()],
    ...overrides,
  };
}

test('1. Real Farm Net Profit/Loss Calculation: revenue minus all real expenses', () => {
  const profit = calculateMudarabahPeriodFinancials({
    eggsSold: 10000,
    actualMarketPricePkr: 28, // 280,000
    otherFarmIncomePkr: 20000, // total revenue = 300,000
    feedCostPkr: 110000,
    medicineVaccinesCostPkr: 15000,
    staffSalariesCostPkr: 40000,
    otherOperationalExpensesPkr: 25000,
    naturalMortalityLossAdjustmentPkr: 10000, // total expenses = 200,000
  });

  assert.equal(profit.eggRevenuePkr, 280000);
  assert.equal(profit.totalRevenuePkr, 300000);
  assert.equal(profit.totalExpensesPkr, 200000);
  assert.equal(profit.netProfitOrLossPkr, 100000);
  assert.equal(profit.outcome, 'profit');

  const loss = calculateMudarabahPeriodFinancials({
    eggsSold: 3000,
    actualMarketPricePkr: 25, // 75,000
    otherFarmIncomePkr: 5000, // total revenue = 80,000
    feedCostPkr: 70000,
    medicineVaccinesCostPkr: 20000,
    staffSalariesCostPkr: 25000,
    otherOperationalExpensesPkr: 10000,
    naturalMortalityLossAdjustmentPkr: 5000, // total expenses = 130,000
  });

  assert.equal(loss.totalRevenuePkr, 80000);
  assert.equal(loss.totalExpensesPkr, 130000);
  assert.equal(loss.netProfitOrLossPkr, -50000);
  assert.equal(loss.outcome, 'loss');
});

test('2. 50/50 Mudarabah Profit Sharing weighted strictly by active capital AND active duration', () => {
  const periodStart = '2026-11-01T00:00:00.000Z';
  const periodEnd = '2026-12-01T00:00:00.000Z'; // 30 days

  // Investor A: Rs. 20,000 active for full 30 days -> weight = 600,000 (75%)
  const invA = makeInvestor({
    id: 'USR-A',
    fullName: 'Ali',
    packages: [
      makePkg({
        id: 'PKG-A',
        purchasePrice: 20000,
        activatedAt: '2026-11-01T00:00:00.000Z',
        expiresAt: '2027-01-30T00:00:00.000Z',
      }),
    ],
  });

  // Investor B: Rs. 20,000 active only for last 10 days -> weight = 200,000 (25%)
  const invB = makeInvestor({
    id: 'USR-B',
    fullName: 'Sara',
    packages: [
      makePkg({
        id: 'PKG-B',
        purchasePrice: 20000,
        activatedAt: '2026-11-21T00:00:00.000Z',
        expiresAt: '2027-02-19T00:00:00.000Z',
      }),
    ],
  });

  // Net Profit = 100,000 -> 50% Mudarib (50,000) & 50% Investor Pool (50,000)
  const dist = calculateMudarabahDistribution(
    {
      periodLabel: 'Nov 2026',
      periodStart,
      periodEnd,
      eggsSold: 10000,
      actualMarketPricePkr: 30,
      otherFarmIncomePkr: 0,
      feedCostPkr: 150000,
      medicineVaccinesCostPkr: 20000,
      staffSalariesCostPkr: 20000,
      otherOperationalExpensesPkr: 10000,
      naturalMortalityLossAdjustmentPkr: 0,
      reserveAllocationPercent: 0,
    },
    [invA, invB],
    5000
  );

  assert.equal(dist.financials.netProfitOrLossPkr, 100000);
  assert.equal(dist.mudaribSharePkr, 50000);
  assert.equal(dist.investorPoolSharePkr, 50000);
  assert.equal(dist.reserveAfterPkr, 5000);

  const allocA = dist.allocations.find((a) => a.userId === 'USR-A')!;
  const allocB = dist.allocations.find((a) => a.userId === 'USR-B')!;
  assert.equal(allocA.activeDaysInPeriod, 30);
  assert.equal(allocB.activeDaysInPeriod, 10);
  assert.equal(allocA.profitCreditPkr, 37500); // 75% of 50,000
  assert.equal(allocB.profitCreditPkr, 12500); // 25% of 50,000
  assert.equal(allocA.capitalLossDeductionPkr, 0);
  assert.equal(allocB.capitalLossDeductionPkr, 0);
});

test('3. Loss Sharing Rules: offset reserve first, then deduct remainder proportionally from investor capital with Rs. 0 Mudarib fee', () => {
  const periodStart = '2026-11-01T00:00:00.000Z';
  const periodEnd = '2026-12-01T00:00:00.000Z';

  // Investor A: Rs. 60,000 capital (60%), Investor B: Rs. 40,000 capital (40%)
  const invA = makeInvestor({
    id: 'USR-A',
    packages: [makePkg({ purchasePrice: 60000 })],
  });
  const invB = makeInvestor({
    id: 'USR-B',
    packages: [makePkg({ purchasePrice: 40000 })],
  });

  // Net Loss = -30,000; Undistributed Profit Reserve = 10,000
  // -> Reserve absorbs 10,000 (drops to 0), remaining 20,000 deducted from investor capital (12,000 / 8,000)
  // -> Pak Hen Farm gets Rs. 0 profit and Rs. 0 management fee
  const lossDist = calculateMudarabahDistribution(
    {
      periodLabel: 'Loss Period',
      periodStart,
      periodEnd,
      eggsSold: 2000,
      actualMarketPricePkr: 25, // 50,000 rev
      otherFarmIncomePkr: 0,
      feedCostPkr: 50000,
      medicineVaccinesCostPkr: 15000,
      staffSalariesCostPkr: 10000,
      otherOperationalExpensesPkr: 5000,
      naturalMortalityLossAdjustmentPkr: 0, // 80,000 exp -> -30,000 loss
      mudaribNegligenceRecorded: false,
    },
    [invA, invB],
    10000
  );

  assert.equal(lossDist.financials.netProfitOrLossPkr, -30000);
  assert.equal(lossDist.reserveOffsetUsedPkr, 10000);
  assert.equal(lossDist.reserveAfterPkr, 0);
  assert.equal(lossDist.investorCapitalLossPoolPkr, 20000);
  assert.equal(lossDist.mudaribSharePkr, 0);
  assert.equal(lossDist.mudaribManagementFeePkr, 0);
  assert.equal(lossDist.mudaribLiabilityPkr, 0);

  const allocA = lossDist.allocations.find((a) => a.userId === 'USR-A')!;
  const allocB = lossDist.allocations.find((a) => a.userId === 'USR-B')!;
  assert.equal(allocA.capitalLossDeductionPkr, 12000);
  assert.equal(allocB.capitalLossDeductionPkr, 8000);

  // If Mudarib negligence/breach IS recorded: Mudarib bears full Rs. 30,000 loss; investors & reserve are protected
  const negligenceDist = calculateMudarabahDistribution(
    {
      periodLabel: 'Negligence Period',
      periodStart,
      periodEnd,
      eggsSold: 2000,
      actualMarketPricePkr: 25,
      otherFarmIncomePkr: 0,
      feedCostPkr: 50000,
      medicineVaccinesCostPkr: 15000,
      staffSalariesCostPkr: 10000,
      otherOperationalExpensesPkr: 5000,
      naturalMortalityLossAdjustmentPkr: 0,
      mudaribNegligenceRecorded: true,
      negligenceNote: 'Missed biosecurity protocol',
    },
    [invA, invB],
    10000
  );

  assert.equal(negligenceDist.mudaribLiabilityPkr, 30000);
  assert.equal(negligenceDist.reserveOffsetUsedPkr, 0);
  assert.equal(negligenceDist.reserveAfterPkr, 10000);
  assert.equal(negligenceDist.investorCapitalLossPoolPkr, 0);
  assert.equal(negligenceDist.allocations[0].capitalLossDeductionPkr, 0);
  assert.equal(negligenceDist.allocations[1].capitalLossDeductionPkr, 0);
});

test('4. One User = One Personal Bank/Wallet Account enforcement', () => {
  assert.equal(normalizePayoutAccountKey('+92 300-1234567'), '03001234567');
  assert.equal(normalizePayoutAccountKey('0300 123 4567'), '03001234567');
  assert.equal(normalizePayoutAccountKey('pk00 mezn 0001 2345'), 'PK00MEZN00012345');

  // Same user matching their locked personal account -> allowed
  const okOwn = validatePersonalPayoutAccountBinding({
    userId: 'USR-1',
    requestedAccountNumber: '+92-300-1234567',
    userLockedAccountKey: '03001234567',
    userLockedAccountNumber: '03001234567',
    existingLockOwnerUserId: 'USR-1',
  });
  assert.equal(okOwn.valid, true);

  // User trying to withdraw to a second/different account -> blocked
  const diffAccount = validatePersonalPayoutAccountBinding({
    userId: 'USR-1',
    requestedAccountNumber: '03119998877',
    userLockedAccountKey: '03001234567',
    userLockedAccountNumber: '03001234567',
    existingLockOwnerUserId: null,
  });
  assert.equal(diffAccount.valid, false);
  assert.match(diffAccount.error || '', /One User = One Personal Account/);

  // Another user trying to reuse an account already bound to USR-1 -> blocked
  const sharedAccount = validatePersonalPayoutAccountBinding({
    userId: 'USR-2',
    requestedAccountNumber: '03001234567',
    existingLockOwnerUserId: 'USR-1',
  });
  assert.equal(sharedAccount.valid, false);
  assert.match(sharedAccount.error || '', /already registered to another member/);
});

test('5. 2-Month Capital Exit Notice schedule, validation, and PnL-adjusted settlement', () => {
  const reqDate = new Date('2026-12-08T10:00:00.000Z');
  const endDate = addCalendarMonthsUtc(reqDate, 2);
  assert.equal(endDate.toISOString(), '2027-02-08T10:00:00.000Z');

  // Month-end clamping safety: Dec 31 + 2 months -> Feb 28 (non-leap year 2027)
  const dec31 = new Date('2026-12-31T00:00:00.000Z');
  assert.equal(addCalendarMonthsUtc(dec31, 2).toISOString(), '2027-02-28T00:00:00.000Z');

  const midNotice = calculateCapitalExitNoticeSchedule(reqDate, new Date('2027-01-08T10:00:00.000Z'));
  assert.equal(midNotice.isMaturedForSettlement, false);
  assert.equal(midNotice.daysRemaining, 31);

  const matured = calculateCapitalExitNoticeSchedule(reqDate, new Date('2027-02-08T10:00:00.000Z'));
  assert.equal(matured.isMaturedForSettlement, true);
  assert.equal(matured.daysRemaining, 0);

  // Validation against active capital & existing notices
  const user = makeInvestor({
    packages: [makePkg({ purchasePrice: 8000 })],
    capitalLossAdjustmentsTotal: 500, // net active capital = 7,500
  });
  const activeCap = calculateUserActivePrincipalCapital(user, new Date('2026-12-08T00:00:00.000Z'));
  assert.equal(activeCap, 7500);

  const validReq = validateCapitalExitRequest({
    requestedCapitalPkr: 5000,
    activePrincipalCapitalPkr: activeCap,
    existingExitRequests: [],
  });
  assert.equal(validReq.valid, true);
  assert.equal(validReq.availableCapitalForExitPkr, 7500);

  const overReq = validateCapitalExitRequest({
    requestedCapitalPkr: 4000,
    activePrincipalCapitalPkr: activeCap,
    existingExitRequests: [{ requestedCapitalPkr: 5000, status: 'notice_active' }],
  });
  assert.equal(overReq.valid, false);
  assert.equal(overReq.availableCapitalForExitPkr, 2500);

  // Final settlement reflects actual farm P&L accrued during the 2-month notice window
  const settledWithLoss = calculateCapitalExitSettlement(5000, -450);
  assert.equal(settledWithLoss.finalSettlementPkr, 4550);

  const settledWithProfit = calculateCapitalExitSettlement(5000, 620);
  assert.equal(settledWithProfit.finalSettlementPkr, 5620);

  // Package active duration ignores days before package activation
  const overlapDays = calculatePackageActiveDaysInPeriod(
    makePkg({ activatedAt: '2026-11-16T00:00:00.000Z', expiresAt: '2027-02-14T00:00:00.000Z' }),
    new Date('2026-11-01T00:00:00.000Z').getTime(),
    new Date('2026-12-01T00:00:00.000Z').getTime()
  );
  assert.equal(overlapDays, 15);
});

test('6. Part 2 Daily Farm Record: auto-calculates Gross Revenue, Total Expenses, Net P&L, and 50/50 Mudarabah shares', () => {
  // Profitable farm day
  const profitDay = calculateDailyFarmRecordFinancials({
    aliveHensCount: 1000,
    naturalMortalityCount: 2,
    eggsProduced: 920,
    eggsSold: 900,
    eggMarketPricePkr: 28, // 25,200 egg revenue
    otherFarmIncomePkr: 800, // gross revenue = 26,000
    feedCostPkr: 10000,
    medicineVaccineCostPkr: 1500,
    staffSalariesPkr: 2500,
    otherFarmExpensesPkr: 2000, // total expenses = 16,000
  });

  assert.equal(profitDay.eggSalesRevenuePkr, 25200);
  assert.equal(profitDay.grossRevenuePkr, 26000);
  assert.equal(profitDay.totalExpensesPkr, 16000);
  assert.equal(profitDay.netProfitOrLossPkr, 10000);
  assert.equal(profitDay.outcome, 'profit');
  assert.equal(profitDay.mudaribSharePkr, 5000); // 50% Pak Hen Farm
  assert.equal(profitDay.investorPoolSharePkr, 5000); // 50% Investor Pool
  assert.equal(profitDay.investorProfitPerAliveHenPkr, 5); // 5,000 / 1,000 alive hens
  assert.equal(profitDay.eggsProducedPerAliveHen, 0.92);

  // Loss day: Mudarib gets Rs. 0 profit/fee and Investor Pool profit is Rs. 0
  const lossDay = calculateDailyFarmRecordFinancials({
    aliveHensCount: 1000,
    naturalMortalityCount: 8,
    eggsProduced: 600,
    eggsSold: 550,
    eggMarketPricePkr: 24, // 13,200 gross revenue
    otherFarmIncomePkr: 0,
    feedCostPkr: 12000,
    medicineVaccineCostPkr: 4000,
    staffSalariesPkr: 2500,
    otherFarmExpensesPkr: 1700, // 20,200 expenses -> -7,000 loss
  });

  assert.equal(lossDay.grossRevenuePkr, 13200);
  assert.equal(lossDay.totalExpensesPkr, 20200);
  assert.equal(lossDay.netProfitOrLossPkr, -7000);
  assert.equal(lossDay.outcome, 'loss');
  assert.equal(lossDay.mudaribSharePkr, 0);
  assert.equal(lossDay.investorPoolSharePkr, 0);
  assert.equal(lossDay.investorProfitPerAliveHenPkr, 0);
});

test('7. Part 2 User Daily Collection reflects actual recorded farm performance (never fixed Rs. 30/egg)', () => {
  // Case A: No admin record posted yet -> Rs. 0, never fixed Rs. 30/egg
  const pending = calculateUserDailyCollectionFromFarmRecord(10, null);
  assert.equal(pending.hasFarmRecord, false);
  assert.equal(pending.farmOutcome, 'pending');
  assert.equal(pending.finalWalletCreditPkr, 0);
  assert.equal(pending.eggsShare, 0);

  // Case B: Profitable day (1,000 alive hens, 920 eggs produced, Rs. 5,000 investor pool)
  // User with 100 hens (10% of alive flock) gets 92 eggs share & Rs. 500 profit (NOT Rs. 3,000 fixed!)
  const profitRecord: DailyFarmRecord = {
    id: 'DFR-2026-12-08',
    recordDate: '2026-12-08',
    periodType: 'daily',
    aliveHensCount: 1000,
    naturalMortalityCount: 2,
    eggsProduced: 920,
    eggsSold: 900,
    eggMarketPricePkr: 28,
    otherFarmIncomePkr: 800,
    eggSalesRevenuePkr: 25200,
    grossRevenuePkr: 26000,
    feedCostPkr: 10000,
    medicineVaccineCostPkr: 1500,
    staffSalariesPkr: 2500,
    otherFarmExpensesPkr: 2000,
    totalExpensesPkr: 16000,
    netProfitOrLossPkr: 10000,
    outcome: 'profit',
    mudaribSharePkr: 5000,
    investorPoolSharePkr: 5000,
    investorProfitPerAliveHenPkr: 5,
    eggsProducedPerAliveHen: 0.92,
    recordedAt: '2026-12-08T10:00:00.000Z',
    recordedBy: 'admin@pakhen.test',
  };

  const userProfit = calculateUserDailyCollectionFromFarmRecord(100, profitRecord);
  assert.equal(userProfit.hasFarmRecord, true);
  assert.equal(userProfit.farmOutcome, 'profit');
  assert.equal(userProfit.eggsShare, 92);
  assert.equal(userProfit.finalWalletCreditPkr, 500);
  assert.notEqual(userProfit.finalWalletCreditPkr, 100 * 30); // Strictly NOT fixed Rs. 30/egg!
  assert.equal(userProfit.proportionalFarmLossPkr, 0);

  // Case C: Loss day (-7,000 net loss) -> Rs. 0 wallet credit & transparent Rs. 700 proportional loss report
  const lossRecord: DailyFarmRecord = {
    ...profitRecord,
    id: 'DFR-2026-12-09',
    eggsProduced: 600,
    eggsSold: 550,
    eggMarketPricePkr: 24,
    grossRevenuePkr: 13200,
    totalExpensesPkr: 20200,
    netProfitOrLossPkr: -7000,
    outcome: 'loss',
    mudaribSharePkr: 0,
    investorPoolSharePkr: 0,
    investorProfitPerAliveHenPkr: 0,
  };

  const userLoss = calculateUserDailyCollectionFromFarmRecord(100, lossRecord);
  assert.equal(userLoss.hasFarmRecord, true);
  assert.equal(userLoss.farmOutcome, 'loss');
  assert.equal(userLoss.eggsShare, 60);
  assert.equal(userLoss.finalWalletCreditPkr, 0);
  assert.equal(userLoss.proportionalFarmLossPkr, 700);
});

test('8. Part 3 Mudarabah Agreement status & User Transparency Ledger preserve legacy data accurately', () => {
  const now = new Date('2026-12-08T12:00:00.000Z');
  const pkg = makePkg({
    id: 'PKG-T3',
    hens: 20,
    purchasePrice: 20000,
    purchasedAt: '2026-11-28T00:00:00.000Z',
    approvedAt: '2026-11-28T00:00:00.000Z',
    activatedAt: '2026-11-28T00:00:00.000Z',
    expiresAt: '2027-02-26T00:00:00.000Z',
  });
  const user: UserAccount = {
    id: 'u-trans-1',
    email: 'investor@pakhen.test',
    password: 'secret',
    fullName: 'Ali Investor',
    phone: '03001112222',
    easypaisaTitle: 'Ali Investor',
    easypaisaNumber: '03001112222',
    role: 'user',
    walletBalance: 4250,
    activeHens: 20,
    referralCode: 'ALI123',
    createdAt: '2026-01-01T00:00:00.000Z', // old account creation date must NOT inflate duration!
    packages: [pkg],
    capitalLossAdjustmentsTotal: 500,
  };

  assert.equal(hasAcceptedCurrentMudarabahAgreement(user), false);
  const acceptedUser: UserAccount = {
    ...user,
    mudarabahAgreementAcceptedAt: '2026-12-08T10:00:00.000Z',
    mudarabahAgreementVersion: MUDARABAH_AGREEMENT_VERSION,
  };
  assert.equal(hasAcceptedCurrentMudarabahAgreement(acceptedUser), true);

  const collections: EggCollectionRecord[] = [
    {
      id: 'col-1',
      userId: user.id,
      timestamp: '2026-12-07T10:00:00.000Z',
      date: '2026-12-07',
      hensCount: 20,
      eggsCollected: 18,
      cashEarned: 450,
      dailyFarmRecordDate: '2026-12-07',
      farmOutcome: 'profit',
      mudarabahBasis: 'actual_farm_record',
    },
  ];
  const withdrawals: WithdrawalRequest[] = [
    {
      id: 'wd-1',
      userId: user.id,
      userName: user.fullName,
      userEmail: user.email,
      amount: 1000,
      eggsEquivalent: 33,
      easypaisaNumber: '03001112222',
      easypaisaTitle: 'Ali Investor',
      status: 'paid',
      requestedAt: '2026-12-05T10:00:00.000Z',
    },
    {
      id: 'wd-2',
      userId: user.id,
      userName: user.fullName,
      userEmail: user.email,
      amount: 500,
      eggsEquivalent: 16,
      easypaisaNumber: '03001112222',
      easypaisaTitle: 'Ali Investor',
      status: 'pending',
      requestedAt: '2026-12-08T09:00:00.000Z',
    },
  ];
  const orders: HenOrder[] = [
    {
      id: 'ord-1',
      userId: user.id,
      userEmail: user.email,
      userName: user.fullName,
      userPhone: user.phone,
      packageId: 'pkg-20',
      hensCount: 20,
      amount: 20000,
      tid: 'TRX999',
      status: 'approved',
      submittedAt: '2026-11-28T00:00:00.000Z',
    },
  ];
  const capitalExits: CapitalExitRequest[] = [
    {
      id: 'exit-1',
      userId: user.id,
      userName: user.fullName,
      userEmail: user.email,
      requestedCapitalPkr: 10000,
      activeCapitalAtRequestPkr: 20000,
      payoutGateway: 'easypaisa',
      payoutAccountNumber: '03001112222',
      payoutAccountTitle: 'Ali Investor',
      requestedAt: '2026-12-01T00:00:00.000Z',
      noticeEndsAt: '2027-02-01T00:00:00.000Z',
      noticeMonths: 2,
      subjectToActualFarmPnL: true,
      cumulativePnLAdjustmentDuringNoticePkr: 0,
      status: 'notice_active',
    },
  ];

  const summary = buildUserTransparencySummary(
    acceptedUser,
    { collections, withdrawals, orders, capitalExits, totalFarmAliveHens: 200 },
    now
  );

  assert.equal(summary.activeHens, 20);
  assert.equal(summary.activeCapitalPkr, 20000);
  assert.equal(summary.netEffectiveCapitalPkr, 19500); // 20,000 - 500 capital loss adjustment
  assert.equal(summary.activeDurationDays, 11); // Nov 28 -> Dec 8 inclusive, NOT from Jan 1 accountCreatedAt!
  assert.equal(summary.estimatedPoolSharePercent, 10); // 20 / 200 = 10%
  assert.equal(summary.totalDailyCollectionsProfitPkr, 450);
  assert.equal(summary.paidWithdrawalsPkr, 1000);
  assert.equal(summary.pendingWithdrawalsPkr, 500);
  assert.equal(summary.pendingCapitalExitsPkr, 10000);
  assert.equal(summary.agreementAccepted, true);
  assert.equal(summary.unifiedTransactions.length, 5); // 1 order + 1 collection + 2 withdrawals + 1 exit
});

test('9. Part 3 Admin Transparency Ledger aggregates total pool, per-investor rows, farm summary, and payouts without dropping legacy users', () => {
  const now = new Date('2026-12-08T12:00:00.000Z');
  const legacyUser: UserAccount = {
    id: 'u-legacy',
    email: 'legacy@pakhen.test',
    password: 'x',
    fullName: 'Legacy Member',
    phone: '03009998888',
    easypaisaTitle: 'Legacy Member',
    easypaisaNumber: '03009998888',
    role: 'user',
    walletBalance: 7500,
    activeHens: 30,
    referralCode: 'LEG1',
    createdAt: '2026-06-01T00:00:00.000Z',
    packages: [], // Legacy user without packages array still keeps 30 hens & Rs. 30,000 capital!
  };
  const modernUser: UserAccount = {
    id: 'u-modern',
    email: 'modern@pakhen.test',
    password: 'x',
    fullName: 'Modern Member',
    phone: '03007776666',
    easypaisaTitle: 'Modern Member',
    easypaisaNumber: '03007776666',
    role: 'user',
    walletBalance: 2500,
    activeHens: 70,
    referralCode: 'MOD1',
    createdAt: '2026-11-01T00:00:00.000Z',
    packages: [makePkg({ hens: 70, purchasePrice: 70000 })],
    mudarabahAgreementAcceptedAt: '2026-12-08T10:00:00.000Z',
    mudarabahAgreementVersion: MUDARABAH_AGREEMENT_VERSION,
  };
  const adminAccount: UserAccount = { ...modernUser, id: 'u-admin', role: 'admin', activeHens: 0, packages: [] };

  const dailyRecords: DailyFarmRecord[] = [
    {
      id: 'DFR-1',
      recordDate: '2026-12-08',
      periodType: 'daily',
      aliveHensCount: 100,
      naturalMortalityCount: 1,
      eggsProduced: 92,
      eggsSold: 90,
      eggMarketPricePkr: 28,
      otherFarmIncomePkr: 0,
      eggSalesRevenuePkr: 2520,
      grossRevenuePkr: 2520,
      feedCostPkr: 1000,
      medicineVaccineCostPkr: 200,
      staffSalariesPkr: 220,
      otherFarmExpensesPkr: 100,
      totalExpensesPkr: 1520,
      netProfitOrLossPkr: 1000,
      outcome: 'profit',
      mudaribSharePkr: 500,
      investorPoolSharePkr: 500,
      investorProfitPerAliveHenPkr: 5,
      eggsProducedPerAliveHen: 0.92,
      recordedAt: '2026-12-08T08:00:00.000Z',
      recordedBy: 'admin@pakhen.test',
    },
  ];
  const periods: MudarabahPeriodRecord[] = [];
  const withdrawals: WithdrawalRequest[] = [
    {
      id: 'w-paid',
      userId: 'u-legacy',
      userName: 'Legacy Member',
      userEmail: 'legacy@pakhen.test',
      amount: 3000,
      eggsEquivalent: 100,
      easypaisaNumber: '03009998888',
      easypaisaTitle: 'Legacy Member',
      status: 'paid',
      requestedAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  const adminSummary = buildAdminTransparencySummary(
    {
      users: [legacyUser, modernUser, adminAccount],
      dailyFarmRecords: dailyRecords,
      mudarabahPeriods: periods,
      withdrawals,
      orders: [],
      capitalExits: [],
      reserve: {
        id: 'default',
        balancePkr: 12000,
        totalContributionsPkr: 12000,
        totalLossOffsetsPkr: 0,
        lastUpdatedAt: now.toISOString(),
      },
    },
    now
  );

  assert.equal(adminSummary.totalUsersCount, 2); // Admin excluded from investor pool
  assert.equal(adminSummary.totalActiveHens, 100); // 30 legacy + 70 modern
  assert.equal(adminSummary.totalInvestorPoolCapitalPkr, 100000); // 30,000 + 70,000
  assert.equal(adminSummary.totalWalletLiabilitiesPkr, 10000); // 7,500 + 2,500
  assert.equal(adminSummary.profitReserveBalancePkr, 12000);
  assert.equal(adminSummary.agreementAcceptedCount, 1);
  assert.equal(adminSummary.farmProductionSummary.totalGrossRevenuePkr, 2520);
  assert.equal(adminSummary.farmProductionSummary.totalExpensesPkr, 1520);
  assert.equal(adminSummary.farmProductionSummary.cumulativeNetProfitOrLossPkr, 1000);
  assert.equal(adminSummary.payoutAndSettlementSummary.paidWithdrawalsPkr, 3000);
  assert.equal(adminSummary.investorLedger.length, 2);
  assert.equal(adminSummary.investorLedger[0].userId, 'u-modern');
  assert.equal(adminSummary.investorLedger[0].poolSharePercent, 70);
  assert.equal(adminSummary.investorLedger[1].userId, 'u-legacy');
  assert.equal(adminSummary.investorLedger[1].poolSharePercent, 30);
  assert.equal(adminSummary.investorLedger[1].totalPaidWithdrawalsPkr, 3000);
});


