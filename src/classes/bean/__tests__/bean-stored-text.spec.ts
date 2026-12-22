import { IBean } from '../../../interfaces/bean/iBean';
import { Bean } from '../bean';

/**
 * Beans of older versions and imports keep some text fields as a number or
 * null. Read into a bean they are text, so text methods do not throw; the
 * stored entry stays as it is.
 */
describe('Bean text fields of older data', () => {
  it('reads numbers and null as text', () => {
    const stored = {
      name: 2024,
      note: null,
      aromatics: null,
      cupping_points: 86,
      url: null,
      ean_article_number: 4006381333931,
    };
    const bean = new Bean();
    bean.initializeByObject(stored as unknown as IBean);

    expect(bean.name).toBe('2024');
    expect(bean.note).toBe('');
    expect(bean.aromatics).toBe('');
    expect(bean.cupping_points).toBe('86');
    expect(bean.url).toBe('');
    expect(bean.ean_article_number).toBe('4006381333931');
    expect(stored.note).toBeNull();
    expect(stored.cupping_points).toBe(86);
  });

  it('keeps text and the defaults of missing fields', () => {
    const bean = new Bean();
    bean.initializeByObject({ name: 'Kenya', note: 'Juicy' } as IBean);

    expect(bean.name).toBe('Kenya');
    expect(bean.note).toBe('Juicy');
    expect(bean.url).toBe('');
  });

  it('reads weight and cost stored as text, as 8.x backups keep them, as numbers', () => {
    const stored = { weight: '250', cost: '12,50' };
    const bean = new Bean();
    bean.initializeByObject(stored as unknown as IBean);

    expect(bean.weight).toBe(250);
    expect(bean.cost).toBe(12.5);
    expect(stored.weight).toBe('250');
  });

  it('reads a weight that is no number as none', () => {
    const bean = new Bean();
    bean.initializeByObject({ weight: 'n/a' } as unknown as IBean);

    expect(bean.weight).toBe(0);
  });
});
