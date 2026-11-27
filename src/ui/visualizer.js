import { CHARS } from '../core/piano.js';

const SPEED = 120; // px per second
const MIN_HEIGHT = 4;
const LANE_WIDTH = 0.7; // share of the key width
const FLASH = 0.25; // s a judged practice note stays lit

const RESULT_COLORS = { perfect: '#fff', good: '#9f9', miss: '#777' };

/**
 * Draws glowing streaks above held keys, rising once released, and the
 * falling notes of practice mode with its score.
 */
class Visualizer {
  #canvas;
  #ctx;
  #container;
  #engine;
  #practice;
  #width = 0;
  #height = 0;
  #lanes = {};
  #streaks = [];
  #frame = null;

  constructor(canvas, container, piano, engine, practice) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#container = container;
    this.#engine = engine;
    this.#practice = practice;

    const observer = new ResizeObserver(this.#resize);
    observer.observe(canvas);
    observer.observe(container);

    piano.addEventListener('noteon', ({ detail }) => this.#start(detail));
    piano.addEventListener('noteoff', ({ detail }) => this.#end(detail));
    practice.addEventListener('change', this.#wake);
    practice.addEventListener('judge', ({ detail }) => {
      detail.note.judgedAt = this.#engine.now;
    });
  }

  #resize = () => {
    const dpr = window.devicePixelRatio || 1;
    const { width, height, left } = this.#canvas.getBoundingClientRect();
    this.#width = width;
    this.#height = height;
    this.#canvas.width = Math.round(width * dpr);
    this.#canvas.height = Math.round(height * dpr);
    this.#ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    CHARS.forEach(char => {
      const key = this.#container
        .querySelector(`.key[data-key="${char}"]`)
        .getBoundingClientRect();
      const laneWidth = key.width * LANE_WIDTH;
      this.#lanes[char] = {
        x: key.left - left + (key.width - laneWidth) / 2,
        width: laneWidth,
      };
    });
    if (!this.#frame) this.#draw();
  };

  #wake = () => {
    this.#frame ??= requestAnimationFrame(this.#draw);
  };

  // hue follows the pitch class, lightness the octave
  #color(char, octave) {
    const hue = CHARS.indexOf(char) * 30;
    return `hsl(${hue} 90% ${Math.min(85, Math.max(35, 60 + octave * 8))}%)`;
  }

  #start({ char, octave, channel }) {
    this.#streaks.push({
      char,
      octave,
      channel,
      start: performance.now(),
      end: null,
      color: this.#color(char, octave),
    });
    this.#wake();
  }

  #end({ char, octave, channel }) {
    const streak = this.#streaks.findLast(
      s => s.char === char && s.octave === octave && s.channel === channel && s.end === null
    );
    if (streak) streak.end = performance.now();
  }

  #bar(char, top, bottom, color, alpha) {
    const lane = this.#lanes[char];
    if (!lane || bottom < 0 || top > this.#height) return;
    const ctx = this.#ctx;
    const height = Math.max(MIN_HEIGHT, bottom - top);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.roundRect
      ? ctx.roundRect(lane.x, bottom - height, lane.width, height, 4)
      : ctx.rect(lane.x, bottom - height, lane.width, height);
    ctx.fill();
  }

  #drawStreaks(now) {
    const height = this.#height;
    const rise = since => ((now - since) * SPEED) / 1000;
    this.#streaks = this.#streaks.filter(s => s.end === null || height - rise(s.end) > 0);
    this.#streaks.forEach(s => {
      const bottom = s.end === null ? height : height - rise(s.end);
      const top = height - rise(s.start);
      this.#bar(s.char, top, bottom, s.color, 0.3 + (0.7 * bottom) / height);
    });
  }

  // notes fall toward the keys and reach them at their time
  #drawPractice() {
    const now = this.#engine.now;
    const height = this.#height;
    this.#practice.notes.forEach(note => {
      const bottom = height - (note.time - now) * SPEED;
      const top = height - (note.end - now) * SPEED;
      const flashing = note.result && now - note.judgedAt < FLASH;
      const color = note.result
        ? RESULT_COLORS[note.result]
        : this.#color(note.char, note.octave);
      const alpha = note.result === 'miss' ? 0.3 : flashing || !note.result ? 0.9 : 0.15;
      this.#bar(note.char, top, bottom, color, alpha);
    });
  }

  #drawScore() {
    const { score, active } = this.#practice;
    if (!score) return;
    const ctx = this.#ctx;
    const { perfect, good, miss, combo, best } = score;
    const text = active
      ? `PERFECT ${perfect}  GOOD ${good}  MISS ${miss}  COMBO ${combo}`
      : `${Math.round(this.#practice.accuracy * 100)}%  -  BEST COMBO ${best}  -  MISS ${miss}`;
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.fillStyle = getComputedStyle(this.#canvas).color;
    ctx.font = '600 16px sans-serif';
    ctx.fillText(text, 12, 24);
  }

  #draw = () => {
    this.#frame = null;
    this.#ctx.clearRect(0, 0, this.#width, this.#height);
    this.#drawStreaks(performance.now());
    this.#practice.active && this.#drawPractice();
    this.#drawScore();

    if (this.#streaks.length || this.#practice.active) {
      this.#frame = requestAnimationFrame(this.#draw);
    }
  };
}

export default Visualizer;
