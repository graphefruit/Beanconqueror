import { IBrew } from '../../../interfaces/brew/iBrew';
import { Bean } from '../../bean/bean';
import { Brew } from '../brew';

describe('Brew with more than one bean', () => {
  it('has no parts as a new brew or one without them', () => {
    const brew = new Brew();
    expect(brew.bean_parts).toBeUndefined();

    brew.initializeByObject({ bean: 'A', grind_weight: 18 } as IBrew);
    expect(brew.bean_parts).toBeUndefined();
    expect('bean_parts' in JSON.parse(JSON.stringify(brew))).toBeFalse();
  });

  // A form edits the brew it was given; cancelling must leave the stored one.
  it('takes copies of the stored parts', () => {
    const stored = {
      bean: 'A',
      grind_weight: 18,
      bean_parts: [
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ],
    } as IBrew;
    const brew = new Brew();
    brew.initializeByObject(stored);

    brew.bean_parts[1].grind_weight = 5;
    brew.bean_parts.pop();

    expect(stored.bean_parts).toEqual([
      { bean: 'A', grind_weight: 9 },
      { bean: 'B', grind_weight: 9 },
    ]);
    expect(brew.bean_parts).toEqual([{ bean: 'A', grind_weight: 9 }]);
  });

  // Callers pass on what the storage returned, also nothing for a lost brew.
  it('takes nothing without failing', () => {
    const brew = new Brew();
    brew.initializeByObject(undefined);

    expect(brew.bean_parts).toBeUndefined();
  });

  it('keeps damaged parts as they are without failing', () => {
    const brew = new Brew();
    brew.initializeByObject({
      bean: 'A',
      bean_parts: [null, 'B', { bean: 'A', grind_weight: 9 }],
    } as unknown as IBrew);

    expect(brew.bean_parts as unknown[]).toEqual([
      null,
      'B',
      { bean: 'A', grind_weight: 9 },
    ]);
  });

  describe('caffeine', () => {
    function withBeans(decaffeinated: Record<string, boolean>): Brew {
      const brew = new Brew();
      spyOn(
        brew as unknown as { beanOf(uuid: string): Bean },
        'beanOf',
      ).and.callFake((uuid: string) => {
        const bean = new Bean();
        bean.decaffeinated = decaffeinated[uuid] ?? false;
        return bean;
      });
      return brew;
    }

    it('counts a single bean unless it is decaffeinated', () => {
      const brew = withBeans({});
      brew.bean = 'A';
      brew.grind_weight = 18;
      expect(brew.getCaffeinatedAmount()).toBeCloseTo(0.144);

      brew.grind_weight = 0;
      expect(brew.getCaffeinatedAmount()).toBe(0);

      const decaf = withBeans({ A: true });
      decaf.bean = 'A';
      decaf.grind_weight = 18;
      expect(decaf.getCaffeinatedAmount()).toBe(0);
    });

    it('leaves out the share of a decaffeinated bean of several', () => {
      const brew = withBeans({ B: true });
      brew.bean = 'A';
      brew.grind_weight = 18;
      brew.bean_parts = [
        { bean: 'A', grind_weight: 10 },
        { bean: 'B', grind_weight: 8 },
      ];

      expect(brew.getCaffeinatedAmount()).toBeCloseTo(0.08);
    });
  });
});
