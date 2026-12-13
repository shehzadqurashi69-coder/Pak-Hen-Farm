import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  FARM_SOUND_MUTED_KEY,
  FARM_SOUND_SRC,
  FARM_SOUND_VOLUME,
  FARM_SOUND_MAX_DURATION_MS,
  readFarmSoundMuted,
  writeFarmSoundMuted,
  createFarmSoundSessionController,
  StorageLike,
} from './farmSound';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('1. Sound mute preference persists cleanly in localStorage, defaults unmuted, and honors legacy mute preference', () => {
  const store = createMemoryStorage();
  assert.equal(readFarmSoundMuted(store), false);

  writeFarmSoundMuted(true, store);
  assert.equal(store.getItem(FARM_SOUND_MUTED_KEY), 'true');
  assert.equal(readFarmSoundMuted(store), true);

  writeFarmSoundMuted(false, store);
  assert.equal(store.getItem(FARM_SOUND_MUTED_KEY), 'false');
  assert.equal(readFarmSoundMuted(store), false);

  // Honors prior mute setting if user muted before sound upgrade
  const legacyStore = createMemoryStorage();
  legacyStore.setItem('pakhen_rooster_sound_muted_v1', 'true');
  assert.equal(readFarmSoundMuted(legacyStore), true);

  // Graceful fallback when storage throws
  const brokenStore: StorageLike = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(readFarmSoundMuted(brokenStore), false);
  assert.doesNotThrow(() => writeFarmSoundMuted(true, brokenStore));
});

test('2. Plays real hen farm sound once on app open when autoplay is allowed and never replays', async () => {
  const store = createMemoryStorage();
  let playCount = 0;

  const ctrl = createFarmSoundSessionController({
    readMuted: () => readFarmSoundMuted(store),
    writeMuted: (m) => writeFarmSoundMuted(m, store),
    playClip: async () => {
      playCount += 1;
    },
    stopClip: () => {},
  });

  assert.equal(await ctrl.attemptOnAppOpen(), 'played');
  assert.equal(playCount, 1);
  assert.equal(ctrl.hasPlayedThisSession(), true);
  assert.equal(ctrl.isAwaitingInteraction(), false);

  // Second open or interaction must NOT replay
  assert.equal(await ctrl.attemptOnAppOpen(), 'skipped');
  assert.equal(await ctrl.handleFirstUserInteraction(false), 'skipped');
  assert.equal(playCount, 1);
});

test('3. Defers seamlessly when browser blocks autoplay and plays once on first user tap/click', async () => {
  const store = createMemoryStorage();
  let allowPlay = false;
  let playSuccesses = 0;

  const ctrl = createFarmSoundSessionController({
    readMuted: () => readFarmSoundMuted(store),
    writeMuted: (m) => writeFarmSoundMuted(m, store),
    playClip: async () => {
      if (!allowPlay) throw new Error('NotAllowedError');
      playSuccesses += 1;
    },
    stopClip: () => {},
  });

  assert.equal(await ctrl.attemptOnAppOpen(), 'deferred');
  assert.equal(ctrl.isAwaitingInteraction(), true);
  assert.equal(playSuccesses, 0);

  // Clicking mute toggle itself never triggers deferred sound
  allowPlay = true;
  assert.equal(await ctrl.handleFirstUserInteraction(true), 'skipped');
  assert.equal(playSuccesses, 0);

  // First real tap plays once
  assert.equal(await ctrl.handleFirstUserInteraction(false), 'played');
  assert.equal(playSuccesses, 1);
  assert.equal(ctrl.hasPlayedThisSession(), true);

  // Subsequent tap does NOT replay
  assert.equal(await ctrl.handleFirstUserInteraction(false), 'skipped');
  assert.equal(playSuccesses, 1);
});

test('4. Muted user hears nothing; toggling mute stops playback immediately and unmute plays once', async () => {
  const store = createMemoryStorage();
  writeFarmSoundMuted(true, store);
  let playCount = 0;
  let stopCount = 0;

  const ctrl = createFarmSoundSessionController({
    readMuted: () => readFarmSoundMuted(store),
    writeMuted: (m) => writeFarmSoundMuted(m, store),
    playClip: async () => {
      playCount += 1;
    },
    stopClip: () => {
      stopCount += 1;
    },
  });

  assert.equal(await ctrl.attemptOnAppOpen(), 'skipped');
  assert.equal(await ctrl.handleFirstUserInteraction(false), 'skipped');
  assert.equal(playCount, 0);

  const unmuteRes = await ctrl.toggleMuted();
  assert.equal(unmuteRes.muted, false);
  assert.equal(unmuteRes.playedPreview, true);
  assert.equal(readFarmSoundMuted(store), false);
  assert.equal(playCount, 1);

  const muteRes = await ctrl.toggleMuted();
  assert.equal(muteRes.muted, true);
  assert.equal(muteRes.playedPreview, false);
  assert.equal(readFarmSoundMuted(store), true);
  assert.equal(stopCount, 1);
});

test('5. Old rooster audio is completely removed and real hen-farm-ambience.mp3 is strictly ~5 seconds', () => {
  assert.equal(FARM_SOUND_SRC, '/sounds/hen-farm-ambience.mp3');
  assert.equal(FARM_SOUND_MAX_DURATION_MS, 5000);
  assert.ok(FARM_SOUND_VOLUME >= 0.25 && FARM_SOUND_VOLUME <= 0.6);

  const oldRoosterPath = path.join(process.cwd(), 'public', 'sounds', 'rooster-crow.wav');
  assert.equal(fs.existsSync(oldRoosterPath), false, 'Old rooster-crow.wav must be completely deleted');

  const mp3Path = path.join(process.cwd(), 'public', 'sounds', 'hen-farm-ambience.mp3');
  assert.equal(fs.existsSync(mp3Path), true, 'Real hen-farm-ambience.mp3 must exist');

  const stat = fs.statSync(mp3Path);
  assert.ok(stat.size > 20_000, `Audio clip too small (${stat.size} bytes)`);

  const durationStr = execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    mp3Path,
  ])
    .toString()
    .trim();
  const durationSec = Number(durationStr);
  assert.ok(
    Number.isFinite(durationSec) && durationSec >= 4.5 && durationSec <= 5.2,
    `Expected ~5 second natural hen farm clip, got ${durationSec}s`
  );
});
