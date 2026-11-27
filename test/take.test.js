import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toNotes, wrapNotes, encode, decode } from '../src/core/take.js';

const event = (time, type, char, octave = 0, extra = {}) => ({
  time,
  type,
  char,
  octave,
  velocity: 1,
  instrument: 0,
  ...extra,
});
const pedal = (time, on) => ({ time, type: 'pedal', on });

describe('toNotes', () => {
  it('folds the sustain pedal into note lengths', () => {
    const notes = toNotes(
      [
        event(0, 'on', 'a'),
        pedal(100, true),
        event(200, 'off', 'a'),
        event(300, 'on', 's', 1),
        event(400, 'off', 's', 1),
        pedal(900, false),
      ],
      1000
    );
    assert.deepEqual(notes.map(n => [n.char, n.time, n.duration]), [
      ['a', 0, 900],
      ['s', 300, 600],
    ]);
  });

  it('cuts notes at the end and drops later ones', () => {
    const notes = toNotes(
      [event(950, 'on', 'k'), event(1200, 'off', 'k'), event(1100, 'on', 'a')],
      1000
    );
    assert.deepEqual(notes.map(n => [n.char, n.duration]), [['k', 50]]);
  });

  it('ends a note when it is struck again', () => {
    const notes = toNotes([event(0, 'on', 'a'), event(300, 'on', 'a')], 1000);
    assert.deepEqual(notes.map(n => [n.time, n.duration]), [
      [0, 300],
      [300, 700],
    ]);
  });

  it('skips releases of notes struck before recording', () => {
    assert.deepEqual(toNotes([event(10, 'off', 'a')], 1000), []);
  });
});

describe('wrapNotes', () => {
  it('folds later passes into the loop, cut at its end', () => {
    const [note] = wrapNotes([{ ...event(1900), duration: 300 }], 1000);
    assert.equal(note.time, 900);
    assert.equal(note.duration, 100);
  });

  it('wraps notes played just before the loop start to its end', () => {
    const [note] = wrapNotes([{ ...event(-20), duration: 10 }], 1000);
    assert.equal(note.time, 980);
  });
});

describe('encode and decode', () => {
  const take = {
    bpm: 120,
    length: 1000,
    layers: [
      [
        { time: 0, duration: 900, char: 'a', octave: 0, velocity: 1, instrument: 0 },
        { time: 300, duration: 600, char: 's', octave: 1, velocity: 5 / 9, instrument: 3 },
      ],
      [{ time: 900, duration: 100, char: 'k', octave: -2, velocity: 1, instrument: 0 }],
    ],
  };

  it('round-trips a layered take', () => {
    assert.deepEqual(decode(encode(take)), take);
  });

  it('keeps zero-length notes and restrikes', () => {
    const restrike = {
      bpm: null,
      length: 500,
      layers: [
        [
          { time: 0, duration: 100, char: 'a', octave: 0, velocity: 1, instrument: 0 },
          { time: 100, duration: 0, char: 'a', octave: 0, velocity: 1, instrument: 0 },
        ],
      ],
    };
    const [[first, second]] = decode(encode(restrike)).layers;
    assert.equal(first.duration, 100);
    assert.equal(second.time, 100);
  });

  it('rejects malformed codes', () => {
    assert.equal(decode(''), null);
    assert.equal(decode('2a0'), null);
    assert.equal(decode('n1s.l0.2z0'), null);
    assert.equal(decode('b1.n1s.l0.2a0'), null);
    assert.equal(decode('n1s.l0.i9.2a0'), null);
    assert.notEqual(decode('n10.l0.2a0.2A5'), null);
  });
});
