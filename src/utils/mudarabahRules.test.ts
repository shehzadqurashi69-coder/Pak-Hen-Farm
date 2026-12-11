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
  getUserAssignedShedIds,
  filterShedsForUser,
  filterDailyFarmRecordsForUserSheds,
  calculateDailyAutoDistributions,
  applyShedCapitalAndHenReductionToUser,
  FARM_SHED_IDS,
  isValidFarmShedId,
  validateDailyFarmEntryTarget,
  resolveCollectionRecordDate,
  buildUserDateWisePerformance,
  resolveUserLatestFarmShare,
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
    shedId: 'Shed-101',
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
      shedId: 'Shed-101',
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

test('10. Shed-Specific Data Filtering: user holding hens in Shed-101 ONLY sees Shed-101 sheds and daily farm records', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const shed101User: UserAccount = {
    id: 'u-s101',
    email: 's101@pakhen.test',
    password: 'x',
    fullName: 'Shed 101 Holder',
    phone: '03001110001',
    easypaisaTitle: 'Shed 101 Holder',
    easypaisaNumber: '03001110001',
    role: 'user',
    walletBalance: 5000,
    activeHens: 20,
    referralCode: 'S101',
    createdAt: '2026-01-01T00:00:00.000Z',
    packages: [
      makePkg({
        id: 'PKG-OLD-ONGOING',
        hens: 20,
        purchasePrice: 20000,
        purchasedAt: '2026-05-01T00:00:00.000Z', // > 90 days ago, still active under ongoing Mudarabah!
        approvedAt: '2026-05-01T00:00:00.000Z',
        activatedAt: '2026-05-01T00:00:00.000Z',
        expiresAt: '2026-07-30T00:00:00.000Z',
        shedId: 'Shed-101',
        active: true,
      }),
    ],
  };

  const assigned = getUserAssignedShedIds(shed101User, now);
  assert.deepEqual(assigned, ['Shed-101']);

  const allSheds = [
    { id: 'Shed-101', totalHens: 500 },
    { id: 'Shed-102', totalHens: 800 },
    { id: 'Shed-103', totalHens: 300 },
  ];
  const visibleSheds = filterShedsForUser(allSheds, shed101User, now);
  assert.equal(visibleSheds.length, 1);
  assert.equal(visibleSheds[0].id, 'Shed-101');

  const records: DailyFarmRecord[] = [
    {
      id: 'DFR-S102',
      shedId: 'Shed-102',
      recordDate: '2026-12-10',
      periodType: 'daily',
      aliveHensCount: 800,
      naturalMortalityCount: 0,
      eggsProduced: 750,
      eggsSold: 750,
      eggMarketPricePkr: 28,
      otherFarmIncomePkr: 0,
      eggSalesRevenuePkr: 21000,
      grossRevenuePkr: 21000,
      feedCostPkr: 9000,
      medicineVaccineCostPkr: 0,
      staffSalariesPkr: 1000,
      otherFarmExpensesPkr: 0,
      totalExpensesPkr: 10000,
      netProfitOrLossPkr: 11000,
      outcome: 'profit',
      mudaribSharePkr: 5500,
      investorPoolSharePkr: 5500,
      investorProfitPerAliveHenPkr: 6.88,
      eggsProducedPerAliveHen: 0.94,
      recordedAt: '2026-12-10T09:00:00.000Z',
      recordedBy: 'admin',
    },
    {
      id: 'DFR-S101',
      shedId: 'Shed-101',
      recordDate: '2026-12-10',
      periodType: 'daily',
      aliveHensCount: 500,
      naturalMortalityCount: 1,
      eggsProduced: 460,
      eggsSold: 450,
      eggMarketPricePkr: 28,
      otherFarmIncomePkr: 0,
      eggSalesRevenuePkr: 12600,
      grossRevenuePkr: 12600,
      feedCostPkr: 5000,
      medicineVaccineCostPkr: 500,
      staffSalariesPkr: 1100,
      otherFarmExpensesPkr: 0,
      totalExpensesPkr: 6600,
      netProfitOrLossPkr: 6000,
      outcome: 'profit',
      mudaribSharePkr: 3000,
      investorPoolSharePkr: 3000,
      investorProfitPerAliveHenPkr: 6,
      eggsProducedPerAliveHen: 0.92,
      recordedAt: '2026-12-10T08:00:00.000Z',
      recordedBy: 'admin',
    },
  ];

  const visibleRecords = filterDailyFarmRecordsForUserSheds(records, assigned);
  assert.equal(visibleRecords.length, 1);
  assert.equal(visibleRecords[0].id, 'DFR-S101');
});

