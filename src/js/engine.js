const DAMP_TIME = 0.1; // fade-out on release, seconds
const REVERB_TIME = 2.5; // room tail, seconds
const REVERB_MIX = 0.35;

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

class Engine {
  #ctx = new AudioContext({ latencyHint: 'interactive' });
  #buffers = {};
  #input;
  #wet;

  constructor() {
    const ctx = this.#ctx;
    // keeps loud chords and the reverb tail from clipping
    const out = new DynamicsCompressorNode(ctx, {
      threshold: -10,
      knee: 10,
      ratio: 4,
    });
    out.connect(ctx.destination);

    this.#input = new GainNode(ctx, { gain: 0.8 });
    this.#wet = new GainNode(ctx, { gain: 0 });
    this.#input.connect(out);
    this.#input
      .connect(new ConvolverNode(ctx, { buffer: createImpulse(ctx) }))
      .connect(this.#wet)
      .connect(out);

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

  load(instrument, chars) {
    chars.forEach(async char => {
      try {
        const url = `./src/${instrument}Samples/key_${char}.mp3`;
        const data = await (await fetch(url)).arrayBuffer();
        this.#buffers[char] = await this.#ctx.decodeAudioData(data);
      } catch (err) {
        console.error(`failed to load sample for '${char}'`, err);
      }
    });
  }

  setReverb(on) {
    const target = on ? REVERB_MIX : 0;
    this.#wet.gain.setTargetAtTime(target, this.#ctx.currentTime, 0.05);
  }

  // octaves are shifted by playback speed, so no extra samples are needed
  start(char, octave, when = 0) {
    const buffer = this.#buffers[char];
    if (!buffer) return null;

    const source = new AudioBufferSourceNode(this.#ctx, {
      buffer,
      playbackRate: 2 ** octave,
    });
    const gain = new GainNode(this.#ctx);
    source.connect(gain).connect(this.#input);
    source.start(when);
    return { source, gain };
  }

  damp({ source, gain }, when = 0) {
    const time = Math.max(when, this.#ctx.currentTime);
    gain.gain.setTargetAtTime(0, time, DAMP_TIME / 5);
    source.stop(time + DAMP_TIME);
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
}

export default Engine;
