import de from '../../../../../assets/i18n/de.json';
import en from '../../../../../assets/i18n/en.json';
import type {
  BrewAction,
  BrewState,
} from '../../../../../brew-session/brew-session';
import type {
  BrewDevices,
  ConnectedForBrew,
} from '../../../../../brew-session/rules/measure-sources';
import { PreparationDeviceType } from '../../../../../enums/preparationDevice/preparationDeviceType';
import type { Sentence } from '../../../../../interfaces/i18n/sentence';
import type { DeviceWarning } from '../../../../../stores/brews/device-warning-rules';
import {
  brewTarget,
  livePlate,
} from '../../../../../stores/brews/live-view-rules';
import { sourcesWith } from '../../../../../test-utils/sources-with';
import { shotOf } from '../../../../../test-utils/stand-in-session';
import { fileTranslator } from '../../../../../test-utils/translator';
import type { ReadingPlace } from '../../readings/reading-place';
import type { PlateFacts, ShownCurve } from '../plate-places';
import { plateView, type PlateView } from '../plate-view';

const FILTER = { espresso: false, scale: true } as const;
const SANREMO = {
  machine: PreparationDeviceType.SANREMO_YOU,
  scale: true,
} as const;
const AT_36 = { stopsAt: { grams: 36, by: 'machine' }, water: 0 } as const;
const RUNNING: BrewState = {
  phase: 'running',
  startedBy: 'button',
  weightIgnored: false,
};
const IGNORED: BrewState = { ...RUNNING, weightIgnored: true };
const NO_SCALE: DeviceWarning = {
  devices: ['scale'],
  text: 'Waage nicht verbunden',
  more: 'Ohne Waage stoppt die App nicht.',
};
const NO_SENSOR: DeviceWarning = {
  devices: ['pressureSensor'],
  text: 'Drucksensor nicht verbunden',
};
const line = (
  key: ShownCurve['key'],
  color: string,
  visible = true,
): ShownCurve => ({ key, color, visible });

interface Brew extends Partial<Omit<PlateFacts, 'offers' | 'target'>> {
  readonly devices: Partial<ConnectedForBrew>;
  readonly later?: Partial<BrewDevices>;
  /** Grams of the shot once it is over. */
  readonly result?: number;
  readonly target?: Parameters<typeof brewTarget>[1];
  readonly offers?: readonly BrewAction[];
}

/** The plate of an espresso with 18 g in the dose, unless it says something else. */
function plateOf(brew: Brew, texts: object = de): PlateView {
  const { devices, later, result, offers = [], ...rest } = brew;
  const { target: leadsTo, ...facts } = rest;
  const sources = sourcesWith(devices, later);
  const state = facts.state ?? RUNNING;
  const target = leadsTo ? brewTarget(sources, leadsTo) : null;
  const dose = 'dose' in facts ? facts.dose : 18;
  return plateView(
    {
      layout: livePlate(sources, {
        phase: state.phase,
        target,
        dose,
        firstDrip: undefined,
        result,
      }),
      names: {},
      curves: [],
      warnings: [],
      startsAt: 0.1,
      canIgnore: false,
      msDigits: 0,
      ...facts,
      sources,
      state,
      target,
      dose,
      offers: new Set(offers),
    },
    { t: fileTranslator(texts), language: texts === de ? 'de' : 'en' },
  );
}

const plain = (text: Sentence | undefined) =>
  (typeof text === 'string' ? [text] : (text ?? []))
    .map((part) => {
      if (typeof part === 'string') {
        return part;
      }
      return 'number' in part
        ? `${part.number} ${part.unit}`.trim()
        : part.strong;
    })
    .join('')
    .replaceAll('\u00a0', ' ');
/** "Druck | bar, Bar | von Popsicle": what is said before the number, its unit, what comes after. */
const spoken = ({ said, unit }: ReadingPlace) =>
  [said.before, unit && `${unit}, ${said.unit}`, said.after]
    .map((text) => text.replaceAll('\u00a0', ' '))
    .join(' | ');
const placeIn = (view: PlateView, value: ReadingPlace['value']) =>
  [...view.large, ...view.small].find((place) => place.value === value);

