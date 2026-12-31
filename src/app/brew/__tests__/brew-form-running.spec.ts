import { kitchen } from '../../../test-utils/brew-form-data';
import { BrewFormHarness } from '../../../test-utils/brew-form-harness';
import { itKnownWrong } from '../../../test-utils/known-wrong';

/** What can be entered into the form while its brew runs. */
describe('The form of a brew that runs', () => {
  let form: BrewFormHarness;

  beforeEach(async () => {
    form = new BrewFormHarness();
    await form.store(kitchen());
    await form.open({ preparation: 'V60' });
    await form.tap('Start timer');
    await form.wait(3000);
  });

  afterEach(() => form.close());

  it('takes numbers and notes, and the clock goes on', async () => {
    const { fields } = form;

    await fields.type('Dose (g)', '18,5');
    await fields.type('Brew Temperature', '93');
    await fields.type('Notes', 'Poured too fast');
    await form.wait(2000);
    await form.tap('Done');

    expect(await form.save()).toEqual(
      jasmine.objectContaining({
        grind_weight: 18.5,
        brew_temperature: 93,
        note: 'Poured too fast',
        brew_time: 5,
      }),
    );
  });

  for (const field of ['Bean Type', 'Preparation', 'Grinder']) {
    itKnownWrong(
      `lets nobody choose another one: ${field}`,
      'it can be chosen while the brew is recorded',
      async () => {
        expect(await form.fields.locked(field)).toBeTrue();
      },
    );
  }
});
