// Motor de audio y musica procedural (Web Audio API, 100% offline sin archivos MP3).
// Estilo "Nintendo Pop / Wii Party": limpio, brillante, elastico y ligero para acompanar
// un party game casual sin cansar ni tapar la conversacion.

const STORAGE_SFX = 'ec_sfx';
const STORAGE_MUSIC = 'ec_music';
const STORAGE_VIBRATION = 'ec_vibration';

const midiHz = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Pistas Nintendo Pop / Wii Party (16 semicorcheas por compas, 4 compases por ciclo)
const MUSIC_TRACKS = {
  // Inicio: bienvenida soleada y alegre
  home: {
    bpm: 106,
    gain: 0.16,
    cutoff: 9200,
    chords: [
      [60, 64, 67, 71], // Cmaj7
      [57, 60, 64, 67], // Am7
      [65, 69, 72],     // F
      [62, 67, 71],     // G
    ],
    bass: [48, 45, 41, 43],
    melody: [
      [0, 76], [3, 79], [6, 76], [10, 74], [12, 72],
    ],
    mode: 'home',
  },

  // Lobby: energia ligera mientras se vota peana y se ordena la mesa
  lobby: {
    bpm: 112,
    gain: 0.16,
    cutoff: 9400,
    chords: [
      [65, 69, 72, 76], // Fmaj7
      [62, 65, 69, 72], // Dm7
      [67, 70, 74],     // Gm
      [60, 64, 67, 70], // C7
    ],
    bass: [41, 38, 43, 36],
    melody: [
      [0, 77], [3, 81], [6, 79], [10, 77], [14, 76],
    ],
    mode: 'lobby',
  },

  // Pantalla "¿Listos?": pulso expectante y chispeante antes de la ruleta
  briefing: {
    bpm: 112,
    gain: 0.14,
    cutoff: 8400,
    chords: [
      [57, 60, 64, 67], // Am7
      [62, 66, 69, 72], // D7
      [65, 69, 72],     // F
      [62, 67, 71],     // G
    ],
    bass: [45, 38, 41, 43],
    melody: [
      [0, 76], [6, 79], [12, 74],
    ],
    mode: 'briefing',
  },

  // Partida principal: groove picaro y ritmico estilo "Recta final" en timbre Nintendo Pop
  board: {
    bpm: 118,
    gain: 0.15,
    cutoff: 9000,
    chords: [
      [64, 67, 71], // Em
      [60, 64, 67], // C
      [62, 65, 69], // Dm
      [59, 64, 66], // Bsus4
    ],
    bass: [40, 36, 38, 35],
    melody: [
      [0, 76], [3, 74], [6, 71], [10, 72], [14, 71],
    ],
    mode: 'board',
  },

  // Tramo final real (<=2 vivos o alguien a 1 vida): el mismo groove picaro mas vivo y chispeante
  board_tension: {
    bpm: 128,
    gain: 0.165,
    cutoff: 9800,
    chords: [
      [64, 67, 71], // Em
      [60, 64, 67], // C
      [62, 66, 69], // D
      [59, 63, 66], // B
    ],
    bass: [40, 36, 38, 35],
    melody: [
      [0, 76], [2, 79], [6, 76], [8, 74], [10, 72], [14, 71],
    ],
    mode: 'tension',
  },

  // Pantalla final: celebracion limpia y alegre
  gameover: {
    bpm: 104,
    gain: 0.16,
    cutoff: 9500,
    chords: [
      [65, 69, 72, 76], // Fmaj7
      [60, 64, 67, 71], // Cmaj7
      [58, 62, 65, 69], // Bbmaj7
      [60, 64, 67, 74], // Cadd9
    ],
    bass: [41, 36, 34, 36],
    melody: [
      [0, 81], [4, 79], [8, 76], [12, 72],
    ],
    mode: 'gameover',
  },
};

