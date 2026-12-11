// Motor de audio y musica procedural (Web Audio API, 100% offline sin archivos MP3).
// Estetica sonora: sorda, amortiguada y calida (madera, fieltro y filtro paso-bajo)
// para acompanar la mesa sin competir con la conversacion.

const STORAGE_SFX = 'ec_sfx';
const STORAGE_MUSIC = 'ec_music';
const STORAGE_VIBRATION = 'ec_vibration';

// Frecuencias MIDI -> Hz
const midiHz = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Pistas instrumentales amortiguadas por pantalla / estado
// Cada pista define bpm, pasos por compas (subdivision corchea) y patrones lentos y sutiles.
const MUSIC_TRACKS = {
  // Inicio: vals acogedor en Fa mayor (3/4, 6 corcheas por compas)
  home: {
    bpm: 80,
    stepsPerBar: 6,
    bars: 4,
    gain: 0.22,
    cutoff: 760,
    // Acordes: Fmaj7 -> Dm9 -> Bbmaj7 -> C6/9
    chords: [
      [53, 57, 60, 64],
      [50, 57, 60, 64],
      [46, 53, 57, 62],
      [48, 55, 57, 62],
    ],
    bass: [41, 38, 34, 36],
    // Notas esporadicas de kalimba/fieltro (paso dentro del compas -> offset en acorde o midi)
    melody: [
      { bar: 0, step: 2, note: 69, dur: 0.7 },
      { bar: 0, step: 4, note: 67, dur: 0.55 },
      { bar: 1, step: 0, note: 65, dur: 0.85 },
      { bar: 1, step: 4, note: 64, dur: 0.6 },
      { bar: 2, step: 0, note: 62, dur: 0.9 },
      { bar: 2, step: 3, note: 65, dur: 0.65 },
      { bar: 3, step: 0, note: 64, dur: 0.8 },
      { bar: 3, step: 4, note: 60, dur: 0.7 },
    ],
    pulseSteps: [0, 3],
  },

  // Lobby: espera calida y juguetona en Do mayor (4/4, 8 corcheas)
  lobby: {
    bpm: 92,
    stepsPerBar: 8,
    bars: 4,
    gain: 0.21,
    cutoff: 840,
    // Cmaj7 -> Am7 -> Fmaj7 -> G6
    chords: [
      [48, 55, 59, 64],
      [45, 52, 55, 60],
      [41, 48, 52, 57],
      [43, 50, 52, 59],
    ],
    bass: [36, 33, 41, 43],
    melody: [
      { bar: 0, step: 0, note: 67, dur: 0.35 },
      { bar: 0, step: 3, note: 64, dur: 0.35 },
      { bar: 0, step: 6, note: 67, dur: 0.3 },
      { bar: 1, step: 2, note: 69, dur: 0.4 },
      { bar: 1, step: 5, note: 64, dur: 0.35 },
      { bar: 2, step: 0, note: 65, dur: 0.45 },
      { bar: 2, step: 4, note: 64, dur: 0.35 },
      { bar: 2, step: 6, note: 60, dur: 0.35 },
      { bar: 3, step: 2, note: 62, dur: 0.5 },
      { bar: 3, step: 6, note: 64, dur: 0.3 },
    ],
    brushSteps: [2, 6],
    pulseSteps: [0, 4],
  },

  // Pantalla "¿Listos?": expectacion suave y calida antes de la ruleta
  briefing: {
    bpm: 98,
    stepsPerBar: 8,
    bars: 2,
    gain: 0.19,
    cutoff: 680,
    chords: [
      [50, 57, 60, 64],
      [48, 55, 59, 62],
    ],
    bass: [38, 36],
    melody: [
      { bar: 0, step: 0, note: 69, dur: 0.35 },
      { bar: 0, step: 4, note: 67, dur: 0.35 },
      { bar: 1, step: 0, note: 64, dur: 0.35 },
      { bar: 1, step: 4, note: 67, dur: 0.4 },
    ],
    brushSteps: [2, 6],
    pulseSteps: [0, 4],
    pad: true,
  },

  // Partida normal: groove de mesa muy discreto y hueco para dejar respirar la charla y los SFX
  board: {
    bpm: 98,
    stepsPerBar: 8,
    bars: 4,
    gain: 0.18,
    cutoff: 740,
    // Gmaj7 -> Em7 -> Cmaj7 -> D6
    chords: [
      [43, 50, 54, 59],
      [40, 47, 50, 55],
      [48, 52, 55, 59],
      [50, 54, 57, 59],
    ],
    bass: [43, 40, 36, 38],
    melody: [
      { bar: 0, step: 2, note: 67, dur: 0.3 },
      { bar: 0, step: 6, note: 66, dur: 0.28 },
      { bar: 1, step: 3, note: 64, dur: 0.35 },
      { bar: 2, step: 0, note: 67, dur: 0.32 },
      { bar: 2, step: 5, note: 64, dur: 0.3 },
      { bar: 3, step: 2, note: 62, dur: 0.4 },
    ],
    brushSteps: [2, 6],
    pulseSteps: [0, 4],
  },

  // Partida en recta final (<=2 vivos o alguien a 1 vida): tension suave y sorda
  board_tension: {
    bpm: 108,
    stepsPerBar: 8,
    bars: 4,
    gain: 0.2,
    cutoff: 660,
    // Em9 -> Cmaj7 -> Am9 -> B7sus4
    chords: [
      [40, 47, 50, 54],
      [48, 52, 55, 59],
      [45, 52, 55, 59],
      [47, 52, 54, 57],
    ],
    bass: [40, 36, 33, 35],
    melody: [
      { bar: 0, step: 0, note: 64, dur: 0.28 },
      { bar: 0, step: 6, note: 62, dur: 0.26 },
      { bar: 1, step: 2, note: 64, dur: 0.28 },
      { bar: 2, step: 0, note: 67, dur: 0.3 },
      { bar: 2, step: 4, note: 64, dur: 0.28 },
      { bar: 3, step: 2, note: 66, dur: 0.36 },
    ],
    brushSteps: [2, 6],
    pulseSteps: [0, 3, 4],
    heartbeat: true,
  },

  // Pantalla final: cierre calido y tranquilo en Fa mayor
  gameover: {
    bpm: 82,
    stepsPerBar: 8,
    bars: 4,
    gain: 0.2,
    cutoff: 780,
    chords: [
      [53, 57, 60, 64],
      [48, 55, 59, 64],
      [46, 53, 57, 60],
      [48, 55, 57, 62],
    ],
    bass: [41, 36, 34, 36],
    melody: [
      { bar: 0, step: 0, note: 69, dur: 0.7 },
      { bar: 0, step: 4, note: 67, dur: 0.6 },
      { bar: 1, step: 0, note: 64, dur: 0.8 },
      { bar: 2, step: 0, note: 65, dur: 0.7 },
      { bar: 2, step: 4, note: 62, dur: 0.6 },
      { bar: 3, step: 0, note: 60, dur: 1.0 },
    ],
    pulseSteps: [0],
    pad: true,
  },
};

