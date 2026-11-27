const hasModifier = e => e.metaKey || e.ctrlKey || e.altKey;

class Keyboard {
  #chars = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'w', 'e', 't', 'y', 'u'];
  #keys = {};
  #notes = {};
  #isSustained = false;
  #isPedalKeyDown = false;
  #keyboardHeld = new Set();
  #pointers = new Map();
  sustain = document.querySelector('.sustain');
  pedalStatus = document.querySelector('.sustain-toggle');
  #instrument = '';

  constructor(instrument) {
    this.#instrument = instrument;
    this.assignSamplesToNotes();
    this.addSustainHandlers();
    this.addKeyboardHandlers();
    this.addPointerHandlers();
    this.addFocusHandlers();
  }

  assignSamplesToNotes() {
    this.#chars.forEach(char => {
      this.#notes[char] = new Audio(
        `./src/${this.#instrument}Samples/key_${char}.mp3`
      );
      this.#keys[char] = document.querySelector(`.key[data-key="${char}"]`);
    });
  }

  //////////////////
  // HANDLERS
  //////////////////

  addSustainHandlers() {
    // Click Toggle
    this.sustain.addEventListener('click', () =>
      this.#isSustained ? this.sustainOFF() : this.sustainON()
    );
    // Key Hold
    document.addEventListener('keydown', e => {
      if (e.repeat || hasModifier(e) || e.code !== 'KeyP') return;
      this.#isPedalKeyDown = true;
      this.sustainON();
    });
    document.addEventListener('keyup', e => {
      if (e.code !== 'KeyP' || !this.#isPedalKeyDown) return;
      this.#isPedalKeyDown = false;
      this.sustainOFF();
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
    const note = this.#notes[char];
    this.#keys[char].classList.add('pressed');
    note.currentTime = 0;
    note.play().catch(() => {});
  };

  stop = char => {
    this.#keys[char].classList.remove('pressed');
    !this.#isSustained && this.#notes[char].pause();
  };

  //////////////////
  // SUSTAIN LOGIC
  //////////////////

  sustainON = () => {
    this.#isSustained = true;
    this.sustain.style.backgroundColor = '#262';
    this.sustain.setAttribute('aria-pressed', 'true');
    this.pedalStatus.textContent = 'ON';
  };
  sustainOFF = () => {
    this.#isSustained = false;

    this.sustain.style.backgroundColor = '#444';
    this.sustain.setAttribute('aria-pressed', 'false');
    this.pedalStatus.textContent = 'OFF';

    this.#chars
      .filter(
        char =>
          !this.#notes[char].paused &&
          !this.#keys[char].classList.contains('pressed')
      )
      .forEach(char => this.#notes[char].pause());
  };

  //////////////////
  // KEYBOARD LOGIC
  //////////////////

  // physical key position, so it works on any keyboard layout
  charFromCode = code => {
    const char = /^Key([A-Z])$/.exec(code ?? '')?.[1].toLowerCase();
    return this.#chars.includes(char) ? char : null;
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
      this.sustainOFF();
    }
  };
}
// END of class KEYBOARD

export default Keyboard;
