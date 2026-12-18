import { SlashPartsPipe } from '../slash-parts';

describe('SlashPartsPipe', () => {
  const pipe = new SlashPartsPipe();

  it('splits a word after each slash and keeps the slash', () => {
    expect(pipe.transform('Gemüsig/herzhaft/würzig')).toEqual([
      'Gemüsig/',
      'herzhaft/',
      'würzig',
    ]);
    expect(pipe.transform('Johannisbeere')).toEqual(['Johannisbeere']);
    expect(pipe.transform('a/')).toEqual(['a/']);
    expect(pipe.transform('')).toEqual([]);
  });
});
