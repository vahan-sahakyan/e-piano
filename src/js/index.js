import Engine from './engine.js';
import Piano, { CHARS } from './piano.js';
import Keyboard from './keyboard.js';
import Metronome, { MIN_BPM, MAX_BPM, DEFAULT_BPM } from './metronome.js';
import Recorder from './recorder.js';
import Visualizer from './visualizer.js';

/**
 * Future version will have:
 * 1. a number of additional instruments
 * 2. ability to switch between them
 * 3. other optimizations
 */

const BPM_STEP = 5;

const instrument = 'piano';
const engine = new Engine();
engine.load(instrument, CHARS);

const piano = new Piano(engine);
const metronome = new Metronome(engine);
const recorder = new Recorder(piano, engine, metronome);
new Keyboard(piano);
new Visualizer(
  document.querySelector('.stage canvas'),
  document.querySelector('.piano-container'),
  piano
);

//////////////////
// CONTROLS
//////////////////

const $ = selector => document.querySelector(selector);
const reverbButton = $('.reverb');
const metroButton = $('.metro');
const bpmDown = $('.bpm-down');
const bpmUp = $('.bpm-up');
const loopButton = $('.loop');
const recordButton = $('.record');
const playButton = $('.play');
const shareButton = $('.share');
let isReverb = false;

const setToggle = (button, on) => {
  button.setAttribute('aria-pressed', on);
  button.querySelector('.toggle-value').textContent = on ? 'ON' : 'OFF';
};

const setReverb = on => {
  isReverb = on;
  engine.setReverb(on);
  setToggle(reverbButton, on);
};

const setLoop = on => {
  recorder.loop = on;
  setToggle(loopButton, on);
};

// the take and settings live in the hash, so the URL is the share link
const updateHash = () => {
  const params = new URLSearchParams();
  if (recorder.hasTake) params.set('take', recorder.code);
  if (metronome.bpm !== DEFAULT_BPM) params.set('bpm', metronome.bpm);
  if (isReverb) params.set('reverb', '1');
  if (recorder.loop) params.set('loop', '1');
  const hash = params.toString();
  history.replaceState(
    null,
    '',
    hash ? `#${hash}` : location.pathname + location.search
  );
};

const loadHash = () => {
  const params = new URLSearchParams(location.hash.slice(1));
  setReverb(params.get('reverb') === '1');
  setLoop(params.get('loop') === '1');
  const loaded = params.has('take') && recorder.load(params.get('take'));
  const bpm = +params.get('bpm') || (loaded && recorder.takeBpm);
  bpm && metronome.setBpm(bpm);
};

const recordLabel = state => {
  if (state === 'recording') return 'STOP';
  if (state !== 'counting') return 'REC';
  const beats = (recorder.recordStart - engine.now) / metronome.beat;
  return `IN ${Math.max(1, Math.ceil(beats - 0.01))}`;
};

const render = () => {
  const { state, hasTake } = recorder;
  const isRecording = state === 'recording' || state === 'counting';
  recordButton.textContent = recordLabel(state);
  recordButton.classList.toggle('recording', isRecording);
  playButton.textContent = state === 'playing' ? 'STOP' : 'PLAY';
  playButton.disabled = !hasTake || isRecording;
  shareButton.disabled = !hasTake;

  // tempo is locked while the grid is in use
  $('.bpm-value').textContent = metronome.bpm;
  bpmDown.disabled = state !== 'idle' || metronome.bpm <= MIN_BPM;
  bpmUp.disabled = state !== 'idle' || metronome.bpm >= MAX_BPM;
  setToggle(metroButton, metronome.enabled);
};

const toggleMetronome = () =>
  metronome.setEnabled(!metronome.enabled, recorder.cycleStart ?? undefined);

reverbButton.addEventListener('click', () => {
  setReverb(!isReverb);
  updateHash();
});
loopButton.addEventListener('click', () => {
  setLoop(!recorder.loop);
  updateHash();
});
metroButton.addEventListener('click', toggleMetronome);
bpmDown.addEventListener('click', () =>
  metronome.setBpm(metronome.bpm - BPM_STEP)
);
bpmUp.addEventListener('click', () => metronome.setBpm(metronome.bpm + BPM_STEP));
recordButton.addEventListener('click', () =>
  recorder.state === 'idle' || recorder.state === 'playing'
    ? recorder.record()
    : recorder.stop()
);
playButton.addEventListener('click', () =>
  recorder.state === 'playing' ? recorder.stop() : recorder.play()
);
shareButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
  } catch {
    window.prompt('Copy this link', location.href);
    return;
  }
  shareButton.textContent = 'COPIED';
  setTimeout(() => (shareButton.textContent = 'SHARE'), 1500);
});

document.addEventListener('keydown', e => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyM') toggleMetronome();
});

metronome.addEventListener('beat', ({ detail }) => {
  metroButton.classList.add('beat');
  metroButton.classList.toggle('accent', detail.accent);
  setTimeout(() => metroButton.classList.remove('beat'), 100);
  recorder.state === 'counting' && render();
});
metronome.addEventListener('change', () => {
  render();
  updateHash();
});
recorder.addEventListener('change', () => {
  render();
  updateHash();
});
window.addEventListener('hashchange', loadHash);

loadHash();
render();
