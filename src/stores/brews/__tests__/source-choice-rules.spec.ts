import german from '../../../assets/i18n/de.json';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { sentenceText } from '../../../interfaces/i18n/sentence';
import { fileTranslator } from '../../../test-utils/translator';
import type { BrewWay } from '../brew-entry-open-rules';
import { sourceChoices, type SourceChoice } from '../source-choice-rules';
import { ChoosingBrew, DAY_WORDS, secondsAt } from './choosing-brew';
import { brewAt, BREWS, kitchen, type Kitchen } from './kitchen-to-brew-in';

const MORNING = secondsAt('2026-12-24T07:42');
const DAY = 86_400;
/** Of Kenya, one each day, the last one this morning. */
const ESPRESSOS = Array.from({ length: 14 }, (_, day) =>
  brewAt(MORNING - day * DAY, {
    ...BREWS[2],
    brew_beverage_quantity: 36.4,
    brew_time: 28,
    grind_size: String(14 + day),
  }),
);

describe('the earlier brews that the values can come from', () => {
  const choices = (
    way: BrewWay = { by: 'method', method: 'espresso' },
    brews: Kitchen['brews'] = [...ESPRESSOS, ...BREWS],
    choose: (brew: ChoosingBrew) => ChoosingBrew = (brew) => brew,
  ): SourceChoice[] => {
    const brew = choose(new ChoosingBrew(way, kitchen({ brews })));
    const { method_of_preparation } = brew.entry.draft.values;
    return sourceChoices({
      brews: brews.filter(
        (one) => one.method_of_preparation === method_of_preparation,
      ),
      now: brew.moment(),
      scaleOf: () => ({ kind: 'clicks', step: 1, min: 0, max: 60 }),
      beanName: (uuid) => `Bean ${uuid}`,
      words: { ...DAY_WORDS, t: fileTranslator(german) },
    });
  };
  const rows = (found: SourceChoice[]) =>
    found.map(({ name, facts }) => `${name}: ${sentenceText(facts)}`);

  it('are the newest with bean and method, by day, recipe, time and grind size', () => {
    const found = choices();

    expect(found.length).toBe(10);
    expect(rows(found).slice(0, 3)).toEqual([
      'Heute, 07:42: 18 36,4 g · 0:28 · Mahlgrad 14 Klicks',
      'Gestern, 07:42: 18 36,4 g · 0:28 · Mahlgrad 15 Klicks',
      '22.12.: 18 36,4 g · 0:28 · Mahlgrad 16 Klicks',
    ]);
    expect(found[0].facts).toContain({ sign: '→' });
    expect(found[0].said).toBe(
      'Dosis 18 Gramm, Getränkemenge 36,4 Gramm, Brühzeit 0:28, Mahlgrad 14 Klicks',
    );
    expect(found[0].brew).toBe(ESPRESSOS[0]);
  });

  it('have the water of a filter, and leave out what they lack', () => {
    const bare = { bean: 'kenya', method_of_preparation: 'v60' };
    const brews = [
      brewAt(MORNING, { ...bare, grind_weight: 16, brew_quantity: 260 }),
      brewAt(MORNING - DAY, { ...bare, brew_beverage_quantity: 230 }),
      brewAt(0, bare),
    ];

    expect(rows(choices({ by: 'method', method: 'v60' }, brews))).toEqual([
      'Heute, 07:42: 16 260 g',
      'Gestern, 07:42: 230 g',
      'Eine frühere Brühung: ',
    ]);
  });

  it('are the one that is taken now as well, whatever bean and age it has', () => {
    const other = brewAt(MORNING - 90 * DAY, { ...BREWS[2], bean: 'brazil' });
    const found = choices(
      { by: 'method', method: 'espresso' },
      [...ESPRESSOS, other],
      (brew) => brew.source(other),
    );

    expect(found.length).toBe(11);
    expect(rows(found).at(-1)).toBe(
      '25.09.: Bean brazil · 18 g · Mahlgrad 14 Klicks',
    );
    expect(found.at(-1).said).toBe(
      'Bean brazil, Dosis 18 Gramm, Mahlgrad 14 Klicks',
    );
  });

  it('say both units where they are not the same', () => {
    const { ML } = BREW_QUANTITY_TYPES_ENUM;
    const brews = [brewAt(MORNING, { ...BREWS[3], brew_quantity_type: ML })];
    expect(rows(choices({ by: 'method', method: 'v60' }, brews))[0]).toContain(
      '16 g 260 ml',
    );
  });
});
