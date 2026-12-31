import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow, IBrewWeightFlow } from '../../../classes/brew/brewFlow';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBrew } from '../../../interfaces/brew/iBrew';
import {
  findShotBean,
  firstDripMs,
  flowMs,
  gaggimateRating,
  gaggimateShotImport,
  gaggiuinoShotImport,
  importedBefore,
  importedBeverageQuantity,
  meticulousShotImport,
  savedBrewUnix,
  shotDayGroups,
  ShotImport,
  shotImportFormat,
  shotImportRows,
  shotTimeOfDay,
  withShotTime,
} from '../shot-import-rules';

function flowOf(...weights: [string, number][]): BrewFlow {
  const flow = new BrewFlow();
  flow.weight = weights.map(
    ([timestamp, actual_weight]) =>
      ({ timestamp, actual_weight }) as IBrewWeightFlow,
  );
  return flow;
}

const SHOT: ShotImport = {
  source: 'GAGGIMATE',
  id: 7,
  timestamp: 1_796_541_120,
  profile: 'Classic 9 bar',
  flow: new BrewFlow(),
  ms: 31_000,
  beverageQuantity: 36.2,
};

describe('shot import rules', () => {
  describe('importedBeverageQuantity', () => {
    it('takes the last weight the machine measured before the stop weight of the profile', () => {
      // Gaggiuino: the profile stops at 36 g, the scale measured 38.4 g.
      const flow = flowOf(['00:00:01.000', 2], ['00:00:30.000', 38.4]);

      expect(importedBeverageQuantity(flow, 36)).toBe(38.4);
    });

    it('takes the stop weight of the profile only without a measured weight', () => {
      expect(importedBeverageQuantity(flowOf(['00:00:30.000', 0]), 36)).toBe(
        36,
      );
      expect(importedBeverageQuantity(new BrewFlow(), 36)).toBe(36);
    });

    it('is 0 without both', () => {
      expect(importedBeverageQuantity(new BrewFlow(), undefined)).toBe(0);
      expect(importedBeverageQuantity(new BrewFlow(), Number.NaN)).toBe(0);
    });
  });

  describe('savedBrewUnix', () => {
    const ISO = '2026-12-06T07:12:00.000Z';

    it('keeps the time of an imported shot, also when its field is off', () => {
      expect(
        savedBrewUnix({ fieldShown: false, imported: true, custom: ISO }),
      ).toBe(1_796_541_120);
    });

    it('keeps the chosen time of a shown field', () => {
      expect(
        savedBrewUnix({ fieldShown: true, imported: false, custom: ISO }),
      ).toBe(1_796_541_120);
    });

    it('takes the start of the timer where no time is set, or its field is off', () => {
      const startedAt = 1_796_541_120_750;

      for (const custom of ['', ISO]) {
        expect(
          savedBrewUnix({
            fieldShown: false,
            imported: false,
            custom,
            startedAt: startedAt + 60_000,
          }),
        ).toBe(1_796_541_180);
      }
      expect(
        savedBrewUnix({
          fieldShown: true,
          imported: false,
          custom: '',
          startedAt,
        }),
      ).toBe(1_796_541_120);
    });

    it('prefers a time that is set to the start of the timer', () => {
      const startedAt = 1_796_549_999_000;

      for (const imported of [false, true]) {
        expect(
          savedBrewUnix({
            fieldShown: !imported,
            imported,
            custom: ISO,
            startedAt,
          }),
        ).toBe(1_796_541_120);
      }
    });

    it('lets the brew take the time of saving otherwise', () => {
      expect(
        savedBrewUnix({ fieldShown: false, imported: false, custom: ISO }),
      ).toBeUndefined();
      expect(
        savedBrewUnix({ fieldShown: false, imported: true, custom: '' }),
      ).toBeUndefined();
    });
  });

  describe('importedBefore', () => {
    const brew = (type: string, params: object) => ({
      preparationDeviceBrew: { type, params },
    });

    it('finds a brew with the same shot of the same machine', () => {
      const brews = [brew('GAGGIMATE', { shotId: 7, shotTimestamp: 100 })];

      expect(importedBefore(brews, 'GAGGIMATE', 7, 100)).toBeTrue();
    });

    it('does not take a shot id the machine gave anew after a reset', () => {
      const brews = [brew('GAGGIMATE', { shotId: 7, shotTimestamp: 100 })];

      expect(importedBefore(brews, 'GAGGIMATE', 7, 200)).toBeFalse();
    });

    it('takes the id alone when a brew stored no time', () => {
      expect(
        importedBefore([brew('GAGGIMATE', { shotId: 7 })], 'GAGGIMATE', 7, 200),
      ).toBeTrue();
    });

    it('does not mix up the shots of two machines', () => {
      expect(
        importedBefore([brew('GAGGIUINO', { shotId: 7 })], 'GAGGIMATE', 7, 0),
      ).toBeFalse();
    });

    it('compares the ids of the Meticulous as text', () => {
      expect(
        importedBefore(
          [brew('METICULOUS', { shotId: 'a1' })],
          'METICULOUS',
          'a1',
          0,
        ),
      ).toBeTrue();
      expect(
        importedBefore([brew('METICULOUS', {})], 'METICULOUS', 'a1', 0),
      ).toBeFalse();
    });
  });

  describe('times of the flow', () => {
    it('reads the time of a point of the flow', () => {
      expect(flowMs('00:00:31.250')).toBe(31_250);
      expect(flowMs('01:02:03.004')).toBe(3_723_004);
      expect(flowMs('')).toBe(0);
    });

    it('finds the first drip at the threshold', () => {
      const flow = flowOf(['00:00:05.000', 0.05], ['00:00:06.500', 0.2]);

      expect(firstDripMs(flow, 0.1)).toBe(6_500);
      expect(firstDripMs(flow, 1)).toBeUndefined();
    });
  });

  describe('gaggimateRating', () => {
    it('scales the stars of the GaggiMate to the rating of the app', () => {
      expect(gaggimateRating(4, 5, 1)).toBe(4);
      expect(gaggimateRating(4, 10, 0.5)).toBe(8);
      expect(gaggimateRating(3, 10, 0)).toBe(6);
      expect(gaggimateRating(9, 5, 1)).toBe(5);
    });

    it('leaves the rating alone for an unrated shot', () => {
      expect(gaggimateRating(0, 5, 1)).toBeUndefined();
    });
  });

  describe('the shots of the machines', () => {
    it('takes over a shot of the Gaggiuino with the measured weight', () => {
      const flow = flowOf(['00:00:06.000', 0.5], ['00:00:30.100', 38.4]);
      const shot = gaggiuinoShotImport(
        {
          id: 12,
          timestamp: 1_796_541_120,
          brewFlow: flow,
          rawData: {
            id: 12,
            profile: {
              id: 3,
              name: 'Adaptive',
              waterTemperature: 93,
              globalStopConditions: { weight: 36 },
            },
          },
        },
        0.1,
      );

      expect(shot).toEqual(
        jasmine.objectContaining({
          source: 'GAGGIUINO',
          id: 12,
          profile: 'Adaptive',
          profileId: 3,
          ms: 30_100,
          firstDripMs: 6_000,
          beverageQuantity: 38.4,
          temperature: 93,
        }),
      );
    });

    it('takes over a shot of the Meticulous with its temperature curve', () => {
      const shot = meticulousShotImport(
        {
          id: 'm1',
          time: 1_796_541_120,
          profile: { name: 'Classic', temperature: 92 },
          data: [
            { time: 1000, shot: { weight: 0, temperature: 90 } },
            { time: 29_500, shot: { weight: 36.2, temperature: 91 } },
          ],
        },
        0.1,
      );

      expect(shot.source).toBe('METICULOUS');
      expect(shot.ms).toBe(29_500);
      expect(shot.beverageQuantity).toBe(36.2);
      expect(shot.firstDripMs).toBe(29_500);
      expect(shot.temperature).toBe(92);
      expect(shot.flow.temperatureFlow.length).toBe(2);
    });

    it('takes over what the notes of the GaggiMate say', () => {
      const shot = gaggimateShotImport(
        {
          id: 7,
          timestamp: 1_796_541_120,
          profile: 'Classic 9 bar',
          profileId: 'p1',
          duration: 31_200,
          avgTemp: 92.6,
          targetTemp: 93,
          rating: 4,
          brewFlow: flowOf(['00:00:06.000', 0.4], ['00:00:31.000', 36.2]),
          notes: {
            grindSetting: ' 14.5 ',
            doseIn: 18,
            notes: 'Sour',
            beanType: ' Daterra ',
          },
        },
        { threshold: 0.1, targetTemperature: false, maxRating: 5, step: 1 },
      );

      expect(shot).toEqual(
        jasmine.objectContaining({
          ms: 31_200,
          beverageQuantity: 36.2,
          temperature: 92.6,
          grindSize: '14.5',
          grindWeight: 18,
          notes: 'Sour',
          rating: 4,
          beanName: 'Daterra',
          firstDripMs: 6_000,
        }),
      );
    });

    it('leaves out what the GaggiMate does not know', () => {
      const shot = gaggimateShotImport(
        {
          id: 7,
          timestamp: 0,
          profile: '',
          profileId: '',
          duration: 0,
          avgTemp: 0,
          targetTemp: 93,
          rating: 0,
          brewFlow: new BrewFlow(),
          notes: { doseOut: 40 },
        },
        { threshold: 0.1, targetTemperature: true, maxRating: 5, step: 1 },
      );

      expect(shot.beverageQuantity).toBe(40);
      expect(shot.temperature).toBe(93);
      expect(shot.grindSize).toBeUndefined();
      expect(shot.grindWeight).toBeUndefined();
      expect(shot.notes).toBeUndefined();
      expect(shot.rating).toBeUndefined();
      expect(shot.beanName).toBeUndefined();
    });
  });

  describe('shotImportRows', () => {
    const format = {
      number: (value: number, digits: number) => value.toFixed(digits),
      time: (unix: number) => `t${unix}`,
    };

    it('replaces no grind size that older versions stored as a number', () => {
      const brew = new Brew();
      brew.initializeByObject({ grind_size: 15 } as unknown as IBrew);

      const rows = shotImportRows({ ...SHOT, grindSize: '15' }, brew, format);

      expect(rows.find((row) => row.field === 'grind_size')).toEqual({
        field: 'grind_size',
        label: 'BREW_DATA_GRIND_SIZE',
        value: '15',
      });
    });

    it('names each value with the field of the app and what it replaces', () => {
      const rows = shotImportRows(
        {
          ...SHOT,
          firstDripMs: 6_000,
          temperature: 92.6,
          grindSize: '14.5',
          grindWeight: 18,
          notes: 'Sour',
          rating: 4,
        },
        {
          grind_size: '15',
          brew_temperature: 93,
          note: '',
          grind_weight: 18,
          rating: 0,
        },
        format,
      );

      expect(rows.map((row) => row.field)).toEqual([
        'grind_size',
        'brew_temperature',
        'note',
        'grind_weight',
        'pressure_profile',
        'brew_time',
        'coffee_first_drip_time',
        'brew_beverage_quantity',
        'rating',
        'set_custom_brew_time',
      ]);
      expect(rows[0]).toEqual({
        field: 'grind_size',
        label: 'BREW_DATA_GRIND_SIZE',
        value: '14.5',
        before: '15',
      });
      expect(rows[1].before).toBe('93.0 °C');
      // Same value or nothing before: nothing to replace.
      expect(rows[2].before).toBeUndefined();
      expect(rows[3].before).toBeUndefined();
      expect(rows[5].value).toBe('0:31');
      expect(rows[7].value).toBe('36.2 g');
      expect(rows[9].value).toBe('t1796541120');
    });

    it('lists only what the machine gave', () => {
      const rows = shotImportRows(
        { ...SHOT, profile: '', timestamp: 0, beverageQuantity: 0 },
        {},
        format,
      );

      expect(rows.map((row) => row.field)).toEqual(['brew_time']);
    });
  });

  describe('shotDayGroups', () => {
    // Sunday, 6 Dec 2026, 10:00 local time.
    const now = new Date(2026, 11, 6, 10, 0);
    const at = (day: number, hour: number) =>
      new Date(2026, 11, day, hour, 0).getTime() / 1000;

    it('groups the shots by day, the newest first', () => {
      const groups = shotDayGroups(
        [
          { timestamp: at(5, 9) },
          { timestamp: at(6, 7) },
          { timestamp: at(4, 8) },
          { timestamp: at(6, 8) },
        ],
        now,
      );

      expect(groups.map((group) => group.day)).toEqual([
        'today',
        'yesterday',
        'earlier',
      ]);
      expect(groups[0].shots.map((shot) => shot.timestamp)).toEqual([
        at(6, 8),
        at(6, 7),
      ]);
      expect(groups[2].date).toEqual(new Date(2026, 11, 4));
    });

    it('keeps shots without a time in a group of their own at the end', () => {
      const groups = shotDayGroups(
        [{ timestamp: 0 }, { timestamp: at(6, 7) }],
        now,
      );

      expect(groups.map((group) => group.day)).toEqual(['today', 'unknown']);
    });
  });

  describe('findShotBean', () => {
    const beans = [
      { uuid: 'b', name: 'Daterra' },
      { uuid: 'a', name: 'Kenya' },
    ];

    it('finds the open bean by its name, ignoring case and spaces', () => {
      expect(findShotBean(beans, ' daterra ')?.uuid).toBe('b');
    });

    it('finds nothing for another or no name', () => {
      expect(findShotBean(beans, 'Daterra Sweet')).toBeUndefined();
      expect(findShotBean(beans, undefined)).toBeUndefined();
      expect(findShotBean(beans, ' ')).toBeUndefined();
    });

    it('finds a bean whose name older versions stored as a number', () => {
      const stored = [2024, 2024].map((name, i) => {
        const bean = new Bean();
        bean.initializeByObject({
          name,
          config: { uuid: `n${i}` },
        } as unknown as IBean);
        return { uuid: bean.config.uuid, name: bean.name };
      });

      expect(findShotBean(stored, '2024')?.uuid).toBe('n0');
    });
  });

  describe('withShotTime', () => {
    it('shows the time of the shot after an import at the end', () => {
      expect(withShotTime<string>(['bean_type', 'note'], true)).toEqual([
        'bean_type',
        'note',
        'set_custom_brew_time',
      ]);
    });

    it('keeps the layout otherwise', () => {
      const layout = ['set_custom_brew_time', 'note'];

      expect(withShotTime(layout, true)).toBe(layout);
      expect(withShotTime(['note'], false)).toEqual(['note']);
    });
  });

  describe('in the language of the app', () => {
    it('formats numbers and times for zh_TW, which Intl only takes as zh-TW', () => {
      const format = shotImportFormat('zh_TW');
      expect(format.number(36.2, 1)).toBe('36.2');
      expect(format.time(SHOT.timestamp)).not.toBe('');
      expect(shotTimeOfDay(SHOT.timestamp, 'zh_TW')).not.toBe('');
    });

    it('writes a decimal comma for de', () => {
      expect(shotImportFormat('de').number(36.2, 1)).toBe('36,2');
    });
  });
});
