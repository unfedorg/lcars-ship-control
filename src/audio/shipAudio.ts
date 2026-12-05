import { playLcarsSound, type LcarsSoundPreset } from '@no42-org/lcars-47';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

export function playUiPreset(preset: LcarsSoundPreset): void {
  try {
    playLcarsSound(preset);
  } catch {
    // Ignore audio errors if blocked before user gesture
  }
}

/**
 * Synthesize a classic photon torpedo launch sound (rising plasma sweep + punchy thump)
 * using Web Audio API with zero external audio files.
 */
export function playPhotonTorpedoSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // 1. Sub-bass launch thump
  const subOsc = ctx.createOscillator();
  const subGain = ctx.createGain();
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(150, now);
  subOsc.frequency.exponentialRampToValueAtTime(38, now + 0.35);

  subGain.gain.setValueAtTime(0.001, now);
  subGain.gain.linearRampToValueAtTime(0.45, now + 0.015);
  subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

  subOsc.connect(subGain);
  subGain.connect(ctx.destination);
  subOsc.start(now);
  subOsc.stop(now + 0.4);

  // 2. Characteristic rising photon warble / discharge sweep
  const sweepOsc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const sweepGain = ctx.createGain();

  sweepOsc.type = 'sawtooth';
  sweepOsc.frequency.setValueAtTime(220, now);
  sweepOsc.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
  sweepOsc.frequency.exponentialRampToValueAtTime(420, now + 0.42);

  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(600, now);
  filter.frequency.exponentialRampToValueAtTime(2400, now + 0.16);
  filter.Q.value = 3.2;

  sweepGain.gain.setValueAtTime(0.001, now);
  sweepGain.gain.linearRampToValueAtTime(0.22, now + 0.02);
  sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

  sweepOsc.connect(filter);
  filter.connect(sweepGain);
  sweepGain.connect(ctx.destination);
  sweepOsc.start(now);
  sweepOsc.stop(now + 0.45);
}
