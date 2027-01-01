import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIImage } from '../../../../services/uiImage';
import {
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { shotOf } from '../../../../test-utils/stand-in-session';
import { AutomaticSave } from '../automatic-save';
import { BrewFormActions } from '../brew-form-actions';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import type { Told } from '../told';
import { OpenedForm } from './opened-form';

type Page = BrewNewPage | BrewStoredPage;

const STORED = brewAt(50, {
  bean: 'kenya',
  method_of_preparation: 'espresso',
  mill: 'niche',
}) as unknown as IBrew;

const SECONDS = 5;

const SAVE_IN_BAR = 'app-brew-bar [data-action="save"]';

describe('a brew that saves itself', () => {
  let form: OpenedForm<Page>;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => {
    form.close();
    discardPendingTimers();
    uninstallFakeClock();
  });

  const open = async (
    settings: object = {},
    page: Type<Page> = BrewNewPage,
    inputs = {},
  ) => {
    const stored = kitchen();
    form = new OpenedForm<Page>(page, inputs, {
      ...stored,
      settings: {
        ...stored.settings,
        brew_save_automatic_active: true,
        brew_save_automatic_active_delay: SECONDS,
        ...settings,
      } as never,
    });
    await form.filled();
    installFakeClock();
  };
  const brews = async () => {
    form.session.start();
    await advance();
    form.session.stop({ measured: { beverage: 36 } });
    await advance();
  };
  const left = () => form.get(AutomaticSave).secondsLeft();
  const ways = () => form.stores.tried.map(({ way }) => way);

  it('does so once its seconds have run out after the shot', async () => {
    await open();
    expect(left()).toBeUndefined();

    await brews();
    const counted: (number | undefined)[] = [left()];
    for (let second = 1; second < SECONDS; second++) {
      await advance(1000);
      counted.push(left());
    }
    expect(counted).toEqual([5, 4, 3, 2, 1]);
    expect(ways()).toEqual([]);

    await advance(1000);
    expect(left()).toBeUndefined();
    expect(ways()).toEqual(['automatic']);
    await advance(1000);
    expect(form.closed).toBe(1);

    await advance(60_000);
    expect(ways()).toEqual(['automatic']);
  });

  it('is said once, as the seconds begin to run', async () => {
    await open();
    const said: string[] = [];
    spyOn(form.get(Announcer), 'announce').and.callFake(
      (text) => said.push(text) > 0,
    );

    await brews();
    await advance(3000);

    expect(said).toEqual(['The brew is saved in 5 seconds']);
  });

  describe('does not so', () => {
    it('where the user has not set it', async () => {
      await open({ brew_save_automatic_active: false });
      await brews();
      expect(left()).toBeUndefined();
    });

    it('where it is a stored one that is recorded anew', async () => {
      await open({}, BrewStoredPage, { brew: STORED });
      form.session.reset();
      await brews();
      expect(left()).toBeUndefined();
    });

    it('where it is saved already as it runs', async () => {
      await open();
      form.session.start();
      form.session.stop({ stoppedBy: 'saving' });
      expect(left()).toBeUndefined();
    });

    it('with a shot that was taken over, which nobody has seen end', async () => {
      await open();
      form.session.load(shotOf({ measured: { beverage: 36 } }));
      await advance(1000);
      expect(left()).toBeUndefined();
    });

    it('while somebody takes a photo, which the brew would be stored without', async () => {
      await open();
      const images = TestBed.inject(UIImage);
      let choose: () => void;
      spyOn(images as never, 'chooseSource' as never).and.returnValue(
        new Promise<void>((resolve) => (choose = resolve)) as never,
      );
      form.session.start();
      await advance();
      const picked = images.pickPhotos();

      form.session.stop();
      await advance(60_000);
      expect([left(), ways()]).toEqual([undefined, []]);

      choose();
      await picked;
      expect(images.isPicking()).toBeFalse();
    });

    it('while somebody types, nor later', async () => {
      await open();
      form.session.start();
      await advance();
      const dose = form.number('Dose');
      dose.focus();
      await advance();

      form.session.stop();
      expect(left()).toBeUndefined();
      dose.blur();
      await advance(60_000);

      expect([left(), ways()]).toEqual([undefined, []]);
    });
  });

  describe('does not so any more', () => {
    const tell = (told: Told) => form.get(BrewFormActions).run(told);
    const key = (name: string) => () =>
      form
        .find('app-form-foot')
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: name, bubbles: true }),
        );
    const ENDS: Readonly<Record<string, () => unknown>> = {
      'after "Not yet"': () => tell({ do: 'notYet' }),
      'once a value is entered': () =>
        tell({ do: 'enter', field: 'note', text: 'sweet' }),
      'once a field has the focus': () => form.number('Dose').focus(),
      'once somebody taps in it, whatever that opens': () =>
        form.find('app-result-plate').click(),
      'once a key is pressed, as on the way to the stars': key('Tab'),
      'once it goes on': () => form.session.resume(),
      'once it is thrown away': () => form.session.reset(),
      'once somebody leaves': () => tell({ do: 'close' }),
      'while a sheet or the live view lies over it': () =>
        form.find('ion-content').setAttribute('inert', ''),
    };

    for (const [when, end] of Object.entries(ENDS)) {
      it(when, async () => {
        await open();
        await brews();
        await advance(2000);
        expect(left()).toBe(3);

        end();
        await advance(1000);
        expect(left()).toBeUndefined();
        form.find('ion-content').removeAttribute('inert');
        await advance(60_000);

        expect(ways()).toEqual([]);
      });
    }
  });

  it('begins to count anew when it has gone on and ends once more', async () => {
    await open();
    await brews();
    await advance(3000);
    form.session.resume();
    await advance(20_000);
    expect(left()).toBeUndefined();

    form.session.stop();
    expect(left()).toBe(5);
    await advance(5000);

    expect(ways()).toEqual(['automatic']);
  });

  it('is saved once by hand with "Save now", and is not counted any more', async () => {
    await open();
    await brews();
    await advance(1000);

    form.find(SAVE_IN_BAR).click();
    await advance(60_000);

    expect(ways()).toEqual(['byHand']);
    expect(form.closed).toBe(1);
  });

  it('keeps the words of its key until the form is gone', async () => {
    await open();
    const words = () => form.find(SAVE_IN_BAR).textContent.trim();
    await brews();
    expect(words()).toBe('Save now');

    await advance(SECONDS * 1000);

    expect(form.find('app-brew-form').inert).toBeTrue();
    expect(words()).toBe('Save now');
  });

  it('stays open where it cannot be stored, and is not tried again by itself', async () => {
    await open();
    form.stores.writes = () => Promise.resolve(false);
    await brews();
    await advance(60_000);

    expect(ways()).toEqual(['automatic']);
    expect([form.closed, left()]).toEqual([0, undefined]);
  });
});
