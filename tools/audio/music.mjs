// Musica de El Caballero: party game tranquilo y soleado. Ukelele, marimba, vibrafono, silbido,
// contrabajo y percusion de mano. Cada pista es una vuelta completa que se repite sin costura.
import { track } from './arranger.mjs';

const UKE = [0.5, 1.5, 2.5, 3.5];

export const TRACKS = {
  // Portada: paseo alegre con silbido y, en el puente, vibrafono
  home: () => track({ bpm: 104, swing: 0.57, seed: 11, chords: ['Cmaj7', 'Em7', 'Fmaj7', 'G6', 'Cmaj7', 'Am7', 'Dm7', 'G7', 'Fmaj7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7', 'Fm6', 'Em7 A7', 'Dm7 G7'] }, (a) => {
    const { S } = a;
    a.bassline([[0, 'r', 1.2], [1.5, '5', 0.45], [2, 'r', 0.9], [3.5, 'a', 0.45]], { gain: 0.8 });
    a.comp(S.uke, UKE, { center: 66, len: 0.32, v: 0.6, gain: 0.5, pan: -0.28 });
    a.comp(S.epiano, [0], { center: 60, len: 2.6, v: 0.38, gain: 0.32, pan: 0.2, from: 8, to: 16 });
    a.melody(S.whistle, 0, ['E5 .5 G5 .5 r .5 E5 .5 r .5 C5 .5 D5 1', 'E5 1.5 B4 .5 r 2', 'A4 .5 C5 .5 r .5 E5 .5 r .5 C5 .5 A4 1', 'B4 1.5 D5 .5 r 2', 'E5 .5 G5 .5 r .5 C6 .5 r .5 B5 .5 G5 1', 'A5 1.5 E5 .5 r 2', 'F5 .5 E5 .5 D5 .5 A4 .5 r .5 C5 .5 D5 1', 'B4 1 G4 .5 r 2.5'], { v: 0.5, gain: 0.52, pan: 0.08 });
    a.melody(S.marimba, 0, ['r 4', 'r 2 G4 .5 B4 .5 D5 1', 'r 4', 'r 2 D5 .5 B4 .5 G4 1', 'r 4', 'r 2 A4 .5 C5 .5 E5 1', 'r 4', 'r 2 B4 .5 D5 .5 F5 1'], { v: 0.55, gain: 0.55, pan: 0.32 });
    a.melody(S.vibes, 8, ['A5 1.5 G5 .5 E5 1 C5 1', 'G5 1.5 E5 .5 B4 2', 'F5 1.5 E5 .5 D5 1 A4 1', 'E5 3 r 1', 'A5 1.5 G5 .5 E5 1 C5 1', 'Ab5 1.5 F5 .5 D5 2', 'G5 1 E5 1 C#5 1 E5 1', 'F5 .5 A5 .5 r .5 B5 .5 r 2'], { v: 0.7, gain: 0.62, pan: 0.1 });
    a.groove(S.kick, [[0, 0.55], [2, 0.45]], { gain: 0.6 });
    a.groove(S.snap, [[1, 0.5], [3, 0.55]], { gain: 0.42, pan: 0.18, send: 0.25 });
    a.groove(S.shaker, [[0, 0.3], [0.5, 0.55], [1, 0.3], [1.5, 0.55], [2, 0.3], [2.5, 0.55], [3, 0.3], [3.5, 0.6]], { gain: 0.5, pan: -0.4 });
    a.groove(S.triangle, [[0, 0.4]], { every: 8, pan: 0.45, send: 0.3 });
  }),

  // Sala: algo mas viva, aire de playa mientras se vota y se ordena la mesa
  lobby: () => track({ bpm: 112, swing: 0.5, seed: 23, chords: ['Fmaj7', 'Dm7', 'Gm7', 'C7', 'Am7', 'D7', 'Gm7', 'C7sus4', 'Bbmaj7', 'C6', 'Am7', 'Dm7', 'Gm7', 'C7', 'F6', 'C7'] }, (a) => {
    const { S } = a;
    a.bassline([[0, 'r', 1.4], [1.5, '5', 0.45], [2, '5', 1.2], [3.5, 'r', 0.45]], { gain: 0.8 });
    a.comp(S.uke, [0.5, 1, 2, 2.5, 3.5], { center: 66, len: 0.3, v: 0.55, gain: 0.46, pan: -0.3 });
    a.melody(S.marimba, 0, ['C5 .5 F5 .5 A5 .5 r .5 G5 .5 r .5 F5 1', 'r .5 D5 .5 F5 .5 r .5 E5 1 D5 1', 'Bb4 .5 D5 .5 G5 .5 r .5 F5 .5 r .5 D5 1', 'E5 1.5 C5 .5 r 2', 'C5 .5 E5 .5 A5 .5 r .5 G5 .5 r .5 E5 1', 'F#5 1.5 D5 .5 r 1 A5 1', 'Bb5 .5 A5 .5 G5 .5 r .5 D5 .5 r .5 F5 1', 'G5 2 r 2'], { v: 0.8, gain: 0.8, pan: 0.14 });
    a.melody(S.whistle, 8, ['D5 1 F5 1 A5 1.5 G5 .5', 'G5 1.5 E5 .5 C5 2', 'C5 1 E5 1 G5 1.5 E5 .5', 'F5 1.5 D5 .5 A4 2', 'Bb4 1 D5 1 F5 1.5 D5 .5', 'E5 1 G5 1 Bb5 1 G5 1', 'A5 1.5 F5 .5 C5 2', 'r 4'], { v: 0.5, gain: 0.5, pan: 0.05 });
    a.melody(S.marimba, 15, ['r 2 C5 .5 D5 .5 E5 .5 G5 .5'], { v: 0.7, gain: 0.7, pan: 0.14 });
    a.comp(S.vibes, [0], { center: 67, len: 3, v: 0.4, gain: 0.22, pan: 0.35, from: 8 });
    a.groove(S.kick, [[0, 0.55], [1.5, 0.3], [2, 0.5]], { gain: 0.58 });
    a.groove(S.rim, [[0, 0.4], [1.5, 0.5], [3, 0.5]], { gain: 0.5, pan: 0.2, every: 2 });
    a.groove(S.rim, [[1, 0.5], [2, 0.45]], { gain: 0.5, pan: 0.2, every: 2, on: 1 });
    a.groove(S.shaker, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => [b, b % 1 ? 0.5 : 0.32]), { gain: 0.52, pan: -0.38 });
    a.groove((v) => S.bongo(330, v), [[2.5, 0.45], [3, 0.55]], { gain: 0.42, pan: 0.38 });
    a.groove((v) => S.bongo(245, v), [[3.5, 0.55]], { gain: 0.42, pan: 0.38 });
  }),

  // ¿Listos?: todo de puntillas, con chasquidos
  briefing: () => track({ bpm: 100, swing: 0.58, seed: 31, chords: ['Am7', 'D9', 'Am7', 'D9', 'Fmaj7', 'G6', 'Am7', 'E7'] }, (a) => {
    const { S } = a;
    a.bassline([[0, 'r', 0.8], [1.5, '5', 0.4], [2.5, '8', 0.4], [3, '5', 0.7]], { gain: 0.85 });
    a.comp(S.pizz, [1, 2.5], { center: 64, v: 0.6, gain: 0.55, pan: -0.25, roll: 0 });
    a.melody(S.vibes, 0, ['E5 .5 r .5 G5 .5 A5 .5 r 2', 'r 2 F#5 .5 E5 .5 C5 1', 'E5 .5 r .5 G5 .5 A5 .5 r .5 C6 1.5', 'B5 .5 A5 .5 F#5 1 r 2', 'A5 .5 r .5 G5 .5 E5 .5 r 2', 'B5 .5 r .5 A5 .5 G5 .5 r 2', 'C6 1 A5 .5 E5 .5 r 2', 'G#4 .5 B4 .5 D5 .5 E5 .5 r 2'], { v: 0.65, gain: 0.6, pan: 0.15 });
    a.groove(S.snap, [[1, 0.6], [3, 0.65]], { gain: 0.55, send: 0.35, pan: 0.1 });
    a.groove(S.hat, [[0, 0.3], [1, 0.25], [1.5, 0.4], [2, 0.3], [3, 0.25], [3.5, 0.4]], { gain: 0.4, pan: -0.35 });
    a.groove(S.kick, [[0, 0.45]], { gain: 0.5 });
  }),

  // Partida: la que mas se oye. Relajada, con huecos para hablar por encima
  board: () => track({ bpm: 98, swing: 0.6, seed: 43, chords: ['G6', 'Em7', 'Cmaj7', 'D7sus4', 'G6', 'Bm7', 'Am7', 'D7', 'Cmaj7', 'Bm7', 'Am7', 'G6', 'Cmaj7', 'Cm6', 'Bm7 E7', 'Am7 D7'] }, (a) => {
    const { S } = a;
    a.bassline([[0, 'r', 1.3], [1.5, 'r', 0.4], [2, '5', 1], [3.5, 'a', 0.4]], { gain: 0.8 });
    a.comp(S.uke, [1, 2.5, 3], { center: 65, len: 0.32, v: 0.5, gain: 0.44, pan: -0.3 });
    a.comp(S.epiano, [0], { center: 60, len: 3, v: 0.34, gain: 0.3, pan: 0.25 });
    a.melody(S.marimba, 0, ['D5 .5 r .5 B4 .5 D5 .5 r 2', 'E5 .5 r .5 D5 .5 B4 .5 r 2', 'G4 .5 r .5 B4 .5 E5 .5 r .5 D5 1.5', 'r 4', 'D5 .5 r .5 B4 .5 D5 .5 r .5 G5 1.5', 'F#5 .5 r .5 D5 .5 B4 .5 r 2', 'C5 .5 r .5 E5 .5 G5 .5 r .5 E5 1.5', 'D5 1 r 3'], { v: 0.7, gain: 0.72, pan: 0.12 });
    a.melody(S.vibes, 8, ['E5 1.5 G5 .5 B5 2', 'A5 1.5 F#5 .5 D5 2', 'C5 1.5 E5 .5 G5 2', 'D5 3 r 1', 'E5 1.5 G5 .5 B5 2', 'C6 1 G5 1 Eb5 2', 'D5 1 F#5 1 G#5 1 B5 1', 'A5 .5 r .5 F#5 .5 D5 .5 r 2'], { v: 0.6, gain: 0.52, pan: 0.12 });
    a.groove(S.kick, [[0, 0.5], [2.5, 0.35]], { gain: 0.55 });
    a.groove(S.brush, [[1, 0.42], [3, 0.46]], { gain: 0.5, pan: 0.08 });
    a.groove(S.shaker, [[0, 0.28], [0.5, 0.45], [1, 0.28], [1.5, 0.45], [2, 0.28], [2.5, 0.45], [3, 0.28], [3.5, 0.5]], { gain: 0.42, pan: -0.38 });
    a.groove((v) => S.block(880, v), [[3.5, 0.4]], { gain: 0.32, pan: 0.42, every: 4, on: 3 });
    a.groove((v) => S.block(1100, v), [[3, 0.4]], { gain: 0.32, pan: 0.42, every: 4, on: 3 });
  }),

  // Recta final: misma banda, mas pasos y bongos; picara, sin agobiar
  board_tension: () => track({ bpm: 120, swing: 0.5, seed: 57, chords: ['Em7', 'Em7', 'Am7', 'B7', 'Em7', 'Cmaj7', 'Am7', 'B7', 'Cmaj7', 'D6', 'Em7', 'Em7', 'Am7', 'Bm7', 'Cmaj7', 'B7'] }, (a) => {
    const { S } = a;
    a.bassline([[0, 'r', 0.7], [1, 'r', 0.35], [1.5, '5', 0.4], [2, '8', 0.7], [3, '5', 0.4], [3.5, 'a', 0.4]], { gain: 0.78 });
    a.comp(S.pizz, [0.5, 1.5, 2.5, 3.5], { center: 64, v: 0.6, gain: 0.5, pan: -0.28, roll: 0 });
    a.melody(S.marimba, 0, ['E5 .5 r .5 G5 .5 E5 .5 r 1 B4 1', 'r 4', 'C5 .5 r .5 E5 .5 C5 .5 r 1 A4 1', 'D#5 1 F#5 1 r 2', 'E5 .5 r .5 G5 .5 B5 .5 r 1 G5 1', 'E5 1 G5 1 r 2', 'A5 .5 r .5 G5 .5 E5 .5 r 1 C5 1', 'B4 1 D#5 1 r 2', 'G5 1.5 E5 .5 r 2', 'A5 1.5 F#5 .5 r 2', 'B5 1 G5 1 E5 2', 'r 4', 'C5 .5 E5 .5 A5 1 r 2', 'D5 .5 F#5 .5 B5 1 r 2', 'G5 1 E5 1 C5 2', 'B4 .5 D#5 .5 F#5 .5 A5 .5 r 2'], { v: 0.8, gain: 0.78, pan: 0.12 });
    a.comp(S.vibes, [0], { center: 69, len: 3.4, v: 0.4, gain: 0.2, pan: 0.35, from: 8 });
    a.groove(S.kick, [[0, 0.6], [2, 0.5], [2.5, 0.35]], { gain: 0.6 });
    a.groove(S.rim, [[1, 0.55], [3, 0.6]], { gain: 0.6, pan: 0.1 });
    a.groove(S.shaker, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => [b, b % 1 ? 0.55 : 0.35]), { gain: 0.5, pan: -0.4 });
    a.groove((v) => S.bongo(340, v), [[0.5, 0.4], [1.5, 0.5], [2, 0.35], [3, 0.5]], { gain: 0.42, pan: 0.38 });
    a.groove((v) => S.bongo(250, v), [[2.5, 0.5], [3.5, 0.55]], { gain: 0.42, pan: 0.38 });
  }),

  // Final: palmas y sonrisa
  gameover: () => track({ bpm: 110, swing: 0.6, seed: 71, chords: ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7', 'G6', 'C6', 'C6 G7'] }, (a) => {
    const { S } = a;
    a.bassline([[0, 'r', 0.9], [1, '5', 0.8], [2, '8', 0.9], [3, '5', 0.8]], { gain: 0.8 });
    a.comp(S.uke, UKE, { center: 66, len: 0.32, v: 0.62, gain: 0.52, pan: -0.28 });
    const tune = ['A5 .5 G5 .5 A5 .5 C6 .5 r .5 A5 .5 G5 1', 'G5 .5 E5 .5 G5 .5 B5 .5 r .5 G5 .5 E5 1', 'F5 .5 E5 .5 F5 .5 A5 .5 r .5 F5 .5 D5 1', 'E5 1.5 G5 .5 r 2', 'A5 .5 G5 .5 A5 .5 C6 .5 r .5 D6 .5 C6 1', 'B5 1 G5 1 D5 1 G5 1', 'E5 .5 G5 .5 C6 1 r 2', 'r 4'];
    a.melody(S.marimba, 0, tune, { v: 0.8, gain: 0.72, pan: 0.15 });
    a.melody(S.whistle, 0, tune, { v: 0.42, gain: 0.34, pan: -0.05 });
    a.melody(S.glock, 6, ['r 2 G5 .5 C6 .5 E6 1', 'r 2 D6 .5 B5 .5 G5 1'], { v: 0.5, gain: 0.5, pan: 0.35 });
    a.groove(S.kick, [[0, 0.6], [2, 0.55]], { gain: 0.6 });
    a.groove(S.clap, [[1, 0.5], [3, 0.55]], { gain: 0.34, send: 0.3 });
    a.groove(S.shaker, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => [b, b % 1 ? 0.55 : 0.3]), { gain: 0.5, pan: -0.4 });
  }),
};
