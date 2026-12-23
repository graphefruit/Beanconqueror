import { PreparationDeviceType } from '../../../classes/preparationDevice';
import {
  DatedBrew,
  groupKey,
  millKey,
  prefillIndex,
} from '../brew-prefill-index';

/** A stored brew; `at` is its time as it is stored. */
function brew(
  uuid: string,
  at: unknown,
  fields: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    config: { uuid, unix_timestamp: at },
    bean: 'kenya',
    method_of_preparation: 'v60',
    ...fields,
  };
}

const uuidOf = (found: DatedBrew | undefined) =>
  (found?.brew.config as { uuid: string } | undefined)?.uuid;
const newest = (...brews: unknown[]) => uuidOf(prefillIndex(brews).newest);

describe('prefillIndex', () => {
  it('finds the newest brew of all, of a preparation, and of a bean with it', () => {
    const index = prefillIndex([
      brew('v60 kenya', 1_710_000_100),
      brew('v60 brazil', 1_710_000_200, { bean: 'brazil' }),
      brew('v60 kenya before', 1_710_000_000),
      brew('espresso', 1_710_000_300, { method_of_preparation: 'espresso' }),
    ]);

    expect(uuidOf(index.newest)).toBe('espresso');
    expect(uuidOf(index.byPreparation.get('v60'))).toBe('v60 brazil');
    expect(uuidOf(index.byGroupPreparation.get(groupKey('kenya', 'v60')))).toBe(
      'v60 kenya',
    );
    expect(index.byPreparation.get('chemex')).toBeUndefined();
    expect(
      index.byGroupPreparation.get(groupKey('brazil', 'espresso')),
    ).toBeUndefined();
  });

  it('compares old millisecond times and times stored as text with second times', () => {
    // 2019 in milliseconds is older than 2024 in seconds.
    const old = brew('old-ms', 1_560_000_000_000);
    const recent = brew('new-s', 1_710_000_000);

    expect(newest(old, recent)).toBe('new-s');
    expect(newest(recent, old)).toBe('new-s');
    expect(
      newest(
        brew('older-s', 1_500_000_000),
        brew('newer-ms', 1_710_000_000_000),
      ),
    ).toBe('newer-ms');
    expect(newest(brew('older', '999'), brew('text', '1000'))).toBe('text');
  });

  it('says when a brew was made, in seconds', () => {
    expect(prefillIndex([brew('ms', 1_560_000_000_000)]).newest.at).toBe(
      1_560_000_000,
    );
    expect(prefillIndex([brew('none', undefined)]).newest.at).toBe(0);
  });

  it('gives a brew one time, for what it is the newest of and for its grind size', () => {
    const ground = (grind_size: string) => ({ mill: 'niche', grind_size });
    const older = brew('older', 1_700_000_000, ground('22'));

    for (const [at, seconds] of [
      ['1750000000', 1_750_000_000],
      [1_750_000_000_500, 1_750_000_000.5],
    ] as const) {
      const index = prefillIndex([older, brew('newer', at, ground('24'))]);
      const grind = index.byMillPreparation.get(millKey('niche', '', 'v60'));

      expect(uuidOf(index.newest)).toBe('newer');
      expect(index.newest.at).toBe(seconds);
      expect(grind.grind_size).toEqual({
        value: '24',
        brew: 'newer',
        at: seconds,
      });
    }
  });

  it('keeps the brew stored first of the same time and leaves the order', () => {
    const brews = [brew('first', 1_710_000_000), brew('second', 1_710_000_000)];
    const index = prefillIndex(brews);

    expect(uuidOf(index.newest)).toBe('first');
    expect(uuidOf(index.byPreparation.get('v60'))).toBe('first');
    expect(
      brews.map((entry) => (entry.config as { uuid: string }).uuid),
    ).toEqual(['first', 'second']);
  });

  it('counts a brew without a time as the oldest', () => {
    expect(newest(brew('none', Number.NaN), brew('dated', 1_000))).toBe(
      'dated',
    );
    expect(newest(brew('none', Number.NaN))).toBe('none');
    expect(newest({ bean: 'kenya' }, brew('dated', 1_000))).toBe('dated');
  });

  it('is empty without brews and skips damaged entries', () => {
    expect(prefillIndex([]).newest).toBeUndefined();
    expect(newest(null, 'x', 7, brew('whole', 1))).toBe('whole');
  });

  it('counts a brew of several beans for its first bean', () => {
    const index = prefillIndex([
      brew('mixed', 1, {
        bean_parts: [
          { bean: 'kenya', grind_weight: 10 },
          { bean: 'brazil', grind_weight: 5 },
        ],
      }),
    ]);

    expect([...index.byGroupPreparation.keys()]).toEqual([
      groupKey('kenya', 'v60'),
    ]);
  });

  it('counts a brew without a bean for its preparation alone', () => {
    const index = prefillIndex([brew('no bean', 1, { bean: '' })]);

    expect(uuidOf(index.byPreparation.get('v60'))).toBe('no bean');
    expect(index.byGroupPreparation.size).toBe(0);
  });

  it('knows when each grinder was used last with each of its burrs', () => {
    const on = (mill: string, mill_burr?: string) => ({ mill, mill_burr });

    const { burrUsesByMill } = prefillIndex([
      brew('ssp', 5, on('df64', 'ssp')),
      brew('base', 6, on('df64')),
      brew('base by its uuid', 7, on('df64', 'df64')),
      brew('ssp before', 3, on('df64', 'ssp')),
      brew('another grinder', 9, on('niche')),
    ]);

    expect(burrUsesByMill.get('df64')).toEqual(
      new Map([
        ['ssp', { lastAt: 5 }],
        ['df64', { lastAt: 7 }],
      ]),
    );
    expect(burrUsesByMill.get('niche')).toEqual(
      new Map([['niche', { lastAt: 9 }]]),
    );
  });

  describe('of the machines', () => {
    const on = (type: PreparationDeviceType) => ({
      preparationDeviceBrew: { type, params: {} },
    });

    it('finds the newest brew made with each kind', () => {
      const index = prefillIndex([
        brew('xenia', 1, on(PreparationDeviceType.XENIA)),
        brew('sanremo', 3, on(PreparationDeviceType.SANREMO_YOU)),
        brew('sanremo before', 2, on(PreparationDeviceType.SANREMO_YOU)),
        brew('without settings', 4, { preparationDeviceBrew: undefined }),
      ]);

      const { byMachine } = index;
      expect(uuidOf(byMachine.get(PreparationDeviceType.XENIA))).toBe('xenia');
      expect(uuidOf(byMachine.get(PreparationDeviceType.SANREMO_YOU))).toBe(
        'sanremo',
      );
      expect(byMachine.get(PreparationDeviceType.MOVE2)).toBeUndefined();
    });

    it('takes the brew stored last of those made at the same time', () => {
      const index = prefillIndex([
        brew('first', 5, on(PreparationDeviceType.XENIA)),
        brew('saved last', 5, on(PreparationDeviceType.XENIA)),
      ]);

      expect(uuidOf(index.byMachine.get(PreparationDeviceType.XENIA))).toBe(
        'saved last',
      );
    });
  });
});
