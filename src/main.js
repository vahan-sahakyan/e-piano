import Engine from './audio/engine.js';
import Piano from './core/piano.js';
import { CHARS } from './core/notes.js';
import { INSTRUMENTS } from './core/sounds.js';
import KeyboardInput from './input/keyboard.js';
import Performer from './music/performer.js';
import { mountKeys } from './ui/keys.js';
import Clock, { MIN_BPM, MAX_BPM, DEFAULT_BPM } from './core/clock.js';
import Sequencer from './music/sequencer.js';
import { mountDrumGrid } from './ui/drum-grid.js';
import Arpeggiator, { ARP_MODES } from './music/arp.js';
import Recorder from './music/recorder.js';
import Practice from './music/practice.js';
import Visualizer from './ui/visualizer.js';
import { connectMidi, isMidiSupported } from './input/midi.js';
import { toWav } from './audio/wav.js';

const BPM_STEP = 5;
const QUANTIZE = [0, 8, 16];
const EXPORT_LOOPS = 4; // passes rendered while looping

const $ = selector => document.querySelector(selector);

const engine = new Engine();
engine.load('piano', CHARS);
// browsers keep audio suspended until a user gesture; touch counts only on release
['keydown', 'pointerdown', 'pointerup', 'touchend'].forEach(type =>
  document.addEventListener(type, engine.resume, true)
);

const download = (blob, name) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

const piano = new Piano(engine);
const clock = new Clock(engine);
const drums = new Sequencer(engine, clock);
const arp = new Arpeggiator(piano, engine, clock);
// a new take snaps to bars when the grid is audible
const recorder = new Recorder(piano, engine, clock, () => clock.click || drums.enabled);
const practice = new Practice(piano, engine, clock, recorder);
const performer = new Performer(piano, arp);
new KeyboardInput($('.piano-container'), performer, piano);
mountKeys(piano, performer);
new Visualizer($('.stage canvas'), $('.piano-container'), piano, engine, practice);
mountDrumGrid($('.drum-grid'), drums);
const defaultDrums = drums.code;

//////////////////
// CONTROLS
//////////////////

const onOff = on => (on ? 'ON' : 'OFF');
const show = (button, value, pressed) => {
  button.querySelector('.value').textContent = value;
  pressed !== undefined && button.setAttribute('aria-pressed', pressed);
};

// new grid parts line up with the playing loop
const loopOrigin = () => recorder.cycleStart ?? undefined;

const actions = {
  instrument: () => (piano.instrument = (piano.instrument + 1) % INSTRUMENTS.length),
  chord: () => (performer.chord = !performer.chord),
  arp: () => arp.setMode((arp.mode + 1) % ARP_MODES.length),
  reverb: () => engine.setReverb(!engine.isReverb),
  metro: () => clock.setClick(!clock.click, loopOrigin()),
  drums: () => drums.setEnabled(!drums.enabled, loopOrigin()),
  quantize: () =>
    (recorder.quantize =
      QUANTIZE[(QUANTIZE.indexOf(recorder.quantize) + 1) % QUANTIZE.length]),
  loop: () => (recorder.loop = !recorder.loop),
};
const shortcuts = {
  KeyI: 'instrument',
  KeyC: 'chord',
  KeyR: 'arp',
  KeyM: 'metro',
  KeyB: 'drums',
  KeyQ: 'quantize',
  KeyL: 'loop',
};
const buttons = Object.fromEntries(
  Object.keys(actions).map(name => [name, $(`[data-action="${name}"]`)])
);
const recordButton = $('.record');
const playButton = $('.play');
const undoButton = $('.undo');
const practiceButton = $('.practice');
const exportButton = $('.export');
const shareButton = $('.share');
const midiButton = $('.midi');
const bpmDown = $('.bpm-down');
const bpmUp = $('.bpm-up');
let isExporting = false;

// the take and settings live in the hash, so the URL is the share link
const updateHash = () => {
  const params = new URLSearchParams();
  recorder.hasTake && params.set('take', recorder.code);
  clock.bpm !== DEFAULT_BPM && params.set('bpm', clock.bpm);
  recorder.quantize && params.set('q', recorder.quantize);
  recorder.loop && params.set('loop', '1');
  engine.isReverb && params.set('reverb', '1');
  piano.instrument && params.set('inst', piano.instrument);
  drums.code !== defaultDrums && params.set('drums', drums.code);
  const hash = params.toString();
  history.replaceState(null, '', hash ? `#${hash}` : location.pathname + location.search);
};

const loadHash = () => {
  const params = new URLSearchParams(location.hash.slice(1));
  const instrument = +params.get('inst');
  const quantize = +params.get('q');
  engine.setReverb(params.get('reverb') === '1');
  recorder.loop = params.get('loop') === '1';
  recorder.quantize = QUANTIZE.includes(quantize) ? quantize : 0;
  piano.instrument = INSTRUMENTS[instrument] ? instrument : 0;
  params.has('drums') && drums.load(params.get('drums'));
  const loaded = params.has('take') && recorder.load(params.get('take'));
  const bpm = +params.get('bpm') || (loaded && recorder.takeBpm);
  bpm && clock.setBpm(bpm);
  render();
};

