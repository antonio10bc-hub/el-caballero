// Sintetizador ligero de efectos con Web Audio API (sin archivos MP3 externos)

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.vibrationOn = localStorage.getItem('ec_vibration') !== 'off';
    this.noiseBuffer = null;
  }

  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this._createNoiseBuffer();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.02);
    } catch (_) {
      // Ignorar si aún no hay gesto de usuario
    }
    return true;
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.12);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.25));
    }
    this.noiseBuffer = buffer;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  isMuted() {
    return this.muted;
  }

  playHoof(stepNumber = 0) {
    if (this.muted) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const isEven = stepNumber % 2 === 0;
    const baseFreq = isEven ? 620 : 490;

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.45, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, now + 0.075);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.45, now + 0.006);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isEven ? 1400 : 1100, now);
      filter.Q.value = 2.4;

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.35, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.08);
    }
  }

  playDiceRoll() {
    if (this.muted) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const offsets = [0, 0.09, 0.19, 0.31, 0.44];
    const now = this.ctx.currentTime;
    offsets.forEach((off, idx) => {
      const t = now + off;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const freq = 340 + ((idx * 137) % 280);
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.045);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22 - idx * 0.02, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.055);
    });
  }

  playHit() {
    if (this.muted) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.28);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);

    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playTileBuild() {
    if (this.muted) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    [520, 660].forEach((freq, i) => {
      const t = now + i * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  // Tono simple con barrido de frecuencia (o curva) y caida de volumen
  _tone(type, f0, f1, at, dur, vol, curve = null) {
    const t = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    if (curve) osc.frequency.setValueCurveAtTime(curve, t, dur);
    else {
      osc.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    }
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // Rafaga de ruido filtrado (crujidos, roturas)
  _noise(at, dur, vol, freq, type = 'highpass') {
    const t = this.ctx.currentTime + at;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
  }

  // La peana coge impulso y sube antes del pison
  playStompUp() {
    if (!this._ready()) return;
    this._tone('sine', 220, 620, 0.08, 0.3, 0.12);
  }

  // Sonido propio de cada casilla especial al caer el pison
  playSpecial(kind) {
    if (!this._ready()) return;
    if (kind === 'reverse') {
      this._tone('triangle', 760, 280, 0, 0.16, 0.2);
      this._tone('triangle', 280, 760, 0.17, 0.18, 0.2);
    } else if (kind === 'shield') {
      this._tone('square', 1320, 1180, 0, 0.12, 0.08);
      this._tone('triangle', 880, 860, 0, 0.35, 0.22);
      this._noise(0.12, 0.18, 0.28, 2500);
      this._tone('triangle', 620, 300, 0.14, 0.2, 0.12);
    } else if (kind === 'heal') {
      [523, 659, 784, 1047].forEach((f, i) => this._tone('sine', f, f, i * 0.08, 0.22, 0.2));
      this._tone('sine', 2093, 2093, 0.34, 0.3, 0.06);
    } else if (kind === 'ice') {
      this._noise(0, 0.32, 0.12, 4000);
      this._tone('sine', 1700, 2500, 0, 0.3, 0.08);
      this._tone('sine', 2637, 2637, 0.16, 0.25, 0.1);
      this._tone('sine', 3136, 3136, 0.26, 0.3, 0.08);
    } else if (kind === 'spring') {
      const curve = new Float32Array(32).map((_, i) => {
        const k = i / 31;
        return 200 + 520 * k + Math.sin(k * Math.PI * 8) * 90 * (1 - k);
      });
      this._tone('sine', 0, 0, 0, 0.42, 0.26, curve);
    }
  }

  playClick() {
    if (this.muted) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  setVibration(on) {
    this.vibrationOn = Boolean(on);
    try {
      localStorage.setItem('ec_vibration', this.vibrationOn ? 'on' : 'off');
    } catch (_) {
      // Ignorar
    }
  }

  // La vibracion va aparte del sonido: se puede jugar en silencio con vibracion o al reves
  vibrate(ms = 24) {
    if (!this.vibrationOn) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch (_) {
        // Ignorar si está bloqueado
      }
    }
  }
}

export const sound = new SoundEngine();
