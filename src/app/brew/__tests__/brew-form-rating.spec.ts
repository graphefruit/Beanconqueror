import { kitchen, withBrew } from '../../../test-utils/brew-form-data';
import {
  BrewFormHarness,
  StoredForBrewing,
} from '../../../test-utils/brew-form-harness';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { STORED_BREW } from '../../../test-utils/stored-entries';

/** Scales a person can set, each with a rating only it can give. */
const SCALES = [
  { scale: 'five stars', max: 5, step: 1, rating: 4 },
  { scale: 'five half stars', max: 5, step: 0.5, rating: 3.5 },
  { scale: 'ten points', max: 10, step: 1, rating: 7 },
  { scale: 'ten points in tenths', max: 10, step: 0.1, rating: 7.3 },
  { scale: 'a hundred points', max: 100, step: 1, rating: 85 },
];

/**
 * A brew is rated on the scale of the settings. How the form asks for it,
 * with stars, steps or a slider, is up to the form.
 */
describe('The rating of a brew', () => {
  let form: BrewFormHarness;
  let stored: StoredForBrewing;

  beforeEach(() => {
    form = new BrewFormHarness();
    stored = kitchen();
  });

  afterEach(() => form.close());

  /** Opens the form of a stored brew with this rating. */
  async function edit(rating: number): Promise<void> {
    const brew = { method_of_preparation: 'V60', rating };
    await form.store(withBrew(stored, brew));
    await form.open({ edit: STORED_BREW });
  }

  for (const { scale, max, step, rating } of SCALES) {
    it(`is given on ${scale}, up to the top of the scale`, async () => {
      stored.settings.brew_rating = max;
      stored.settings.brew_rating_steps = step;
      await form.store(stored);
      await form.open();

      await form.fields.rate(max);
      expect(await form.fields.rating()).toBe(max);
      await form.fields.rate(rating);
      expect(await form.fields.rating()).toBe(rating);

      expect((await form.save()).rating).toBe(rating);
    });
  }

  it('is another one where somebody gave none than where nobody was asked', async () => {
    await form.store(stored);
    await form.open();
    expect(await form.fields.rating()).toBe(0);

    await form.fields.rate('none');
    expect(await form.fields.rating()).toBe('none');

    expect((await form.save()).rating).toBe(-1);
  });

  for (const [what, rating, shown] of [
    ['none', -1, 'none'],
    ['no rating yet', 0, 0],
    ['a rating above a scale that was lowered since', 8, 8],
  ] as const) {
    it(`stays with a stored brew that has ${what}`, async () => {
      await edit(rating);
      expect(await form.fields.rating()).toBe(shown);

      await form.fields.type('Notes', 'Sweet');

      expect((await form.save()).rating).toBe(rating);
    });
  }

  itKnownWrong(
    'is said as it is shown, also above the scale',
    'a screen reader says the top of the scale, "5 of 5"',
    async () => {
      await edit(8);

      expect(await form.fields.saidRating()).toContain('8');
    },
  );
});
