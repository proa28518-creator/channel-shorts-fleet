// Sarajevo, 28 June 1914: "one mistake changed history" — 65 s, the user's Arabic voiceover verbatim
// (words.json from their timestamps), one bright morning look.
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

export const sarajevo: FilmDef = {
  id: 'Sarajevo',
  duration: DURATION,
  words: words as Word[],
  voice: 'sarajevo/voice.wav',
  create: (canvas, o) => Film.create(canvas, o, 'day'),
};
