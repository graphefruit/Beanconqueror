import { WordsPipe } from '../words';

describe('WordsPipe', () => {
  const pipe = new WordsPipe();

  it('splits a text at its spaces, a no-break space keeping its words together', () => {
    expect(pipe.transform('Average Bean Rating')).toEqual([
      'Average',
      'Bean',
      'Rating',
    ]);
    expect(pipe.transform('3 kg  left')).toEqual(['3 kg', 'left']);
    expect(pipe.transform('')).toEqual([]);
  });
});
