export const BEATS_PER_BAR = 4;
export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const DEFAULT_BPM = 100;

const LOOKAHEAD = 0.1; // s of clicks handed to the audio clock ahead of time
const TICK = 25; // ms between scheduling passes
const START_DELAY = 0.05; // s

export const barLength = bpm => (BEATS_PER_BAR * 60) / bpm;

/**
 * Clicks on the audio clock, so the grid stays exact regardless of timer jitter.
 * Emits 'change' and 'beat' ({ when, accent }).
 */
class Metronome extends EventTarget {
  bpm = DEFAULT_BPM;
  enabled = false;
  #engine;
  #origin = 0;
  #next = 0;
  #timer = null;

  constructor(engine) {
    super();
    this.#engine = engine;
  }

  get beat() {
    return 60 / this.bpm;
  }

  setBpm(bpm) {
    this.bpm = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
    this.enabled && this.align(this.#engine.now + START_DELAY);
    this.dispatchEvent(new Event('change'));
  }

  // origin anchors beat 1 of the grid, e.g. to the start of a playing loop
  async setEnabled(on, origin) {
    this.enabled = on;
    clearInterval(this.#timer);
    this.#timer = null;
    this.dispatchEvent(new Event('change'));
    if (!on) return;

    await this.#engine.resume();
    if (!this.enabled || this.#timer) return;
    this.align(origin ?? this.#engine.now + START_DELAY);
    this.#timer = setInterval(this.#tick, TICK);
    this.#tick();
  }

  align(origin) {
    this.#origin = origin;
    this.#next = Math.max(0, Math.ceil((this.#engine.now - origin) / this.beat));
  }

  // first downbeat at least `lead` seconds away
  nextDownbeat(lead) {
    const bar = barLength(this.bpm);
    const bars = Math.ceil((this.#engine.now + lead - this.#origin) / bar);
    return this.#origin + Math.max(0, bars) * bar;
  }

  #tick = () => {
    const engine = this.#engine;
    const until = engine.now + LOOKAHEAD;
    for (let when = this.#beatTime(); when < until; when = this.#beatTime()) {
      const accent = this.#next % BEATS_PER_BAR === 0;
      this.#next++;
      // beats missed while the tab was throttled are skipped, not bunched
      if (when < engine.now) continue;

      engine.click(when, accent);
      setTimeout(
        () =>
          this.dispatchEvent(
            new CustomEvent('beat', { detail: { when, accent } })
          ),
        (when - engine.now) * 1000
      );
    }
  };

  #beatTime() {
    return this.#origin + this.#next * this.beat;
  }
}

export default Metronome;
