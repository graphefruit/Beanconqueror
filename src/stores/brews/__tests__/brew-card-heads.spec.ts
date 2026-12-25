import { CARD_HEADS, cardHead } from '../brew-card-heads';

describe('the heading of a card', () => {
  it('is that of its fields', () => {
    expect(cardHead('result', ['tds'])).toEqual(CARD_HEADS.result);
    expect(cardHead('rating', ['note', 'rating'])).toEqual(CARD_HEADS.rating);
    expect(CARD_HEADS.rating.title).toBe('BREW_DATA_RATING');
  });

  it('names the notes where nobody is asked for a rating, with the same sign', () => {
    for (const fields of [['note'], ['attachments', 'coffee_type']] as const) {
      expect(cardHead('rating', fields)).toEqual({
        title: 'BREW_DATA_NOTES',
        icon: CARD_HEADS.rating.icon,
      });
    }
  });

  it('is none for a card that says by itself what it is', () => {
    expect(cardHead('graph', [])).toBeUndefined();
  });
});
