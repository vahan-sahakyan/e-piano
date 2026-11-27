import { BASE_MIDI, MIN_OCTAVE, MAX_OCTAVE, toNote } from '../core/notes.js';

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL = 0xb0;
const SUSTAIN_CC = 64;

export const isMidiSupported = () => 'requestMIDIAccess' in navigator;

/**
 * Routes every connected MIDI input into the performer, including velocity
 * and the sustain pedal. Notes outside the sample range are ignored.
 * @param onChange called with the number of connected inputs
 */
export const connectMidi = async (performer, piano, onChange) => {
  const access = await navigator.requestMIDIAccess();

  const handle = ({ data: [status, data1, data2] }) => {
    const type = status & 0xf0;
    const id = `midi:${data1}`;
    if (type === NOTE_ON && data2 > 0) {
      const { char, octave } = toNote(data1 - BASE_MIDI);
      if (octave < MIN_OCTAVE || octave > MAX_OCTAVE) return;
      performer.press(id, char, octave, { velocity: data2 / 127 });
    } else if (type === NOTE_OFF || type === NOTE_ON) {
      performer.release(id);
    } else if (type === CONTROL && data1 === SUSTAIN_CC) {
      piano.setSustain(data2 >= 64);
    }
  };

  const listen = () => {
    access.inputs.forEach(input => (input.onmidimessage = handle));
    onChange(access.inputs.size);
  };
  access.onstatechange = listen;
  listen();
};
