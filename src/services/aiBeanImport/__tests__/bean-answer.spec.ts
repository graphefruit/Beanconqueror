import { beanAnswer } from '../bean-answer';

describe('beanAnswer', () => {
  const bean = { name: 'Guji', note: 'Grown high up.\n\nDried\tslowly.' };
  /** As models write a note of several paragraphs: with real line breaks. */
  const raw =
    '{\n  "name": "Guji",\n  "note": "Grown high up.\n\nDried\tslowly."\n}';

  const answers: [string, string, Record<string, unknown>][] = [
    ['the fields of a coffee', JSON.stringify(bean), bean],
    [
      'the two sources, also one that is missing',
      '{"label":{"name":"Guji"},"website":null}',
      { label: { name: 'Guji' }, website: null },
    ],
    [
      'the first entry of an array',
      JSON.stringify([bean, { name: 'Another coffee' }]),
      bean,
    ],
    ['raw line breaks and tabs in a text', raw, bean],
    [
      'raw line breaks in a code block with words around it',
      `Here is the coffee:\n\`\`\`json\n${raw}\n\`\`\`\nAnything else?`,
      bean,
    ],
    [
      'a raw line break after escaped quotes',
      '{"name":"Guji","note":"The \\"AA\\" lot \\\\\r\nwashed."}',
      { name: 'Guji', note: 'The "AA" lot \\\r\nwashed.' },
    ],
    [
      'JSON over several lines after words with a lone quote',
      'From the 12" bag:\n{\n"name": "Guji",\n"roaster": "Nord"\n}',
      { name: 'Guji', roaster: 'Nord' },
    ],
  ];
  for (const [what, text, answer] of answers) {
    it(`reads ${what}`, () => {
      expect(beanAnswer(text)).toEqual(answer);
    });
  }

  const parts: [string, string][] = [
    [
      'the origins of an answer with an open quote in its note',
      '{"name":"Guji","note":"They call it "the best".","origins":[{"country":"Ethiopia"}]}',
    ],
    [
      'the origins of an answer whose German quotation ends in an ASCII quote',
      '{"origins":[{"country":"Äthiopien"}],"name":"Guji","note":"Der „König" der Bohnen."}',
    ],
    [
      'the website of an answer with an open quote in the note of the label',
      '{"label":{"name":"Guji","note":"Der „König" der Bohnen."},"website":{"name":"Guji","note":"Washed."}}',
    ],
    [
      'the label of an answer with an open quote in the note of the website',
      '{"label":{"name":"Guji"},"website":{"name":"Guji","note":"They call it "the best"."}}',
    ],
    ['a list of origins alone', '[{"country":"Kenya"}]'],
    ['an object about something else', '{"error":"No coffee on this page"}'],
    ['an empty list', '[]'],
    ['a text', '"name"'],
    ['nothing', 'null'],
    ['words without JSON', 'I could not read the label.'],
  ];
  for (const [what, text] of parts) {
    it(`takes ${what} for no answer`, () => {
      expect(beanAnswer(text)).toBeUndefined();
    });
  }
});
