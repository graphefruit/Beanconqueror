import de from '../../../assets/i18n/de.json';
import { BeanManageParameter } from '../../../classes/parameter/beanManageParameter';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import {
  BEAN_CARD_KEYS,
  BEAN_VARIETY_FIELDS,
  BeanFieldKey,
} from '../bean-field-rows-rules';
import {
  beanFieldCount,
  beanFieldHint,
  BeanFieldPlace,
  beanFieldRow,
  BeanFieldSection,
  beanFieldSections,
  beanFieldsFound,
} from '../bean-field-section-rules';
import { beanFormLayout } from '../bean-form-layout-rules';

function set(
  on: readonly BeanFieldKey[],
  off: readonly BeanFieldKey[] = [],
  from: IBeanParameter = new BeanManageParameter(),
): IBeanParameter {
  return {
    ...from,
    ...Object.fromEntries(on.map((key) => [key, true])),
    ...Object.fromEntries(off.map((key) => [key, false])),
  };
}
const ALL_KEYS = Object.keys(new BeanManageParameter()) as BeanFieldKey[];
const nothing = () => set([], ALL_KEYS);
const keys = (sections: readonly BeanFieldSection[], place: BeanFieldPlace) =>
  sections.find((each) => each.place === place)?.rows.map(({ key }) => key);

describe('the fields of a bean in the sections of its form', () => {
  it('stand in the sections and the order of the bean form', () => {
    const all = set(ALL_KEYS);
    const variety: readonly string[] = BEAN_VARIETY_FIELDS.map(([key]) => key);
    const shown = beanFieldSections(all).map(({ place, rows }) => [
      place,
      rows
        .map(({ key }) => key)
        // The form keeps the photos beside the name and the values in the variety.
        .filter((key) => key !== 'attachments' && !variety.includes(key)),
    ]);

    expect<unknown>(shown).toEqual(
      Object.entries(beanFormLayout(all, {}).sections),
    );
  });

  it('wait at the end in the order of the form while they are off, as its "More fields" do', () => {
    const off = beanFieldSections(nothing());
    expect(off.map(({ place }) => place)).toEqual(['bean', 'more']);
    expect(keys(off, 'bean')).toEqual([
      'name',
      'roaster',
      'roastingDate',
      'weight',
      'attachments',
    ]);

    const inForm = new Set<string>(
      beanFormLayout(nothing(), {}).more.flatMap(({ fields }) =>
        fields.map(({ key }) => key),
      ),
    );
    expect(new Set<string>(keys(off, 'more'))).toEqual(inForm);
    expect(off.at(-1)?.count).toBe(inForm.size);
  });

  it('are 24 in the form and 10 in "More fields" as delivered', () => {
    const delivered = new BeanManageParameter();
    expect(beanFieldCount(delivered)).toBe(24);
    expect(
      beanFieldSections(delivered).map(({ place, count }) => [place, count]),
    ).toEqual([
      ['bean', 6],
      ['roast', 4],
      ['origin', 11],
      ['tasting', 3],
      ['more', 10],
    ]);
  });

  it('are 14 without the variety, whose twelve values are not there then', () => {
    const without = set([], ['bean_information']);
    expect(beanFieldCount(without)).toBe(14);
    const shown = beanFieldSections(without);
    expect(keys(shown, 'origin')).toEqual(['beanMix']);
    expect(keys(shown, 'more')).toContain('bean_information');
    expect(keys(shown, 'more')).not.toContain('certification');
  });

  it('count the photos and what a bean needs, also where they are stored off', () => {
    expect(beanFieldCount(nothing())).toBe(5);
    expect(beanFieldRow(nothing(), 'attachments')).toEqual({
      key: 'attachments',
      label: 'BREW_DATA_ATTACHMENTS',
      on: true,
      fixed: 'FIELDS_BEAN_PHOTO',
    });
    expect(beanFieldRow(nothing(), 'weight').fixed).toBe(
      'PREPARATION_FIELDS_ALWAYS',
    );
    expect(beanFieldRow(nothing(), 'cost').fixed).toBeUndefined();
  });

  it('read missing and old values as off', () => {
    const old = {
      cost: 'true',
      url: null,
      bean_information: undefined,
    } as unknown as IBeanParameter;
    expect(beanFieldCount(old)).toBe(5);
    expect(keys(beanFieldSections(old), 'more')).toContain('cost');
  });

  it('stay where they were switched, and count where they are now', () => {
    const kept = new Map<BeanFieldKey, BeanFieldPlace>([
      ['cost', 'bean'],
      ['buyDate', 'more'],
    ]);
    const sections = beanFieldSections(set(['buyDate'], ['cost']), kept);
    expect(keys(sections, 'bean')).toContain('cost');
    expect(keys(sections, 'bean')).not.toContain('buyDate');
    expect(keys(sections, 'more')?.[0]).toBe('buyDate');
    expect(sections[0].count).toBe(5);
    expect(sections.at(-1)?.count).toBe(9);

    const anew = beanFieldSections(set(['buyDate'], ['cost']));
    expect(keys(anew, 'bean')).toContain('buyDate');
    expect(keys(anew, 'more')).toContain('cost');
  });

  it('are found by a word of their name that starts with the search, ignoring case and accents', () => {
    const names: Readonly<Record<string, string>> = {
      BEAN_DATA_COST: 'Preis',
      BEAN_DATA_DECAFFEINATED: 'Entkoffeiniert',
      BEAN_DATA_AROMATICS: 'Röstaromen',
    };
    const all = beanFieldSections(nothing());
    const found = (query: string) =>
      beanFieldsFound(all, query, (label) => names[label] ?? label).flatMap(
        ({ rows }) => rows.map(({ key }) => key),
      );
    expect(found('pre')).toEqual(['cost']);
    expect(found('roest')).toEqual(['aromatics']);
    // Only the start of a word, not its middle.
    expect(found('koff')).toEqual([]);
    expect(beanFieldsFound(all, '  ', (label) => label)).toBe(all);
  });

  it('count what was found, and leave out a section without a hit', () => {
    const german = de as unknown as Readonly<Record<string, string>>;
    const found = beanFieldsFound(
      beanFieldSections(new BeanManageParameter()),
      'a',
      (label) => german[label],
    );
    expect(found.map(({ place, count }) => [place, count])).toEqual([
      ['bean', 1],
      ['origin', 3],
      ['more', 2],
    ]);
  });

  it('each have a name, and a hint that is translated where it says more', () => {
    const german = de as unknown as Readonly<Record<string, string>>;
    for (const { rows } of beanFieldSections(set(ALL_KEYS))) {
      for (const { key, label } of rows) {
        const hint = beanFieldHint(key);
        expect(german[label]).withContext(key).toBeTruthy();
        if (hint) {
          expect(german[hint]).withContext(key).toBeTruthy();
          expect(german[hint]).withContext(key).not.toBe(german[label]);
        }
      }
    }
    expect(beanFieldHint('note')).toBeUndefined();
  });

  it('offer no switch for the own aromas, a value of the card only', () => {
    const all = beanFieldSections(set(ALL_KEYS)).flatMap(({ rows }) => rows);
    expect(all.map(({ key }) => key as string)).not.toContain('cupped_flavor');
    expect(BEAN_CARD_KEYS).toContain('cupped_flavor');
  });
});
