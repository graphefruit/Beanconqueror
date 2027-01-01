import german from '../../../assets/i18n/de.json';
import english from '../../../assets/i18n/en.json';
import { fileTranslator } from '../../../test-utils/translator';
import type { DraftField } from '../brew-draft';
import type { ShownFrom, ShownValues } from '../brew-entry-rules';
import { undoneChoice, type ShownBrew } from '../undone-choice-rules';
import { DONE, factsOf } from './field-facts';
import { draftWith, entryWith } from './played-brew';

type Values = Parameters<typeof draftWith>[0];

/** The form of a brew with these values, each typed by somebody. */
function shown(
  values: Values,
  {
    stop,
    texts = german,
    by = 'own',
  }: { stop?: number; texts?: object; by?: ShownFrom } = {},
): ShownBrew {
  const fields = Object.keys(values) as DraftField[];
  const from = Object.fromEntries(
    fields.map((key) => [key, by]),
  ) as ShownValues['from'];
  const entry = entryWith({ draft: draftWith(values) });
  return {
    facts: {
      ...factsOf({ state: DONE }),
      entry,
      shown: { values: entry.draft.values, from },
      fields,
    },
    words: {
      t: fileTranslator(texts),
      language: texts === german ? 'de' : 'en',
      msDigits: 0,
      grindScale: { kind: 'text' },
      grindAsNumber: false,
    },
    stop,
  };
}

describe('the undo of a choice', () => {
  it('says no more than that it is done where nothing was entered since', () => {
    expect(undoneChoice([], shown({}), shown({}))).toEqual({
      text: 'Wechsel zurückgenommen.',
      isNews: false,
    });
  });

  it('names what stays, and what goes with the grinder or the field that went', () => {
    const before = { grind_weight: 16.5, brew_temperature: 94 };
    const typed = shown({
      ...before,
      grind_size: '26',
      brew_quantity: 250,
    });
    const { text, isNews } = undoneChoice(
      ['grind_weight', 'brew_temperature', 'grind_size', 'brew_quantity'],
      typed,
      shown({ ...before, grind_size: '14' }),
    );

    expect(isNews).toBeTrue();
    expect(text).toBe(
      'Wechsel zurückgenommen. Dosis 16,5 g und Brühtemperatur 94 °C bleiben. ' +
        'Mahlgrad 26 und Wassermenge 250 g entfallen.',
    );
  });

  it('counts what the form has no field for any more as gone', () => {
    const typed = shown({ brew_quantity: 250 });
    const { facts } = typed;
    const hidden = { ...typed, facts: { ...facts, fields: [] } };

    expect(undoneChoice(['brew_quantity'], typed, hidden).text).toBe(
      'Wechsel zurückgenommen. Wassermenge 250 g entfällt.',
    );
  });

  it('says that the weight stays off, and nothing of beans and of weights that nobody gave', () => {
    const typed = shown(
      { bean: 'kenya', grind_weight: 19 },
      {
        stop: 0,
      },
    );
    const { text } = undoneChoice(
      ['bean_type', 'grind_weight', 'bean_weight_in', 'stop'],
      typed,
      typed,
    );

    expect(text).toBe(
      'Wechsel zurückgenommen. Dosis 19 g und Stopp bei Gewicht aus bleiben.',
    );
  });

  it('says it of a single one, in English as well', () => {
    const both = { texts: english };
    const typed = shown({ grind_weight: 16.5, grind_size: '26' }, both);
    const before = shown({ grind_weight: 16.5, grind_size: '14' }, both);

    expect(
      undoneChoice(['grind_weight', 'grind_size'], typed, before).text,
    ).toBe('Change undone. Dose 16.5 g stays. Grind Setting 26 is removed.');
  });

  it('counts the weight that stops the brew as well', () => {
    const since = ['stop'] as const;
    const typed = shown({}, { stop: 38 });

    expect(undoneChoice(since, typed, shown({}, { stop: 38 })).text).toBe(
      'Wechsel zurückgenommen. Stopp bei Gewicht 38 g bleibt.',
    );
    expect(undoneChoice(since, typed, shown({})).text).toBe(
      'Wechsel zurückgenommen. Stopp bei Gewicht 38 g entfällt.',
    );
  });

  it('names a note and a rating without what they say', () => {
    const typed = shown({ note: 'Sweet\nand long', rating: 4 });
    expect(undoneChoice(['note', 'rating'], typed, typed).text).toBe(
      'Wechsel zurückgenommen. Notizen und Bewertung bleiben.',
    );
  });

  it('says nothing of a field that somebody has cleared', () => {
    const cleared = shown({ grind_weight: 0 }, { by: 'empty' });
    expect(
      undoneChoice(['grind_weight'], cleared, shown({ grind_weight: 18 }))
        .isNews,
    ).toBeFalse();
  });
});