test('11. Auto-Credit on Admin Daily Farm Entry distributes 50% Investor Pool strictly by shed, active capital, and active days (no 24h timer, no 90d cap)', () => {
  const record: DailyFarmRecord = {
    id: 'DFR-2026-12-10-Shed-101',
    shedId: 'Shed-101',
    recordDate: '2026-12-10',
    periodType: 'daily',
    aliveHensCount: 100,
    naturalMortalityCount: 0,
    eggsProduced: 90,
    eggsSold: 90,
    eggMarketPricePkr: 30,
    otherFarmIncomePkr: 0,
    eggSalesRevenuePkr: 2700,
    grossRevenuePkr: 2700,
    feedCostPkr: 500,
    medicineVaccineCostPkr: 0,
    staffSalariesPkr: 200,
    otherFarmExpensesPkr: 0,
    totalExpensesPkr: 700,
    netProfitOrLossPkr: 2000,
    outcome: 'profit',
    mudaribSharePkr: 1000,
    investorPoolSharePkr: 1000, // 50% Investor Pool to auto-credit across Shed-101 investors
    investorProfitPerAliveHenPkr: 10,
    eggsProducedPerAliveHen: 0.9,
    recordedAt: '2026-12-10T10:00:00.000Z',
    recordedBy: 'admin',
  };

  // Unified Fair Per-Hen / Per-Egg 50/50 Mudarabah Check:
  // Shed-101 has 100 alive hens, Net Profit = Rs. 2,000 -> 50% Investor Pool = Rs. 1,000 (= Rs. 10/hen).
  // Investor A: 10 hens (bought 10 days ago) -> Rs. 100 (Rs. 10/hen).
  // Investor B: 25 hens (bought SAME DAY — NO 24h timer!) -> Rs. 250 (Rs. 10/hen — strictly 2.5x Investor A, NEVER inverted!).
  // Investor D: 65 hens -> Rs. 650 (Rs. 10/hen). Total across 100 hens = Rs. 1,000 (100% of Investor Pool!).
  // Investor C: holds hens ONLY in Shed-102 -> MUST NOT receive credit for Shed-101 entry!
  const invA: UserAccount = {
    id: 'inv-a',
    email: 'a@pakhen.test',
    password: 'x',
    fullName: 'Investor A',
    phone: '03001',
    easypaisaTitle: 'A',
    easypaisaNumber: '03001',
    role: 'user',
    walletBalance: 1000,
    activeHens: 10,
    referralCode: 'A',
    createdAt: '2025-01-01T00:00:00.000Z',
    packages: [
      makePkg({
        id: 'p-a',
        hens: 10,
        purchasePrice: 10000,
        purchasedAt: '2026-12-01T12:00:00.000Z',
        approvedAt: '2026-12-01T12:00:00.000Z',
        activatedAt: '2026-12-01T12:00:00.000Z',
        shedId: 'Shed-101',
      }),
    ],
  };

  const invB: UserAccount = {
    ...invA,
    id: 'inv-b',
    email: 'b@pakhen.test',
    fullName: 'Investor B',
    activeHens: 25,
    packages: [
      makePkg({
        id: 'p-b',
        hens: 25,
        purchasePrice: 25000,
        purchasedAt: '2026-12-10T08:00:00.000Z', // Purchased SAME DAY — qualifies immediately without 24h timer!
        approvedAt: '2026-12-10T08:00:00.000Z',
        activatedAt: '2026-12-10T08:00:00.000Z',
        shedId: 'Shed-101',
      }),
    ],
  };

  const invD: UserAccount = {
    ...invA,
    id: 'inv-d',
    email: 'd@pakhen.test',
    fullName: 'Investor D',
    activeHens: 65,
    packages: [
      makePkg({
        id: 'p-d',
        hens: 65,
        purchasePrice: 65000,
        purchasedAt: '2026-12-05T08:00:00.000Z',
        approvedAt: '2026-12-05T08:00:00.000Z',
        activatedAt: '2026-12-05T08:00:00.000Z',
        shedId: 'Shed-101',
      }),
    ],
  };

  const invC: UserAccount = {
    ...invA,
    id: 'inv-c',
    email: 'c@pakhen.test',
    fullName: 'Investor C (Shed-102)',
    activeHens: 50,
    packages: [
      makePkg({
        id: 'p-c',
        hens: 50,
        purchasePrice: 50000,
        purchasedAt: '2026-11-01T00:00:00.000Z',
        approvedAt: '2026-11-01T00:00:00.000Z',
        activatedAt: '2026-11-01T00:00:00.000Z',
        shedId: 'Shed-102', // Different shed!
      }),
    ],
  };

  // Partial ownership check (only 35 of 100 shed hens held by investors A & B): exact per-hen parity (Rs. 10/hen)
  const partialPlan = calculateDailyAutoDistributions(
    record,
    [invA, invB, invC],
    new Date('2026-12-10T10:00:00.000Z')
  );
  assert.equal(partialPlan.eligibleInvestorsCount, 2); // Only invA & invB in Shed-101 (invC excluded!)
  assert.equal(partialPlan.perHenInvestorProfitPkr, 10);
  const partialA = partialPlan.allocations.find((a) => a.userId === 'inv-a')!;
  const partialB = partialPlan.allocations.find((a) => a.userId === 'inv-b')!;
  assert.equal(partialA.activeDays, 10);
  assert.equal(partialB.activeDays, 1);
  assert.equal(partialA.walletCreditPkr, 100); // 10 hens * Rs. 10/hen
  assert.equal(partialB.walletCreditPkr, 250); // 25 hens * Rs. 10/hen (strictly 2.5x invA!)
  assert.ok(partialB.walletCreditPkr > partialA.walletCreditPkr);
  assert.equal(partialPlan.allocations.find((a) => a.userId === 'inv-c'), undefined);

  // Full 100-hen shed ownership check (10 + 25 + 65 = 100 hens): distributes 100% of Rs. 1,000 investor pool
  const fullPlan = calculateDailyAutoDistributions(
    record,
    [invA, invB, invD, invC],
    new Date('2026-12-10T10:00:00.000Z')
  );
  assert.equal(fullPlan.eligibleInvestorsCount, 3);
  assert.equal(fullPlan.totalWalletCreditPkr, 1000);
  assert.equal(fullPlan.allocations.find((a) => a.userId === 'inv-a')!.walletCreditPkr, 100);
  assert.equal(fullPlan.allocations.find((a) => a.userId === 'inv-b')!.walletCreditPkr, 250);
  assert.equal(fullPlan.allocations.find((a) => a.userId === 'inv-d')!.walletCreditPkr, 650);

  // Net Loss day posts Rs. 0 credit (never reduces existing wallet balances)
  const lossPlan = calculateDailyAutoDistributions(
    { ...record, netProfitOrLossPkr: -1500, outcome: 'loss', mudaribSharePkr: 0, investorPoolSharePkr: 0 },
    [invA, invB, invC],
    new Date('2026-12-10T10:00:00.000Z')
  );
  assert.equal(lossPlan.totalWalletCreditPkr, 0);
  assert.equal(lossPlan.allocations[0].walletCreditPkr, 0);
  assert.ok(lossPlan.allocations[0].proportionalLossNotePkr > 0);
});

