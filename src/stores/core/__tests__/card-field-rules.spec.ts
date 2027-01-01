import { CARD_FIELD_MAX } from '../card-field-rules';

describe('card field rules', () => {
  it('allows six fields on a card', () => {
    expect(CARD_FIELD_MAX).toBe(6);
  });
});
