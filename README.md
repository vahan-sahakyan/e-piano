# E-Piano

One-octave browser piano with a looper, drum sequencer and practice mode. No build step, no dependencies.

to Launch [Click Here](https://vahan-sahakyan.github.io/e-piano/)

## Controls

| Key | Action |
| --- | --- |
| `A W S E D F T G Y H U J K` | notes C4-C5 (physical keys, any layout) |
| `P` (hold) | sustain pedal |
| `Z` / `X` | octave down / up |
| `Shift` + note | minor chord in chord mode |
| `I` | instrument: piano, organ, lead, chip, pad |
| `C` / `R` | chord mode / arpeggiator pattern |
| `M` / `B` | metronome / drums |
| `Q` / `L` | snap to 1/8, 1/16 / loop |

- mouse and touch: lower on a key plays louder, slide across keys for glissando
- REC with the metronome or drums on counts in and rounds the take to whole bars; with a take present it overdubs a new layer
- SHARE copies a link holding the take and settings; MIDI needs https or localhost

## Development

```sh
python3 -m http.server   # open http://localhost:8000
npm test                 # node --test, no install needed
```

| Folder | Holds |
| --- | --- |
| `src/core` | notes, note/voice state, clock, take format; no DOM |
| `src/audio` | Web Audio engine, voices, drum sounds, WAV encoding |
| `src/music` | performer, arpeggiator, sequencer, recorder, practice, export |
| `src/input` | computer keyboard, pointer and MIDI input |
| `src/ui` | controls, keys, drum grid, visualizer |
| `src/state` | URL hash sync |
| `src/main.js` | creates and wires everything |

Imports only point down that list; layers talk upward through events.
