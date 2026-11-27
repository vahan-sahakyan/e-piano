/**
 * Voice and drum builders. They take the context and destination, so the
 * live engine and the offline export render the same sound.
 */
export const INSTRUMENTS = ['PIANO', 'ORGAN', 'LEAD', 'CHIP', 'PAD'];
export const DRUMS = ['KICK', 'SNARE', 'HAT'];

const PIANO_RELEASE = 0.1; // damper fade-out, s

// partials are [frequency ratio, waveform, level]; times in s
const SYNTHS = {
  ORGAN: {
    partials: [
      [1, 'sine', 0.5],
      [2, 'sine', 0.25],
      [4, 'sine', 0.12],
    ],
    attack: 0.01,
    release: 0.08,
  },
  LEAD: {
    partials: [
      [1, 'sawtooth', 0.3],
      [1.006, 'sawtooth', 0.3],
    ],
    filter: 2400,
    attack: 0.01,
    decay: 0.3,
    sustain: 0.6,
    release: 0.15,
  },
  CHIP: {
    partials: [[1, 'square', 0.22]],
    attack: 0.003,
    decay: 0.1,
    sustain: 0.7,
    release: 0.05,
  },
  PAD: {
    partials: [
      [1, 'sawtooth', 0.18],
      [0.996, 'sawtooth', 0.18],
      [2.004, 'triangle', 0.14],
    ],
    filter: 1400,
    attack: 0.35,
    decay: 1,
    sustain: 0.7,
    release: 0.8,
  },
};

// source is { buffer, frequency, octave } of the note
export const createVoice = (ctx, destination, source, options) => {
  const { when = 0, velocity = 1, instrument = 0 } = options;
  const name = INSTRUMENTS[instrument] ?? INSTRUMENTS[0];
  const peak = velocity ** 1.5;

  if (name === 'PIANO') {
    if (!source.buffer) return null;
    const node = new AudioBufferSourceNode(ctx, {
      buffer: source.buffer,
      playbackRate: 2 ** source.octave,
    });
    const gain = new GainNode(ctx, { gain: peak });
    node.connect(gain).connect(destination);
    node.start(when);
    return { gain, nodes: [node], release: PIANO_RELEASE };
  }

  const synth = SYNTHS[name];
  const start = Math.max(when, ctx.currentTime);
  const gain = new GainNode(ctx, { gain: 0 });
  gain.connect(destination);
  let input = gain;
  if (synth.filter) {
    input = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: synth.filter });
    input.connect(gain);
  }

  const nodes = synth.partials.map(([ratio, type, level]) => {
    const osc = new OscillatorNode(ctx, { type, frequency: source.frequency * ratio });
    osc.connect(new GainNode(ctx, { gain: level })).connect(input);
    osc.start(start);
    return osc;
  });
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(peak, start + synth.attack);
  if (synth.decay) {
    gain.gain.setTargetAtTime(
      peak * synth.sustain,
      start + synth.attack,
      synth.decay / 3
    );
  }
  return { gain, nodes, release: synth.release };
};

export const releaseVoice = ({ gain, nodes, release }, time) => {
  const param = gain.gain;
  // holds the current level instead of jumping back when released mid-attack
  param.cancelAndHoldAtTime
    ? param.cancelAndHoldAtTime(time)
    : param.cancelScheduledValues(time);
  param.setTargetAtTime(0, time, release / 5);
  nodes.forEach(node => node.stop(time + release));
};

export const createNoise = ctx => {
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
};

const envelope = (ctx, destination, level, when, length) => {
  const gain = new GainNode(ctx, { gain: 0 });
  gain.connect(destination);
  gain.gain.setValueAtTime(level, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + length);
  return gain;
};

const tone = (ctx, destination, { from, to, type = 'sine' }, level, when, length) => {
  const osc = new OscillatorNode(ctx, { type, frequency: from });
  osc.frequency.setValueAtTime(from, when);
  osc.frequency.exponentialRampToValueAtTime(to, when + length * 0.4);
  osc.connect(envelope(ctx, destination, level, when, length));
  osc.start(when);
  osc.stop(when + length + 0.02);
};

const hiss = (ctx, destination, noise, filter, level, when, length) => {
  const node = new AudioBufferSourceNode(ctx, { buffer: noise });
  node
    .connect(new BiquadFilterNode(ctx, filter))
    .connect(envelope(ctx, destination, level, when, length));
  node.start(when);
  node.stop(when + length + 0.02);
};

export const playDrum = (ctx, destination, kind, when, noise) => {
  const drum = DRUMS[kind];
  if (drum === 'KICK') {
    tone(ctx, destination, { from: 150, to: 45 }, 1, when, 0.4);
  } else if (drum === 'SNARE') {
    tone(ctx, destination, { from: 220, to: 160, type: 'triangle' }, 0.4, when, 0.1);
    hiss(ctx, destination, noise, { type: 'bandpass', frequency: 1800, Q: 0.8 }, 0.7, when, 0.18);
  } else {
    hiss(ctx, destination, noise, { type: 'highpass', frequency: 7000 }, 0.35, when, 0.05);
  }
};
