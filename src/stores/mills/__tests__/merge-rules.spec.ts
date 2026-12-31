import { GrinderType } from '../../../classes/devices/types';
import { IConnectedMillDevice } from '../../../interfaces/mill/iConnectedMillDevice';
import { IGrindScale, IMill, IMillBurr } from '../../../interfaces/mill/iMill';
import { burrIdOfBrew, burrsOf, installedBurr } from '../burr-rules';
import {
  mergeChanges,
  mergedFilter,
  mergedInto,
  mergedMillByName,
  splitCandidates,
  splitChanges,
  splitSource,
  unfittingAfterMerge,
  withoutMerged,
} from '../merge-rules';

const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const MICRON: IGrindScale = { kind: 'micron', step: 10, min: 0, max: 1000 };
const NOW = 1_800_000_000;
const SPEED = { min: 600, max: 1400, step: 50 };

function mill(uuid: string, fields: Partial<IMill> = {}): IMill {
  return {
    name: uuid,
    note: '',
    finished: false,
    attachments: [],
    has_timer: false,
    has_adjustable_speed: false,
    config: { uuid, unix_timestamp: 1_700_000_000 },
    grind_scale: CLICKS,
    ...fields,
  };
}

function burr(uuid: string, fields: Partial<IMillBurr> = {}): IMillBurr {
  return {
    config: { uuid, unix_timestamp: 1_700_000_100 },
    name: uuid,
    archived: false,
    ...fields,
  };
}

function motto(id: string): IConnectedMillDevice {
  return {
    type: GrinderType.BOOKOO_MOTTO,
    bluetoothId: id,
    bluetoothName: `invented ${id}`,
    label: '',
    stayConnected: false,
  };
}

function brew(
  uuid: string,
  millUuid: string,
  at: number,
  millBurr?: string,
): Record<string, unknown> {
  return {
    config: { uuid, unix_timestamp: at },
    mill: millUuid,
    grind_size: '10',
    ...(millBurr === undefined ? {} : { mill_burr: millBurr }),
  };
}

/** The stored brews after a write of `changed`, as `updateStored` does it. */
function afterWrite(
  stored: readonly Record<string, unknown>[],
  changed: readonly Record<string, unknown>[],
): Record<string, unknown>[] {
  const byUuid = new Map(
    changed.map((one) => [(one.config as { uuid: string }).uuid, one]),
  );
  return stored.map(
    (one) => byUuid.get((one.config as { uuid: string }).uuid) ?? one,
  );
}

/** Every brew names a stored grinder and burrs that grinder has. */
function expectEveryBrewValid(
  brews: readonly Record<string, unknown>[],
  mills: readonly IMill[],
): void {
  for (const one of brews) {
    const owner = mills.find((entry) => entry.config.uuid === one.mill);
    expect(owner).withContext(JSON.stringify(one)).toBeDefined();
    const burrUuid = one.mill_burr;
    if (burrUuid !== undefined) {
      expect(burrsOf(owner).some((entry) => entry.config.uuid === burrUuid))
        .withContext(JSON.stringify(one))
        .toBeTrue();
    }
  }
}