describe('plateView', () => {
  describe('the large numbers', () => {
    const large = (view: PlateView) => view.large.map(({ value }) => value);

    it('are weight and time, and without a scale the time first', () => {
      expect(large(plateOf({ devices: SANREMO }))).toEqual(['weight', 'time']);
      const without = plateOf({ devices: { ...SANREMO, scale: false } });
      expect(large(without)).toEqual(['time', 'pressure']);
      expect(large(plateOf({ devices: {} }))).toEqual(['time']);
    });

    it('have the width of the target from the start on, as many digits as that has', () => {
      const leads = (brew: Brew) => {
        const view = plateOf(brew);
        return [view.leads, Number(view.large[0].width.toFixed(2))];
      };
      expect(leads({ devices: SANREMO, target: AT_36 })).toEqual([
        'tens',
        1.75,
      ]);
      const pour = { stopsAt: null, water: 250 };
      expect(leads({ devices: FILTER, target: pour })).toEqual([
        'hundreds',
        2.26,
      ]);
      const lungo = { stopsAt: { grams: 110, by: 'machine' }, water: 0 };
      expect(leads({ devices: SANREMO, target: lungo } as Brew)).toEqual([
        'hundreds',
        2.26,
      ]);
    });

    it('have room for a usual cup without a target, and not for a kilogram', () => {
      const width = (brew: Brew) => plateOf(brew).large[0].width;
      const espresso = width({ devices: SANREMO, target: AT_36 });
      expect(width({ devices: SANREMO })).toBe(espresso);
      const pour = width({ devices: FILTER });
      expect(pour).toBeGreaterThan(espresso);
      const liter = { stopsAt: null, water: 1000 };
      expect(width({ devices: FILTER, target: liter })).toBe(pour);
    });

    it('have room for the milliseconds that the settings ask for, and for 10 bar', () => {
      const widths = (msDigits: number, devices: Brew['devices'] = SANREMO) =>
        plateOf({ devices, msDigits }).large.map(({ width }) => width);
      expect(widths(2)[1]).toBeGreaterThan(widths(0)[1] + 0.5);
      const [, pressure] = widths(0, { ...SANREMO, scale: false });
      expect(pressure).toBeCloseTo(1.75, 2);
    });

    it('are the time alone where nothing measures, a clock', () => {
      expect(plateOf({ devices: { espresso: false } }).leads).toBe('clock');
      expect(plateOf({ devices: { ...SANREMO, scale: false } }).leads).toBe(
        'timed',
      );
    });
  });

  describe('a value', () => {
    const names = {
      weight: 'Bookoo Themis',
      secondWeight: 'Bookoo Themis',
      pressure: 'Sanremo YOU',
    };

    it('is said with its unit and the device that sends it', () => {
      const view = plateOf({ devices: SANREMO, names });
      expect(spoken(placeIn(view, 'weight'))).toBe(
        'Gewicht | g, Gramm | von Bookoo Themis',
      );
      expect(spoken(placeIn(view, 'flow'))).toBe(
        'Fluss | g/s, Gramm pro Sekunde | von Bookoo Themis',
      );
      expect(spoken(placeIn(view, 'pressure'))).toBe(
        'Druck | bar, Bar | von Sanremo YOU',
      );
      expect(spoken(placeIn(view, 'temperature'))).toBe(
        'Temperatur | °C, Grad Celsius | ',
      );
      expect(spoken(placeIn(view, 'time'))).toBe('Brühzeit |  | ');
    });

    it('is said so in English as well', () => {
      const view = plateOf({ devices: SANREMO, names }, en);
      expect(spoken(placeIn(view, 'flow'))).toBe(
        'Flow | g/s, grams per second | from Bookoo Themis',
      );
    });

    it('is water or coffee where the scale weighs both', () => {
      const view = plateOf({ devices: { ...FILTER, twoWeights: true }, names });
      expect(placeIn(view, 'weight').said.before).toBe('Wasser');
      expect(view.way.name).toBe('Wasser');
      expect(spoken(placeIn(view, 'secondWeight'))).toBe(
        'Kaffee | g, Gramm | von Bookoo Themis',
      );
    });

    it('has the colour of the line in the chart that is shown for it', () => {
      const colors = (curves: readonly ShownCurve[]) => {
        const view = plateOf({ devices: SANREMO, curves });
        return [
          view.way.color,
          ...view.small.map(({ value, color }) => `${value} ${color}`),
        ];
      };
      const curves = [
        line('weight', 'brown'),
        line('flowPerSecond', 'grey', false),
        line('realtimeFlow', 'blue'),
        line('pressure', 'green'),
        line('temperature', 'red', false),
      ];
      expect(colors(curves)).toEqual([
        'brown',
        'flow blue',
        'pressure green',
        'temperature undefined',
        'ratio undefined',
      ]);
      expect(colors([])[0]).toBeUndefined();
    });

    it('has a place as wide as the longest number of such a brew', () => {
      const widths = (devices: Brew['devices']) =>
        plateOf({ devices }).small.map(({ value, width }) => [
          value,
          Number(width.toFixed(2)),
        ]);
      expect(widths(SANREMO)).toEqual([
        ['flow', 1.25],
        ['pressure', 1.75],
        ['temperature', 1.75],
        ['ratio', 2.46],
      ]);
      expect(widths({ ...FILTER, twoWeights: true })).toEqual([
        ['flow', 1.75],
        ['secondWeight', 2.26],
        ['secondFlow', 1.25],
        ['ratio', 2.96],
      ]);
    });

    it('is a dash once its device is gone', () => {
      const view = plateOf({
        devices: { scale: true, pressureSensor: true },
        later: { pressureSensor: false },
        names: { pressure: 'Popsicle' },
      });
      const { isAway, isQuiet, said } = placeIn(view, 'pressure');
      expect([isAway, isQuiet]).toEqual([true, false]);
      expect(said.after).toBe('von Popsicle');
      expect(placeIn(view, 'weight').isAway).toBeFalse();
    });

    it('stays once the shot is over, if it has come of that and not from the scale', () => {
      const { large, small } = plateOf({
        devices: SANREMO,
        later: { scale: false },
        state: { phase: 'done', shot: shotOf() },
        result: 36.4,
      });
      const away = [...large, ...small]
        .filter(({ isAway }) => isAway)
        .map(({ value }) => value);
      expect(away).toEqual(['flow']);
    });

    it('is quiet as long as it says nothing of this moment', () => {
      const quiet = (brew: Partial<Brew>) => {
        const view = plateOf({ devices: SANREMO, ...brew });
        return [...view.large, ...view.small]
          .filter(({ isQuiet }) => isQuiet)
          .map(({ value }) => value);
      };
      const weighed: ReadingPlace['value'][] = ['weight', 'flow', 'ratio'];
      expect(quiet({})).toEqual([]);
      expect(quiet({ state: IGNORED })).toEqual(weighed);
      expect(quiet({ later: { scale: false } })).toEqual(weighed);
      expect(quiet({ state: { phase: 'before' } })).toEqual(['time']);
      expect(quiet({ state: { phase: 'waiting', for: 'scale' } })).toEqual([
        'time',
      ]);
      const state: BrewState = { phase: 'done', shot: shotOf() };
      expect(quiet({ state, result: 36.4 })).toEqual([]);
    });
  });

  describe('the ratio', () => {
    it('stands with the one that the target leads to, and says it', () => {
      const view = plateOf({ devices: SANREMO, target: AT_36 });
      const { name, said } = placeIn(view, 'ratio');
      expect(plain(name)).toBe('von 1 : 2');
      expect([said.before, said.after]).toEqual(['Verhältnis', 'Ziel 1 zu 2']);
      const english = placeIn(
        plateOf({ devices: SANREMO, target: AT_36 }, en),
        'ratio',
      );
      expect(plain(english.name)).toBe('of 1 : 2');
      expect(english.said.after).toBe('target 1 to 2');
    });

    it('has its name where there is no target, or no dose yet', () => {
      expect(placeIn(plateOf({ devices: SANREMO }), 'ratio').name).toBe(
        'Verhältnis',
      );
      const empty = plateOf({ devices: SANREMO, target: AT_36, dose: 0 });
      expect(placeIn(empty, 'ratio').name).toBe('Verhältnis');
    });
  });

  describe('the pressure', () => {
    const offers: readonly BrewAction[] = ['start', 'zeroPressure'];
    const before: BrewState = { phase: 'before' };

    it('is a key to zero before the start, large or small', () => {
      for (const scale of [true, false]) {
        const devices = { scale, pressureSensor: true };
        const view = plateOf({ devices, state: before, offers });
        const { tap, said } = placeIn(view, 'pressure');
        expect(tap).withContext(`scale ${scale}`).toBe('zeroPressure');
        expect(said.after).toBe(de.A11Y.ZERO_PRESSURE);
      }
    });

    it('is none in the shot, nor where the sensor cannot be set to zero', () => {
      const devices = { scale: true, pressureSensor: true };
      const tapOf = (brew: Partial<Brew>) =>
        placeIn(plateOf({ devices, ...brew }), 'pressure').tap;
      expect(tapOf({ offers })).toBeUndefined();
      expect(tapOf({ state: before, offers: ['start'] })).toBeUndefined();
    });
  });

  describe('below the weight', () => {
    it('stands what it leads to, with a decimal in the barista mode alone', () => {
      const target = (brew: Brew, texts?: object) => {
        const { text, said } = plateOf(brew, texts).way.target;
        return [plain(text), said];
      };
      const espresso: Brew = { devices: SANREMO, target: AT_36 };
      expect(target(espresso)).toEqual(['von 36 g', 'Ziel 36 Gramm']);
      expect(target(espresso, en)).toEqual(['of 36 g', 'target 36 grams']);
      const barista = { ...SANREMO, barista: true };
      expect(target({ devices: barista, target: AT_36 })).toEqual([
        'von 36,0 g',
        'Ziel 36,0 Gramm',
      ]);
      expect(plateOf({ devices: SANREMO }).way.target).toBeUndefined();
    });

    it('stands nothing where nobody weighs', () => {
      const devices = { ...SANREMO, scale: false };
      expect(plateOf({ devices }).way).toBeUndefined();
    });

    it('is a key that leaves the scale out, if the settings want it', () => {
      const offers = ['ignoreWeight'] as const;
      const keyOf = (brew: Partial<Brew>) =>
        plateOf({ devices: SANREMO, ...brew }).way.key;
      expect(keyOf({ offers })).toBeUndefined();
      expect(keyOf({ offers, canIgnore: true })).toEqual({
        action: 'ignoreWeight',
        text: 'ignorieren',
        said: 'Gewicht der Waage ignorieren',
        icon: 'beanconqueror-nodo-kitchen-scale-pause',
      });
      expect(keyOf({ offers: [], canIgnore: true })).toBeUndefined();
    });

    it('has the way back as long as it is ignored, whatever the settings say', () => {
      const { isIgnored, target, key, bar } = plateOf({
        devices: SANREMO,
        target: AT_36,
        state: IGNORED,
        offers: ['countWeight'],
      }).way;
      expect([isIgnored, bar]).toEqual([true, 'fills']);
      expect(target).toEqual({ text: 'ignoriert', said: 'Gewicht ignoriert' });
      expect(key).toEqual({
        action: 'countWeight',
        text: 'wieder übernehmen',
        said: 'Gewicht der Waage wieder übernehmen',
        icon: 'beanconqueror-nodo-kitchen-scale-play',
      });
    });

    it('is a key whose spoken name has the words that are seen on it', () => {
      for (const texts of [de, en]) {
        for (const offer of ['ignoreWeight', 'countWeight'] as const) {
          const { key } = plateOf(
            { devices: SANREMO, offers: [offer], canIgnore: true },
            texts,
          ).way;
          expect(key.said.toLowerCase()).toContain(key.text);
        }
      }
    });
  });

  describe('what is wrong', () => {
    const warnings = [NO_SCALE, NO_SENSOR];

    it('stands over the bar for a scale that is gone, else below the values', () => {
      const gone: Brew = {
        devices: { ...SANREMO, pressureSensor: true },
        later: { scale: false },
        warnings,
      };
      const view = plateOf(gone);
      expect(view.way.lost).toBe(NO_SCALE);
      expect(view.warnings).toEqual([NO_SENSOR]);
    });

    it('leaves the way below it as that was', () => {
      const wayOf = (brew: Partial<Brew>) => ({
        ...plateOf({ devices: SANREMO, warnings: [NO_SCALE], ...brew }).way,
        lost: undefined,
      });
      for (const target of [AT_36, undefined]) {
        expect(wayOf({ target, later: { scale: false } })).toEqual(
          wayOf({ target }),
        );
      }
    });

    it('stands below the values where the brew has begun without a scale', () => {
      const devices = { ...SANREMO, scale: false };
      expect(plateOf({ devices, warnings }).warnings).toEqual(warnings);
    });
  });

  describe('while the brew waits', () => {
    const waits = (state: BrewState, startsAt = 0.1, texts?: object) =>
      plateOf({ devices: SANREMO, state, startsAt }, texts).waits;

    it('says for what, with the weight at which the settings start it', () => {
      const scale: BrewState = { phase: 'waiting', for: 'scale' };
      expect(waits(scale)).toEqual({
        text: 'Wartet auf 0,1\u00a0g',
        more: 'Mit dem ersten Gewicht startet die Uhr.',
      });
      expect(waits(scale, 0.5, en).text).toBe('Waiting for 0.5\u00a0g');
      expect(waits({ phase: 'waiting', for: 'machine' }).text).toBe(
        'Wartet auf die Maschine',
      );
    });

    it('says nothing at any other time', () => {
      expect(waits(RUNNING)).toBeUndefined();
      expect(waits({ phase: 'before' })).toBeUndefined();
    });
  });
});
