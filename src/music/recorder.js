import { LIVE } from '../core/notes.js';
import { barLength } from '../core/clock.js';
import { toNotes, wrapNotes, encode, decode } from '../core/take.js';

const EARLY = 0.04; // s, playback events reach the audio clock this much ahead
const PLAY_DELAY = 0.1; // s
const COUNT_IN = 2; // min beats before the recording downbeat
const PICKUP = 0.25; // share of a beat before the downbeat still counted as on it

export const QUANTIZE_STEPS = [0, 8, 16]; // grid steps per bar, 0 is off

/**
 * Records live notes into a layered take and loops it. With a take present,
 * recording overdubs a new layer onto the playing loop.
 * Emits 'change' on state or take updates.
 */
class Recorder extends EventTarget {
  loop = false;
  quantize = 0; // grid steps per bar, 0 is off
  #piano;
  #engine;
  #clock;
  #isGridded;
  #take = null;
  #recording = null;
  #playing = null;

  // isGridded tells whether the grid is audible, so a new take snaps to bars
  constructor(piano, engine, clock, isGridded) {
    super();
    this.#piano = piano;
    this.#engine = engine;
    this.#clock = clock;
    this.#isGridded = isGridded;
    piano.addEventListener('noteon', ({ detail }) =>
      this.#capture({ ...detail, type: 'on' })
    );
    piano.addEventListener('noteoff', ({ detail }) =>
      this.#capture({ ...detail, type: 'off' })
    );
    piano.addEventListener('sustain', ({ detail }) =>
      this.#capture({ ...detail, type: 'pedal', channel: LIVE })
    );
  }

  get state() {
    const recording = this.#recording;
    if (recording) {
      const counting = !recording.overdub && recording.start > this.#engine.now;
      return counting ? 'counting' : 'recording';
    }
    return this.#playing ? 'playing' : 'idle';
  }

  get isPlaying() {
    return this.#playing !== null;
  }

  get hasTake() {
    return this.#take !== null;
  }

  get layerCount() {
    return this.#take?.layers.length ?? 0;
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

  // follows the current tempo for grid takes
  get scale() {
    const bpm = this.#take?.bpm;
    return bpm ? bpm / this.#clock.bpm : 1;
  }

  // s
  get cycleLength() {
    return this.#take ? (this.#take.length * this.scale) / 1000 : 0;
  }

  get code() {
    return this.#take ? encode(this.#take) : '';
  }

  load(code) {
    const take = decode(code);
    if (!take) return false;
    this.stop();
    this.#take = take;
    this.#emit();
    return true;
  }

  /**
   * Notes of one pass, quantized and at the current tempo, with layer channels.
   * @returns { char, octave, velocity, instrument, channel, on, off }, times in s
   */
  cycleNotes() {
    if (!this.#take) return [];
    const { layers, length, bpm } = this.#take;
    const scale = this.scale / 1000;
    const grid = bpm && this.quantize ? (barLength(bpm) * 1000) / this.quantize : 0;
    return layers.flatMap((notes, layer) =>
      notes.map(note => {
        const time = grid ? (Math.round(note.time / grid) * grid) % length : note.time;
        const end = Math.min(time + note.duration, length);
        return { ...note, channel: `layer${layer}`, on: time * scale, off: end * scale };
      })
    );
  }

  //////////////////
  // RECORDING
  //////////////////

  record() {
    if (this.#recording) return;
    const clock = this.#clock;
    const recording = {
      events: [],
      sustained: this.#piano.isSustained,
      start: null,
      bpm: null,
      pickup: 0,
      overdub: false,
      timer: null,
    };

    if (this.#take) {
      recording.overdub = true;
      !this.#playing && this.play();
      recording.start = this.#playing.cycleStart;
    } else if (this.#isGridded()) {
      // a new grid take starts on a downbeat after a count-in
      recording.bpm = clock.bpm;
      recording.start = clock.nextDownbeat(clock.beat * COUNT_IN);
      recording.pickup = clock.beat * PICKUP;
      recording.timer = setTimeout(
        () => this.#emit(),
        (recording.start - this.#engine.now) * 1000 + 20
      );
    }
    this.#recording = recording;
    this.#emit();
  }

  stopRecording() {
    const recording = this.#recording;
    if (!recording) return;
    this.#recording = null;
    clearTimeout(recording.timer);
    recording.start !== null && this.#saveRecording(recording);
    this.#emit();
  }

  // drops the pass being recorded, else the last layer
  undo() {
    if (this.#recording) {
      clearTimeout(this.#recording.timer);
      this.#recording = null;
    } else if (this.#take) {
      this.#take.layers.pop();
      if (!this.#take.layers.length) {
        this.stop();
        this.#take = null;
      }
    }
    this.#emit();
  }

  #capture(event) {
    const recording = this.#recording;
    if (!recording || event.channel !== LIVE) return;
    // free-time takes start at the first note
    recording.start ??= event.when;

    let time = event.when - recording.start;
    if (!recording.overdub) {
      if (time < -recording.pickup) {
        if (event.type === 'pedal') recording.sustained = event.on;
        return;
      }
      time = Math.max(0, time);
    }
    if (!recording.events.length && recording.sustained) {
      recording.events.push({ type: 'pedal', on: true, time: 0 });
    }
    // overdub times are in the take's own tempo
    const scale = recording.overdub ? this.scale : 1;
    recording.events.push({ ...event, time: (time / scale) * 1000 });
  }

  #saveRecording(recording) {
    let end = (this.#engine.now - recording.start) * 1000;

    if (recording.overdub) {
      end /= this.scale;
      const notes = wrapNotes(toNotes(recording.events, end), this.#take.length);
      notes.length && this.#take.layers.push(notes);
      return;
    }

    if (end <= 0) return;
    // grid takes are rounded to whole bars, so they loop seamlessly
    if (recording.bpm) {
      const bar = barLength(recording.bpm) * 1000;
      end = Math.max(1, Math.round(end / bar)) * bar;
    }
    const notes = toNotes(recording.events, end);
    if (notes.length) this.#take = { layers: [notes], length: end, bpm: recording.bpm };
  }

  //////////////////
  // PLAYBACK
  //////////////////

  play() {
    if (!this.#take || this.#playing) return;
    const start = this.#engine.now + PLAY_DELAY;
    this.#playing = { timers: new Set(), notes: new Map(), cycleStart: start };
    this.#clock.align(start);
    this.#cycle(start);
    this.#emit();
  }

  // stops playback and any recording
  stop() {
    this.stopRecording();
    if (this.#playing) {
      this.#playing.timers.forEach(clearTimeout);
      this.#finish();
    }
    this.#emit();
  }

  #cycle(start) {
    const playing = this.#playing;
    playing.cycleStart = start;
    this.cycleNotes().forEach(note => {
      const { char, octave, channel } = note;
      const key = `${channel}:${octave}${char}`;
      this.#at(start + note.on, when => {
        playing.notes.set(key, note);
        this.#piano.noteOn(char, octave, { ...note, when });
      });
      this.#at(start + note.off, when => {
        playing.notes.delete(key);
        this.#piano.noteOff(char, octave, { when, channel });
      });
    });
    this.#at(start + this.cycleLength, when => {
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

  #finish(when) {
    this.#playing.notes.forEach(({ char, octave, channel }) =>
      this.#piano.noteOff(char, octave, { when, channel })
    );
    this.#playing = null;
  }

  #emit() {
    this.dispatchEvent(new Event('change'));
  }
}

export default Recorder;
