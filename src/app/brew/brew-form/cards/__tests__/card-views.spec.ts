import type {
  BrewCard,
  BrewFieldKey,
} from '../../../../../stores/brews/brew-fields';
import type { FieldView } from '../../../../../stores/brews/field-view';
import { BEVERAGE, TDS, WATER } from '../../fields/__tests__/example-fields';
import { cardViews, offersUnits } from '../card-views';

const viewsOf = (...views: readonly FieldView[]) =>
  new Map<BrewFieldKey, FieldView>(views.map((view) => [view.key, view]));

describe('the way to the units of the amounts and their calculator', () => {
  const FIELDS = viewsOf(BEVERAGE, TDS, WATER);

  /** The cards that end with it. */
  function endsWithIt(
    done: boolean,
    filled: readonly BrewCard[] = [],
    offers = true,
  ): readonly BrewCard[] {
    return cardViews(FIELDS, {
      done,
      stored: false,
      severalBeans: false,
      grindInWords: false,
      firstRecipe: false,
      leadsToAmount: false,
      timeSet: false,
      filled: new Set(filled),
      workedOut: [],
      offersUnits: offers,
    })
      .filter(({ endsWithUnits }) => endsWithUnits)
      .map(({ card }) => card);
  }

  it('is there while one of the fields can use it', () => {
    expect(offersUnits(FIELDS)).toBeTrue();
    expect(offersUnits(viewsOf(TDS, WATER))).toBeFalse();
    expect(offersUnits(viewsOf({ ...BEVERAGE, tools: ['scale'] }))).toBeFalse();
  });

  it('ends the card of the result, and that of the curve once the results stand there', () => {
    expect(endsWithIt(false)).toEqual(['result']);
    expect(endsWithIt(true)).toEqual(['result']);
    expect(endsWithIt(true, ['graph'])).toEqual(['graph']);
  });

  it('ends no card while nobody can use it', () => {
    expect(endsWithIt(true, ['graph'], false)).toEqual([]);
  });
});
