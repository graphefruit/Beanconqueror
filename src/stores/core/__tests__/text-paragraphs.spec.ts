import { textParagraphs } from '../text-paragraphs';

describe('textParagraphs', () => {
  it('splits at runs of <br> in any spelling and drops empty parts', () => {
    expect(
      textParagraphs('One.<br/><br/>Two. <br>Three.< br/>Four.<BR />'),
    ).toEqual(['One.', 'Two.', 'Three.', 'Four.']);
  });

  it('keeps a text without breaks whole', () => {
    expect(textParagraphs('Only one.')).toEqual(['Only one.']);
    expect(textParagraphs('')).toEqual([]);
  });
});
