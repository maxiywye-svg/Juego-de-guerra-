// ============================================================================
// MODULO 2: MOTOR DE AUDIO TACTICO PROCEDURAL v2.0 (Web Audio API, Zero-GC)
// ============================================================================
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.muted = false;
    this.masterVolume = 0.85;

    this.noiseBuf = null;
    this.rumbleBuf = null;
    this.crackBuf = null;
    this._blastBuf = null;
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
    this._listenerX = 0;
    this._listenerY = 1.6;
    this._listenerZ = 0;
    this._rightX = 1;
    this._rightZ = 0;
    this._spatialOut = { vol: 1, pan: 0, dist: 0 };
    this._hasStereoPanner = true;
    this._bootPlayed = false;
  }

  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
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

      // Soft-clipped Gunshot Punch Bus -> Presence EQ (+3.5 dB @ 2.4kHz) -> masterGain
      this._shotBus = this.ctx.createGain();
      this._shotBus.gain.value = 1.05;

      this._satShaper = this.ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i / 127.5) - 1;
        // Warm asymmetric soft-clip adds realistic powder crack harmonics
        const drive = x >= 0 ? 2.6 : 2.2;
        curve[i] = Math.tanh(x * drive) / Math.tanh(2.6);
      }
      this._satShaper.curve = curve;
      this._satShaper.oversample = '2x';

      this._shotPresence = this.ctx.createBiquadFilter();
      this._shotPresence.type = 'peaking';
      this._shotPresence.frequency.value = 2400;
      this._shotPresence.Q.value = 0.9;
      this._shotPresence.gain.value = 3.5;

      this._shotBus.connect(this._satShaper);
      this._satShaper.connect(this._shotPresence);
      this._shotPresence.connect(this.masterGain);

      // Synthetic Desert Courtyard Reverb Send (0.85s IR, early sandstone reflections + canyon tail)
      try {
        const sr = this.ctx.sampleRate;
        const irLen = Math.floor(sr * 0.85);
        const irBuf = this.ctx.createBuffer(1, irLen, sr);
        const ir = irBuf.getChannelData(0);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          const w = (Math.random() * 2 - 1);
          lp = lp * 0.62 + w * 0.38;
          ir[i] = lp * Math.pow(1 - t, 2.8) * 0.42;
        }
        // Distinct desert courtyard slapback reflections
        const refls = [[0.028, 0.72], [0.062, 0.52], [0.108, 0.36], [0.165, 0.22]];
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
        this._reverbGain.gain.value = 0.34;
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
      const sr = this.ctx.sampleRate;

      // White noise buffer (0.6s)
      const whiteLen = Math.floor(sr * 0.6);
      const whiteBuf = this.ctx.createBuffer(1, whiteLen, sr);
      const wd = whiteBuf.getChannelData(0);
      for (let i = 0; i < whiteLen; i++) wd[i] = Math.random() * 2 - 1;
      this.noiseBuf = whiteBuf;

      // Pink/brown rumble noise buffer (0.6s) for low-end blasts & booms
      const rumbleLen = Math.floor(sr * 0.6);
      const rumbleBuf = this.ctx.createBuffer(1, rumbleLen, sr);
      const rd = rumbleBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, brown = 0, maxAmp = 0.001;
      for (let i = 0; i < rumbleLen; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.055;
        b1 = 0.985 * b1 + w * 0.085;
        b2 = 0.950 * b2 + w * 0.145;
        brown = (brown + 0.045 * w) / 1.045;
        const val = (b0 + b1 + b2) * 0.45 + brown * 1.6;
        rd[i] = val;
        const a = val < 0 ? -val : val;
        if (a > maxAmp) maxAmp = a;
      }
      const norm = 0.92 / maxAmp;
      for (let i = 0; i < rumbleLen; i++) rd[i] *= norm;
      this.rumbleBuf = rumbleBuf;

      // Crisp crack transient buffer (0.12s) for rifle/sniper snaps
      const crackLen = Math.floor(sr * 0.12);
      const crackBuf = this.ctx.createBuffer(1, crackLen, sr);
      const cd = crackBuf.getChannelData(0);
      for (let i = 0; i < crackLen; i++) {
        const t = i / crackLen;
        const env = Math.pow(1 - t, 3.2);
        const w = Math.random() * 2 - 1;
        const spike = (i < 16 || Math.random() < 0.07) ? 1.4 : 0.72;
        cd[i] = Math.max(-1, Math.min(1, w * env * spike));
      }
      this.crackBuf = crackBuf;

      // Muzzle overpressure N-wave shockwave buffer (0.095s)
      const blastLen = Math.floor(sr * 0.095);
      const blastBuf = this.ctx.createBuffer(1, blastLen, sr);
      const bd = blastBuf.getChannelData(0);
      const nw = Math.max(24, Math.floor(sr * 0.003));
      for (let i = 0; i < blastLen; i++) {
        const t = i / blastLen;
        let sample;
        if (i < nw) {
          // Sharp acoustic N-wave initial shock spike (+1 -> -0.85)
          sample = 1.0 - (i / nw) * 1.85;
        } else {
          const env = Math.pow(1 - t, 2.4);
          const w = Math.random() * 2 - 1;
          sample = w * env * (Math.random() < 0.11 ? 1.35 : 0.92);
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
    // Three.js YXZ FPS camera facing -Z at yaw=0 => right vector = (cos(yaw), 0, -sin(yaw))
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
      // Reduce extreme panning when very close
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
    } else {
      node.connect(this.masterGain);
    }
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
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(attack, dur * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    this._connectOut(gain, pan);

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
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + Math.min(attack, dur * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(gain);
    this._connectOut(gain, pan);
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
    let tail = node;
    if (distCutoff > 0 && distCutoff < 14000) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.max(450, distCutoff);
      lp.Q.value = 0.5;
      tail.connect(lp);
      tail = lp;
    }
    if (this._hasStereoPanner && Math.abs(pan) > 0.015) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan < -1 ? -1 : (pan > 1 ? 1 : pan);
      tail.connect(panner);
      tail = panner;
    }
    const targetBus = this._shotBus || this.masterGain;
    tail.connect(targetBus);
    if (this._reverbSend && reverbAmt > 0.02) {
      const send = this.ctx.createGain();
      send.gain.value = Math.min(1.0, reverbAmt);
      tail.connect(send);
      send.connect(this._reverbSend);
    }
  }

  _shotNoise(buf, startTime, dur, filterType, freq, q, gainPeak, pan = 0, freqEnd = 0, attack = 0.0008, reverbAmt = 0.28, distCutoff = 0) {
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
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(attack, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    this._connectShot(gain, pan, reverbAmt, distCutoff);

    const fixedStart = (buf === this.crackBuf || buf === this._blastBuf);
    const maxStart = Math.max(0, buf.duration - Math.min(dur, buf.duration) - 0.01);
    const offset = fixedStart ? 0 : Math.random() * maxStart;
    src.start(startTime, offset, Math.min(dur + 0.02, buf.duration));
    src.stop(startTime + dur + 0.03);
  }

  _shotPunch(startTime, fStart, fEnd, dur, vol, waveType = 'triangle', pan = 0, reverbAmt = 0.16) {
    if (vol <= 0.0005) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = waveType;
    osc.frequency.setValueAtTime(Math.max(20, fStart), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), startTime + dur);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.0012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(gain);
    this._connectShot(gain, pan, reverbAmt, 0);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  _playShellClink(startTime, heavy = false, pan = 0.16) {
    const nowMs = performance.now();
    if (nowMs - this._lastShellMs < 150) return;
    this._lastShellMs = nowMs;
    const j = 0.92 + Math.random() * 0.16;
    if (heavy) {
      // Hollow 12ga hull bounce on sandstone
      this._toneAt(startTime, 2600 * j, 0.022, 0.045, 'triangle', 1450, pan, 0.001);
      this._toneAt(startTime + 0.085, 3150 * j, 0.018, 0.03, 'triangle', 1900, pan + 0.04, 0.001);
    } else {
      // Crisp metallic brass casing double ping
      this._toneAt(startTime, 5150 * j, 0.024, 0.036, 'sine', 4200 * j, pan, 0.001);
      this._toneAt(startTime + 0.072, 6250 * j, 0.018, 0.024, 'sine', 5200 * j, pan + 0.05, 0.001);
    }
  }

  playShot(weaponId = 'VX-47', isBot = false, sourcePos = null) {
    if (this.muted || this.masterVolume <= 0.001) return;
    const nowMs = performance.now();
    if (isBot && nowMs - this._lastBotShotMs < 42) return;
    if (isBot) this._lastBotShotMs = nowMs;
    if (!this._ready(true)) return;

    const maxD = weaponId === 'SR-90' ? 78 : 56;
    const sp = sourcePos ? this._spatialParams(sourcePos, maxD) : { vol: 1, pan: 0, dist: 0 };
    if (sp.vol <= 0.015) return;

    const now = this.ctx.currentTime;
    const dist = sp.dist || 0;
    const v = (isBot ? 0.62 : 1.0) * sp.vol;
    const pan = sp.pan;
    const j = 0.95 + Math.random() * 0.10;
    const dCut = (isBot && dist > 14) ? Math.max(900, 7600 - dist * 115) : 0;
    const dRev = isBot ? Math.min(0.42, dist * 0.008) : 0;
    const blast = this._blastBuf || this.crackBuf;

    if (weaponId === 'M8-Breacher') {
      // Heavy 12-gauge cannon boom + wide debris blast + pump rack + hull bounce
      const rv = Math.min(0.95, 0.48 + dRev);
      this._shotNoise(blast, now, 0.105, 'lowpass', 3600 * j, 0.7, 0.66 * v, pan, 650, 0.0005, rv, dCut);
      this._shotNoise(this.crackBuf, now, 0.11, 'highpass', 1100 * j, 0.7, 0.42 * v, pan, 480, 0.0006, rv * 0.85, dCut);
      this._shotNoise(this.noiseBuf, now, 0.28, 'bandpass', 580 * j, 0.58, 0.54 * v, pan, 200, 0.001, rv, dCut);
      this._shotNoise(this.rumbleBuf, now, 0.34, 'lowpass', 410 * j, 0.85, 0.68 * v, pan, 85, 0.0015, rv, dCut);
      this._shotPunch(now, 128 * j, 28, 0.24, 0.56 * v, 'triangle', pan, 0.28);
      if (!isBot) {
        const pt = now + 0.24;
        this._noiseBurst(this.noiseBuf, pt, 0.065, 'bandpass', 1800, 2.2, 0.18 * v, 0.07, 920, 0.003);
        this._toneAt(pt + 0.01, 410, 0.04, 0.10 * v, 'square', 210, 0.07, 0.002);
        this._noiseBurst(this.noiseBuf, pt + 0.095, 0.06, 'bandpass', 2300, 2.6, 0.20 * v, 0.06, 1280, 0.003);
        this._toneAt(pt + 0.105, 590, 0.035, 0.11 * v, 'triangle', 320, 0.06, 0.002);
        this._playShellClink(now + 0.42, true, 0.18);
      }
      return;
    }

    if (weaponId === 'K9-Pulse') {
      // Tight high-RPM tactical PDW bark + crisp bolt snap
      const rv = Math.min(0.85, 0.22 + dRev);
      this._shotNoise(blast, now, 0.065, 'bandpass', 2100 * j, 0.72, 0.46 * v, pan, 720, 0.0005, rv, dCut);
      this._shotNoise(this.crackBuf, now, 0.06, 'highpass', 1750 * j, 0.75, 0.34 * v, pan, 850, 0.0006, rv * 0.8, dCut);
      this._shotNoise(this.noiseBuf, now, 0.095, 'bandpass', 1350 * j, 1.05, 0.36 * v, pan, 560, 0.001, rv, dCut);
      this._shotPunch(now, 215 * j, 52, 0.085, 0.34 * v, 'triangle', pan, 0.14);
      this._noiseBurst(this.noiseBuf, now + 0.032, 0.028, 'highpass', 3600, 2.4, 0.11 * v, pan, 2400, 0.001);
      if (!isBot) this._playShellClink(now + 0.30, false, 0.16);
      return;
    }

    if (weaponId === 'SR-90') {
      // Thunderous .338 Lapua whip-crack + chest shockwave + desert canyon reverb + 4-step bolt cycle
      const rv = Math.min(1.0, 0.65 + dRev);
      this._shotNoise(blast, now, 0.12, 'lowpass', 4800 * j, 0.65, 0.74 * v, pan, 780, 0.0004, rv, dCut);
      this._shotNoise(this.crackBuf, now, 0.14, 'highpass', 1400 * j, 0.7, 0.56 * v, pan, 580, 0.0005, rv, dCut);
      this._shotNoise(this.noiseBuf, now, 0.28, 'bandpass', 820 * j, 0.55, 0.54 * v, pan, 210, 0.0012, rv, dCut);
      this._shotNoise(this.rumbleBuf, now, 0.44, 'lowpass', 390 * j, 0.85, 0.66 * v, pan, 72, 0.002, rv, dCut);
      this._shotPunch(now, 142 * j, 24, 0.32, 0.62 * v, 'sine', pan, 0.42);
      // Secondary canyon slapback
      this._shotNoise(this.rumbleBuf, now + 0.19, 0.40, 'bandpass', 460, 0.65, 0.18 * v, -pan * 0.4, 150, 0.03, 0.6, dCut);
      if (!isBot) {
        const bt = now + 0.42;
        this._toneAt(bt, 1980, 0.025, 0.12 * v, 'square', 1100, 0.08, 0.001);
        this._noiseBurst(this.noiseBuf, bt + 0.03, 0.058, 'bandpass', 2600, 2.8, 0.16 * v, 0.08, 1580, 0.003);
        this._noiseBurst(this.noiseBuf, bt + 0.145, 0.058, 'bandpass', 2950, 2.8, 0.17 * v, 0.07, 1850, 0.003);
        this._toneAt(bt + 0.195, 1650, 0.032, 0.13 * v, 'triangle', 740, 0.07, 0.001);
        this._playShellClink(now + 0.62, false, 0.2);
      }
      return;
    }

    if (weaponId === 'M249-Valkyrie') {
      // Heavy belt-fed 5.56 LMG chug + metallic link rattle
      const rv = Math.min(0.95, 0.36 + dRev);
      this._shotNoise(blast, now, 0.09, 'lowpass', 3900 * j, 0.72, 0.54 * v, pan, 720, 0.0005, rv, dCut);
      this._shotNoise(this.crackBuf, now, 0.095, 'highpass', 1320 * j, 0.7, 0.42 * v, pan, 590, 0.0006, rv * 0.85, dCut);
      this._shotNoise(this.noiseBuf, now, 0.175, 'bandpass', 740 * j, 0.7, 0.48 * v, pan, 270, 0.001, rv, dCut);
      this._shotNoise(this.rumbleBuf, now, 0.21, 'lowpass', 330 * j, 0.9, 0.50 * v, pan, 92, 0.0015, rv, dCut);
      this._shotPunch(now, 136 * j, 34, 0.16, 0.46 * v, 'sawtooth', pan, 0.22);
      this._noiseBurst(this.noiseBuf, now + 0.044, 0.036, 'highpass', 2950, 2.8, 0.13 * v, pan + 0.05, 1850, 0.001);
      if (!isBot) this._playShellClink(now + 0.31, false, 0.19);
      return;
    }

    if (weaponId === 'MK14-EBR') {
      // Authoritative 7.62 DMR whip-crack + punchy recoil thump
      const rv = Math.min(0.95, 0.46 + dRev);
      this._shotNoise(blast, now, 0.10, 'lowpass', 4300 * j, 0.7, 0.60 * v, pan, 760, 0.0005, rv, dCut);
      this._shotNoise(this.crackBuf, now, 0.11, 'highpass', 1520 * j, 0.75, 0.48 * v, pan, 640, 0.0005, rv * 0.9, dCut);
      this._shotNoise(this.noiseBuf, now, 0.21, 'bandpass', 880 * j, 0.62, 0.48 * v, pan, 260, 0.001, rv, dCut);
      this._shotNoise(this.rumbleBuf, now, 0.26, 'lowpass', 360 * j, 0.85, 0.52 * v, pan, 96, 0.0015, rv, dCut);
      this._shotPunch(now, 148 * j, 30, 0.20, 0.50 * v, 'triangle', pan, 0.28);
      if (!isBot) this._playShellClink(now + 0.34, false, 0.17);
      return;
    }

    if (weaponId === 'VKR-Vector') {
      // Super-fast crisp .45 ACP mechanical SMG bark
      const rv = Math.min(0.82, 0.20 + dRev);
      this._shotNoise(blast, now, 0.055, 'bandpass', 2250 * j, 0.78, 0.42 * v, pan, 780, 0.0005, rv, dCut);
      this._shotNoise(this.crackBuf, now, 0.048, 'highpass', 2000 * j, 0.8, 0.30 * v, pan, 980, 0.0006, rv * 0.75, dCut);
      this._shotNoise(this.noiseBuf, now, 0.075, 'bandpass', 1550 * j, 1.1, 0.32 * v, pan, 680, 0.001, rv, dCut);
      this._shotPunch(now, 240 * j, 62, 0.068, 0.30 * v, 'triangle', pan, 0.12);
      if (!isBot) this._playShellClink(now + 0.28, false, 0.15);
      return;
    }

    if (weaponId === 'G18-Tactical') {
      // Snappy 9mm auto-pistol pop + crisp slide slap
      const rv = Math.min(0.82, 0.22 + dRev);
      this._shotNoise(blast, now, 0.058, 'bandpass', 2150 * j, 0.8, 0.44 * v, pan, 720, 0.0005, rv, dCut);
      this._shotNoise(this.crackBuf, now, 0.055, 'highpass', 1880 * j, 0.85, 0.32 * v, pan, 860, 0.0006, rv * 0.8, dCut);
      this._shotNoise(this.noiseBuf, now, 0.088, 'bandpass', 1420 * j, 0.95, 0.32 * v, pan, 580, 0.001, rv, dCut);
      this._shotPunch(now, 265 * j, 70, 0.072, 0.32 * v, 'triangle', pan, 0.14);
      this._noiseBurst(this.noiseBuf, now + 0.028, 0.024, 'bandpass', 3850, 3.0, 0.11 * v, pan, 2400, 0.001);
      if (!isBot) this._playShellClink(now + 0.30, false, 0.16);
      return;
    }

    if (weaponId === 'SCAR-H') {
      // Deep 7.62 battle rifle boom + authoritative bolt thud
      const rv = Math.min(0.95, 0.38 + dRev);
      this._shotNoise(blast, now, 0.095, 'lowpass', 3800 * j, 0.72, 0.56 * v, pan, 680, 0.0005, rv, dCut);
      this._shotNoise(this.crackBuf, now, 0.095, 'highpass', 1400 * j, 0.74, 0.44 * v, pan, 610, 0.0006, rv * 0.9, dCut);
      this._shotNoise(this.noiseBuf, now, 0.185, 'bandpass', 790 * j, 0.72, 0.48 * v, pan, 280, 0.001, rv, dCut);
      this._shotNoise(this.rumbleBuf, now, 0.22, 'lowpass', 340 * j, 0.9, 0.48 * v, pan, 95, 0.0015, rv, dCut);
      this._shotPunch(now, 138 * j, 32, 0.17, 0.46 * v, 'triangle', pan, 0.24);
      this._noiseBurst(this.noiseBuf, now + 0.058, 0.036, 'bandpass', 2700, 2.8, 0.13 * v, pan, 1750, 0.001);
      if (!isBot) this._playShellClink(now + 0.33, false, 0.18);
      return;
    }

    // Default: VX-47 assault rifle — crisp supersonic crack + thick mid punch + desert reverb + bolt + brass
    const rv = Math.min(0.92, 0.34 + dRev);
    this._shotNoise(blast, now, 0.088, 'lowpass', 4100 * j, 0.72, 0.54 * v, pan, 740, 0.0005, rv, dCut);
    this._shotNoise(this.crackBuf, now, 0.085, 'highpass', 1580 * j, 0.75, 0.42 * v, pan, 700, 0.0006, rv * 0.85, dCut);
    this._shotNoise(this.noiseBuf, now, 0.16, 'bandpass', 880 * j, 0.78, 0.46 * v, pan, 340, 0.001, rv, dCut);
    this._shotNoise(this.rumbleBuf, now, 0.17, 'lowpass', 360 * j, 0.88, 0.44 * v, pan, 110, 0.0015, rv, dCut);
    this._shotPunch(now, 158 * j, 36, 0.13, 0.42 * v, 'triangle', pan, 0.22);
    this._noiseBurst(this.noiseBuf, now + 0.052, 0.032, 'bandpass', 3200, 3.0, 0.12 * v, pan, 2100, 0.001);
    this._toneAt(now + 0.055, 1120 * j, 0.022, 0.065 * v, 'square', 680, pan, 0.001);
    if (!isBot) this._playShellClink(now + 0.32, false, 0.17);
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

    // 'full' sequence scaled slightly by weapon feel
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
      // Juicy double metallic helmet ping
      this._noiseBurst(this.crackBuf, now, 0.04, 'highpass', 2800, 1.2, 0.18, 0, 1600, 0.001);
      this._toneAt(now, 1920, 0.14, 0.16, 'triangle', 1780, 0, 0.001);
      this._toneAt(now, 2860, 0.11, 0.11, 'sine', 2680, 0, 0.001);
      // Second resonant ring ping
      this._toneAt(now + 0.058, 2240, 0.18, 0.15, 'triangle', 2080, 0, 0.001);
      this._toneAt(now + 0.058, 3360, 0.12, 0.09, 'sine', 3100, 0, 0.001);
    } else {
      // Crisp tactical body-hit tick
      this._noiseBurst(this.noiseBuf, now, 0.032, 'bandpass', 2400, 1.8, 0.15, 0, 1100, 0.001);
      this._toneAt(now, 960, 0.05, 0.12, 'triangle', 540, 0, 0.001);
    }
  }

  playKill(isHead = false) {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    // Deep satisfying confirmation thud
    this._toneAt(now, 165, 0.16, 0.22, 'sine', 52, 0, 0.003);
    // Confirmation harmonic chord layered with crisp ping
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
    // Muffled impact thump + brief low-pass pulse
    this._noiseBurst(this.rumbleBuf, now, 0.18, 'lowpass', 320, 1.1, 0.3, 0, 95, 0.004);
    this._toneAt(now, 128, 0.16, 0.24, 'sawtooth', 52, 0, 0.004);
    this._toneAt(now, 88, 0.2, 0.22, 'sine', 38, 0, 0.006);
  }

  playPickup(type = 'medkit') {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    if (type === 'ammo') {
      // Mechanical ammo clack + magazine latch
      this._noiseBurst(this.noiseBuf, now, 0.04, 'bandpass', 2200, 2.5, 0.15, 0.04, 1400, 0.002);
      this._toneAt(now, 640, 0.04, 0.1, 'square', 380, 0.04, 0.001);
      this._noiseBurst(this.noiseBuf, now + 0.07, 0.045, 'bandpass', 2700, 2.6, 0.16, 0.03, 1800, 0.002);
      this._toneAt(now + 0.075, 920, 0.045, 0.11, 'triangle', 560, 0.03, 0.001);
    } else {
      // Crisp medkit chime
      this._toneAt(now, 587, 0.14, 0.11, 'sine', null, 0, 0.005);
      this._toneAt(now + 0.065, 880, 0.18, 0.12, 'sine', null, 0, 0.005);
      this._toneAt(now + 0.125, 1175, 0.24, 0.1, 'triangle', null, 0, 0.005);
    }
  }

  playStep(isSprint = false, isCrouch = false) {
    if (!this._ready(false)) return;
    const now = this.ctx.currentTime;
    const vol = isCrouch ? 0.032 : (isSprint ? 0.095 : 0.058);
    const freq = (isCrouch ? 380 : (isSprint ? 560 : 460)) * (0.9 + Math.random() * 0.22);
    this._noiseBurst(this.noiseBuf, now, isSprint ? 0.075 : 0.06, 'bandpass', freq, 1.3, vol, 0, 190, 0.004);
    this._toneAt(now, isSprint ? 92 : 76, 0.05, vol * 0.75, 'sine', 40, 0, 0.004);
  }

  playJump() {
    if (!this._ready(false)) return;
    const now = this.ctx.currentTime;
    // Fabric/gear rustle + light push-off thud
    this._noiseBurst(this.noiseBuf, now, 0.11, 'bandpass', 1100, 1.2, 0.08, 0, 1750, 0.012);
    this._toneAt(now, 105, 0.09, 0.085, 'sine', 155, 0, 0.005);
  }

  playLand(intensity = 0.5) {
    if (!this._ready(false)) return;
    const k = Math.max(0.15, Math.min(1, intensity));
    const now = this.ctx.currentTime;
    this._noiseBurst(this.noiseBuf, now, 0.12, 'bandpass', 620, 1.0, 0.16 * k, 0, 180, 0.003);
    this._noiseBurst(this.rumbleBuf, now, 0.14, 'lowpass', 260, 1.0, 0.18 * k, 0, 85, 0.003);
    this._toneAt(now, 96, 0.12, 0.18 * k, 'sine', 34, 0, 0.003);
  }

  playSlide() {
    if (!this._ready(false)) return;
    const now = this.ctx.currentTime;
    // Gravel/concrete tactical slide skid
    this._noiseBurst(this.noiseBuf, now, 0.34, 'bandpass', 1650, 0.9, 0.16, 0, 520, 0.02);
    this._noiseBurst(this.rumbleBuf, now, 0.28, 'lowpass', 340, 0.8, 0.11, 0, 120, 0.02);
  }

  playWeaponSwitch() {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    this._noiseBurst(this.noiseBuf, now, 0.07, 'bandpass', 1400, 1.4, 0.085, 0.05, 800, 0.006);
    this._toneAt(now + 0.045, 760, 0.032, 0.075, 'square', 460, 0.06, 0.001);
  }

  playGrenadeThrow() {
    if (!this._ready(true)) return;
    const now = this.ctx.currentTime;
    // Pin click + crisp air whoosh
    this._toneAt(now, 2100, 0.035, 0.09, 'triangle', 1450, 0.06, 0.001);
    this._noiseBurst(this.noiseBuf, now + 0.05, 0.19, 'bandpass', 520, 1.1, 0.18, 0.04, 1750, 0.035);
  }

  playGrenadeBounce(vol = 0.5, sourcePos = null) {
    if (!this._ready(false)) return;
    const sp = sourcePos ? this._spatialParams(sourcePos, 45) : { vol: 1, pan: 0 };
    const v = Math.max(0.05, Math.min(1, vol)) * sp.vol;
    if (v <= 0.015) return;
    const now = this.ctx.currentTime;
    const j = 0.92 + Math.random() * 0.16;
    this._toneAt(now, 1480 * j, 0.05, 0.14 * v, 'triangle', 920 * j, sp.pan, 0.001);
    this._noiseBurst(this.noiseBuf, now, 0.045, 'bandpass', 1200 * j, 2.2, 0.16 * v, sp.pan, 480, 0.001);
  }

  playExplosion(sourcePos = null) {
    if (!this._ready(true)) return;
    // Slightly wider falloff for explosions so distant detonations stay dramatic
    const sp = sourcePos ? this._spatialParams(sourcePos, 68) : { vol: 1, pan: 0 };
    const v = Math.max(0.12, sp.vol);
    const pan = sp.pan;
    const now = this.ctx.currentTime;

    // Massive sub-boom
    this._toneAt(now, 96, 0.52, 0.52 * v, 'sine', 22, pan, 0.003);
    this._noiseBurst(this.rumbleBuf, now, 0.6, 'lowpass', 360, 0.85, 0.58 * v, pan, 65, 0.004);
    // Initial concussive crack
    this._noiseBurst(this.crackBuf, now, 0.12, 'highpass', 950, 0.7, 0.44 * v, pan, 360, 0.001);
    this._noiseBurst(this.noiseBuf, now, 0.46, 'bandpass', 580, 0.6, 0.38 * v, pan, 140, 0.003);
    // Cracking debris tail
    for (let i = 0; i < 4; i++) {
      const dt = 0.11 + i * 0.11 + Math.random() * 0.05;
      this._noiseBurst(this.crackBuf, now + dt, 0.055, 'bandpass', 1100 + Math.random() * 1400, 1.8, (0.14 - i * 0.025) * v, pan + (Math.random() - 0.5) * 0.4, 480, 0.002);
    }
    // Rushing air/dust tail
    this._noiseBurst(this.rumbleBuf, now + 0.2, 0.58, 'lowpass', 280, 0.55, 0.22 * v, pan, 80, 0.06);
  }

  playFrostExplosion(sourcePos = null) {
    this.playExplosion(sourcePos);
    if (!this._ready(true)) return;
    const sp = sourcePos ? this._spatialParams(sourcePos, 68) : { vol: 1, pan: 0 };
    const v = Math.max(0.14, sp.vol);
    const pan = sp.pan;
    const now = this.ctx.currentTime;
    // Crystalline ice shatter chimes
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
    // Pop + pressurized canister hiss
    this._toneAt(now, 320, 0.065, 0.18 * v, 'triangle', 120, sp.pan, 0.002);
    this._noiseBurst(this.noiseBuf, now + 0.03, 1.25, 'bandpass', 1800, 0.75, 0.26 * v, sp.pan, 950, 0.06);
    this._noiseBurst(this.crackBuf, now + 0.04, 0.85, 'highpass', 2600, 0.9, 0.12 * v, sp.pan, 1600, 0.05);
  }

  playMolotovBreak(sourcePos = null) {
    if (!this._ready(true)) return;
    const sp = sourcePos ? this._spatialParams(sourcePos, 62) : { vol: 1, pan: 0 };
    const v = Math.max(0.14, sp.vol);
    const now = this.ctx.currentTime;
    // Glass shatter shards
    for (let i = 0; i < 6; i++) {
      const f = 2100 + Math.random() * 2400;
      const dt = i * 0.022 + Math.random() * 0.015;
      this._toneAt(now + dt, f, 0.08 + Math.random() * 0.06, 0.08 * v, 'triangle', f * 0.72, sp.pan + (Math.random() - 0.5) * 0.3, 0.001);
    }
    this._noiseBurst(this.crackBuf, now, 0.14, 'highpass', 2800, 1.1, 0.32 * v, sp.pan, 1400, 0.001);
    // Fuel ignition whoosh + crackling tail
    this._noiseBurst(this.rumbleBuf, now + 0.02, 0.55, 'lowpass', 520, 0.9, 0.36 * v, sp.pan, 180, 0.04);
    this._noiseBurst(this.noiseBuf, now + 0.03, 0.95, 'bandpass', 720, 0.7, 0.24 * v, sp.pan, 340, 0.05);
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
      // Energetic rising military radio go signal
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
    // Cinematic futuristic-tactical harmonic swell
    this._toneAt(now, 110, 1.3, 0.1, 'sine', 110, 0, 0.25);
    this._toneAt(now + 0.06, 220, 1.25, 0.08, 'triangle', 220, -0.2, 0.25);
    this._toneAt(now + 0.12, 329.63, 1.15, 0.065, 'sine', 329.63, 0.2, 0.28);
    this._toneAt(now + 0.22, 440, 1.05, 0.065, 'triangle', 440, 0, 0.24);
    this._toneAt(now + 0.34, 659.25, 0.9, 0.055, 'sine', 659.25, 0.1, 0.14);
    this._noiseBurst(this.rumbleBuf, now, 0.6, 'lowpass', 260, 0.9, 0.08, 0, 90, 0.18);
  }
}
