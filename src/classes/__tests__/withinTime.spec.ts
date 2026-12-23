import { TimeLimitError, withinTime } from '../withinTime';

describe('withinTime', () => {
  beforeEach(() => jasmine.clock().install());
  afterEach(() => jasmine.clock().uninstall());

  it('gives what the work gives, and rejects as it rejects', async () => {
    await expectAsync(
      withinTime(Promise.resolve('done'), 100, 'too late'),
    ).toBeResolvedTo('done');
    await expectAsync(
      withinTime(Promise.reject(new Error('broken')), 100, 'too late'),
    ).toBeRejectedWithError('broken');
  });

  it('counts the time the app runs: a pause, after which a timer is overdue, costs a second at most', async () => {
    jasmine.clock().uninstall();
    const waits: { ms: number; end: () => void }[] = [];
    spyOn(window, 'setTimeout').and.callFake(((_end: () => void, _ms: number) =>
      waits.push({ ms: _ms, end: _end })) as typeof window.setTimeout);
    const ended = jasmine.createSpy('ended');
    withinTime(new Promise(() => undefined), 3_000, 'too late').catch(ended);

    for (let i = 0; i < 3; i++) {
      await Promise.resolve();
      expect(ended).not.toHaveBeenCalled();
      waits[i].end();
    }
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }

    expect(waits.map(({ ms }) => ms)).toEqual([1_000, 1_000, 1_000]);
    expect(ended).toHaveBeenCalledTimes(1);
    jasmine.clock().install();
  });

  it('waits for the work no longer than allowed', async () => {
    let ended: unknown;
    const waiting = withinTime(
      new Promise(() => undefined),
      100,
      'too late',
    ).catch((error: unknown) => (ended = error));

    jasmine.clock().tick(99);
    await Promise.resolve();
    expect(ended).toBeUndefined();
    jasmine.clock().tick(1);
    await waiting;
    expect(ended).toEqual(new TimeLimitError('too late'));
  });
});
