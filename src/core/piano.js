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

export const frequency = (char, octave) =>
  440 * 2 ** ((BASE_MIDI + noteNumber(char, octave) - 69) / 12);

/**
 * Note state shared by live input and playback.
 * Emits 'noteon', 'noteoff' ({ char, octave, velocity, instrument, channel, when })
 * and 'sustain' ({ on, when }), each at its audio time.
 * Channels keep layers apart; the pedal only holds the live channel.
 * `when` is an audio clock time for scheduled notes, now if omitted.
 */
class Piano extends EventTarget {
  instrument = 0;
  isSustained = false;
  #engine;
  #voices = new Map();
  #held = new Set();

  constructor(engine) {
    super();
    this.#engine = engine;
  }

  noteOn(char, octave, options = {}) {
    const {
      when,
      velocity = 1,
      instrument = this.instrument,
      channel = LIVE,
    } = options;
    const id = `${channel}:${noteNumber(char, octave)}`;
    // restriking a ringing note damps the previous strike
    this.#damp(id, when);

    const voice = this.#engine.start(char, octave, { when, velocity, instrument });
    if (voice) {
      voice.nodes[0].onended = () => {
        if (this.#voices.get(id) === voice) this.#voices.delete(id);
      };
      this.#voices.set(id, voice);
    }
    this.#held.add(id);
    this.#emit('noteon', { char, octave, velocity, instrument, channel }, when);
  }

  noteOff(char, octave, { when, channel = LIVE } = {}) {
    const id = `${channel}:${noteNumber(char, octave)}`;
    if (!this.#held.delete(id)) return;
    const sustained = this.isSustained && channel === LIVE;
    !sustained && this.#damp(id, when);
    this.#emit('noteoff', { char, octave, channel }, when);
  }

  setSustain(on, when) {
    if (on === this.isSustained) return;
    this.isSustained = on;
    if (!on) {
      [...this.#voices.keys()]
        .filter(id => id.startsWith(`${LIVE}:`) && !this.#held.has(id))
        .forEach(id => this.#damp(id, when));
    }
    this.#emit('sustain', { on }, when);
  }

  #damp(id, when) {
    const voice = this.#voices.get(id);
    if (!voice) return;
    this.#voices.delete(id);
    this.#engine.damp(voice, when);
  }

  #emit(type, detail, when = this.#engine.now) {
    const fire = () =>
      this.dispatchEvent(new CustomEvent(type, { detail: { ...detail, when } }));
    const delay = (when - this.#engine.now) * 1000;
    delay > 1 ? setTimeout(fire, delay) : fire();
  }
}

export default Piano;
