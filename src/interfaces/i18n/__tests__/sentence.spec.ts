import type { AppText } from '../appText';
import {
  joinedSentence,
  Sentence,
  sentenceOf,
  sentenceText,
} from '../sentence';

const GRAMS = { number: '36', unit: 'g' };

/** Fills in a text as the translations of the app do. */
function translating(text: string): AppText {
  return (_key, params = {}) =>
    text.replace(/{{(\w+)}}/g, (_, name: string) => params[name] as string);
}

describe('sentenceOf', () => {
  it('tells the number apart from the words around it', () => {
    const t = translating('The app stops at {{weight}}.');

    expect(sentenceOf(t, 'STOPS_AT', { weight: GRAMS })).toEqual([
      'The app stops at ',
      GRAMS,
      '.',
    ]);
  });

  it('puts each part where the language has it', () => {
    const parts = { grams: GRAMS, method: { strong: 'V60' } };

    expect(
      sentenceOf(translating('Last with {{method}}: {{grams}}'), 'LAST', parts),
    ).toEqual(['Last with ', { strong: 'V60' }, ': ', GRAMS]);
    expect(
      sentenceOf(translating('{{grams}}: {{method}}'), 'LAST', parts),
    ).toEqual([GRAMS, ': ', { strong: 'V60' }]);
  });

  it('takes a whole sentence as a part', () => {
    const when = ['today, ', { number: '07:42', unit: '' }];

    expect(
      sentenceOf(translating('Filled in like {{when}}.'), 'LIKE', { when }),
    ).toEqual(['Filled in like ', ...when, '.']);
    expect(
      sentenceOf(translating('Filled in like {{when}}'), 'LIKE', {
        when: 'an earlier brew',
      }),
    ).toEqual(['Filled in like ', 'an earlier brew']);
  });

  it('is only the words of a translation that names no part', () => {
    expect(
      sentenceOf(translating('It runs'), 'RUNS', { grams: GRAMS }),
    ).toEqual(['It runs']);
  });
});

describe('sentences behind each other', () => {
  it('are parted by a dot', () => {
    expect(
      joinedSentence(['Control', ['Stops at ', GRAMS], 'Slot 12']),
    ).toEqual(['Control', ' · ', 'Stops at ', GRAMS, ' · ', 'Slot 12']);
    expect(joinedSentence(['Control'])).toEqual(['Control']);
    expect(joinedSentence([])).toEqual([]);
  });
});

describe('sentenceText', () => {
  const cases: [Sentence, string][] = [
    ['Control · P1', 'Control · P1'],
    [['Webhook stops at ', GRAMS], 'Webhook stops at 36 g'],
    [['Saves in ', { number: '10', unit: '' }, ' s'], 'Saves in 10 s'],
    [[{ strong: 'Not in reach.' }, ' Is it on?'], 'Not in reach. Is it on?'],
    [['Bean ', { sign: '→' }, ' Kiambu AA'], 'Bean Kiambu AA'],
  ];
  for (const [sentence, text] of cases) {
    it(`is "${text}"`, () => {
      expect(sentenceText(sentence)).toBe(text);
    });
  }
});
