/** The frame in which Karma runs the specs: its size is that of their screen. */
function frameOfSpecs(): HTMLElement {
  const frame = window.frameElement;
  if (!frame) {
    throw new Error('The specs run in no frame, so their screen has one size');
  }
  return frame as HTMLElement;
}

/**
 * Gives the specs of a `describe` the screen of a device, so that media queries and the units
 * vw and vh mean there what they mean on it.
 */
export function useScreen(width: number, height: number): void {
  let before: string;

  beforeEach(() => {
    before = frameOfSpecs().style.cssText;
    setScreen(width, height);
  });

  afterEach(() => {
    frameOfSpecs().style.cssText = before;
  });
}

/** Another one within a spec of `useScreen()`, e.g. as the device is turned. */
export function setScreen(width: number, height: number): void {
  const { style } = frameOfSpecs();
  style.width = `${width}px`;
  style.height = `${height}px`;
}
