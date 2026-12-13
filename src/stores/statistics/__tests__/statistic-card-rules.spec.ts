import {
  beanScopeOf,
  cardOrder,
  cardsSetting,
  isStatisticPage,
  moveCard,
  shownCards,
  STATISTIC_CARDS,
  switchCard,
} from '../statistic-card-rules';

const BEANS = STATISTIC_CARDS.beans;

describe('statistic card rules', () => {
  describe('cardOrder', () => {
    it('shows every card of a page in the order of the app without a saved setting', () => {
      expect(cardOrder(undefined, BEANS)).toEqual([
        { id: 'beans.country', on: true },
        { id: 'beans.processing', on: true },
        { id: 'beans.roaster', on: true },
        { id: 'beans.ratingByCountry', on: true },
      ]);
    });

    it('follows the saved places and switches', () => {
      expect(
        cardOrder(
          {
            'beans.roaster': { pos: 1, on: true },
            'beans.country': { pos: 2, on: true },
            'beans.processing': { pos: 3, on: false },
            'beans.ratingByCountry': { pos: 4, on: true },
          },
          BEANS,
        ),
      ).toEqual([
        { id: 'beans.roaster', on: true },
        { id: 'beans.country', on: true },
        { id: 'beans.processing', on: false },
        { id: 'beans.ratingByCountry', on: true },
      ]);
    });

    it('ignores the cards it does not know, e.g. of a later version or another page', () => {
      expect(
        cardOrder(
          {
            'beans.flavour': { pos: 1, on: false },
            'brews.total': { pos: 2, on: false },
            'beans.roaster': { pos: 3, on: true },
          },
          BEANS,
        ).map((card) => card.id),
      ).toEqual([
        'beans.roaster',
        'beans.country',
        'beans.processing',
        'beans.ratingByCountry',
      ]);
    });

    it('adds a card that is new since the setting was saved at the end, shown', () => {
      const order = cardOrder(
        {
          'beans.ratingByCountry': { pos: 1, on: false },
          'beans.processing': { pos: 2, on: true },
          'beans.country': { pos: 3, on: true },
        },
        BEANS,
      );
      expect(order.at(-1)).toEqual({ id: 'beans.roaster', on: true });
      expect(order[0]).toEqual({ id: 'beans.ratingByCountry', on: false });
    });

    it('keeps a card whose saved place is broken in the order of the app, with its switch', () => {
      expect(
        cardOrder(
          {
            'beans.country': { pos: Number.NaN, on: false },
            'beans.roaster': { on: true },
            'beans.processing': { pos: 1, on: true },
            'beans.ratingByCountry': JSON.parse('null') as undefined,
          },
          BEANS,
        ),
      ).toEqual([
        { id: 'beans.processing', on: true },
        { id: 'beans.country', on: false },
        { id: 'beans.roaster', on: true },
        { id: 'beans.ratingByCountry', on: true },
      ]);
    });

    it('keeps the order of the app between cards of the same place', () => {
      expect(
        cardOrder(
          {
            'beans.roaster': { pos: 1, on: true },
            'beans.country': { pos: 1, on: true },
          },
          BEANS,
        ).map((card) => card.id),
      ).toEqual([
        'beans.country',
        'beans.roaster',
        'beans.processing',
        'beans.ratingByCountry',
      ]);
    });

    it('takes a setting that is no object as missing', () => {
      expect(cardOrder([] as never, BEANS)).toEqual(
        cardOrder(undefined, BEANS),
      );
      expect(cardOrder('x' as never, BEANS)).toEqual(
        cardOrder(undefined, BEANS),
      );
    });
  });

  describe('moveCard', () => {
    const order = cardOrder(undefined, BEANS);

    it('moves a card to another place', () => {
      expect(moveCard(order, 2, 0).map((card) => card.id)).toEqual([
        'beans.roaster',
        'beans.country',
        'beans.processing',
        'beans.ratingByCountry',
      ]);
      expect(moveCard(order, 0, 1).map((card) => card.id)).toEqual([
        'beans.processing',
        'beans.country',
        'beans.roaster',
        'beans.ratingByCountry',
      ]);
    });

    it('leaves the order as it is beyond the start or the end', () => {
      expect(moveCard(order, 0, -1)).toEqual(order);
      expect(moveCard(order, 3, 4)).toEqual(order);
      expect(moveCard(order, -1, 0)).toEqual(order);
    });

    it('does not change the order it is given', () => {
      const before = [...order];
      moveCard(order, 0, 3);
      expect(order).toEqual(before);
    });
  });

  it('switches one card', () => {
    const order = cardOrder(undefined, BEANS);
    expect(switchCard(order, 'beans.processing', false)[1]).toEqual({
      id: 'beans.processing',
      on: false,
    });
    expect(switchCard(order, 'beans.processing', false)[0]).toBe(order[0]);
  });

  it('saves the cards of a page with their places from 1', () => {
    expect(
      cardsSetting(
        moveCard(
          switchCard(cardOrder(undefined, BEANS), 'beans.processing', false),
          2,
          0,
        ),
      ),
    ).toEqual({
      'beans.roaster': { pos: 1, on: true },
      'beans.country': { pos: 2, on: true },
      'beans.processing': { pos: 3, on: false },
      'beans.ratingByCountry': { pos: 4, on: true },
    });
  });

  it('gives the shown cards in their order', () => {
    expect(
      shownCards(
        switchCard(cardOrder(undefined, BEANS), 'beans.country', false),
      ),
    ).toEqual(['beans.processing', 'beans.roaster', 'beans.ratingByCountry']);
  });

  it('knows the five pages', () => {
    expect(isStatisticPage('beans')).toBeTrue();
    expect(isStatisticPage('preps')).toBeTrue();
    expect(isStatisticPage('settings')).toBeFalse();
    expect(isStatisticPage(null)).toBeFalse();
  });

  describe('beanScopeOf', () => {
    it('counts the available beans only when chosen, else the period', () => {
      expect(beanScopeOf({ bean_scope: 'active' })).toBe('active');
      expect(beanScopeOf({ bean_scope: 'range' })).toBe('range');
      expect(beanScopeOf({})).toBe('range');
      expect(beanScopeOf({ bean_scope: 'later' })).toBe('range');
    });
  });
});
