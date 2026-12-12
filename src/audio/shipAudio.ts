import { playLcarsSound, type LcarsSoundType } from '@no42-org/lcars-47';
import torpedoSoundUrl from '../assets/audio/tng_torpedo_clean.mp3';
import redAlertSoundUrl from '../assets/audio/tng_red_alert1.mp3';
import keyOkSoundUrl from '../assets/audio/keyok3.mp3';

const PRELOAD_URLS = [keyOkSoundUrl, torpedoSoundUrl, redAlertSoundUrl] as const;

let sharedAudioCtx: AudioContext | null = null;
const decodedBuffers = new Map<string, AudioBuffer>();
let preloadPromise: Promise<void> | null = null;

let redAlertSource: AudioBufferSourceNode | null = null;
let redAlertFallbackAudio: HTMLAudioElement | null = null;
let isRedAlertLooping = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

function resumeAudioContext(ctx: AudioContext): void {
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore resume errors if called outside a user gesture
    });
  }
}

async function fetchAndDecode(url: string): Promise<void> {
  if (decodedBuffers.has(url)) return;
  try {
    const response = await fetch(url);
    if (!response.ok) return;
    const arrayBuffer = await response.arrayBuffer();
    const ctx = getAudioContext();
    if (!ctx) return;
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    decodedBuffers.set(url, audioBuffer);
  } catch {
    // Fallback HTMLAudioElement will be used if preload/decode fails
  }
}

/**
 * Preload and decode all MP3 sound effects into memory for zero-latency playback.
 */
export function preloadShipAudio(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = Promise.all(PRELOAD_URLS.map((url) => fetchAndDecode(url))).then(
      () => undefined,
    );
  }
  return preloadPromise;
}

function playFallbackOneShot(url: string): void {
  try {
    const audio = new Audio(url);
    audio.currentTime = 0;
    void audio.play().catch(() => {
      // Ignore playback errors if blocked by browser autoplay policy
    });
  } catch {
    // Ignore audio initialization errors
  }
}

function playOneShotAudio(url: string): void {
  const ctx = getAudioContext();
  const buffer = decodedBuffers.get(url);

  if (ctx && buffer) {
    resumeAudioContext(ctx);
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      return;
    } catch {
      // Fall through to HTMLAudioElement fallback
    }
  }

  playFallbackOneShot(url);
}

export function playUiPreset(preset: LcarsSoundType): void {
  try {
    playLcarsSound(preset);
  } catch {
    // Ignore audio errors if blocked before user gesture
  }
}

/**
 * Play the TNG LCARS key acknowledgement sound (keyok3.mp3).
 */
export function playKeyOkSound(): void {
  playOneShotAudio(keyOkSoundUrl);
}

/**
 * Play the TNG photon torpedo sound effect (tng_torpedo_clean.mp3).
 */
export function playPhotonTorpedoSound(): void {
  playOneShotAudio(torpedoSoundUrl);
}

/**
 * Start looping the TNG Red Alert klaxon (tng_red_alert1.mp3) until cleared.
 */
export function startRedAlertLoop(): void {
  if (isRedAlertLooping) return;
  isRedAlertLooping = true;

  const ctx = getAudioContext();
  const buffer = decodedBuffers.get(redAlertSoundUrl);

  if (ctx && buffer) {
    resumeAudioContext(ctx);
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(ctx.destination);
      source.start(0);
      redAlertSource = source;
      return;
    } catch {
      // Fall through to HTMLAudioElement fallback
    }
  }

  try {
    if (!redAlertFallbackAudio) {
      redAlertFallbackAudio = new Audio(redAlertSoundUrl);
      redAlertFallbackAudio.loop = true;
    }
    redAlertFallbackAudio.currentTime = 0;
    void redAlertFallbackAudio.play().catch(() => {
      // Ignore playback errors if blocked by browser autoplay policy
    });
  } catch {
    // Ignore audio initialization errors
  }
}

/**
 * Stop and reset the looping Red Alert klaxon.
 */
export function stopRedAlertLoop(): void {
  isRedAlertLooping = false;

  if (redAlertSource) {
    try {
      redAlertSource.stop();
    } catch {
      // Ignore if already stopped
    }
    redAlertSource.disconnect();
    redAlertSource = null;
  }

  if (redAlertFallbackAudio) {
    redAlertFallbackAudio.pause();
    redAlertFallbackAudio.currentTime = 0;
  }
}
