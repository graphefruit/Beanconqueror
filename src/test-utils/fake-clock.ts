/**
 * Zone-free stand-ins for fakeAsync and its tick() and flushMicrotasks(),
 * built on jasmine's mock clock.
 */

/**
 * Installs jasmine's mock clock for the current spec, moving Date and
 * animation frames with it as fakeAsync did. Pair it with
 * jasmine.clock().uninstall() in afterEach; jasmine removes the frame spy.
 */
export function installFakeClock(): void {
  jasmine.clock().install();
  jasmine.clock().mockDate();
  spyOn(window, 'requestAnimationFrame').and.callFake(
    (frame: FrameRequestCallback) =>
      window.setTimeout(() => frame(Date.now()), 16),
  );
}

/** Lets pending promise callbacks run, including short await chains. */
export async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}

/**
 * Advances the mock clock by `ms` like fakeAsync's tick(): promise callbacks
 * run before the first timer and after every millisecond, so code that awaits
 * between timers sees the same order as under fakeAsync.
 */
export async function advance(ms = 0): Promise<void> {
  await flushMicrotasks();
  jasmine.clock().tick(0);
  await flushMicrotasks();
  for (let elapsed = 0; elapsed < ms; elapsed++) {
    jasmine.clock().tick(1);
    await flushMicrotasks();
  }
}
