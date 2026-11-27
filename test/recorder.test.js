import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Piano from '../src/core/piano.js';
import Clock from '../src/core/clock.js';
import Recorder from '../src/music/recorder.js';
import { fakeEngine, wait, waitUntil } from './helpers.js';

// 240 bpm keeps bars at 1 s
const setup = async ({ gridded = true } = {}) => {
  const engine = fakeEngine();
  const piano = new Piano(engine);
  const clock = new Clock(engine);
  const recorder = new Recorder(piano, engine, clock, () => clock.click);
  clock.setBpm(240);
  gridded && clock.setClick(true);
  await wait(20);
  return { engine, piano, clock, recorder };
};

const tap = async (piano, char, ms = 50) => {
  piano.noteOn(char, 0);
  await wait(ms);
  piano.noteOff(char, 0);
};

describe('recorder', () => {
  it('records a free-time take from the first note to stop', async () => {
    const { piano, recorder } = await setup({ gridded: false });
    recorder.record();
    await wait(50);
    await tap(piano, 'a', 100);
    await wait(50);
    recorder.stopRecording();
    assert.equal(recorder.takeBpm, null);
    assert.ok(Math.abs(recorder.cycleLength - 0.15) < 0.03);
    assert.equal(recorder.cycleNotes()[0].on, 0);
  });

  it('counts in and rounds a grid take to whole bars', async () => {
    const { engine, piano, clock, recorder } = await setup();
    recorder.record();
    assert.equal(recorder.state, 'counting');
    // 30 ms early still lands on the downbeat
    await waitUntil(engine, recorder.recordStart, -30);
    await tap(piano, 'a', 130);
    await waitUntil(engine, recorder.recordStart + 1.03);
    recorder.stopRecording();
    clock.setClick(false);
    assert.equal(recorder.takeBpm, 240);
    assert.equal(recorder.cycleLength, 1);
    assert.equal(recorder.cycleNotes()[0].on, 0);
  });

  it('drops notes played too early in the count-in', async () => {
    const { engine, piano, clock, recorder } = await setup();
    recorder.record();
    await waitUntil(engine, recorder.recordStart, -200);
    await tap(piano, 'd', 20);
    await waitUntil(engine, recorder.recordStart, 100);
    await tap(piano, 'a');
    await waitUntil(engine, recorder.recordStart + 1);
    recorder.stopRecording();
    clock.setClick(false);
    assert.deepEqual(recorder.cycleNotes().map(n => n.char), ['a']);
  });

  it('overdubs a layer onto the loop, quantizes and undoes it', async () => {
    const { engine, piano, clock, recorder } = await setup();
    recorder.record();
    await waitUntil(engine, recorder.recordStart, 5);
    await tap(piano, 'a', 130);
    await waitUntil(engine, recorder.recordStart + 1.02);
    recorder.stopRecording();
    clock.setClick(false);

    recorder.loop = true;
    recorder.record();
    assert.ok(recorder.isPlaying);
    assert.equal(recorder.state, 'recording');
    // played in the second pass, folds back to 0.37 s
    await waitUntil(engine, recorder.cycleStart + 1.37);
    await tap(piano, 'g');
    await wait(50);
    recorder.stopRecording();
    assert.equal(recorder.layerCount, 2);

    const g = recorder.cycleNotes().find(n => n.char === 'g');
    assert.equal(g.channel, 'layer1');
    assert.ok(Math.abs(g.on - 0.37) < 0.03);
    recorder.quantize = 16;
    assert.equal(recorder.cycleNotes().find(n => n.char === 'g').on, 0.375);

    const heard = [];
    piano.addEventListener('noteon', ({ detail }) => heard.push(detail));
    await wait(1100);
    assert.ok(heard.some(n => n.char === 'a' && n.channel === 'layer0'));
    assert.ok(heard.some(n => n.char === 'g' && n.channel === 'layer1'));

    recorder.undo();
    assert.equal(recorder.layerCount, 1);
    recorder.stop();
  });

  it('loops passes back to back on the grid', async () => {
    const { engine, piano, clock, recorder } = await setup();
    recorder.record();
    await waitUntil(engine, recorder.recordStart, 5);
    await tap(piano, 'a');
    await waitUntil(engine, recorder.recordStart + 0.98);
    recorder.stopRecording();
    clock.setClick(false);

    recorder.loop = true;
    recorder.play();
    const first = recorder.cycleStart;
    await wait(1100);
    assert.equal(recorder.cycleStart - first, 1);
    recorder.stop();
  });

  it('follows the tempo for grid takes', async () => {
    const { recorder, clock } = await setup();
    recorder.load('b6o.nrs.l0.2a0.2A3q');
    clock.setBpm(120);
    assert.equal(recorder.cycleLength, 2);
    clock.setClick(false);
  });

  it('survives the share link', async () => {
    const { recorder } = await setup({ gridded: false });
    const other = (await setup({ gridded: false })).recorder;
    recorder.load('b6o.nrs.l0.v7.2a5.2A3q.l0.2g8a.2G1e');
    assert.ok(other.load(recorder.code));
    assert.equal(other.layerCount, 2);
    assert.equal(other.code, recorder.code);
  });
});
