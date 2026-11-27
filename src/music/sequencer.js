import { DRUMS } from '../audio/instruments.js';
import { STEPS_PER_BAR } from '../core/clock.js';

const DEFAULT_PATTERN = [
  [0, 8, 10],
  [4, 12],
  [0, 2, 4, 6, 8, 10, 12, 14],
];

/**
 * One-bar step sequencer on the clock grid.
 * Emits 'change' and 'step' ({ step }) at each step's audio time.
 */
class Drums extends EventTarget {
  enabled = false;
  pattern = DEFAULT_PATTERN.map(steps =>
    [...Array(STEPS_PER_BAR)].map((_, i) => steps.includes(i))
  );
  #engine;
  #clock;

  constructor(engine, clock) {
    super();
    this.#engine = engine;
    this.#clock = clock;
  }

  setEnabled(on, origin) {
    this.enabled = on;
    on ? this.#clock.subscribe(this.#step, origin) : this.#clock.unsubscribe(this.#step);
    this.#emit('change');
  }

  toggle(kind, step) {
    this.pattern[kind][step] = !this.pattern[kind][step];
    this.#emit('change');
  }

  // each row as 4 hex digits, one bit per step
  get code() {
    return this.pattern
      .map(row => {
        const bits = row.reduce((sum, on, i) => sum | (on << i), 0);
        return bits.toString(16).padStart(STEPS_PER_BAR / 4, '0');
      })
      .join('');
  }

  load(code) {
    const size = STEPS_PER_BAR / 4;
    if (!new RegExp(`^[0-9a-f]{${size * DRUMS.length}}$`).test(code)) return false;
    this.pattern = DRUMS.map((_, kind) => {
      const bits = parseInt(code.slice(kind * size, (kind + 1) * size), 16);
      return [...Array(STEPS_PER_BAR)].map((_, i) => Boolean(bits & (1 << i)));
    });
    this.#emit('change');
    return true;
  }

  // [kind, time] hits over `duration` s, for export
  hits(duration, stepLength) {
    const hits = [];
    for (let i = 0; i * stepLength < duration; i++) {
      this.pattern.forEach(
        (row, kind) => row[i % STEPS_PER_BAR] && hits.push([kind, i * stepLength])
      );
    }
    return hits;
  }

  #step = (index, when) => {
    const step = index % STEPS_PER_BAR;
    this.pattern.forEach((row, kind) => row[step] && this.#engine.drum(kind, when));
    setTimeout(
      () => this.#emit('step', { step }),
      (when - this.#engine.now) * 1000
    );
  };

  #emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

export const mountDrumGrid = (container, drums) => {
  const cells = DRUMS.map((name, kind) => {
    const row = document.createElement('div');
    row.className = 'drum-row';
    const label = document.createElement('span');
    label.className = 'drum-label';
    label.textContent = name;
    row.append(label);
    const buttons = drums.pattern[kind].map((_, step) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'drum-cell';
      cell.setAttribute('aria-label', `${name} step ${step + 1}`);
      cell.addEventListener('click', () => drums.toggle(kind, step));
      row.append(cell);
      return cell;
    });
    container.append(row);
    return buttons;
  });

  const render = () =>
    cells.forEach((row, kind) =>
      row.forEach((cell, step) =>
        cell.setAttribute('aria-pressed', drums.pattern[kind][step])
      )
    );
  drums.addEventListener('change', render);
  drums.addEventListener('step', ({ detail }) =>
    cells.forEach(row =>
      row.forEach((cell, step) => cell.classList.toggle('playhead', step === detail.step))
    )
  );
  render();
};

export default Drums;
