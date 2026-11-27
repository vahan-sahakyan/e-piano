import { CHARS } from '../core/notes.js';

const MIN_VELOCITY = 0.3; // touching the top of a key

const hasModifier = e => e.metaKey || e.ctrlKey || e.altKey;

// physical key position, so it works on any keyboard layout
const charFromCode = code => {
  const char = /^Key([A-Z])$/.exec(code ?? '')?.[1].toLowerCase();
  return CHARS.includes(char) ? char : null;
};

// lower on the key plays louder
const velocityAt = (key, y) => {
  const { top, height } = key.getBoundingClientRect();
  const depth = Math.min(1, Math.max(0, (y - top) / height));
  return MIN_VELOCITY + (1 - MIN_VELOCITY) * depth;
};

/**
 * Computer keyboard, mouse, touch and pen input. Keys P (pedal) and Z/X
 * (octave) are handled here; notes go through the performer.
 */
class KeyboardInput {
  #performer;
  #piano;
  #isPedalKeyDown = false;
  #pointers = new Map(); // pointer id -> char

  constructor(container, performer, piano) {
    this.#performer = performer;
    this.#piano = piano;

    document.addEventListener('keydown', this.#handleKeyDown);
    document.addEventListener('keyup', this.#handleKeyUp);

    container.addEventListener('pointerdown', this.#handlePointerDown);
    container.addEventListener('contextmenu', e => e.preventDefault());
    // pointers are tracked by id, so moves and releases can happen anywhere
    window.addEventListener('pointermove', this.#handlePointerMove);
    window.addEventListener('pointerup', this.#handlePointerUp);
    window.addEventListener('pointercancel', this.#handlePointerUp);

    window.addEventListener('blur', this.#releaseAll);
    document.addEventListener('visibilitychange', () => document.hidden && this.#releaseAll());
  }

  //////////////////
  // KEYBOARD LOGIC
  //////////////////

  #handleKeyDown = e => {
    if (e.repeat || hasModifier(e)) return;
    if (e.code === 'KeyP') {
      this.#isPedalKeyDown = true;
      return this.#piano.setSustain(true);
    }
    if (e.code === 'KeyZ') return this.#performer.setOctave(-1);
    if (e.code === 'KeyX') return this.#performer.setOctave(1);

    const char = charFromCode(e.code);
    char &&
      this.#performer.press(`key:${char}`, char, this.#performer.octave, {
        minor: e.shiftKey,
      });
  };

  #handleKeyUp = e => {
    // macOS drops keyup of keys released while Cmd is held
    if (e.key === 'Meta') return this.#performer.releaseInputs('key:');
    if (e.code === 'KeyP' && this.#isPedalKeyDown) {
      this.#isPedalKeyDown = false;
      return this.#piano.setSustain(false);
    }
    const char = charFromCode(e.code);
    char && this.#performer.release(`key:${char}`);
  };

  //////////////////
  // POINTER LOGIC (MOUSE, TOUCH, PEN)
  //////////////////

  #press(e, key) {
    const char = key.dataset.key;
    this.#pointers.set(e.pointerId, char);
    this.#performer.press(`pointer:${e.pointerId}`, char, this.#performer.octave, {
      velocity: velocityAt(key, e.clientY),
      minor: e.shiftKey,
    });
  }

  #handlePointerDown = e => {
    if (e.button !== 0) return;
    const key = e.target.closest('.key');
    if (!key) return;
    e.preventDefault();
    this.#press(e, key);
  };

  // sliding across keys plays each one
  #handlePointerMove = e => {
    const char = this.#pointers.get(e.pointerId);
    if (!char) return;
    const key = document.elementFromPoint(e.clientX, e.clientY)?.closest('.key');
    if (key && key.dataset.key !== char) this.#press(e, key);
  };

  #handlePointerUp = e => {
    if (!this.#pointers.delete(e.pointerId)) return;
    this.#performer.release(`pointer:${e.pointerId}`);
  };

  //////////////////
  // RELEASE LOGIC
  //////////////////

  // keyup and pointerup are lost when the window loses focus
  #releaseAll = () => {
    this.#performer.releaseInputs('key:');
    this.#performer.releaseInputs('pointer:');
    this.#pointers.clear();
    if (this.#isPedalKeyDown) {
      this.#isPedalKeyDown = false;
      this.#piano.setSustain(false);
    }
  };
}

export default KeyboardInput;
