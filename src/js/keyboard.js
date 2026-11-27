import { CHARS, MIN_OCTAVE, MAX_OCTAVE } from './piano.js';

const hasModifier = e => e.metaKey || e.ctrlKey || e.altKey;

class Keyboard {
  #piano;
  #octave = 0;
  #keys = {};
  #struck = new Map(); // char -> octave it was struck in
  #isPedalKeyDown = false;
  #keyboardHeld = new Set();
  #pointers = new Map();
  sustain = document.querySelector('.sustain');
  pedalStatus = document.querySelector('.sustain-toggle');
  octaveValue = document.querySelector('.octave-value');
  octaveDown = document.querySelector('.octave-down');
  octaveUp = document.querySelector('.octave-up');

  constructor(piano) {
    this.#piano = piano;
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

  //////////////////
  // HANDLERS
  //////////////////

  // keys light up for playback too, so the view follows the piano, not the input
  addPianoListeners() {
    this.#piano.addEventListener('noteon', ({ detail }) =>
      this.#keys[detail.char].classList.add('pressed')
    );
    this.#piano.addEventListener('noteoff', ({ detail }) =>
      this.#keys[detail.char].classList.remove('pressed')
    );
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
    // released keys are tracked by pointer id, so the release can happen anywhere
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

  play = char => {
    this.stop(char);
    this.#struck.set(char, this.#octave);
    this.#piano.noteOn(char, this.#octave);
  };

  // releases the note in the octave it was struck in, even if the octave changed since
  stop = char => {
    if (!this.#struck.has(char)) return;
    const octave = this.#struck.get(char);
    this.#struck.delete(char);
    this.#piano.noteOff(char, octave);
  };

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
    if (!char) return;
    this.#keyboardHeld.add(char);
    this.play(char);
  };
  handleKeyUp = e => {
    // macOS drops keyup of keys released while Cmd is held
    if (e.key === 'Meta') return this.releaseKeyboard();
    const char = this.charFromCode(e.code);
    if (char && this.#keyboardHeld.delete(char)) this.stop(char);
  };

  //////////////////
  // POINTER LOGIC (MOUSE, TOUCH, PEN)
  //////////////////

  handlePointerDown = e => {
    if (e.button !== 0) return;
    const char = e.target.closest('.key')?.dataset.key;
    if (!char) return;
    e.preventDefault();
    this.#pointers.set(e.pointerId, char);
    this.play(char);
  };
  handlePointerUp = e => {
    const char = this.#pointers.get(e.pointerId);
    if (!char) return;
    this.#pointers.delete(e.pointerId);
    this.stop(char);
  };

  //////////////////
  // RELEASE LOGIC
  //////////////////

  releaseKeyboard = () => {
    this.#keyboardHeld.forEach(char => this.stop(char));
    this.#keyboardHeld.clear();
  };

  // keyup and pointerup are lost when the window loses focus
  releaseAll = () => {
    this.releaseKeyboard();
    this.#pointers.forEach(char => this.stop(char));
    this.#pointers.clear();
    if (this.#isPedalKeyDown) {
      this.#isPedalKeyDown = false;
      this.#piano.setSustain(false);
    }
  };
}
// END of class KEYBOARD

export default Keyboard;
