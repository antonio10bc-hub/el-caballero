import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// Mock minimo de localStorage, fetch y Web Audio API para probar el sonido en Node
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

function makeParam(initial = 0) {
  return {
    value: initial,
    events: [],
    setValueAtTime(v, t) { this.value = v; this.events.push(['set', v, t]); },
    linearRampToValueAtTime(v, t) { this.value = v; this.events.push(['lin', v, t]); },
    exponentialRampToValueAtTime(v, t) { this.value = v; this.events.push(['exp', v, t]); },
    setTargetAtTime(v, t, tc) { this.value = v; this.events.push(['target', v, t, tc]); },
    setValueCurveAtTime(curve, t, d) { this.events.push(['curve', curve.length, t, d]); },
    cancelScheduledValues(t) { this.events.push(['cancel', t]); },
  };
}

// Audio descodificado de mentira: el pitido de referencia llega 20 ms tarde, como en algunos navegadores
const DECODE_DELAY = 0.02;
const RATE = 1000;
const fakeBuffer = () => {
  const data = new Float32Array(RATE * 70);
  data[Math.round((SPRITE_MARK + DECODE_DELAY) * RATE)] = 0.8;
  return { sampleRate: RATE, getChannelData: () => data };
};

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.sampleRate = 44100;
    this.currentTime = 1;
    this.destination = {};
    this.started = [];
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  createGain() { return { gain: makeParam(1), connect() {} }; }
  createBiquadFilter() { return { type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1), connect() {} }; }
  createDynamicsCompressor() {
    return { threshold: makeParam(), knee: makeParam(), ratio: makeParam(), attack: makeParam(), release: makeParam(), connect() {} };
  }
  createStereoPanner() { return { pan: makeParam(), connect() {} }; }
  createConvolver() { return { buffer: null, connect() {} }; }
  createBuffer(channels, length, sampleRate) {
    const data = new Float32Array(length);
    return { sampleRate, getChannelData: () => data };
  }
  createBufferSource() {
    const src = {
      buffer: null, loop: false, playbackRate: makeParam(1), connect() {},
      start: (at, offset, dur) => { this.started.push({ src, at, offset, dur }); },
      stop: () => { src.stopped = true; },
    };
    return src;
  }
  decodeAudioData(data, ok) { ok(fakeBuffer()); }
}

const fetched = [];
globalThis.fetch = async (url) => {
  fetched.push(url);
  return { ok: existsSync(new URL(`../${url}`, import.meta.url)), arrayBuffer: async () => new ArrayBuffer(8) };
};
const listeners = {};
globalThis.window = {
  AudioContext: FakeAudioContext,
  OfflineAudioContext: FakeAudioContext,
  addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
};
globalThis.document = { hidden: false, addEventListener: () => {} };

const { SPRITE, SPRITE_MARK, LOOPS, LOOP_PAD } = await import('../js/audio-data.js');
const { sound } = await import('../js/audio.js');
const settle = () => new Promise((r) => setTimeout(r, 5));

