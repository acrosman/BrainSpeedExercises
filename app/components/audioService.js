/**
 * audioService.js - Central audio service for BrainSpeedExercises.
 *
 * Manages a single shared AudioContext for the entire application and
 * exposes named sound-effect functions that every game plugin can call.
 * Centralizing audio here eliminates per-game context creation overhead
 * and satisfies browser autoplay policies with a single shared context.
 *
 * @file Central audio service.
 */

// ── Tone timing constants (seconds relative to AudioContext.currentTime) ──────

/**
 * Near-zero gain value used as a ramp start/end point.
 * The Web Audio API requires a positive non-zero value for exponential ramps,
 * and starting at effectively zero prevents audible clicks at note boundaries.
 */
const GAIN_NEAR_ZERO = 0.0001;

/** Gain level at the peak of the first tone's envelope. */
const TONE_A_PEAK_GAIN = 0.16;

/** Time (s) for the first tone to reach peak gain after it starts. */
const TONE_A_ATTACK_S = 0.02;

/** Time (s) at which the first tone's gain decay completes. */
const TONE_A_DECAY_END_S = 0.18;

/** Duration (s) of the first tone — also its scheduled stop time. */
const TONE_A_DURATION_S = 0.2;

/** Delay (s) before the second tone starts relative to AudioContext.currentTime. */
const TONE_B_DELAY_S = 0.12;

/** Gain level at the peak of the second tone's envelope. */
const TONE_B_PEAK_GAIN = 0.12;

/** Time (s) at which the second tone reaches peak gain after its own start. */
const TONE_B_ATTACK_END_S = 0.15;

/** Time (s) at which the second tone's gain decay completes. */
const TONE_B_DECAY_END_S = 0.3;

/** Duration (s) of the second tone — also its scheduled stop time. */
const TONE_B_DURATION_S = 0.32;

// ── Frequency constants (Hz) ──────────────────────────────────────────────────

/** Fundamental frequency of the first tone in the success chime (Hz). */
const SUCCESS_FREQ_A_HZ = 740;

/** Frequency of the second (higher) tone in the success chime (Hz). */
const SUCCESS_FREQ_B_HZ = 940;

/** Fundamental frequency of the first tone in the failure chime (Hz). */
const FAILURE_FREQ_A_HZ = 440;

/** Frequency of the second (lower) tone in the failure chime (Hz).
 * A descending perfect fifth below FAILURE_FREQ_A_HZ creates a smooth,
 * resolute negative feeling without a harsh buzz. */
const FAILURE_FREQ_B_HZ = 294;

// ── Card flip sound constants ──────────────────────────────────────────────────

/**
 * Starting frequency (Hz) for the card-flip snap transient oscillator.
 * A low frequency simulates stiff cardboard bending and clicking into place.
 */
const CARD_SNAP_START_FREQ_HZ = 120;

/**
 * Ending frequency (Hz) for the card-flip snap transient pitch drop.
 * A rapid exponential drop to near-silence creates the percussive click.
 */
const CARD_SNAP_END_FREQ_HZ = 20;

/** Duration (s) of the card-flip snap transient layer. */
const CARD_SNAP_DURATION_S = 0.025;

/** Delay (s) before the snap starts so the swish happens first. */
const CARD_SNAP_DELAY_S = 0.01;

/** Peak gain of the card-flip snap transient layer. */
const CARD_SNAP_PEAK_GAIN = 0.15;

/**
 * Low-pass filter cutoff frequency (Hz) for the card-flip swish noise layer.
 * Attenuates harsh high frequencies so the noise sounds like thick paper,
 * not TV static.
 */
const CARD_SWISH_FILTER_FREQ_HZ = 1000;

/**
 * Duration (s) of the card-flip swish noise layer — also the total sound
 * duration (~120 ms keeps the effect brief and non-intrusive).
 */
const CARD_SWISH_DURATION_S = 0.12;

/** Peak gain of the card-flip swish noise layer. */
const CARD_SWISH_PEAK_GAIN = 0.075;

