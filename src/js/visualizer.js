import { CHARS } from './piano.js';

const SPEED = 120; // px per second
const MIN_HEIGHT = 4;
const LANE_WIDTH = 0.7; // share of the key width

/**
 * Draws a glowing streak above each key while it's held, rising once released.
 */
class Visualizer {
  #canvas;
  #ctx;
  #container;
  #width = 0;
  #height = 0;
  #lanes = {};
  #streaks = [];
  #frame = null;

  constructor(canvas, container, piano) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#container = container;

    const observer = new ResizeObserver(this.#resize);
    observer.observe(canvas);
    observer.observe(container);

    piano.addEventListener('noteon', ({ detail }) => this.#start(detail));
    piano.addEventListener('noteoff', ({ detail }) => this.#end(detail));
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

  // hue follows the pitch class, lightness the octave
  #start({ char, octave }) {
    const hue = CHARS.indexOf(char) * 30;
    const lightness = 60 + octave * 8;
    this.#streaks.push({
      char,
      octave,
      start: performance.now(),
      end: null,
      color: `hsl(${hue} 90% ${lightness}%)`,
    });
    this.#frame ??= requestAnimationFrame(this.#draw);
  }

  #end({ char, octave }) {
    const streak = this.#streaks.findLast(
      s => s.char === char && s.octave === octave && s.end === null
    );
    if (streak) streak.end = performance.now();
  }

  #draw = () => {
    this.#frame = null;
    const ctx = this.#ctx;
    const now = performance.now();
    const height = this.#height;
    const rise = since => ((now - since) * SPEED) / 1000;

    ctx.clearRect(0, 0, this.#width, height);
    this.#streaks = this.#streaks.filter(
      s => s.end === null || height - rise(s.end) > 0
    );

    this.#streaks.forEach(s => {
      const lane = this.#lanes[s.char];
      if (!lane) return;
      const bottom = s.end === null ? height : height - rise(s.end);
      const top = Math.min(height - rise(s.start), bottom - MIN_HEIGHT);

      ctx.globalAlpha = 0.3 + (0.7 * bottom) / height;
      ctx.fillStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect
        ? ctx.roundRect(lane.x, top, lane.width, bottom - top, 4)
        : ctx.rect(lane.x, top, lane.width, bottom - top);
      ctx.fill();
    });

    if (this.#streaks.length) {
      this.#frame = requestAnimationFrame(this.#draw);
    }
  };
}

export default Visualizer;