test('audio: todos los SFX suenan desde el archivo de efectos y respetan sfxOn', async () => {
  sound.setSfx(true);
  sound.unlock();
  await sound.spriteLoad;
  const ctx = sound.ctx;
  assert.ok(sound.reverb.buffer, 'debe crear la sala corta de los efectos');
  assert.ok(Math.abs(sound.spriteOffset - DECODE_DELAY) < 0.002, 'mide el retraso de descodificar');
  const asked = new Set();
  const fx = sound._fx;
  sound._fx = function (name, opts) { asked.add(name); return fx.call(this, name, opts); };

  sound.playClick();
  sound.playConfirm();
  sound.playBack();
  sound.playToggle(true);
  sound.playToggle(false);
  sound.playModalOpen();
  sound.playModalClose();
  sound.playPageFlip();
  sound.playKeyTick();
  sound.playOptionSelect();
  sound.playError();
  sound.playToast();
  sound.playPlayerJoin();
  sound.playPlayerLeave();
  for (const a of ['horse', 'frog', 'fox', 'chicken', 'duck', 'sheep', 'penguin', 'cat', 'crab', 'capybara']) {
    sound.playAnimalVote(a);
    sound.playPeanaChosen(a);
    sound.playPeanaAppear(a);
    sound.playHoof(0, a);
    sound.playHoof(1, a);
  }
  sound.playReorder();
  sound.playDragPick();
  sound.playDragTick();
  sound.playDragDrop();
  sound.playGameStart();
  sound.playBriefingOpen();
  sound.playReadyTick(1, 3, true);
  sound.playReadyTick(3, 3, false);
  sound.playRouletteTick(0, true);
  sound.playRouletteTick(1, false);
  sound.playRouletteLock();
  sound.playBanner();
  sound.playTurnIntro();
  sound.playBagShake();
  for (const k of ['normal', 'bomb', 'reverse', 'shield', 'heal', 'ice', 'spring']) {
    sound.playTileReveal(k);
    sound.playTileIncoming(k);
  }
  sound.playPeek(true);
  sound.playPeek(false);
  sound.playTileThrow();
  sound.playTileLand();
  sound.playTilePlace('left');
  sound.playTilePlace('right');
  sound.playDiceRoll();
  sound.playDiceResult(4);
  sound.playKnightReady();
  sound.playStompUp();
  sound.playHit();
  sound.playBomb();
  sound.playBombDebris();
  for (const sp of ['reverse', 'shield', 'heal', 'ice', 'spring']) sound.playSpecial(sp);
  sound.playHeartBreak();
  sound.playEliminated();
  sound.playReactionSend();
  for (const r of ['laugh', 'angry', 'cry', 'clap']) sound.playReaction(r);
  sound.playVictory();
  sound.playDefeat();
  sound.playGameOver();

  delete sound._fx;

  const missing = [...asked].filter((n) => !SPRITE[n]);
  assert.deepEqual(missing, [], 'cada efecto pedido existe en el archivo');
  for (let i = 0; i < 2; i++) sound.playClick();
  const unused = Object.keys(SPRITE).filter((n) => !asked.has(n) && !/^(tap|key|dice|marimba|glock)/.test(n));
  assert.deepEqual(unused, [], 'no se descargan efectos que nadie usa');
  assert.ok(ctx.started.length > 60);

  // Apagar solo SFX no apaga la musica y silencia nuevos SFX
  sound.setSfx(false);
  assert.equal(localStorage.getItem('ec_sfx'), 'off');
  assert.equal(sound.isMusicOn(), true);
  const count = ctx.started.length;
  sound.playClick();
  sound.playBomb();
  assert.equal(ctx.started.length, count, 'con SFX OFF no deben sonar efectos');
  sound.setSfx(true);
});

test('audio: un boton sin sonido propio hace el toque normal; uno con sonido no lo repite', async () => {
  const click = listeners.click[0];
  const target = (disabled = false) => ({ closest: () => ({ disabled, getAttribute: () => null }) });
  const count = () => sound.played;
  let before = count();
  click({ isTrusted: true, target: target() });
  await settle();
  assert.equal(count(), before + 1);
  before = count();
  click({ isTrusted: true, target: target() });
  sound.playConfirm();
  await settle();
  assert.equal(count(), before + 1);
  before = count();
  click({ isTrusted: true, target: target(true) });
  await settle();
  assert.equal(count(), before, 'un boton apagado no suena');
});

test('audio: pistas de musica en bucle, persistencia y amortiguacion detras de una puerta', async () => {
  sound.setMusic(true);
  sound.unlock();
  const ctx = sound.ctx;

  for (const track of ['home', 'lobby', 'briefing', 'board', 'board_tension', 'gameover']) {
    sound.setMusicTrack(track);
    await settle();
    assert.equal(sound.activeTrack, track);
    assert.equal(sound.voice?.name, track);
    assert.ok(fetched.includes(`assets/audio/music-${track}.m4a`));
    const { src } = ctx.started.at(-1);
    assert.equal(src.loop, true);
    assert.ok(Math.abs(src.loopEnd - src.loopStart - LOOPS[track]) < 1e-9);
    assert.equal(src.loopStart, LOOP_PAD);
  }
  assert.ok(sound.tracks.size <= 2, 'no acumula pistas en memoria');

  // Cambiar rapido de pista: solo suena la ultima
  sound.setMusicTrack('home');
  sound.setMusicTrack('board');
  await settle();
  assert.equal(sound.voice.name, 'board');

  assert.ok(sound.musicFilter.frequency.value >= 8000);
  sound.setMusicMuffled(true);
  assert.ok(sound.musicFilter.frequency.value <= 1200, 'el corte de modal debe apartar la musica');
  sound.setMusicMuffled(false);
  assert.ok(sound.musicFilter.frequency.value >= 8000);

  // Apagar solo musica no apaga SFX
  const playing = sound.voice.source;
  sound.setMusic(false);
  assert.equal(localStorage.getItem('ec_music'), 'off');
  assert.equal(sound.activeTrack, null);
  assert.equal(playing.stopped, true);
  assert.equal(sound.isSfxOn(), true);

  // Silencio maestro (simulador) no pisa localStorage
  sound.setMusic(true);
  sound.setMasterMuted(true);
  assert.equal(localStorage.getItem('ec_music'), 'on');
  assert.equal(sound.activeTrack, null);
  sound.setMusicTrack(null);
  sound.setMasterMuted(false);
});