// Personalidad viva y juguetona para cada una de las 10 peanas
const ANIMAL_VOICE = {
  horse:    { step: 74, motif: [72, 76, 79] },
  frog:     { step: 69, motif: [67, 74] },
  fox:      { step: 77, motif: [76, 79, 83] },
  chicken:  { step: 79, motif: [81, 77, 83] },
  duck:     { step: 72, motif: [71, 69] },
  sheep:    { step: 71, motif: [72, 71, 74] },
  penguin:  { step: 76, motif: [74, 79] },
  cat:      { step: 78, motif: [76, 84] },
  crab:     { step: 75, motif: [74, 76, 74, 79] },
  capybara: { step: 66, motif: [64, 67] },
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.reverb = null;
    this.reverbGain = null;
    this.sfxBus = null;
    this.sfxFilter = null;
    this.musicBus = null;
    this.musicFilter = null;

    this.sfxOn = this._readPref(STORAGE_SFX, true);
    this.musicOn = this._readPref(STORAGE_MUSIC, true);
    this.vibrationOn = this._readPref(STORAGE_VIBRATION, true);
    this.masterMuted = false;

    this.whiteBuffer = null;

    // Estado del reproductor de musica
    this.desiredTrack = null;
    this.activeTrack = null;
    this.musicTimer = null;
    this.nextStepTime = 0;
    this.stepCounter = 0;
    this.musicMuffled = false;
    this.duckUntil = 0;
    this.duckTimer = null;
    this.duckAmount = 1;
    this.pageHidden = typeof document !== 'undefined' && document.hidden;

    this._bindLifecycle();
  }

  _readPref(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === 'off') return false;
      if (v === 'on') return true;
    } catch (_) {
      // Ignorar si no hay localStorage
    }
    return fallback;
  }

  _writePref(key, on) {
    try {
      localStorage.setItem(key, on ? 'on' : 'off');
    } catch (_) {
      // Ignorar
    }
  }

  _bindLifecycle() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const gestureUnlock = () => {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        this._syncMusicPlayback();
      }
    };
    window.addEventListener('pointerdown', gestureUnlock, { passive: true, capture: true });
    window.addEventListener('keydown', gestureUnlock, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => {
      this.pageHidden = document.hidden;
      if (!this.ctx) return;
      if (this.pageHidden) {
        this._stopMusicScheduler();
        if (this.masterGain) {
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
        }
        // Tras el fundido se suspende el audio: con la app en segundo plano no gasta bateria
        clearTimeout(this._suspendTimer);
        this._suspendTimer = setTimeout(() => {
          if (this.pageHidden && this.ctx?.state === 'running') this.ctx.suspend().catch(() => {});
        }, 400);
      } else {
        clearTimeout(this._suspendTimer);
        // iOS deja el audio en "interrupted" tras una llamada o al volver de otra app
        if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
        this._applyMasterGain();
        this._syncMusicPlayback();
      }
    });
  }

  _ensureGraph() {
    if (this.ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    this.ctx = new AudioCtx();

    // Compresor transparente para mantener niveles limpios y equilibrados
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 2.6;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.14;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.masterMuted || this.pageHidden ? 0.0001 : 0.9;

    // Bus de SFX limpio y cristalino (sin manta oscura)
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.86;
    this.sfxFilter = this.ctx.createBiquadFilter();
    this.sfxFilter.type = 'lowpass';
    this.sfxFilter.frequency.value = 12000;
    this.sfxFilter.Q.value = 0.5;

    // Bus de musica limpio y aireado (solo cierra el filtro al abrir Ajustes/Ayuda)
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.0001;
    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 9200;
    this.musicFilter.Q.value = 0.55;

    this.sfxBus.connect(this.sfxFilter);
    this.sfxFilter.connect(this.compressor);

    this.musicBus.connect(this.musicFilter);
    this.musicFilter.connect(this.compressor);

    // Reverb corta y aireada (~0.34s) si el entorno soporta ConvolverNode
    if (typeof this.ctx.createConvolver === 'function') {
      this.reverb = this.ctx.createConvolver();
      this.reverb.buffer = this._createAiryRoomBuffer(0.34);
      this.reverbGain = this.ctx.createGain();
      this.reverbGain.gain.value = 0.13;
      this.musicFilter.connect(this.reverb);
      this.sfxFilter.connect(this.reverb);
      this.reverb.connect(this.reverbGain);
      this.reverbGain.connect(this.compressor);
    }

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this._createNoiseBuffers();
    return true;
  }

  _createAiryRoomBuffer(seconds) {
    const sr = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * seconds));
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * 0.45;
      }
    }
    return buf;
  }

  _createNoiseBuffers() {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * 0.7));
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.whiteBuffer = buf;
  }

  unlock() {
    if (!this._ensureGraph()) return false;

    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => this._syncMusicPlayback())
        .catch(() => {});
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
      // Ignorar si aun no hay gesto de usuario
    }
    this._syncMusicPlayback();
    return true;
  }

  _applyMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.masterMuted || this.pageHidden ? 0.0001 : 0.9;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, 0.05);
  }

  // ==================== AJUSTES: SFX, MUSICA Y VIBRACION ====================
  setSfx(on) {
    this.sfxOn = Boolean(on);
    this._writePref(STORAGE_SFX, this.sfxOn);
  }

  isSfxOn() {
    return this.sfxOn;
  }

  setMusic(on) {
    this.musicOn = Boolean(on);
    this._writePref(STORAGE_MUSIC, this.musicOn);
    this._syncMusicPlayback();
  }

  isMusicOn() {
    return this.musicOn;
  }

  // Silencio maestro (usado por sim.html ?mute=1 sin pisar las preferencias guardadas)
  setMasterMuted(muted) {
    this.masterMuted = Boolean(muted);
    this._applyMasterGain();
    this._syncMusicPlayback();
  }

  setMuted(muted) {
    this.setMasterMuted(muted);
  }

  isMuted() {
    return this.masterMuted || (!this.sfxOn && !this.musicOn);
  }

  setVibration(on) {
    this.vibrationOn = Boolean(on);
    this._writePref(STORAGE_VIBRATION, this.vibrationOn);
  }

  // La vibracion va aparte del sonido: se puede jugar en silencio con vibracion o al reves
  vibrate(ms = 24) {
    if (!this.vibrationOn) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch (_) {
        // Ignorar si esta bloqueado
      }
    }
  }

  // ==================== MUSICA DE FONDO NINTENDO POP ====================
  setMusicTrack(trackName) {
    const next = trackName && MUSIC_TRACKS[trackName] ? trackName : null;
    if (this.desiredTrack === next) {
      this._syncMusicPlayback();
      return;
    }
    this.desiredTrack = next;
    this._syncMusicPlayback();
  }

  // Al abrir Ajustes / Como se juega / Info de bolsa la musica se aparta con suavidad
  setMusicMuffled(muffled) {
    const next = Boolean(muffled);
    if (this.musicMuffled === next) return;
    this.musicMuffled = next;
    this._applyMusicDynamics(0.18);
  }

  // Ducking suave durante eventos destacados (bomba, eliminacion, fanfarria, ruleta)
  duckMusic(durationMs = 800, amount = 0.42) {
    if (!this.ctx || !this.musicBus || !this.activeTrack) return;
    this.duckAmount = Math.min(this.duckAmount, amount);
    this.duckUntil = Math.max(this.duckUntil, performance.now() + durationMs);
    this._applyMusicDynamics(0.05);
    if (this.duckTimer) clearTimeout(this.duckTimer);
    const wait = Math.max(60, this.duckUntil - performance.now());
    this.duckTimer = setTimeout(() => {
      this.duckTimer = null;
      this.duckAmount = 1;
      this._applyMusicDynamics(0.26);
    }, wait);
  }

  _applyMusicDynamics(timeConstant = 0.18) {
    if (!this.ctx || !this.musicBus || !this.musicFilter) return;
    const now = this.ctx.currentTime;
    const cfg = this.activeTrack ? MUSIC_TRACKS[this.activeTrack] : null;
    const shouldPlay = Boolean(
      cfg && this.musicOn && !this.masterMuted && !this.pageHidden && this.ctx.state === 'running'
    );

    const baseGain = shouldPlay ? cfg.gain : 0.0001;
    const modalFactor = this.musicMuffled ? 0.45 : 1;
    const targetGain = Math.max(0.0001, baseGain * modalFactor * this.duckAmount);

    const baseCutoff = cfg ? cfg.cutoff : 9200;
    let targetCutoff = baseCutoff;
    if (this.musicMuffled) targetCutoff = 950;
    else if (this.duckAmount < 0.9) targetCutoff = Math.min(targetCutoff, 3800);

    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setTargetAtTime(targetGain, now, timeConstant);
    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setTargetAtTime(targetCutoff, now, timeConstant);
  }

  _stopMusicScheduler() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  _syncMusicPlayback() {
    const canPlay = Boolean(
      this.desiredTrack &&
        this.musicOn &&
        !this.masterMuted &&
        !this.pageHidden &&
        this.ctx &&
        this.ctx.state === 'running'
    );

    if (!canPlay) {
      this._stopMusicScheduler();
      this.activeTrack = null;
      this._applyMusicDynamics(0.16);
      return;
    }

    const switched = this.activeTrack !== this.desiredTrack;
    if (switched) {
      this.activeTrack = this.desiredTrack;
      this.stepCounter = 0;
      this.nextStepTime = this.ctx.currentTime + 0.05;
      this._applyMusicDynamics(0.24);
    } else {
      this._applyMusicDynamics(0.18);
    }

    if (!this.musicTimer) {
      this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.05);
      this.musicTimer = setInterval(() => this._scheduleMusicWindow(), 80);
      this._scheduleMusicWindow();
    } else if (switched) {
      this._scheduleMusicWindow();
    }
  }

  _scheduleMusicWindow() {
    if (!this.ctx || !this.activeTrack || this.ctx.state !== 'running') return;
    const cfg = MUSIC_TRACKS[this.activeTrack];
    if (!cfg) return;
    const dur16 = 60 / cfg.bpm / 4;
    const horizon = this.ctx.currentTime + 0.22;
    let guard = 0;
    while (this.nextStepTime < horizon && guard < 12) {
      this._playMusicStep(cfg, this.stepCounter, this.nextStepTime, dur16);
      this.nextStepTime += dur16;
      this.stepCounter += 1;
      guard += 1;
    }
  }

  _playMusicStep(cfg, idx, t, d16) {
    const s = idx % 16;
    const bar = Math.floor(idx / 16) % cfg.chords.length;
    const cyc = Math.floor(idx / (16 * cfg.chords.length));
    const chord = cfg.chords[bar];
    const bass = cfg.bass[bar];
    const mode = cfg.mode;

    // Bajo elastico y limpio
    if (mode === 'board' || mode === 'tension') {
      // Bajo picaro con rebote sincronizado
      if (s === 0 || s === 6 || s === 8 || (mode === 'tension' && s === 14)) {
        const off = s === 6 ? 7 : s === 14 ? 5 : 0;
        this._bouncyBass(bass + off, t, d16 * 2.4, s === 0 ? 0.25 : 0.19, 1.15);
      }
    } else if (mode === 'briefing') {
      if (s === 0 || s === 8) this._bouncyBass(bass, t, d16 * 4.5, 0.2, 0.9);
    } else {
      if (s === 0 || s === 6 || s === 8) {
        this._bouncyBass(bass + (s === 6 ? 7 : 0), t, d16 * 2.6, 0.23, 1.05);
      }
    }

    // Percusion ligera y limpia (sin agobiar)
    if (mode !== 'briefing') {
      if (s === 0 || s === 8) this._kick(t, mode === 'tension' ? 0.15 : 0.12);
      if (s === 4 || s === 12) this._clap(t, mode === 'gameover' ? 0.055 : 0.075, this.musicBus);
    }
    if (mode === 'tension') {
      if (s % 2 === 0) this._hihat(t, s % 4 === 2 ? 0.06 : 0.032, 0.038, 8000);
    } else if (mode === 'briefing') {
      if (s % 4 === 0) this._hihat(t, 0.035, 0.03, 7200);
    } else {
      if (s % 2 === 0) this._hihat(t, s % 4 === 2 ? 0.05 : 0.022, 0.036, 7800);
    }

    // Marimba / ukulele alegre en contratiempos
    const marimbaSteps = mode === 'briefing' ? [0, 8] : [2, 6, 10, 14];
    if (marimbaSteps.includes(s)) {
      const vol = mode === 'board' ? 0.075 : mode === 'tension' ? 0.088 : 0.095;
      chord.forEach((m, i) => {
        this._marimba(m, t + i * 0.009, d16 * 2.1, vol, this.musicBus, 1.15);
      });
    }

    // Destellos ligeros de glockenspiel con compases de respiro para no cansar
    const restBar = (mode === 'board' || mode === 'home') && (bar + cyc) % 2 === 1;
    if (!restBar && cfg.melody) {
      const mVol = mode === 'board' ? 0.055 : mode === 'tension' ? 0.075 : 0.07;
      for (let i = 0; i < cfg.melody.length; i++) {
        const [ms, mn] = cfg.melody[i];
        if (s === ms) {
          const lift = mode === 'home' && bar === 2 ? 2 : 0;
          this._glock(mn + lift, t, d16 * 3.1, mVol, this.musicBus);
        }
      }
    }
  }

  // ==================== INSTRUMENTOS LIMPIOS NINTENDO POP ====================
  _marimba(midi, at, dur, vol, dest = this.sfxBus, bright = 1.2) {
    const f = midiHz(midi);
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const g2 = this.ctx.createGain();

    o1.type = 'sine';
    o1.frequency.setValueAtTime(f, at);
    o2.type = 'sine';
    o2.frequency.setValueAtTime(f * 4.0, at);
    g2.gain.setValueAtTime(0.22 * bright, at);
    g2.gain.exponentialRampToValueAtTime(0.001, at + Math.min(0.065, dur * 0.5));

    g.gain.setValueAtTime(0.0005, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);

    o1.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(dest);
    o1.start(at);
    o2.start(at);
    o1.stop(at + dur + 0.02);
    o2.stop(at + 0.08);
  }

  _glock(midi, at, dur, vol, dest = this.sfxBus) {
    const f = midiHz(midi);
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const g2 = this.ctx.createGain();

    o1.type = 'sine';
    o1.frequency.setValueAtTime(f, at);
    o2.type = 'sine';
    o2.frequency.setValueAtTime(f * 2.756, at);
    g2.gain.setValueAtTime(0.18, at);
    g2.gain.exponentialRampToValueAtTime(0.001, at + dur * 0.45);

    g.gain.setValueAtTime(0.0005, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);

    o1.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(dest);
    o1.start(at);
    o2.start(at);
    o1.stop(at + dur + 0.03);
    o2.stop(at + dur + 0.03);
  }

  _bouncyBass(midi, at, dur, vol, punch = 1.1) {
    const f = midiHz(midi);
    const o = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    o.type = 'triangle';
    o.frequency.setValueAtTime(f * (1 + 0.035 * punch), at);
    o.frequency.exponentialRampToValueAtTime(f, at + 0.026);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1150 * punch, at);
    lp.frequency.exponentialRampToValueAtTime(360, at + dur);

    g.gain.setValueAtTime(0.0005, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);

    o.connect(lp);
    lp.connect(g);
    g.connect(this.musicBus);
    o.start(at);
    o.stop(at + dur + 0.03);
  }

  _kick(at, vol) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(138, at);
    o.frequency.exponentialRampToValueAtTime(52, at + 0.075);
    g.gain.setValueAtTime(0.0005, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0005, at + 0.11);
    o.connect(g);
    g.connect(this.musicBus);
    o.start(at);
    o.stop(at + 0.13);
  }

  _hihat(at, vol, dur = 0.04, freq = 7800) {
    if (!this.whiteBuffer) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.whiteBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
    s.connect(hp);
    hp.connect(g);
    g.connect(this.musicBus);
    s.start(at, Math.random() * 0.3, dur + 0.01);
  }

  _clap(at, vol, dest = this.sfxBus) {
    if (!this.whiteBuffer) return;
    [0, 0.011].forEach((off, i) => {
      const s = this.ctx.createBufferSource();
      s.buffer = this.whiteBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = i === 0 ? 1900 : 2600;
      bp.Q.value = 1.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, at + off);
      g.gain.linearRampToValueAtTime(vol, at + off + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, at + off + 0.068);
      s.connect(bp);
      bp.connect(g);
      g.connect(dest);
      s.start(at + off, Math.random() * 0.3, 0.085);
    });
  }

  // ==================== UTILIDADES DE SINTESIS SFX ====================
  _ready() {
    if (this.masterMuted || !this.sfxOn || this.pageHidden) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  _pop(type, f0, f1, at, dur, vol, { curve = null, attack = 0.005, lp = null } = {}) {
    const t = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    if (curve) {
      osc.frequency.setValueCurveAtTime(curve, t, dur);
    } else {
      osc.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(24, f1), t + dur);
    }
    gain.gain.setValueAtTime(0.0005, t);
    gain.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    if (lp) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(lp, t);
      f.Q.value = 0.7;
      osc.connect(f);
      f.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.025);
  }

  _noise(at, dur, vol, freq, type = 'bandpass', q = 1.2, endFreq = null) {
    if (!this.whiteBuffer) return;
    const t = this.ctx.currentTime + at;
    const s = this.ctx.createBufferSource();
    s.buffer = this.whiteBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.007, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    s.start(t, Math.random() * 0.25, dur + 0.02);
  }

  // ==================== SFX DE INTERFAZ Y NAVEGACION ====================
  playClick() {
    if (!this._ready()) return;
    this._pop('sine', 860, 1220, 0, 0.045, 0.16);
    this._noise(0, 0.02, 0.07, 3200, 'highpass');
  }

  playConfirm() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._pop('sine', 659, 659, 0, 0.085, 0.16);
    this._pop('sine', 988, 1046, 0.055, 0.15, 0.18);
    this._glock(88, now + 0.055, 0.2, 0.08, this.sfxBus);
  }

  playBack() {
    if (!this._ready()) return;
    this._pop('sine', 784, 587, 0, 0.07, 0.15);
    this._pop('sine', 523, 440, 0.05, 0.09, 0.13);
  }

  playToggle(on = true) {
    if (!this._ready()) return;
    if (on) {
      this._pop('sine', 660, 990, 0, 0.055, 0.16);
      this._glock(88, this.ctx.currentTime + 0.03, 0.14, 0.08, this.sfxBus);
    } else {
      this._pop('sine', 820, 520, 0, 0.06, 0.15);
    }
  }

  playModalOpen() {
    if (!this._ready()) return;
    this._noise(0, 0.09, 0.08, 1400, 'bandpass', 1.1, 2800);
    this._pop('sine', 520, 880, 0.01, 0.09, 0.13);
  }

  playModalClose() {
    if (!this._ready()) return;
    this._noise(0, 0.08, 0.07, 2200, 'bandpass', 1.1, 1000);
    this._pop('sine', 760, 480, 0.01, 0.08, 0.12);
  }

  playPageFlip() {
    if (!this._ready()) return;
    this._noise(0, 0.11, 0.12, 2000, 'bandpass', 1.0, 950);
    this._marimba(79, this.ctx.currentTime + 0.025, 0.055, 0.12, this.sfxBus, 1.3);
  }

  playKeyTick() {
    if (!this._ready()) return;
    const jitter = 0.94 + Math.random() * 0.12;
    this._pop('sine', 960 * jitter, 1180 * jitter, 0, 0.03, 0.1);
  }

  playOptionSelect() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._marimba(76, now, 0.07, 0.17, this.sfxBus, 1.3);
    this._marimba(83, now + 0.045, 0.12, 0.16, this.sfxBus, 1.3);
  }

  playError() {
    if (!this._ready()) return;
    this._pop('triangle', 320, 240, 0, 0.09, 0.2, { lp: 1800 });
    this._pop('triangle', 240, 185, 0.095, 0.13, 0.19, { lp: 1500 });
  }

  playToast() {
    if (!this._ready()) return;
    this._glock(84, this.ctx.currentTime, 0.16, 0.08, this.sfxBus);
  }

  // ==================== SFX DE LOBBY Y PEANAS ====================
  playPlayerJoin() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [72, 76, 79].forEach((m, i) => this._marimba(m, now + i * 0.055, 0.16, 0.16, this.sfxBus, 1.25));
    this._glock(84, now + 0.12, 0.22, 0.09, this.sfxBus);
  }

  playPlayerLeave() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._marimba(76, now, 0.11, 0.14, this.sfxBus, 1.1);
    this._marimba(71, now + 0.07, 0.16, 0.13, this.sfxBus, 1.0);
  }

  playAnimalVote(animalId = 'horse') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const voice = ANIMAL_VOICE[animalId] || ANIMAL_VOICE.horse;
    this._pop('sine', midiHz(voice.step) * 0.9, midiHz(voice.step) * 1.15, 0, 0.055, 0.13);
    voice.motif.forEach((m, i) => {
      this._marimba(m, now + 0.02 + i * 0.055, 0.12, 0.16, this.sfxBus, 1.35);
    });
  }

  playPeanaChosen(animalId = 'horse') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const voice = ANIMAL_VOICE[animalId] || ANIMAL_VOICE.horse;
    [72, 76, 79].forEach((m, i) => this._marimba(m, now + i * 0.055, 0.2, 0.15, this.sfxBus, 1.3));
    this._glock(voice.motif[voice.motif.length - 1] + 12, now + 0.15, 0.3, 0.12, this.sfxBus);
  }

  playReorder() {
    if (!this._ready()) return;
    this._noise(0, 0.055, 0.08, 2200, 'bandpass', 1.3, 1200);
    this._marimba(76, this.ctx.currentTime + 0.01, 0.065, 0.17, this.sfxBus, 1.3);
  }

  playDragPick() {
    if (!this._ready()) return;
    this._pop('sine', 520, 880, 0, 0.075, 0.17);
  }

  playDragTick() {
    if (!this._ready()) return;
    this._marimba(81, this.ctx.currentTime, 0.04, 0.13, this.sfxBus, 1.4);
  }

  playDragDrop() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._marimba(72, now, 0.085, 0.22, this.sfxBus, 1.3);
    this._pop('sine', 540, 360, 0, 0.07, 0.12);
  }

  playGameStart() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this.duckMusic(850, 0.45);
    this._pop('sine', 160, 72, 0, 0.16, 0.24);
    [72, 76, 79, 84].forEach((m, i) => {
      this._marimba(m, now + 0.04 + i * 0.06, 0.26, 0.18, this.sfxBus, 1.35);
    });
    this._glock(88, now + 0.24, 0.34, 0.12, this.sfxBus);
  }

  // ==================== BRIEFING, RULETA Y APERTURA ====================
  playBriefingOpen() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [72, 76, 79].forEach((m, i) => this._glock(m, now + i * 0.055, 0.28, 0.1, this.sfxBus));
  }

  playReadyTick(readyCount = 1, totalCount = 3, isMine = true) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const scale = [72, 74, 76, 79, 81, 84, 88];
    const midi = scale[Math.min(scale.length - 1, Math.max(0, readyCount - 1))];
    const vol = isMine ? 0.2 : 0.13;
    this._marimba(midi, now, 0.15, vol, this.sfxBus, 1.35);
    this._glock(midi + 12, now + 0.015, 0.2, vol * 0.5, this.sfxBus);
    if (readyCount >= totalCount && totalCount > 0) {
      this.playAllReady();
    }
  }

  playAllReady() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [76, 79, 84].forEach((m, i) => this._glock(m, now + 0.08 + i * 0.05, 0.32, 0.12, this.sfxBus));
  }

  playRouletteTick(stepIdx = 0, isMine = true) {
    if (!this._ready()) return;
    const notes = [72, 74, 76, 79, 81, 84];
    const midi = notes[stepIdx % notes.length];
    const vol = isMine ? 0.2 : 0.085;
    this._marimba(midi, this.ctx.currentTime, 0.055, vol, this.sfxBus, 1.45);
  }

  playRouletteLock() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this.duckMusic(950, 0.44);
    [72, 76, 79, 84].forEach((m, i) => this._marimba(m, now + i * 0.045, 0.3, 0.18, this.sfxBus, 1.3));
    this._glock(88, now + 0.14, 0.38, 0.13, this.sfxBus);
  }

  playPeanaAppear(animalId = 'horse') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const voice = ANIMAL_VOICE[animalId] || ANIMAL_VOICE.horse;
    this._pop('sine', 220, 88, 0, 0.16, 0.24);
    this._marimba(voice.step, now + 0.02, 0.12, 0.22, this.sfxBus, 1.4);
    this._glock(voice.motif[voice.motif.length - 1] + 12, now + 0.08, 0.24, 0.1, this.sfxBus);
  }

  playBanner() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this.duckMusic(900, 0.45);
    [72, 76, 79, 84].forEach((m, i) => this._marimba(m, now + i * 0.06, 0.26, 0.17, this.sfxBus, 1.3));
    this._glock(88, now + 0.18, 0.34, 0.11, this.sfxBus);
  }

  // ==================== TURNO, BOLSA, ENVIO Y COLOCACION ====================
  playTurnIntro() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [72, 76, 79].forEach((m, i) => this._marimba(m, now + i * 0.055, 0.18, 0.18, this.sfxBus, 1.25));
    this._glock(91, now + 0.13, 0.24, 0.085, this.sfxBus);
  }

  playBagShake() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._noise(0, 0.24, 0.12, 1750, 'bandpass', 1.0, 2600);
    this._noise(0.2, 0.22, 0.11, 2100, 'bandpass', 1.0, 1400);
    [0.05, 0.17, 0.3, 0.44].forEach((off, i) => {
      this._marimba(72 + i * 3, now + off, 0.055, 0.15, this.sfxBus, 1.45);
    });
  }

  playTileReveal(kind = 'normal') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (kind === 'bomb') {
      this._pop('triangle', 260, 125, 0, 0.22, 0.24, { lp: 1400 });
      this._noise(0.06, 0.18, 0.1, 2600, 'bandpass', 2.2, 3600);
    } else if (kind === 'heal' || kind === 'shield') {
      [76, 79, 84].forEach((m, i) => this._glock(m, now + i * 0.055, 0.26, 0.14, this.sfxBus));
    } else if (kind === 'reverse' || kind === 'ice' || kind === 'spring') {
      this._pop('sine', 580, 1120, 0, 0.11, 0.15);
      this._glock(84, now + 0.04, 0.26, 0.15, this.sfxBus);
    } else {
      this._pop('sine', 560, 1080, 0, 0.095, 0.15);
      this._marimba(79, now + 0.03, 0.16, 0.18, this.sfxBus, 1.35);
    }
  }

  playPeek(opening = true) {
    if (!this._ready()) return;
    this._noise(0, 0.08, 0.08, opening ? 1600 : 2200, 'bandpass', 1.1, opening ? 2600 : 1200);
    this._pop('sine', opening ? 620 : 880, opening ? 940 : 580, 0, 0.075, 0.12);
  }

  playTileThrow() {
    if (!this._ready()) return;
    this._noise(0, 0.18, 0.14, 900, 'bandpass', 1.1, 3200);
    this._pop('sine', 380, 960, 0, 0.14, 0.14);
  }

  playTileIncoming(kind = 'normal') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._noise(0, 0.18, 0.12, 2400, 'bandpass', 1.0, 900);
    if (kind === 'bomb') {
      this._pop('triangle', 320, 130, 0.02, 0.22, 0.24, { lp: 1500 });
    } else {
      this._pop('sine', 820, 480, 0.02, 0.15, 0.16);
    }
    this._marimba(74, now + 0.1, 0.075, 0.18, this.sfxBus, 1.4);
  }

  playTileLand() {
    if (!this._ready()) return;
    this._marimba(74, this.ctx.currentTime, 0.07, 0.23, this.sfxBus, 1.5);
    this._noise(0, 0.03, 0.1, 2600, 'bandpass', 1.6);
  }

  playTilePlace(side = 'right') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const midi = side === 'left' ? 74 : 77;
    this._marimba(midi, now, 0.08, 0.24, this.sfxBus, 1.45);
    this._glock(midi + 12, now + 0.04, 0.14, 0.08, this.sfxBus);
    this._noise(0, 0.03, 0.09, 2500, 'bandpass', 1.6);
  }

  playTileBuild() {
    this.playTilePlace('right');
  }

  // ==================== DADO Y CABALLO ====================
  playDiceRoll() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [76, 71, 79, 74, 77, 72];
    [0, 0.075, 0.16, 0.26, 0.39, 0.55].forEach((off, i) => {
      this._marimba(notes[i], now + off, 0.05, 0.19 - i * 0.015, this.sfxBus, 1.65);
      this._noise(off, 0.02, 0.075, 3400, 'bandpass', 2.0);
    });
  }

  playDiceResult(value = 1) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const scale = [72, 74, 76, 79, 81, 84];
    const midi = scale[Math.max(0, Math.min(scale.length - 1, (value || 1) - 1))];
    this._marimba(midi, now, 0.14, 0.18, this.sfxBus, 1.35);
    this._glock(midi + 12, now + 0.02, 0.24, 0.13, this.sfxBus);
  }

  playKnightReady() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._pop('sine', 420, 740, 0, 0.12, 0.16);
    this._marimba(79, now + 0.04, 0.12, 0.17, this.sfxBus, 1.35);
  }

  playHoof(stepNumber = 0, animalId = 'horse') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const voice = ANIMAL_VOICE[animalId] || ANIMAL_VOICE.horse;
    const midi = stepNumber % 2 === 0 ? voice.step : voice.step - 4;
    const f = midiHz(midi);
    this._marimba(midi, now, 0.07, 0.24, this.sfxBus, 1.5);
    this._pop('triangle', f * 1.1, f * 0.58, 0, 0.06, 0.13);
    this._noise(0, 0.024, 0.085, 2800, 'bandpass', 2.2);
  }

  // La peana coge impulso y sube antes del pison
  playStompUp() {
    if (!this._ready()) return;
    this._pop('sine', 340, 860, 0.04, 0.24, 0.14);
  }

  // ==================== IMPACTOS Y CASILLAS ESPECIALES ====================
  playHit() {
    if (!this._ready()) return;
    this.duckMusic(550, 0.5);
    this._pop('triangle', 260, 72, 0, 0.2, 0.28);
    this._pop('sine', 660, 220, 0, 0.09, 0.14);
    this._noise(0, 0.09, 0.17, 1200, 'bandpass', 1.0, 340);
  }

  playBomb() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this.duckMusic(1100, 0.34);
    // Silbido cartoon -> BOOM limpio + destellos de escombros
    this._pop('sine', 960, 310, 0, 0.13, 0.14);
    this._pop('sine', 180, 40, 0.12, 0.42, 0.36);
    this._noise(0.12, 0.36, 0.26, 1650, 'lowpass', 0.9, 220);
    [0.22, 0.29, 0.37].forEach((off, i) => {
      this._marimba(72 + i * 5, now + off, 0.06, 0.12, this.sfxBus, 1.75);
    });
  }

  playBombDebris() {
    if (!this._ready()) return;
    this._noise(0, 0.22, 0.12, 1300, 'bandpass', 1.0, 420);
    this._marimba(67, this.ctx.currentTime + 0.03, 0.06, 0.12, this.sfxBus, 1.5);
  }

  playSpecial(kind) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (kind === 'reverse') {
      this.duckMusic(650, 0.52);
      this._pop('triangle', 840, 320, 0, 0.15, 0.18);
      this._pop('triangle', 320, 860, 0.15, 0.18, 0.19);
      this._marimba(79, now + 0.31, 0.08, 0.16, this.sfxBus, 1.4);
    } else if (kind === 'shield') {
      this.duckMusic(600, 0.52);
      this._glock(84, now, 0.26, 0.2, this.sfxBus);
      this._glock(91, now + 0.04, 0.28, 0.15, this.sfxBus);
      this._noise(0.1, 0.14, 0.15, 4200, 'highpass');
    } else if (kind === 'heal') {
      this.duckMusic(650, 0.55);
      [72, 76, 79, 84, 88].forEach((m, i) => this._glock(m, now + i * 0.055, 0.28, 0.14, this.sfxBus));
    } else if (kind === 'ice') {
      this.duckMusic(600, 0.55);
      this._noise(0, 0.26, 0.11, 3400, 'bandpass', 2.0, 6200);
      [88, 91, 95].forEach((m, i) => this._glock(m, now + 0.05 + i * 0.07, 0.26, 0.12, this.sfxBus));
    } else if (kind === 'spring') {
      this.duckMusic(600, 0.55);
      const curve = new Float32Array(36).map((_, i) => {
        const k = i / 35;
        return 240 + 620 * k + Math.sin(k * Math.PI * 8) * 105 * (1 - k * 0.7);
      });
      this._pop('triangle', 0, 0, 0, 0.38, 0.21, { curve, lp: 3600 });
    }
  }

  playHeartBreak() {
    if (!this._ready()) return;
    this._noise(0, 0.065, 0.14, 2400, 'bandpass', 1.8, 900);
    this._pop('triangle', 460, 240, 0.02, 0.18, 0.17);
    this._pop('sine', 240, 155, 0.12, 0.22, 0.16);
  }

  playEliminated() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this.duckMusic(1200, 0.38);
    [72, 69, 65, 60].forEach((m, i) => {
      this._marimba(m, now + i * 0.11, 0.26, 0.18, this.sfxBus, 1.15);
    });
    this._pop('sine', 196, 130, 0.34, 0.38, 0.17);
  }

  // ==================== REACCIONES (4 micro-sonidos expresivos) ====================
  playReactionSend() {
    if (!this._ready()) return;
    this._pop('sine', 580, 960, 0, 0.075, 0.14);
  }

  playReaction(id = 'laugh') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (id === 'laugh') {
      [76, 81, 79, 84].forEach((m, i) => {
        this._marimba(m, now + i * 0.065, 0.085, 0.19, this.sfxBus, 1.5);
        this._pop('sine', midiHz(m) * 0.9, midiHz(m) * 1.15, i * 0.065, 0.06, 0.11);
      });
    } else if (id === 'angry') {
      this._pop('sawtooth', 220, 155, 0, 0.13, 0.16, { lp: 950 });
      this._pop('sawtooth', 195, 130, 0.13, 0.17, 0.16, { lp: 850 });
    } else if (id === 'cry') {
      this._pop('sine', 620, 510, 0, 0.16, 0.15);
      this._pop('sine', 510, 360, 0.15, 0.24, 0.15);
    } else if (id === 'clap') {
      [0, 0.075, 0.155, 0.24, 0.33].forEach((off, i) => {
        this._clap(now + off, 0.14 - i * 0.012, this.sfxBus);
      });
    } else {
      this.playClick();
    }
  }

  // ==================== FINAL DE PARTIDA ====================
  playVictory() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this.duckMusic(1500, 0.35);
    [72, 76, 79, 84, 88].forEach((m, i) => {
      this._marimba(m, now + i * 0.075, 0.34, 0.19, this.sfxBus, 1.4);
      this._glock(m + 12, now + i * 0.075, 0.4, 0.11, this.sfxBus);
    });
    [0.32, 0.38, 0.45, 0.52, 0.6].forEach((off) => this._clap(now + off, 0.1, this.sfxBus));
  }

  playDefeat() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this.duckMusic(1200, 0.4);
    [71, 69, 67, 64].forEach((m, i) => {
      this._marimba(m, now + i * 0.11, 0.3, 0.16, this.sfxBus, 1.1);
    });
  }

  playGameOver() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this.duckMusic(1200, 0.42);
    [76, 72, 69].forEach((m, i) => {
      this._marimba(m, now + i * 0.1, 0.32, 0.15, this.sfxBus, 1.2);
    });
  }
}

export const sound = new SoundEngine();
