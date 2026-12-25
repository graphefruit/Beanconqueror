import { runFramesAtOnce } from '../frames-at-once';
import { stepFrames, type SteppedFrames } from '../stepped-frames';

describe('stepFrames', () => {
  let frames: SteppedFrames;
  let ran: string[];
  /** Asked for before the frames were held back. */
  let nextOfScreen: number;
  const ask = (name: string) => requestAnimationFrame(() => ran.push(name));

  beforeEach(() => {
    ran = [];
    nextOfScreen = requestAnimationFrame(() => ran.push('of the screen'));
    frames = stepFrames();
  });
  afterEach(() => cancelAnimationFrame(nextOfScreen));

  it('runs all that wait for a frame in the next one, in their order', () => {
    ask('first');
    ask('second');
    expect(ran).toEqual([]);
    expect(frames.asked()).toBe(2);
    frames.next();
    expect(ran).toEqual(['first', 'second']);
    expect(frames.asked()).toBe(0);
  });

  it('leaves what is asked for in a frame to the one after it', () => {
    requestAnimationFrame(() => ask('later'));
    frames.next();
    expect(ran).toEqual([]);
    frames.next();
    expect(ran).toEqual(['later']);
  });

  it('leaves to the screen what was asked of that, to be cancelled as well', async () => {
    cancelAnimationFrame(nextOfScreen);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(ran).toEqual([]);
  });

  it('runs nothing that was cancelled', () => {
    cancelAnimationFrame(ask('cancelled'));
    ask('kept');
    frames.next();
    expect(ran).toEqual(['kept']);
  });

  comesOnceTheSpecIsOver();
});

describe('stepFrames where frames run at once', () => {
  let ran: string[];
  const ask = (name: string) => requestAnimationFrame(() => ran.push(name));

  beforeEach(() => {
    ran = [];
    runFramesAtOnce();
  });

  it('holds back what is asked for from then on', async () => {
    ask('at once');
    await new Promise((resolve) => setTimeout(resolve));
    const frames = stepFrames();
    ask('held');
    await new Promise((resolve) => setTimeout(resolve));
    expect(ran).toEqual(['at once']);

    frames.next();
    expect(ran).toEqual(['at once', 'held']);
  });

  describe('from the start of a spec', () => {
    beforeEach(() => void stepFrames());

    comesOnceTheSpecIsOver();
  });
});

/** Two specs, each of which looks at what the other has left, whichever comes first. */
function comesOnceTheSpecIsOver(): void {
  let before: string[] | undefined;

  for (const name of ['one', 'another']) {
    it(`lets come what still waits at its end, but for what was cancelled: ${name}`, async () => {
      const late: string[] = [];
      requestAnimationFrame(() => late.push('waited'));
      cancelAnimationFrame(requestAnimationFrame(() => late.push('cancelled')));
      if (before) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(before).toEqual(['waited']);
      }
      expect(late).toEqual([]);
      before = late;
    });
  }
}
