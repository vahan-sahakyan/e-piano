export const BEATS_PER_BAR = 4;
export const STEPS_PER_BEAT = 4;
export const STEPS_PER_BAR = BEATS_PER_BAR * STEPS_PER_BEAT;
export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const DEFAULT_BPM = 100;

const LOOKAHEAD = 0.1; // s of steps handed to the audio clock ahead of time
const TICK = 25; // ms between scheduling passes
const START_DELAY = 0.05; // s

export const barLength = bpm => (BEATS_PER_BAR * 60) / bpm;

/**
 * 16th-note grid on the audio clock, shared by the metronome, drums and
 * arpeggiator, so they stay exact regardless of timer jitter. Runs while
 * anything is subscribed. Emits 'change' and 'beat' ({ when, accent }).
 */
class Clock extends EventTarget {
  bpm = DEFAULT_BPM;
  click = false;
  #engine;
  #origin = 0;
  #next = 0;
  #timer = null;
  #starting = false;
  #subscribers = new Set();

  constructor(engine) {
    super();
    this.#engine = engine;
  }

  get beat() {
    return 60 / this.bpm;
  }

  get step() {
    return this.beat / STEPS_PER_BEAT;
  }

  get running() {
    return this.#timer !== null || this.#starting;
  }

  setBpm(bpm) {
    this.bpm = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
    this.running && this.align(this.#engine.now + START_DELAY);
    this.dispatchEvent(new Event('change'));
  }

  // origin anchors beat 1, e.g. to the start of a playing loop
  setClick(on, origin) {
    this.click = on;
    on ? this.subscribe(this.#clickStep, origin) : this.unsubscribe(this.#clickStep);
    this.dispatchEvent(new Event('change'));
  }

  // fn(step index from origin, audio time)
  subscribe(fn, origin) {
    this.#subscribers.add(fn);
    if (this.running) return origin !== undefined && this.align(origin);
    this.#start(origin);
  }

  unsubscribe(fn) {
    this.#subscribers.delete(fn);
    if (this.#subscribers.size) return;
    clearInterval(this.#timer);
    this.#timer = null;
  }

  align(origin) {
    this.#origin = origin;
    this.#next = Math.max(0, Math.ceil((this.#engine.now - origin) / this.step));
  }

  // first downbeat at least `lead` seconds away
  nextDownbeat(lead) {
    const bar = barLength(this.bpm);
    const bars = Math.ceil((this.#engine.now + lead - this.#origin) / bar);
    return this.#origin + Math.max(0, bars) * bar;
  }

  async #start(origin) {
    this.#starting = true;
    await this.#engine.resume();
    this.#starting = false;
    if (!this.#subscribers.size || this.#timer) return;
    this.align(origin ?? this.#engine.now + START_DELAY);
    this.#timer = setInterval(this.#tick, TICK);
    this.#tick();
  }

  #tick = () => {
    const now = this.#engine.now;
    for (let when = this.#stepTime(); when < now + LOOKAHEAD; when = this.#stepTime()) {
      const index = this.#next++;
      // steps missed while the tab was throttled are skipped, not bunched
      if (when < now) continue;
      this.#subscribers.forEach(fn => fn(index, when));
    }
  };

  #stepTime() {
    return this.#origin + this.#next * this.step;
  }

  #clickStep = (index, when) => {
    if (index % STEPS_PER_BEAT) return;
    const accent = index % STEPS_PER_BAR === 0;
    this.#engine.click(when, accent);
    setTimeout(
      () => this.dispatchEvent(new CustomEvent('beat', { detail: { when, accent } })),
      (when - this.#engine.now) * 1000
    );
  };
}

export default Clock;
