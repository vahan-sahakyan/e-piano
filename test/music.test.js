import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Piano from '../src/core/piano.js';
import Clock from '../src/core/clock.js';
import Arpeggiator from '../src/music/arp.js';
import Performer from '../src/music/performer.js';
import Practice from '../src/music/practice.js';
import Recorder from '../src/music/recorder.js';
import Sequencer from '../src/music/sequencer.js';
import { fakeEngine, wait, waitUntil } from './helpers.js';

const setup = () => {
  const engine = fakeEngine();
  const piano = new Piano(engine);
  const clock = new Clock(engine);
  const arp = new Arpeggiator(piano, engine, clock);
  return { engine, piano, clock, arp, performer: new Performer(piano, arp) };
};

const notesOf = engine => engine.started.map(n => `${n.char}${n.octave}`);

describe('performer', () => {
  it('plays major chords, minor with shift', () => {
    const { engine, performer } = setup();
    performer.chord = true;
    performer.press('key:a', 'a', 0);
    performer.press('key:j', 'j', 0, { minor: true });
    assert.deepEqual(notesOf(engine), ['a0', 'd0', 'g0', 'j0', 's1', 't1']);
  });

  it('releases what a press started, even after an octave change', () => {
    const { piano, performer } = setup();
    const released = [];
    piano.addEventListener('noteoff', ({ detail }) => released.push(detail.octave));
    performer.press('key:a', 'a', performer.octave);
    performer.setOctave(1);
    performer.release('key:a');
    assert.deepEqual(released, [0]);
  });

  it('clamps the octave', () => {
    const { performer } = setup();
    [1, 1, 1, 1].forEach(step => performer.setOctave(step));
    assert.equal(performer.octave, 2);
  });
});

describe('arpeggiator', () => {
  it('plays held notes upwards on 16ths', async () => {
    const { clock, piano, performer, arp } = setup();
    clock.setBpm(240);
    const played = [];
    piano.addEventListener('noteon', ({ detail }) => played.push(detail.char));
    arp.setMode(1);
    ['g', 'a', 'd'].forEach(char => performer.press(char, char, 0));
    await wait(clock.step * 1000 * 6.5);
    ['g', 'a', 'd'].forEach(char => performer.release(char));
    assert.equal(played.slice(0, 6).join(''), 'adgadg');
  });

  // a note already handed to the audio clock still plays
  it('stops scheduling with the last released note', async () => {
    const { clock, piano, performer, arp } = setup();
    let count = 0;
    piano.addEventListener('noteon', () => count++);
    arp.setMode(1);
    performer.press('a', 'a', 0);
    await wait(clock.step * 1000 * 2);
    performer.release('a');
    await wait(clock.step * 1000);
    const after = count;
    await wait(clock.step * 1000 * 3);
    assert.equal(count, after);
  });
});

describe('practice', () => {
  it('scores perfect, good and missed notes', async () => {
    const { engine, piano, clock } = setup();
    const recorder = new Recorder(piano, engine, clock, () => false);
    recorder.load('b6o.n1jk.l0.2a0.2A64.2d64.2D64.2g64.2G64');
    const practice = new Practice(piano, engine, clock, recorder);
    practice.start();
    const [first, second, third] = practice.notes;
    // the octave doesn't matter
    await waitUntil(engine, first.time, 20);
    piano.noteOn('a', 1);
    await waitUntil(engine, second.time, 100);
    piano.noteOn('d', 0);
    await waitUntil(engine, third.time, 250);
    const { perfect, good, miss, best } = practice.score;
    assert.deepEqual({ perfect, good, miss, best }, { perfect: 1, good: 1, miss: 1, best: 2 });
    practice.stop();
  });
});

describe('sequencer', () => {
  it('round-trips its pattern code', () => {
    const { engine, clock } = setup();
    const drums = new Sequencer(engine, clock);
    drums.toggle(0, 1);
    const other = new Sequencer(engine, clock);
    assert.ok(other.load(drums.code));
    assert.ok(other.pattern[0][1]);
    assert.equal(other.load('zz'), false);
  });

  it('lists hits for export', () => {
    const { engine, clock } = setup();
    const drums = new Sequencer(engine, clock);
    const hits = drums.hits(1, 0.25);
    assert.deepEqual(hits.filter(([kind]) => kind === 0).map(([, time]) => time), [0]);
    assert.equal(hits.filter(([kind]) => kind === 2).length, 2);
  });

  it('plays its pattern on the clock', async () => {
    const { engine, clock } = setup();
    const drums = new Sequencer(engine, clock);
    drums.setEnabled(true);
    await wait(150);
    drums.setEnabled(false);
    assert.ok(engine.drums.some(hit => hit.kind === 0));
  });
});
