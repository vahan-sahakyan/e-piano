const LOOP_PASSES = 4; // passes rendered while looping

/**
 * Renders the take offline, with drums when they're on.
 * @returns AudioBuffer
 */
export const renderTake = ({ engine, recorder, drums, clock }) => {
  const passes = recorder.loop ? LOOP_PASSES : 1;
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
  return engine.render(allNotes, hits, length * passes);
};
