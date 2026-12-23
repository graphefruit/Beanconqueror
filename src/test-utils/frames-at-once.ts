/** The frames the screen still owes, by the ids it gave them. */
const owed = new Map<number, FrameRequestCallback>();
const askScreen = window.requestAnimationFrame.bind(window);
const cancelAtScreen = window.cancelAnimationFrame.bind(window);
window.requestAnimationFrame = (frame) => {
  const id = askScreen((time) => {
    owed.delete(id);
    frame(time);
  });
  owed.set(id, frame);
  return id;
};
window.cancelAnimationFrame = (id) => {
  owed.delete(id);
  cancelAtScreen(id);
};

/**
 * The last id of a frame that runs at once. The ids lie apart from those of the
 * screen and go on from spec to spec: a cancel can come late, from the spec
 * before, and must not hit a frame of this one.
 */
let last = 1_000_000;

/**
 * Runs the animation frames of a spec at once instead of with the screen; call
 * it in a `beforeEach`. Ionic draws in frames, the app builds the brew form over
 * several and looks for an element to focus in up to 60: waiting for real ones
 * takes long, and how many pass would change from run to run. The fake clock
 * does not hold them back, so Ionic never waits for a frame that does not come.
 * What a ResizeObserver or an IntersectionObserver tells still comes with the
 * screen only.
 */
export function runFramesAtOnce(): void {
  const frames = new Map<number, FrameRequestCallback>();
  const channel = new MessageChannel();
  channel.port1.onmessage = ({ data }: MessageEvent<number>) => {
    const frame = frames.get(data);
    frames.delete(data);
    frame?.(performance.now());
  };
  const runNext = (id: number, frame: FrameRequestCallback) => {
    frames.set(id, frame);
    channel.port2.postMessage(id);
  };
  // Ionic draws nothing until the frame has come that it asked for in the spec
  // before, and with the screen that is later than this spec takes.
  owed.forEach((frame, id) => {
    cancelAtScreen(id);
    runNext(id, frame);
  });
  owed.clear();
  spyOn(window, 'requestAnimationFrame').and.callFake((frame) => {
    last++;
    runNext(last, frame);
    return last;
  });
  spyOn(window, 'cancelAnimationFrame').and.callFake((id) => {
    frames.delete(id);
  });
}
