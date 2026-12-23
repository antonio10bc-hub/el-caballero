// Reproductor de audio comun a El Caballero y Cubilete (mismo archivo en los dos repositorios).
// Los sonidos se generan con tools/audio/render.mjs: un archivo con todos los efectos y un bucle por pista.
import { LOOPS, LOOP_PAD, SPRITE, SPRITE_MARK } from './audio-data.js';

const MUSIC_LEVEL = 0.62;
const MASTER_LEVEL = 0.8; // deja aire: el compresor sube el volumen por su cuenta
const OPEN_HZ = 18000;
const MUFFLED_HZ = 950;
const KEEP_DECODED = 2; // pistas descodificadas a la vez: cada una ocupa unos 13 MB de memoria

export class AudioPlayer {
  // base: carpeta de los archivos. keys: donde se guardan los ajustes { sfx, music }
  constructor({ base, keys }) {
    this.base = base;
    this.keys = keys;
    this.ctx = null;
    this.sfxOn = this._readPref(keys.sfx, true);
    this.musicOn = this._readPref(keys.music, true);
    this.masterMuted = false;
    this.pageHidden = typeof document !== 'undefined' && document.hidden;
    this.desiredTrack = null;
    this.activeTrack = null;
    this.voice = null; // pista que suena: { name, source, gain }
    this.tracks = new Map(); // nombre -> promesa de la pista descodificada
    this.musicMuffled = false;
    this.duckAmount = 1;
    this.duckUntil = 0;
    this.sprite = null;
    this.spriteOffset = 0;
    this.played = 0; // cuantos efectos se han pedido (lo usa el toque por defecto de los botones)
    this.lastAt = new Map();
    this._bindLifecycle();
  }

