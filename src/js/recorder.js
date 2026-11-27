import { CHARS, MIN_OCTAVE, MAX_OCTAVE } from './piano.js';
import { MIN_BPM, MAX_BPM, barLength } from './metronome.js';

/**
 * A take is { events: [[time ms, op]], length ms, bpm }, with bpm set when
 * recorded to the metronome. Ops: octave digit + char (lowercase on,
 * uppercase off), '*' pedal on, '_' pedal off.
 * Encoded as op + base36 delay since the previous token, joined by '.':
 * an optional 'b' + bpm header, the events, then '-' marking the end.
 * All of it survives URLSearchParams unescaped.
 */
const PEDAL_ON = '*';
const PEDAL_OFF = '_';
const END = '-';
const BPM = 'b';
const TOKEN = /^(\d[a-zA-Z]|[*_b-])([0-9a-z]+)$/;

const EARLY = 0.04; // s, playback events reach the audio clock this much ahead
const PLAY_DELAY = 0.1; // s
const COUNT_IN = 2; // min beats before the recording downbeat
const PICKUP = 0.25; // share of a beat before the downbeat still counted as on it

const noteOp = ({ char, octave }, on) =>
  `${octave - MIN_OCTAVE}${on ? char : char.toUpperCase()}`;

const parseNoteOp = op => ({
  char: op[1].toLowerCase(),
  octave: +op[0] + MIN_OCTAVE,
  on: op[1] === op[1].toLowerCase(),
});

const isValidOp = op => {
  if (op.length === 1) return true;
  const { char, octave } = parseNoteOp(op);
  return CHARS.includes(char) && octave <= MAX_OCTAVE;
};

/**
 * Records and replays piano events. Emits 'change' on state or take updates.
 */
class Recorder extends EventTarget {
  loop = false;
  #piano;
  #engine;
  #metronome;
  #take = null;
  #recording = null;
  #playing = null;

  constructor(piano, engine, metronome) {
    super();
    this.#piano = piano;
    this.#engine = engine;
    this.#metronome = metronome;
    piano.addEventListener('noteon', ({ detail }) =>
      this.#capture(noteOp(detail, true))
    );
    piano.addEventListener('noteoff', ({ detail }) =>
      this.#capture(noteOp(detail, false))
    );
    piano.addEventListener('sustain', ({ detail }) =>
      this.#capture(detail.on ? PEDAL_ON : PEDAL_OFF)
    );
  }

  get state() {
    const recording = this.#recording;
    if (recording) {
      const counting = recording.start > this.#engine.now;
      return counting ? 'counting' : 'recording';
    }
    return this.#playing ? 'playing' : 'idle';
  }

  get hasTake() {
    return this.#take !== null;
  }

  get takeBpm() {
    return this.#take?.bpm ?? null;
  }

  get recordStart() {
    return this.#recording?.start ?? null;
  }

  get cycleStart() {
    return this.#playing?.cycleStart ?? null;
  }

  get code() {
    const take = this.#take;
    if (!take) return '';
    const tokens = take.bpm ? [BPM + take.bpm.toString(36)] : [];
    let last = 0;
    take.events.forEach(([time, op]) => {
      const rounded = Math.round(time);
      tokens.push(op + (rounded - last).toString(36));
      last = rounded;
    });
    tokens.push(END + (Math.round(take.length) - last).toString(36));
    return tokens.join('.');
  }

  load(code) {
    const events = [];
    let bpm = null;
    let time = 0;
    let length = null;
    for (const [i, token] of code.split('.').entries()) {
      const [, op, delay] = TOKEN.exec(token) ?? [];
      if (!op || !isValidOp(op)) return false;
      const value = parseInt(delay, 36);
      if (op === BPM) {
        if (i > 0 || value < MIN_BPM || value > MAX_BPM) return false;
        bpm = value;
        continue;
      }
      time += value;
      if (op === END) {
        length = time;
        break;
      }
      events.push([time, op]);
    }
    if (!events.length) return false;

    this.stop();
    this.#take = { events, bpm, length: length ?? time };
    this.#emit();
    return true;
  }

  //////////////////
  // RECORDING
  //////////////////

  // with the metronome on, recording starts on a downbeat after a count-in
  record() {
    this.stop();
    const metronome = this.#metronome;
    const recording = {
      events: [],
      open: new Set(),
      sustained: this.#piano.isSustained,
      start: null,
      bpm: null,
      pickup: 0,
      timer: null,
    };
    if (metronome.enabled) {
      recording.bpm = metronome.bpm;
      recording.start = metronome.nextDownbeat(metronome.beat * COUNT_IN);
      recording.pickup = metronome.beat * PICKUP;
      recording.timer = setTimeout(
        () => this.#emit(),
        (recording.start - this.#engine.now) * 1000 + 20
      );
    }
    this.#recording = recording;
    this.#emit();
  }

