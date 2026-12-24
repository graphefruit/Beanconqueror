import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../test-utils/fake-clock';
import { MadeUpReadings } from '../made-up-readings';

/** What a brew records of them is in the specs of whole brews. */
describe('The readings that a browser makes up', () => {
  let made: { readonly what: string; readonly value: number }[];
  let readings: MadeUpReadings;

  beforeEach(() => {
    installFakeClock();
    made = [];
    const note =
      (what: string) =>
      ({ actual }: { readonly actual?: number }) =>
        made.push({ what, value: actual });
    readings = new MadeUpReadings({
      pressure: note('pressure'),
      temperature: note('temperature'),
      weight: note('weight'),
    });
    readings.start();
  });

  afterEach(() => {
    readings.stop();
    uninstallFakeClock();
  });

  const valuesOf = (wanted: string) =>
    made.filter(({ what }) => what === wanted).map(({ value }) => value);

  it('come ten times a second, one of each at once', async () => {
    await advance(99);
    expect(made).toEqual([]);

    await advance(1);
    expect(made.map(({ what }) => what)).toEqual([
      'pressure',
      'temperature',
      'weight',
    ]);

    await advance(900);
    expect(made.length).toBe(30);
  });

  it('are a weight that rises by up to two grams each time', async () => {
    await advance(20_000);

    const rises = valuesOf('weight').map(
      (grams, i, all) => grams - (all[i - 1] ?? 0),
    );
    expect(rises.length).toBe(200);
    expect(Math.min(...rises)).toBeGreaterThan(0.09);
    expect(Math.max(...rises)).toBeLessThan(2.01);
  });

  for (const [what, most] of [
    ['pressure', 16],
    ['temperature', 90],
  ] as const) {
    it(`are a ${what} that wanders between 0 and ${most}`, async () => {
      await advance(60_000);

      const values = valuesOf(what);
      const steps = values.slice(1).map((value, i) => value - values[i]);
      expect(Math.max(...steps.map(Math.abs))).toBeLessThan(0.31);
      expect(new Set(values).size).toBeGreaterThan(100);
      expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...values)).toBeLessThanOrEqual(most);
    });
  }

  it('end with the brew, and begin with the next one at 0 g', async () => {
    await advance(5000);
    readings.stop();
    made = [];
    await advance(5000);
    expect(made).toEqual([]);

    readings.start();
    await advance(100);
    expect(valuesOf('weight')[0]).toBeLessThan(2.01);
  });

  it('come once also where nobody has ended those of the brew before', async () => {
    readings.start();
    await advance(1000);

    expect(made.length).toBe(30);
  });
});
