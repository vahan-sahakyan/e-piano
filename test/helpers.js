// audio engine stand-in on the real clock, recording what it was asked to play
export const fakeEngine = () => {
  const t0 = performance.now();
  return {
    started: [],
    clicks: [],
    drums: [],
    get now() {
      return (performance.now() - t0) / 1000;
    },
    resume: () => Promise.resolve(),
    click(when, accent) {
      this.clicks.push({ when, accent });
    },
    drum(kind, when) {
      this.drums.push({ kind, when });
    },
    start(char, octave, options) {
      this.started.push({ char, octave, ...options });
      return { nodes: [{}] };
    },
    damp() {},
  };
};

export const wait = ms => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));

// waits until the engine clock reaches `time` s, plus `extra` ms
export const waitUntil = (engine, time, extra = 0) =>
  wait((time - engine.now) * 1000 + extra);
