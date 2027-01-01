import en from '../../../assets/i18n/en.json';
import { greenBeanStock } from '../../../stores/green-beans/green-bean-rules';
import { greenBeanRestLine, translated } from '../green-bean-texts';

/** The English texts with their parameters filled in. */
const texts = en as Record<string, unknown>;
const t = (key: string, params: Record<string, unknown> = {}) => {
  const text = texts[key];
  return (typeof text === 'string' ? text : key).replace(
    /{{(\w+)}}/g,
    (_match, name: string) => {
      const value = params[name];
      return typeof value === 'string' || typeof value === 'number'
        ? String(value)
        : '';
    },
  );
};

const line = (weight: number, used: number, detail: boolean) =>
  greenBeanRestLine({
    weight,
    stock: greenBeanStock(weight, used),
    used,
    detail,
    language: 'en',
    t,
  });

describe('green bean texts', () => {
  it('shows the rest of the stock, the details what was used at the end', () => {
    expect(line(3400, 1000, false)).toEqual(
      jasmine.objectContaining({ strong: '2,400 g', share: 2400 / 3400 }),
    );
    expect(line(3400, 1000, false).side).toBeUndefined();
    const detail = line(3400, 1000, true);
    expect(detail.side).toBe('1,000 g consumed');
    expect(detail.spoken).toContain('1,000 g consumed');
  });

  it('never shows a rest below 0, but how much more was roasted and the weight recorded', () => {
    const card = line(3000, 3200, false);
    expect(card.strong).toBe('empty');
    expect(card.quiet).toBe('');
    expect(card.note).toBe('200 g more used');
    expect(card.spoken).toBe('Remaining 0 of 3,000 grams, 200 grams more used');
    expect(line(3000, 3200, true).side).toBe('recorded 3,000 g');
  });

  it('names no use of a used-up green bean, whose bag says it', () => {
    expect(line(1000, 1000, true).side).toBeUndefined();
  });

  it('says that the weight is missing, the details still with what was used', () => {
    const detail = line(0, 200, true);
    expect(detail.share).toBeUndefined();
    expect(detail.quiet).toBe('Weight not recorded');
    expect(detail.side).toBe('200 g consumed');
  });

  it('translates the texts among the parameters first', () => {
    expect(
      translated(t, {
        key: 'GREEN_BEAN_DELETED_ALONG_BREWS',
        params: {
          beans: { key: 'GREEN_BEAN_DELETE_BEANS_OTHER', params: { count: 4 } },
          brews: { key: 'GREEN_BEAN_DELETE_BREWS_ONE', params: { count: 1 } },
        },
      }),
    ).toBe('with 4 roasted beans and 1 brew');
  });
});
