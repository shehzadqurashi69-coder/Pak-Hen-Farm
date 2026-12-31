import test from 'node:test';
import assert from 'node:assert/strict';
import {
  safeNumber,
  safeMoney,
  safeFixed,
  safeArray,
  safeLower,
  safeDate,
  safeDateString,
  normalizePackagesList,
  normalizeAdminUsers,
  mergeDiscoveredAdminUsers,
} from './safeFormat';
import {
  getPackageExpiryDetails,
  aggregateGlobalStatsFromSheds,
  evaluateReferralMilestones,
  calculateShedDynamicSum,
  calculateActiveHens,
  getUserActiveHensByShed as getFarmUserActiveHensByShed,
} from './farmRules';
import {
  buildUserDateWisePerformance,
  resolveUserLatestFarmShare,
  buildUserTransparencySummary,
  buildAdminTransparencySummary,
  getUserActiveHensByShed as getMudarabahUserActiveHensByShed,
} from './mudarabahRules';

test('safeNumber and safeMoney handle undefined, null, NaN, and strings cleanly', () => {
  assert.equal(safeNumber(undefined), 0);
  assert.equal(safeNumber(null), 0);
  assert.equal(safeNumber(Number.NaN), 0);
  assert.equal(safeNumber(Infinity), 0);
  assert.equal(safeNumber('1250'), 1250);
  assert.equal(safeNumber('abc', 5), 5);
  assert.equal(safeMoney(undefined), '0');
  assert.equal(safeFixed(undefined, 2), '0.00');
  assert.equal(safeLower(null), '');
  assert.equal(safeLower(undefined), '');
});

test('safeArray filters null/undefined items and rejects non-arrays', () => {
  assert.deepEqual(safeArray(null), []);
  assert.deepEqual(safeArray(undefined), []);
  assert.deepEqual(safeArray('not-an-array'), []);
  assert.deepEqual(safeArray([1, null, 2, undefined, 3]), [1, 2, 3]);
});

test('safeDate and safeDateString handle invalid strings and Firestore-like timestamps', () => {
  assert.equal(safeDate(null), null);
  assert.equal(safeDate('not-a-date'), null);
  assert.equal(safeDateString('not-a-date'), '—');
  const fromSeconds = safeDate({ seconds: 1700000000 });
  assert.ok(fromSeconds instanceof Date && !Number.isNaN(fromSeconds.getTime()));
});

test('farmRules helpers survive malformed/missing package, referral, and shed fields', () => {
  const expiry = getPackageExpiryDetails({ id: 'p1', hens: 2, purchasePrice: 2000, purchasedAt: 'invalid-date' } as any);
  assert.equal(Number.isNaN(expiry.purchaseDate.getTime()), false);
  assert.equal(expiry.isExpired, false);

  const evalRes = evaluateReferralMilestones([null as any, { id: 'u1', packages: [null as any] }], undefined);
  assert.ok(Array.isArray(evalRes.items));

  const agg = aggregateGlobalStatsFromSheds(null as any);
  assert.equal((agg.totalActiveHens ?? 0) >= 0, true);
  assert.equal(agg.netFresh >= 0, true);
});

test('mudarabahRules helpers survive missing/undefined user, collections, and farm records', () => {
  const perf = buildUserDateWisePerformance(undefined as any, undefined as any, 14);
  assert.deepEqual(perf.chronologicalPoints, []);
  assert.equal(perf.maxAbsAmountPkr, 0);

  const latest = resolveUserLatestFarmShare({ activeHens: 0, packages: [] }, null as any, null as any);
  assert.equal(latest.hasEntry, false);
  assert.equal(latest.outcome, 'pending');
  assert.equal(latest.walletCreditPkr, 0);

  const summary = buildUserTransparencySummary(
    { id: 'u1', walletBalance: undefined as any, activeHens: undefined as any, packages: undefined as any } as any,
    { collections: undefined, withdrawals: undefined, orders: undefined, mudarabahPeriods: undefined, capitalExits: undefined }
  );
  assert.equal(summary.walletBalancePkr, 0);
  assert.equal(summary.activeCapitalPkr, 0);
  assert.deepEqual(summary.unifiedTransactions, []);
});

