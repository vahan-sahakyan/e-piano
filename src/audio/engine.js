import { createVoice, releaseVoice, createNoise, playDrum } from './instruments.js';
import { frequency } from '../core/piano.js';

const REVERB_TIME = 2.5; // room tail, s
const REVERB_MIX = 0.35;
const RENDER_TAIL = 2.5; // s rendered after the last note

// decaying stereo noise works as a room impulse response
const createImpulse = ctx => {
  const length = Math.round(ctx.sampleRate * REVERB_TIME);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4;
    }
  }
  return impulse;
};

// notes go to input (dry + reverb send), drums straight to out
const createChain = ctx => {
  // keeps loud chords and the reverb tail from clipping
  const out = new DynamicsCompressorNode(ctx, { threshold: -10, knee: 10, ratio: 4 });
  out.connect(ctx.destination);
  const input = new GainNode(ctx, { gain: 0.8 });
  const wet = new GainNode(ctx, { gain: 0 });
  input.connect(out);
  input
    .connect(new ConvolverNode(ctx, { buffer: createImpulse(ctx) }))
    .connect(wet)
    .connect(out);
  return { input, wet, out };
};

class Engine {
  isReverb = false;
  #ctx = new AudioContext({ latencyHint: 'interactive' });
  #chain = createChain(this.#ctx);
  #noise = createNoise(this.#ctx);
  #buffers = {};

  constructor() {
    // browsers keep audio suspended until a user gesture; touch counts only on release
    ['keydown', 'pointerdown', 'pointerup', 'touchend'].forEach(type =>
      document.addEventListener(type, this.resume, true)
    );
  }

  get now() {
    return this.#ctx.currentTime;
  }

  resume = () =>
    this.#ctx.state === 'running' ? Promise.resolve() : this.#ctx.resume();

  load(folder, chars) {
    chars.forEach(async char => {
      try {
        const url = `./assets/samples/${folder}/key_${char}.mp3`;
        const data = await (await fetch(url)).arrayBuffer();
        this.#buffers[char] = await this.#ctx.decodeAudioData(data);
      } catch (err) {
        console.error(`failed to load sample for '${char}'`, err);
      }
    });
  }

  setReverb(on) {
    this.isReverb = on;
    const target = on ? REVERB_MIX : 0;
    this.#chain.wet.gain.setTargetAtTime(target, this.#ctx.currentTime, 0.05);
  }

  start(char, octave, options) {
    const source = this.#source(char, octave);
    return createVoice(this.#ctx, this.#chain.input, source, options);
  }

  damp(voice, when = 0) {
    releaseVoice(voice, Math.max(when, this.#ctx.currentTime));
  }

  drum(kind, when) {
    playDrum(this.#ctx, this.#chain.out, kind, when, this.#noise);
  }

  // bypasses the compressor and reverb, so it stays dry and steady
  click(when, accent) {
    const ctx = this.#ctx;
    const osc = new OscillatorNode(ctx, { frequency: accent ? 1760 : 1320 });
    const gain = new GainNode(ctx, { gain: 0 });
    osc.connect(gain).connect(ctx.destination);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.3, when + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.06);
    osc.start(when);
    osc.stop(when + 0.07);
  }

  /**
   * Renders notes and drum hits offline into an audio buffer.
   * @param notes { char, octave, on, off, velocity, instrument }, times in s
   * @param hits [drum kind, time in s]
   * @param duration s before the reverb tail
   */
  render(notes, hits, duration) {
    const { sampleRate } = this.#ctx;
    const length = Math.ceil((duration + RENDER_TAIL) * sampleRate);
    const ctx = new OfflineAudioContext(2, length, sampleRate);
    const chain = createChain(ctx);
    chain.wet.gain.value = this.isReverb ? REVERB_MIX : 0;
    const noise = createNoise(ctx);

    notes.forEach(({ char, octave, on, off, velocity, instrument }) => {
      const source = this.#source(char, octave);
      const voice = createVoice(ctx, chain.input, source, {
        when: on,
        velocity,
        instrument,
      });
      voice && releaseVoice(voice, off);
    });
    hits.forEach(([kind, when]) => playDrum(ctx, chain.out, kind, when, noise));
    return ctx.startRendering();
  }

  #source(char, octave) {
    return {
      buffer: this.#buffers[char],
      frequency: frequency(char, octave),
      octave,
    };
  }
}

export default Engine;
