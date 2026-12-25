import { TestBed } from '@angular/core/testing';

import { Announcer } from '../../../../services/a11y/announcer.service';
import { advance, useFakeClock } from '../../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormView } from '../brew-form-view';
import { BrewNewPage } from '../brew-new.page';
import type { ToldAs } from '../told';
import { OpenedForm } from './opened-form';

describe('a weight taken from the scale', () => {
  let form: OpenedForm<BrewNewPage>;
  let said: jasmine.Spy;

  // Like the last brew, a filter with 16 g and 260 g of water.
  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage);
    said = spyOn(TestBed.inject(Announcer), 'announce');
    await form.filled();
  });
  afterEach(() => form.close());

  async function take(asked: Partial<ToldAs<'take'>>): Promise<void> {
    form.get(BrewFormActions).run({
      do: 'take',
      field: 'grind_weight',
      from: 'scale',
      ...asked,
    });
    await form.drawn();
  }

  it('is what lies there now, and is said', async () => {
    form.session.send({ onScale: 17.6 });
    await take({ field: 'grind_weight' });
    expect(form.number('Dose').value).toBe('17,6');
    expect(form.brew.shown().from.grind_weight).toBe('device');

    form.session.send({ onScale: 251.3 });
    await take({ field: 'brew_quantity' });
    expect(form.number('Amount of water').value).toBe('251,3');

    expect(said.calls.allArgs().flat()).toEqual([
      'Dose: 17,6 grams',
      'Amount of water: 251,3 grams',
    ]);
  });

  it('leaves what stands there as long as the scale tells nothing', async () => {
    form.session.send({ weight: 12 });
    await take({});
    expect(form.number('Dose').value).toBe('16');
    expect(said).not.toHaveBeenCalled();
  });

  it('is neither for one bean of several nor for what came out, which know what else stood there', async () => {
    form.session.send({ onScale: 17.6 });
    await take({ bean: 1 });
    await take({ field: 'brew_beverage_quantity' });
    expect(form.number('Dose').value).toBe('16');
    expect(said).not.toHaveBeenCalled();
  });

  describe('while nothing lies there', () => {
    useFakeClock();

    it('changes nothing, and shows for a moment what the scale does', async () => {
      const shown = () => form.get(BrewFormView).recipe().dose?.scaleShows;
      for (const [onScale, reading] of [
        [0, '0 g'],
        [-0.3, '0 g'],
        // A cup was lifted off.
        [-84.2, '-84 g'],
      ] as const) {
        form.session.send({ onScale });
        await take({});
        expect(form.number('Dose').value).toBe('16');
        expect(shown()).toBe(reading);
        expect(said.calls.mostRecent().args[0]).toBe(
          `Scale shows ${reading}: nothing taken`,
        );
      }
      expect(
        form.get(BrewFormView).recipe().target?.scaleShows,
      ).toBeUndefined();

      form.session.send({ onScale: 17.6 });
      await take({});
      expect(shown()).toBeUndefined();

      form.session.send({ onScale: 0 });
      await take({});
      await advance(5000);
      expect(shown()).toBeUndefined();
    });
  });
});
