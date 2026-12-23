import { runFramesAtOnce } from '../frames-at-once';

const frame = () =>
  new Promise<number>((resolve) => requestAnimationFrame(resolve));

describe('runFramesAtOnce', () => {
  beforeEach(() => runFramesAtOnce());

  it('runs a frame without waiting for the screen', async () => {
    const start = performance.now();
    for (let i = 0; i < 300; i++) {
      await frame();
    }
    // With the screen, 300 frames take five seconds.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('runs the frames in turn, each after the promise callbacks of the one before', async () => {
    const ran: string[] = [];
    requestAnimationFrame(() => {
      ran.push('first');
      void Promise.resolve().then(() => ran.push('its promise'));
      requestAnimationFrame(() => ran.push('asked for in the first'));
    });
    requestAnimationFrame(() => ran.push('second'));
    expect(ran).toEqual([]);

    await frame();
    expect(ran).toEqual(['first', 'its promise', 'second']);
    await frame();
    expect(ran.at(-1)).toBe('asked for in the first');
  });

  it('runs no frame that was cancelled', async () => {
    const cancelled = jasmine.createSpy('cancelled');
    cancelAnimationFrame(requestAnimationFrame(cancelled));

    await frame();

    expect(cancelled).not.toHaveBeenCalled();
  });
});

describe('runFramesAtOnce while the screen still owes a frame', () => {
  it('runs that one at once as well, before the ones asked for later', async () => {
    const ran: string[] = [];
    // As Ionic does for a spec before: it draws nothing more until this one came.
    requestAnimationFrame(() => ran.push('owed'));

    runFramesAtOnce();
    requestAnimationFrame(() => ran.push('asked for later'));
    await frame();

    expect(ran).toEqual(['owed', 'asked for later']);
  });

  it('leaves one alone that is cancelled, before or after', async () => {
    const cancelled = jasmine.createSpy('cancelled');
    cancelAnimationFrame(requestAnimationFrame(cancelled));
    const later = requestAnimationFrame(cancelled);

    runFramesAtOnce();
    cancelAnimationFrame(later);
    await frame();

    expect(cancelled).not.toHaveBeenCalled();
  });
});

describe('runFramesAtOnce for one spec after another', () => {
  afterEach(() => jasmine.getEnv().allowRespy(false));

  it('keeps a frame when the spec before cancels one of its own late', async () => {
    runFramesAtOnce();
    const before = requestAnimationFrame(() => undefined);
    await frame();

    // As the next spec does.
    jasmine.getEnv().allowRespy(true);
    runFramesAtOnce();
    const ran = jasmine.createSpy('ran');
    requestAnimationFrame(ran);
    cancelAnimationFrame(before);
    await frame();

    expect(ran).toHaveBeenCalledTimes(1);
  });
});
