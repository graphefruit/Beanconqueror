import { kitchen } from '../../../test-utils/brew-form-data';
import { BrewFormHarness } from '../../../test-utils/brew-form-harness';
import { needsSetup } from '../brew-screens';

/** Runs with both forms of a brew: the one of today asks first, the new one leads on by itself. */
describe('The form of a brew where something is not set up', () => {
  let form: BrewFormHarness;

  beforeEach(() => (form = new BrewFormHarness()));
  afterEach(() => form.close());

  for (const key of ['beans', 'preparations', 'mills'] as const) {
    it(`opens without ${key} only where it can lead to them`, async () => {
      await form.store({ ...kitchen(), [key]: [] });

      const opened = await form.open();

      expect(opened !== undefined).toBe(!needsSetup);
      expect(form.messages).toEqual(needsSetup ? ['BREW_NEEDS'] : []);
    });
  }
});