const recordLabel = state => {
  if (state === 'recording') return 'STOP';
  if (state === 'counting') {
    const beats = (recorder.recordStart - engine.now) / clock.beat;
    return `IN ${Math.max(1, Math.ceil(beats - 0.01))}`;
  }
  return recorder.hasTake ? 'OVERDUB' : 'REC';
};

const render = () => {
  const { state, hasTake } = recorder;
  const isRecording = state === 'recording' || state === 'counting';
  const isBusy = state !== 'idle' || practice.active;

  show(buttons.instrument, INSTRUMENTS[piano.instrument]);
  show(buttons.chord, onOff(performer.chord), performer.chord);
  show(buttons.arp, ARP_MODES[arp.mode], arp.enabled);
  show(buttons.reverb, onOff(engine.isReverb), engine.isReverb);
  show(buttons.metro, onOff(clock.click), clock.click);
  show(buttons.drums, onOff(drums.enabled), drums.enabled);
  show(buttons.loop, onOff(recorder.loop), recorder.loop);
  show(
    buttons.quantize,
    recorder.quantize ? `1/${recorder.quantize}` : 'OFF',
    recorder.quantize > 0
  );
  // free-time takes have no grid to snap to
  buttons.quantize.disabled = hasTake && !recorder.takeBpm;
  $('.drum-grid').hidden = !drums.enabled;

  // tempo is locked while the grid is in use
  $('.bpm-value').textContent = clock.bpm;
  bpmDown.disabled = isBusy || clock.bpm <= MIN_BPM;
  bpmUp.disabled = isBusy || clock.bpm >= MAX_BPM;

  recordButton.textContent = recordLabel(state);
  recordButton.classList.toggle('recording', isRecording);
  playButton.textContent = recorder.isPlaying ? 'STOP' : 'PLAY';
  playButton.disabled = !hasTake;
  undoButton.textContent = isRecording ? 'DROP' : 'UNDO';
  undoButton.disabled = !hasTake && !isRecording;
  practiceButton.textContent = practice.active ? 'STOP' : 'PRACTICE';
  practiceButton.disabled = !hasTake || isRecording;
  exportButton.textContent = isExporting ? 'RENDERING' : 'EXPORT';
  exportButton.disabled = !hasTake || isExporting;
  shareButton.disabled = !hasTake;
};

const runAction = name => {
  actions[name]();
  render();
  updateHash();
};

Object.entries(buttons).forEach(([name, button]) =>
  button.addEventListener('click', () => runAction(name))
);
document.addEventListener('keydown', e => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  shortcuts[e.code] && runAction(shortcuts[e.code]);
});

bpmDown.addEventListener('click', () => clock.setBpm(clock.bpm - BPM_STEP));
bpmUp.addEventListener('click', () => clock.setBpm(clock.bpm + BPM_STEP));

recordButton.addEventListener('click', () => {
  if (recorder.state === 'recording' || recorder.state === 'counting') {
    return recorder.stopRecording();
  }
  practice.stop();
  recorder.record();
});
playButton.addEventListener('click', () => {
  if (recorder.isPlaying) return recorder.stop();
  practice.stop();
  recorder.play();
});
undoButton.addEventListener('click', () => recorder.undo());
practiceButton.addEventListener('click', () =>
  practice.active ? practice.stop() : practice.start()
);

exportButton.addEventListener('click', async () => {
  isExporting = true;
  render();
  try {
    const passes = recorder.loop ? EXPORT_LOOPS : 1;
    const length = recorder.cycleLength;
    const notes = recorder.cycleNotes();
    const allNotes = [...Array(passes)].flatMap((_, pass) =>
      notes.map(note => ({
        ...note,
        on: note.on + pass * length,
        off: note.off + pass * length,
      }))
    );
    const hits = drums.enabled ? drums.hits(length * passes, clock.step) : [];
    const buffer = await engine.render(allNotes, hits, length * passes);
    download(toWav(buffer), 'e-piano.wav');
  } catch (err) {
    console.error('export failed', err);
  } finally {
    isExporting = false;
    render();
  }
});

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

// MIDI needs a secure context and a supporting browser
if (isMidiSupported()) {
  midiButton.addEventListener('click', () =>
    connectMidi(performer, piano, count =>
      show(midiButton, count ? `ON ${count}` : 'NONE', count > 0)
    ).catch(() => show(midiButton, 'BLOCKED', false))
  );
} else {
  show(midiButton, 'N/A');
  midiButton.disabled = true;
}

clock.addEventListener('beat', ({ detail }) => {
  buttons.metro.classList.add('beat');
  buttons.metro.classList.toggle('accent', detail.accent);
  setTimeout(() => buttons.metro.classList.remove('beat'), 100);
  recorder.state === 'counting' && render();
});
[clock, drums, recorder, practice].forEach(source =>
  source.addEventListener('change', () => {
    render();
    updateHash();
  })
);
window.addEventListener('hashchange', loadHash);

loadHash();
