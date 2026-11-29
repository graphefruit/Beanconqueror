import { BeanManageParameter } from '../../../classes/parameter/beanManageParameter';
import {
  BEAN_PARAMETER_KEYS,
  beanParameterCards,
  beanParameterPatch,
} from '../bean-parameter-fields';

describe('bean parameter fields', () => {
  it('switch every parameter a bean has', () => {
    expect<string[]>([...BEAN_PARAMETER_KEYS].sort()).toEqual(
      Object.keys(new BeanManageParameter()).sort(),
    );
  });

  it('keep what a bean needs in its form', () => {
    const { general, sort } = beanParameterCards('bean_manage_parameters');
    const fixed = [...general, sort]
      .flatMap((card) => card.rows)
      .filter((row) => row.fixed)
      .map((row) => row.key);
    expect(fixed).toEqual(['name', 'roaster', 'roastingDate', 'weight']);
  });

  it('offer no emissions for the list and keep only its name', () => {
    const { general } = beanParameterCards('bean_visible_list_view_parameters');
    const rows = general.flatMap((card) => card.rows);
    expect(rows.map((row) => row.key)).not.toContain('co2e_kg');
    expect(rows.filter((row) => row.fixed).map((row) => row.key)).toEqual([
      'name',
    ]);
  });

  it('draw no line under the last row of the closing cards', () => {
    const { general, sort } = beanParameterCards('bean_manage_parameters');
    const lines = (rows: readonly { lines: string | undefined }[]) =>
      rows.map((row) => row.lines).filter(Boolean);
    expect(lines(general[0].rows)).toEqual([]);
    expect(general[1].rows.at(-1)).toEqual(
      jasmine.objectContaining({ key: 'attachments', lines: 'none' }),
    );
    expect(lines(general[1].rows)).toEqual(['none']);
    expect(sort.rows.at(-1)?.lines).toBe('none');
    expect(sort.rows[0]).toEqual({
      key: 'country',
      label: 'BEAN_DATA_COUNTRY',
      tooltip: 'BEAN_DATA_COUNTRY_TOOLTIP',
      fixed: false,
      lines: undefined,
    });
  });

  it('patch only the switched parameter of its setting', () => {
    expect(
      beanParameterPatch('bean_visible_list_view_parameters', 'cost', false),
    ).toEqual({ bean_visible_list_view_parameters: { cost: false } });
  });
});