/**
 * Shared attack duration (s) for both card-flip layers.
 * A 2 ms ramp provides an immediate onset without an audible click.
 */
const CARD_FLIP_ATTACK_S = 0.002;

// ── Deck shuffle sound constants ──────────────────────────────────────────────

/** Duration (s) of the riffle, while the two halves fall together. */
const SHUFFLE_RIFFLE_DURATION_S = 0.75;

/**
 * Flutter rate (Hz) at the start of the riffle: how many times a second the
 * level dips as cards fall. It slows to SHUFFLE_FLUTTER_END_HZ as the last
 * cards drop.
 */
const SHUFFLE_FLUTTER_START_HZ = 45;

/** Flutter rate (Hz) at the end of the riffle. */
const SHUFFLE_FLUTTER_END_HZ = 18;

/**
 * How far each flutter dips the level, from 0 (steady noise) to 1 (separate
 * clicks). Keeping it well below 1 gives a smooth paper texture.
 */
const SHUFFLE_FLUTTER_DEPTH = 0.45;

/** Fade-in and fade-out time (s) at each end of the riffle. */
const SHUFFLE_RIFFLE_FADE_S = 0.06;

/**
 * Coefficient (0–1) of the one-pole low-pass applied to the raw noise.
 * Lower values give a darker, softer hiss.
 */
const SHUFFLE_NOISE_SMOOTHING = 0.2;

/** Duration (s) of the soft swish as the riffled halves are pushed together. */
const SHUFFLE_BRIDGE_DURATION_S = 0.3;

/** Loudness of the bridge swish relative to the riffle. */
const SHUFFLE_BRIDGE_LEVEL = 0.6;

/** Cutoff frequency (Hz) of the low-pass filter that takes the edge off the noise. */
const SHUFFLE_FILTER_FREQ_HZ = 2000;

/** Q of the shuffle low-pass filter. Below 0.707 so the cutoff has no resonant peak. */
const SHUFFLE_FILTER_Q = 0.5;

/** Overall gain of the shuffle sound. */
const SHUFFLE_PEAK_GAIN = 0.15;

/** Total duration (s) of the shuffle sound: the riffle, then the bridge swish. */
export const SHUFFLE_SOUND_DURATION_S = SHUFFLE_RIFFLE_DURATION_S + SHUFFLE_BRIDGE_DURATION_S;

// ── Frequency sweep constants ─────────────────────────────────────────────────

/**
 * Low frequency boundary for frequency sweeps (Hz).
 * Used as the start of an upward sweep or the end of a downward sweep.
 */
export const SWEEP_LOW_FREQ_HZ = 300;

/**
 * High frequency boundary for frequency sweeps (Hz).
 * Used as the end of an upward sweep or the start of a downward sweep.
 */
export const SWEEP_HIGH_FREQ_HZ = 3000;

/** Peak gain for frequency sweep sounds. */
const SWEEP_PEAK_GAIN = 0.25;

/**
 * Attack duration (s) — time to ramp from silence to peak gain at sweep onset.
 * A short ramp prevents audible clicks at the start of the sweep.
 */
const SWEEP_ATTACK_S = 0.015;

/**
 * Release duration (s) — time to ramp from peak gain to silence at sweep end.
 * A short ramp prevents audible clicks at the end of the sweep.
 */
const SWEEP_RELEASE_S = 0.015;

// ── Shared audio context ──────────────────────────────────────────────────────

/** @type {AudioContext|null} Shared audio context reused across all games. */
let _audioCtx = null;

/**
 * Return the shared AudioContext, creating it on first use.
 * Returns null when the Web Audio API is unavailable.
 *
 * @returns {AudioContext|null}
 */
export function getAudioContext() {
  if (_audioCtx && _audioCtx.state !== 'closed') {
    return _audioCtx;
  }
  const AudioCtx = (typeof AudioContext !== 'undefined' && AudioContext)
    || (typeof window !== 'undefined' && window.webkitAudioContext)
    || null;
  if (!AudioCtx) return null;
  try {
    _audioCtx = new AudioCtx();
  } catch {
    return null;
  }
  return _audioCtx;
}

