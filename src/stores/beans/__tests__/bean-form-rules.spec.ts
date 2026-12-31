import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import {
  aloneInFrozenGroup,
  frozenFieldsOnEdit,
  hasBeanName,
  hasSortInformation,
  lastVarietyPart,
  leftAloneInFrozenGroup,
  needsFrozenId,
  newFrozenId,
  parseBagGrams,
  varietyParts,
} from '../bean-form-rules';

describe('bean form rules', () => {
  describe('hasBeanName', () => {
    const cases: [string | undefined | null, boolean][] = [
      ['Kenya AA', true],
      [' x ', true],
      ['', false],
      ['   ', false],
      [undefined, false],
      [null, false],
    ];
    for (const [name, expected] of cases) {
      it(`is ${expected} for ${JSON.stringify(name)}`, () => {
        expect(hasBeanName({ name })).toBe(expected);
      });
    }
  });

  describe('needsFrozenId', () => {
    const cases: [string, string, boolean][] = [
      ['2026-11-01', '', true],
      ['2026-11-01', 'abc123', false],
      ['', '', false],
      [undefined, '', false],
    ];
    for (const [frozenDate, frozenId, expected] of cases) {
      it(`is ${expected} for frozen date ${JSON.stringify(frozenDate)} and id ${JSON.stringify(frozenId)}`, () => {
        expect(needsFrozenId({ frozenDate, frozenId })).toBe(expected);
      });
    }
  });

  describe('aloneInFrozenGroup', () => {
    const bean = (uuid: string, frozenGroupId: string) => ({
      frozenGroupId,
      config: { uuid } as IBean['config'],
    });
    const leaving = bean('a', 'g');

    const cases: [string, ReturnType<typeof bean>[], string | undefined][] = [
      ['one bean left', [leaving, bean('b', 'g'), bean('c', 'h')], 'b'],
      ['two beans left', [leaving, bean('b', 'g'), bean('c', 'g')], undefined],
      ['no bean left', [leaving, bean('c', 'h')], undefined],
      [
        'the leaving bean still in the list with the group',
        [bean('a', 'g')],
        undefined,
      ],
    ];
    for (const [name, beans, expected] of cases) {
      it(`gives ${expected ?? 'nothing'} with ${name}`, () => {
        expect(aloneInFrozenGroup(beans, 'g', 'a')?.config.uuid).toBe(expected);
      });
    }
  });

  describe('newFrozenId', () => {
    it('takes six characters of the random number in base 20', () => {
      expect(newFrozenId(() => 0.5)).toBe('a');
      expect(newFrozenId(() => 0.123456789)).toBe(
        (0.123456789).toString(20).substring(2, 8),
      );
      expect(newFrozenId().length).toBeLessThanOrEqual(6);
    });
  });

  describe('frozenFieldsOnEdit', () => {
    const ZIP = BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK;
    const UNKNOWN = BEAN_FREEZING_STORAGE_ENUM.UNKNOWN;
    const fields = (
      frozenDate: string,
      unfrozenDate: string,
      frozenId: string,
    ) => ({
      frozenDate,
      unfrozenDate,
      frozenId,
      frozenGroupId: 'g',
      frozenStorageType: ZIP,
    });

    const cases: [string, ReturnType<typeof fields>, string[]][] = [
      ['no freeze dates', fields('', '', 'id'), ['', '', UNKNOWN]],
      ['a frozen date and an id', fields('d', '', 'id'), ['id', 'g', ZIP]],
      ['a frozen date without an id', fields('d', '', ''), ['new', 'g', ZIP]],
      ['only an unfrozen date', fields('', 'd', ''), ['', 'g', ZIP]],
    ];
    for (const [name, bean, expected] of cases) {
      it(`keeps ${JSON.stringify(expected)} with ${name}`, () => {
        const result = frozenFieldsOnEdit(
          bean,
          fields('d', '', 'id'),
          [{ frozenGroupId: 'g' }],
          () => 'new',
        );
        expect([
          result.frozenId,
          result.frozenGroupId,
          result.frozenStorageType,
        ]).toEqual(expected);
      });
    }

    const opened: [string, string, string, string][] = [
      // name, group stored, group of the other bean, expected
      ['keeps the group while a portion is in it', 'g', 'g', 'g'],
      ['clears a group no other bean is in', 'g', 'h', ''],
      ['has no group without one', '', '', ''],
      ['has no group stored as null', null, null, ''],
    ];
    for (const [name, frozenGroupId, other, expected] of opened) {
      it(`of an opened bag, never frozen itself, ${name}`, () => {
        const bag = { ...fields('', '', ''), frozenGroupId };

        expect(
          frozenFieldsOnEdit(bag, bag, [{ frozenGroupId: other }], () => 'new')
            .frozenGroupId,
        ).toBe(expected);
      });
    }
  });

  describe('leftAloneInFrozenGroup', () => {
    const bean = (uuid: string, frozenGroupId: string) => ({
      frozenGroupId,
      config: { uuid } as IBean['config'],
    });
    const stored = [bean('a', 'g'), bean('b', 'g'), bean('c', 'h')];

    const cases: [string, ReturnType<typeof bean>, string | undefined][] = [
      ['leaves its group', bean('a', ''), 'b'],
      ['stays in its group', bean('a', 'g'), undefined],
      ['was in no group', bean('c', ''), undefined],
      ['is not stored', bean('x', ''), undefined],
    ];
    for (const [name, edited, expected] of cases) {
      it(`gives ${expected ?? 'nothing'} when the bean ${name}`, () => {
        expect(leftAloneInFrozenGroup(edited, stored)?.config.uuid).toBe(
          expected,
        );
      });
    }

    it('gives nothing when two beans stay in the group', () => {
      expect(
        leftAloneInFrozenGroup(bean('a', ''), [...stored, bean('d', 'g')]),
      ).toBeUndefined();
    });
  });

  describe('hasSortInformation', () => {
    const cases: [Partial<IBeanInformation>, boolean][] = [
      [{}, false],
      [{ country: '', region: '', percentage: 0, fob_price: 0 }, false],
      [{ country: 'Kenya' }, true],
      [{ region: 'Nyeri' }, true],
      [{ farm: 'Gatomboya' }, true],
      [{ farmer: 'Coop' }, true],
      [{ elevation: '1800' }, true],
      [{ harvest_time: '2026' }, true],
      [{ variety: 'SL28' }, true],
      [{ processing: 'washed' }, true],
      [{ certification: 'organic' }, true],
      [{ percentage: 50 }, true],
      [{ purchasing_price: 12 }, true],
      [{ fob_price: 4 }, true],
      [{ percentage: -1 }, false],
    ];
    for (const [sort, expected] of cases) {
      it(`is ${expected} for ${JSON.stringify(sort)}`, () => {
        expect(hasSortInformation(sort)).toBe(expected);
      });
    }
  });

  describe('varietyParts and lastVarietyPart', () => {
    const cases: [string, string[], string, string][] = [
      // text, parts, kept, last
      [
        'Bourbon, Typica; Geisha',
        ['Bourbon', 'Typica', 'Geisha'],
        'Bourbon, Typica; ',
        'Geisha',
      ],
      ['SL28,Ru', ['SL28', 'Ru'], 'SL28,', 'Ru'],
      // The space after a comma is typed into the next value.
      ['SL28, ', ['SL28'], 'SL28,', ' '],
      // A semicolon without a space is part of a value, for both.
      ['A;B', ['A;B'], '', 'A;B'],
      ['Gesha', ['Gesha'], '', 'Gesha'],
    ];
    for (const [text, parts, kept, last] of cases) {
      it(`cuts "${text}" the same way`, () => {
        expect(varietyParts(text)).toEqual(parts);
        expect(lastVarietyPart(text)).toEqual({ kept, last });
      });
    }
  });

  describe('parseBagGrams', () => {
    const cases: [string | number | null | undefined, number][] = [
      ['2,5', 2.5],
      ['2.5', 2.5],
      [' 12,25 ', 12.25],
      [5, 5],
      ['abc', 0],
      ['0', 0],
      ['-3', 0],
      ['', 0],
      [undefined, 0],
      [null, 0],
      [NaN, 0],
      [Infinity, 0],
    ];
    it('reads what is neither text nor number as 0', () => {
      expect(parseBagGrams({ grams: 5 })).toBe(0);
    });
    for (const [value, expected] of cases) {
      it(`reads ${String(value)} as ${expected}`, () => {
        expect(parseBagGrams(value)).toBe(expected);
      });
    }
  });
});
