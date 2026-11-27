import { DEFAULT_BPM } from '../core/clock.js';
import { INSTRUMENTS } from '../core/sounds.js';
import { QUANTIZE_STEPS } from '../music/recorder.js';

/**
 * Keeps the take and settings in the URL hash, so the URL is the share link.
 * Only values off their defaults are written.
 */
export const createUrlState = ({ engine, piano, clock, drums, recorder }) => {
  const defaultDrums = drums.code;

  const save = () => {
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

  const load = () => {
    const params = new URLSearchParams(location.hash.slice(1));
    const instrument = +params.get('inst');
    const quantize = +params.get('q');
    engine.setReverb(params.get('reverb') === '1');
    recorder.loop = params.get('loop') === '1';
    recorder.quantize = QUANTIZE_STEPS.includes(quantize) ? quantize : 0;
    piano.instrument = INSTRUMENTS[instrument] ? instrument : 0;
    params.has('drums') && drums.load(params.get('drums'));
    const loaded = params.has('take') && recorder.load(params.get('take'));
    const bpm = +params.get('bpm') || (loaded && recorder.takeBpm);
    bpm && clock.setBpm(bpm);
  };

  return { save, load };
};
