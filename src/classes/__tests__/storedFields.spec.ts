import { Bean } from '../bean/bean';
import { Brew } from '../brew/brew';
import { GreenBean } from '../green-bean/green-bean';
import { Mill } from '../mill/mill';
import { Preparation } from '../preparation/preparation';
import { RoastingMachine } from '../roasting-machine/roasting-machine';
import { storedFields, storedTexts, storedYesNo } from '../storedFields';
import { Water } from '../water/water';

describe('storedFields', () => {
  it('keeps the list of the model where null or nothing is stored, and any stored list', () => {
    const model = { photos: [] as string[], other: undefined as unknown };
    const stored = { photos: null as string[] | null, other: null as unknown };

    expect(storedFields(model, stored)).toEqual({ other: null });
    expect(storedFields(model, { photos: undefined })).toEqual({});
    expect(storedFields(model, { photos: ['a'] })).toEqual({ photos: ['a'] });
    // Only read so: what is stored stays as it is.
    expect(stored.photos).toBeNull();
  });

  const models: [string, () => { attachments: string[] }][] = [
    ['bean', () => new Bean()],
    ['brew', () => new Brew()],
    ['green bean', () => new GreenBean()],
    ['grinder', () => new Mill()],
    ['preparation method', () => new Preparation()],
    ['roasting machine', () => new RoastingMachine()],
    ['water', () => new Water()],
  ];
  for (const [name, create] of models) {
    it(`reads a ${name} stored without a photo list, or with null, as one without photos`, () => {
      for (const stored of [{ attachments: null }, {}]) {
        const model = create() as ReturnType<typeof create> & {
          initializeByObject(entry: object): void;
          hasPhotos?(): boolean;
        };
        model.initializeByObject(stored);

        expect(model.attachments).toEqual([]);
        expect(model.hasPhotos?.() ?? false).toBeFalse();
      }
    });
  }
});

describe('storedTexts', () => {
  it('keeps the texts of a list and reads all else as none', () => {
    const list = ['a', 5, null, 'b', { a: 1 }];

    expect(storedTexts(list)).toEqual(['a', 'b']);
    for (const value of [undefined, null, 'a', 5, { 0: 'a' }]) {
      expect(storedTexts(value)).toEqual([]);
    }
  });
});

describe('storedYesNo', () => {
  const cases: [string, unknown, boolean | undefined][] = [
    ['yes', true, true],
    ['no', false, false],
    ['1', 1, true],
    ['0', 0, false],
    ['a missing value', undefined, false],
    ['null', null, false],
    ['empty text', ' ', false],
    ['English texts', 'Yes', true],
    ['English texts for no', 'no', false],
    ['the German texts', 'ja', true],
    ['the German texts for no', 'Nein', false],
    ['a cross, as a column is ticked by hand', 'x', true],
    ['a large cross with spaces', ' X ', true],
    ['what Excel shows for yes', 'TRUE', true],
    ['what Excel shows for no', 'false', false],
    ['what a German Excel shows for yes', 'WAHR', true],
    ['what a German Excel shows for no, with spaces', ' FALSCH ', false],
    ['another number', 2, undefined],
    ['another text', 'maybe', undefined],
    ['a name of the object prototype', 'constructor', undefined],
    ['an object', {}, undefined],
  ];

  for (const [name, value, expected] of cases) {
    it(`reads ${name}`, () => {
      expect(storedYesNo(value)).toBe(expected);
    });
  }
});
