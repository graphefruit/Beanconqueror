import { kitchen } from '../brew-form-data';
import { BrewFormHarness } from '../brew-form-harness';

describe('BrewFormHarness', () => {
  let form: BrewFormHarness;

  beforeEach(async () => {
    form = new BrewFormHarness();
    await form.store(kitchen());
    await form.open({ preparation: 'V60' });
  });

  afterEach(() => form.close());

  describe('once the form has closed', () => {
    const closed = 'The form is not open';
    const steps: readonly [what: string, goOn: () => Promise<unknown>][] = [
      ['taps a button', () => form.tap('Save')],
      ['saves', () => form.save()],
      ['records the brew anew', () => form.recordAnew()],
      ['reads a field', () => form.fields.shown('Notes')],
    ];

    beforeEach(() => form.save());

    for (const [what, goOn] of steps) {
      it(`fails a test that goes on and ${what}`, async () => {
        await expectAsync(goOn()).toBeRejectedWithError(closed);
      });
    }

    it('fails a test that goes on and reads the live view', () => {
      expect(() => form.liveValues()).toThrowError(closed);
    });
  });

  it('goes on in the form that is open when the app opens no second one', async () => {
    await form.fields.type('Notes', 'Sweet');

    expect(await form.open({ preparation: 'Lever' })).toBeUndefined();

    expect(form.messages).toEqual(['TOAST_BREW_ALREADY_OPEN']);
    expect(await form.save()).toEqual(
      jasmine.objectContaining({ method_of_preparation: 'V60', note: 'Sweet' }),
    );
  });
});