test('12. Shed 101-105 mandatory validation & backdated date-wise entry validation', () => {
  assert.deepEqual(FARM_SHED_IDS, ['Shed-101', 'Shed-102', 'Shed-103', 'Shed-104', 'Shed-105']);
  assert.equal(isValidFarmShedId('Shed-101'), true);
  assert.equal(isValidFarmShedId('Shed-105'), true);
  assert.equal(isValidFarmShedId('ALL'), false);
  assert.equal(isValidFarmShedId('Shed-106'), false);
  assert.equal(isValidFarmShedId(''), false);

  const today = '2026-12-15';

  // Reject missing / ALL / unknown shed
  assert.equal(validateDailyFarmEntryTarget('', '2026-12-15', today).valid, false);
  assert.equal(validateDailyFarmEntryTarget('ALL', '2026-12-15', today).valid, false);
  assert.equal(validateDailyFarmEntryTarget('Shed-999', '2026-12-15', today).valid, false);

  // Allow any past (backdated catch-up) or current date for Shed-101..Shed-105
  for (const d of ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']) {
    const res = validateDailyFarmEntryTarget('Shed-101', d, today);
    assert.equal(res.valid, true, `Expected ${d} to be valid`);
    assert.equal(res.shedId, 'Shed-101');
    assert.equal(res.recordDate, d);
  }

  // Block future dates and calendar-invalid dates
  assert.equal(validateDailyFarmEntryTarget('Shed-101', '2026-12-16', today).valid, false);
  assert.equal(validateDailyFarmEntryTarget('Shed-102', '2026-02-31', today).valid, false);
  assert.equal(validateDailyFarmEntryTarget('Shed-103', '', today).valid, false);
});

test('13. Backdated catch-up entries (Dates 11-15 submitted on Day 15) credit only active investors in that shed on each specific date', () => {
  const invEarlyS101 = makeInvestor({
    id: 'u-early-s101',
    fullName: 'Early Shed-101',
    activeHens: 10,
    packages: [
      makePkg({
        id: 'p-early',
        hens: 10,
        purchasePrice: 10000,
        purchasedAt: '2026-12-10T09:00:00.000Z',
        approvedAt: '2026-12-10T09:00:00.000Z',
        activatedAt: '2026-12-10T09:00:00.000Z',
        shedId: 'Shed-101',
      }),
    ],
  });

  const invLateS101 = makeInvestor({
    id: 'u-late-s101',
    fullName: 'Joined Date 14 Shed-101',
    activeHens: 10,
    packages: [
      makePkg({
        id: 'p-late',
        hens: 10,
        purchasePrice: 10000,
        purchasedAt: '2026-12-14T10:00:00.000Z',
        approvedAt: '2026-12-14T10:00:00.000Z',
        activatedAt: '2026-12-14T10:00:00.000Z',
        shedId: 'Shed-101',
      }),
    ],
  });

  const invS102 = makeInvestor({
    id: 'u-s102',
    fullName: 'Shed-102 Holder',
    activeHens: 50,
    packages: [
      makePkg({
        id: 'p-s102',
        hens: 50,
        purchasePrice: 50000,
        purchasedAt: '2026-11-01T00:00:00.000Z',
        approvedAt: '2026-11-01T00:00:00.000Z',
        activatedAt: '2026-11-01T00:00:00.000Z',
        shedId: 'Shed-102',
      }),
    ],
  });

  const submittedOnDay15 = new Date('2026-12-15T18:00:00.000Z');
  const dates = ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'];

  const perUserCredits: Record<string, Record<string, number>> = {
    'u-early-s101': {},
    'u-late-s101': {},
    'u-s102': {},
  };

  for (const d of dates) {
    const rec: DailyFarmRecord = {
      id: `DFR-${d}-Shed-101`,
      shedId: 'Shed-101',
      recordDate: d,
      periodType: 'daily',
      aliveHensCount: 100,
      naturalMortalityCount: 0,
      eggsProduced: 90,
      eggsSold: 90,
      eggMarketPricePkr: 30,
      otherFarmIncomePkr: 0,
      eggSalesRevenuePkr: 2700,
      grossRevenuePkr: 2700,
      feedCostPkr: 700,
      medicineVaccineCostPkr: 0,
      staffSalariesPkr: 0,
      otherFarmExpensesPkr: 0,
      totalExpensesPkr: 700,
      netProfitOrLossPkr: 2000,
      outcome: 'profit',
      mudaribSharePkr: 1000,
      investorPoolSharePkr: 1000,
      investorProfitPerAliveHenPkr: 10,
      eggsProducedPerAliveHen: 0.9,
      recordedAt: submittedOnDay15.toISOString(),
      recordedBy: 'admin@pakhen.test',
    };

    const plan = calculateDailyAutoDistributions(
      rec,
      [invEarlyS101, invLateS101, invS102],
      submittedOnDay15
    );

    assert.equal(plan.perHenInvestorProfitPkr, 10);
    for (const alloc of plan.allocations) {
      perUserCredits[alloc.userId][d] = alloc.walletCreditPkr;
    }
  }

  // Early Shed-101 investor (10 of 100 alive hens @ Rs. 10/hen) receives fair Rs. 100 on all 5 dates (11..15)
  assert.deepEqual(Object.keys(perUserCredits['u-early-s101']), dates);
  assert.equal(perUserCredits['u-early-s101']['2026-12-11'], 100);
  assert.equal(perUserCredits['u-early-s101']['2026-12-12'], 100);
  assert.equal(perUserCredits['u-early-s101']['2026-12-13'], 100);
  assert.equal(perUserCredits['u-early-s101']['2026-12-14'], 100);
  assert.equal(perUserCredits['u-early-s101']['2026-12-15'], 100);

  // Late Shed-101 investor (10 hens, joined Date 14) gets 0 retroactive credits for Dates 11-13, and identical Rs. 100 on Dates 14 & 15!
  assert.equal(perUserCredits['u-late-s101']['2026-12-11'], undefined);
  assert.equal(perUserCredits['u-late-s101']['2026-12-12'], undefined);
  assert.equal(perUserCredits['u-late-s101']['2026-12-13'], undefined);
  assert.equal(perUserCredits['u-late-s101']['2026-12-14'], 100);
  assert.equal(perUserCredits['u-late-s101']['2026-12-15'], 100);

  // Shed-102 investor receives 0 from Shed-101 entries
  assert.deepEqual(Object.keys(perUserCredits['u-s102']), []);
});

