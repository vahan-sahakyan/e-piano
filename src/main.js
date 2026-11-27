import Engine from './audio/engine.js';
import Piano from './core/piano.js';
import Clock from './core/clock.js';
import { CHARS } from './core/notes.js';
import Arpeggiator from './music/arp.js';
import Performer from './music/performer.js';
import Practice from './music/practice.js';
import Recorder from './music/recorder.js';
import Sequencer from './music/sequencer.js';
import KeyboardInput from './input/keyboard.js';
import { connectMidi, isMidiSupported } from './input/midi.js';
import { mountControls } from './ui/controls.js';
import { mountDrumGrid } from './ui/drum-grid.js';
import { mountKeys } from './ui/keys.js';
import Visualizer from './ui/visualizer.js';
import { createUrlState } from './state/url.js';

const $ = selector => document.querySelector(selector);

const engine = new Engine();
engine.load('piano', CHARS);
// browsers keep audio suspended until a user gesture; touch counts only on release
['keydown', 'pointerdown', 'pointerup', 'touchend'].forEach(type =>
  document.addEventListener(type, engine.resume, true)
);

const piano = new Piano(engine);
const clock = new Clock(engine);
const drums = new Sequencer(engine, clock);
const arp = new Arpeggiator(piano, engine, clock);
// a new take snaps to bars when the grid is audible
const recorder = new Recorder(piano, engine, clock, () => clock.click || drums.enabled);
const practice = new Practice(piano, engine, clock, recorder);
const performer = new Performer(piano, arp);
const app = { engine, piano, clock, drums, arp, recorder, practice, performer };

new KeyboardInput($('.piano-container'), performer, piano);
mountKeys(piano, performer);
mountDrumGrid($('.drum-grid'), drums);
new Visualizer($('.stage canvas'), $('.piano-container'), piano, engine, practice);

const url = createUrlState(app);
const render = mountControls(app, url, {
  supported: isMidiSupported(),
  connect: onChange => connectMidi(performer, piano, onChange),
});
const load = () => {
  url.load();
  render();
};
window.addEventListener('hashchange', load);
load();
