import { unlockAudioContext } from './apiClient';

/**
 * Procedural Web Audio Foley & Realistic Railway Soundscape Engine.
 * Zero external audio files required — synthesizes physical mechanical clicks,
 * vault lock bolts, paper card flips, heartbeat pulses, dual-tone express train horns,
 * and speed-reactive steel rail-joint clacks ("clickety-clack") + rolling coach rumble.
 */

let sfxMuted = false;

export const setTactileMuted = (muted) => {
  sfxMuted = Boolean(muted);
};

const getCtx = () => {
  if (sfxMuted || typeof window === 'undefined') return null;
  return unlockAudioContext();
};

export const triggerHaptic = (pattern = 18) => {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported devices
  }
};

export const tactileSfx = {
  /** Crisp physical glass/titanium key tap */
  keyTap(pitchOffset = 0) {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 + pitchOffset * 28, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.045);

      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.048);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch {
      // ignore
    }
  },

  /** Soft dock tab switch tick */
  dockTick() {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.032);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.035);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.038);
    } catch {
      // ignore
    }
  },

  /** Vault precision bolt unlock chord */
  vaultUnlock() {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [440, 554.37, 659.25, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const start = now + idx * 0.045;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.045, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.36);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.38);
      });
    } catch {
      // ignore
    }
  },

  /** Tactile archival paper / Polaroid card flip */
  paperFlip() {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const bufferSize = Math.floor(ctx.sampleRate * 0.085);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.sin((i / bufferSize) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1650, now);
      filter.Q.setValueAtTime(1.4, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
    } catch {
      // ignore
    }
  },

  /** Warm dual-beat heartbeat thump for "Thinking of You" pulse */
  heartbeat() {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [0, 0.19].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + offset;
        osc.frequency.setValueAtTime(i === 0 ? 92 : 78, t);
        osc.frequency.exponentialRampToValueAtTime(36, t + 0.16);
        gain.gain.setValueAtTime(i === 0 ? 0.12 : 0.085, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.18);
      });
    } catch {
      // ignore
    }
  },

  /** Warm luxury express locomotive dual-chime horn */
  trainHorn() {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      triggerHaptic([35, 30, 65]);
      // Classic warm major-sixth / fifth locomotive chord (F4 + A4 + C5)
      [349.23, 440.0, 523.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = i === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq * 0.985, now);
        osc.frequency.linearRampToValueAtTime(freq, now + 0.08);
        osc.frequency.setValueAtTime(freq, now + 0.62);
        osc.frequency.linearRampToValueAtTime(freq * 0.97, now + 0.95);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1150, now);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(i === 0 ? 0.042 : 0.032, now + 0.09);
        gain.gain.setValueAtTime(i === 0 ? 0.038 : 0.028, now + 0.58);
        gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.98);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1.0);
      });
    } catch {
      // ignore
    }
  },

  /** Soft station arrival bell chime */
  stationBell() {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const start = now + idx * 0.14;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.032, start);
        gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.68);
      });
    } catch {
      // ignore
    }
  },
};

/**
 * Continuous speed-reactive railway soundscape controller:
 * Produces warm coach interior brown-noise rumble + realistic "da-dum... da-dum"
 * steel rail-joint clacks timed to actual train movement speed.
 */
export const createRailwayAmbience = () => {
  const ctx = unlockAudioContext();
  if (!ctx) return null;

  let disposed = false;
  let clackAccum = 0;

  // Filtered rolling rumble buffer (2 seconds seamless noise)
  const bufLen = ctx.sampleRate * 2;
  const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < bufLen; i++) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.03 * white) / 1.03;
    ch[i] = lastOut * 2.4;
  }

  const rumbleSrc = ctx.createBufferSource();
  rumbleSrc.buffer = noiseBuf;
  rumbleSrc.loop = true;

  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.frequency.setValueAtTime(140, ctx.currentTime);

  const rumbleGain = ctx.createGain();
  rumbleGain.gain.setValueAtTime(0.025, ctx.currentTime);

  rumbleSrc.connect(rumbleFilter);
  rumbleFilter.connect(rumbleGain);
  rumbleGain.connect(ctx.destination);
  rumbleSrc.start();

  const triggerSingleClack = (time, strength) => {
    if (disposed) return;
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(145, time);
      osc.frequency.exponentialRampToValueAtTime(52, time + 0.045);
      g.gain.setValueAtTime(0.032 * strength, time);
      g.gain.exponentialRampToValueAtTime(0.0005, time + 0.05);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(time);
      osc.stop(time + 0.055);
    } catch {
      // ignore
    }
  };

  return {
    /** Call each frame with normalized speed [0..1] and delta seconds */
    update(speedNorm, dt) {
      if (disposed) return;
      const clamped = Math.max(0, Math.min(1, speedNorm));
      const now = ctx.currentTime;
      rumbleGain.gain.setTargetAtTime(0.014 + clamped * 0.055, now, 0.08);
      rumbleFilter.frequency.setTargetAtTime(110 + clamped * 240, now, 0.08);

      if (clamped > 0.06) {
        // Accumulate virtual meters for rail-joint cadence
        clackAccum += dt * (0.55 + clamped * 2.2);
        if (clackAccum >= 1) {
          clackAccum = 0;
          const strength = 0.45 + clamped * 0.55;
          // Double bogie clack: "da-dum"
          triggerSingleClack(now, strength);
          triggerSingleClack(now + Math.max(0.075, 0.16 - clamped * 0.07), strength * 0.82);
        }
      }
    },
    stop() {
      disposed = true;
      try {
        rumbleSrc.stop();
        rumbleSrc.disconnect();
        rumbleGain.disconnect();
      } catch {
        // ignore
      }
    },
  };
};
