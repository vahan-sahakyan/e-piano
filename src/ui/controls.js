import { MIN_BPM, MAX_BPM } from '../core/clock.js';
import { INSTRUMENTS } from '../core/sounds.js';
import { ARP_MODES } from '../music/arp.js';
import { QUANTIZE_STEPS } from '../music/recorder.js';
import { renderTake } from '../music/export.js';
import { toWav } from '../audio/wav.js';

const BPM_STEP = 5;

const shortcuts = {
  KeyI: 'instrument',
  KeyC: 'chord',
  KeyR: 'arp',
  KeyM: 'metro',
  KeyB: 'drums',
  KeyQ: 'quantize',
  KeyL: 'loop',
};

const onOff = on => (on ? 'ON' : 'OFF');

const show = (button, value, pressed) => {
  button.querySelector('.value').textContent = value;
  pressed !== undefined && button.setAttribute('aria-pressed', pressed);
};

const download = (blob, name) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

/**
 * Wires the control rows to the app and keeps them rendered.
 * @param url { save } keeping the hash in sync
 * @param midi { supported, connect(onChange) }
 * @returns render
 */
export const mountControls = (app, url, midi) => {
  const { engine, piano, clock, drums, arp, recorder, practice, performer } = app;
  const $ = selector => document.querySelector(selector);

  // new grid parts line up with the playing loop
  const loopOrigin = () => recorder.cycleStart ?? undefined;
  const next = (list, value) => list[(list.indexOf(value) + 1) % list.length];

  const actions = {
    instrument: () => (piano.instrument = (piano.instrument + 1) % INSTRUMENTS.length),
    chord: () => (performer.chord = !performer.chord),
    arp: () => arp.setMode((arp.mode + 1) % ARP_MODES.length),
    reverb: () => engine.setReverb(!engine.isReverb),
    metro: () => clock.setClick(!clock.click, loopOrigin()),
    drums: () => drums.setEnabled(!drums.enabled, loopOrigin()),
    quantize: () => (recorder.quantize = next(QUANTIZE_STEPS, recorder.quantize)),
    loop: () => (recorder.loop = !recorder.loop),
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
    url.save();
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
      download(toWav(await renderTake(app)), 'e-piano.wav');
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
  if (midi.supported) {
    midiButton.addEventListener('click', () =>
      midi
        .connect(count => show(midiButton, count ? `ON ${count}` : 'NONE', count > 0))
        .catch(() => show(midiButton, 'BLOCKED', false))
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
      url.save();
    })
  );

  return render;
};