test('14. User date-wise performance builder separates backdated same-day submissions onto exact calendar dates & filters sheds', () => {
  const sameSubmitTs = '2026-12-15T18:30:00.000Z';
  const records: EggCollectionRecord[] = [
    {
      id: 'autoDaily_2026-12-15_Shed-101_u1',
      userId: 'u1',
      timestamp: sameSubmitTs,
      date: '2026-12-15',
      dailyFarmRecordDate: '2026-12-15',
      shedId: 'Shed-101',
      hensCount: 20,
      eggsCollected: 19,
      cashEarned: 420,
      farmOutcome: 'profit',
      autoCredited: true,
    },
    {
      id: 'autoDaily_2026-12-11_Shed-101_u1',
      userId: 'u1',
      timestamp: sameSubmitTs,
      date: '2026-12-11',
      dailyFarmRecordDate: '2026-12-11',
      shedId: 'Shed-101',
      hensCount: 20,
      eggsCollected: 18,
      cashEarned: 350,
      farmOutcome: 'profit',
      autoCredited: true,
    },
    {
      id: 'autoDaily_2026-12-13_Shed-101_u1',
      userId: 'u1',
      timestamp: sameSubmitTs,
      date: '2026-12-13',
      dailyFarmRecordDate: '2026-12-13',
      shedId: 'Shed-101',
      hensCount: 20,
      eggsCollected: 12,
      cashEarned: 0,
      shedLossDeduction: 140,
      farmOutcome: 'loss',
      autoCredited: true,
    },
    {
      id: 'autoDaily_2026-12-12_Shed-101_u1',
      userId: 'u1',
      timestamp: sameSubmitTs,
      date: '2026-12-12',
      dailyFarmRecordDate: '2026-12-12',
      shedId: 'Shed-101',
      hensCount: 20,
      eggsCollected: 17,
      cashEarned: 310,
      farmOutcome: 'profit',
      autoCredited: true,
    },
    {
      id: 'autoDaily_2026-12-14_Shed-101_u1',
      userId: 'u1',
      timestamp: sameSubmitTs,
      date: '2026-12-14',
      dailyFarmRecordDate: '2026-12-14',
      shedId: 'Shed-101',
      hensCount: 20,
      eggsCollected: 16,
      cashEarned: 0,
      shedLossDeduction: 0,
      farmOutcome: 'breakeven',
      autoCredited: true,
    },
    // Unrelated Shed-102 record must be filtered out for Shed-101 user
    {
      id: 'autoDaily_2026-12-15_Shed-102_u1',
      userId: 'u1',
      timestamp: sameSubmitTs,
      date: '2026-12-15',
      dailyFarmRecordDate: '2026-12-15',
      shedId: 'Shed-102',
      hensCount: 50,
      eggsCollected: 45,
      cashEarned: 9999,
      farmOutcome: 'profit',
      autoCredited: true,
    },
    // Legacy record without shedId must be preserved
    {
      id: 'legacy_2026-12-09_u1',
      userId: 'u1',
      timestamp: '2026-12-09T12:00:00.000Z',
      date: '2026-12-09',
      hensCount: 20,
      eggsCollected: 15,
      cashEarned: 200,
    },
  ];

  assert.equal(resolveCollectionRecordDate(records[1]), '2026-12-11');

  const perf = buildUserDateWisePerformance(records, ['Shed-101'], 14);
  // Exact 6 dates (legacy Dec 9 + Dec 11..15); Dec 10 was NOT submitted so no synthetic point!
  assert.deepEqual(
    perf.chronologicalPoints.map((p) => p.date),
    ['2026-12-09', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']
  );
  assert.equal(perf.descendingPoints[0].date, '2026-12-15');
  assert.equal(perf.descendingPoints[0].walletCreditPkr, 420); // Shed-102's 9999 strictly excluded!
  assert.equal(perf.profitDaysCount, 4);
  assert.equal(perf.lossDaysCount, 1);
  assert.equal(perf.breakevenDaysCount, 1);
  assert.equal(perf.totalWalletCreditedPkr, 200 + 350 + 310 + 420);
  assert.equal(perf.totalLossNotesPkr, 140);
  const lossPoint = perf.chronologicalPoints.find((p) => p.date === '2026-12-13')!;
  assert.equal(lossPoint.outcome, 'loss');
  assert.equal(lossPoint.netSharePkr, -140);
});

test('15. Mortality loss adjustment & unified per-hen / per-egg Mudarabah calculations', () => {
  const fin = calculateDailyFarmRecordFinancials({
    aliveHensCount: 500,
    naturalMortalityCount: 2,
    eggsProduced: 450,
    eggsSold: 400,
    eggMarketPricePkr: 30, // Egg sales = 12,000
    otherFarmIncomePkr: 1000, // Gross Revenue = 13,000
    feedCostPkr: 5000,
    medicineVaccineCostPkr: 500,
    staffSalariesPkr: 1000,
    otherFarmExpensesPkr: 500,
    naturalMortalityLossAdjustmentPkr: 2000, // Total Expenses = 9,000 -> Net Profit = 4,000
  });

  assert.equal(fin.grossRevenuePkr, 13000);
  assert.equal(fin.totalExpensesPkr, 9000);
  assert.equal(fin.netProfitOrLossPkr, 4000);
  assert.equal(fin.outcome, 'profit');
  assert.equal(fin.mudaribSharePkr, 2000);
  assert.equal(fin.investorPoolSharePkr, 2000);
  assert.equal(fin.netProfitOrLossPerAliveHenPkr, 8); // 4000 / 500
  assert.equal(fin.investorProfitPerAliveHenPkr, 4); // 2000 / 500
  assert.equal(fin.netProfitOrLossPerEggPkr, 10); // 4000 / 400 sold eggs
  assert.equal(fin.investorProfitPerEggPkr, 5); // 2000 / 400 sold eggs
});

test('16. Daily Net Loss absorbs from Reserve first, then Wallet (allowing negative balance) & Major Uncovered Loss from Principal Capital (and Mudarib liability on proven negligence)', () => {
  const inv1 = makeInvestor({
    id: 'u-loss-1',
    fullName: 'Investor 40 Hens',
    walletBalance: 0,
    activeHens: 40,
    packages: [
      makePkg({
        id: 'p-l1',
        hens: 40,
        purchasePrice: 40000,
        purchasedAt: '2026-11-01T00:00:00.000Z',
        approvedAt: '2026-11-01T00:00:00.000Z',
        activatedAt: '2026-11-01T00:00:00.000Z',
        shedId: 'Shed-103',
      }),
    ],
  });
  const inv2 = makeInvestor({
    id: 'u-loss-2',
    fullName: 'Investor 60 Hens',
    walletBalance: 0,
    activeHens: 60,
    packages: [
      makePkg({
        id: 'p-l2',
        hens: 60,
        purchasePrice: 60000,
        purchasedAt: '2026-12-01T00:00:00.000Z',
        approvedAt: '2026-12-01T00:00:00.000Z',
        activatedAt: '2026-12-01T00:00:00.000Z',
        shedId: 'Shed-103',
      }),
    ],
  });

  const lossRec: DailyFarmRecord = {
    id: 'DFR-2026-12-14-Shed-103',
    shedId: 'Shed-103',
    recordDate: '2026-12-14',
    periodType: 'daily',
    aliveHensCount: 100,
    naturalMortalityCount: 3, // < 5% and < 10 -> routine operational loss, not heavy mortality
    eggsProduced: 40,
    eggsSold: 40,
    eggMarketPricePkr: 25,
    otherFarmIncomePkr: 0,
    eggSalesRevenuePkr: 1000,
    grossRevenuePkr: 1000,
    feedCostPkr: 3000,
    medicineVaccineCostPkr: 500,
    staffSalariesPkr: 500,
    otherFarmExpensesPkr: 0,
    naturalMortalityLossAdjustmentPkr: 0,
    totalExpensesPkr: 4000,
    netProfitOrLossPkr: -3000,
    outcome: 'loss',
    mudaribSharePkr: 0,
    investorPoolSharePkr: 0,
    investorProfitPerAliveHenPkr: 0,
    eggsProducedPerAliveHen: 0.4,
    recordedAt: '2026-12-14T16:00:00.000Z',
    recordedBy: 'admin@pakhen.test',
  };

  // Case A: Reserve has Rs. 1,000 -> deduct Rs. 1,000 from reserve, remaining Rs. 2,000 split 40% (800) / 60% (1,200).
  // inv1 (800 < 1,000 hen unit) -> wallet goes to -Rs. 800, 0 hens reduced.
  // inv2 (1,200 >= 1,000 hen unit) -> 1 hen (Rs. 1,000) deducted from Principal Capital + Rs. 200 to negative wallet (-Rs. 200).
  const normalLossPlan = calculateDailyAutoDistributions(
    lossRec,
    [inv1, inv2],
    new Date('2026-12-14T16:00:00.000Z'),
    1000
  );
  assert.equal(normalLossPlan.reserveBeforePkr, 1000);
  assert.equal(normalLossPlan.reserveOffsetUsedPkr, 1000);
  assert.equal(normalLossPlan.reserveAfterPkr, 0);
  assert.equal(normalLossPlan.mudaribLiabilityPkr, 0);
  assert.equal(normalLossPlan.totalWalletCreditPkr, 0);
  assert.equal(normalLossPlan.heavyMortalityTriggered, false);

  const alloc1 = normalLossPlan.allocations.find((a) => a.userId === 'u-loss-1')!;
  const alloc2 = normalLossPlan.allocations.find((a) => a.userId === 'u-loss-2')!;
  assert.equal(alloc1.walletDeductionPkr, 800);
  assert.equal(alloc1.walletBalanceAfterPkr, -800);
  assert.equal(alloc1.capitalLossDeductionPkr, 0);
  assert.equal(alloc1.hensReduced, 0);

  assert.equal(alloc2.capitalLossDeductionPkr, 1000);
  assert.equal(alloc2.hensReduced, 1);
  assert.equal(alloc2.walletDeductionPkr, 200);
  assert.equal(alloc2.walletBalanceAfterPkr, -200);
  assert.equal(alloc2.capitalAdjustmentReason, 'uncovered_loss');

  // Case B: Proven Mudarib negligence -> 100% borne by Pak Hen Farm, Rs. 0 from reserve, wallet, or investor capital
  const negligencePlan = calculateDailyAutoDistributions(
    { ...lossRec, mudaribNegligenceRecorded: true, negligenceNote: 'Failed ventilation maintenance' },
    [inv1, inv2],
    new Date('2026-12-14T16:00:00.000Z'),
    1000
  );
  assert.equal(negligencePlan.mudaribLiabilityPkr, 3000);
  assert.equal(negligencePlan.reserveOffsetUsedPkr, 0);
  assert.equal(negligencePlan.reserveAfterPkr, 1000);
  assert.equal(negligencePlan.totalWalletDeductionPkr, 0);
  assert.equal(negligencePlan.totalCapitalLossDeductionPkr, 0);
  assert.equal(negligencePlan.totalHensReduced, 0);
  assert.equal(negligencePlan.allocations[0].walletDeductionPkr, 0);
  assert.equal(negligencePlan.allocations[0].capitalLossDeductionPkr, 0);
});

test('17. Latest Farm Share & shed record sorting always pick the most recent calendar recordDate even after backdated catch-up submissions', () => {
  const user = makeInvestor({
    id: 'u-latest',
    activeHens: 20,
    packages: [
      makePkg({
        id: 'p-latest',
        hens: 20,
        purchasePrice: 20000,
        purchasedAt: '2026-12-01T00:00:00.000Z',
        approvedAt: '2026-12-01T00:00:00.000Z',
        activatedAt: '2026-12-01T00:00:00.000Z',
        shedId: 'Shed-101',
      }),
    ],
  });

  // Backdated Date 11 was submitted LATER (19:00Z) than Date 15 (10:00Z)
  const unsortedRecords: DailyFarmRecord[] = [
    {
      id: 'DFR-2026-12-11-Shed-101',
      shedId: 'Shed-101',
      recordDate: '2026-12-11',
      periodType: 'daily',
      aliveHensCount: 100,
      naturalMortalityCount: 0,
      eggsProduced: 80,
      eggsSold: 80,
      eggMarketPricePkr: 25,
      eggSalesRevenuePkr: 2000,
      grossRevenuePkr: 2000,
      feedCostPkr: 1000,
      medicineVaccineCostPkr: 0,
      staffSalariesPkr: 0,
      otherFarmExpensesPkr: 0,
      totalExpensesPkr: 1000,
      netProfitOrLossPkr: 1000,
      outcome: 'profit',
      mudaribSharePkr: 500,
      investorPoolSharePkr: 500,
      investorProfitPerAliveHenPkr: 5,
      eggsProducedPerAliveHen: 0.8,
      recordedAt: '2026-12-15T19:00:00.000Z',
      recordedBy: 'admin',
    },
    {
      id: 'DFR-2026-12-15-Shed-101',
      shedId: 'Shed-101',
      recordDate: '2026-12-15',
      periodType: 'daily',
      aliveHensCount: 100,
      naturalMortalityCount: 0,
      eggsProduced: 95,
      eggsSold: 95,
      eggMarketPricePkr: 30,
      eggSalesRevenuePkr: 2850,
      grossRevenuePkr: 2850,
      feedCostPkr: 850,
      medicineVaccineCostPkr: 0,
      staffSalariesPkr: 0,
      otherFarmExpensesPkr: 0,
      totalExpensesPkr: 850,
      netProfitOrLossPkr: 2000,
      outcome: 'profit',
      mudaribSharePkr: 1000,
      investorPoolSharePkr: 1000,
      investorProfitPerAliveHenPkr: 10,
      eggsProducedPerAliveHen: 0.95,
      recordedAt: '2026-12-15T10:00:00.000Z',
      recordedBy: 'admin',
    },
  ];

  const sorted = filterDailyFarmRecordsForUserSheds(unsortedRecords, ['Shed-101']);
  assert.equal(sorted[0].recordDate, '2026-12-15');
  assert.equal(sorted[1].recordDate, '2026-12-11');

  const latestShare = resolveUserLatestFarmShare(user, [], unsortedRecords, new Date('2026-12-15T20:00:00.000Z'));
  assert.equal(latestShare.hasEntry, true);
  assert.equal(latestShare.date, '2026-12-15');
  assert.equal(latestShare.walletCreditPkr, 200); // 20 hens * Rs. 10/hen on Date 15!
  assert.equal(latestShare.eggsShare, 19); // 20% of 95 eggs
});

test('18. Loss Day deducts from Wallet first across positive, crossing-zero, and already-zero wallets (-Rs. negative balance)', () => {
  const invPositive = makeInvestor({
    id: 'u-w-pos',
    walletBalance: 500,
    activeHens: 25,
    packages: [makePkg({ id: 'p-wp', hens: 25, purchasePrice: 25000, shedId: 'Shed-101' })],
  });
  const invCrossZero = makeInvestor({
    id: 'u-w-cross',
    walletBalance: 100,
    activeHens: 25,
    packages: [makePkg({ id: 'p-wc', hens: 25, purchasePrice: 25000, shedId: 'Shed-101' })],
  });
  const invAlreadyZero = makeInvestor({
    id: 'u-w-zero',
    walletBalance: 0,
    activeHens: 50,
    packages: [makePkg({ id: 'p-wz', hens: 50, purchasePrice: 50000, shedId: 'Shed-101' })],
  });

  const lossRec: DailyFarmRecord = {
    id: 'DFR-2026-12-16-Shed-101',
    shedId: 'Shed-101',
    recordDate: '2026-12-16',
    periodType: 'daily',
    aliveHensCount: 100,
    naturalMortalityCount: 0,
    eggsProduced: 60,
    eggsSold: 60,
    eggMarketPricePkr: 20,
    eggSalesRevenuePkr: 1200,
    grossRevenuePkr: 1200,
    feedCostPkr: 2400,
    medicineVaccineCostPkr: 0,
    staffSalariesPkr: 0,
    otherFarmExpensesPkr: 0,
    naturalMortalityLossAdjustmentPkr: 0,
    totalExpensesPkr: 2400,
    netProfitOrLossPkr: -1200,
    outcome: 'loss',
    mudaribSharePkr: 0,
    investorPoolSharePkr: 0,
    investorProfitPerAliveHenPkr: 0,
    eggsProducedPerAliveHen: 0.6,
    recordedAt: '2026-12-16T12:00:00.000Z',
    recordedBy: 'admin',
  };

  const plan = calculateDailyAutoDistributions(
    lossRec,
    [invPositive, invCrossZero, invAlreadyZero],
    new Date('2026-12-16T12:00:00.000Z'),
    0
  );

  assert.equal(plan.totalWalletCreditPkr, 0);
  assert.equal(plan.totalWalletDeductionPkr, 1200);
  assert.equal(plan.totalCapitalLossDeductionPkr, 0);
  assert.equal(plan.totalHensReduced, 0);

  const aPos = plan.allocations.find((a) => a.userId === 'u-w-pos')!;
  const aCross = plan.allocations.find((a) => a.userId === 'u-w-cross')!;
  const aZero = plan.allocations.find((a) => a.userId === 'u-w-zero')!;

  assert.equal(aPos.walletDeductionPkr, 300);
  assert.equal(aPos.walletDeltaPkr, -300);
  assert.equal(aPos.walletBalanceAfterPkr, 200);

  assert.equal(aCross.walletDeductionPkr, 300);
  assert.equal(aCross.walletDeltaPkr, -300);
  assert.equal(aCross.walletBalanceAfterPkr, -200);

  assert.equal(aZero.walletDeductionPkr, 600);
  assert.equal(aZero.walletDeltaPkr, -600);
  assert.equal(aZero.walletBalanceAfterPkr, -600);
});

test('19. Heavy Mortality proportionally reduces Active Capital & Active Hens in the affected shed without double-charging or touching other sheds', () => {
  const inv1 = makeInvestor({
    id: 'u-mort-1',
    walletBalance: 1500,
    activeHens: 55,
    packages: [
      makePkg({ id: 'p-m1-s101', hens: 40, purchasePrice: 40000, shedId: 'Shed-101' }),
      makePkg({ id: 'p-m1-s102', hens: 15, purchasePrice: 15000, shedId: 'Shed-102' }),
    ],
  });
  const inv2 = makeInvestor({
    id: 'u-mort-2',
    walletBalance: 200,
    activeHens: 60,
    packages: [makePkg({ id: 'p-m2-s101', hens: 60, purchasePrice: 60000, shedId: 'Shed-101' })],
  });

  const heavyMortRec: DailyFarmRecord = {
    id: 'DFR-2026-12-17-Shed-101',
    shedId: 'Shed-101',
    recordDate: '2026-12-17',
    periodType: 'daily',
    aliveHensCount: 60,
    naturalMortalityCount: 40,
    eggsProduced: 50,
    eggsSold: 50,
    eggMarketPricePkr: 20,
    eggSalesRevenuePkr: 1000,
    grossRevenuePkr: 1000,
    feedCostPkr: 2000,
    medicineVaccineCostPkr: 0,
    staffSalariesPkr: 0,
    otherFarmExpensesPkr: 0,
    naturalMortalityLossAdjustmentPkr: 40000,
    totalExpensesPkr: 42000,
    netProfitOrLossPkr: -41000,
    outcome: 'loss',
    mudaribSharePkr: 0,
    investorPoolSharePkr: 0,
    investorProfitPerAliveHenPkr: 0,
    eggsProducedPerAliveHen: 0.83,
    recordedAt: '2026-12-17T12:00:00.000Z',
    recordedBy: 'admin',
  };

  const plan = calculateDailyAutoDistributions(
    heavyMortRec,
    [inv1, inv2],
    new Date('2026-12-17T12:00:00.000Z'),
    0
  );

  assert.equal(plan.heavyMortalityTriggered, true);
  assert.equal(plan.mortalityDropRatio, 0.4);
  assert.equal(plan.totalHensReduced, 40);
  assert.equal(plan.totalCapitalLossDeductionPkr, 40000);
  assert.equal(plan.totalWalletDeductionPkr, 1000);

  const a1 = plan.allocations.find((a) => a.userId === 'u-mort-1')!;
  const a2 = plan.allocations.find((a) => a.userId === 'u-mort-2')!;

  assert.equal(a1.hensReduced, 16);
  assert.equal(a1.activeHensAfterInShed, 24);
  assert.equal(a1.capitalLossDeductionPkr, 16000);
  assert.equal(a1.walletDeductionPkr, 400);
  assert.equal(a1.walletBalanceAfterPkr, 1100);
  assert.equal(a1.capitalAdjustmentReason, 'heavy_mortality');

  assert.equal(a2.hensReduced, 24);
  assert.equal(a2.activeHensAfterInShed, 36);
  assert.equal(a2.capitalLossDeductionPkr, 24000);
  assert.equal(a2.walletDeductionPkr, 600);
  assert.equal(a2.walletBalanceAfterPkr, -400);

  const red1 = applyShedCapitalAndHenReductionToUser(
    inv1,
    'Shed-101',
    a1.hensReduced,
    a1.capitalLossDeductionPkr,
    new Date('2026-12-17T12:00:00.000Z')
  );
  assert.equal(red1.actualHensReduced, 16);
  assert.equal(red1.actualCapitalReducedPkr, 16000);
  assert.equal(red1.updatedActiveHens, 39);
  const s101Pkg = red1.updatedPackages.find((p) => p.id === 'p-m1-s101')!;
  const s102Pkg = red1.updatedPackages.find((p) => p.id === 'p-m1-s102')!;
  assert.equal(s101Pkg.hens, 24);
  assert.equal(s101Pkg.purchasePrice, 24000);
  assert.equal(s102Pkg.hens, 15);
  assert.equal(s102Pkg.purchasePrice, 15000);

  const wipe = applyShedCapitalAndHenReductionToUser(inv2, 'Shed-101', 60, 60000);
  assert.equal(wipe.updatedActiveHens, 0);
  assert.equal(wipe.updatedPackages.length, 1);
  assert.equal(wipe.updatedPackages[0].hens, 0);
  assert.equal(wipe.updatedPackages[0].purchasePrice, 0);
  assert.equal(wipe.updatedPackages[0].active, false);
});

test('20. Major Uncovered Operational Loss deducts positive wallet first, then whole hen units from Active Capital, leaving sub-hen remainder as negative wallet', () => {
  const inv = makeInvestor({
    id: 'u-uncovered',
    walletBalance: 300,
    activeHens: 10,
    packages: [makePkg({ id: 'p-unc', hens: 10, purchasePrice: 10000, shedId: 'Shed-104' })],
  });

  const majorLossRec: DailyFarmRecord = {
    id: 'DFR-2026-12-18-Shed-104',
    shedId: 'Shed-104',
    recordDate: '2026-12-18',
    periodType: 'daily',
    aliveHensCount: 10,
    naturalMortalityCount: 0,
    eggsProduced: 5,
    eggsSold: 5,
    eggMarketPricePkr: 20,
    eggSalesRevenuePkr: 100,
    grossRevenuePkr: 100,
    feedCostPkr: 3600,
    medicineVaccineCostPkr: 0,
    staffSalariesPkr: 0,
    otherFarmExpensesPkr: 0,
    naturalMortalityLossAdjustmentPkr: 0,
    totalExpensesPkr: 3600,
    netProfitOrLossPkr: -3500,
    outcome: 'loss',
    mudaribSharePkr: 0,
    investorPoolSharePkr: 0,
    investorProfitPerAliveHenPkr: 0,
    eggsProducedPerAliveHen: 0.5,
    recordedAt: '2026-12-18T12:00:00.000Z',
    recordedBy: 'admin',
  };

  const plan = calculateDailyAutoDistributions(
    majorLossRec,
    [inv],
    new Date('2026-12-18T12:00:00.000Z'),
    0
  );

  const alloc = plan.allocations[0];
  assert.equal(alloc.hensReduced, 3);
  assert.equal(alloc.activeHensAfterInShed, 7);
  assert.equal(alloc.capitalLossDeductionPkr, 3000);
  assert.equal(alloc.walletDeductionPkr, 500);
  assert.equal(alloc.walletBalanceAfterPkr, -200);
  assert.equal(alloc.capitalAdjustmentReason, 'uncovered_loss');
  assert.equal(alloc.walletDeductionPkr + alloc.capitalLossDeductionPkr, 3500);
});

test('21. Date-Wise Graph builder surfaces wallet deductions, principal capital deductions, and hen reductions on Loss Days', () => {
  const records: EggCollectionRecord[] = [
    {
      id: 'c-profit',
      userId: 'u1',
      timestamp: '2026-12-15T12:00:00.000Z',
      date: '2026-12-15',
      dailyFarmRecordDate: '2026-12-15',
      shedId: 'Shed-101',
      hensCount: 40,
      eggsCollected: 36,
      cashEarned: 450,
      farmOutcome: 'profit',
      autoCredited: true,
    },
    {
      id: 'c-loss-heavy',
      userId: 'u1',
      timestamp: '2026-12-16T12:00:00.000Z',
      date: '2026-12-16',
      dailyFarmRecordDate: '2026-12-16',
      shedId: 'Shed-101',
      hensCount: 40,
      eggsCollected: 12,
      cashEarned: 0,
      shedLossDeduction: 4400,
      walletDeductionPkr: 400,
      walletBalanceAfterPkr: -150,
      capitalLossDeductionPkr: 4000,
      hensReduced: 4,
      capitalAdjustmentReason: 'heavy_mortality',
      farmOutcome: 'loss',
      autoCredited: true,
    },
  ];

  const perf = buildUserDateWisePerformance(records, ['Shed-101'], 14);
  assert.equal(perf.profitDaysCount, 1);
  assert.equal(perf.lossDaysCount, 1);
  assert.equal(perf.totalWalletCreditedPkr, 450);
  assert.equal(perf.totalLossNotesPkr, 4400);

  const profitPt = perf.chronologicalPoints.find((p) => p.date === '2026-12-15')!;
  const lossPt = perf.chronologicalPoints.find((p) => p.date === '2026-12-16')!;

  assert.equal(profitPt.outcome, 'profit');
  assert.equal(profitPt.netSharePkr, 450);

  assert.equal(lossPt.outcome, 'loss');
  assert.equal(lossPt.lossNotePkr, 4400);
  assert.equal(lossPt.netSharePkr, -4400);
  assert.equal(lossPt.walletDeductionPkr, 400);
  assert.equal(lossPt.capitalLossDeductionPkr, 4000);
  assert.equal(lossPt.hensReduced, 4);
});




