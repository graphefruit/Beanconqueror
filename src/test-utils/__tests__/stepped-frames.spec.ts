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

  describe('once a spec is over', () => {
    /** What the spec before has left, whichever of the two that is. */
    let before: string[] | undefined;

    for (const name of ['one', 'another']) {
      it(`lets come what still waits, but for what was cancelled: ${name}`, async () => {
        const late: string[] = [];
        requestAnimationFrame(() => late.push('waited'));
        cancelAnimationFrame(
          requestAnimationFrame(() => late.push('cancelled')),
        );
        if (before) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          expect(before).toEqual(['waited']);
        }
        expect(late).toEqual([]);
        before = late;
      });
    }
  });
});