  #capture(op) {
    const recording = this.#recording;
    if (!recording) return;
    const isNote = op.length === 2;
    const now = this.#engine.now;
    // free-time takes start at the first note
    recording.start ??= now;

    let time = now - recording.start;
    if (time < -recording.pickup) {
      if (!isNote) recording.sustained = op === PEDAL_ON;
      return;
    }
    time = Math.max(0, time) * 1000;

    if (isNote) {
      const key = op.toLowerCase();
      if (op === key) recording.open.add(key);
      // skips releases of notes struck before recording started
      else if (!recording.open.delete(key)) return;
    }
    if (!recording.events.length && recording.sustained && op !== PEDAL_ON) {
      recording.events.push([0, PEDAL_ON]);
    }
    recording.events.push([time, op]);
  }

  // metronome takes are rounded to whole bars, so they loop seamlessly
  #finishRecording() {
    const recording = this.#recording;
    this.#recording = null;
    clearTimeout(recording.timer);
    if (recording.start === null) return;

    let length = (this.#engine.now - recording.start) * 1000;
    if (length <= 0) return;
    if (recording.bpm) {
      const bar = barLength(recording.bpm) * 1000;
      length = Math.max(1, Math.round(length / bar)) * bar;
    }

    // drops what was played past the end, releasing notes still held there
    const events = [];
    const open = new Set();
    recording.events.forEach(([time, op]) => {
      const isNote = op.length === 2;
      const key = op.toLowerCase();
      if (time >= length) {
        if (isNote && op !== key && open.delete(key)) events.push([length, op]);
        return;
      }
      if (isNote) op === key ? open.add(key) : open.delete(key);
      events.push([time, op]);
    });
    open.forEach(key => events.push([length, key[0] + key[1].toUpperCase()]));

    if (events.length) this.#take = { events, length, bpm: recording.bpm };
  }

  //////////////////
  // PLAYBACK
  //////////////////

  play() {
    if (!this.#take) return;
    this.stop();
    const { bpm } = this.#take;
    this.#playing = {
      timers: new Set(),
      notes: new Map(),
      sustain: false,
      // metronome takes follow the current tempo
      scale: bpm ? bpm / this.#metronome.bpm : 1,
      cycleStart: 0,
    };
    const start = this.#engine.now + PLAY_DELAY;
    this.#metronome.align(start);
    this.#cycle(start);
    this.#emit();
  }

  stop() {
    if (this.#recording) this.#finishRecording();
    if (this.#playing) {
      this.#playing.timers.forEach(clearTimeout);
      this.#finish();
    }
    this.#emit();
  }

  #cycle(start) {
    const playing = this.#playing;
    const { events, length } = this.#take;
    playing.cycleStart = start;
    events.forEach(([time, op]) =>
      this.#at(start + (time * playing.scale) / 1000, when =>
        this.#apply(op, when)
      )
    );
    this.#at(start + (length * playing.scale) / 1000, when => {
      this.#releaseNotes(when);
      if (this.loop) return this.#cycle(when);
      this.#finish(when);
      this.#emit();
    });
  }

  // timers only hand events over; the exact time goes to the audio clock
  #at(when, fn) {
    const playing = this.#playing;
    const delay = Math.max(0, (when - this.#engine.now - EARLY) * 1000);
    const id = setTimeout(() => {
      playing.timers.delete(id);
      fn(when);
    }, delay);
    playing.timers.add(id);
  }

  #apply(op, when) {
    const playing = this.#playing;
    if (op === PEDAL_ON || op === PEDAL_OFF) {
      playing.sustain = op === PEDAL_ON;
      return this.#piano.setSustain(playing.sustain, when);
    }

    const { char, octave, on } = parseNoteOp(op);
    const key = op.toLowerCase();
    if (on) {
      playing.notes.set(key, { char, octave });
      this.#piano.noteOn(char, octave, when);
    } else {
      playing.notes.delete(key);
      this.#piano.noteOff(char, octave, when);
    }
  }

  #releaseNotes(when) {
    this.#playing.notes.forEach(({ char, octave }) =>
      this.#piano.noteOff(char, octave, when)
    );
    this.#playing.notes.clear();
  }

  #finish(when) {
    this.#releaseNotes(when);
    this.#playing.sustain && this.#piano.setSustain(false, when);
    this.#playing = null;
  }

  #emit() {
    this.dispatchEvent(new Event('change'));
  }
}

export default Recorder;
