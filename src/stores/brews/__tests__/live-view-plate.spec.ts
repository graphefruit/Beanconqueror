import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import type {
  BrewReading,
  BrewState,
  WeightStop,
} from '../../../brew-session/brew-session';
import type {
  BrewDevices,
  ConnectedForBrew,
  MeasureSources,
} from '../../../brew-session/rules/measure-sources';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { sourcesWith } from '../../../test-utils/sources-with';
import { fileTranslator } from '../../../test-utils/translator';
import { clockText } from '../../core/clock-text';
import type { ShownFrom, ShownValues } from '../brew-entry-rules';
import {
  brewTarget,
  chartSuppliers,
  gramsOfShot,
  isWeightIgnored,
  liveBarShare,
  livePlate,
  liveSuppliers,
  liveTargetRatio,
  liveTargetText,
  liveTimeText,
  liveValueName,
  liveValueSaid,
  liveValueText,
  longestText,
  readingOfShot,
  type BrewTarget,
  type LivePlate,
  type LivePlateFacts,
  type LivePlateValue,
  type LiveValueFacts,
} from '../live-view-rules';

const t = fileTranslator(de);

const FILTER = { espresso: false } as const;
const SCALE = { scale: true } as const;
const TWO_CELLS = { scale: true, twoWeights: true } as const;
const SENSOR = { pressureSensor: true } as const;
const THERMOMETER = { thermometer: true } as const;
const ALL_THREE = { ...SCALE, ...SENSOR, ...THERMOMETER } as const;
const SANREMO = { machine: PreparationDeviceType.SANREMO_YOU } as const;
const METICULOUS = { machine: PreparationDeviceType.METICULOUS } as const;
const XENIA = { machine: PreparationDeviceType.XENIA } as const;
const MOVE2 = { machine: PreparationDeviceType.MOVE2 } as const;
const GAGGIMATE = { machine: PreparationDeviceType.GAGGIMATE } as const;

interface ShownBrew {
  readonly devices: Partial<ConnectedForBrew>;
  readonly later?: Partial<BrewDevices>;
  readonly phase?: BrewState['phase'];
  readonly reading: BrewReading;
  readonly weightIgnored?: boolean;
  readonly dose?: number;
  readonly stop?: WeightStop;
  readonly water?: number;
  /** Grams of the shot once it is over. */
  readonly result?: number;
}

const WITHOUT_A_SHARE = { runs: 'wartet', lost: 'fehlt', none: '' } as const;

/**
 * The plate as it is read, a line for the large numbers, one for the bar and one for each
 * of the smaller values.
 */
function plateInWords(brew: ShownBrew): string[] {
  const { dose, weightIgnored, result, phase = 'running' } = brew;
  const reading =
    phase === 'done' ? readingOfShot(brew.reading, result) : brew.reading;
  const sources = sourcesWith(brew.devices, brew.later);
  const target = brewTarget(sources, {
    stopsAt: brew.stop ?? null,
    water: brew.water ?? 0,
  });
  const plate = livePlate(sources, {
    phase,
    target,
    dose,
    firstDrip: undefined,
    result,
  });
  const facts: LiveValueFacts = { language: 'de', dose, weightIgnored };
  const written = (value: LivePlateValue) =>
    `${liveValueText(value, reading, facts)} ${liveValueName(value, sources).unit}`.trim();
  const large = (value: LivePlate['main'] | LivePlate['beside']) =>
    value === 'time' ? clockText(reading.seconds) : value && written(value);
  const ofRatio = liveTargetRatio(target, dose, 'de');
  const bar =
    plate.bar === 'fills'
      ? `${Math.round(100 * liveBarShare(target, reading))} % von ${liveTargetText(target, sources.kind, 'de')} g`
      : WITHOUT_A_SHARE[plate.bar];
  return [
    [large(plate.main), large(plate.beside)].filter(Boolean).join(' | '),
    ...(plate.main === 'weight'
      ? [`${t(liveValueName('weight', sources).label)}: ${bar}`.trim()]
      : []),
    ...plate.cells.map(
      (cell) =>
        `${t(liveValueName(cell, sources).label)} ${written(cell)}` +
        (cell === 'ratio' && ofRatio ? ` von ${ofRatio}` : ''),
    ),
  ].map((line) => line.replaceAll('\u00a0', ' '));
}

const STOP_AT_36: WeightStop = { grams: 36, by: 'machine' };

/** The 24th second of an espresso, as a scale and a machine tell it. */
const ESPRESSO: BrewReading = {
  seconds: 24,
  weight: 31.7,
  counted: 31.7,
  flow: 1.66,
  averageFlow: 1.42,
  pressure: 7.02,
  temperature: 92.8,
};

/** A pour over after 1:35. */
const POUR_OVER: BrewReading = {
  seconds: 95,
  weight: 163.2,
  counted: 163.2,
  flow: 1.94,
};

