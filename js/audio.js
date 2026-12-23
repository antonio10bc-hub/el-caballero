// Sonido y vibracion de El Caballero. El motor esta en audio-player.js; aqui, que suena en cada momento.
// Musica y efectos se componen y generan con tools/audio (node tools/audio/render.mjs).
import { AudioPlayer } from './audio-player.js';

const STORAGE_VIBRATION = 'ec_vibration';

// Cada peana tiene su motivo de marimba y el tono de sus pasos
const ANIMAL_VOICE = {
  horse: { hoof: 1, motif: [72, 76, 79] },
  frog: { hoof: 0.86, motif: [67, 74] },
  fox: { hoof: 1.14, motif: [76, 79, 83] },
  chicken: { hoof: 1.32, motif: [81, 77, 83] },
  duck: { hoof: 0.94, motif: [71, 69] },
  sheep: { hoof: 0.9, motif: [72, 71, 74] },
  penguin: { hoof: 1.08, motif: [74, 79] },
  cat: { hoof: 1.24, motif: [76, 84] },
  crab: { hoof: 1.4, motif: [74, 76, 74, 79] },
  capybara: { hoof: 0.76, motif: [64, 67] },
};
const voiceOf = (id) => ANIMAL_VOICE[id] || ANIMAL_VOICE.horse;
const SCALE = [72, 74, 76, 79, 81, 84, 86, 88];
const step = (n) => SCALE[Math.max(0, Math.min(SCALE.length - 1, n))];
const REACTIONS = ['laugh', 'angry', 'cry', 'clap'];

class SoundEngine extends AudioPlayer {
  constructor() {
    super({ base: 'assets/audio/', keys: { sfx: 'ec_sfx', music: 'ec_music' } });
    this.vibrationOn = this._readPref(STORAGE_VIBRATION, true);
  }

  setVibration(on) {
    this.vibrationOn = Boolean(on);
    this._writePref(STORAGE_VIBRATION, this.vibrationOn);
  }

  // La vibracion va aparte del sonido: se puede jugar en silencio con vibracion o al reves
  vibrate(ms = 24) {
    if (!this.vibrationOn || typeof navigator === 'undefined') return;
    try {
      navigator.vibrate?.(ms);
    } catch (_) {
      // Bloqueado por el navegador
    }
  }

  // Efecto importante: la musica se aparta mientras suena
  _big(name, ms, amount, opts) {
    this.duckMusic(ms, amount);
    this._fx(name, opts);
  }

  _motif(id, { up = 0, gap = 0.07, at = 0, vol = 0.9 } = {}) {
    voiceOf(id).motif.forEach((m, i) => this._note('marimba', m + up, { at: at + i * gap, vol }));
  }

  // ==================== SALA ====================
  playPlayerJoin() { this._fx('join'); }
  playPlayerLeave() { this._fx('leave'); }
  playAnimalVote(id) { this.playClick(); this._motif(id, { at: 0.02 }); }
  playPeanaChosen(id) {
    this._fx('lock');
    this._motif(id, { up: 12, at: 0.18, gap: 0.08, vol: 0.7 });
  }
  playReorder() { this._fx('drop', { vol: 0.8, jitter: 0.04 }); }
  playDragPick() { this._fx('pick'); }
  playDragTick() { this._fx('key1', { jitter: 0.05 }); }
  playDragDrop() { this._fx('drop'); }
  playGameStart() { this._big('start', 900, 0.45); }

  // ==================== APERTURA ====================
  playBriefingOpen() { this._fx('briefing'); }
  playReadyTick(ready = 1, total = 3, isMine = true) {
    const vol = isMine ? 1 : 0.6;
    if (isMine) this.playClick();
    this._note('marimba', step(ready - 1), { vol });
    this._note('glock', step(ready - 1) + 12, { vol: vol * 0.5, at: 0.02 });
    if (total > 0 && ready >= total) this._fx('allready', { at: 0.12 });
  }
  playRouletteTick(seq = 0, isMine = true) {
    this._note('marimba', step(seq % 6), { vol: isMine ? 0.8 : 0.4 });
    this._fx('key2', { vol: isMine ? 1 : 0.4 });
  }
  playRouletteLock() { this._big('lock', 950, 0.45); }
  playPeanaAppear(id) {
    this._fx('appear');
    this._motif(id, { at: 0.16, vol: 0.7 });
  }
  playBanner() { this._big('banner', 900, 0.5); }

  // ==================== TURNO, BOLSA Y FICHAS ====================
  playTurnIntro() { this._big('turn', 500, 0.6); }
  playBagShake() { this._fx('bag', { jitter: 0.04 }); }
  playTileReveal(kind = 'normal') {
    if (kind === 'bomb') this._fx('revealbomb');
    else if (kind === 'heal' || kind === 'shield') this._fx('revealgood');
    else if (kind === 'reverse' || kind === 'ice' || kind === 'spring') this._fx('revealodd');
    else this._fx('reveal');
  }
  playPeek(opening = true) { this._fx(opening ? 'peekin' : 'peekout'); }
  playTileThrow() { this._fx('throw', { jitter: 0.05 }); }
  playTileIncoming(kind = 'normal') { this._fx(kind === 'bomb' ? 'incomingbomb' : 'incoming'); }
  playTileLand() { this._fx('land', { jitter: 0.05 }); }
  playTilePlace(side = 'right') { this._fx(side === 'left' ? 'placeleft' : 'placeright', { pan: side === 'left' ? -0.3 : 0.3 }); }

  // ==================== DADO Y PEANA ====================
  playDiceRoll() { this._fx(Math.random() < 0.5 ? 'dice1' : 'dice2', { jitter: 0.04 }); }
  playDiceResult(value = 1) {
    this._note('marimba', step(value - 1));
    this._note('glock', step(value - 1) + 12, { at: 0.03, vol: 0.7 });
  }
  playKnightReady() { this._fx('ready'); }
  playHoof(stepNumber = 0, id) { this._fx(stepNumber % 2 ? 'hoof2' : 'hoof1', { rate: voiceOf(id).hoof, jitter: 0.03 }); }
  playStompUp() { this._fx('stompup', { at: 0.03 }); }

  // ==================== IMPACTOS Y CASILLAS ESPECIALES ====================
  playHit() { this._big('hit', 550, 0.55, { jitter: 0.04 }); }
  playBomb() { this._big('bomb', 1200, 0.3); }
  playBombDebris() { this._fx('debris', { jitter: 0.08 }); }
  playSpecial(kind) { this._big(kind, 650, 0.55); }
  playHeartBreak() { this._fx('heart'); }
  playEliminated() { this._big('eliminated', 1300, 0.4); }

  // ==================== REACCIONES Y FINAL ====================
  playReactionSend() { this._fx('send'); }
  playReaction(id = 'laugh') {
    if (REACTIONS.includes(id)) this._fx(id, { jitter: 0.04 });
    else this.playClick();
  }
  playVictory() { this._big('victory', 1900, 0.25); }
  playDefeat() { this._big('defeat', 1500, 0.4); }
  playGameOver() { this._big('over', 1300, 0.4); }
}

export const sound = new SoundEngine();
