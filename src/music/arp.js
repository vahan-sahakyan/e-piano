import { noteNumber } from '../core/piano.js';

export const ARP_MODES = ['OFF', 'UP', 'DOWN', 'UPDOWN', 'RANDOM'];

const GATE = 0.8; // share of a step each note sounds
const EARLY = 0.04; // s, releases reach the audio clock this much ahead

/**
 * Plays held notes one at a time on the clock's 16th-note grid.
 */
class Arpeggiator {
  mode = 0;
  #piano;
  #engine;
  #clock;
  #held = new Map(); // note number -> { note, velocity }
  #index = 0;

  constructor(piano, engine, clock) {
    this.#piano = piano;
    this.#engine = engine;
    this.#clock = clock;
  }

  get enabled() {
    return this.mode !== 0;
  }

  setMode(mode) {
    this.mode = mode;
    if (this.enabled) return;
    this.#held.clear();
    this.#clock.unsubscribe(this.#tick);
  }

  press(note, velocity) {
    if (!this.#held.size) {
      this.#index = 0;
      this.#clock.subscribe(this.#tick);
    }
    this.#held.set(noteNumber(note.char, note.octave), { note, velocity });
  }

  release(note) {
    this.#held.delete(noteNumber(note.char, note.octave));
    !this.#held.size && this.#clock.unsubscribe(this.#tick);
  }

  #pick() {
    const sorted = [...this.#held.keys()].sort((a, b) => a - b);
    const mode = ARP_MODES[this.mode];
    if (mode === 'RANDOM') return sorted[Math.floor(Math.random() * sorted.length)];
    const sequence =
      mode === 'DOWN'
        ? sorted.reverse()
        : mode === 'UPDOWN' && sorted.length > 2
          ? [...sorted, ...sorted.slice(1, -1).reverse()]
          : sorted;
    return sequence[this.#index++ % sequence.length];
  }

  #tick = (index, when) => {
    if (!this.#held.size) return;
    const { note, velocity } = this.#held.get(this.#pick());
    const { char, octave } = note;
    const off = when + this.#clock.step * GATE;
    this.#piano.noteOn(char, octave, { when, velocity });
    setTimeout(
      () => this.#piano.noteOff(char, octave, { when: off }),
      (off - this.#engine.now - EARLY) * 1000
    );
  };
}

export default Arpeggiator;