describe('the number plate of a brew', () => {
  describe('in each state of the live view', () => {
    it('stands at zero before the start, with what the devices measure already', () => {
      const ready = {
        phase: 'before',
        devices: { ...SANREMO, ...SCALE },
        reading: { seconds: 0, weight: 0, pressure: 0, temperature: 92.8 },
        dose: 18,
        stop: STOP_AT_36,
      } as const;
      const atZero = [
        '0,0 g | 0:00',
        'Gewicht: 0 % von 36 g',
        'Fluss 0,0 g/s',
        'Druck 0,0 bar',
        'Temperatur 92,8 °C',
        'Verhältnis – von 1 : 2',
      ];
      expect(plateInWords(ready)).toEqual(atZero);
      expect(plateInWords({ ...ready, phase: 'starting' }))
        .withContext('while the scale is tared and the delay runs')
        .toEqual(atZero);
    });

    it('takes no cup on the scale for coffee before the start', () => {
      expect(
        plateInWords({
          phase: 'before',
          devices: SCALE,
          reading: { seconds: 0, weight: 120.4 },
          dose: 18,
          stop: STOP_AT_36,
        }),
      ).toEqual([
        '120,4 g | 0:00',
        'Gewicht: 0 % von 36 g',
        'Fluss 0,0 g/s',
        'Verhältnis – von 1 : 2',
      ]);
    });

    it('waits for the first weight', () => {
      expect(
        plateInWords({
          phase: 'waiting',
          devices: { ...FILTER, ...SCALE },
          reading: { seconds: 0, weight: 0 },
          dose: 15,
          water: 250,
        }),
      ).toEqual([
        '0,0 g | 0:00',
        'Gewicht: wartet',
        'Fluss 0,0 g/s',
        'Verhältnis – von 1 : 16,7',
      ]);
    });

    it('follows an espresso to the weight at which the machine is stopped or the webhook called', () => {
      expect(
        plateInWords({
          devices: { ...SANREMO, ...SCALE },
          reading: ESPRESSO,
          dose: 18,
          stop: STOP_AT_36,
        }),
      ).toEqual([
        '31,7 g | 0:24',
        'Gewicht: 88 % von 36 g',
        'Fluss 1,7 g/s',
        'Druck 7,0 bar',
        'Temperatur 92,8 °C',
        'Verhältnis 1 : 1,8 von 1 : 2',
      ]);
      expect(
        plateInWords({
          devices: SCALE,
          reading: ESPRESSO,
          dose: 18,
          stop: { grams: 36, by: 'webhook' },
        }),
      ).toEqual([
        '31,7 g | 0:24',
        'Gewicht: 88 % von 36 g',
        'Fluss 1,7 g/s',
        'Verhältnis 1 : 1,8 von 1 : 2',
      ]);
    });

    it('names no target where the app only records, nor where it knows no machine', () => {
      expect(
        plateInWords({
          devices: { ...SANREMO, ...SCALE },
          reading: ESPRESSO,
          dose: 18,
        }),
      ).toEqual([
        '31,7 g | 0:24',
        'Gewicht:',
        'Fluss 1,7 g/s',
        'Druck 7,0 bar',
        'Temperatur 92,8 °C',
        'Verhältnis 1 : 1,8',
      ]);
      expect(
        plateInWords({ devices: SCALE, reading: ESPRESSO, dose: 18 }),
      ).toEqual([
        '31,7 g | 0:24',
        'Gewicht:',
        'Fluss 1,7 g/s',
        'Verhältnis 1 : 1,8',
      ]);
    });

    it('names none for a pour over without its water, also where the webhook is called', () => {
      expect(
        plateInWords({
          devices: { ...FILTER, ...SCALE },
          reading: POUR_OVER,
          dose: 15,
          stop: { grams: 36, by: 'webhook' },
        }),
      ).toEqual([
        '163,2 g | 1:35',
        'Gewicht:',
        'Fluss 1,9 g/s',
        'Verhältnis 1 : 10,9',
      ]);
    });

    it('follows a pour over to its water, a large one too', () => {
      expect(
        plateInWords({
          devices: { ...FILTER, ...SCALE },
          reading: POUR_OVER,
          dose: 15,
          water: 250,
        }),
      ).toEqual([
        '163,2 g | 1:35',
        'Gewicht: 65 % von 250 g',
        'Fluss 1,9 g/s',
        'Verhältnis 1 : 10,9 von 1 : 16,7',
      ]);
      expect(
        plateInWords({
          devices: { ...FILTER, ...SCALE },
          reading: { seconds: 165, weight: 1000, counted: 1000, flow: 0 },
          dose: 60,
          water: 1000,
        }),
      ).toEqual([
        '1000 g | 2:45',
        'Gewicht: 100 % von 1000 g',
        'Fluss 0,0 g/s',
        'Verhältnis 1 : 16,7 von 1 : 16,7',
      ]);
    });

    it('tells water and coffee apart where the scale has two weights', () => {
      expect(
        plateInWords({
          devices: { ...FILTER, ...TWO_CELLS },
          reading: { ...POUR_OVER, secondWeight: 122.4, secondFlow: 1.3 },
          dose: 15,
          water: 250,
        }),
      ).toEqual([
        '163,2 g | 1:35',
        'Wasser: 65 % von 250 g',
        'Fluss 1,9 g/s',
        'Kaffee 122,4 g',
        'Kaffeefluss 1,3 g/s',
        'Verhältnis 1 : 10,9 von 1 : 16,7',
      ]);
    });

    it('misses water and coffee once a scale with two weights is gone', () => {
      expect(
        plateInWords({
          devices: { ...FILTER, ...TWO_CELLS },
          later: { scale: false, twoWeights: false },
          reading: { seconds: 95 },
          dose: 15,
          water: 250,
        }),
      ).toEqual([
        '– g | 1:35',
        'Wasser: fehlt',
        'Fluss – g/s',
        'Kaffee – g',
        'Kaffeefluss – g/s',
        'Verhältnis – von 1 : 16,7',
      ]);
    });

    it('leaves a dash at the place of a sensor that is gone', () => {
      expect(
        plateInWords({
          devices: ALL_THREE,
          later: { pressureSensor: false },
          reading: { ...ESPRESSO, pressure: undefined },
          dose: 18,
        }),
      ).toEqual([
        '31,7 g | 0:24',
        'Gewicht:',
        'Fluss 1,7 g/s',
        'Druck – bar',
        'Temperatur 92,8 °C',
        'Verhältnis 1 : 1,8',
      ]);
    });

    it('shows no old number of a scale that is gone', () => {
      const lost = {
        devices: { ...SANREMO, ...SCALE },
        later: { scale: false },
        reading: { seconds: 24, pressure: 7.02, temperature: 92.8 },
        dose: 18,
        stop: STOP_AT_36,
      } as const;
      const dashes = [
        '– g | 0:24',
        'Gewicht: fehlt',
        'Fluss – g/s',
        'Druck 7,0 bar',
        'Temperatur 92,8 °C',
        'Verhältnis – von 1 : 2',
      ];
      expect(plateInWords(lost)).toEqual(dashes);
      expect(
        plateInWords({
          ...lost,
          reading: { ...lost.reading, counted: 20.1 },
          weightIgnored: true,
        }),
      )
        .withContext('nor the last one that the brew has taken')
        .toEqual(dashes);
    });

    it('holds the last weight of the brew while that of the scale is ignored', () => {
      expect(
        plateInWords({
          devices: { ...SANREMO, ...SCALE },
          reading: { ...ESPRESSO, counted: 24.4, flow: 0 },
          weightIgnored: true,
          dose: 18,
          stop: STOP_AT_36,
        }),
      ).toEqual([
        '24,4 g | 0:24',
        'Gewicht: 68 % von 36 g',
        'Fluss 0,0 g/s',
        'Druck 7,0 bar',
        'Temperatur 92,8 °C',
        'Verhältnis 1 : 1,4 von 1 : 2',
      ]);
    });

    it('shows what lies on the scale, but follows only what the brew has taken', () => {
      expect(
        plateInWords({
          devices: SCALE,
          reading: { ...ESPRESSO, weight: -118.6 },
          dose: 18,
          stop: { grams: 36, by: 'webhook' },
        }),
      )
        .withContext('the cup is lifted')
        .toEqual([
          '-118,6 g | 0:24',
          'Gewicht: 88 % von 36 g',
          'Fluss 1,7 g/s',
          'Verhältnis 1 : 1,8 von 1 : 2',
        ]);
    });

    it('keeps what has come of the shot, whatever becomes of its scale', () => {
      const over = {
        phase: 'done',
        devices: { ...SANREMO, ...SCALE },
        reading: { seconds: 28, pressure: 0.3, temperature: 92.8 },
        result: 36.4,
        dose: 18,
        stop: STOP_AT_36,
      } as const;
      const result = [
        '36,4 g | 0:28',
        'Gewicht: 100 % von 36 g',
        'Fluss 0,0 g/s',
        'Druck 0,3 bar',
        'Temperatur 92,8 °C',
        'Verhältnis 1 : 2,0 von 1 : 2',
      ];
      expect(plateInWords(over)).toEqual(result);
      expect(plateInWords({ ...over, later: { scale: false } }))
        .withContext('it has switched itself off')
        .toEqual(result);
      expect(
        plateInWords({ ...over, result: undefined, later: { scale: false } }),
      )
        .withContext('nobody has weighed it')
        .toEqual(['0:28 | 0,3 bar', 'Temperatur 92,8 °C']);
    });

    it('leads with the time where nothing weighs, and has no target there', () => {
      expect(
        plateInWords({
          devices: SANREMO,
          reading: { seconds: 24, pressure: 7.02, temperature: 92.8 },
          dose: 18,
          stop: STOP_AT_36,
        }),
      ).toEqual(['0:24 | 7,0 bar', 'Temperatur 92,8 °C']);
    });

    it('is only the clock without a device', () => {
      expect(
        plateInWords({
          devices: FILTER,
          reading: { seconds: 72 },
          dose: 15,
          water: 250,
        }),
      ).toEqual(['1:12']);
    });

    it('shows flow and pressure alone in the barista mode, its target in tenths', () => {
      const shot = {
        devices: { ...SANREMO, ...SCALE, barista: true },
        reading: { ...ESPRESSO, weight: 31.4, counted: 31.4 },
        stop: STOP_AT_36,
      } as const;
      expect(plateInWords(shot)).toEqual([
        '31,4 g | 0:24',
        'Gewicht: 87 % von 36,0 g',
        'Fluss 1,7 g/s',
        'Druck 7,0 bar',
      ]);
      expect(
        plateInWords({
          ...shot,
          later: { scale: false },
          reading: { seconds: 24, pressure: 7.02, temperature: 92.8 },
        }),
      )
        .withContext('its scale is gone')
        .toEqual([
          '– g | 0:24',
          'Gewicht: fehlt',
          'Fluss – g/s',
          'Druck 7,0 bar',
        ]);
      expect(plateInWords({ ...shot, devices: { ...SANREMO, barista: true } }))
        .withContext('it has none')
        .toEqual(['0:24 | 7,0 bar']);
    });
  });

  describe('with up to five devices', () => {
    /** The large numbers and the smaller ones, as "weight time: flow ratio". */
    const layoutOf = (devices: Partial<ConnectedForBrew>) => {
      const { main, beside, cells } = livePlate(sourcesWith(devices), {
        phase: 'running',
        target: null,
        dose: 18,
        firstDrip: undefined,
      });
      const large = [main, beside].filter(Boolean).join(' ');
      return [large, ...(cells.length ? [cells.join(' ')] : [])].join(': ');
    };
    const ALL = 'weight time: flow pressure temperature ratio';
    const cases: readonly [string, Partial<ConnectedForBrew>, string][] = [
      ['nothing', {}, 'time'],
      ['a machine whose shots are imported', GAGGIMATE, 'time'],
      ['a scale', SCALE, 'weight time: flow ratio'],
      ['a pressure sensor', SENSOR, 'time pressure'],
      ['a pressure sensor at a pour over', { ...SENSOR, ...FILTER }, 'time'],
      ['a thermometer', THERMOMETER, 'time: temperature'],
      ['a Sanremo YOU', SANREMO, 'time pressure: temperature'],
      ['a Xenia', XENIA, 'time pressure: temperature'],
      [
        'a Meticulous, which weighs',
        METICULOUS,
        'weight time: flow pressure ratio',
      ],
      [
        'a Move 2, which tells the temperature of its start',
        MOVE2,
        'time pressure',
      ],
      [
        'a Move 2 and a thermometer',
        { ...MOVE2, ...THERMOMETER },
        'time pressure',
      ],
      ['a Sanremo YOU and a scale', { ...SANREMO, ...SCALE }, ALL],
      ['a scale and both sensors', ALL_THREE, ALL],
      [
        'a scale and both sensors at a pour over',
        { ...ALL_THREE, ...FILTER },
        'weight time: flow temperature ratio',
      ],
      ['two weights at an espresso', TWO_CELLS, 'weight time: flow ratio'],
      [
        'two weights and a thermometer at a pour over',
        { ...FILTER, ...TWO_CELLS, ...THERMOMETER },
        'weight time: flow temperature secondWeight secondFlow',
      ],
      [
        'a Meticulous, a scale and both sensors',
        { ...METICULOUS, ...ALL_THREE },
        'weight time: flow pressure ratio',
      ],
      // The fifth is a refractometer, which measures only once the brew is done.
      ['a Xenia, a scale and all sensors', { ...XENIA, ...ALL_THREE }, ALL],
    ];

    for (const [connected, devices, layout] of cases) {
      it(`has a place for each value: ${connected}`, () => {
        expect(layoutOf(devices)).toBe(layout);
      });
    }
  });

  describe('livePlate', () => {
    const target: BrewTarget = { grams: 36, by: 'machine' };
    const plateWith = (
      sources: MeasureSources,
      facts: Partial<LivePlateFacts> = {},
    ) =>
      livePlate(sources, {
        phase: 'running',
        target,
        dose: 18,
        firstDrip: undefined,
        ...facts,
      });

    it('gives up the ratio first where fewer values find room, and never the pressure', () => {
      const all = sourcesWith({ ...SANREMO, ...FILTER, ...TWO_CELLS });
      const inRoomOf = (room: number) =>
        plateWith(all, { room, phase: 'before' });
      expect(inRoomOf(6)).toEqual(
        jasmine.objectContaining({
          cells: [
            'flow',
            'pressure',
            'temperature',
            'secondWeight',
            'secondFlow',
            'ratio',
          ],
          more: [],
        }),
      );
      expect(inRoomOf(4)).toEqual(
        jasmine.objectContaining({
          cells: ['flow', 'pressure', 'temperature', 'secondWeight'],
          more: ['secondFlow', 'ratio'],
        }),
      );
      expect(inRoomOf(3)).toEqual(
        jasmine.objectContaining({
          cells: ['flow', 'pressure', 'secondWeight'],
          more: ['temperature', 'secondFlow', 'ratio'],
        }),
      );
      expect(inRoomOf(1).cells).toEqual(['pressure']);
      expect(plateWith(all).cells)
        .withContext('four where nobody says how many')
        .toEqual(inRoomOf(4).cells);
    });

    it('leaves the average flow and the extraction time of the shot to the sheet', () => {
      const espresso = sourcesWith({ ...SANREMO, ...SCALE });
      expect(plateWith(espresso).more).toEqual(['averageFlow']);
      expect(plateWith(espresso, { firstDrip: 6 }).more).toEqual([
        'averageFlow',
        'dripTime',
      ]);
      expect(plateWith(sourcesWith(SANREMO), { firstDrip: 6 }).more)
        .withContext('without a scale the drip is taken by hand')
        .toEqual(['dripTime']);
      for (const phase of ['before', 'waiting', 'starting'] as const) {
        expect(plateWith(espresso, { phase, firstDrip: 6 }).more)
          .withContext(`${phase}: the drip is that of the last brew`)
          .toEqual([]);
      }
    });

    it('has a place for the ratio as soon as the brew has a dose, also an empty one', () => {
      const scale = sourcesWith(SCALE);
      expect(plateWith(scale, { dose: 0 }).cells).toContain('ratio');
      expect(plateWith(scale, { dose: undefined }).cells).toEqual(['flow']);
    });

    it('says first that the weight is lost, then that the brew waits', () => {
      const scale = sourcesWith(SCALE);
      const lost = sourcesWith(SCALE, { scale: false });
      expect(plateWith(scale).bar).toBe('fills');
      expect(plateWith(scale, { target: null }).bar).toBe('none');
      expect(plateWith(scale, { phase: 'waiting', target: null }).bar).toBe(
        'runs',
      );
      expect(plateWith(lost, { phase: 'waiting' }).bar).toBe('lost');
      expect(plateWith(lost, { target: null }).bar).toBe('lost');
      expect(plateWith(sourcesWith(SANREMO), { phase: 'waiting' }).bar)
        .withContext('without a weight there is no bar')
        .toBe('none');
    });

    it('keeps the place of a machine that is gone only in its brew', () => {
      const gone = sourcesWith(METICULOUS, { machineAway: true });
      expect(plateWith(gone)).toEqual(
        jasmine.objectContaining({
          main: 'weight',
          bar: 'lost',
          cells: ['flow', 'pressure', 'ratio'],
        }),
      );
      for (const phase of ['before', 'starting', 'done'] as const) {
        expect(plateWith(gone, { phase })).withContext(phase).toEqual({
          main: 'time',
          beside: null,
          bar: 'none',
          cells: [],
          more: [],
        });
      }
      expect(plateWith(gone, { phase: 'done', result: 36.4 }))
        .withContext('but for what has come of the shot')
        .toEqual(
          jasmine.objectContaining({
            main: 'weight',
            bar: 'fills',
            cells: ['flow', 'ratio'],
          }),
        );
    });

    describe('with a machine that has been out of reach since before the brew', () => {
      const devices = { ...SANREMO, ...SCALE, machineAway: true } as const;

      it('has no places for its values before the start', () => {
        for (const phase of ['before', 'starting'] as const) {
          expect(plateWith(sourcesWith(devices), { phase }).cells)
            .withContext(phase)
            .toEqual(['flow', 'ratio']);
        }
      });

      it('has none for them in the brew either, but keeps those of a scale that goes', () => {
        const brewing = sourcesWith(devices, {});
        const without = sourcesWith(devices, { scale: false });
        for (const phase of ['waiting', 'running'] as const) {
          expect(plateWith(brewing, { phase }).cells).toEqual([
            'flow',
            'ratio',
          ]);
          expect(plateWith(without, { phase }).cells).toEqual([
            'flow',
            'ratio',
          ]);
        }
      });
    });

    it('shows a sensor that joins the brew, and one that a screen still awaits', () => {
      expect(
        plateWith(sourcesWith(SCALE, { pressureSensor: true })).cells,
      ).toEqual(['flow', 'pressure', 'ratio']);
      expect(
        plateWith(
          { ...sourcesWith(SCALE), pressure: 'pressureSensor' },
          { phase: 'before' },
        ).cells,
      ).toEqual(['flow', 'pressure', 'ratio']);
    });
  });

  describe('liveSuppliers', () => {
    it('are those of the brew while it runs, else those in reach', () => {
      const gone = sourcesWith({ ...SANREMO, ...SCALE }, { machineAway: true });
      for (const phase of ['waiting', 'running'] as const) {
        expect(liveSuppliers(phase, gone).pressure)
          .withContext(phase)
          .toBe('machine');
      }
      for (const phase of ['before', 'starting', 'done'] as const) {
        expect(liveSuppliers(phase, gone))
          .withContext(phase)
          .toEqual(
            jasmine.objectContaining({ weight: 'scale', pressure: null }),
          );
      }
    });

    it('are none for the temperature that a machine tells only at its start', () => {
      for (const phase of ['before', 'running'] as const) {
        expect(liveSuppliers(phase, sourcesWith(MOVE2)))
          .withContext(phase)
          .toEqual(
            jasmine.objectContaining({
              pressure: 'machine',
              temperature: null,
            }),
          );
      }
      const beside = { ...MOVE2, ...THERMOMETER };
      expect(liveSuppliers('running', sourcesWith(beside)).temperature).toBe(
        null,
      );
      const away = sourcesWith({ ...beside, machineAway: true });
      expect(liveSuppliers('running', away).temperature).toBe('thermometer');
    });
  });

  describe('chartSuppliers', () => {
    const PHASES = ['before', 'waiting', 'running', 'done'] as const;

    it('are those of the plate', () => {
      const gone = sourcesWith({ ...SANREMO, ...SCALE }, { machineAway: true });
      for (const phase of PHASES) {
        expect(chartSuppliers(phase, gone))
          .withContext(phase)
          .toEqual(liveSuppliers(phase, gone));
      }
    });

    it('have the temperature that a machine tells only at its start as well, as that is recorded all through the shot', () => {
      for (const phase of PHASES) {
        expect(chartSuppliers(phase, sourcesWith(MOVE2)))
          .withContext(phase)
          .toEqual(
            jasmine.objectContaining({
              pressure: 'machine',
              temperature: 'machine',
            }),
          );
      }
    });
  });

  describe('brewTarget', () => {
    const espresso = sourcesWith({ ...SANREMO, ...SCALE });
    const pourOver = sourcesWith({ ...FILTER, ...SCALE });
    const byWebhook: WeightStop = { grams: 36, by: 'webhook' };
    const nothing = { stopsAt: null, water: 0 } as const;

    it('is the weight at which the machine or the webhook ends an espresso', () => {
      for (const stopsAt of [STOP_AT_36, byWebhook]) {
        expect(brewTarget(espresso, { stopsAt, water: 0 })).toEqual(stopsAt);
      }
      expect(brewTarget(espresso, nothing)).toBeNull();
    });

    it('is the water of any other brew', () => {
      expect(brewTarget(pourOver, { stopsAt: null, water: 250 })).toEqual({
        grams: 250,
        by: 'water',
      });
      expect(brewTarget(pourOver, nothing)).toBeNull();
      expect(brewTarget(espresso, { stopsAt: null, water: 250 }))
        .withContext('an espresso only has it from a brew before')
        .toBeNull();
    });

    it('is no weight at which the webhook is called on the way to that water', () => {
      const water = { stopsAt: byWebhook, water: 250 } as const;
      expect(brewTarget(pourOver, water)?.grams).toBe(250);
      expect(brewTarget(pourOver, { ...water, water: 0 }))
        .withContext('nor where nobody has entered the water')
        .toBeNull();
      for (const grams of [250, 0]) {
        expect(brewTarget(pourOver, { stopsAt: STOP_AT_36, water: grams }))
          .withContext(`a machine does stop there, water ${grams}`)
          .toEqual(STOP_AT_36);
      }
    });

    it('needs something that weighs the brew', () => {
      expect(
        brewTarget(sourcesWith(SANREMO), { stopsAt: STOP_AT_36, water: 0 }),
      ).toBeNull();
      expect(
        brewTarget(sourcesWith(FILTER), { stopsAt: null, water: 250 }),
      ).toBeNull();
    });
  });

  describe('gramsOfShot', () => {
    const shown = (from: ShownFrom) =>
      ({
        values: { brew_quantity: 250, brew_beverage_quantity: 36.4 },
        from: { brew_quantity: from, brew_beverage_quantity: from },
      }) as ShownValues;

    it('are what came out of an espresso, and the water of any other brew', () => {
      expect(gramsOfShot(shown('measured'), { espresso: true })).toBe(36.4);
      expect(gramsOfShot(shown('measured'), FILTER)).toBe(250);
    });

    it('are those that somebody has put right', () => {
      expect(gramsOfShot(shown('corrected'), FILTER)).toBe(250);
    });

    it('are none where nobody has weighed the shot, whatever was planned', () => {
      for (const from of ['empty', 'own', 'prefilled'] as ShownFrom[]) {
        expect(gramsOfShot(shown(from), FILTER))
          .withContext(from)
          .toBeUndefined();
      }
    });
  });

  describe('liveBarShare', () => {
    const target: BrewTarget = { grams: 36, by: 'machine' };
    const at = (counted: number | undefined, weight = 1) =>
      liveBarShare(target, { seconds: 1, weight, counted });

    it('goes from empty to full and stays in between', () => {
      expect(at(0)).toBe(0);
      expect(at(9)).toBe(0.25);
      expect(at(36)).toBe(1);
      expect(at(37.4)).withContext('it drips on').toBe(1);
      expect(at(-3)).toBe(0);
      expect(at(undefined)).withContext('nothing taken yet').toBe(0);
    });
  });

  describe('liveValueText', () => {
    const write = (
      value: LivePlateValue,
      reading: Partial<BrewReading>,
      facts: Partial<LiveValueFacts> = {},
    ) =>
      liveValueText(
        value,
        { seconds: 0, ...reading },
        { language: 'en', ...facts },
      );

    it('keeps the decimals of a value, so that nothing moves beside it', () => {
      expect(write('weight', { weight: 36 })).toBe('36.0');
      expect(write('flow', { flow: 1.64 })).toBe('1.6');
      expect(write('pressure', { pressure: 9 })).toBe('9.0');
      expect(write('temperature', { temperature: 93 })).toBe('93.0');
      expect(write('averageFlow', { averageFlow: 1.6 })).toBe('1.60');
      expect(write('secondFlow', { secondFlow: 1.25 })).toBe('1.3');
      expect(write('temperature', { temperature: 71.49 }, { language: 'de' }))
        .withContext('in the language of the app')
        .toBe('71,5');
    });

    it('leaves the decimal of a weight out from a kilogram on, and groups nothing', () => {
      expect(write('weight', { weight: 999.9 })).toBe('999.9');
      expect(write('weight', { weight: 999.96 })).toBe('1000');
      expect(write('secondWeight', { secondWeight: 1204.4 })).toBe('1204');
      expect(write('weight', { weight: -1204.4 })).toBe('-1204');
    });

    it('writes no minus before a zero', () => {
      expect(write('weight', { weight: -0.04 })).toBe('0.0');
      expect(write('pressure', { pressure: -0.01 })).toBe('0.0');
      expect(write('weight', { weight: -0.1 })).toBe('-0.1');
    });

    it('is a dash for each value that nobody sends', () => {
      const values: LivePlateValue[] = [
        'weight',
        'flow',
        'averageFlow',
        'secondWeight',
        'secondFlow',
        'pressure',
        'temperature',
        'ratio',
        'dripTime',
      ];
      for (const value of values) {
        expect(write(value, {}, { dose: 18 }))
          .withContext(value)
          .toBe('–');
      }
      expect(write('pressure', { pressure: NaN })).toBe('–');
    });

    it('takes a flow that is not worked out yet as none, as long as its scale weighs', () => {
      expect(write('flow', { weight: 0.3 })).toBe('0.0');
      expect(write('secondFlow', { secondWeight: 0.3 })).toBe('0.0');
      expect(write('secondFlow', { weight: 0.3 })).toBe('–');
    });

    it('writes the ratio with one decimal, once there is a dose and something in the cup', () => {
      const ratio = (counted: number, dose?: number) =>
        write('ratio', { weight: counted, counted }, { dose }).replaceAll(
          '\u00a0',
          ' ',
        );
      expect(ratio(36, 18)).toBe('1 : 2.0');
      expect(ratio(250, 15)).toBe('1 : 16.7');
      expect(ratio(0, 18)).toBe('–');
      expect(ratio(36, 0)).toBe('–');
      expect(ratio(36)).toBe('–');
    });

    it('counts the extraction time from the first drip on', () => {
      const seconds = (at: number, firstDrip?: number) =>
        write('dripTime', { seconds: at }, { firstDrip });
      expect(seconds(24, 6)).toBe('0:18');
      expect(seconds(3725, 5)).toBe('1:02:00');
      expect(seconds(4, 6)).withContext('a corrected one').toBe('0:00');
      expect(seconds(24, 0)).toBe('–');
    });
  });

  describe('longestText', () => {
    it('has as many digits as the value of such a brew gets, as a rule', () => {
      const digits = (value: LivePlateValue, espresso: boolean) =>
        longestText(value, { espresso }, 'de')
          .replaceAll('\u00a0', ' ')
          .replaceAll(/\d/g, '0');
      const ofBoth = (value: LivePlateValue) =>
        [true, false].map((espresso) => digits(value, espresso));

      expect(ofBoth('weight')).toEqual(['00,0', '000,0']);
      expect(ofBoth('flow'))
        .withContext('water is poured')
        .toEqual(['0,0', '00,0']);
      expect(ofBoth('ratio')).toEqual(['0 : 0,0', '0 : 00,0']);
      expect(ofBoth('pressure')).toEqual(['00,0', '00,0']);
      expect(ofBoth('temperature')).toEqual(['00,0', '00,0']);
      expect(digits('secondWeight', false)).toBe('000,0');
      expect(digits('secondFlow', false)).toBe('0,0');
    });
  });

  describe('isWeightIgnored', () => {
    it('is asked of a brew that runs, which alone can be told so', () => {
      const running = { phase: 'running', startedBy: 'button' } as const;
      expect(isWeightIgnored({ ...running, weightIgnored: true })).toBeTrue();
      expect(isWeightIgnored({ ...running, weightIgnored: false })).toBeFalse();
      expect(isWeightIgnored({ phase: 'before' })).toBeFalse();
    });
  });

  describe('what a screen reader says of a value', () => {
    it('has a word for the unit of each value', () => {
      const words = (value: LivePlateValue) => {
        const { unit, unitSaid } = liveValueName(value, sourcesWith({}));
        const said = [de, en].map(
          (texts) => unitSaid && fileTranslator(texts)(unitSaid),
        );
        return [unit, ...said];
      };
      expect(words('weight')).toEqual(['g', 'Gramm', 'grams']);
      expect(words('secondWeight')).toEqual(['g', 'Gramm', 'grams']);
      for (const flow of ['flow', 'secondFlow', 'averageFlow'] as const) {
        expect(words(flow))
          .withContext(flow)
          .toEqual(['g/s', 'Gramm pro Sekunde', 'grams per second']);
      }
      expect(words('pressure')).toEqual(['bar', 'Bar', 'bar']);
      expect(words('temperature')).toEqual([
        '°C',
        'Grad Celsius',
        'degrees Celsius',
      ]);
      expect(words('ratio')).toEqual(['', '', '']);
    });

    it('is the ratio in words, and any other number as it stands there', () => {
      const reading: BrewReading = {
        seconds: 24,
        weight: 32,
        counted: 32,
        flow: 1.6,
      };
      const facts = { language: 'de', dose: 18 };
      expect(liveValueSaid('ratio', reading, facts, t)).toBe('1 zu 1,8');
      expect(liveValueSaid('weight', reading, facts, t)).toBeUndefined();
      expect(liveValueSaid('flow', reading, facts, t)).toBeUndefined();
    });

    it('is nothing for a ratio that is a dash', () => {
      const facts = { language: 'de', dose: 18 };
      const gone: BrewReading = { seconds: 24 };
      expect(liveValueSaid('ratio', gone, facts, t)).toBeUndefined();
    });
  });

  describe('liveTimeText', () => {
    const write = (
      seconds: number,
      milliseconds: number,
      digits: number,
      language = 'en',
    ) => {
      const time = { seconds, milliseconds };
      const { text, rest } = liveTimeText(time, digits, language);
      return [text, rest];
    };

    it('has the milliseconds apart, as many digits as the settings ask for', () => {
      expect(write(24, 370, 0)).toEqual(['0:24', '']);
      expect(write(24, 370, 1)).toEqual(['0:24', '.3']);
      expect(write(24, 370, 2)).toEqual(['0:24', '.37']);
      expect(write(24, 7, 3)).toEqual(['0:24', '.007']);
      expect(write(24, 370, 2, 'de'))
        .withContext('in the language of the app')
        .toEqual(['0:24', ',37']);
    });

    it('goes on to hours', () => {
      expect(write(3725, 0, 1)).toEqual(['1:02:05', '.0']);
    });

    it('is not ahead of its second', () => {
      expect(write(24, 999, 1)).toEqual(['0:24', '.9']);
      expect(write(24, 999.6, 2)).toEqual(['0:24', '.99']);
    });
  });

  describe('readingOfShot', () => {
    it('has the amount of the shot in the place of what lies on the scale', () => {
      const lifted: BrewReading = {
        seconds: 28,
        weight: 0,
        counted: 0,
        pressure: 0.3,
      };
      expect(readingOfShot(lifted, 36.4)).toEqual({
        seconds: 28,
        weight: 36.4,
        counted: 36.4,
        pressure: 0.3,
      });
    });

    it('has none where the shot has none', () => {
      const cup: BrewReading = { seconds: 28, weight: 120, counted: 120 };
      const { weight, counted } = readingOfShot(cup, undefined);
      expect([weight, counted]).toEqual([undefined, undefined]);
    });
  });

  describe('the target in words', () => {
    const plain = (text: string | undefined) => text?.replaceAll('\u00a0', ' ');

    it('has the decimals it was given, in the barista mode always one', () => {
      const of = (grams: number, barista = false) =>
        liveTargetText({ grams, by: 'machine' }, { barista }, 'de');
      expect(of(36)).toBe('36');
      expect(of(36.5)).toBe('36,5');
      expect(of(1000)).toBe('1000');
      expect(of(36, true)).toBe('36,0');
    });

    it('is a ratio with at most one decimal, where there is a dose', () => {
      const water: BrewTarget = { grams: 250, by: 'water' };
      expect(plain(liveTargetRatio(water, 15, 'de'))).toBe('1 : 16,7');
      expect(plain(liveTargetRatio(water, 125, 'de'))).toBe('1 : 2');
      expect(liveTargetRatio(water, 0, 'de')).toBeUndefined();
      expect(liveTargetRatio(water, undefined, 'de')).toBeUndefined();
      expect(liveTargetRatio(null, 15, 'de')).toBeUndefined();
    });
  });
});
