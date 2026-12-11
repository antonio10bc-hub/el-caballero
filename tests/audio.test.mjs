import { test } from 'node:test';
import assert from 'node:assert/strict';

// Mock minimo de localStorage y Web Audio API para probar SoundEngine en Node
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

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.sampleRate = 44100;
    this.currentTime = 1.0;
    this.destination = { kind: 'dest' };
    this.created = { osc: 0, noise: 0, filters: [], gains: [] };
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  createGain() {
    const g = { gain: makeParam(1), connect: () => {} };
    this.created.gains.push(g);
    return g;
  }
  createBiquadFilter() {
    const f = { type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1), gain: makeParam(0), connect: () => {} };
    this.created.filters.push(f);
    return f;
  }
  createDynamicsCompressor() {
    return {
      threshold: makeParam(-24),
      knee: makeParam(30),
      ratio: makeParam(12),
      attack: makeParam(0.003),
      release: makeParam(0.25),
      connect: () => {},
    };
  }
  createConvolver() {
    return { buffer: null, connect: () => {} };
  }
  createOscillator() {
    this.created.osc += 1;
    return { type: 'sine', frequency: makeParam(440), connect: () => {}, start: () => {}, stop: () => {} };
  }
  createBuffer(channels, length, sampleRate) {
    const data = new Float32Array(length);
    return { channels, length, sampleRate, duration: length / sampleRate, getChannelData: () => data };
  }
  createBufferSource() {
    this.created.noise += 1;
    return { buffer: null, connect: () => {}, start: () => {}, stop: () => {} };
  }
}

globalThis.window = {
  AudioContext: FakeAudioContext,
  addEventListener: () => {},
};
globalThis.document = {
  hidden: false,
  addEventListener: () => {},
};

const { sound } = await import('../js/audio.js');

test('audio: todos los SFX suenan limpios por el bus Nintendo Pop y respetan sfxOn', () => {
  sound.setMasterMuted(false);
  sound.setSfx(true);
  sound.unlock();
  const ctx = sound.ctx;
  assert.ok(ctx, 'debe crear AudioContext');
  assert.equal(sound.sfxFilter.type, 'lowpass');
  assert.ok(sound.sfxFilter.frequency.value >= 8000, 'el bus SFX debe mantener brillo limpio');
  assert.ok(sound.reverb && sound.reverb.buffer, 'debe crear reverb corta y aireada');

  const before = ctx.created.osc;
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

  assert.ok(ctx.created.osc > before + 100, 'todos los SFX deben generar osciladores');

  // Apagar solo SFX no apaga la musica y silencia nuevos SFX
  sound.setSfx(false);
  assert.equal(localStorage.getItem('ec_sfx'), 'off');
  assert.equal(sound.isMusicOn(), true);
  const mutedCount = ctx.created.osc;
  sound.playClick();
  sound.playBomb();
  assert.equal(ctx.created.osc, mutedCount, 'con SFX OFF no deben sonar efectos');
  sound.setSfx(true);
});

test('audio: pistas de musica separadas, persistencia y amortiguacion detras de una puerta', (t) => {
  t.after(() => {
    sound.setMusicTrack(null);
    sound.setMasterMuted(false);
  });
  sound.setMasterMuted(false);
  sound.setMusic(true);
  sound.unlock();
  const ctx = sound.ctx;

  for (const track of ['home', 'lobby', 'briefing', 'board', 'board_tension', 'gameover']) {
    const before = ctx.created.osc;
    sound.setMusicTrack(track);
    assert.equal(sound.activeTrack, track);
    assert.ok(ctx.created.osc > before, `la pista ${track} debe programar notas`);
  }

  // Amortiguacion suave al abrir modales
  const normalCutoff = sound.musicFilter.frequency.value;
  assert.ok(normalCutoff >= 8000, 'en reproduccion normal la musica debe sonar limpia y abierta');
  sound.setMusicMuffled(true);
  assert.ok(sound.musicFilter.frequency.value < normalCutoff, 'al abrir modal debe suavizarse el filtro');
  assert.ok(sound.musicFilter.frequency.value <= 1200, 'el corte de modal debe apartar la musica');
  sound.setMusicMuffled(false);
  assert.ok(sound.musicFilter.frequency.value >= 8000, 'al cerrar modal el filtro vuelve a su brillo normal');

  // Apagar solo musica no apaga SFX
  sound.setMusic(false);
  assert.equal(localStorage.getItem('ec_music'), 'off');
  assert.equal(sound.activeTrack, null);
  assert.equal(sound.isSfxOn(), true);

  // Silencio maestro (simulador) no pisa localStorage
  sound.setMusic(true);
  sound.setSfx(true);
  sound.setMasterMuted(true);
  assert.equal(localStorage.getItem('ec_music'), 'on');
  assert.equal(localStorage.getItem('ec_sfx'), 'on');
  assert.equal(sound.activeTrack, null);

  // Limpiar temporizador de musica para que Node termine limpio
  sound.setMusicTrack(null);
  sound.setMasterMuted(false);
});
