// chromatic order, C4 to C5
export const CHARS = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k'];
export const MIN_OCTAVE = -2;
export const MAX_OCTAVE = 2;
export const BASE_MIDI = 60; // the 'a' sample is C4
export const LIVE = 'live';

export const noteNumber = (char, octave) => CHARS.indexOf(char) + 12 * octave;

// the top C maps to 'k' of the base octave, so it uses its own sample
export const toNote = (n, baseOctave = Math.floor(n / 12)) => {
  if (n - 12 * baseOctave === 12) return { char: 'k', octave: baseOctave };
  return { char: CHARS[((n % 12) + 12) % 12], octave: Math.floor(n / 12) };
};

export const pitchClass = ({ char, octave }) =>
  ((noteNumber(char, octave) % 12) + 12) % 12;

export const frequency = (char, octave) =>
  440 * 2 ** ((BASE_MIDI + noteNumber(char, octave) - 69) / 12);
