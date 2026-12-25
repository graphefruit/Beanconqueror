import de from '../../../../../assets/i18n/de.json';
import en from '../../../../../assets/i18n/en.json';
import {
  cellsNamedBy,
  type ReadingCell,
} from '../../../../../stores/brews/device-line-rules';
import { fileTranslator } from '../../../../../test-utils/translator';
import { devicePlaces } from '../device-places';
import { figureWidth } from '../figure-width';

const SCALE: ReadingCell = {
  value: 'weight',
  device: 'scale',
  name: 'Bookoo Themis',
  state: 'verbunden',
  longest: '250,0',
  away: false,
};
const SENSOR: ReadingCell = {
  value: 'pressure',
  device: 'pressureSensor',
  name: 'Popsicle',
  state: 'verbunden',
  longest: '10,0',
  away: false,
};
const SAME_SENSOR: ReadingCell = {
  ...SENSOR,
  value: 'temperature',
  device: 'thermometer',
};

const placesOf = (
  cells: readonly ReadingCell[],
  { isWarned = false, texts = de }: { isWarned?: boolean; texts?: object } = {},
) =>
  devicePlaces(
    cells,
    { names: cellsNamedBy(cells), isWarned },
    fileTranslator(texts),
  );

describe('devicePlaces', () => {
  it('name the devices while each has one value, and the values from three on', () => {
    const names = (cells: readonly ReadingCell[]) =>
      placesOf(cells).map(({ name }) => name);
    expect(names([SCALE, SENSOR])).toEqual(['Bookoo Themis', 'Popsicle']);
    expect(names([SENSOR, SAME_SENSOR])).toEqual(['Druck', 'Temperatur']);
    expect(names([SCALE, SENSOR, SAME_SENSOR])).toEqual([
      'Gewicht',
      'Druck',
      'Temperatur',
    ]);
  });

  it('are water and coffee where the scale weighs both', () => {
    const second: ReadingCell = { ...SCALE, value: 'secondWeight' };
    const places = placesOf([SCALE, second]);
    expect(places.map(({ name, said }) => [name, said.before])).toEqual([
      ['Wasser', 'Wasser'],
      ['Kaffee', 'Kaffee'],
    ]);
  });

  it('are said with their unit, the device and how that stands', () => {
    const [weight] = placesOf([SCALE]);
    expect(weight.said).toEqual({
      before: 'Gewicht',
      unit: 'Gramm',
      after: 'Bookoo Themis, verbunden',
    });
    const [english] = placesOf([{ ...SCALE, state: 'connected' }], {
      texts: en,
    });
    expect(english.said).toEqual({
      before: 'Weight',
      unit: 'grams',
      after: 'Bookoo Themis, connected',
    });
  });

  it('have no number of a device that is gone, and say so', () => {
    const [, gone] = placesOf([
      SCALE,
      { ...SENSOR, state: 'nicht verbunden', away: true },
    ]);
    expect(gone.isAway).toBeTrue();
    expect(gone.said.after).toBe('Popsicle, nicht verbunden');
  });

  it('are as wide as the longest number that comes there', () => {
    expect(placesOf([SCALE, SENSOR]).map(({ width }) => width)).toEqual(
      ['250,0', '10,0'].map((text) => figureWidth({ text })),
    );
  });

  it('tell how the device stands where there is but one, unless a warning does', () => {
    expect(placesOf([SCALE])[0].state).toBe('verbunden');
    expect(placesOf([SCALE], { isWarned: true })[0].state).toBeUndefined();
    expect(placesOf([SCALE, SENSOR])[0].state).toBeUndefined();
  });

  it('say behind the name that the weight is ignored', () => {
    const ignored = {
      ...SCALE,
      note: 'ignoriert',
      state: 'Gewicht ignoriert',
    };
    const [weight] = placesOf([ignored, SENSOR]);
    expect(weight.name).toEqual(['Bookoo Themis ', { strong: 'ignoriert' }]);
    const [alone] = placesOf([ignored]);
    expect([alone.name, alone.state]).toEqual([
      'Bookoo Themis',
      'Gewicht ignoriert',
    ]);
  });

  it('are all keys that lead to the devices', () => {
    const places = placesOf([SCALE, SENSOR]);
    expect(places.map(({ tap }) => tap)).toEqual(['devices', 'devices']);
    expect(places.map(({ unit }) => unit)).toEqual(['g', 'bar']);
  });
});