// ── Master volume ─────────────────────────────────────────────────────────────

/** Master volume from 0 (silent) to 1 (full). */
let _masterVolume = 1;

/** @type {GainNode|null} Gain node every sound passes through on its way out. */
let _masterGain = null;

/** @type {AudioContext|null} The context `_masterGain` belongs to. */
let _masterContext = null;

/**
 * Gain for the current master volume. Squaring it makes the steps of a volume slider sound
 * more even than a straight gain would.
 *
 * @returns {number}
 */
function masterGainValue() {
  return _masterVolume * _masterVolume;
}

/**
 * Set the master volume, including for sounds that are already playing.
 *
 * @param {number} volume - From 0 to 1; values outside that range are clamped. Anything that
 *   is not a finite number is ignored.
 */
export function setMasterVolume(volume) {
  if (!Number.isFinite(volume)) return;
  _masterVolume = Math.min(1, Math.max(0, volume));
  if (_masterGain) _masterGain.gain.value = masterGainValue();
}

/**
 * Return the node every sound must connect to instead of `ctx.destination`, so the master
 * volume applies to it. One node is kept per audio context.
 *
 * @param {AudioContext} ctx - The shared audio context.
 * @returns {GainNode}
 */
export function getAudioOutput(ctx) {
  if (_masterContext !== ctx) {
    _masterGain = ctx.createGain();
    _masterGain.gain.value = masterGainValue();
    _masterGain.connect(ctx.destination);
    _masterContext = ctx;
  }
  return _masterGain;
}

/**
 * Silence every sound that is playing or scheduled. New sounds are not affected: they get a
 * fresh output node from {@link getAudioOutput}.
 */
export function silenceSounds() {
  if (!_masterGain) return;
  // A short fade, because cutting a sound off at once makes a click.
  _masterGain.gain.setTargetAtTime(0, _masterContext.currentTime, 0.01);
  _masterGain = null;
  _masterContext = null;
}

/**
 * Play a success sound — an ascending two-tone chime.
 *
 * Uses the shared AudioContext from {@link getAudioContext}.
 * Call after the first user gesture to satisfy browser autoplay policy.
 */
export function playSuccessSound() {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { });
    }

    const now = ctx.currentTime;

    const toneA = ctx.createOscillator();
    const gainA = ctx.createGain();
    toneA.connect(gainA);
    gainA.connect(getAudioOutput(ctx));
    toneA.type = 'sine';
    toneA.frequency.setValueAtTime(SUCCESS_FREQ_A_HZ, now);
    gainA.gain.setValueAtTime(GAIN_NEAR_ZERO, now);
    gainA.gain.exponentialRampToValueAtTime(TONE_A_PEAK_GAIN, now + TONE_A_ATTACK_S);
    gainA.gain.exponentialRampToValueAtTime(GAIN_NEAR_ZERO, now + TONE_A_DECAY_END_S);
    toneA.start(now);
    toneA.stop(now + TONE_A_DURATION_S);

    const toneB = ctx.createOscillator();
    const gainB = ctx.createGain();
    toneB.connect(gainB);
    gainB.connect(getAudioOutput(ctx));
    toneB.type = 'triangle';
    toneB.frequency.setValueAtTime(SUCCESS_FREQ_B_HZ, now + TONE_B_DELAY_S);
    gainB.gain.setValueAtTime(GAIN_NEAR_ZERO, now + TONE_B_DELAY_S);
    gainB.gain.exponentialRampToValueAtTime(TONE_B_PEAK_GAIN, now + TONE_B_ATTACK_END_S);
    gainB.gain.exponentialRampToValueAtTime(GAIN_NEAR_ZERO, now + TONE_B_DECAY_END_S);
    toneB.start(now + TONE_B_DELAY_S);
    toneB.stop(now + TONE_B_DURATION_S);
  } catch {
    // Ignore audio errors in unsupported environments.
  }
}

