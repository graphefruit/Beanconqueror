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
