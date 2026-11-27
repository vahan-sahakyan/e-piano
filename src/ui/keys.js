import { CHARS, MIN_OCTAVE, MAX_OCTAVE, noteNumber } from '../core/notes.js';

/**
 * Key highlights, the octave stepper and the sustain bar. Keys light up for
 * playback too, so the view follows the piano, not the input.
 */
export const mountKeys = (piano, performer) => {
  const $ = selector => document.querySelector(selector);
  const keys = Object.fromEntries(
    CHARS.map(char => [char, $(`.key[data-key="${char}"]`)])
  );
  const lit = new Map(); // channel:note -> key element
  const sustain = $('.sustain');
  const octaveDown = $('.octave-down');
  const octaveUp = $('.octave-up');

  // lights the key of each pitch within the visible octave
  const light = ({ char, octave, channel }, on) => {
    const n = noteNumber(char, octave);
    const id = `${channel}:${n}`;
    if (on) {
      const key = keys[CHARS[n - 12 * performer.octave]];
      if (!key) return;
      lit.set(id, key);
      key.classList.add('pressed');
      return;
    }
    const key = lit.get(id);
    if (!key) return;
    lit.delete(id);
    ![...lit.values()].includes(key) && key.classList.remove('pressed');
  };

  const renderOctave = () => {
    const { octave } = performer;
    $('.octave-value').textContent = octave > 0 ? `+${octave}` : octave;
    octaveDown.disabled = octave === MIN_OCTAVE;
    octaveUp.disabled = octave === MAX_OCTAVE;
  };

  piano.addEventListener('noteon', ({ detail }) => light(detail, true));
  piano.addEventListener('noteoff', ({ detail }) => light(detail, false));
  piano.addEventListener('sustain', ({ detail }) => {
    sustain.setAttribute('aria-pressed', detail.on);
    $('.sustain-toggle').textContent = detail.on ? 'ON' : 'OFF';
  });
  sustain.addEventListener('click', () => piano.setSustain(!piano.isSustained));

  performer.addEventListener('change', renderOctave);
  octaveDown.addEventListener('click', () => performer.setOctave(-1));
  octaveUp.addEventListener('click', () => performer.setOctave(1));
  renderOctave();
};
