import de from '../../../../../assets/i18n/de.json';
import type { IGrindScale } from '../../../../../interfaces/mill/iMill';
import {
  DONE,
  factsOf,
  RUNNING,
  type Given,
} from '../../../../../stores/brews/__tests__/field-facts';
import { OWN, TAKEN } from '../../../../../stores/brews/__tests__/played-brew';
import type { Origin } from '../../../../../stores/brews/brew-draft';
import type { FieldWords } from '../../../../../stores/brews/field-view';
import { fieldView } from '../../../../../stores/brews/field-view-rules';
import { TEXT_SCALE } from '../../../../../stores/mills/grind-scale';
import { fileTranslator } from '../../../../../test-utils/translator';
import {
  earlierGrinds,
  grindView,
  hasEarlier,
  typedGrind,
  type GrindFacts,
} from '../grind-view-rules';
import { COMANDANTE, NICHE } from './example-strip';

const NUMBER: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };
const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const TURNS: IGrindScale = { kind: 'turns', turns: 3, numbers: 10, ticks: 10 };
const MICRON: IGrindScale = { kind: 'micron', step: 10, min: 200, max: 900 };

/** A grind size as it is stored, on a grinder with this scale. */
function facts(
  grind_size: string,
  grindScale: IGrindScale,
  { given, words, origin = TAKEN, ...changes }: Changes = {},
): GrindFacts {
  const written: FieldWords = {
    t: fileTranslator(de),
    language: 'de',
    msDigits: 0,
    grindScale,
    grindAsNumber: false,
    ...words,
  };
  const from = { grind_size: origin };
  return {
    size: fieldView(
      'grind_size',
      factsOf({ values: { grind_size }, from, ...given }),
      written,
    ),
    steps: {},
    isOfOtherBean: false,
    last: [],
    words: written,
    ...changes,
  };
}

interface Changes extends Partial<Omit<GrindFacts, 'words'>> {
  readonly given?: Given;
  readonly words?: Partial<FieldWords>;
  readonly origin?: Origin;
}

describe('the grind size on the plate', () => {
  it('leads with its number, the unit in the place of the name', () => {
    const shown = (grind: string, scale: IGrindScale) => {
      const { size } = grindView(facts(grind, scale));
      return [size.text, size.unit, size.isNamedByUnit];
    };

    expect(shown('14.5', NUMBER)).toEqual(['14,5', undefined, false]);
    expect(shown('24', CLICKS)).toEqual(['24', 'Klicks', true]);
    expect(shown('2.4.7', TURNS)).toEqual(['2.4.7', undefined, false]);
    expect(shown('640', MICRON)).toEqual(['640', 'µm', true]);
  });

  it('is a box with its own name as long as there is none', () => {
    const { size, ownUnit } = grindView(facts('', CLICKS));

    expect(size).toEqual(
      jasmine.objectContaining({
        field: 'grind_size',
        label: 'BREW_DATA_GRIND_SIZE',
        text: '',
        unit: 'Klicks',
        isNamedByUnit: false,
      }),
    );
    expect(ownUnit).toBeUndefined();
  });

  it('has the unit that somebody has written where the grinder has no scale', () => {
    const { size, ownUnit } = grindView(facts('20 Klicks', TEXT_SCALE));

    expect([size.text, size.unit, size.isNamedByUnit]).toEqual([
      '20',
      'Klicks',
      true,
    ]);
    expect(typedGrind('22', ownUnit)).toBe('22 Klicks');
    expect(typedGrind(' 22,5 ', ownUnit)).toBe('22,5 Klicks');
    // What says more than a number is meant as it stands there.
    expect(typedGrind('21 clicks', ownUnit)).toBe('21 clicks');
    expect(typedGrind('etwas unter 20', ownUnit)).toBe('etwas unter 20');
    expect(typedGrind('', ownUnit)).toBe('');
    expect(typedGrind('22', undefined)).toBe('22');
  });

  it('leaves a unit behind that means nothing on its grinder, as a step does', () => {
    const typedOver = (scale: IGrindScale, given?: Given) => {
      const { size, ownUnit } = grindView(
        facts('20 Klicks', scale, { origin: OWN, given }),
      );
      return [size.text, size.unit, typedGrind('15', ownUnit)];
    };

    // It has got a scale since then.
    expect(typedOver(NUMBER)).toEqual(['20', 'Klicks', '15']);
    // Written for another grinder, which had none.
    const grindFor = { name: 'Alte Mühle', scale: TEXT_SCALE };
    for (const scale of [NUMBER, TEXT_SCALE]) {
      expect(typedOver(scale, { grindFor })).toEqual(['20', 'Klicks', '15']);
    }
  });

  it('is typed on the keyboard of words, unless the user wants that for numbers', () => {
    const inWords = (grindAsNumber: boolean) =>
      grindView(facts('24', CLICKS, { words: { grindAsNumber } })).size.inWords;

    expect([inWords(false), inWords(true)]).toEqual([true, false]);
  });

  it('counts, so that its digits can roll the way that a step goes', () => {
    const number = (grind: string, scale: IGrindScale) =>
      grindView(facts(grind, scale)).size.number;

    expect(number('14.5', NUMBER)).toBe(14.5);
    expect(number('2.4.7', TURNS)).toBe(247);
    expect(number('2.5.0', TURNS)).toBe(250);
    expect(number('20 Klicks', TEXT_SCALE)).toBe(20);
    // Nobody knows how turns go on that no scale explains.
    expect(number('2.4.7', TEXT_SCALE)).toBeUndefined();
    expect(number('', CLICKS)).toBeUndefined();
  });

  it('says how long it gets with a step, so that its place can be as wide all the time', () => {
    const widest = (
      grind: string,
      scale: IGrindScale,
      finer?: string,
      coarser?: string,
    ) => grindView(facts(grind, scale, { steps: { finer, coarser } })).widest;

    expect(widest('14', NUMBER, '13.5', '14.5')).toBe('13,5');
    expect(widest('14.5', NUMBER, '14', '15')).toBe('14,5');
    expect(widest('9.5', NUMBER, '9', '10')).toBe('9,5');
    expect(widest('0', NUMBER, undefined, '0.5')).toBe('0,5');
    expect(widest('2.4.7', TURNS, '2.4.6', '2.4.8')).toBe('2.4.7');
    // The unit follows its number closely, and a sentence has no steps.
    expect(widest('9', CLICKS, '8', '10')).toBeUndefined();
    expect(widest('', NUMBER)).toBeUndefined();
  });

  it('has its grinder, with the burrs as they are chosen, unless the brew has none', () => {
    expect(grindView(facts('24', CLICKS, { mill: COMANDANTE })).mill).toBe(
      COMANDANTE,
    );
    expect('mill' in grindView(facts('24', CLICKS))).toBeFalse();
  });

  it('says where finer and coarser lead, and has no such key at the end of the scale', () => {
    const steps = (
      scale: IGrindScale,
      changes: Pick<Changes, 'steps' | 'given'>,
    ) => {
      const { finer, coarser } = grindView(facts('14', scale, changes));
      return [finer, coarser];
    };

    expect(
      steps(NUMBER, { steps: { finer: '13.5', coarser: '14.5' } }),
    ).toEqual(['13,5', '14,5']);
    expect(steps(CLICKS, { steps: { coarser: '15' } })).toEqual([
      undefined,
      '15 Klicks',
    ]);
    expect(steps(TURNS, { steps: { finer: '2.4.6' } })).toEqual([
      '2.4.6, Umdrehung 2, Zahl 4, Strich 6',
      undefined,
    ]);
  });
});

