import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeUserForLocalSession,
  hydrateSessionUserFromStorage,
  hasLegacyFinancialFieldsInSession,
  resolveInitialWalletSyncStatus,
  formatWalletBalanceDisplay,
  FORBIDDEN_SESSION_FINANCIAL_FIELDS,
} from './liveBalance';
import {
  isLiveFinancialCacheKey,
  getOrFetchCached,
  setCachedValue,
  clearAllAppCache,
  recordQuotaExceeded,
} from './firestoreCache';
import { UserAccount } from '../types/farm';

const SAMPLE_USER: UserAccount = {
  id: 'USR-101',
  email: 'investor@example.com',
  password: 'secret-password',
  fullName: 'Muhammad Ali',
  phone: '03001234567',
  easypaisaTitle: 'Muhammad Ali',
  easypaisaNumber: '03001234567',
  role: 'user',
  walletBalance: 3219,
  activeHens: 15,
  packages: [
    {
      id: 'PKG-1',
      packageId: 'starter',
      hens: 15,
      purchasePrice: 45000,
      purchasedAt: '2026-01-01T00:00:00.000Z',
      approvedAt: '2026-01-01T00:00:00.000Z',
      shedId: 'Shed-101',
      tid: 'TID-12345',
      active: true,
    },
  ],
  referralCode: 'PHF-ALI01',
  createdAt: '2026-01-01T00:00:00.000Z',
  status: 'active',
  capitalLossAdjustmentsTotal: 250,
  lockedPayoutAccountNumber: '03001234567',
  lockedPayoutGateway: 'easypaisa',
};

test('1. sanitizeUserForLocalSession strips ALL live financial & password fields before localStorage save', () => {
  const stub = sanitizeUserForLocalSession(SAMPLE_USER) as unknown as Record<string, unknown>;

  assert.equal(stub.id, 'USR-101');
  assert.equal(stub.email, 'investor@example.com');
  assert.equal(stub.fullName, 'Muhammad Ali');
  assert.equal(stub.role, 'user');
  assert.equal(stub.lockedPayoutAccountNumber, '03001234567');
  assert.equal(stub.sessionOnly, true);

  for (const forbidden of FORBIDDEN_SESSION_FINANCIAL_FIELDS) {
    assert.equal(
      forbidden in stub,
      false,
      `Forbidden financial/sensitive field "${forbidden}" must never be persisted in localStorage`
    );
  }
});

test('2. hydrateSessionUserFromStorage discards legacy cached stale balance (e.g. Rs. 575) from old browser sessions', () => {
  const legacyRawFromDevice = {
    ...SAMPLE_USER,
    walletBalance: 575, // Old stale value from days ago!
    activeHens: 5,
  };

  assert.equal(hasLegacyFinancialFieldsInSession(legacyRawFromDevice), true);

  const hydrated = hydrateSessionUserFromStorage(legacyRawFromDevice);
  assert.ok(hydrated);
  assert.equal(hydrated.id, 'USR-101');
  assert.equal(hydrated.email, 'investor@example.com');
  // Legacy stale balance 575 is completely discarded!
  assert.equal(hydrated.walletBalance, 0);
  assert.equal(hydrated.activeHens, 0);
  assert.deepEqual(hydrated.packages, []);

  // Re-sanitizing produces a clean session stub with zero financial fields
  const scrubbed = sanitizeUserForLocalSession(hydrated);
  assert.equal(hasLegacyFinancialFieldsInSession(scrubbed), false);
});

test('3. Restored investor session starts in syncing state; never displays Rs. 0 or Rs. 575 until live server confirms', () => {
  const restoredInvestor = hydrateSessionUserFromStorage(sanitizeUserForLocalSession(SAMPLE_USER));
  const initialStatus = resolveInitialWalletSyncStatus(restoredInvestor);
  assert.equal(initialStatus, 'syncing');

  // While syncing on slow network, display MUST show loading text and NOT any numeric Rs. value
  const syncingEn = formatWalletBalanceDisplay({
    balance: 575,
    syncStatus: 'syncing',
    lang: 'en',
  });
  assert.equal(syncingEn.isSyncing, true);
  assert.equal(syncingEn.isLiveNumber, false);
  assert.equal(syncingEn.text, 'Syncing...');
  assert.equal(syncingEn.text.includes('575'), false);
  assert.equal(syncingEn.text.includes('Rs.'), false);

  // On slow-network error before first sync, display MUST show retry state and NOT stale Rs. 575 or Rs. 0
  const errEn = formatWalletBalanceDisplay({
    balance: 0,
    syncStatus: 'error',
    lang: 'en',
  });
  assert.equal(errEn.isError, true);
  assert.equal(errEn.isLiveNumber, false);
  assert.equal(errEn.text, 'Sync Needed');
  assert.equal(errEn.text.includes('Rs.'), false);

  // Once live Firestore responds with authoritative Rs. 3,219, exact amount is displayed
  const syncedLive = formatWalletBalanceDisplay({
    balance: 3219,
    syncStatus: 'synced',
    lang: 'en',
  });
  assert.equal(syncedLive.isLiveNumber, true);
  assert.equal(syncedLive.isNegative, false);
  assert.equal(syncedLive.text, 'Rs. 3,219');

  // Negative balance after Mudarabah loss deduction displays cleanly
  const syncedNeg = formatWalletBalanceDisplay({
    balance: -420,
    syncStatus: 'synced',
    lang: 'en',
  });
  assert.equal(syncedNeg.isLiveNumber, true);
  assert.equal(syncedNeg.isNegative, true);
  assert.equal(syncedNeg.text, '-Rs. 420');
});

test('4. Admin starts synced; Staff starts syncing so both live Staff wallets load fresh from Firestore', () => {
  const adminUser: UserAccount = { ...SAMPLE_USER, id: 'ADMIN-MASTER', role: 'admin' };
  const staffUser: UserAccount = { ...SAMPLE_USER, id: 'STAFF-PORTAL', role: 'staff' };

  assert.equal(resolveInitialWalletSyncStatus(adminUser), 'synced');
  assert.equal(resolveInitialWalletSyncStatus(staffUser), 'syncing');
  assert.equal(resolveInitialWalletSyncStatus(null), 'synced');
});

test('5. Live financial cache keys are strictly blocked from sessionStorage and allowStaleFallback=false rejects stale values', async () => {
  clearAllAppCache();

  assert.equal(isLiveFinancialCacheKey('user:USR-101'), true);
  assert.equal(isLiveFinancialCacheKey('collections:USR-101'), true);
  assert.equal(isLiveFinancialCacheKey('dailyFarmRecords:list'), true);
  assert.equal(isLiveFinancialCacheKey('capitalExits:user:USR-101'), true);
  assert.equal(isLiveFinancialCacheKey('withdrawals:user:USR-101'), true);
  assert.equal(isLiveFinancialCacheKey('mudarabah:reserve'), true);
  assert.equal(isLiveFinancialCacheKey('global:banners'), false);

  // Seed a stale expired entry in memory, then simulate quota cooldown with allowStaleFallback: false
  const pastMs = Date.now() - 60_000;
  setCachedValue('user:USR-101', { walletBalance: 575 }, 1000, { persist: false, nowMs: pastMs });
  recordQuotaExceeded(Date.now(), 30_000);

  await assert.rejects(
    async () =>
      await getOrFetchCached(
        'user:USR-101',
        async () => ({ walletBalance: 3219 }),
        { ttlMs: 1000, persist: false, allowStaleFallback: false }
      ),
    /quota/i
  );

  clearAllAppCache();
});