/**
 * Play a failure sound — a smooth descending two-tone chime.
 *
 * Uses sine waves on both tones for a clean sound that descends in pitch
 * to convey a negative outcome without a harsh buzz.
 * Uses the shared AudioContext from {@link getAudioContext}.
 * Call after the first user gesture to satisfy browser autoplay policy.
 */
export function playFailureSound() {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { });
    }

    const now = ctx.currentTime;

    const toneA = ctx.createOscillator();
    const gainA = ctx.createGain();
    toneA.connect(gainA);
    gainA.connect(getAudioOutput(ctx));
    toneA.type = 'sine';
    toneA.frequency.setValueAtTime(FAILURE_FREQ_A_HZ, now);
    gainA.gain.setValueAtTime(GAIN_NEAR_ZERO, now);
    gainA.gain.exponentialRampToValueAtTime(TONE_A_PEAK_GAIN, now + TONE_A_ATTACK_S);
    gainA.gain.exponentialRampToValueAtTime(GAIN_NEAR_ZERO, now + TONE_A_DECAY_END_S);
    toneA.start(now);
    toneA.stop(now + TONE_A_DURATION_S);

    const toneB = ctx.createOscillator();
    const gainB = ctx.createGain();
    toneB.connect(gainB);
    gainB.connect(getAudioOutput(ctx));
    toneB.type = 'sine';
    toneB.frequency.setValueAtTime(FAILURE_FREQ_B_HZ, now + TONE_B_DELAY_S);
    gainB.gain.setValueAtTime(GAIN_NEAR_ZERO, now + TONE_B_DELAY_S);
    gainB.gain.exponentialRampToValueAtTime(TONE_B_PEAK_GAIN, now + TONE_B_ATTACK_END_S);
    gainB.gain.exponentialRampToValueAtTime(GAIN_NEAR_ZERO, now + TONE_B_DECAY_END_S);
    toneB.start(now + TONE_B_DELAY_S);
    toneB.stop(now + TONE_B_DURATION_S);
  } catch {
    // Ignore audio errors in unsupported environments.
  }
}

/**
 * Play either a success or failure sound based on the outcome.
 *
 * Convenience wrapper around {@link playSuccessSound} and {@link playFailureSound}.
 *
 * @param {boolean} isSuccess - When true plays the success sound; otherwise the failure sound.
 */
export function playFeedbackSound(isSuccess) {
  if (isSuccess) {
    playSuccessSound();
  } else {
    playFailureSound();
  }
}

/**
 * Play a synthesized playing-card-flipping sound.
 *
 * Layers two components for a realistic card-flip effect:
 *   - **Snap** (percussive transient): a triangle-wave oscillator that drops
 *     rapidly from a low frequency to near-silence, simulating stiff cardboard
 *     clicking into place.
 *   - **Swish** (paper friction): a short burst of white noise filtered through
 *     a low-pass BiquadFilterNode to sound like thick paper, not TV static.
 *
 * Both layers use exponential gain envelopes for a sharp attack and fast decay.
 * Total duration is approximately 120 ms.
 *
 * Uses the shared AudioContext from {@link getAudioContext}.
 */
