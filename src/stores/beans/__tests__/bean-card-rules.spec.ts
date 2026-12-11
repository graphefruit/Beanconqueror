import {
  beanRemaining,
  beanSubline,
  beanTraits,
  RemainingLevel,
  remainingText,
  SELF_ROASTED_KEY,
  THAWED_KEY,
} from '../bean-card-rules';

describe('bean-card-rules', () => {
  describe('beanRemaining', () => {
    const cases: [string, number, number, RemainingLevel | undefined][] = [
      ['full bag', 250, 0, 4],
      ['just used', 250, 1, 4],
      ['three quarters', 250, 62.5, 3],
      ['a little over half', 250, 120, 3],
      ['half', 250, 125, 2],
      ['a quarter', 250, 187.5, 1],
      ['a rest of a gram', 250, 249, 1],
      ['empty', 250, 250, 0],
      ['used more than the bag', 250, 300, 0],
      ['without a weight', 0, 40, undefined],
      ['with a weight that is no number', Number.NaN, 0, undefined],
    ];
    for (const [name, weight, grams, level] of cases) {
      it(`gives the bar of a ${name} ${level ?? 'unknown'}`, () => {
        expect(
          beanRemaining({ weight }, { brews: grams > 0 ? 2 : 0, grams }).level,
        ).toBe(level);
      });
    }

    it('counts the brews the rest is enough for by the mean dose', () => {
      // 36 g in two brews: 18 g each; 214 g left are 11 brews.
      expect(beanRemaining({ weight: 250 }, { brews: 2, grams: 36 })).toEqual({
        level: 4,
        grams: 214,
        brews: 11,
      });
    });

    it('counts no brews without a brew or without a dose', () => {
      expect(beanRemaining({ weight: 250 }, { brews: 0, grams: 0 }).brews).toBe(
        undefined,
      );
      // Brews of several beans whose share is gone, or without a weight.
      expect(beanRemaining({ weight: 250 }, { brews: 3, grams: 0 }).brews).toBe(
        undefined,
      );
    });

    it('counts no brews for an empty bag', () => {
      expect(beanRemaining({ weight: 250 }, { brews: 10, grams: 260 })).toEqual(
        { level: 0, grams: 0, brews: 0 },
      );
    });

    it('knows nothing of a bean without a weight', () => {
      expect(beanRemaining({ weight: 0 }, { brews: 2, grams: 36 })).toEqual({
        level: undefined,
        grams: 0,
        brews: undefined,
      });
    });
  });

  describe('beanSubline', () => {
    const bean = (changes: Record<string, unknown> = {}) => ({
      roaster: 'The Barn',
      bean_information: [{ country: 'Kenia' }],
      bean_roast_information: { bean_uuid: '' },
      frozenDate: '',
      unfrozenDate: '',
      frozenId: '',
      ...changes,
    });

    it('names roaster and country', () => {
      expect(beanSubline(bean())).toEqual([
        { text: 'The Barn' },
        { text: 'Kenia' },
      ]);
    });

    it('names a self roasted bean instead of its roaster', () => {
      expect(
        beanSubline(bean({ bean_roast_information: { bean_uuid: 'green-1' } })),
      ).toEqual([{ key: SELF_ROASTED_KEY }, { text: 'Kenia' }]);
    });

    it('names every country of a blend once, in their order', () => {
      expect(
        beanSubline(
          bean({
            roaster: '',
            bean_information: [
              { country: 'Brasilien' },
              { country: ' ' },
              { country: 'Kenia' },
              { country: 'Brasilien' },
              {},
            ],
          }),
        ),
      ).toEqual([{ text: 'Brasilien, Kenia' }]);
    });

    it('is empty for a bean without roaster and country, also of stored beans without varieties', () => {
      expect(
        beanSubline(bean({ roaster: '', bean_information: undefined })),
      ).toEqual([]);
    });

    it('says a frozen bean is frozen, with its frozen id', () => {
      expect(
        beanSubline(
          bean({ frozenDate: '2026-12-01T10:00:00.000Z', frozenId: 'KO1' }),
        ),
      ).toEqual([{ key: 'FROZEN_BEANS' }, { text: 'KO1' }]);
      expect(
        beanSubline(bean({ frozenDate: '2026-12-01T10:00:00.000Z' })),
      ).toEqual([{ key: 'FROZEN_BEANS' }]);
    });
  });

  describe('beanTraits', () => {
    it('lists decaffeinated before thawed, only what applies', () => {
      const thawed = {
        frozenDate: '2026-11-01T10:00:00.000Z',
        unfrozenDate: '2026-12-01T10:00:00.000Z',
      };
      expect(beanTraits({ decaffeinated: true, ...thawed })).toEqual([
        'BEAN_DATA_DECAFFEINATED',
        THAWED_KEY,
      ]);
      expect(
        beanTraits({ decaffeinated: false, frozenDate: '', unfrozenDate: '' }),
      ).toEqual([]);
      expect(
        beanTraits({
          decaffeinated: true,
          frozenDate: '2026-11-01T10:00:00.000Z',
          unfrozenDate: '',
        }),
      ).toEqual(['BEAN_DATA_DECAFFEINATED']);
    });
  });
});

describe('remainingText', () => {
  it('words the rest of a bag as brews, as grams, or as empty', () => {
    expect(remainingText({ level: 3, grams: 214, brews: 11 }, 'en')).toEqual({
      key: 'BEAN_CARD_REMAINING_BREWS_OTHER',
      params: { count: 11 },
    });
    expect(remainingText({ level: 1, grams: 20, brews: 1 }, 'en')).toEqual({
      key: 'BEAN_CARD_REMAINING_BREWS_ONE',
      params: { count: 1 },
    });
    expect(
      remainingText({ level: 4, grams: 250.5, brews: undefined }, 'de'),
    ).toEqual({
      key: 'BEAN_CARD_REMAINING_GRAMS',
      params: { grams: '250,5' },
    });
    expect(remainingText({ level: 0, grams: 0, brews: 0 }, 'en')).toEqual({
      key: 'BEAN_CARD_REMAINING_EMPTY',
      params: {},
    });
    expect(
      remainingText({ level: undefined, grams: 0, brews: undefined }, 'en'),
    ).toBeUndefined();
  });
});
