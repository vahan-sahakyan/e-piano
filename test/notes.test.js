import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { noteNumber, toNote, pitchClass, frequency } from '../src/core/notes.js';

describe('notes', () => {
  it('numbers notes chromatically from C4', () => {
    assert.equal(noteNumber('a', 0), 0);
    assert.equal(noteNumber('w', 0), 1);
    assert.equal(noteNumber('k', 0), 12);
    assert.equal(noteNumber('a', -1), -12);
  });

  it('maps the top C to k of the base octave', () => {
    assert.deepEqual(toNote(12, 0), { char: 'k', octave: 0 });
    assert.deepEqual(toNote(12), { char: 'a', octave: 1 });
    assert.deepEqual(toNote(16, 0), { char: 'd', octave: 1 });
    assert.deepEqual(toNote(-1), { char: 'j', octave: -1 });
  });

  it('ignores the octave in pitch classes', () => {
    assert.equal(pitchClass({ char: 'k', octave: 0 }), pitchClass({ char: 'a', octave: 2 }));
  });

  it('tunes a to C4', () => {
    assert.ok(Math.abs(frequency('a', 0) - 261.63) < 0.01);
    assert.ok(Math.abs(frequency('h', 0) - 440) < 1e-9);
  });
});
