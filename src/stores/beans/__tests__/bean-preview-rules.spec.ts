import { previewBean, sampleBean } from '../bean-preview-rules';

function bean(uuid: string, added: number, finished = false) {
  return { config: { uuid, unix_timestamp: added }, finished };
}

const used = (entries: [string, number | undefined][]) =>
  new Map(entries.map(([uuid, lastBrewAt]) => [uuid, { lastBrewAt }]));

describe('bean preview rules', () => {
  describe('previewBean', () => {
    it('takes the open bean brewed last', () => {
      const beans = [bean('a', 30), bean('b', 10), bean('c', 20)];
      expect(
        previewBean(
          beans,
          used([
            ['a', 100],
            ['b', 300],
            ['c', undefined],
          ]),
        ),
      ).toBe(beans[1]);
    });

    it('takes the open bean added last when none was brewed', () => {
      const beans = [bean('a', 10), bean('b', 30), bean('c', 20)];
      expect(previewBean(beans, used([]))).toBe(beans[1]);
    });

    it('prefers an open bean to an archived one brewed later', () => {
      const beans = [bean('old', 50, true), bean('open', 10)];
      expect(previewBean(beans, used([['old', 999]]))).toBe(beans[1]);
    });

    it('takes an archived bean only without an open one', () => {
      const beans = [bean('a', 10, true), bean('b', 20, true)];
      expect(previewBean(beans, used([['a', 5]]))).toBe(beans[0]);
    });

    it('finds none without a bean', () => {
      expect(previewBean([], used([]))).toBeUndefined();
    });

    it('takes a stored time that is no number as the oldest', () => {
      const broken = {
        config: { uuid: 'x', unix_timestamp: null as unknown as number },
        finished: false,
      };
      const beans = [broken, bean('y', 1)];
      expect(previewBean(beans, used([]))).toBe(beans[1]);
    });
  });

  describe('sampleBean', () => {
    const words = {
      name: 'Beispielbohne',
      roaster: 'Beispielrösterei',
      country: 'Kenia',
      processing: 'Gewaschen',
      aromatics: 'Beere, Zitrus',
    };

    it('names the example with the words given', () => {
      const sample = sampleBean(words, Date.UTC(2026, 11, 14, 12));
      expect(sample.name).toBe('Beispielbohne');
      expect(sample.roaster).toBe('Beispielrösterei');
      expect(sample.aromatics).toBe('Beere, Zitrus');
      expect(sample.bean_information[0]).toEqual(
        jasmine.objectContaining({ country: 'Kenia', processing: 'Gewaschen' }),
      );
    });

    it('roasts the example twelve days before now', () => {
      const sample = sampleBean(words, Date.UTC(2026, 11, 14, 12));
      expect(sample.roastingDate).toBe('2026-12-02T12:00:00.000Z');
      expect(sample.buyDate).toBe('2026-12-04T12:00:00.000Z');
    });
  });
});