describe('merge rules', () => {
  const df64 = mill('df64', { name: 'DF64 Gen 2' });
  const ssp = mill('ssp', {
    name: 'DF64 SSP',
    note: 'Bought in 2025',
    grind_scale: MICRON,
    speed_range: SPEED,
    has_adjustable_speed: true,
    config: { uuid: 'ssp', unix_timestamp: 1_650_000_000 },
  });
  const brews = [
    brew('b1', 'df64', 1_700_000_200),
    brew('b2', 'df64', 1_700_000_300),
    brew('b3', 'ssp', 1_700_000_400),
    brew('b4', 'ssp', 1_700_000_500),
    brew('b5', 'other', 1_700_000_600),
  ];

  describe('mergeChanges', () => {
    it('gives the target its base burrs and one set of burrs per grinder without burrs', () => {
      const changes = mergeChanges(
        df64,
        [{ mill: ssp, name: 'SSP MP' }],
        'Original',
        brews,
        NOW,
      );

      expect(changes.target.burrs).toEqual([
        {
          config: { uuid: 'df64', unix_timestamp: 1_700_000_000 },
          name: 'Original',
          archived: false,
        },
        {
          // The time of the source: the merge does not make them installed.
          config: { uuid: 'ssp', unix_timestamp: 1_650_000_000 },
          name: 'SSP MP',
          archived: false,
          note: 'Bought in 2025',
        },
      ]);
      expect(changes.target.name).toBe('DF64 Gen 2');
      // The scale of the target counts for all burrs.
      expect(changes.target.grind_scale).toEqual(CLICKS);
      expect(changes.target.speed_range).toBeUndefined();
    });

    it('moves the brews of the source with burrs set, and archives the source', () => {
      const changes = mergeChanges(
        df64,
        [{ mill: ssp, name: 'SSP MP' }],
        'Original',
        brews,
        NOW,
      );

      expect(changes.brews.map((one) => [one.mill, one.mill_burr])).toEqual([
        ['df64', 'ssp'],
        ['df64', 'ssp'],
      ]);
      expect(changes.sources).toEqual([{ ...ssp, finished: true }]);
      // Nothing else of a brew changes.
      expect(changes.brews[0].grind_size).toBe('10');
    });

    it('loses no brew: as many brews after as before, each with a valid grinder and burrs', () => {
      const third = mill('third', {
        burrs: [
          burr('third', { name: 'Stock' }),
          burr('red', { name: 'Red Clix' }),
        ],
      });
      const all = [
        ...brews,
        brew('b6', 'third', 1_700_000_700, 'red'),
        brew('b7', 'third', 1_700_000_800),
        // Burrs this grinder does not know count as its base burrs.
        brew('b8', 'third', 1_700_000_900, 'unknown'),
      ];
      const changes = mergeChanges(
        df64,
        [
          { mill: ssp, name: 'SSP MP' },
          { mill: third, name: 'ignored' },
        ],
        'Original',
        all,
        NOW,
      );
      const after = afterWrite(all, changes.brews);
      const mills = [changes.target, ...changes.sources, mill('other')];

      expect(after.length).toBe(all.length);
      expectEveryBrewValid(after, mills);
      expect(after.map((one) => [one.mill, one.mill_burr])).toEqual([
        ['df64', undefined],
        ['df64', undefined],
        ['df64', 'ssp'],
        ['df64', 'ssp'],
        ['other', undefined],
        ['df64', 'red'],
        ['df64', 'third'],
        ['df64', 'third'],
      ]);
      // A grinder with burrs brings them all, by their own names.
      expect(changes.target.burrs.map((one) => one.name)).toEqual([
        'Original',
        'SSP MP',
        'Stock',
        'Red Clix',
      ]);
    });

    describe('and the Bluetooth device', () => {
      const merge = (target: IMill, ...sources: IMill[]) =>
        mergeChanges(
          target,
          sources.map((one) => ({ mill: one, name: one.name })),
          'Original',
          brews,
          NOW,
        );

      it('gives the target the device of a source and takes it from the source', () => {
        const changes = merge(
          df64,
          mill('ssp', { connectedMillDevice: motto('id-1') }),
        );

        expect(changes.target.connectedMillDevice).toEqual(motto('id-1'));
        expect('connectedMillDevice' in changes.sources[0]).toBeFalse();
        // Still current, for the write that gives the device to the target.
        expect(changes.released).toEqual([mill('ssp')]);
      });

      it('keeps the device of the target; the source loses its own', () => {
        const changes = merge(
          mill('df64', { connectedMillDevice: motto('id-1') }),
          mill('ssp', { connectedMillDevice: motto('id-2') }),
        );

        expect(changes.target.connectedMillDevice).toEqual(motto('id-1'));
        expect('connectedMillDevice' in changes.sources[0]).toBeFalse();
      });

      it('takes the device of the first source picked that has one', () => {
        const changes = merge(
          df64,
          mill('none'),
          mill('second', { connectedMillDevice: motto('id-2') }),
          mill('first', { connectedMillDevice: motto('id-1') }),
        );

        expect(changes.target.connectedMillDevice).toEqual(motto('id-2'));
        expect(
          changes.sources.some((one) => 'connectedMillDevice' in one),
        ).toBeFalse();
      });

      it('leaves an entry it cannot read where it is', () => {
        const damaged = { type: 'LATER' } as unknown as IConnectedMillDevice;
        const changes = merge(
          df64,
          mill('ssp', { connectedMillDevice: damaged }),
        );

        expect('connectedMillDevice' in changes.target).toBeFalse();
        expect(changes.sources[0].connectedMillDevice).toEqual(damaged);
        expect(changes.released).toEqual([]);
      });
    });

    it('keeps the burrs a target has and adds no base burrs then', () => {
      const withBurrs = mill('df64', {
        burrs: [burr('df64', { name: 'Stock' }), burr('mp', { name: 'MP' })],
      });

      const changes = mergeChanges(
        withBurrs,
        [{ mill: ssp, name: 'SSP' }],
        'Original',
        brews,
        NOW,
      );

      expect(changes.target.burrs.map((one) => one.name)).toEqual([
        'Stock',
        'MP',
        'SSP',
      ]);
    });

    it('brings archived burrs back when a grinder is merged again', () => {
      const once = mill('df64', {
        burrs: [burr('df64'), burr('ssp', { name: 'Old', archived: true })],
      });

      const changes = mergeChanges(
        once,
        [{ mill: ssp, name: 'SSP' }],
        'Original',
        brews,
        NOW,
      );

      expect(
        changes.target.burrs.map((one) => [one.name, one.archived]),
      ).toEqual([
        ['df64', false],
        ['SSP', false],
      ]);
    });

    it('never puts burrs of a source in place of the target base burrs', () => {
      const source = mill('ssp', {
        burrs: [burr('ssp'), burr('df64', { archived: true })],
      });

      const changes = mergeChanges(
        df64,
        [{ mill: source, name: 'x' }],
        'Original',
        [brew('b1', 'ssp', 1, 'df64')],
        NOW,
      );

      expect(changes.target.burrs.map((one) => one.config.uuid)).toEqual([
        'df64',
        'ssp',
      ]);
      expect(changes.target.burrs[0].archived).toBeFalse();
    });

    it('leaves the burrs of the target installed, whatever the source was used or installed since', () => {
      const source = mill('ssp', {
        config: { uuid: 'ssp', unix_timestamp: 1 },
        burrs: [burr('ssp', { installed_at: 1_750_000_000 }), burr('mp')],
      });
      const withoutBase = mill('df64', {
        burrs: [burr('df64', { archived: true }), burr('own')],
      });

      for (const [target, stays] of [
        [df64, 'df64'],
        [withoutBase, 'own'],
      ] as const) {
        const { target: after } = mergeChanges(
          target,
          [{ mill: source, name: 'SSP' }],
          'Original',
          brews,
          NOW,
        );

        expect(installedBurr(after)?.config.uuid).toBe(stays);
        expect(
          after.burrs.find((one) => one.config.uuid === 'ssp'),
        ).not.toEqual(
          jasmine.objectContaining({ installed_at: jasmine.anything() }),
        );
      }
    });

    it('stores the burrs of the target as installed when those of the source were added earlier', () => {
      const own = burr('own');
      const { target: after } = mergeChanges(
        mill('df64', { burrs: [burr('df64', { archived: true }), own] }),
        [{ mill: ssp, name: 'SSP' }],
        'Original',
        [],
        NOW,
      );

      // SSP is from 2022, "own" from 2023.
      expect(after.burrs[1]).toEqual({ ...own, installed_at: NOW });
    });
  });

  describe('mergedInto', () => {
    it('finds the grinder with active burrs of that uuid, a current one first', () => {
      const old = mill('old', {
        finished: true,
        burrs: [burr('old'), burr('ssp')],
      });
      const target = mill('df64', { burrs: [burr('df64'), burr('ssp')] });

      expect(mergedInto([old, target, ssp], 'ssp')).toBe(target);
      expect(mergedInto([old, ssp], 'ssp')).toBe(old);
      expect(
        mergedInto(
          [
            mill('df64', {
              burrs: [burr('df64'), burr('ssp', { archived: true })],
            }),
          ],
          'ssp',
        ),
      ).toBeUndefined();
      expect(mergedInto([target], 'df64')).toBeUndefined();
    });
  });

  describe('withoutMerged', () => {
    const archived = mill('old', { finished: true });

    it('leaves out a merged grinder, but lists other archived ones', () => {
      const merged = mergeChanges(
        df64,
        [{ mill: ssp, name: 'SSP MP' }],
        'Original',
        brews,
        NOW,
      );
      const mills = [merged.target, ...merged.sources, archived];

      expect(withoutMerged(mills)).toEqual([merged.target, archived]);
      // Kept as data for splitting off again.
      expect(mills).toContain(merged.sources[0]);
    });

    it('recognises grinders merged before by the burrs alone', () => {
      const target = mill('df64', { burrs: [burr('df64'), burr('ssp')] });
      const before = mill('ssp', { finished: true });

      expect(withoutMerged([target, before])).toEqual([target]);
    });

    it('lists the grinder again once it is split off', () => {
      const merged = mergeChanges(
        df64,
        [{ mill: ssp, name: 'SSP MP' }],
        'Original',
        brews,
        NOW,
      );
      const mills = [merged.target, ...merged.sources];
      const split = splitChanges(merged.target, 'ssp', mills, brews, () =>
        mill('blank'),
      );

      expect(withoutMerged([split.target, split.mill])).toEqual([
        split.target,
        split.mill,
      ]);
    });

    it('keeps a current grinder and one whose burrs are archived', () => {
      const target = mill('df64', {
        burrs: [burr('df64'), burr('ssp', { archived: true }), burr('kit')],
      });
      const current = mill('kit');
      const back = mill('ssp', { finished: true });

      expect(withoutMerged([target, current, back])).toEqual([
        target,
        current,
        back,
      ]);
    });
  });

  describe('splitChanges', () => {
    const merged = mergeChanges(
      df64,
      [{ mill: ssp, name: 'SSP MP' }],
      'Original',
      brews,
      NOW,
    );
    const mergedBrews = afterWrite(brews, merged.brews);
    const mills = [merged.target, ...merged.sources];

    it('brings the archived source back with its brews and archives the burrs', () => {
      // b9 was made after the merge with the taken over burrs.
      const all = [...mergedBrews, brew('b9', 'df64', 1_700_001_000, 'ssp')];
      const split = splitChanges(merged.target, 'ssp', mills, all, () =>
        mill('blank'),
      );

      expect(split.isNew).toBeFalse();
      expect(split.mill).toEqual({ ...ssp, finished: false });
      expect(split.brews.map((one) => [one.config, one.mill])).toEqual([
        [{ uuid: 'b3', unix_timestamp: 1_700_000_400 }, 'ssp'],
        [{ uuid: 'b4', unix_timestamp: 1_700_000_500 }, 'ssp'],
        [{ uuid: 'b9', unix_timestamp: 1_700_001_000 }, 'ssp'],
      ]);
      expect(split.brews.every((one) => !('mill_burr' in one))).toBeTrue();
      expect(
        split.target.burrs.map((one) => [one.config.uuid, one.archived]),
      ).toEqual([
        ['df64', false],
        ['ssp', true],
      ]);
    });

    it('is the way back of merging: every brew where it was before', () => {
      const split = splitChanges(merged.target, 'ssp', mills, mergedBrews, () =>
        mill('blank'),
      );
      const after = afterWrite(mergedBrews, split.brews);

      expect(after.length).toBe(brews.length);
      expect(after.map((one) => [one.mill, one.mill_burr])).toEqual(
        brews.map((one) => [one.mill, undefined]),
      );
      expectEveryBrewValid(after, [split.target, split.mill, mill('other')]);
    });

    it('makes a new grinder with the uuid and name of the burrs and the scale of the grinder', () => {
      const own = mill('df64', {
        has_timer: true,
        has_adjustable_speed: true,
        speed_range: SPEED,
        has_adjustable_feed: true,
        burrs: [burr('df64'), burr('rc', { name: 'Red Clix', note: 'axle' })],
      });
      const owned = [brew('b1', 'df64', 1, 'rc'), brew('b2', 'df64', 2)];

      const split = splitChanges(own, 'rc', [own], owned, () =>
        mill('blank', { config: { uuid: 'blank', unix_timestamp: 5 } }),
      );

      expect(split.isNew).toBeTrue();
      expect(split.mill).toEqual(
        jasmine.objectContaining({
          name: 'Red Clix',
          note: 'axle',
          has_timer: true,
          has_adjustable_speed: true,
          grind_scale: CLICKS,
          speed_range: SPEED,
          has_adjustable_feed: true,
          finished: false,
          config: { uuid: 'rc', unix_timestamp: 1_700_000_100 },
        }),
      );
      expect(split.brews.map((one) => one.mill)).toEqual(['rc']);
      expect(burrIdOfBrew(split.mill, split.brews[0])).toBe('rc');
    });

    it('leaves the Bluetooth device with the grinder the burrs are split off', () => {
      const own = mill('df64', {
        burrs: [burr('df64'), burr('rc')],
        connectedMillDevice: motto('id-1'),
      });

      const split = splitChanges(own, 'rc', [own], [], () => mill('blank'));

      expect(split.target.connectedMillDevice).toEqual(motto('id-1'));
      expect('connectedMillDevice' in split.mill).toBeFalse();
    });

    it('brings a merged grinder back without the device that went to the target', () => {
      const once = mergeChanges(
        df64,
        [
          {
            mill: mill('ssp', { connectedMillDevice: motto('id-1') }),
            name: 'SSP',
          },
        ],
        'Original',
        [],
        NOW,
      );

      const split = splitChanges(
        once.target,
        'ssp',
        [once.target, ...once.sources],
        [],
        () => mill('blank'),
      );

      expect(split.target.connectedMillDevice).toEqual(motto('id-1'));
      expect('connectedMillDevice' in split.mill).toBeFalse();
    });

    it('says nothing about the bean feed when the grinder does not', () => {
      const own = mill('df64', { burrs: [burr('df64'), burr('rc')] });

      const split = splitChanges(own, 'rc', [own], [], () => mill('blank'));

      expect('has_adjustable_feed' in split.mill).toBeFalse();
    });

    it('takes back the brews of all burrs that came from the grinder', () => {
      const third = mill('third', {
        burrs: [burr('third'), burr('red', { name: 'Red Clix' })],
      });
      const owned = [
        brew('b1', 'third', 1, 'red'),
        brew('b2', 'third', 2),
        brew('b3', 'df64', 3),
      ];
      const once = mergeChanges(
        df64,
        [{ mill: third, name: '' }],
        'Original',
        owned,
        NOW,
      );
      const moved = afterWrite(owned, once.brews);

      const split = splitChanges(
        once.target,
        'third',
        [once.target, ...once.sources],
        moved,
        () => mill('blank'),
      );
      const after = afterWrite(moved, split.brews);

      expect(after).toEqual(owned);
      expect(
        split.target.burrs.filter((one) => one.archived).map((one) => one.name),
      ).toEqual(['third', 'Red Clix']);
    });

    it('splits nothing off the base burrs or unknown burrs', () => {
      expect(
        splitChanges(merged.target, 'df64', mills, brews, () => mill('x')),
      ).toBeUndefined();
      expect(
        splitChanges(merged.target, 'nope', mills, brews, () => mill('x')),
      ).toBeUndefined();
    });
  });

  describe('splitCandidates', () => {
    it('offers active burrs but the base burrs, while other active burrs stay', () => {
      const target = mill('df64', {
        burrs: [burr('df64'), burr('ssp'), burr('mp', { archived: true })],
      });
      expect(splitCandidates(target, [target]).map((one) => one.name)).toEqual([
        'ssp',
      ]);

      const baseArchived = mill('df64', {
        burrs: [burr('df64', { archived: true }), burr('ssp')],
      });
      expect(splitCandidates(baseArchived, [baseArchived])).toEqual([]);
    });
  });

  describe('splitSource', () => {
    const names = (found: ReturnType<typeof splitSource>) => ({
      into: found.into?.config.uuid,
      burrs: found.candidates.map((one) => one.config.uuid),
    });
    const target = mill('df64', {
      burrs: [burr('df64'), burr('ssp'), burr('kit')],
    });
    const merged = mill('ssp', { finished: true });

    it('splits a merged grinder off the grinder it went to, only its burrs', () => {
      expect(names(splitSource(merged, [target, merged]))).toEqual({
        into: 'df64',
        burrs: ['ssp'],
      });
    });

    it('offers all burrs at the grinder they went to', () => {
      expect(names(splitSource(target, [target, merged]))).toEqual({
        into: 'df64',
        burrs: ['ssp', 'kit'],
      });
    });

    it('still offers splitting at an archived target, the only way back', () => {
      const archived = { ...target, finished: true };

      expect(names(splitSource(archived, [archived, merged]))).toEqual({
        into: 'df64',
        burrs: ['ssp', 'kit'],
      });
    });

    it('offers nothing at an archived grinder without burrs of others', () => {
      const old = mill('old', { finished: true });

      expect(names(splitSource(old, [old]))).toEqual({
        into: 'old',
        burrs: [],
      });
    });
  });

  describe('unfittingAfterMerge', () => {
    const grind = (uuid: string, millUuid: string, size: unknown) => ({
      ...brew(uuid, millUuid, 1),
      grind_size: size,
    });
    const stored = [
      grind('a', 'ssp', '12'),
      grind('b', 'ssp', '55'),
      grind('c', 'ssp', 'fine'),
      grind('d', 'ssp', ''),
      grind('e', 'df64', '99'),
      null,
    ];

    it('counts the grind sizes of the source the scale of the target does not take', () => {
      expect(unfittingAfterMerge(stored, mill('df64'), mill('ssp'))).toBe(2);
    });

    it('counts none when all fit, and none for a target with free text', () => {
      expect(
        unfittingAfterMerge(
          stored,
          mill('df64', { grind_scale: MICRON }),
          mill('other'),
        ),
      ).toBe(0);
      expect(
        unfittingAfterMerge(
          [grind('a', 'ssp', '12')],
          mill('df64'),
          mill('ssp'),
        ),
      ).toBe(0);
      expect(
        unfittingAfterMerge(
          stored,
          mill('df64', { grind_scale: { kind: 'text' } }),
          mill('ssp'),
        ),
      ).toBe(0);
    });
  });

  describe('mergedFilter', () => {
    it('replaces merged grinders by the target once', () => {
      expect(
        mergedFilter(['a', 'ssp', 'df64'], new Set(['ssp']), 'df64'),
      ).toEqual(['a', 'df64']);
      expect(mergedFilter(['a'], new Set(['ssp']), 'df64')).toEqual(['a']);
    });
  });

  describe('mergedMillByName', () => {
    const same = (a: string, b: string) =>
      a.trim().toLowerCase() === b.trim().toLowerCase();

    it('names the target and the burrs of a merged grinder', () => {
      const merged = mergeChanges(
        df64,
        [{ mill: ssp, name: 'SSP' }],
        'O',
        [],
        NOW,
      );
      const mills = [merged.target, ...merged.sources];

      expect(mergedMillByName(mills, ' df64 ssp', same)).toEqual({
        mill: 'df64',
        burr: 'ssp',
      });
      expect(mergedMillByName(mills, 'DF64 Gen 2', same)).toBeUndefined();
    });

    it('takes a target stored without finished as current', () => {
      const old = mill('old', {
        finished: true,
        burrs: [burr('old'), burr('ssp')],
      });
      const target = {
        ...mill('df64', { burrs: [burr('df64'), burr('ssp')] }),
        finished: null as unknown as boolean,
      };
      const archived = mill('ssp', { name: 'DF64 SSP', finished: true });

      expect(mergedInto([old, target, archived], 'ssp')).toBe(target);
      expect(
        mergedMillByName([old, target, archived], 'DF64 SSP', same),
      ).toEqual({ mill: 'df64', burr: 'ssp' });
    });

    it('takes no archived grinder that was not merged, and none of two', () => {
      const archived = mill('ssp', { name: 'DF64 SSP', finished: true });
      expect(
        mergedMillByName([df64, archived], 'DF64 SSP', same),
      ).toBeUndefined();

      const twice = mill('ssp2', { name: 'DF64 SSP', finished: true });
      const target = mill('df64', {
        burrs: [burr('df64'), burr('ssp'), burr('ssp2')],
      });
      expect(
        mergedMillByName([target, archived, twice], 'DF64 SSP', same),
      ).toBeUndefined();
    });
  });
});
