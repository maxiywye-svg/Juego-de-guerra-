// ============================================================================
// MODULO 2: MOTOR DE AUDIO TACTICO PROCEDURAL v3.0 (Web Audio API, Low-End Opt)
// Integra y optimiza procedural-audio-pack (disparos 3 capas, impactos por
// superficie, movimiento talon-punta/deslizamiento y viento ambiental por mapa).
// ============================================================================
const SHOT_PROFILES = Object.freeze({
  'M8-Breacher': {
    sub: { type: 'triangle', f0: 125, f1: 28, dur: 0.16, gain: 0.72 },
    crack: { buf: 'crack', hp: 420, filter: 'bandpass', freq: 1100, q: 0.78, atk: 0.0014, dec: 0.135, gain: 0.68, double: true },
    blast: { freq: 3600, end: 620, dur: 0.105, gain: 0.56 },
    tail: { buf: 'white', start: 1450, end: 150, q: 0.62, dur: 0.58, gain: 0.50, echoDelay: 0.095, echoGain: 0.24, echoFreq: 650 },
    rumble: { freq: 390, end: 82, dur: 0.36, gain: 0.54 },
    reverb: 0.50,
    maxDist: 62,
    heavyShell: true
  },
  'SR-90': {
    sub: { type: 'sine', f0: 142, f1: 24, dur: 0.28, gain: 0.74 },
    crack: { buf: 'crack', hp: 1350, filter: 'bandpass', freq: 2450, q: 0.95, atk: 0.0008, dec: 0.135, gain: 0.64, double: false },
    blast: { freq: 4800, end: 760, dur: 0.12, gain: 0.68 },
    tail: { buf: 'pink', start: 1950, end: 165, q: 0.65, dur: 0.66, gain: 0.56, echoDelay: 0.145, echoGain: 0.28, echoFreq: 720 },
    rumble: { freq: 380, end: 72, dur: 0.44, gain: 0.60 },
    reverb: 0.66,
    maxDist: 78,
    heavyShell: false
  },
  'SCAR-H': {
    sub: { type: 'triangle', f0: 138, f1: 32, dur: 0.14, gain: 0.58 },
    crack: { buf: 'crack', hp: 900, filter: 'bandpass', freq: 2000, q: 1.05, atk: 0.001, dec: 0.088, gain: 0.56, double: false },
    blast: { freq: 3800, end: 680, dur: 0.095, gain: 0.48 },
    tail: { buf: 'pink', start: 1580, end: 175, q: 0.72, dur: 0.48, gain: 0.44, echoDelay: 0.088, echoGain: 0.21, echoFreq: 740 },
    rumble: { freq: 340, end: 94, dur: 0.22, gain: 0.42 },
    reverb: 0.40,
    maxDist: 58,
    heavyShell: false
  },
  'MK14-EBR': {
    sub: { type: 'triangle', f0: 148, f1: 30, dur: 0.16, gain: 0.62 },
    crack: { buf: 'crack', hp: 1050, filter: 'bandpass', freq: 2300, q: 1.05, atk: 0.0009, dec: 0.098, gain: 0.60, double: false },
    blast: { freq: 4300, end: 740, dur: 0.10, gain: 0.52 },
    tail: { buf: 'pink', start: 1750, end: 175, q: 0.68, dur: 0.52, gain: 0.46, echoDelay: 0.096, echoGain: 0.23, echoFreq: 780 },
    rumble: { freq: 360, end: 92, dur: 0.26, gain: 0.46 },
    reverb: 0.48,
    maxDist: 66,
    heavyShell: false
  },
  'M249-Valkyrie': {
    sub: { type: 'sawtooth', f0: 136, f1: 34, dur: 0.135, gain: 0.52 },
    crack: { buf: 'crack', hp: 920, filter: 'bandpass', freq: 2100, q: 1.0, atk: 0.001, dec: 0.085, gain: 0.54, double: false },
    blast: { freq: 3900, end: 720, dur: 0.09, gain: 0.46 },
    tail: { buf: 'pink', start: 1620, end: 185, q: 0.72, dur: 0.44, gain: 0.42, echoDelay: 0.084, echoGain: 0.20, echoFreq: 760 },
    rumble: { freq: 330, end: 92, dur: 0.21, gain: 0.44 },
    reverb: 0.38,
    maxDist: 58,
    heavyShell: false
  },
  'K9-Pulse': {
    sub: { type: 'triangle', f0: 212, f1: 54, dur: 0.082, gain: 0.40 },
    crack: { buf: 'crack', hp: 1180, filter: 'bandpass', freq: 2250, q: 1.15, atk: 0.0009, dec: 0.056, gain: 0.46, double: false },
    blast: { freq: 3100, end: 780, dur: 0.062, gain: 0.34 },
    tail: { buf: 'pink', start: 1580, end: 235, q: 0.72, dur: 0.30, gain: 0.32, echoDelay: 0.072, echoGain: 0.14, echoFreq: 860 },
    rumble: null,
    reverb: 0.24,
    maxDist: 50,
    heavyShell: false
  },
  'K-90': {
    sub: { type: 'triangle', f0: 204, f1: 52, dur: 0.086, gain: 0.42 },
    crack: { buf: 'crack', hp: 1120, filter: 'bandpass', freq: 2200, q: 1.12, atk: 0.0009, dec: 0.06, gain: 0.48, double: false },
    blast: { freq: 3200, end: 760, dur: 0.065, gain: 0.36 },
    tail: { buf: 'pink', start: 1560, end: 220, q: 0.72, dur: 0.32, gain: 0.33, echoDelay: 0.074, echoGain: 0.15, echoFreq: 840 },
    rumble: null,
    reverb: 0.25,
    maxDist: 52,
    heavyShell: false
  },
  'VKR-Vector': {
    sub: { type: 'triangle', f0: 236, f1: 62, dur: 0.068, gain: 0.36 },
    crack: { buf: 'crack', hp: 1320, filter: 'bandpass', freq: 2450, q: 1.18, atk: 0.0008, dec: 0.048, gain: 0.42, double: false },
    blast: { freq: 3200, end: 820, dur: 0.055, gain: 0.30 },
    tail: { buf: 'pink', start: 1620, end: 260, q: 0.75, dur: 0.26, gain: 0.28, echoDelay: 0.068, echoGain: 0.12, echoFreq: 900 },
    rumble: null,
    reverb: 0.22,
    maxDist: 48,
    heavyShell: false
  },
  'G18-Tactical': {
    sub: { type: 'sine', f0: 210, f1: 60, dur: 0.08, gain: 0.44 },
    crack: { buf: 'crack', hp: 750, filter: 'bandpass', freq: 1800, q: 1.0, atk: 0.001, dec: 0.055, gain: 0.48, double: false },
    blast: { freq: 3000, end: 760, dur: 0.058, gain: 0.32 },
    tail: { buf: 'pink', start: 1500, end: 210, q: 0.65, dur: 0.32, gain: 0.30, echoDelay: 0.072, echoGain: 0.14, echoFreq: 850 },
    rumble: null,
    reverb: 0.24,
    maxDist: 48,
    heavyShell: false
  },
  'VX-47': {
    sub: { type: 'triangle', f0: 165, f1: 42, dur: 0.11, gain: 0.52 },
    crack: { buf: 'crack', hp: 950, filter: 'bandpass', freq: 2200, q: 1.15, atk: 0.0011, dec: 0.075, gain: 0.56, double: false },
    blast: { freq: 4100, end: 740, dur: 0.088, gain: 0.46 },
    tail: { buf: 'pink', start: 1650, end: 180, q: 0.70, dur: 0.46, gain: 0.42, echoDelay: 0.082, echoGain: 0.20, echoFreq: 780 },
    rumble: { freq: 360, end: 108, dur: 0.17, gain: 0.38 },
    reverb: 0.36,
    maxDist: 56,
    heavyShell: false
  }
});
// Alias for Extreme bots using MK-18 rifle
const MK18_PROFILE = Object.freeze({
  ...SHOT_PROFILES['VX-47'],
  sub: { type: 'triangle', f0: 158, f1: 38, dur: 0.115, gain: 0.55 },
  crack: { ...SHOT_PROFILES['VX-47'].crack, freq: 2320, gain: 0.58 }
});

