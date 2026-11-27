import { LIVE, noteNumber } from '../core/piano.js';

const PERFECT = 0.05; // s from the note
const GOOD = 0.15;
const LEAD = 2; // s before the take starts
const SWEEP = 50; // ms between miss checks

const pitchClass = ({ char, octave }) => ((noteNumber(char, octave) % 12) + 12) % 12;

/**
 * Plays the take as falling notes to hit on time. Matching ignores the octave.
 * Emits 'change' and 'judge' ({ note, result }).
 */
class Practice extends EventTarget {
  active = false;
  notes = []; // take notes with audio times { time, end, result }
  score = null;
  #engine;
  #clock;
  #recorder;
  #timer = null;
  #endTime = 0;

  constructor(piano, engine, clock, recorder) {
    super();
    this.#engine = engine;
    this.#clock = clock;
    this.#recorder = recorder;
    piano.addEventListener('noteon', ({ detail }) => this.#judge(detail));
  }

  get accuracy() {
    const { perfect, good } = this.score;
    return this.notes.length ? (perfect + good / 2) / this.notes.length : 0;
  }

  start() {
    const recorder = this.#recorder;
    if (!recorder.hasTake) return;
    recorder.stop();
    const start = this.#engine.now + LEAD;
    this.#clock.align(start);

    this.notes = recorder
      .cycleNotes()
      .map(note => ({ ...note, time: start + note.on, end: start + note.off, result: null }))
      .sort((a, b) => a.time - b.time);
    this.#endTime = start + recorder.cycleLength + GOOD;
    this.score = { perfect: 0, good: 0, miss: 0, combo: 0, best: 0 };
    this.active = true;
    clearInterval(this.#timer);
    this.#timer = setInterval(this.#sweep, SWEEP);
    this.#emit('change');
  }

  stop() {
    clearInterval(this.#timer);
    this.active = false;
    this.#emit('change');
  }

  // the closest unjudged note of the same pitch class within the window
  #judge(detail) {
    if (!this.active || detail.channel !== LIVE) return;
    const target = pitchClass(detail);
    let best = null;
    this.notes.forEach(note => {
      const offset = Math.abs(detail.when - note.time);
      if (note.result || offset > GOOD || pitchClass(note) !== target) return;
      if (!best || offset < best.offset) best = { note, offset };
    });
    if (!best) return;

    const result = best.offset <= PERFECT ? 'perfect' : 'good';
    this.#mark(best.note, result);
    this.score.combo++;
    this.score.best = Math.max(this.score.best, this.score.combo);
  }

  #sweep = () => {
    const now = this.#engine.now;
    this.notes.forEach(note => {
      if (note.result || now <= note.time + GOOD) return;
      this.#mark(note, 'miss');
      this.score.combo = 0;
    });
    now > this.#endTime && this.stop();
  };

  #mark(note, result) {
    note.result = result;
    this.score[result]++;
    this.#emit('judge', { note, result });
  }

  #emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

export default Practice;
