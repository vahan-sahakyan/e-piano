import { MIN_OCTAVE, MAX_OCTAVE, noteNumber, toNote } from '../core/notes.js';

const MAJOR = [0, 4, 7];
const MINOR = [0, 3, 7];

/**
 * Turns presses from any input into notes, through chord mode and the
 * arpeggiator. Each input id keeps the notes it started, so releases match
 * presses even if settings changed since. Emits 'change' on octave changes.
 */
class Performer extends EventTarget {
  chord = false;
  octave = 0;
  #piano;
  #arp;
  #presses = new Map(); // input id -> { notes, arp }

  constructor(piano, arp) {
    super();
    this.#piano = piano;
    this.#arp = arp;
  }

  setOctave(step) {
    this.octave = Math.min(MAX_OCTAVE, Math.max(MIN_OCTAVE, this.octave + step));
    this.dispatchEvent(new Event('change'));
  }

  // minor applies in chord mode
  press = (id, char, octave, { velocity = 1, minor = false } = {}) => {
    this.release(id);
    const root = noteNumber(char, octave);
    const notes = this.chord
      ? (minor ? MINOR : MAJOR).map(step =>
          step ? toNote(root + step, octave) : { char, octave }
        )
      : [{ char, octave }];
    const arp = this.#arp.enabled;
    this.#presses.set(id, { notes, arp });
    notes.forEach(note =>
      arp
        ? this.#arp.press(note, velocity)
        : this.#piano.noteOn(note.char, note.octave, { velocity })
    );
  };

  release = id => {
    const press = this.#presses.get(id);
    if (!press) return;
    this.#presses.delete(id);
    press.notes.forEach(note =>
      press.arp ? this.#arp.release(note) : this.#piano.noteOff(note.char, note.octave)
    );
  };

  releaseInputs = (prefix = '') =>
    [...this.#presses.keys()].filter(id => id.startsWith(prefix)).forEach(this.release);
}

export default Performer;