export function playCardFlickSound() {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { });
    }

    const now = ctx.currentTime;

    // ── Swish: paper friction noise ───────────────────────────────────────────
    const bufferSize = Math.ceil(ctx.sampleRate * CARD_SWISH_DURATION_S);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const channelData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      channelData[i] = Math.random() * 2 - 1;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(CARD_SWISH_FILTER_FREQ_HZ, now);

    const swishGain = ctx.createGain();
    noiseSource.connect(noiseFilter);
    noiseFilter.connect(swishGain);
    swishGain.connect(getAudioOutput(ctx));

    swishGain.gain.setValueAtTime(GAIN_NEAR_ZERO, now);
    swishGain.gain.exponentialRampToValueAtTime(CARD_SWISH_PEAK_GAIN, now + CARD_FLIP_ATTACK_S);
    swishGain.gain.exponentialRampToValueAtTime(GAIN_NEAR_ZERO, now + CARD_SWISH_DURATION_S);

    noiseSource.start(now);
    noiseSource.stop(now + CARD_SWISH_DURATION_S);

    // ── Snap: percussive transient ────────────────────────────────────────────
    const snapStartTime = now + CARD_SNAP_DELAY_S;
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.connect(snapGain);
    snapGain.connect(getAudioOutput(ctx));
    snapOsc.type = 'triangle';
    snapOsc.frequency.setValueAtTime(CARD_SNAP_START_FREQ_HZ, snapStartTime);
    snapOsc.frequency.exponentialRampToValueAtTime(
      CARD_SNAP_END_FREQ_HZ,
      snapStartTime + CARD_SNAP_DURATION_S,
    );
    snapGain.gain.setValueAtTime(GAIN_NEAR_ZERO, snapStartTime);
    snapGain.gain.exponentialRampToValueAtTime(
      CARD_SNAP_PEAK_GAIN,
      snapStartTime + CARD_FLIP_ATTACK_S,
    );
    snapGain.gain.exponentialRampToValueAtTime(
      GAIN_NEAR_ZERO,
      snapStartTime + CARD_SNAP_DURATION_S,
    );
    snapOsc.start(snapStartTime);
    snapOsc.stop(snapStartTime + CARD_SNAP_DURATION_S);
  } catch {
    // Ignore audio errors in unsupported environments.
  }
}

/**
 * Write the shuffle waveform into a sample buffer.
 *
 * The riffle is softened noise whose level flutters smoothly, quickly at first
 * and slower as the last cards fall, with a fade at each end. A gentler noise
 * swish follows, rising and falling over SHUFFLE_BRIDGE_DURATION_S.
 *
 * @param {Float32Array} channelData - Buffer of SHUFFLE_SOUND_DURATION_S worth of samples.
 * @param {number} sampleRate - Samples per second.
 */
function fillShuffleSamples(channelData, sampleRate) {
  const riffleLength = Math.floor(SHUFFLE_RIFFLE_DURATION_S * sampleRate);
  const fadeLength = SHUFFLE_RIFFLE_FADE_S * sampleRate;
  const bridgeLength = channelData.length - riffleLength;
  const flutterSpanHz = SHUFFLE_FLUTTER_END_HZ - SHUFFLE_FLUTTER_START_HZ;
  let noise = 0;
  let flutterPhase = 0;

  for (let i = 0; i < channelData.length; i += 1) {
    noise += SHUFFLE_NOISE_SMOOTHING * (Math.random() * 2 - 1 - noise);

    if (i < riffleLength) {
      const flutterHz = SHUFFLE_FLUTTER_START_HZ + flutterSpanHz * (i / riffleLength);
      flutterPhase += (2 * Math.PI * flutterHz) / sampleRate;
      const flutter = 1 - SHUFFLE_FLUTTER_DEPTH * (0.5 + 0.5 * Math.cos(flutterPhase));
      const fade = Math.min(1, i / fadeLength, (riffleLength - i) / fadeLength);
      channelData[i] = noise * flutter * fade;
    } else {
      const envelope = Math.sin((Math.PI * (i - riffleLength)) / bridgeLength);
      channelData[i] = noise * SHUFFLE_BRIDGE_LEVEL * envelope;
    }
  }
}

/**
 * Play a synthesized deck-shuffling sound: the flutter of a riffle, then the
 * swish of the two halves being pushed together.
 *
 * The waveform is generated noise (see {@link fillShuffleSamples}) played
 * through a low-pass filter, so no audio file is needed. It lasts
 * SHUFFLE_SOUND_DURATION_S.
 *
 * Uses the shared AudioContext from {@link getAudioContext}.
 */
export function playShuffleSound() {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { });
    }

    const now = ctx.currentTime;

    const bufferSize = Math.ceil(ctx.sampleRate * SHUFFLE_SOUND_DURATION_S);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    fillShuffleSamples(buffer.getChannelData(0), ctx.sampleRate);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(SHUFFLE_FILTER_FREQ_HZ, now);
    filter.Q.setValueAtTime(SHUFFLE_FILTER_Q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(SHUFFLE_PEAK_GAIN, now);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(getAudioOutput(ctx));

    source.start(now);
    source.stop(now + SHUFFLE_SOUND_DURATION_S);
  } catch {
    // Ignore audio errors in unsupported environments.
  }
}