describe('the earlier grind sizes of a bean', () => {
  const last = (scale: IGrindScale, ...stored: string[]) =>
    earlierGrinds(facts('', scale, { last: stored })).last;

  it('are their numbers, said with what they are counted in and handed on as they are stored', () => {
    expect(last(CLICKS, '23', '25 Klicks')).toEqual([
      { text: '23', said: '23 Klicks', stored: '23' },
      { text: '25', said: '25 Klicks', stored: '25 Klicks' },
    ]);
    expect(last(NUMBER, '14.5')).toEqual([
      { text: '14,5', said: '14,5', stored: '14.5' },
    ]);
    expect(last(MICRON, '600')[0].said).toBe('600 Mikrometer');
  });

  it('are read as they were written where no scale explains them', () => {
    expect(last(TEXT_SCALE, '19 Klicks', 'etwas unter 4')).toEqual([
      { text: '19', said: '19 Klicks', stored: '19 Klicks' },
      { text: 'etwas unter 4', said: 'etwas unter 4', stored: 'etwas unter 4' },
    ]);
    // On a grinder that counts in clicks this is no setting.
    expect(last(CLICKS, '24,5')[0]).toEqual({
      text: '24,5',
      said: '24,5',
      stored: '24,5',
    });
  });

  it('say where there is none that the one that is set comes from another bean', () => {
    const isSaid = (changes: Changes) =>
      earlierGrinds(facts('14.5', NUMBER, changes)).isOfOtherBean;

    expect(isSaid({ isOfOtherBean: true })).toBeTrue();
    expect(isSaid({ isOfOtherBean: true, last: ['12'] })).toBeFalse();
    expect(isSaid({})).toBeFalse();
  });

  it('give way to what there is to say of a size that is for another grinder', () => {
    const of = (name?: string) =>
      grindView(
        facts('13', CLICKS, {
          mill: NICHE,
          last: ['24'],
          steps: { finer: '24', coarser: '24' },
          origin: OWN,
          given: { grindFor: { ...(name && { name }), scale: NUMBER } },
        }),
      );

    expect(of('Niche Zero')).toEqual(
      jasmine.objectContaining({
        hint: 'von dir · für Niche Zero',
        last: [],
        // Both keys lead to the last one on this grinder.
        finer: '24 Klicks',
        coarser: '24 Klicks',
      }),
    );
    expect(of('Niche Zero').size.unit).toBeUndefined();
    // It does not count in the scale of this one, so nothing rolls.
    expect(of('Niche Zero').size.number).toBeUndefined();
    expect(of().hint).toBe('von dir · für eine andere Mühle');
    expect('hint' in grindView(facts('24', CLICKS))).toBeFalse();
  });

  it('are worth a line where there are any, or where one comes from another bean', () => {
    const none = { last: [], isOfOtherBean: false };
    const [one] = last(NUMBER, '14');

    expect(hasEarlier(none)).toBeFalse();
    expect(hasEarlier({ ...none, last: [one] })).toBeTrue();
    expect(hasEarlier({ ...none, isOfOtherBean: true })).toBeTrue();
  });

  it('can be taken in the shot as well, and not after it', () => {
    const count = (given: Given) =>
      earlierGrinds(facts('24', CLICKS, { last: ['23'], given })).last.length;

    expect(count({ state: RUNNING })).toBe(1);
    expect(count({ state: DONE })).toBe(0);
  });
});
