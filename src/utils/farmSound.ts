/**
 * Pak Hen Farm — Natural 5-Second Real Hen Farm Ambience & Mute Preference Controller
 * - Plays a real, warm farm hen clucking audio clip (strictly trimmed & capped at 5 seconds)
 *   once per session on app open.
 * - If browser/mobile autoplay blocks unmuted audio before user interaction, plays seamlessly
 *   on the user's very first tap, click, or keypress.
 * - Persists user Sound On/Off (Mute/Unmute) preference in localStorage (`pakhen_farm_sound_muted_v1`).
 * - Zero Firestore reads/writes and zero impact on user financial data.
 */

export const FARM_SOUND_MUTED_KEY = 'pakhen_farm_sound_muted_v1';
const LEGACY_MUTED_KEY = 'pakhen_rooster_sound_muted_v1';
export const FARM_SOUND_SRC = '/sounds/hen-farm-ambience.mp3';
export const FARM_SOUND_VOLUME = 0.42; // Warm, welcoming farm ambience level
export const FARM_SOUND_MAX_DURATION_MS = 5000; // Strict 5-second playback cap

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readFarmSoundMuted(storage?: StorageLike | null): boolean {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
        ? window.localStorage
        : null;
    if (!store) return false;
    const current = store.getItem(FARM_SOUND_MUTED_KEY);
    if (current !== null) return current === 'true';
    // Preserve any prior mute choice saved before switching to natural hen farm audio
    return store.getItem(LEGACY_MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeFarmSoundMuted(muted: boolean, storage?: StorageLike | null): void {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
        ? window.localStorage
        : null;
    if (!store) return;
    store.setItem(FARM_SOUND_MUTED_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore private browsing / storage quota errors gracefully
  }
}

export type FarmSoundPlayResult = 'played' | 'deferred' | 'skipped';

export interface FarmSoundControllerDeps {
  readMuted: () => boolean;
  writeMuted: (muted: boolean) => void;
  playClip: () => Promise<void>;
  stopClip: () => void;
}

export interface FarmSoundSessionController {
  isMuted: () => boolean;
  hasPlayedThisSession: () => boolean;
  isAwaitingInteraction: () => boolean;
  attemptOnAppOpen: () => Promise<FarmSoundPlayResult>;
  handleFirstUserInteraction: (isMuteToggleClick?: boolean) => Promise<FarmSoundPlayResult>;
  toggleMuted: () => Promise<{ muted: boolean; playedPreview: boolean }>;
  stop: () => void;
}

/**
 * Pure, unit-testable session controller for once-per-session natural hen farm sound playback
 * with automatic autoplay-blocked fallback on first user interaction.
 */
export function createFarmSoundSessionController(
  deps: FarmSoundControllerDeps
): FarmSoundSessionController {
  let muted = Boolean(deps.readMuted());
  let playedThisSession = false;
  let awaitingInteraction = false;
  let inFlightAttempt = false;

  const attemptOnAppOpen = async (): Promise<FarmSoundPlayResult> => {
    muted = Boolean(deps.readMuted());
    if (muted || playedThisSession || inFlightAttempt) {
      awaitingInteraction = false;
      return 'skipped';
    }

    inFlightAttempt = true;
    try {
      await deps.playClip();
      playedThisSession = true;
      awaitingInteraction = false;
      return 'played';
    } catch {
      // Browser/device autoplay blocked unmuted audio — wait seamlessly for first user tap/click
      awaitingInteraction = !muted && !playedThisSession;
      return 'deferred';
    } finally {
      inFlightAttempt = false;
    }
  };

  const handleFirstUserInteraction = async (
    isMuteToggleClick: boolean = false
  ): Promise<FarmSoundPlayResult> => {
    if (isMuteToggleClick) return 'skipped';
    if (muted || playedThisSession || !awaitingInteraction || inFlightAttempt) {
      return 'skipped';
    }

    inFlightAttempt = true;
    try {
      await deps.playClip();
      playedThisSession = true;
      awaitingInteraction = false;
      return 'played';
    } catch {
      awaitingInteraction = !muted && !playedThisSession;
      return 'deferred';
    } finally {
      inFlightAttempt = false;
    }
  };

  const toggleMuted = async (): Promise<{ muted: boolean; playedPreview: boolean }> => {
    const nextMuted = !muted;
    muted = nextMuted;
    deps.writeMuted(nextMuted);

    if (nextMuted) {
      awaitingInteraction = false;
      deps.stopClip();
      return { muted: true, playedPreview: false };
    }

    // Unmuted explicitly by user click -> play the warm 5s hen farm sound once cleanly
    awaitingInteraction = false;
    try {
      await deps.playClip();
      playedThisSession = true;
      return { muted: false, playedPreview: true };
    } catch {
      return { muted: false, playedPreview: false };
    }
  };

  const stop = () => {
    awaitingInteraction = false;
    deps.stopClip();
  };

  return {
    isMuted: () => muted,
    hasPlayedThisSession: () => playedThisSession,
    isAwaitingInteraction: () => awaitingInteraction,
    attemptOnAppOpen,
    handleFirstUserInteraction,
    toggleMuted,
    stop,
  };
}

let browserControllerSingleton: FarmSoundSessionController | null = null;
let sharedAudioElement: HTMLAudioElement | null = null;
let autoStopTimer: ReturnType<typeof setTimeout> | null = null;

function clearAutoStopTimer(): void {
  if (autoStopTimer !== null) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
}

function stopSharedAudio(): void {
  clearAutoStopTimer();
  if (!sharedAudioElement) return;
  try {
    sharedAudioElement.pause();
    sharedAudioElement.currentTime = 0;
  } catch {
    // Ignore stop errors
  }
}

function getOrCreateAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioElement) {
    const audio = new Audio(FARM_SOUND_SRC);
    audio.preload = 'auto';
    audio.loop = false;
    audio.volume = FARM_SOUND_VOLUME;
    sharedAudioElement = audio;
  }
  return sharedAudioElement;
}

export function getBrowserFarmSoundController(): FarmSoundSessionController {
  if (!browserControllerSingleton) {
    browserControllerSingleton = createFarmSoundSessionController({
      readMuted: () => readFarmSoundMuted(),
      writeMuted: (next) => writeFarmSoundMuted(next),
      playClip: async () => {
        const audio = getOrCreateAudioElement();
        if (!audio) throw new Error('Audio unavailable');
        clearAutoStopTimer();
        audio.loop = false;
        audio.volume = FARM_SOUND_VOLUME;
        try {
          audio.currentTime = 0;
        } catch {
          // Ignore seek errors before metadata loads
        }
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          await playPromise;
        }
        // Strict runtime cap at ~5 seconds so playback always finishes cleanly
        autoStopTimer = setTimeout(() => {
          stopSharedAudio();
        }, FARM_SOUND_MAX_DURATION_MS);
      },
      stopClip: stopSharedAudio,
    });
  }
  return browserControllerSingleton;
}

/**
 * Checks if an interaction event originated inside the Sound Mute/Unmute toggle button
 * so clicking Mute never accidentally triggers the deferred first-interaction sound.
 */
export function isSoundToggleEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false;
  return Boolean((target as Element).closest('[data-sound-toggle="true"]'));
}