test('normalizePackagesList and Admin Portal helpers handle object-map, null, and malformed packages without throwing', () => {
  assert.deepEqual(normalizePackagesList(null), []);
  assert.deepEqual(normalizePackagesList(undefined), []);
  assert.deepEqual(normalizePackagesList('invalid'), []);
  assert.deepEqual(normalizePackagesList(123), []);

  const objectMapPackages = {
    pkgA: { id: 'pkgA', hens: 3, purchasePrice: 3000, shedId: 'Shed-101', active: true, purchasedAt: '2026-12-01T00:00:00.000Z' },
    pkgB: { id: 'pkgB', hens: 2, purchasePrice: 2000, shedId: 'Shed-102', active: true, purchasedAt: '2026-12-02T00:00:00.000Z' },
    empty: null,
  };

  assert.equal(normalizePackagesList(objectMapPackages).length, 2);
  assert.equal(calculateActiveHens(objectMapPackages as any), 5);

  const users = [
    { id: 'u-map', role: 'user', fullName: 'Map User', email: 'map@test.com', activeHens: 5, walletBalance: 100, packages: objectMapPackages },
    { id: 'u-null', role: 'user', fullName: 'Null User', email: 'null@test.com', activeHens: 2, walletBalance: 0, packages: null },
    { id: 'u-str', role: 'user', fullName: 'Bad User', email: 'bad@test.com', activeHens: 0, walletBalance: 0, packages: 'bad' },
    null,
  ] as any;

  assert.equal(calculateShedDynamicSum('Shed-101', users), 5);
  assert.equal(calculateShedDynamicSum('Shed-102', users), 2);
  assert.deepEqual(getFarmUserActiveHensByShed({ activeHens: 5, packages: objectMapPackages as any }), {
    'Shed-101': 3,
    'Shed-102': 2,
  });
  assert.deepEqual(getMudarabahUserActiveHensByShed({ activeHens: 5, packages: objectMapPackages as any }), {
    'Shed-101': 3,
    'Shed-102': 2,
  });

  const adminSummary = buildAdminTransparencySummary({ users });
  assert.equal(adminSummary.investorLedger.length, 3);
  const mapRow = adminSummary.investorLedger.find((r) => r.userId === 'u-map');
  assert.equal(mapRow?.packagesCount, 2);
  assert.equal(mapRow?.activeHens, 5);
});

test('normalizeAdminUsers keeps docs missing createdAt, role, status, or email and excludes only exact dummy emails', () => {
  const result = normalizeAdminUsers([
    { id: 'u1', fullName: 'No Email Or CreatedAt', packages: { p1: { hens: 2 } } },
    { id: 'u2', email: 'older@example.com', createdAt: '2026-01-01T00:00:00.000Z', packages: null },
    { id: 'u3', email: 'newest@example.com', createdAt: '2026-12-20T00:00:00.000Z', packages: [] },
    { id: 'u4', email: 'ai-studio-dummy@example.com', createdAt: '2026-12-25T00:00:00.000Z' },
    { id: 'u5', email: 'testmember99@gmail.com', createdAt: '2026-12-25T00:00:00.000Z' },
    { id: 'u6', email: 'my-dummy-named-real@example.com', createdAt: 'invalid-date' },
    null,
  ]);

  assert.deepEqual(
    result.map((u) => u.id),
    ['u3', 'u2', 'u1', 'u6']
  );
  assert.equal((result.find((u) => u.id === 'u1')?.packages as unknown[])?.length, 1);
  assert.deepEqual(result.find((u) => u.id === 'u2')?.packages, []);
});

test('mergeDiscoveredAdminUsers merges fallback collections by uid/email and respects includeSynthetic toggle', () => {
  const batches = [
    {
      collectionName: 'users',
      docs: [
        { id: 'u1', email: 'ali@example.com', fullName: 'Ali', walletBalance: 500, packages: { a: { hens: 2 } } },
        { id: 'u-dummy', email: 'ai-studio-dummy@example.com', fullName: 'Dummy' },
      ],
    },
    {
      collectionName: 'profiles',
      docs: [
        { uid: 'u1', email: 'ali@example.com', phone: '03001112222', walletBalance: 100 },
        { uid: 'u2', email: 'sara@example.com', displayName: 'Sara', activeHens: 3 },
      ],
    },
    {
      collectionName: 'accounts',
      docs: [],
      error: '[permission-denied] Missing permissions',
    },
  ];

  const hidden = mergeDiscoveredAdminUsers(batches, { includeSynthetic: false });
  assert.equal(hidden.users.length, 2);
  assert.equal(hidden.syntheticExcludedCount, 1);
  assert.equal(hidden.sourcesChecked[2].error, '[permission-denied] Missing permissions');
  const ali = hidden.users.find((u) => u.id === 'u1');
  assert.equal(ali?.phone, '03001112222');
  assert.equal(ali?.walletBalance, 500);
  assert.equal((ali?.packages as unknown[])?.length, 1);

  const shown = mergeDiscoveredAdminUsers(batches, { includeSynthetic: true });
  assert.equal(shown.users.length, 3);
  assert.equal(shown.syntheticExcludedCount, 0);
});
