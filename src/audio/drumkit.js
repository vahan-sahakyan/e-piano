import { DRUMS } from '../core/sounds.js';

// drum sounds built from oscillators and noise, live and offline alike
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
