import { CHARS, MIN_OCTAVE, MAX_OCTAVE, noteNumber, toNote } from '../core/notes.js';

const MAJOR = [0, 4, 7];
const MINOR = [0, 3, 7];
const MIN_VELOCITY = 0.3; // touching the top of a key

const hasModifier = e => e.metaKey || e.ctrlKey || e.altKey;

/**
 * Turns keyboard, pointer and MIDI input into notes. Each input id holds the
 * notes it started, so releases match presses even if settings changed since.
 */
class Keyboard {
  chord = false;
  #piano;
  #arp;
  #octave = 0;
  #keys = {};
  #presses = new Map(); // input id -> { notes, arp }
  #lit = new Map(); // channel:note -> key element
  #isPedalKeyDown = false;
  #pointers = new Map(); // pointer id -> { char, velocity }
  sustain = document.querySelector('.sustain');
  pedalStatus = document.querySelector('.sustain-toggle');
  octaveValue = document.querySelector('.octave-value');
  octaveDown = document.querySelector('.octave-down');
  octaveUp = document.querySelector('.octave-up');

  constructor(piano, arp) {
    this.#piano = piano;
    this.#arp = arp;
    CHARS.forEach(char => {
      this.#keys[char] = document.querySelector(`.key[data-key="${char}"]`);
    });
    this.addPianoListeners();
    this.addSustainHandlers();
    this.addOctaveHandlers();
    this.addKeyboardHandlers();
    this.addPointerHandlers();
    this.addFocusHandlers();
  }

  get octave() {
    return this.#octave;
  }

  //////////////////
  // HANDLERS
  //////////////////

  // keys light up for playback too, so the view follows the piano, not the input
  addPianoListeners() {
    this.#piano.addEventListener('noteon', ({ detail }) => this.#light(detail, true));
    this.#piano.addEventListener('noteoff', ({ detail }) => this.#light(detail, false));
    this.#piano.addEventListener('sustain', ({ detail }) => {
      this.sustain.setAttribute('aria-pressed', detail.on);
      this.pedalStatus.textContent = detail.on ? 'ON' : 'OFF';
    });
  }

  addSustainHandlers() {
    // Click Toggle
    this.sustain.addEventListener('click', () =>
      this.#piano.setSustain(!this.#piano.isSustained)
    );
    // Key Hold
    document.addEventListener('keydown', e => {
      if (e.repeat || hasModifier(e) || e.code !== 'KeyP') return;
      this.#isPedalKeyDown = true;
      this.#piano.setSustain(true);
    });
    document.addEventListener('keyup', e => {
      if (e.code !== 'KeyP' || !this.#isPedalKeyDown) return;
      this.#isPedalKeyDown = false;
      this.#piano.setSustain(false);
    });
  }

  addOctaveHandlers() {
    this.octaveDown.addEventListener('click', () => this.setOctave(-1));
    this.octaveUp.addEventListener('click', () => this.setOctave(1));
    document.addEventListener('keydown', e => {
      if (e.repeat || hasModifier(e)) return;
      if (e.code === 'KeyZ') this.setOctave(-1);
      if (e.code === 'KeyX') this.setOctave(1);
    });
  }

  addKeyboardHandlers() {
    document.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('keyup', this.handleKeyUp);
  }
  addPointerHandlers() {
    const container = document.querySelector('.piano-container');
    container.addEventListener('pointerdown', this.handlePointerDown);
    container.addEventListener('contextmenu', e => e.preventDefault());
    // pointers are tracked by id, so moves and releases can happen anywhere
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }
  addFocusHandlers() {
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener(
      'visibilitychange',
      () => document.hidden && this.releaseAll()
    );
  }

  //////////////////
  // PLAY-STOP LOGIC
  //////////////////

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

  // lights the key of each pitch within the visible octave
  #light({ char, octave, channel }, on) {
    const n = noteNumber(char, octave);
    const id = `${channel}:${n}`;
    if (on) {
      const key = this.#keys[CHARS[n - 12 * this.#octave]];
      if (!key) return;
      this.#lit.set(id, key);
      key.classList.add('pressed');
      return;
    }
    const key = this.#lit.get(id);
    if (!key) return;
    this.#lit.delete(id);
    ![...this.#lit.values()].includes(key) && key.classList.remove('pressed');
  }

  //////////////////
  // OCTAVE LOGIC
  //////////////////

  setOctave = step => {
    this.#octave = Math.min(MAX_OCTAVE, Math.max(MIN_OCTAVE, this.#octave + step));
    this.octaveValue.textContent =
      this.#octave > 0 ? `+${this.#octave}` : this.#octave;
    this.octaveDown.disabled = this.#octave === MIN_OCTAVE;
    this.octaveUp.disabled = this.#octave === MAX_OCTAVE;
  };

  //////////////////
  // KEYBOARD LOGIC
  //////////////////

  // physical key position, so it works on any keyboard layout
  charFromCode = code => {
    const char = /^Key([A-Z])$/.exec(code ?? '')?.[1].toLowerCase();
    return CHARS.includes(char) ? char : null;
  };

  handleKeyDown = e => {
    if (e.repeat || hasModifier(e)) return;
    const char = this.charFromCode(e.code);
    char && this.press(`key:${char}`, char, this.#octave, { minor: e.shiftKey });
  };
  handleKeyUp = e => {
    // macOS drops keyup of keys released while Cmd is held
    if (e.key === 'Meta') return this.releaseInputs('key:');
    const char = this.charFromCode(e.code);
    char && this.release(`key:${char}`);
  };

  //////////////////
  // POINTER LOGIC (MOUSE, TOUCH, PEN)
  //////////////////

  // lower on the key plays louder
  #velocity(key, y) {
    const { top, height } = key.getBoundingClientRect();
    const depth = Math.min(1, Math.max(0, (y - top) / height));
    return MIN_VELOCITY + (1 - MIN_VELOCITY) * depth;
  }

  #pointerPress(e, key) {
    const char = key.dataset.key;
    const velocity = this.#velocity(key, e.clientY);
    this.#pointers.set(e.pointerId, char);
    this.press(`pointer:${e.pointerId}`, char, this.#octave, {
      velocity,
      minor: e.shiftKey,
    });
  }

  handlePointerDown = e => {
    if (e.button !== 0) return;
    const key = e.target.closest('.key');
    if (!key) return;
    e.preventDefault();
    this.#pointerPress(e, key);
  };
  // sliding across keys plays each one
  handlePointerMove = e => {
    const char = this.#pointers.get(e.pointerId);
    if (!char) return;
    const key = document.elementFromPoint(e.clientX, e.clientY)?.closest('.key');
    if (key && key.dataset.key !== char) this.#pointerPress(e, key);
  };
  handlePointerUp = e => {
    if (!this.#pointers.delete(e.pointerId)) return;
    this.release(`pointer:${e.pointerId}`);
  };

  //////////////////
  // RELEASE LOGIC
  //////////////////

  releaseInputs = prefix =>
    [...this.#presses.keys()].filter(id => id.startsWith(prefix)).forEach(this.release);

  // keyup and pointerup are lost when the window loses focus
  releaseAll = () => {
    this.releaseInputs('');
    this.#pointers.clear();
    if (this.#isPedalKeyDown) {
      this.#isPedalKeyDown = false;
      this.#piano.setSustain(false);
    }
  };
}
// END of class KEYBOARD

export default Keyboard;
