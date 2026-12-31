/** The frames of a spec that holds them back, see `stepFrames()`. */
export interface SteppedFrames {
  /** How many callbacks wait for the next one. */
  readonly asked: () => number;
  /** Lets the next frame come: all that wait for it by now run in it. */
  readonly next: () => void;
}

/** Apart from the ids of the screen and of `runFramesAtOnce()`, as a cancel can come late. */
let last = 2_000_000;

/**
 * Holds the animation frames of a spec back until it lets one come; call it in a
 * `beforeEach`. So the spec itself says what happens between two of them.
 *
 * What waits still once the spec is over comes with the screen: Ionic draws nothing any more,
 * in no other spec either, until a frame has come that it asked for.
 */
export function stepFrames(): SteppedFrames {
  const waiting = new Map<number, FrameRequestCallback>();
  const askScreen = window.requestAnimationFrame.bind(window);
  const cancelAtScreen = window.cancelAnimationFrame.bind(window);
  const next = () => {
    const due = [...waiting.values()];
    waiting.clear();
    due.forEach((frame) => frame(performance.now()));
  };
  const held = spyOn(window, 'requestAnimationFrame').and.callFake((frame) => {
    waiting.set(++last, frame);
    return last;
  });
  spyOn(window, 'cancelAnimationFrame').and.callFake((id) => {
    // One that was asked for before belongs to the screen.
    if (!waiting.delete(id)) {
      cancelAtScreen(id);
    }
  });
  // Jasmine takes its spies away as the spec ends.
  const watch = () =>
    window.requestAnimationFrame === held ? askScreen(watch) : next();
  askScreen(watch);
  return { asked: () => waiting.size, next };
}