const WIND_THEME_INTENSITY = Object.freeze({
  desert: 0.26,
  arctic: 0.58,
  dusk: 0.32,
  jungle: 0.40
});

const MIN_GAIN = 0.0001;

function _vary(val, ratio) {
  return val * (1 + (Math.random() * 2 - 1) * ratio);
}

function _randRange(min, max) {
  return min + Math.random() * (max - min);
}

function _safeDisconnect(node) {
  if (!node) return;
  try { node.disconnect(); } catch { /* ignore */ }
}

function _safeStop(src, when) {
  if (!src) return;
  try {
    if (when !== undefined) src.stop(when);
    else src.stop();
  } catch { /* ignore */ }
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.muted = false;
    this.masterVolume = 0.85;

    // Shared procedural buffers (generated ONCE in unlock)
    this.noiseBuf = null;   // white 1.5s
    this.pinkBuf = null;    // Paul Kellet pink 2.0s
    this.brownBuf = null;   // smooth brown 2.0s
    this.rumbleBuf = null;  // brown/pink blast alias (1.0s)
    this.crackBuf = null;   // crisp transient 0.12s
    this._blastBuf = null;  // N-wave muzzle shockwave 0.095s

    this._shotBus = null;
    this._satShaper = null;
    this._shotPresence = null;
    this._reverbSend = null;
    this._reverbConv = null;
    this._reverbFilter = null;
    this._reverbGain = null;
    this._reverbIR = null;

    this._lastBotShotMs = 0;
    this._lastShellMs = 0;
    this._lastImpactMs = 0;
    this._stepSide = 0;
    this._activeSlideStop = null;

    // Ambient map wind engine
    this._windNodes = null;
    this._windRunning = false;
    this._windIntensity = 0.26;
    this._windStopTimer = null;

    this._listenerX = 0;
    this._listenerY = 1.6;
    this._listenerZ = 0;
    this._rightX = 1;
    this._rightZ = 0;
    this._spatialOut = { vol: 1, pan: 0, dist: 0 };
    this._hasStereoPanner = true;
    this._bootPlayed = false;
  }

  _isLowEnd() {
    return Boolean(typeof window !== 'undefined' && window.__VF_LOW_END__);
  }

  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      this._hasStereoPanner = typeof this.ctx.createStereoPanner === 'function';

      // Master graph: sources -> masterGain -> gentle limiter compressor -> destination
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      this.compressor = this.ctx.createDynamicsCompressor();
      const now = this.ctx.currentTime;
      this.compressor.threshold.setValueAtTime(-12, now);
      this.compressor.knee.setValueAtTime(10, now);
      this.compressor.ratio.setValueAtTime(7, now);
      this.compressor.attack.setValueAtTime(0.002, now);
      this.compressor.release.setValueAtTime(0.14, now);

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Shared soft-clipped Gunshot Punch Bus -> Presence EQ (+3.2 dB @ 2.4kHz) -> masterGain
      this._shotBus = this.ctx.createGain();
      this._shotBus.gain.value = 1.04;

      this._satShaper = this.ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i / 127.5) - 1;
        const drive = x >= 0 ? 2.4 : 2.1;
        curve[i] = Math.tanh(x * drive) / Math.tanh(2.4);
      }
      this._satShaper.curve = curve;
      // Cut waveshaper CPU cost in half on low-end mobile devices
      this._satShaper.oversample = this._isLowEnd() ? 'none' : '2x';

      this._shotPresence = this.ctx.createBiquadFilter();
      this._shotPresence.type = 'peaking';
      this._shotPresence.frequency.value = 2400;
      this._shotPresence.Q.value = 0.9;
      this._shotPresence.gain.value = 3.2;

      this._shotBus.connect(this._satShaper);
      this._satShaper.connect(this._shotPresence);
      this._shotPresence.connect(this.masterGain);

      // Synthetic Courtyard Reverb Send (shorter 0.65s IR on low-end, 0.85s standard)
      try {
        const sr = this.ctx.sampleRate;
        const irDur = this._isLowEnd() ? 0.62 : 0.85;
        const irLen = Math.floor(sr * irDur);
        const irBuf = this.ctx.createBuffer(1, irLen, sr);
        const ir = irBuf.getChannelData(0);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          const w = Math.random() * 2 - 1;
          lp = lp * 0.62 + w * 0.38;
          ir[i] = lp * Math.pow(1 - t, 2.8) * 0.40;
        }
        const refls = [[0.028, 0.70], [0.062, 0.50], [0.108, 0.34], [0.165, 0.20]];
        for (let r = 0; r < refls.length; r++) {
          const idx = Math.floor(sr * refls[r][0]);
          const amp = refls[r][1];
          for (let j = 0; j < 24 && idx + j < irLen; j++) {
            ir[idx + j] += (Math.random() * 2 - 1) * amp * (1 - j / 24);
          }
        }
        this._reverbIR = irBuf;
        this._reverbSend = this.ctx.createGain();
        this._reverbSend.gain.value = 1.0;
        this._reverbConv = this.ctx.createConvolver();
        this._reverbConv.buffer = this._reverbIR;
        this._reverbFilter = this.ctx.createBiquadFilter();
        this._reverbFilter.type = 'lowpass';
        this._reverbFilter.frequency.value = 1650;
        this._reverbGain = this.ctx.createGain();
        this._reverbGain.gain.value = 0.32;
        this._reverbSend.connect(this._reverbConv);
        this._reverbConv.connect(this._reverbFilter);
        this._reverbFilter.connect(this._reverbGain);
        this._reverbGain.connect(this.masterGain);
      } catch {
        this._reverbSend = null;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.noiseBuf) {
      const sr = this.ctx.sampleRate || 44100;

      // 1. Shared white noise buffer (1.5s)
      const whiteLen = Math.floor(sr * 1.5);
      const whiteBuf = this.ctx.createBuffer(1, whiteLen, sr);
      const wd = whiteBuf.getChannelData(0);
      for (let i = 0; i < whiteLen; i++) wd[i] = Math.random() * 2 - 1;
      this.noiseBuf = whiteBuf;

      // 2. Shared Paul Kellet 7-stage pink noise buffer (2.0s) — gunshots, steps, slide, wind
      const pinkLen = Math.floor(sr * 2.0);
      const pinkBuf = this.ctx.createBuffer(1, pinkLen, sr);
      const pd = pinkBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      let pMax = 0.001;
      for (let i = 0; i < pinkLen; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        const val = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
        pd[i] = val;
        const a = val < 0 ? -val : val;
        if (a > pMax) pMax = a;
      }
      const pNorm = 0.88 / pMax;
      for (let i = 0; i < pinkLen; i++) pd[i] *= pNorm;
      this.pinkBuf = pinkBuf;

      // 3. Shared smooth brown noise buffer (2.0s) — wind & low-end booms (also backs rumbleBuf)
      const brownLen = Math.floor(sr * 2.0);
      const brownBuf = this.ctx.createBuffer(1, brownLen, sr);
      const rd = brownBuf.getChannelData(0);
      let lastOut = 0;
      let rMax = 0.001;
      for (let i = 0; i < brownLen; i++) {
        const w = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.032 * w) / 1.032;
        rd[i] = lastOut;
        const a = lastOut < 0 ? -lastOut : lastOut;
        if (a > rMax) rMax = a;
      }
      const rNorm = 0.90 / rMax;
      for (let i = 0; i < brownLen; i++) rd[i] *= rNorm;
      this.brownBuf = brownBuf;
      this.rumbleBuf = brownBuf;

      // 4. Crisp crack transient buffer (0.12s) for supersonic snaps
      const crackLen = Math.floor(sr * 0.12);
      const crackBuf = this.ctx.createBuffer(1, crackLen, sr);
      const cd = crackBuf.getChannelData(0);
      for (let i = 0; i < crackLen; i++) {
        const t = i / crackLen;
        const env = Math.pow(1 - t, 3.0);
        const w = Math.random() * 2 - 1;
        const spike = (i < 16 || Math.random() < 0.07) ? 1.38 : 0.76;
        cd[i] = Math.max(-1, Math.min(1, w * env * spike));
      }
      this.crackBuf = crackBuf;

      // 5. Muzzle overpressure N-wave shockwave buffer (0.095s)
      const blastLen = Math.floor(sr * 0.095);
      const blastBuf = this.ctx.createBuffer(1, blastLen, sr);
      const bd = blastBuf.getChannelData(0);
      const nw = Math.max(24, Math.floor(sr * 0.003));
      for (let i = 0; i < blastLen; i++) {
        const t = i / blastLen;
        let sample;
        if (i < nw) {
          sample = 1.0 - (i / nw) * 1.85;
        } else {
          const env = Math.pow(1 - t, 2.4);
          const w = Math.random() * 2 - 1;
          sample = w * env * (Math.random() < 0.11 ? 1.32 : 0.92);
        }
        bd[i] = Math.max(-1, Math.min(1, sample));
      }
      this._blastBuf = blastBuf;
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.015);
    }
  }

  setMasterVolume(v) {
    const clamped = Math.max(0, Math.min(1, Number(v)));
    if (Number.isNaN(clamped)) return;
    this.masterVolume = clamped;
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.015);
    }
  }

  setListener(pos, yaw) {
    if (!pos) return;
    this._listenerX = pos.x;
    this._listenerY = pos.y !== undefined ? pos.y : 1.6;
    this._listenerZ = pos.z;
    this._rightX = Math.cos(yaw);
    this._rightZ = -Math.sin(yaw);
  }

  _spatialParams(sourcePos, maxDist = 55) {
    const out = this._spatialOut;
    if (!sourcePos) {
      out.vol = 1;
      out.pan = 0;
      out.dist = 0;
      return out;
    }
    const dx = sourcePos.x - this._listenerX;
    const dy = (sourcePos.y !== undefined ? sourcePos.y : this._listenerY) - this._listenerY;
    const dz = sourcePos.z - this._listenerZ;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    out.dist = dist;
    if (dist >= maxDist) {
      out.vol = 0;
      out.pan = 0;
      return out;
    }
    const lin = 1 - dist / maxDist;
    out.vol = lin * (0.35 + 0.65 * lin);
    const hDist = Math.sqrt(dx * dx + dz * dz);
    if (hDist < 0.35) {
      out.pan = 0;
    } else {
      const dot = (dx * this._rightX + dz * this._rightZ) / hDist;
      const clamped = dot < -1 ? -1 : (dot > 1 ? 1 : dot);
      const panBlend = hDist < 2.2 ? hDist / 2.2 : 1;
      out.pan = clamped * 0.88 * panBlend;
    }
    return out;
  }

  _connectOut(node, pan) {
    if (this._hasStereoPanner && Math.abs(pan) > 0.015) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan < -1 ? -1 : (pan > 1 ? 1 : pan);
      node.connect(panner);
      panner.connect(this.masterGain);
      return panner;
    }
    node.connect(this.masterGain);
    return null;
  }

  _cleanupOnEnd(src, nodes) {
    src.onended = () => {
      src.onended = null;
      _safeDisconnect(src);
      for (let i = 0; i < nodes.length; i++) _safeDisconnect(nodes[i]);
    };
  }

  _noiseBurst(buf, startTime, dur, filterType, freq, q, gainPeak, pan = 0, freqEnd = 0, attack = 0.002) {
    if (!buf || gainPeak <= 0.0005) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freq), startTime);
    if (freqEnd > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + dur);
    }
    filter.Q.setValueAtTime(q, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(MIN_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(attack, dur * 0.35));
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    const panner = this._connectOut(gain, pan);
    this._cleanupOnEnd(src, panner ? [filter, gain, panner] : [filter, gain]);

    const maxStart = Math.max(0, buf.duration - Math.min(dur, buf.duration) - 0.01);
    const offset = buf === this.crackBuf ? 0 : Math.random() * maxStart;
    src.start(startTime, offset, Math.min(dur + 0.02, buf.duration));
    src.stop(startTime + dur + 0.03);
  }

  _toneAt(startTime, freq, dur, vol, type = 'sine', slideTo = null, pan = 0, attack = 0.003) {
    if (vol <= 0.0005) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), startTime);
    if (slideTo !== null && slideTo > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), startTime + dur);
    }
    gain.gain.setValueAtTime(MIN_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + Math.min(attack, dur * 0.35));
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + dur);

    osc.connect(gain);
    const panner = this._connectOut(gain, pan);
    this._cleanupOnEnd(osc, panner ? [gain, panner] : [gain]);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  _ready(requireUnlock = true) {
    if (this.muted || this.masterVolume <= 0.001) return false;
    if (requireUnlock) this.unlock();
    return Boolean(this.ctx && this.masterGain && this.noiseBuf);
  }

  playTone(freq, dur = 0.1, vol = 0.12, type = 'sine', slideTo = null) {
    if (!this._ready(true)) return;
    this._toneAt(this.ctx.currentTime, freq, dur, vol, type, slideTo, 0, 0.006);
  }

  _connectShot(node, pan, reverbAmt = 0.28, distCutoff = 0) {
    const extra = [];
    let tail = node;
    if (distCutoff > 0 && distCutoff < 14000) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.max(450, distCutoff);
      lp.Q.value = 0.5;
      tail.connect(lp);
      tail = lp;
      extra.push(lp);
    }
    if (this._hasStereoPanner && Math.abs(pan) > 0.015) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan < -1 ? -1 : (pan > 1 ? 1 : pan);
      tail.connect(panner);
      tail = panner;
      extra.push(panner);
    }
    const targetBus = this._shotBus || this.masterGain;
    tail.connect(targetBus);
    if (this._reverbSend && reverbAmt > 0.02) {
      const send = this.ctx.createGain();
      send.gain.value = Math.min(1.0, reverbAmt);
      tail.connect(send);
      send.connect(this._reverbSend);
      extra.push(send);
    }
    return extra;
  }

  _shotNoise(buf, startTime, dur, filterType, freq, q, gainPeak, pan = 0, freqEnd = 0, attack = 0.0008, reverbAmt = 0.28, distCutoff = 0, playbackRate = 1.0) {
    if (!buf || gainPeak <= 0.0005) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (playbackRate !== 1.0) src.playbackRate.setValueAtTime(playbackRate, startTime);

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freq), startTime);
    if (freqEnd > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + dur);
    }
    filter.Q.setValueAtTime(q, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(MIN_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(attack, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    const extra = this._connectShot(gain, pan, reverbAmt, distCutoff);
    extra.push(filter, gain);
    this._cleanupOnEnd(src, extra);

    const fixedStart = (buf === this.crackBuf || buf === this._blastBuf);
    const maxStart = Math.max(0, buf.duration - Math.min(dur, buf.duration) - 0.01);
    const offset = fixedStart ? 0 : Math.random() * maxStart;
    src.start(startTime, offset, Math.min(dur + 0.02, buf.duration));
    src.stop(startTime + dur + 0.03);
  }

  // Double-filtered Highpass -> Bandpass Crack layer (from procedural-audio-pack Gunshots)
  _shotCrackLayer(buf, startTime, spec, volScale, pan, reverbAmt, distCutoff) {
    if (!buf || volScale <= 0.001) return;
    const triggerBurst = (offset, gMult, fMult, dMult) => {
      const t0 = startTime + offset;
      const dur = Math.max(0.025, _vary(spec.dec * dMult, 0.08));
      const atk = Math.max(0.0007, _vary(spec.atk, 0.05));
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(_vary(1.0, 0.07), t0);

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(Math.max(60, _vary(spec.hp, 0.08)), t0);
      hp.Q.setValueAtTime(0.7, t0);

      const bp = this.ctx.createBiquadFilter();
      bp.type = spec.filter || 'bandpass';
      bp.frequency.setValueAtTime(Math.max(120, _vary(spec.freq * fMult, 0.09)), t0);
      bp.Q.setValueAtTime(spec.q, t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(MIN_GAIN, t0);
      gain.gain.linearRampToValueAtTime(Math.max(MIN_GAIN, _vary(spec.gain * gMult * volScale, 0.06)), t0 + atk);
      gain.gain.exponentialRampToValueAtTime(MIN_GAIN, t0 + atk + dur);

      src.connect(hp);
      hp.connect(bp);
      bp.connect(gain);
      const extra = this._connectShot(gain, pan, reverbAmt, distCutoff);
      extra.push(hp, bp, gain);
      this._cleanupOnEnd(src, extra);

      src.start(t0, 0, Math.min(atk + dur + 0.02, buf.duration));
      src.stop(t0 + atk + dur + 0.025);
    };

    triggerBurst(0, 1.0, 1.0, 1.0);
    if (spec.double) {
      triggerBurst(_vary(0.014, 0.12), 0.58, 0.86, 0.85);
    }
  }

  // Swept lowpass tail + delayed echo reflection (from procedural-audio-pack Gunshots)
  _shotTailLayer(buf, startTime, spec, volScale, pan, reverbAmt, distCutoff) {
    if (!buf || volScale <= 0.001) return;
    const triggerTail = (offset, dMult, gMult, fMult, echoPan) => {
      const t0 = startTime + offset;
      const dur = Math.max(0.08, _vary(spec.dur * dMult, 0.08));
      const f0 = Math.max(200, _vary(spec.start * fMult, 0.09));
      const f1 = Math.max(65, _vary(spec.end, 0.09));

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(_vary(1.0, 0.06), t0);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(f0, t0);
      lp.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      lp.Q.setValueAtTime(spec.q, t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(MIN_GAIN, t0);
      gain.gain.linearRampToValueAtTime(Math.max(MIN_GAIN, _vary(spec.gain * gMult * volScale, 0.06)), t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(MIN_GAIN, t0 + dur);

      src.connect(lp);
      lp.connect(gain);
      const extra = this._connectShot(gain, echoPan, reverbAmt, distCutoff);
      extra.push(lp, gain);
      this._cleanupOnEnd(src, extra);

      const maxStart = Math.max(0, buf.duration - Math.min(dur, buf.duration) - 0.01);
      src.start(t0, Math.random() * maxStart, Math.min(dur + 0.02, buf.duration));
      src.stop(t0 + dur + 0.03);
    };

    triggerTail(0.003, 1.0, 1.0, 1.0, pan);
    if (!this._isLowEnd()) {
      const eDelay = Math.max(0.065, _vary(spec.echoDelay, 0.08));
      triggerTail(eDelay, 0.56, spec.echoGain / spec.gain, spec.echoFreq / spec.start, -pan * 0.35);
    }
  }

  _shotPunch(startTime, fStart, fEnd, dur, vol, waveType = 'triangle', pan = 0, reverbAmt = 0.16) {
    if (vol <= 0.0005) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = waveType;
    osc.frequency.setValueAtTime(Math.max(20, fStart), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), startTime + dur * 0.88);
    gain.gain.setValueAtTime(MIN_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.0018);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + dur);
    osc.connect(gain);
    const extra = this._connectShot(gain, pan, reverbAmt, 0);
    extra.push(gain);
    this._cleanupOnEnd(osc, extra);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  _playShellClink(startTime, heavy = false, pan = 0.16) {
    const nowMs = performance.now();
    if (nowMs - this._lastShellMs < 150) return;
    this._lastShellMs = nowMs;
    const j = _vary(1.0, 0.08);
    if (heavy) {
      this._toneAt(startTime, 2600 * j, 0.022, 0.045, 'triangle', 1450, pan, 0.001);
      this._toneAt(startTime + 0.085, 3150 * j, 0.018, 0.03, 'triangle', 1900, pan + 0.04, 0.001);
    } else {
      this._toneAt(startTime, 5150 * j, 0.024, 0.034, 'sine', 4200 * j, pan, 0.001);
      this._toneAt(startTime + 0.072, 6250 * j, 0.018, 0.022, 'sine', 5200 * j, pan + 0.05, 0.001);
    }
  }

  playShot(weaponId = 'VX-47', isBot = false, sourcePos = null) {
    if (this.muted || this.masterVolume <= 0.001) return;
    const nowMs = performance.now();
    if (isBot && nowMs - this._lastBotShotMs < 42) return;
    if (isBot) this._lastBotShotMs = nowMs;
    if (!this._ready(true)) return;

    const profile = weaponId === 'MK-18'
      ? MK18_PROFILE
      : (SHOT_PROFILES[weaponId] || SHOT_PROFILES['VX-47']);

    const sp = sourcePos ? this._spatialParams(sourcePos, profile.maxDist) : { vol: 1, pan: 0, dist: 0 };
    if (sp.vol <= 0.015) return;

    const now = this.ctx.currentTime;
    const dist = sp.dist || 0;
    const v = (isBot ? 0.62 : 1.0) * sp.vol * _vary(1.0, 0.05);
    const pan = sp.pan;
    const j = _vary(1.0, 0.06);
    const dCut = (isBot && dist > 14) ? Math.max(900, 7600 - dist * 115) : 0;
    const rv = Math.min(1.0, profile.reverb + (isBot ? Math.min(0.40, dist * 0.008) : 0));

    // Layer 1: Saturated Sub-Punch (routed into shared _shotBus -> _satShaper -> _shotPresence)
    this._shotPunch(now, profile.sub.f0 * j, profile.sub.f1 * j, _vary(profile.sub.dur, 0.07), profile.sub.gain * v, profile.sub.type, pan, rv * 0.45);

    // Layer 2: Double-filtered Highpass + Bandpass Crack (+ N-wave muzzle shockwave)
    this._shotCrackLayer(this.crackBuf, now, profile.crack, v, pan, rv * 0.85, dCut);
    this._shotNoise(this._blastBuf || this.crackBuf, now, profile.blast.dur, 'lowpass', profile.blast.freq * j, 0.7, profile.blast.gain * v, pan, profile.blast.end, 0.0005, rv, dCut);

    // Layer 3: Swept Lowpass Pink/White Tail + Echo (+ low-end brown rumble for heavy guns)
    const tailBuf = profile.tail.buf === 'white' ? this.noiseBuf : (this.pinkBuf || this.noiseBuf);
    this._shotTailLayer(tailBuf, now, profile.tail, v, pan, rv, dCut);
    if (profile.rumble) {
      this._shotNoise(this.brownBuf || this.rumbleBuf, now, profile.rumble.dur, 'lowpass', profile.rumble.freq * j, 0.85, profile.rumble.gain * v, pan, profile.rumble.end, 0.0015, rv, dCut);
    }

    // Weapon-specific mechanical foley & casing bounce (player only for clarity + perf)
    if (!isBot) {
      if (weaponId === 'M8-Breacher') {
        const pt = now + 0.24;
        this._noiseBurst(this.noiseBuf, pt, 0.065, 'bandpass', 1800, 2.2, 0.17 * v, 0.07, 920, 0.003);
        this._toneAt(pt + 0.01, 410, 0.04, 0.09 * v, 'square', 210, 0.07, 0.002);
        this._noiseBurst(this.noiseBuf, pt + 0.095, 0.06, 'bandpass', 2300, 2.6, 0.19 * v, 0.06, 1280, 0.003);
        this._toneAt(pt + 0.105, 590, 0.035, 0.10 * v, 'triangle', 320, 0.06, 0.002);
        this._playShellClink(now + 0.42, true, 0.18);
      } else if (weaponId === 'SR-90') {
        const bt = now + 0.42;
        this._toneAt(bt, 1980, 0.025, 0.11 * v, 'square', 1100, 0.08, 0.001);
        this._noiseBurst(this.noiseBuf, bt + 0.03, 0.058, 'bandpass', 2600, 2.8, 0.15 * v, 0.08, 1580, 0.003);
        this._noiseBurst(this.noiseBuf, bt + 0.145, 0.058, 'bandpass', 2950, 2.8, 0.16 * v, 0.07, 1850, 0.003);
        this._toneAt(bt + 0.195, 1650, 0.032, 0.12 * v, 'triangle', 740, 0.07, 0.001);
        this._playShellClink(now + 0.62, false, 0.20);
      } else if (weaponId === 'M249-Valkyrie') {
        this._noiseBurst(this.noiseBuf, now + 0.044, 0.034, 'highpass', 2950, 2.8, 0.12 * v, pan + 0.05, 1850, 0.001);
        this._playShellClink(now + 0.31, false, 0.19);
      } else if (weaponId === 'G18-Tactical') {
        this._noiseBurst(this.noiseBuf, now + 0.028, 0.024, 'bandpass', 3850, 3.0, 0.10 * v, pan, 2400, 0.001);
        this._playShellClink(now + 0.30, false, 0.16);
      } else if (weaponId === 'K9-Pulse' || weaponId === 'VKR-Vector') {
        this._noiseBurst(this.noiseBuf, now + 0.03, 0.024, 'highpass', 3600, 2.4, 0.10 * v, pan, 2400, 0.001);
        this._playShellClink(now + 0.29, false, 0.16);
      } else {
        this._noiseBurst(this.noiseBuf, now + 0.052, 0.030, 'bandpass', 3100, 2.8, 0.11 * v, pan, 2000, 0.001);
        this._toneAt(now + 0.055, 1120 * j, 0.020, 0.055 * v, 'square', 680, pan, 0.001);
        this._playShellClink(now + 0.32, false, 0.17);
      }
    }
  }

  // NEW: Surface Bullet Impacts (concrete / metal + ricochet / wood) from procedural-audio-pack
  playImpact(surface = 'concrete', sourcePos = null, opts = {}) {
    if (this.muted || this.masterVolume <= 0.001) return false;
    const nowMs = performance.now();
    if (nowMs - this._lastImpactMs < 55) return false;
    this._lastImpactMs = nowMs;
    if (!this._ready(true)) return false;

    const sp = sourcePos ? this._spatialParams(sourcePos, 44) : { vol: 1, pan: 0, dist: 0 };
    const baseVol = typeof opts.volume === 'number' ? opts.volume : 0.72;
    const v = baseVol * sp.vol * _vary(1.0, 0.06);
    if (v <= 0.02) return false;

    const now = this.ctx.currentTime;
    const pan = sp.pan;

    if (surface === 'metal') {
      // Highpass strike transient
      this._noiseBurst(this.noiseBuf, now, _vary(0.04, 0.08), 'highpass', _vary(2800, 0.1), 1.1, 0.34 * v, pan, 1900, 0.001);
      // Inharmonic metallic partials
      const baseF = _vary(620, 0.08);
      this._toneAt(now, baseF, _vary(0.20, 0.08), 0.16 * v, 'triangle', null, pan, 0.0015);
      this._toneAt(now, baseF * 2.76, _vary(0.15, 0.08), 0.11 * v, 'sine', null, pan, 0.0015);
      this._toneAt(now, baseF * 4.18, _vary(0.11, 0.08), 0.075 * v, 'sine', null, pan, 0.0015);
      // Optional ricochet ping (3400 -> 1850 -> 900Hz)
      if (opts.ricochet !== false) {
        const pt = now + _vary(0.006, 0.1);
        const pd = _vary(0.18, 0.08);
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(_vary(3400, 0.08), pt);
        osc.frequency.exponentialRampToValueAtTime(_vary(1850, 0.08), pt + pd * 0.35);
        osc.frequency.exponentialRampToValueAtTime(_vary(900, 0.08), pt + pd);
        g.gain.setValueAtTime(MIN_GAIN, pt);
        g.gain.linearRampToValueAtTime(0.14 * v, pt + 0.003);
        g.gain.exponentialRampToValueAtTime(MIN_GAIN, pt + pd);
        osc.connect(g);
        const pn = this._connectOut(g, pan);
        this._cleanupOnEnd(osc, pn ? [g, pn] : [g]);
        osc.start(pt);
        osc.stop(pt + pd + 0.02);
      }
      return true;
    }

    if (surface === 'wood') {
      const bodyFreq = _randRange(240, 390);
      this._toneAt(now, bodyFreq, _vary(0.09, 0.08), 0.28 * v, 'triangle', Math.max(85, bodyFreq * 0.48), pan, 0.002);
      this._noiseBurst(this.noiseBuf, now, _vary(0.085, 0.08), 'bandpass', _randRange(260, 420), 3.1, 0.40 * v, pan, 220, 0.002);
      this._noiseBurst(this.noiseBuf, now + _randRange(0.004, 0.012), _vary(0.042, 0.1), 'bandpass', _vary(1800, 0.1), 1.6, 0.22 * v, pan, 1200, 0.0015);
      return true;
    }

    // Concrete / stone default: thump + crack + capped debris bursts
    this._toneAt(now, _vary(155, 0.07), _vary(0.065, 0.08), 0.28 * v, 'sine', _vary(48, 0.07), pan, 0.002);
    this._noiseBurst(this.noiseBuf, now, _vary(0.07, 0.08), 'bandpass', _randRange(900, 1400), 1.3, 0.38 * v, pan, 640, 0.0015);
    const bursts = this._isLowEnd() ? 1 : (2 + Math.floor(Math.random() * 2));
    for (let i = 0; i < bursts; i++) {
      this._noiseBurst(this.noiseBuf, now + _randRange(0.035, 0.095), _randRange(0.018, 0.036), 'highpass', _vary(2500, 0.1), 0.8, _randRange(0.07, 0.13) * v, pan, 1750, 0.002);
    }
    return true;
  }

  playReload(phase = 'full', weaponId = 'VX-47') {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    const heavy = weaponId === 'M8-Breacher' || weaponId === 'SR-90' || weaponId === 'M249-Valkyrie' || weaponId === 'SCAR-H' || weaponId === 'MK14-EBR';
    const pan = 0.06;

    const doMagOut = (t) => {
      this._toneAt(t, heavy ? 520 : 680, 0.035, 0.09, 'square', 300, pan, 0.002);
      this._noiseBurst(this.noiseBuf, t + 0.02, 0.09, 'bandpass', heavy ? 1150 : 1500, 2.0, 0.11, pan, 620, 0.006);
    };
    const doMagIn = (t) => {
      this._toneAt(t, heavy ? 190 : 250, 0.06, 0.14, 'triangle', 85, pan, 0.002);
      this._noiseBurst(this.noiseBuf, t + 0.015, 0.055, 'bandpass', heavy ? 1600 : 2100, 2.4, 0.13, pan, 1200, 0.002);
      this._toneAt(t + 0.04, heavy ? 860 : 1120, 0.028, 0.08, 'square', 620, pan, 0.001);
    };
    const doBolt = (t) => {
      this._noiseBurst(this.noiseBuf, t, 0.07, 'bandpass', heavy ? 1900 : 2500, 2.6, 0.14, pan, 1200, 0.003);
      this._noiseBurst(this.noiseBuf, t + 0.085, 0.065, 'bandpass', heavy ? 2250 : 2850, 2.8, 0.16, pan, 1500, 0.003);
      this._toneAt(t + 0.095, heavy ? 680 : 940, 0.03, 0.08, 'square', 460, pan, 0.001);
    };

    if (phase === 'mag_out') { doMagOut(now); return; }
    if (phase === 'mag_in') { doMagIn(now); return; }
    if (phase === 'bolt') { doBolt(now); return; }

    const scale = (weaponId === 'K9-Pulse' || weaponId === 'G18-Tactical' || weaponId === 'VKR-Vector')
      ? 0.78
      : (weaponId === 'SR-90' || weaponId === 'M249-Valkyrie' ? 1.28 : (weaponId === 'M8-Breacher' ? 1.15 : 1.0));
    doMagOut(now);
    doMagIn(now + 0.42 * scale);
    doBolt(now + 0.84 * scale);
  }

  playHit(isHead = false) {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    if (isHead) {
      this._noiseBurst(this.crackBuf, now, 0.04, 'highpass', 2800, 1.2, 0.18, 0, 1600, 0.001);
      this._toneAt(now, 1920, 0.14, 0.16, 'triangle', 1780, 0, 0.001);
      this._toneAt(now, 2860, 0.11, 0.11, 'sine', 2680, 0, 0.001);
      this._toneAt(now + 0.058, 2240, 0.18, 0.15, 'triangle', 2080, 0, 0.001);
      this._toneAt(now + 0.058, 3360, 0.12, 0.09, 'sine', 3100, 0, 0.001);
    } else {
      this._noiseBurst(this.noiseBuf, now, 0.032, 'bandpass', 2400, 1.8, 0.15, 0, 1100, 0.001);
      this._toneAt(now, 960, 0.05, 0.12, 'triangle', 540, 0, 0.001);
    }
  }

  playKill(isHead = false) {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    this._toneAt(now, 165, 0.16, 0.22, 'sine', 52, 0, 0.003);
    this._toneAt(now, isHead ? 784 : 587, 0.18, 0.11, 'triangle', null, 0, 0.004);
    this._toneAt(now + 0.025, isHead ? 1175 : 880, 0.22, 0.11, 'sine', null, 0, 0.004);
    if (isHead) {
      this._toneAt(now + 0.05, 1568, 0.26, 0.12, 'triangle', 1480, 0, 0.002);
      this._toneAt(now + 0.05, 2349, 0.2, 0.08, 'sine', null, 0, 0.002);
    }
  }

  playHurt() {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    this._noiseBurst(this.rumbleBuf, now, 0.18, 'lowpass', 320, 1.1, 0.3, 0, 95, 0.004);
    this._toneAt(now, 128, 0.16, 0.24, 'sawtooth', 52, 0, 0.004);
    this._toneAt(now, 88, 0.2, 0.22, 'sine', 38, 0, 0.006);
  }

  playPickup(type = 'medkit') {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    if (type === 'ammo') {
      this._noiseBurst(this.noiseBuf, now, 0.04, 'bandpass', 2200, 2.5, 0.15, 0.04, 1400, 0.002);
      this._toneAt(now, 640, 0.04, 0.1, 'square', 380, 0.04, 0.001);
      this._noiseBurst(this.noiseBuf, now + 0.07, 0.045, 'bandpass', 2700, 2.6, 0.16, 0.03, 1800, 0.002);
      this._toneAt(now + 0.075, 920, 0.045, 0.11, 'triangle', 560, 0.03, 0.001);
    } else {
      this._toneAt(now, 587, 0.14, 0.11, 'sine', null, 0, 0.005);
      this._toneAt(now + 0.065, 880, 0.18, 0.12, 'sine', null, 0, 0.005);
      this._toneAt(now + 0.125, 1175, 0.24, 0.1, 'triangle', null, 0, 0.005);
    }
  }

  // UPGRADED: Alternating L/R footstep engine (heel-toe walk & gritty sprint) from procedural-audio-pack
  playStep(isSprint = false, isCrouch = false) {
    if (!this._ready(false)) return;
    const now = this.ctx.currentTime;
    const side = this._stepSide;
    this._stepSide = side === 0 ? 1 : 0;

    const sidePitch = side === 0 ? 0.96 : 1.04;
    const sideGain = side === 0 ? 0.97 : 1.03;
    const pitchScale = sidePitch * _randRange(0.93, 1.07);
    const volJitter = _randRange(0.88, 1.12);
    const pink = this.pinkBuf || this.noiseBuf;
    const base = (isCrouch ? 0.14 : (isSprint ? 0.24 : 0.18)) * sideGain * volJitter;
    const pan = side === 0 ? -0.10 : 0.10;

    if (isSprint) {
      // Heavy sprint triangle thump + lowpass pink impact + white gravel scrape
      this._toneAt(now, 105 * pitchScale, 0.09, base * 0.65, 'triangle', Math.max(30, 45 * pitchScale), pan, 0.004);
      this._noiseBurst(pink, now, 0.075, 'lowpass', _randRange(420, 620) * pitchScale, 0.7, base * 0.56, pan, 260, 0.004);
      this._noiseBurst(this.noiseBuf, now + _randRange(0.006, 0.016), 0.08, 'bandpass', _randRange(1100, 1700) * pitchScale, 1.4, base * 0.44, pan, 820, 0.005);
    } else {
      // Walk / crouch two-stage heel-toe pink noise + soft sine thump
      this._toneAt(now, 75 * pitchScale, 0.085, base * 0.48, 'sine', Math.max(32, 42 * pitchScale), pan, 0.007);
      this._noiseBurst(pink, now, 0.08, 'bandpass', _randRange(550, 850) * pitchScale, 1.1, base * 0.44, pan, 360, 0.008);
      if (!isCrouch || !this._isLowEnd()) {
        this._noiseBurst(pink, now + _randRange(0.030, 0.042), 0.07, 'bandpass', _randRange(600, 880) * pitchScale, 1.3, base * 0.28, pan, 420, 0.009);
      }
    }
  }

  playJump() {
    if (!this._ready(false)) return;
    const now = this.ctx.currentTime;
    this._noiseBurst(this.pinkBuf || this.noiseBuf, now, 0.11, 'bandpass', 1050, 1.2, 0.09, 0, 1700, 0.012);
    this._toneAt(now, 102, 0.09, 0.09, 'sine', 158, 0, 0.005);
  }

  playLand(intensity = 0.5) {
    if (!this._ready(false)) return;
    const k = Math.max(0.18, Math.min(1, intensity));
    const now = this.ctx.currentTime;
    this._noiseBurst(this.pinkBuf || this.noiseBuf, now, 0.11, 'bandpass', 640, 1.0, 0.18 * k, 0, 210, 0.003);
    this._noiseBurst(this.brownBuf || this.rumbleBuf, now, 0.14, 'lowpass', 270, 1.0, 0.20 * k, 0, 82, 0.003);
    this._toneAt(now, 104, 0.11, 0.20 * k, 'sine', 36, 0, 0.003);
  }

  // UPGRADED: Dual-filter friction slide + stopSlide() fade-out (from procedural-audio-pack)
  playSlide(duration = 0.62) {
    this.stopSlide();
    if (!this._ready(false)) return;
    const ctx = this.ctx;
    const dur = Math.max(0.25, Math.min(1.6, Number(duration) || 0.62));
    const now = ctx.currentTime;
    const end = now + dur;
    const pink = this.pinkBuf || this.noiseBuf;

    const master = ctx.createGain();
    master.gain.setValueAtTime(1.0, now);
    master.connect(this.masterGain);

    const src = ctx.createBufferSource();
    src.buffer = pink;
    src.loop = true;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.Q.setValueAtTime(0.7, now);
    hp.frequency.setValueAtTime(700, now);
    hp.frequency.exponentialRampToValueAtTime(260, end);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(1.8, now);
    bp.frequency.setValueAtTime(2200, now);
    bp.frequency.exponentialRampToValueAtTime(650, end);

    const fGain = ctx.createGain();
    const atk = Math.min(0.04, dur * 0.25);
    const fadeStart = Math.max(now + atk + 0.02, end - 0.14);
    fGain.gain.setValueAtTime(MIN_GAIN, now);
    fGain.gain.linearRampToValueAtTime(0.22, now + atk);
    fGain.gain.exponentialRampToValueAtTime(0.09, fadeStart);
    fGain.gain.exponentialRampToValueAtTime(MIN_GAIN, end);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(fGain);
    fGain.connect(master);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    oGain.gain.setValueAtTime(MIN_GAIN, now);
    oGain.gain.linearRampToValueAtTime(0.16, now + 0.012);
    oGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.13);
    osc.connect(oGain);
    oGain.connect(master);

    let stopped = false;
    const cleanup = () => {
      _safeDisconnect(src);
      _safeDisconnect(hp);
      _safeDisconnect(bp);
      _safeDisconnect(fGain);
      _safeDisconnect(osc);
      _safeDisconnect(oGain);
      _safeDisconnect(master);
      if (this._activeSlideStop === stopFn) this._activeSlideStop = null;
    };

    const stopFn = () => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(Math.max(MIN_GAIN, master.gain.value || MIN_GAIN), t);
        master.gain.exponentialRampToValueAtTime(MIN_GAIN, t + 0.055);
      } catch { /* ignore */ }
      _safeStop(src, t + 0.065);
      _safeStop(osc, t + 0.065);
      setTimeout(cleanup, 85);
    };

    src.onended = () => {
      if (!stopped) {
        stopped = true;
        cleanup();
      }
    };

    this._activeSlideStop = stopFn;
    src.start(now, Math.random() * Math.max(0.05, pink.duration - 0.1));
    src.stop(end + 0.02);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  stopSlide() {
    if (this._activeSlideStop) {
      this._activeSlideStop();
    }
  }

  // NEW: Subtle ambient map wind engine (tamed level so footsteps/gunshots stay crisp)
  _applyWindParams(nodes, val, tc = 0.25) {
    if (!nodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    const v = Math.max(0, Math.min(1, val));
    // Realism fix: pack used 0.06..0.55 which masked footsteps; keep subtle at 0.018..0.085
    const masterLevel = v <= 0.001 ? MIN_GAIN : (0.018 + (0.085 - 0.018) * v * v);
    const bpFreq = 180 + (780 - 180) * v;
    const bpQ = 0.75 + (2.4 - 0.75) * v;
    const lfoFreq = 0.12 + (0.34 - 0.12) * v;
    const lfoDepth = 55 + (300 - 55) * v;
    const lpFreq = 110 + (280 - 110) * v;
    const brownLevel = 0.35 + (0.72 - 0.35) * v;
    const pinkLevel = 0.08 + (0.40 - 0.08) * v;

    nodes.outputGain.gain.setTargetAtTime(masterLevel, now, tc);
    nodes.bandpass.frequency.setTargetAtTime(bpFreq, now, tc);
    nodes.bandpass.Q.setTargetAtTime(bpQ, now, tc);
    nodes.lfo.frequency.setTargetAtTime(lfoFreq, now, tc);
    nodes.lfoGain.gain.setTargetAtTime(lfoDepth, now, tc);
    nodes.lowpass.frequency.setTargetAtTime(lpFreq, now, tc);
    nodes.brownGain.gain.setTargetAtTime(brownLevel, now, tc);
    nodes.pinkGain.gain.setTargetAtTime(pinkLevel, now, tc);
  }

  startWind(initialIntensity) {
    if (typeof initialIntensity === 'number') {
      this._windIntensity = Math.max(0, Math.min(1, initialIntensity));
    }
    if (this._windStopTimer) {
      clearTimeout(this._windStopTimer);
      this._windStopTimer = null;
    }
    if (this._windRunning && this._windNodes) {
      this._applyWindParams(this._windNodes, this._windIntensity, 0.25);
      return true;
    }
    if (!this._ready(false)) return false;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const brownSource = ctx.createBufferSource();
    brownSource.buffer = this.brownBuf || this.rumbleBuf;
    brownSource.loop = true;

    const pinkSource = ctx.createBufferSource();
    pinkSource.buffer = this.pinkBuf || this.noiseBuf;
    pinkSource.loop = true;

    const brownGain = ctx.createGain();
    const pinkGain = ctx.createGain();
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.Q.setValueAtTime(0.7, now);

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    const lfoGain = ctx.createGain();

    const outputGain = ctx.createGain();
    outputGain.gain.setValueAtTime(MIN_GAIN, now);

    brownSource.connect(brownGain);
    brownGain.connect(lowpass);
    brownGain.connect(bandpass);
    pinkSource.connect(pinkGain);
    pinkGain.connect(bandpass);
    lfo.connect(lfoGain);
    lfoGain.connect(bandpass.frequency);
    lowpass.connect(outputGain);
    bandpass.connect(outputGain);
    outputGain.connect(this.masterGain);

    this._windNodes = { brownSource, pinkSource, brownGain, pinkGain, lowpass, bandpass, lfo, lfoGain, outputGain };
    this._windRunning = true;
    this._applyWindParams(this._windNodes, this._windIntensity, 0.35);

    brownSource.start(now);
    pinkSource.start(now);
    lfo.start(now);
    return true;
  }

  setWindIntensity(val) {
    this._windIntensity = Math.max(0, Math.min(1, Number(val) || 0));
    if (this._windRunning && this._windNodes) {
      this._applyWindParams(this._windNodes, this._windIntensity, 0.25);
    }
    return this._windIntensity;
  }

  setWindForMap(theme = 'desert') {
    const intensity = WIND_THEME_INTENSITY[theme] !== undefined ? WIND_THEME_INTENSITY[theme] : 0.26;
    return this.startWind(intensity);
  }

  stopWind() {
    if (!this._windRunning || !this._windNodes) {
      this._windRunning = false;
      return;
    }
    const nodes = this._windNodes;
    const ctx = this.ctx;
    this._windNodes = null;
    this._windRunning = false;
    if (ctx) {
      try {
        nodes.outputGain.gain.cancelScheduledValues(ctx.currentTime);
        nodes.outputGain.gain.setTargetAtTime(MIN_GAIN, ctx.currentTime, 0.055);
      } catch { /* ignore */ }
    }
    this._windStopTimer = setTimeout(() => {
      this._windStopTimer = null;
      _safeStop(nodes.brownSource);
      _safeStop(nodes.pinkSource);
      _safeStop(nodes.lfo);
      _safeDisconnect(nodes.brownSource);
      _safeDisconnect(nodes.pinkSource);
      _safeDisconnect(nodes.brownGain);
      _safeDisconnect(nodes.pinkGain);
      _safeDisconnect(nodes.lowpass);
      _safeDisconnect(nodes.bandpass);
      _safeDisconnect(nodes.lfo);
      _safeDisconnect(nodes.lfoGain);
      _safeDisconnect(nodes.outputGain);
    }, 240);
  }

  playWeaponSwitch() {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    this._noiseBurst(this.noiseBuf, now, 0.07, 'bandpass', 1400, 1.4, 0.085, 0.05, 800, 0.006);
    this._toneAt(now + 0.045, 760, 0.032, 0.075, 'square', 460, 0.06, 0.001);
  }

  playGrenadePin() {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    // Crisp metallic safety-pin pull click
    this._toneAt(now, 2250, 0.032, 0.11, 'triangle', 1520, 0.06, 0.001);
    this._noiseBurst(this.noiseBuf, now + 0.012, 0.028, 'highpass', 3400, 2.0, 0.09, 0.06, 2100, 0.001);
  }

  playGrenadeThrow() {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    this._toneAt(now, 2100, 0.035, 0.09, 'triangle', 1450, 0.06, 0.001);
    this._noiseBurst(this.noiseBuf, now + 0.05, 0.19, 'bandpass', 520, 1.1, 0.18, 0.04, 1750, 0.035);
  }

  playGrenadeBounce(vol = 0.5, sourcePos = null) {
    if (!this._ready(false)) return;
    const sp = sourcePos ? this._spatialParams(sourcePos, 45) : { vol: 1, pan: 0 };
    const v = Math.max(0.05, Math.min(1, vol)) * sp.vol;
    if (v <= 0.015) return;
    const now = this.ctx.currentTime;
    const j = _vary(1.0, 0.08);
    this._toneAt(now, 1480 * j, 0.05, 0.14 * v, 'triangle', 920 * j, sp.pan, 0.001);
    this._noiseBurst(this.noiseBuf, now, 0.045, 'bandpass', 1200 * j, 2.2, 0.16 * v, sp.pan, 480, 0.001);
  }

  playExplosion(sourcePos = null) {
    if (!this._ready(true)) return;
    const sp = sourcePos ? this._spatialParams(sourcePos, 68) : { vol: 1, pan: 0 };
    const v = Math.max(0.12, sp.vol);
    const pan = sp.pan;
    const now = this.ctx.currentTime;

    this._toneAt(now, 96, 0.52, 0.52 * v, 'sine', 22, pan, 0.003);
    this._noiseBurst(this.brownBuf || this.rumbleBuf, now, 0.65, 'lowpass', 360, 0.85, 0.58 * v, pan, 65, 0.004);
    this._noiseBurst(this.crackBuf, now, 0.12, 'highpass', 950, 0.7, 0.44 * v, pan, 360, 0.001);
    this._noiseBurst(this.pinkBuf || this.noiseBuf, now, 0.48, 'bandpass', 580, 0.6, 0.38 * v, pan, 140, 0.003);
    for (let i = 0; i < 4; i++) {
      const dt = 0.11 + i * 0.11 + Math.random() * 0.05;
      this._noiseBurst(this.crackBuf, now + dt, 0.055, 'bandpass', 1100 + Math.random() * 1400, 1.8, (0.14 - i * 0.025) * v, pan + (Math.random() - 0.5) * 0.4, 480, 0.002);
    }
    this._noiseBurst(this.brownBuf || this.rumbleBuf, now + 0.2, 0.58, 'lowpass', 280, 0.55, 0.22 * v, pan, 80, 0.06);
  }

  playFrostExplosion(sourcePos = null) {
    this.playExplosion(sourcePos);
    if (!this._ready(true)) return;
    const sp = sourcePos ? this._spatialParams(sourcePos, 68) : { vol: 1, pan: 0 };
    const v = Math.max(0.14, sp.vol);
    const pan = sp.pan;
    const now = this.ctx.currentTime;
    const freqs = [1760, 2349, 3136, 2637, 3951];
    for (let i = 0; i < freqs.length; i++) {
      this._toneAt(now + i * 0.032, freqs[i] * (0.97 + Math.random() * 0.06), 0.28 + Math.random() * 0.14, 0.08 * v, 'sine', freqs[i] * 0.88, pan + (Math.random() - 0.5) * 0.35, 0.002);
    }
    this._noiseBurst(this.crackBuf, now, 0.22, 'highpass', 3200, 1.4, 0.24 * v, pan, 1900, 0.002);
  }

  playSmokeDeploy(sourcePos = null) {
    if (!this._ready(true)) return;
    const sp = sourcePos ? this._spatialParams(sourcePos, 56) : { vol: 1, pan: 0 };
    const v = Math.max(0.12, sp.vol);
    const now = this.ctx.currentTime;
    this._toneAt(now, 320, 0.065, 0.18 * v, 'triangle', 120, sp.pan, 0.002);
    this._noiseBurst(this.pinkBuf || this.noiseBuf, now + 0.03, 1.25, 'bandpass', 1800, 0.75, 0.26 * v, sp.pan, 950, 0.06);
    this._noiseBurst(this.crackBuf, now + 0.04, 0.85, 'highpass', 2600, 0.9, 0.12 * v, sp.pan, 1600, 0.05);
  }

  playMolotovBreak(sourcePos = null) {
    if (!this._ready(true)) return;
    const sp = sourcePos ? this._spatialParams(sourcePos, 62) : { vol: 1, pan: 0 };
    const v = Math.max(0.14, sp.vol);
    const now = this.ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const f = 2100 + Math.random() * 2400;
      const dt = i * 0.022 + Math.random() * 0.015;
      this._toneAt(now + dt, f, 0.08 + Math.random() * 0.06, 0.08 * v, 'triangle', f * 0.72, sp.pan + (Math.random() - 0.5) * 0.3, 0.001);
    }
    this._noiseBurst(this.crackBuf, now, 0.14, 'highpass', 2800, 1.1, 0.32 * v, sp.pan, 1400, 0.001);
    this._noiseBurst(this.brownBuf || this.rumbleBuf, now + 0.02, 0.55, 'lowpass', 520, 0.9, 0.36 * v, sp.pan, 180, 0.04);
    this._noiseBurst(this.pinkBuf || this.noiseBuf, now + 0.03, 0.95, 'bandpass', 720, 0.7, 0.24 * v, sp.pan, 340, 0.05);
  }

  playEmptyClick() {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    this._toneAt(now, 1680, 0.022, 0.095, 'square', 640, 0.04, 0.001);
    this._noiseBurst(this.noiseBuf, now, 0.018, 'highpass', 3200, 2.2, 0.08, 0.04, 1800, 0.001);
  }

  playCountdown(step) {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    if (step === 'GO') {
      this._toneAt(now, 784, 0.11, 0.14, 'triangle', 1046, 0, 0.003);
      this._toneAt(now + 0.08, 1046, 0.18, 0.15, 'sine', 1568, 0, 0.003);
      this._noiseBurst(this.noiseBuf, now, 0.06, 'bandpass', 2100, 3.0, 0.04, 0, 2100, 0.004);
    } else {
      const f = step === 1 ? 880 : (step === 2 ? 740 : 660);
      this._toneAt(now, f, 0.095, 0.13, 'square', null, 0, 0.003);
      this._noiseBurst(this.noiseBuf, now, 0.045, 'bandpass', 1800, 4.0, 0.03, 0, 1800, 0.002);
    }
  }

  playUiClick() {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    this._toneAt(now, 1180, 0.028, 0.07, 'triangle', 620, 0, 0.001);
    this._noiseBurst(this.noiseBuf, now, 0.02, 'highpass', 2800, 2.0, 0.04, 0, 1500, 0.001);
  }

  playBootChime() {
    if (this._bootPlayed || !this._ready(true)) return;
    this._bootPlayed = true;
    const now = this.ctx.currentTime;
    this._toneAt(now, 110, 1.3, 0.1, 'sine', 110, 0, 0.25);
    this._toneAt(now + 0.06, 220, 1.25, 0.08, 'triangle', 220, -0.2, 0.25);
    this._toneAt(now + 0.12, 329.63, 1.15, 0.065, 'sine', 329.63, 0.2, 0.28);
    this._toneAt(now + 0.22, 440, 1.05, 0.065, 'triangle', 440, 0, 0.24);
    this._toneAt(now + 0.34, 659.25, 0.9, 0.055, 'sine', 659.25, 0.1, 0.14);
    this._noiseBurst(this.brownBuf || this.rumbleBuf, now, 0.6, 'lowpass', 260, 0.9, 0.08, 0, 90, 0.18);
  }
}
