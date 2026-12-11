import { playLcarsSound, type LcarsSoundType } from '@no42-org/lcars-47';
import torpedoSoundUrl from '../assets/audio/tng_torpedo_clean.mp3';
import redAlertSoundUrl from '../assets/audio/tng_red_alert1.mp3';
import keyOkSoundUrl from '../assets/audio/keyok3.mp3';

let redAlertAudio: HTMLAudioElement | null = null;
let isRedAlertLooping = false;

function playOneShotAudio(url: string): void {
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

  try {
    if (!redAlertAudio) {
      redAlertAudio = new Audio(redAlertSoundUrl);
      redAlertAudio.loop = true;
    }
    redAlertAudio.currentTime = 0;
    void redAlertAudio.play().catch(() => {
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
  if (!isRedAlertLooping && !redAlertAudio) return;
  isRedAlertLooping = false;

  if (redAlertAudio) {
    redAlertAudio.pause();
    redAlertAudio.currentTime = 0;
  }
}
