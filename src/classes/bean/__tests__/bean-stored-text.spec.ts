import { IBean } from '../../../interfaces/bean/iBean';
import { beanMenu } from '../../../stores/beans/bean-action-rules';
import { segmentOf } from '../../../stores/beans/bean-list-rules';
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

  it('reads the group of bags, also a missing one, null or a number', () => {
    const read = (stored: object) => {
      const bean = new Bean();
      bean.initializeByObject(stored as IBean);
      return bean.packGroupId;
    };

    expect(new Bean().packGroupId).toBe('');
    expect(read({ name: 'Kenya' })).toBe('');
    expect(read({ packGroupId: null })).toBe('');
    expect(read({ packGroupId: 7 })).toBe('7');
    expect(read({ packGroupId: 'group' })).toBe('group');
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

/**
 * The Excel import stored the text of the columns "Archived" and
 * "Decaffeinated" as it was. Such a bean stood in the archive, whatever the
 * text said, and its menu could not bring it back.
 */
describe('Bean with yes and no kept as text', () => {
  function read(finished: unknown, decaffeinated: unknown = false): Bean {
    const bean = new Bean();
    bean.initializeByObject({ finished, decaffeinated } as unknown as IBean);
    return bean;
  }

  function roles(bean: Bean): string[] {
    return beanMenu(bean, {
      freezeEnabled: false,
      hasActiveBrews: false,
      brews: 0,
    })
      .flat()
      .map((action) => action.role);
  }

  it('is current when the text says no, and can be archived', () => {
    for (const no of ['no', 'false', 'Nein', 0]) {
      const bean = read(no);
      expect(bean.finished).withContext(String(no)).toBeFalse();
      expect(segmentOf(bean)).toBe('open');
      expect(roles(bean)).toContain('BEANS_CONSUMED');
    }
  });

  it('is archived when the text says yes, and can be brought back', () => {
    for (const yes of ['yes', 'true', 'ja', 'x', 1]) {
      const bean = read(yes);
      expect(bean.finished).withContext(String(yes)).toBeTrue();
      expect(segmentOf(bean)).toBe('archive');
      expect(roles(bean)).toContain('UNARCHIVE');
    }
  });

  it('is current when the text says neither, so it never disappears', () => {
    expect(read('maybe').finished).toBeFalse();
    expect(read(null).finished).toBeFalse();
  });

  it('is decaffeinated only when the text says yes', () => {
    expect(read(false, 'no').decaffeinated).toBeFalse();
    expect(read(false, 'yes').decaffeinated).toBeTrue();
  });
});
