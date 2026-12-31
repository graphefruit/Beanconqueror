import en from '../../../assets/i18n/en.json';
import { filterSaid } from '../filter-said';

describe('filterSaid', () => {
  const texts = en as unknown as Record<string, string>;
  const t = (key: string, params?: Record<string, unknown>) =>
    texts[key].replace('{{count}}', `${params?.['count'] as number}`);
  const said = (filters: number) => filterSaid('Filter', filters, 'en', t);

  it('says how many filters are set after the name, and nothing without one', () => {
    expect(said(0)).toBe('Filter');
    expect(said(1)).toBe('Filter, 1 filter set');
    expect(said(3)).toBe('Filter, 3 filters set');
  });
});
