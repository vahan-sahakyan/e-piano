// chromatic order, C to C
export const CHARS = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k'];
export const MIN_OCTAVE = -2;
export const MAX_OCTAVE = 2;

const noteId = (char, octave) => CHARS.indexOf(char) + 12 * octave;

/**
 * Note state shared by live input and playback.
 * Emits 'noteon', 'noteoff' ({ char, octave }) and 'sustain' ({ on }).
 * `when` is an audio clock time for scheduled playback, now if omitted.
 */
class Piano extends EventTarget {
  #engine;
  #voices = new Map();
  #held = new Set();
  isSustained = false;

  constructor(engine) {
    super();
    this.#engine = engine;
  }

  noteOn(char, octave, when) {
    const id = noteId(char, octave);
    // restriking a ringing note damps the previous strike
    this.#damp(id, when);

    const voice = this.#engine.start(char, octave, when);
    if (voice) {
      voice.source.onended = () => {
        if (this.#voices.get(id) === voice) this.#voices.delete(id);
      };
      this.#voices.set(id, voice);
    }
    this.#held.add(id);
    this.#emit('noteon', { char, octave });
  }

  noteOff(char, octave, when) {
    const id = noteId(char, octave);
    if (!this.#held.delete(id)) return;
    !this.isSustained && this.#damp(id, when);
    this.#emit('noteoff', { char, octave });
  }

  setSustain(on, when) {
    if (on === this.isSustained) return;
    this.isSustained = on;
    if (!on) {
      [...this.#voices.keys()]
        .filter(id => !this.#held.has(id))
        .forEach(id => this.#damp(id, when));
    }
    this.#emit('sustain', { on });
  }

  #damp(id, when) {
    const voice = this.#voices.get(id);
    if (!voice) return;
    this.#voices.delete(id);
    this.#engine.damp(voice, when);
  }

  #emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

export default Piano;