/**
 * Schedule a single frequency sweep on the Web Audio graph.
 *
 * Internal helper used by {@link playSweepPair}. Uses `linearRampToValueAtTime`
 * for the frequency ramp so the perceived pitch changes at a constant rate.
 *
 * The gain envelope clamps attack/release times so that very short sweeps
 * (where durationS < SWEEP_ATTACK_S + SWEEP_RELEASE_S) still schedule valid
 * parameter events and play without browser errors.
 *
 * @param {AudioContext} ctx - The shared audio context.
 * @param {string} direction - 'up' (low→high) or 'down' (high→low).
 * @param {number} startTime - AudioContext time (seconds) at which the sweep starts.
 * @param {number} durationS - Duration of the sweep in seconds.
 */
function scheduleSweep(ctx, direction, startTime, durationS) {
  const fromFreq = direction === 'up' ? SWEEP_LOW_FREQ_HZ : SWEEP_HIGH_FREQ_HZ;
  const toFreq = direction === 'up' ? SWEEP_HIGH_FREQ_HZ : SWEEP_LOW_FREQ_HZ;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(getAudioOutput(ctx));
  osc.type = 'sine';

  osc.frequency.setValueAtTime(fromFreq, startTime);
  osc.frequency.linearRampToValueAtTime(toFreq, startTime + durationS);

  // Clamp the attack end to at most half the sweep duration so it never
  // exceeds the release start point, even for very brief sweeps.
  const attackEnd = Math.min(startTime + SWEEP_ATTACK_S, startTime + durationS / 2);
  // Clamp the release start so it never precedes the attack end.
  const releaseStart = Math.max(startTime + durationS - SWEEP_RELEASE_S, attackEnd);

  gain.gain.setValueAtTime(0, startTime);
  gain.gain.linearRampToValueAtTime(SWEEP_PEAK_GAIN, attackEnd);
  gain.gain.setValueAtTime(SWEEP_PEAK_GAIN, releaseStart);
  gain.gain.linearRampToValueAtTime(0, startTime + durationS);

  osc.start(startTime);
  osc.stop(startTime + durationS);
}

/**
 * Schedule a pair of frequency sweeps with an inter-stimulus interval.
 *
 * Both sweeps are scheduled immediately using the Web Audio API clock for
 * sample-accurate timing. The function does not block; audio plays asynchronously.
 *
 * Call from a plugin's trial loop. The caller is responsible for enabling
 * the response UI after the appropriate delay
 * (`sweepDurationMs * 2 + isiMs`).
 *
 * Returns without scheduling audio if inputs are invalid (wrong array length,
 * unknown direction string, non-positive sweepDurationMs, or negative isiMs).
 *
 * @param {string[]} sequence - Two-element array, e.g. `['up', 'down']`.
 * @param {object} options - Sweep configuration.
 * @param {number} options.sweepDurationMs - Duration of each sweep in milliseconds (> 0).
 * @param {number} options.isiMs - Silence between the two sweeps in milliseconds (>= 0).
 */
export function playSweepPair(sequence, { sweepDurationMs, isiMs }) {
  const validDirections = ['up', 'down'];
  if (
    !Array.isArray(sequence)
    || sequence.length !== 2
    || !validDirections.includes(sequence[0])
    || !validDirections.includes(sequence[1])
    || typeof sweepDurationMs !== 'number'
    || sweepDurationMs <= 0
    || typeof isiMs !== 'number'
    || isiMs < 0
  ) {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { });
    }

    const sweepS = sweepDurationMs / 1000;
    const isiS = isiMs / 1000;
    const now = ctx.currentTime;

    scheduleSweep(ctx, sequence[0], now, sweepS);
    scheduleSweep(ctx, sequence[1], now + sweepS + isiS, sweepS);
  } catch {
    // Ignore audio errors in unsupported environments.
  }
}
