import { joinPieces } from '../pieces';

describe('joinPieces', () => {
  it('keeps each dot with the piece after it', () => {
    expect(joinPieces(['Kenia', 'Kiambu', 'SL28'])).toBe(
      'Kenia · Kiambu · SL28',
    );
    expect(joinPieces(['Kenia'])).toBe('Kenia');
    expect(joinPieces([])).toBe('');
  });
});
