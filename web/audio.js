/**
 * Procedural Ambient Music & River Soundscape Engine (Web Audio API)
 * 100% offline — inspired by Pantanal waters, Viola do Cerrado, and Serra de Maracaju rain.
 */
class HydroAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.waterGain = null;
    this.isPlaying = false;
    this.volume = 0.45;
    this.track = "pantanal";
    this.noteTimer = null;
    this.padOscs = [];
    this.noiseNode = null;
    this.waterFilter = null;
    this.step = 0;

    // Scales (Hz) for each regional mood
    this.scales = {
      // D Major Pentatonic / Pantanal serene waters
      pantanal: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99],
      // D Lydian / Viola Caipira warm plucked feel
      cerrado: [293.66, 329.63, 369.99, 415.3, 440.0, 493.88, 554.37, 587.33],
      // A Minor Pentatonic / Rainy Serra de Maracaju
      maracaju: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33],
    };
  }

  _initContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(this.ctx.destination);
  }

  _startWaterNoise() {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const bufLen = sr * 3;
    const buffer = this.ctx.createBuffer(1, bufLen, sr);
    const data = buffer.getChannelData(0);
    // Pink/Brownian-ish smooth river noise
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.65;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = this.track === "maracaju" ? 720 : 420;
    filter.Q.value = this.track === "maracaju" ? 0.6 : 1.1;

    // Gentle LFO to breathe like flowing river currents
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const wGain = this.ctx.createGain();
    wGain.gain.value = this.track === "maracaju" ? 0.32 : 0.18;

    src.connect(filter);
    filter.connect(wGain);
    wGain.connect(this.masterGain);
    src.start();

    this.noiseNode = { src, lfo };
    this.waterFilter = filter;
    this.waterGain = wGain;
  }

  _startPad() {
    this._stopPad();
    if (!this.ctx) return;
    const roots = this.track === "maracaju" ? [110.0, 164.81, 220.0] : [146.83, 220.0, 293.66];
    roots.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.value = freq;
      filter.type = "lowpass";
      filter.frequency.value = 520;
      gain.gain.value = i === 0 ? 0.09 : 0.035;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start();
      this.padOscs.push({ osc, gain });
    });
  }

  _stopPad() {
    this.padOscs.forEach(({ osc }) => {
      try { osc.stop(); } catch (_) {}
    });
    this.padOscs = [];
  }

  _stopWaterNoise() {
    if (this.noiseNode) {
      try { this.noiseNode.src.stop(); } catch (_) {}
      try { this.noiseNode.lfo.stop(); } catch (_) {}
      this.noiseNode = null;
    }
  }

  _playPluckNote() {
    if (!this.isPlaying || !this.ctx) return;
    const scale = this.scales[this.track] || this.scales.pantanal;
    // Melodic contour rather than pure random
    const pattern = this.track === "cerrado"
      ? [0, 2, 4, 5, 4, 2, 3, 1, 0, 4, 6, 5]
      : [0, 2, 3, 5, 4, 2, 1, 3, 6, 5, 3, 2];
    const idx = pattern[this.step % pattern.length];
    this.step++;

    const freq = scale[idx] * (Math.random() < 0.2 ? 0.5 : 1);
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = this.track === "cerrado" ? "triangle" : "sine";
    osc2.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(this.track === "cerrado" ? 1800 : 1200, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 2.4);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(this.track === "cerrado" ? 0.14 : 0.11, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);

    const g2 = this.ctx.createGain();
    g2.gain.value = 0.22;

    osc.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 2.9);
    osc2.stop(now + 2.9);

    const baseMs = this.track === "cerrado" ? 680 : (this.track === "maracaju" ? 1350 : 1050);
    const jitter = Math.random() * 480;
    this.noteTimer = setTimeout(() => this._playPluckNote(), baseMs + jitter);
  }

  start() {
    this._initContext();
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    if (this.isPlaying) return;
    this.isPlaying = true;
    this._startWaterNoise();
    this._startPad();
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
    this.masterGain.gain.exponentialRampToValueAtTime(Math.max(this.volume, 0.001), now + 0.8);
    this._playPluckNote();
  }

  stop() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.noteTimer) {
      clearTimeout(this.noteTimer);
      this.noteTimer = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.001), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      setTimeout(() => {
        if (!this.isPlaying) {
          this._stopPad();
          this._stopWaterNoise();
        }
      }, 500);
    }
  }

  toggle() {
    if (this.isPlaying) this.stop();
    else this.start();
    return this.isPlaying;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.masterGain && this.isPlaying) {
      this.masterGain.gain.setTargetAtTime(Math.max(this.volume, 0.0001), this.ctx.currentTime, 0.08);
    }
  }

  setTrack(track) {
    this.track = track;
    if (this.isPlaying) {
      this._stopPad();
      this._stopWaterNoise();
      this._startWaterNoise();
      this._startPad();
    }
  }
}

window.HydroAudioEngine = HydroAudioEngine;
