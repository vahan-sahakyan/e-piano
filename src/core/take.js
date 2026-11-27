import { CHARS, MIN_OCTAVE, noteNumber } from './piano.js';
import { INSTRUMENTS } from '../audio/instruments.js';
import { MIN_BPM, MAX_BPM } from './clock.js';

/**
 * A take is { layers, length, bpm }: layers are lists of notes
 * { time, duration, char, octave, velocity, instrument } in ms, bpm is set
 * when recorded to the grid.
 *
 * URL code: tokens joined by '.', each a type + base36 number.
 * Header 'b' bpm, 'n' length. Each layer starts with 'l0', then events with
 * the delay since the layer's previous event: octave digit + char (lowercase
 * on, uppercase off). 'v' velocity 1-9 and 'i' instrument apply to the
 * note-ons that follow. All of it survives URLSearchParams unescaped.
 */
const VELOCITY_LEVELS = 9;
const TOKEN = /^(\d[a-zA-Z]|[bnliv])([0-9a-z]+)$/;

const toLevel = velocity =>
  Math.min(VELOCITY_LEVELS, Math.max(1, Math.round(velocity * VELOCITY_LEVELS)));

/**
 * Turns recorded events into notes, folding the sustain pedal into note
 * lengths, so layers stay independent of each other's pedal.
 * @param events { time ms, type: 'on' | 'off' | 'pedal', ... } in order
 * @param end ms, notes still sounding there are cut
 */
export const toNotes = (events, end) => {
  const notes = [];
  const open = new Map();
  const pedalHeld = new Set();
  let pedal = false;

  const close = (key, time) => {
    const note = open.get(key);
    if (!note) return;
    open.delete(key);
    pedalHeld.delete(key);
    note.duration = Math.max(0, Math.min(time, end) - note.time);
    notes.push(note);
  };

  events.forEach(({ time, type, on, char, octave, velocity, instrument }) => {
    if (type === 'pedal') {
      pedal = on;
      !pedal && [...pedalHeld].forEach(key => close(key, time));
      return;
    }
    const key = noteNumber(char, octave);
    if (type === 'on') {
      close(key, time);
      if (time < end) {
        open.set(key, { time, duration: 0, char, octave, velocity, instrument });
      }
    } else if (open.has(key)) {
      pedal ? pedalHeld.add(key) : close(key, time);
    }
  });
  [...open.keys()].forEach(key => close(key, end));
  return notes.sort((a, b) => a.time - b.time);
};

// folds notes from several loop passes into one, cut at the loop end
export const wrapNotes = (notes, length) =>
  notes
    .map(note => {
      const time = ((note.time % length) + length) % length;
      return { ...note, time, duration: Math.min(note.duration, length - time) };
    })
    .sort((a, b) => a.time - b.time);

export const encode = ({ layers, length, bpm }) => {
  const tokens = bpm ? [`b${bpm.toString(36)}`] : [];
  tokens.push(`n${Math.round(length).toString(36)}`);

  layers.forEach(notes => {
    tokens.push('l0');
    const events = notes.flatMap(note => {
      const op = `${note.octave - MIN_OCTAVE}${note.char}`;
      const time = Math.round(note.time);
      return [
        { time, op, note },
        { time: time + Math.max(1, Math.round(note.duration)), op: op.toUpperCase() },
      ];
    });
    // releases go first, so a restrike at the same time stays a restrike
    events.sort((a, b) => a.time - b.time || !b.note - !a.note);

    let last = 0;
    let level = VELOCITY_LEVELS;
    let instrument = 0;
    events.forEach(({ time, op, note }) => {
      if (note && toLevel(note.velocity) !== level) {
        level = toLevel(note.velocity);
        tokens.push(`v${level}`);
      }
      if (note && note.instrument !== instrument) {
        instrument = note.instrument;
        tokens.push(`i${instrument}`);
      }
      tokens.push(op + (time - last).toString(36));
      last = time;
    });
  });
  return tokens.join('.');
};

export const decode = code => {
  const layers = [];
  let bpm = null;
  let length = null;
  let layer = null;

  for (const token of code.split('.')) {
    const [, type, raw] = TOKEN.exec(token) ?? [];
    if (!type) return null;
    const value = parseInt(raw, 36);

    if (type === 'b') {
      if (value < MIN_BPM || value > MAX_BPM) return null;
      bpm = value;
    } else if (type === 'n') {
      length = value;
    } else if (type === 'l') {
      layer = { notes: [], open: new Map(), time: 0, level: VELOCITY_LEVELS, instrument: 0 };
      layers.push(layer);
    } else if (!layer) {
      return null;
    } else if (type === 'v') {
      if (value < 1 || value > VELOCITY_LEVELS) return null;
      layer.level = value;
    } else if (type === 'i') {
      if (value >= INSTRUMENTS.length) return null;
      layer.instrument = value;
    } else {
      const char = type[1].toLowerCase();
      if (!CHARS.includes(char)) return null;
      layer.time += value;
      const key = type.toLowerCase();
      if (type[1] === char) {
        layer.open.set(key, {
          time: layer.time,
          duration: 0,
          char,
          octave: +type[0] + MIN_OCTAVE,
          velocity: layer.level / VELOCITY_LEVELS,
          instrument: layer.instrument,
        });
      } else {
        const note = layer.open.get(key);
        if (!note) return null;
        layer.open.delete(key);
        note.duration = layer.time - note.time;
        layer.notes.push(note);
      }
    }
  }
  if (!length || !layers.length) return null;

  return {
    bpm,
    length,
    layers: layers.map(({ notes, open }) => {
      open.forEach(note => notes.push({ ...note, duration: length - note.time }));
      return notes.sort((a, b) => a.time - b.time);
    }),
  };
};
