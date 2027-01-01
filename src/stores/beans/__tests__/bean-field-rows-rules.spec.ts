import { BeanListViewParameter } from '../../../classes/parameter/beanListViewParameter';
import { BeanManageParameter } from '../../../classes/parameter/beanManageParameter';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import {
  cardGroups,
  cardLevelSections,
  moveCardValue,
  setCardLevel,
  standardFill,
} from '../../core/card-level-rules';
import {
  BEAN_CARD_KEYS,
  beanCardPatch,
  beanCardSource,
  beanFieldInForm,
  beanFieldPatch,
  beanFieldRows,
  beanFieldsMatching,
  beanFormFields,
} from '../bean-field-rows-rules';

function set(on: readonly (keyof IBeanParameter)[]): IBeanParameter {
  const all = new BeanManageParameter();
  for (const key of Object.keys(all) as (keyof IBeanParameter)[]) {
    all[key] = on.includes(key);
  }
  return all;
}

describe('bean field rows', () => {
  it('offers no form switch for the own aromas, a value of the card only', () => {
    const keys = [
      ...beanFieldRows(new BeanManageParameter()).on,
      ...beanFieldRows(new BeanManageParameter()).off,
    ].map((row) => row.key);
    expect(keys).not.toContain('cupped_flavor');
    expect(BEAN_CARD_KEYS).toContain('cupped_flavor');
  });

  describe('of the form', () => {
    it('keep what a bean needs in its form, said as always', () => {
      const rows = beanFieldRows(set([]));
      expect(rows.on.map((row) => row.key)).toEqual([
        'name',
        'roaster',
        'roastingDate',
        'weight',
      ]);
      expect(rows.on.every((row) => row.always && row.on)).toBeTrue();
      expect(rows.count).toBe(4);
    });

    it('show what a bean needs in its form also where an older version stored it off', () => {
      const fields = beanFormFields(set(['cost']));
      expect(fields.roaster).toBeTrue();
      expect(fields.name && fields.roastingDate && fields.weight).toBeTrue();
      expect(fields.cost).toBeTrue();
      expect(fields.url).toBeFalse();
    });

    it('find the fields with a word starting with the search, ignoring case and accents', () => {
      const rows = beanFieldRows(set([])).off;
      const names: Readonly<Record<string, string>> = {
        BEAN_DATA_COST: 'Preis',
        BEAN_DATA_DECAFFEINATED: 'Entkoffeiniert',
        BEAN_DATA_AROMATICS: 'Röstaromen',
      };
      const found = (query: string) =>
        beanFieldsMatching(rows, query, (label) => names[label] ?? label).map(
          (row) => row.key,
        );
      expect(found('pre')).toEqual(['cost']);
      expect(found('roest')).toEqual(['aromatics']);
      // Only the start of a word, not its middle.
      expect(found('koff')).toEqual([]);
      expect(found('  ').length).toBe(rows.length);
    });

    it('list the fields off in the order of the form, each with its hint', () => {
      const rows = beanFieldRows(set([]));
      expect(rows.off[0]).toEqual({
        key: 'buyDate',
        label: 'BEAN_DATA_BUY_DATE',
        hint: 'BEAN_DATA_BUY_DATE_TOOLTIP',
        on: false,
        always: false,
      });
      expect(rows.off.map((row) => row.key)).toContain('co2e_kg');
      expect(rows.off.at(-1)?.key).toBe('bean_information');
    });

    it('offer the fields of the variety only while it is in the form', () => {
      const without = beanFieldRows(set([]));
      expect(without.off.map((row) => row.key)).not.toContain('country');
      const withVariety = beanFieldRows(set(['bean_information', 'country']));
      expect(withVariety.on.map((row) => row.key)).toContain('country');
      expect(withVariety.off.map((row) => row.key)).toContain('region');
      expect(withVariety.count).toBe(6);
    });

    it('count the fields of the form as its rows show them', () => {
      expect(beanFieldRows(set(['cost'])).count).toBe(5);
      // The fields of the variety count only with it.
      expect(beanFieldRows(set(['country'])).count).toBe(4);
    });
  });

  describe('of the card', () => {
    it('leave out what the card always shows or never shows', () => {
      const keys: string[] = [...BEAN_CARD_KEYS];
      for (const key of [
        'name',
        'attachments',
        'decaffeinated',
        'note',
        'bean_information',
        'co2e_kg',
      ]) {
        expect(keys).not.toContain(key);
      }
    });

    it('count what standard holds of its own, also a stored choice of more than it has room for', () => {
      const fill = (bean_visible_list_view_parameters: IBeanParameter) =>
        standardFill(beanCardSource({ bean_visible_list_view_parameters }));

      // The rest and the age are in compact as delivered, name and note are no values.
      expect(
        fill(set(['weight', 'roastingDate', 'rating', 'name', 'note'])),
      ).toEqual({ count: 1, max: 6 });
      expect(fill(new BeanListViewParameter())).toEqual({ count: 7, max: 6 });
    });
  });

  describe('patch', () => {
    it('only the switched field of its setting', () => {
      expect(
        beanFieldPatch('bean_manage_parameters', 'cost', false, set([])),
      ).toEqual({ bean_manage_parameters: { cost: false } });
    });

    it('a value of the variety on the card with the variety, which the details need', () => {
      expect(
        beanFieldPatch(
          'bean_visible_list_view_parameters',
          'region',
          true,
          set([]),
        ),
      ).toEqual({
        bean_visible_list_view_parameters: {
          region: true,
          bean_information: true,
        },
      });
      expect(
        beanFieldPatch(
          'bean_visible_list_view_parameters',
          'region',
          true,
          set(['bean_information']),
        ),
      ).toEqual({ bean_visible_list_view_parameters: { region: true } });
      expect(
        beanFieldPatch(
          'bean_visible_list_view_parameters',
          'rating',
          true,
          set([]),
        ),
      ).toEqual({ bean_visible_list_view_parameters: { rating: true } });
    });

    it('the variety off with the last of its values on the card', () => {
      expect(
        beanFieldPatch(
          'bean_visible_list_view_parameters',
          'region',
          false,
          set(['region', 'bean_information']),
        ),
      ).toEqual({
        bean_visible_list_view_parameters: {
          region: false,
          bean_information: false,
        },
      });
      expect(
        beanFieldPatch(
          'bean_visible_list_view_parameters',
          'region',
          false,
          set(['region', 'farm', 'bean_information']),
        ),
      ).toEqual({ bean_visible_list_view_parameters: { region: false } });
      expect(
        beanFieldPatch('bean_manage_parameters', 'region', false, set([])),
      ).toEqual({ bean_manage_parameters: { region: false } });
    });
  });

  describe('views of the card', () => {
    const settings = () => ({
      bean_visible_list_view_parameters: set([
        'roaster',
        'roastingDate',
        'cost',
      ]),
      bean_manage_parameters: set(['aromatics', 'region']),
    });

    it('know the fields of the form, the variety only with it', () => {
      const form = set(['cost', 'region']);
      expect(beanFieldInForm(form, 'name')).toBeTrue();
      expect(beanFieldInForm(form, 'cost')).toBeTrue();
      expect(beanFieldInForm(form, 'url')).toBeFalse();
      expect(beanFieldInForm(form, 'region')).toBeFalse();
      expect(
        beanFieldInForm(set(['bean_information', 'region']), 'region'),
      ).toBeTrue();
    });

    it('put the age into compact and what the form records into detailed, as delivered', () => {
      const groups = cardGroups(beanCardSource(settings()));
      expect(groups.get('roastingDate')).toBe('compact');
      expect(groups.get('roaster')).toBe('standard');
      expect(groups.get('cost')).toBe('standard');
      // Always in the form.
      expect(groups.get('weight')).toBe('detailed');
      expect(groups.get('aromatics')).toBe('detailed');
      // Out of the form, and the variety is not in it.
      expect(groups.get('url')).toBe('none');
      expect(groups.get('region')).toBe('none');
    });

    it('list the values with a fixed place first, marked so', () => {
      const [compact, standard] = cardLevelSections(beanCardSource(settings()));
      expect(compact.rows).toEqual([
        { key: 'roastingDate', inForm: true, placed: true },
      ]);
      expect(standard.rows).toEqual([
        { key: 'roaster', inForm: true, placed: true },
        { key: 'cost', inForm: true, placed: false },
      ]);
      expect(standard.count).toBe(2);
    });

    it('store a change as settings, the variety on the card with its values', () => {
      const source = beanCardSource(settings());
      const visible = settings().bean_visible_list_view_parameters;
      expect(
        beanCardPatch(setCardLevel(source, 'region', 'standard'), visible),
      ).toEqual({
        bean_visible_list_view_parameters: {
          region: true,
          bean_information: true,
        },
      });
      expect(
        beanCardPatch(
          setCardLevel(source, 'roastingDate', 'standard'),
          visible,
        ),
      ).toEqual({ bean_card_view: { compact: [] } });
      expect(
        beanCardPatch(
          moveCardValue(source, 'roaster', 1) ?? {
            standard: {},
            view: {},
          },
          visible,
        ),
      ).toEqual({});
    });
  });
});