// Perfil sonoro sutil por animal (para pisadas y voto de peana, siempre amortiguado)
const ANIMAL_VOICE = {
  horse: { base: 240, step: 460, motif: [330, 392] },
  frog: { base: 210, step: 360, motif: [196, 294] },
  fox: { base: 310, step: 510, motif: [392, 494] },
  chicken: { base: 340, step: 540, motif: [440, 392, 466] },
  duck: { base: 270, step: 420, motif: [262, 233] },
  sheep: { base: 230, step: 400, motif: [294, 277] },
  penguin: { base: 290, step: 480, motif: [349, 440] },
  cat: { base: 330, step: 520, motif: [392, 523] },
  crab: { base: 260, step: 440, motif: [330, 311, 349] },
  capybara: { base: 185, step: 330, motif: [220, 262] },
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.sfxBus = null;
    this.sfxFilter = null;
    this.musicBus = null;
    this.musicFilter = null;
    this.musicShelf = null;

    this.sfxOn = this._readPref(STORAGE_SFX, true);
    this.musicOn = this._readPref(STORAGE_MUSIC, true);
    this.vibrationOn = this._readPref(STORAGE_VIBRATION, true);
    this.masterMuted = false;

    this.noiseBuffer = null;
    this.softNoiseBuffer = null;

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

    // Compresor suave para mantener el volumen parejo y tranquilo
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3;
    this.compressor.attack.value = 0.015;
    this.compressor.release.value = 0.18;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.masterMuted || this.pageHidden ? 0.0001 : 0.92;

    // Bus de SFX con filtro paso-bajo calido (nunca estridente ni metalico)
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.78;
    this.sfxFilter = this.ctx.createBiquadFilter();
    this.sfxFilter.type = 'lowpass';
    this.sfxFilter.frequency.value = 2150;
    this.sfxFilter.Q.value = 0.55;

    // Bus de musica: muy amortiguado, calido y redondeado
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.0001;
    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 780;
    this.musicFilter.Q.value = 0.65;

    this.musicShelf = this.ctx.createBiquadFilter();
    this.musicShelf.type = 'lowshelf';
    this.musicShelf.frequency.value = 165;
    this.musicShelf.gain.value = 2.4;

    this.sfxBus.connect(this.sfxFilter);
    this.sfxFilter.connect(this.compressor);

    this.musicBus.connect(this.musicFilter);
    this.musicFilter.connect(this.musicShelf);
    this.musicShelf.connect(this.compressor);

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this._createNoiseBuffers();
    return true;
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

  _createNoiseBuffers() {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;

    // Ruido con caida rapida (golpes secos, cascos, madera)
    const len1 = Math.floor(sr * 0.16);
    const buf1 = this.ctx.createBuffer(1, len1, sr);
    const d1 = buf1.getChannelData(0);
    for (let i = 0; i < len1; i++) {
      d1[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len1 * 0.24));
    }
    this.noiseBuffer = buf1;

    // Ruido rosa/suave mas largo (tela de bolsa, papel, escobillas)
    const len2 = Math.floor(sr * 0.6);
    const buf2 = this.ctx.createBuffer(1, len2, sr);
    const d2 = buf2.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len2; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      d2[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.06) * 1.4));
    }
    this.softNoiseBuffer = buf2;
  }

  _applyMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.masterMuted || this.pageHidden ? 0.0001 : 0.92;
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

  // ==================== MUSICA DE FONDO AMORTIGUADA ====================
  setMusicTrack(trackName) {
    const next = trackName && MUSIC_TRACKS[trackName] ? trackName : null;
    if (this.desiredTrack === next) {
      this._syncMusicPlayback();
      return;
    }
    this.desiredTrack = next;
    this._syncMusicPlayback();
  }

  // Efecto "detras de una puerta" (al abrir Ajustes, Como se juega, Info de bolsa, etc.)
  setMusicMuffled(muffled) {
    const next = Boolean(muffled);
    if (this.musicMuffled === next) return;
    this.musicMuffled = next;
    this._applyMusicDynamics(0.22);
  }

  // Baja suavemente la musica durante un evento importante (bomba, eliminacion, fanfarria)
  duckMusic(durationMs = 950, amount = 0.36) {
    if (!this.ctx || !this.musicBus || !this.activeTrack) return;
    this.duckAmount = Math.min(this.duckAmount, amount);
    this.duckUntil = Math.max(this.duckUntil, performance.now() + durationMs);
    this._applyMusicDynamics(0.06);
    if (this.duckTimer) clearTimeout(this.duckTimer);
    const wait = Math.max(60, this.duckUntil - performance.now());
    this.duckTimer = setTimeout(() => {
      this.duckTimer = null;
      this.duckAmount = 1;
      this._applyMusicDynamics(0.35);
    }, wait);
  }

  _applyMusicDynamics(timeConstant = 0.25) {
    if (!this.ctx || !this.musicBus || !this.musicFilter) return;
    const now = this.ctx.currentTime;
    const cfg = this.activeTrack ? MUSIC_TRACKS[this.activeTrack] : null;
    const shouldPlay = Boolean(cfg && this.musicOn && !this.masterMuted && !this.pageHidden && this.ctx.state === 'running');

    const baseGain = shouldPlay ? cfg.gain : 0.0001;
    const modalFactor = this.musicMuffled ? 0.45 : 1;
    const duckFactor = this.duckAmount;
    const targetGain = Math.max(0.0001, baseGain * modalFactor * duckFactor);

    const baseCutoff = cfg ? cfg.cutoff : 760;
    let targetCutoff = baseCutoff;
    if (this.musicMuffled) targetCutoff = Math.min(targetCutoff, 310);
    else if (this.duckAmount < 0.9) targetCutoff = Math.min(targetCutoff, 460);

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
      this._applyMusicDynamics(0.18);
      return;
    }

    const switched = this.activeTrack !== this.desiredTrack;
    if (switched) {
      this.activeTrack = this.desiredTrack;
      this.stepCounter = 0;
      this.nextStepTime = this.ctx.currentTime + 0.06;
      this._applyMusicDynamics(0.32);
    } else {
      this._applyMusicDynamics(0.22);
    }

    if (!this.musicTimer) {
      this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.06);
      this.musicTimer = setInterval(() => this._scheduleMusicWindow(), 100);
      this._scheduleMusicWindow();
    } else if (switched) {
      this._scheduleMusicWindow();
    }
  }

  _scheduleMusicWindow() {
    if (!this.ctx || !this.activeTrack || this.ctx.state !== 'running') return;
    const cfg = MUSIC_TRACKS[this.activeTrack];
    if (!cfg) return;
    const stepDur = 60 / cfg.bpm / 2; // corchea
    const horizon = this.ctx.currentTime + 0.24;
    let guard = 0;
    while (this.nextStepTime < horizon && guard < 8) {
      this._playMusicStep(cfg, this.stepCounter, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.stepCounter += 1;
      guard += 1;
    }
  }

  _playMusicStep(cfg, totalStep, at, stepDur) {
    const totalStepsInLoop = cfg.bars * cfg.stepsPerBar;
    const loopStep = totalStep % totalStepsInLoop;
    const bar = Math.floor(loopStep / cfg.stepsPerBar);
    const step = loopStep % cfg.stepsPerBar;
    const chord = cfg.chords[bar % cfg.chords.length];
    const bassMidi = cfg.bass[bar % cfg.bass.length];

    // Acorde de piano de fieltro muy suave al inicio del compas
    if (step === 0) {
      const chordDur = stepDur * (cfg.stepsPerBar - 0.35);
      chord.forEach((m, idx) => {
        this._musicFeltNote(midiHz(m), at + idx * 0.018, chordDur, cfg.pad ? 0.13 : 0.11, cfg.pad ? 0.18 : 0.035);
      });
      // Contrabajo calido en el primer tiempo
      this._musicBass(midiHz(bassMidi), at, stepDur * 3.4, 0.24);
    }

    // Re-apoyo sutil del bajo a mitad de compas (solo en compases de 8 pasos)
    if (cfg.stepsPerBar === 8 && step === 4) {
      this._musicBass(midiHz(bassMidi + 7), at, stepDur * 2.2, 0.14);
    }

    // Pulso de fieltro suave / latido en tension
    if (cfg.pulseSteps && cfg.pulseSteps.includes(step)) {
      const accent = step === 0 ? 0.17 : 0.1;
      this._musicFeltKick(at, cfg.heartbeat ? accent * 1.25 : accent, cfg.heartbeat ? 58 : 66);
    }

    // Escobilla sorda muy sutil en tiempos debiles
    if (cfg.brushSteps && cfg.brushSteps.includes(step)) {
      this._musicSoftBrush(at, 0.055);
    }

    // Melodia dispersa de marimba/kalimba amortiguada (respira entre frases)
    if (cfg.melody) {
      const cycle = Math.floor(totalStep / totalStepsInLoop);
      // En tablero normal dejamos compases mas aireados en ciclos alternos para que no canse
      const sparseSkip = this.activeTrack === 'board' && cycle % 2 === 1 && bar % 2 === 1;
      if (!sparseSkip) {
        for (let i = 0; i < cfg.melody.length; i++) {
          const ev = cfg.melody[i];
          if (ev.bar === bar && ev.step === step) {
            // Pequena variacion de octava/velocidad muy sutil para que suene organico
            const vel = 0.15 + ((bar + step) % 3) * 0.015;
            this._musicWoodPluck(midiHz(ev.note), at, ev.dur, vel);
          }
        }
      }
    }
  }

  _musicFeltNote(freq, at, dur, vol, attack = 0.035) {
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, at);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, at);

    const h2Gain = this.ctx.createGain();
    h2Gain.gain.value = 0.14;

    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(vol, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + dur);

    osc.connect(gain);
    osc2.connect(h2Gain);
    h2Gain.connect(gain);
    gain.connect(this.musicBus);

    osc.start(at);
    osc2.start(at);
    osc.stop(at + dur + 0.04);
    osc2.stop(at + dur + 0.04);
  }

  _musicBass(freq, at, dur, vol) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.015, at);
    osc.frequency.exponentialRampToValueAtTime(freq, at + 0.035);

    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + dur);

    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(at);
    osc.stop(at + dur + 0.04);
  }

  _musicWoodPluck(freq, at, dur, vol) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.02, at);
    osc.frequency.exponentialRampToValueAtTime(freq, at + 0.018);

    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + dur);

    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(at);
    osc.stop(at + dur + 0.03);
  }

  _musicFeltKick(at, vol, baseHz = 64) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz * 1.55, at);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.72, at + 0.09);

    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.14);

    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(at);
    osc.stop(at + 0.16);
  }

  _musicSoftBrush(at, vol) {
    if (!this.softNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.softNoiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 1.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.09);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    src.start(at, Math.random() * 0.2, 0.11);
  }

  // ==================== UTILIDADES DE SINTESIS SFX ====================
  _ready() {
    if (this.masterMuted || !this.sfxOn || this.pageHidden) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  // Tono calido con barrido de frecuencia (o curva), ataque suave y filtro opcional
  _tone(type, f0, f1, at, dur, vol, { curve = null, attack = 0.01, lp = null } = {}) {
    const t = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    if (curve) {
      osc.frequency.setValueCurveAtTime(curve, t, dur);
    } else {
      osc.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    }
    gain.gain.setValueAtTime(0.0008, t);
    gain.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.45));
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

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
    osc.stop(t + dur + 0.03);
  }

  // Ruido filtrado amortiguado (tela, papel, madera, escudos, arena)
  _noise(at, dur, vol, freq, type = 'bandpass', q = 1.4, soft = true) {
    const buf = soft && this.softNoiseBuffer ? this.softNoiseBuffer : this.noiseBuffer;
    if (!buf) return;
    const t = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0008, t);
    gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    const offset = soft ? Math.random() * Math.max(0.01, buf.duration - dur - 0.02) : 0;
    src.start(t, Math.max(0, offset), dur + 0.02);
  }

  // Golpe calido de madera/fieltro (base de casi toda la interfaz del juego)
  _woodKnock(freq, at = 0, dur = 0.075, vol = 0.2) {
    this._tone('triangle', freq * 1.18, freq * 0.62, at, dur, vol, { attack: 0.005, lp: Math.min(1800, freq * 2.6) });
    this._noise(at, Math.min(0.04, dur * 0.6), vol * 0.35, freq * 1.4, 'bandpass', 2.2, false);
  }

  // ==================== SFX DE INTERFAZ Y NAVEGACION ====================
  playClick() {
    if (!this._ready()) return;
    this._woodKnock(440, 0, 0.055, 0.16);
  }

  playConfirm() {
    if (!this._ready()) return;
    this._tone('triangle', 392, 415, 0, 0.08, 0.16, { attack: 0.007, lp: 1200 });
    this._tone('sine', 523, 523, 0.06, 0.13, 0.18, { attack: 0.008, lp: 1300 });
  }

  playBack() {
    if (!this._ready()) return;
    this._tone('triangle', 420, 310, 0, 0.085, 0.15, { attack: 0.006, lp: 1000 });
    this._tone('sine', 290, 240, 0.05, 0.09, 0.12, { attack: 0.006, lp: 900 });
  }

  playToggle(on = true) {
    if (!this._ready()) return;
    if (on) {
      this._woodKnock(380, 0, 0.045, 0.13);
      this._tone('sine', 540, 620, 0.035, 0.08, 0.14, { attack: 0.006, lp: 1300 });
    } else {
      this._woodKnock(460, 0, 0.045, 0.13);
      this._tone('sine', 360, 280, 0.035, 0.08, 0.13, { attack: 0.006, lp: 950 });
    }
  }

  playModalOpen() {
    if (!this._ready()) return;
    this._noise(0, 0.11, 0.09, 520, 'bandpass', 1.1, true);
    this._tone('sine', 260, 390, 0.01, 0.11, 0.12, { attack: 0.015, lp: 950 });
  }

  playModalClose() {
    if (!this._ready()) return;
    this._noise(0, 0.09, 0.08, 420, 'bandpass', 1.2, true);
    this._tone('sine', 360, 240, 0.01, 0.095, 0.11, { attack: 0.01, lp: 850 });
  }

  playPageFlip() {
    if (!this._ready()) return;
    this._noise(0, 0.13, 0.12, 760, 'bandpass', 0.9, true);
    this._woodKnock(350, 0.035, 0.045, 0.09);
  }

  playKeyTick() {
    if (!this._ready()) return;
    const jitter = 0.94 + Math.random() * 0.12;
    this._woodKnock(520 * jitter, 0, 0.035, 0.09);
  }

  playOptionSelect() {
    if (!this._ready()) return;
    this._woodKnock(480, 0, 0.05, 0.14);
    this._tone('sine', 600, 660, 0.03, 0.09, 0.13, { attack: 0.006, lp: 1350 });
  }

  playError() {
    if (!this._ready()) return;
    this._tone('triangle', 220, 175, 0, 0.11, 0.2, { attack: 0.008, lp: 650 });
    this._tone('triangle', 175, 138, 0.11, 0.14, 0.19, { attack: 0.008, lp: 580 });
  }

  playToast() {
    if (!this._ready()) return;
    this._tone('sine', 440, 494, 0, 0.12, 0.09, { attack: 0.012, lp: 1000 });
  }

  // ==================== SFX DE LOBBY Y PEANAS ====================
  playPlayerJoin() {
    if (!this._ready()) return;
    this._tone('sine', 392, 392, 0, 0.12, 0.14, { attack: 0.01, lp: 1100 });
    this._tone('sine', 523, 523, 0.08, 0.18, 0.16, { attack: 0.01, lp: 1200 });
  }

  playPlayerLeave() {
    if (!this._ready()) return;
    this._tone('sine', 440, 415, 0, 0.11, 0.13, { attack: 0.01, lp: 950 });
    this._tone('sine', 330, 310, 0.08, 0.16, 0.12, { attack: 0.01, lp: 850 });
  }

  playAnimalVote(animalId = 'horse') {
    if (!this._ready()) return;
    const voice = ANIMAL_VOICE[animalId] || ANIMAL_VOICE.horse;
    this._woodKnock(voice.base * 1.4, 0, 0.06, 0.13);
    voice.motif.forEach((f, idx) => {
      this._tone('triangle', f, f * 1.03, 0.03 + idx * 0.065, 0.11, 0.14, {
        attack: 0.009,
        lp: 1150,
      });
    });
  }

  playPeanaChosen(animalId = 'horse') {
    if (!this._ready()) return;
    const voice = ANIMAL_VOICE[animalId] || ANIMAL_VOICE.horse;
    this._tone('sine', 392, 392, 0, 0.2, 0.14, { attack: 0.015, lp: 1100 });
    this._tone('sine', 494, 494, 0.07, 0.22, 0.15, { attack: 0.015, lp: 1150 });
    this._tone('triangle', voice.motif[voice.motif.length - 1] * 1.25, voice.motif[voice.motif.length - 1] * 1.25, 0.14, 0.26, 0.15, {
      attack: 0.012,
      lp: 1200,
    });
  }

  playReorder() {
    if (!this._ready()) return;
    this._noise(0, 0.06, 0.07, 560, 'bandpass', 1.4, true);
    this._woodKnock(420, 0.015, 0.055, 0.15);
  }

  playDragPick() {
    if (!this._ready()) return;
    this._tone('sine', 280, 420, 0, 0.085, 0.16, { attack: 0.008, lp: 1000 });
  }

  playDragTick() {
    if (!this._ready()) return;
    this._woodKnock(500, 0, 0.032, 0.1);
  }

  playDragDrop() {
    if (!this._ready()) return;
    this._woodKnock(300, 0, 0.08, 0.2);
    this._tone('sine', 320, 210, 0, 0.09, 0.12, { attack: 0.005, lp: 800 });
  }

  playGameStart() {
    if (!this._ready()) return;
    this.duckMusic(900, 0.45);
    this._tone('sine', 110, 72, 0, 0.18, 0.24, { attack: 0.008, lp: 420 });
    [330, 392, 494, 587].forEach((f, i) => {
      this._tone('triangle', f, f, 0.05 + i * 0.07, 0.26, 0.15, { attack: 0.012, lp: 1150 });
    });
  }

  // ==================== BRIEFING, RULETA Y APERTURA ====================
  playBriefingOpen() {
    if (!this._ready()) return;
    [349, 440, 523].forEach((f, i) => {
      this._tone('sine', f, f, i * 0.05, 0.34, 0.11, { attack: 0.03, lp: 900 });
    });
  }

  playReadyTick(readyCount = 1, totalCount = 3, isMine = true) {
    if (!this._ready()) return;
    const scale = [330, 392, 440, 523, 587, 659, 784];
    const idx = Math.min(scale.length - 1, Math.max(0, readyCount - 1));
    const freq = scale[idx];
    const vol = isMine ? 0.19 : 0.11;
    this._woodKnock(freq * 0.85, 0, 0.055, vol * 0.65);
    this._tone('sine', freq, freq * 1.01, 0.02, 0.16, vol, { attack: 0.008, lp: 1200 });
    if (readyCount >= totalCount && totalCount > 0) {
      this.playAllReady();
    }
  }

  playAllReady() {
    if (!this._ready()) return;
    [440, 554, 659].forEach((f, i) => {
      this._tone('sine', f, f, 0.09 + i * 0.055, 0.32, 0.14, { attack: 0.015, lp: 1150 });
    });
  }

  playRouletteTick(stepIdx = 0, isMine = true) {
    if (!this._ready()) return;
    const freq = 340 + ((stepIdx * 47) % 140);
    const vol = isMine ? 0.21 : 0.075;
    this._woodKnock(freq, 0, 0.055, vol);
  }

  playRouletteLock() {
    if (!this._ready()) return;
    this.duckMusic(1100, 0.4);
    this._woodKnock(260, 0, 0.11, 0.22);
    [392, 494, 587].forEach((f, i) => {
      this._tone('triangle', f, f, 0.03 + i * 0.06, 0.34, 0.16, { attack: 0.012, lp: 1150 });
    });
  }

  playPeanaAppear(animalId = 'horse') {
    if (!this._ready()) return;
    const voice = ANIMAL_VOICE[animalId] || ANIMAL_VOICE.horse;
    this._tone('sine', 165, 76, 0, 0.2, 0.26, { attack: 0.006, lp: 500 });
    this._woodKnock(voice.step * 0.85, 0.02, 0.09, 0.2);
    this._tone('sine', voice.motif[0] * 1.3, voice.motif[voice.motif.length - 1] * 1.3, 0.08, 0.22, 0.13, {
      attack: 0.014,
      lp: 1100,
    });
  }

  playBanner() {
    if (!this._ready()) return;
    this.duckMusic(1000, 0.42);
    [392, 494, 659].forEach((f, i) => {
      this._tone('triangle', f, f, i * 0.075, 0.32, 0.16, { attack: 0.015, lp: 1150 });
    });
  }

  // ==================== TURNO, BOLSA, ENVIO Y COLOCACION ====================
  playTurnIntro() {
    if (!this._ready()) return;
    this._tone('sine', 392, 392, 0, 0.14, 0.16, { attack: 0.012, lp: 1100 });
    this._tone('triangle', 523, 523, 0.09, 0.24, 0.18, { attack: 0.012, lp: 1200 });
  }

  playBagShake() {
    if (!this._ready()) return;
    // Crujido suave de tela de saco + fichas de madera chocando dentro
    this._noise(0, 0.24, 0.14, 480, 'bandpass', 0.85, true);
    this._noise(0.18, 0.26, 0.13, 560, 'bandpass', 0.9, true);
    this._noise(0.38, 0.24, 0.11, 440, 'bandpass', 1.0, true);
    [0.06, 0.19, 0.31, 0.45, 0.56].forEach((at, i) => {
      this._woodKnock(330 + ((i * 83) % 160), at, 0.05, 0.13);
    });
  }

  playTileReveal(kind = 'normal') {
    if (!this._ready()) return;
    if (kind === 'bomb') {
      this._tone('sine', 160, 110, 0, 0.22, 0.22, { attack: 0.01, lp: 520 });
      this._tone('triangle', 277, 262, 0.07, 0.22, 0.16, { attack: 0.01, lp: 800 });
    } else if (kind === 'heal' || kind === 'shield') {
      [440, 554, 659].forEach((f, i) => {
        this._tone('sine', f, f, i * 0.065, 0.2, 0.15, { attack: 0.01, lp: 1200 });
      });
    } else if (kind === 'reverse' || kind === 'ice' || kind === 'spring') {
      this._tone('triangle', 392, 466, 0, 0.14, 0.15, { attack: 0.01, lp: 1100 });
      this._tone('sine', 587, 523, 0.08, 0.18, 0.15, { attack: 0.01, lp: 1200 });
    } else {
      this._woodKnock(420, 0, 0.07, 0.16);
      this._tone('sine', 523, 523, 0.045, 0.15, 0.15, { attack: 0.009, lp: 1150 });
    }
  }

  playPeek(opening = true) {
    if (!this._ready()) return;
    this._noise(0, 0.09, 0.08, opening ? 620 : 460, 'bandpass', 1.1, true);
    this._tone('sine', opening ? 320 : 430, opening ? 440 : 310, 0.01, 0.09, 0.11, { attack: 0.01, lp: 950 });
  }

  playTileThrow() {
    if (!this._ready()) return;
    this._noise(0, 0.22, 0.12, 540, 'bandpass', 0.9, true);
    this._tone('sine', 240, 480, 0, 0.18, 0.14, { attack: 0.015, lp: 1000 });
  }

  playTileIncoming(kind = 'normal') {
    if (!this._ready()) return;
    this._noise(0, 0.2, 0.11, 460, 'bandpass', 1.0, true);
    if (kind === 'bomb') {
      this._tone('sine', 190, 105, 0.03, 0.24, 0.24, { attack: 0.01, lp: 520 });
    } else {
      this._tone('triangle', 460, 290, 0.02, 0.19, 0.16, { attack: 0.01, lp: 950 });
    }
    this._woodKnock(310, 0.11, 0.08, 0.17);
  }

  playTileLand() {
    if (!this._ready()) return;
    this._woodKnock(360, 0, 0.07, 0.18);
  }

  playTilePlace(side = 'right') {
    if (!this._ready()) return;
    const base = side === 'left' ? 350 : 395;
    this._woodKnock(base, 0, 0.08, 0.22);
    this._tone('sine', base * 1.35, base * 1.35, 0.05, 0.13, 0.14, { attack: 0.008, lp: 1150 });
  }

  playTileBuild() {
    this.playTilePlace('right');
  }

  // ==================== DADO Y CABALLO ====================
  playDiceRoll() {
    if (!this._ready()) return;
    // Dado de madera rodando sobre fieltro: toques irregulares que van frenando
    const hits = [
      { at: 0.0, f: 420, v: 0.18 },
      { at: 0.09, f: 340, v: 0.17 },
      { at: 0.19, f: 470, v: 0.16 },
      { at: 0.31, f: 360, v: 0.15 },
      { at: 0.46, f: 410, v: 0.13 },
      { at: 0.64, f: 330, v: 0.11 },
      { at: 0.86, f: 375, v: 0.09 },
    ];
    this._noise(0.02, 0.45, 0.06, 420, 'bandpass', 1.1, true);
    hits.forEach(({ at, f, v }) => this._woodKnock(f, at, 0.055, v));
  }

  playDiceResult(value = 1) {
    if (!this._ready()) return;
    const notes = [349, 392, 440, 494, 523, 587];
    const f = notes[Math.max(0, Math.min(notes.length - 1, (value || 1) - 1))];
    this._woodKnock(f * 0.78, 0, 0.06, 0.16);
    this._tone('sine', f, f, 0.03, 0.18, 0.17, { attack: 0.008, lp: 1200 });
  }

  playKnightReady() {
    if (!this._ready()) return;
    this._tone('sine', 180, 260, 0, 0.16, 0.16, { attack: 0.015, lp: 720 });
    this._woodKnock(320, 0.05, 0.07, 0.15);
  }

  playHoof(stepNumber = 0, animalId = 'horse') {
    if (!this._ready()) return;
    const voice = ANIMAL_VOICE[animalId] || ANIMAL_VOICE.horse;
    const isEven = stepNumber % 2 === 0;
    const baseFreq = isEven ? voice.step : voice.step * 0.82;

    this._tone('triangle', baseFreq * 1.25, baseFreq * 0.46, 0, 0.085, 0.28, {
      attack: 0.006,
      lp: 1150,
    });
    this._tone('sine', baseFreq * 0.45, baseFreq * 0.26, 0, 0.09, 0.18, {
      attack: 0.005,
      lp: 520,
    });
    this._noise(0, 0.06, 0.18, isEven ? 920 : 740, 'bandpass', 2.0, false);
  }

  // La peana coge impulso y sube antes del pison
  playStompUp() {
    if (!this._ready()) return;
    this._tone('sine', 180, 440, 0.06, 0.28, 0.13, { attack: 0.03, lp: 920 });
  }

  // ==================== IMPACTOS Y CASILLAS ESPECIALES ====================
  playHit() {
    if (!this._ready()) return;
    this.duckMusic(650, 0.5);
    this._tone('sawtooth', 165, 56, 0, 0.26, 0.26, { attack: 0.007, lp: 380 });
    this._tone('sine', 120, 48, 0, 0.28, 0.24, { attack: 0.006, lp: 320 });
    this._noise(0, 0.12, 0.18, 360, 'lowpass', 0.9, false);
  }

  playBomb() {
    if (!this._ready()) return;
    this.duckMusic(1300, 0.3);
    // Golpe profundo amortiguado (como explosion lejana/sorda) + desmoronamiento
    this._tone('sine', 135, 34, 0, 0.48, 0.38, { attack: 0.008, lp: 280 });
    this._tone('triangle', 95, 38, 0.02, 0.42, 0.26, { attack: 0.01, lp: 320 });
    this._noise(0, 0.46, 0.3, 420, 'lowpass', 0.8, true);
    this._noise(0.08, 0.35, 0.14, 780, 'bandpass', 1.2, true);
  }

  playBombDebris() {
    if (!this._ready()) return;
    this._noise(0, 0.28, 0.13, 520, 'lowpass', 1.0, true);
    this._woodKnock(180, 0.04, 0.09, 0.14);
  }

  // Sonido propio y amortiguado de cada casilla especial al caer el pison
  playSpecial(kind) {
    if (!this._ready()) return;
    if (kind === 'reverse') {
      this.duckMusic(750, 0.52);
      this._tone('triangle', 580, 230, 0, 0.17, 0.19, { attack: 0.01, lp: 1050 });
      this._tone('triangle', 230, 560, 0.17, 0.2, 0.19, { attack: 0.01, lp: 1050 });
    } else if (kind === 'shield') {
      this.duckMusic(750, 0.52);
      // Golpe sordo de escudo de madera/bronce y rotura amortiguada
      this._tone('triangle', 680, 620, 0, 0.28, 0.2, { attack: 0.006, lp: 1200 });
      this._tone('sine', 420, 390, 0, 0.3, 0.16, { attack: 0.006, lp: 900 });
      this._noise(0.11, 0.18, 0.18, 1250, 'bandpass', 1.4, false);
      this._tone('triangle', 460, 220, 0.13, 0.19, 0.13, { attack: 0.008, lp: 850 });
    } else if (kind === 'heal') {
      this.duckMusic(800, 0.55);
      [392, 494, 587, 784].forEach((f, i) => {
        this._tone('sine', f, f, i * 0.085, 0.28, 0.17, { attack: 0.016, lp: 1250 });
      });
    } else if (kind === 'ice') {
      this.duckMusic(650, 0.58);
      // Deslizamiento suave escarchado (amortiguado para que nunca chille)
      this._noise(0, 0.3, 0.11, 1350, 'bandpass', 1.6, true);
      this._tone('sine', 740, 1080, 0, 0.28, 0.12, { attack: 0.02, lp: 1450 });
      this._tone('sine', 988, 988, 0.15, 0.24, 0.11, { attack: 0.015, lp: 1450 });
      this._tone('sine', 1175, 1175, 0.24, 0.26, 0.09, { attack: 0.015, lp: 1450 });
    } else if (kind === 'spring') {
      this.duckMusic(700, 0.55);
      const curve = new Float32Array(32).map((_, i) => {
        const k = i / 31;
        return 175 + 390 * k + Math.sin(k * Math.PI * 7) * 62 * (1 - k);
      });
      this._tone('sine', 0, 0, 0, 0.4, 0.22, { curve, attack: 0.01, lp: 1100 });
      this._woodKnock(240, 0, 0.07, 0.16);
    }
  }

  playHeartBreak() {
    if (!this._ready()) return;
    this._noise(0, 0.08, 0.12, 950, 'bandpass', 1.8, false);
    this._tone('triangle', 310, 175, 0.02, 0.22, 0.17, { attack: 0.008, lp: 760 });
    this._tone('sine', 175, 118, 0.14, 0.24, 0.16, { attack: 0.01, lp: 540 });
  }

  playEliminated() {
    if (!this._ready()) return;
    this.duckMusic(1400, 0.34);
    [349, 311, 262, 196].forEach((f, i) => {
      this._tone('triangle', f, f * 0.96, i * 0.12, 0.32, 0.16, { attack: 0.018, lp: 820 });
    });
    this._tone('sine', 130, 82, 0.36, 0.45, 0.18, { attack: 0.02, lp: 420 });
  }

  // ==================== REACCIONES (4 micro-sonidos amortiguados) ====================
  playReactionSend() {
    if (!this._ready()) return;
    this._tone('sine', 360, 520, 0, 0.085, 0.13, { attack: 0.008, lp: 1050 });
  }

  playReaction(id = 'laugh') {
    if (!this._ready()) return;
    if (id === 'laugh') {
      // Risita rebotona en marimba suave
      [440, 523, 466, 587].forEach((f, i) => {
        this._tone('triangle', f, f * 1.06, i * 0.075, 0.09, 0.15, { attack: 0.007, lp: 1150 });
      });
    } else if (id === 'angry') {
      // Gruñido sordo y breve
      this._tone('sawtooth', 165, 118, 0, 0.14, 0.17, { attack: 0.01, lp: 420 });
      this._tone('sawtooth', 148, 102, 0.13, 0.17, 0.17, { attack: 0.01, lp: 380 });
    } else if (id === 'cry') {
      // Suspiro descendente suave y simpatico
      this._tone('sine', 466, 392, 0, 0.17, 0.14, { attack: 0.02, lp: 920 });
      this._tone('sine', 392, 294, 0.16, 0.24, 0.14, { attack: 0.02, lp: 820 });
    } else if (id === 'clap') {
      // 4 palmas calidas amortiguadas
      [0, 0.095, 0.19, 0.29].forEach((at, i) => {
        this._noise(at, 0.065, 0.17 - i * 0.015, 780 + i * 40, 'bandpass', 1.3, false);
        this._woodKnock(360 + i * 18, at, 0.04, 0.08);
      });
    } else {
      this.playClick();
    }
  }

  // ==================== FINAL DE PARTIDA ====================
  playVictory() {
    if (!this._ready()) return;
    this.duckMusic(1700, 0.34);
    const notes = [392, 494, 587, 784];
    notes.forEach((f, i) => {
      this._tone('triangle', f, f, i * 0.095, 0.42, 0.18, { attack: 0.016, lp: 1200 });
    });
    // Acorde calido final
    [392, 494, 587].forEach((f) => {
      this._tone('sine', f, f, 0.34, 0.72, 0.12, { attack: 0.03, lp: 1050 });
    });
  }

  playDefeat() {
    if (!this._ready()) return;
    this.duckMusic(1400, 0.38);
    [349, 330, 294, 247].forEach((f, i) => {
      this._tone('sine', f, f * 0.98, i * 0.13, 0.36, 0.15, { attack: 0.02, lp: 860 });
    });
  }

  playGameOver() {
    if (!this._ready()) return;
    this.duckMusic(1400, 0.4);
    [440, 392, 349].forEach((f, i) => {
      this._tone('sine', f, f, i * 0.12, 0.38, 0.14, { attack: 0.02, lp: 920 });
    });
  }
}

export const sound = new SoundEngine();
