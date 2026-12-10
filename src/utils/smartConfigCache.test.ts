import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APP_CONFIG_VERSION,
  SMART_CONFIG_STORAGE_KEY,
  StorageLike,
  buildNextAppConfigVersion,
  ensureStaticBundlesInLocalStorage,
  isFinancialCacheForbiddenKey,
  isSmartCacheVersionMatch,
  readCachedHelpTickets,
  resolveSmartConfigWithVersionCheck,
  writeCachedHelpTickets,
} from './smartConfigCache';
import { DEFAULT_BANNERS, DEFAULT_FARM_PROFILE } from './farmRules';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, val) => {
      map.set(key, val);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('1. Smart Config Cache: first load fetches config, matching version reuses localStorage with 0 extra reads', async () => {
  const storage = createMemoryStorage();
  let versionReads = 0;
  let configFetches = 0;

  const remoteV1 = {
    version: 3,
    last_updated: '2026-12-10T10:00:00.000Z',
    last_updated_ms: Date.parse('2026-12-10T10:00:00.000Z'),
  };

  // First load -> cache miss -> fetches fresh config once
  const first = await resolveSmartConfigWithVersionCheck({
    storage,
    fetchRemoteVersion: async () => {
      versionReads += 1;
      return remoteV1;
    },
    fetchFreshConfig: async () => {
      configFetches += 1;
      return {
        banners: DEFAULT_BANNERS,
        farmProfile: { ...DEFAULT_FARM_PROFILE, farmName: 'Pak Hen Farm Official' },
        paymentMethods: [],
        paymentSettings: {
          customGreeting: 'Welcome to Pak Hen Farm',
          customGreetingUr: 'پاک ہین فارم میں خوش آمدید',
          updatedAt: remoteV1.last_updated,
        },
      };
    },
  });

  assert.equal(first.source, 'firestore_refreshed');
  assert.equal(first.didRefreshFromFirestore, true);
  assert.equal(versionReads, 1);
  assert.equal(configFetches, 1);
  assert.equal(first.config.farmProfile.farmName, 'Pak Hen Farm Official');
  assert.ok(storage.getItem(SMART_CONFIG_STORAGE_KEY));

  // Second load (app refresh) with SAME version -> 1 version read, 0 config fetches!
  const second = await resolveSmartConfigWithVersionCheck({
    storage,
    fetchRemoteVersion: async () => {
      versionReads += 1;
      return remoteV1;
    },
    fetchFreshConfig: async () => {
      configFetches += 1;
      throw new Error('Should NOT re-fetch config when version matches!');
    },
  });

  assert.equal(second.source, 'local_cache');
  assert.equal(second.didRefreshFromFirestore, false);
  assert.equal(versionReads, 2);
  assert.equal(configFetches, 1); // Zero extra reads!
  assert.equal(second.config.farmProfile.farmName, 'Pak Hen Farm Official');
  assert.ok(second.config.termsBundle.aboutFarmEn.includes('Pak Hen Farm'));
  assert.ok(second.config.helpBundle.whatsappSupportPhone.length > 0);
});

test('2. Smart Config Cache: Admin version bump automatically invalidates & refreshes user localStorage cache', async () => {
  const storage = createMemoryStorage();
  const v1 = {
    version: 4,
    last_updated: '2026-12-10T10:00:00.000Z',
    last_updated_ms: Date.parse('2026-12-10T10:00:00.000Z'),
  };
  const v2 = buildNextAppConfigVersion(v1, {
    updatedBy: 'shehzadqurashi69@gmail.com',
    updatedSection: 'banners',
    now: new Date('2026-12-10T12:00:00.000Z'),
  });

  assert.equal(v2.version, 5);
  assert.equal(isSmartCacheVersionMatch(v1, v2), false);

  // Seed v1
  await resolveSmartConfigWithVersionCheck({
    storage,
    fetchRemoteVersion: async () => v1,
    fetchFreshConfig: async () => ({
      banners: DEFAULT_BANNERS,
      farmProfile: { ...DEFAULT_FARM_PROFILE, helpline: '03105625924' },
      paymentMethods: [],
      paymentSettings: {
        customGreeting: 'Old Greeting',
        customGreetingUr: 'پرانا پیغام',
        updatedAt: v1.last_updated,
      },
    }),
  });

  // Now remote has v2 -> must auto-refresh!
  const refreshed = await resolveSmartConfigWithVersionCheck({
    storage,
    fetchRemoteVersion: async () => v2,
    fetchFreshConfig: async () => ({
      banners: DEFAULT_BANNERS,
      farmProfile: { ...DEFAULT_FARM_PROFILE, helpline: '03001112222' },
      paymentMethods: [],
      paymentSettings: {
        customGreeting: 'Updated Greeting v5',
        customGreetingUr: 'نیا پیغام',
        updatedAt: v2.last_updated,
      },
    }),
  });

  assert.equal(refreshed.source, 'firestore_refreshed');
  assert.equal(refreshed.didRefreshFromFirestore, true);
  assert.equal(refreshed.config.version, 5);
  assert.equal(refreshed.config.paymentSettings.customGreeting, 'Updated Greeting v5');
  assert.equal(refreshed.config.helpBundle.whatsappSupportPhone, '03001112222');
});

test('3. Terms, Help/SOS local bundles work with 0 reads & financial keys are strictly forbidden in local cache', () => {
  const storage = createMemoryStorage();
  const seeded = ensureStaticBundlesInLocalStorage(storage);
  assert.equal(seeded.version, DEFAULT_APP_CONFIG_VERSION.version);
  assert.ok(seeded.termsBundle.aboutFarmEn.length > 20);
  assert.ok(seeded.helpBundle.facebookUrl.includes('facebook.com'));

  // Help/SOS user tickets persist cleanly in localStorage (capped at 30)
  writeCachedHelpTickets(
    'USR-1',
    [
      {
        id: 'TKT-1',
        userId: 'USR-1',
        userName: 'Ali',
        userEmail: 'ali@example.com',
        userPhone: '03001234567',
        subject: 'Help',
        message: 'Question',
        status: 'open',
        createdAt: '2026-12-10T10:00:00.000Z',
      },
    ],
    storage
  );
  const tickets = readCachedHelpTickets('USR-1', storage);
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].id, 'TKT-1');

  // Strict financial safety rule: wallet, daily farm records, mudarabah, capital exits are forbidden
  assert.equal(isFinancialCacheForbiddenKey('user:USR-1'), true);
  assert.equal(isFinancialCacheForbiddenKey('dailyFarmRecords:list'), true);
  assert.equal(isFinancialCacheForbiddenKey('capitalExits:user:USR-1'), true);
  assert.equal(isFinancialCacheForbiddenKey('mudarabah:periods'), true);
  assert.equal(isFinancialCacheForbiddenKey('withdrawals:user:USR-1'), true);
  assert.equal(isFinancialCacheForbiddenKey('global:banners'), false);
  assert.equal(isFinancialCacheForbiddenKey('global:farmProfile'), false);
});