  _readPref(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === 'off') return false;
      if (v === 'on') return true;
    } catch (_) {
      // Sin localStorage
    }
    return fallback;
  }

  _writePref(key, on) {
    try {
      localStorage.setItem(key, on ? 'on' : 'off');
    } catch (_) {
      // Sin localStorage
    }
  }

  _bindLifecycle() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    // Los efectos se bajan en cuanto la pagina esta libre, para que el primer toque ya suene
    const preload = () => this._loadSprite();
    if (window.requestIdleCallback) window.requestIdleCallback(preload, { timeout: 1500 });
    else setTimeout(preload, 400);

    const gesture = () => this.unlock();
    for (const ev of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(ev, gesture, { passive: true, capture: true });

    // Todos los botones suenan: si al pulsar uno nadie ha pedido un sonido, suena el toque normal
    window.addEventListener(
      'click',
      (e) => {
        if (!e.isTrusted) return; // solo pulsaciones de verdad
        const el = e.target?.closest?.('button, a[href], [role="button"], summary, select, label');
        if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
        const before = this.played;
        setTimeout(() => {
          if (this.played === before) this.playClick();
        }, 0);
      },
      { capture: true }
    );

    document.addEventListener('visibilitychange', () => {
      this.pageHidden = document.hidden;
      if (!this.ctx) return;
      clearTimeout(this._suspendTimer);
      this._applyMasterGain();
      if (this.pageHidden) {
        // Tras el fundido se para el audio: en segundo plano no gasta bateria
        this._suspendTimer = setTimeout(() => {
          if (this.pageHidden && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
        }, 400);
      } else {
        // iOS deja el audio en "interrupted" tras una llamada o al volver de otra app
        if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
        this._syncMusic();
      }
    });
  }

  _ensureGraph() {
    if (this.ctx) return true;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    const ctx = (this.ctx = new Ctx());

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.masterMuted || this.pageHidden ? 0 : MASTER_LEVEL;
    // Solo frena los picos cuando coinciden varios sonidos fuertes
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -9;
    this.compressor.knee.value = 6;
    this.compressor.ratio.value = 8;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.16;
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = MUSIC_LEVEL;
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = OPEN_HZ;
    this.musicBus.connect(this.musicFilter);
    this.musicFilter.connect(this.compressor);

    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.compressor);
    // Una pizca de sala para que los efectos no suenen pegados al altavoz
    if (ctx.createConvolver) {
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this._room(0.38);
      const send = ctx.createGain();
      send.gain.value = 0.16;
      this.sfxBus.connect(send);
      send.connect(this.reverb);
      this.reverb.connect(this.compressor);
    }
    return true;
  }

  _room(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        low += (0.75 - 0.55 * k) * (Math.random() * 2 - 1 - low); // la cola se va oscureciendo
        d[i] = i < 200 ? 0 : low * (1 - k) ** 3;
      }
    }
    return buf;
  }

  unlock() {
    if (!this._ensureGraph()) return false;
    if (this.ctx.state !== 'running' && !this.pageHidden) {
      this.ctx
        .resume()
        .then(() => this._syncMusic())
        .catch(() => {});
    }
    this._loadSprite();
    this._syncMusic();
    return true;
  }

  // ==================== CARGA ====================
  // Se descodifica con un contexto aparte: no hace falta esperar al primer toque
  async _decode(file) {
    const res = await fetch(`${this.base}${file}`);
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    const data = await res.arrayBuffer();
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = Offline ? new Offline(1, 1, this.ctx?.sampleRate || 44100) : this.ctx;
    return new Promise((ok, no) => ctx.decodeAudioData(data, ok, no)?.catch?.(no));
  }

  _loadSprite() {
    if (!this.spriteLoad) {
      this.spriteLoad = this._decode('sfx.m4a').then(
        (buffer) => {
          // Cada navegador anade un retraso distinto al descodificar: se mide con el pitido del principio
          const d = buffer.getChannelData(0);
          const end = Math.min(d.length, Math.floor(buffer.sampleRate * 0.28));
          let i = 0;
          while (i < end && Math.abs(d[i]) < 0.3) i++;
          this.spriteOffset = i < end ? i / buffer.sampleRate - SPRITE_MARK : 0;
          this.sprite = buffer;
        },
        () => {
          this.spriteLoad = null; // sin red: se reintenta en el siguiente toque
        }
      );
    }
    return this.spriteLoad;
  }

  _loadTrack(name) {
    let load = this.tracks.get(name);
    if (load) this.tracks.delete(name);
    else {
      load = this._decode(`music-${name}.m4a`);
      load.catch(() => this.tracks.delete(name));
    }
    this.tracks.set(name, load); // la ultima usada, al final
    for (const old of [...this.tracks.keys()].slice(0, -KEEP_DECODED)) this.tracks.delete(old);
    return load;
  }

  // ==================== AJUSTES ====================
  _applyMasterGain() {
    if (this.ctx) this._glide(this.masterGain.gain, this.masterMuted || this.pageHidden ? 0 : MASTER_LEVEL, 0.05);
  }

  _glide(param, value, tc) {
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, tc);
  }

  setSfx(on) {
    this.sfxOn = Boolean(on);
    this._writePref(this.keys.sfx, this.sfxOn);
  }

  isSfxOn() {
    return this.sfxOn;
  }

  setMusic(on) {
    this.musicOn = Boolean(on);
    this._writePref(this.keys.music, this.musicOn);
    this._syncMusic();
  }

  isMusicOn() {
    return this.musicOn;
  }

  setMasterMuted(muted) {
    this.masterMuted = Boolean(muted);
    this._applyMasterGain();
    this._syncMusic();
  }

  // ==================== MUSICA ====================
  setMusicTrack(name) {
    this.desiredTrack = name && LOOPS[name] ? name : null;
    this._syncMusic();
  }

  // Con una ventana abierta encima, la musica suena como detras de una puerta
  setMusicMuffled(muffled) {
    if (this.musicMuffled === Boolean(muffled)) return;
    this.musicMuffled = Boolean(muffled);
    this._musicDynamics(0.12);
  }

  // Baja la musica un momento para que destaque un efecto importante
  duckMusic(ms = 800, amount = 0.45) {
    if (!this.voice) return;
    this.duckAmount = Math.min(this.duckAmount, amount);
    this.duckUntil = Math.max(this.duckUntil, performance.now() + ms);
    this._musicDynamics(0.04);
    clearTimeout(this.duckTimer);
    this.duckTimer = setTimeout(() => {
      this.duckAmount = 1;
      this._musicDynamics(0.3);
    }, this.duckUntil - performance.now());
  }

  _musicDynamics(tc) {
    if (!this.ctx) return;
    this._glide(this.musicBus.gain, MUSIC_LEVEL * (this.musicMuffled ? 0.6 : 1) * this.duckAmount, tc);
    this._glide(this.musicFilter.frequency, this.musicMuffled ? MUFFLED_HZ : OPEN_HZ, tc);
  }

  _syncMusic() {
    if (this.pageHidden) return; // al volver sigue por donde iba
    const want = this.musicOn && !this.masterMuted && this.ctx?.state === 'running' ? this.desiredTrack : null;
    if (this.activeTrack === want) return;
    this.activeTrack = want;
    if (this.voice) {
      const { source, gain } = this.voice;
      this._glide(gain.gain, 0, 0.14);
      source.stop(this.ctx.currentTime + 0.9);
      this.voice = null;
    }
    if (!want) return;
    this._loadTrack(want).then(
      (buffer) => {
        if (this.activeTrack !== want || this.voice) return;
        const source = this.ctx.createBufferSource();
        const gain = this.ctx.createGain();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = LOOP_PAD;
        source.loopEnd = LOOP_PAD + LOOPS[want];
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(this.musicBus);
        this._glide(gain.gain, 1, 0.12);
        source.start(this.ctx.currentTime + 0.03, LOOP_PAD);
        this.voice = { name: want, source, gain };
      },
      () => {
        if (this.activeTrack === want) this.activeTrack = null; // se reintenta al siguiente toque
      }
    );
  }

  // ==================== EFECTOS ====================
  // rate: tono (1 = original). jitter: variacion al azar para que repetir no canse
  _fx(name, { vol = 1, rate = 1, at = 0, pan = 0, jitter = 0 } = {}) {
    this.played += 1;
    const part = SPRITE[name];
    if (!part || !this.sfxOn || this.masterMuted || this.pageHidden) return;
    if (!this.unlock() || !this.sprite) return;
    if (this.ctx.state !== 'running') {
      // Primer toque: el audio tarda un instante en despertar
      const asked = performance.now();
      this.ctx.resume().then(() => performance.now() - asked < 350 && this._voice(part, vol, rate, at, pan, jitter)).catch(() => {});
      return;
    }
    // El mismo efecto dos veces a la vez solo sube el volumen: se deja uno
    const now = this.ctx.currentTime + at;
    if (Math.abs(now - (this.lastAt.get(name) ?? -1)) < 0.02) return;
    this.lastAt.set(name, now);
    this._voice(part, vol, rate, at, pan, jitter);
  }

  _voice([start, dur], vol, rate, at, pan, jitter) {
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = this.sprite;
    source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    gain.gain.value = vol;
    source.connect(gain);
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      gain.connect(p);
      p.connect(this.sfxBus);
    } else gain.connect(this.sfxBus);
    source.start(this.ctx.currentTime + at, Math.max(0, start + this.spriteOffset), dur + 0.02);
  }

  // Nota afinada (midi) de marimba o glockenspiel
  _note(inst, midi, opts = {}) {
    const [lo, hi] = inst === 'glock' ? [84, 96] : [72, 84];
    const root = midi - lo < hi - midi ? lo : hi;
    this._fx(`${inst}${root}`, { ...opts, rate: 2 ** ((midi - root) / 12) });
  }

  // ==================== INTERFAZ ====================
  // Tres teclas parecidas que se alternan: pulsar seguido suena a tap-tap, no a repeticion
  playClick() {
    this.tapIdx = ((this.tapIdx ?? -1) + 1) % 3;
    this._fx(`tap${this.tapIdx + 1}`, { jitter: 0.012 });
  }

  playKeyTick() {
    this._fx(Math.random() < 0.5 ? 'key1' : 'key2', { jitter: 0.03 });
  }

  playConfirm() {
    this._fx('confirm');
  }

  playBack() {
    this._fx('back');
  }

  playToggle(on = true) {
    this._fx(on ? 'on' : 'off');
  }

  playModalOpen() {
    this._fx('open');
  }

  playModalClose() {
    this._fx('close');
  }

  playPageFlip() {
    this._fx('page', { jitter: 0.04 });
  }

  playOptionSelect() {
    this._fx('select');
  }

  playError() {
    this._fx('error');
  }

  playToast() {
    this._fx('toast');
  }
}
