import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { BrewAction } from '../../../../brew-session/brew-session';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import {
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { shotOf } from '../../../../test-utils/stand-in-session';
import { BrewFormSave } from '../brew-form-save';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { DOUBLE_TAP_SWITCH } from '../double-tap';
import { OpenedForm } from './opened-form';

const STARTED = 'Started';

describe('the double tap of VoiceOver in the form of a brew', () => {
  let form: OpenedForm<BrewNewPage | BrewStoredPage>;
  let said: string[];
  /** What the phone was told, whether it is to hand the double tap over. */
  let switched: boolean[];

  beforeEach(() => {
    runFramesAtOnce();
    said = [];
    switched = [];
    TestBed.overrideProvider(TextToSpeechService, {
      useValue: { speakInFull: (text: string) => said.push(text) },
    });
    TestBed.overrideProvider(DOUBLE_TAP_SWITCH, {
      useValue: {
        setEnabled: ({ enabled }: { enabled: boolean }) => {
          switched.push(enabled);
          return Promise.resolve();
        },
      },
    });
  });

  afterEach(() => form.close());

  const open = async (
    page: Type<BrewNewPage | BrewStoredPage> = BrewNewPage,
    inputs: Record<string, unknown> = {},
    settings: Record<string, unknown> = {},
  ) => {
    const stored = kitchen();
    form = new OpenedForm(page, inputs, {
      ...stored,
      settings: { ...stored.settings, ...settings },
    });
    await form.filled();
  };
  const openAt = (method: string, settings = {}) =>
    open(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: method } } },
      settings,
    );
  const doubleTap = async () => {
    window.dispatchEvent(new Event('voiceOverMagicTap'));
    await form.drawn();
  };
  const tapMainKey = async () => {
    form.find('app-brew-bar .main').click();
    await form.drawn();
  };
  const offer = (...offers: BrewAction[]) =>
    form.session.offers.set(new Set(offers));

  describe('does what the main key does', () => {
    const CASES: readonly {
      readonly when: string;
      readonly given: () => void;
      readonly presses: BrewAction[];
    }[] = [
      { when: 'before the brew', given: () => undefined, presses: ['start'] },
      {
        when: 'where the first weight starts it',
        given: () => offer('start', 'waitForScale'),
        presses: ['waitForScale'],
      },
      {
        when: 'where it is started at the machine',
        given: () => offer('waitForMachine'),
        presses: ['waitForMachine'],
      },
      {
        when: 'while it waits for the scale',
        given: () => form.session.wait('scale'),
        presses: ['startNow'],
      },
      {
        when: 'while it waits for the machine',
        given: () => form.session.wait('machine'),
        presses: ['startNow'],
      },
      {
        when: 'while it starts, which is nothing',
        given: () => form.session.state.set({ phase: 'starting' }),
        presses: [],
      },
      {
        when: 'while it runs',
        given: () => form.session.start(),
        presses: ['finish'],
      },
    ];

    for (const { when, given, presses } of CASES) {
      it(when, async () => {
        await open();
        given();
        await form.drawn();
        const { pressed } = form.session;

        await tapMainKey();
        const byKey = pressed.splice(0);
        await doubleTap();

        expect(byKey).withContext('by the key').toEqual(presses);
        expect(pressed).toEqual(presses);
      });
    }

    it('after the brew', async () => {
      await open();
      form.session.load(shotOf({ measured: { beverage: 36.4 } }));
      await form.drawn();
      const save = spyOn(form.get(BrewFormSave), 'save');

      await tapMainKey();
      expect(save).toHaveBeenCalledTimes(1);
      await doubleTap();
      expect(save).toHaveBeenCalledTimes(2);
    });

    it('with a number that somebody still types in', async () => {
      await open();
      const input = document.createElement('input');
      form.find('ion-content').append(input);
      input.focus();
      let pressedBefore: BrewAction[] | undefined;
      input.addEventListener('blur', () => {
        pressedBefore ??= [...form.session.pressed];
      });

      await doubleTap();

      expect(pressedBefore).toEqual([]);
      expect(form.session.pressed).toEqual(['start']);
    });
  });

  describe('says what has come of it', () => {
    it('once the brew has begun', async () => {
      await open();

      await doubleTap();
      expect(said).toEqual([]);

      form.session.start();
      expect(said).toEqual([STARTED]);
    });

    it('but leaves it to the wait for the machine to say what to do there', async () => {
      await open();
      offer('waitForMachine');
      await form.drawn();

      await doubleTap();
      form.session.wait('machine');
      form.session.start('machine');

      expect(said).toEqual([]);
    });

    it('with time and beverage of an espresso', async () => {
      await openAt('espresso');
      form.session.start();
      form.session.clock.set({ seconds: 28, milliseconds: 0 });

      await doubleTap();
      form.session.stop({ measured: { beverage: 36.42 } });

      expect(said).toEqual(['Stopped at 0:28, 36.4 grams']);
    });

    it('with time and water of a filter', async () => {
      await openAt('v60');
      form.session.start();
      form.session.clock.set({ seconds: 165, milliseconds: 0 });

      await doubleTap();
      form.session.stop({ measured: { water: 250.3, beverage: 220 } });

      expect(said).toEqual(['Stopped at 2:45, 250.3 grams']);
    });

    it('in whole grams where the user has chosen them', async () => {
      await openAt('espresso', { text_to_speech_whole_grams: true });
      form.session.start();

      await doubleTap();
      form.session.stop({ measured: { beverage: 36.6 } });

      expect(said).toEqual(['Stopped at 0:00, 37 grams']);
    });

    it('with the time alone where nobody weighs', async () => {
      await open();
      form.session.start();

      await doubleTap();
      form.session.stop();

      expect(said).toEqual(['Stopped at 0:00']);
    });

    it('and nothing of what others have started or ended', async () => {
      await open();

      form.session.start('scaleWeight');
      form.session.stop({ stoppedBy: 'weightReached' });

      expect(said).toEqual([]);
    });
  });

  it('saves no brew that has ended by itself a moment before', async () => {
    const now = spyOn(Date, 'now').and.returnValue(1_000_000);
    await openAt('espresso');
    const save = spyOn(form.get(BrewFormSave), 'save');
    form.session.start();
    form.session.stop({
      stoppedBy: 'weightReached',
      measured: { beverage: 36.4 },
    });

    now.and.returnValue(1_002_900);
    await doubleTap();
    expect(save).not.toHaveBeenCalled();
    expect(said).toEqual(['Stopped at 0:00, 36.4 grams']);

    now.and.returnValue(1_003_100);
    await doubleTap();
    expect(save).toHaveBeenCalledTimes(1);
  });

  describe('does nothing', () => {
    it('while something lies over the form', async () => {
      await open();
      form.element.setAttribute('inert', '');

      await doubleTap();

      expect(form.session.pressed).toEqual([]);
    });

    it('while the brew is saved', async () => {
      await open();
      form.find('app-brew-form').setAttribute('inert', '');

      await doubleTap();

      expect(form.session.pressed).toEqual([]);
    });

    it('once the form has closed', async () => {
      await open();
      const { pressed } = form.session;
      form.close();

      window.dispatchEvent(new Event('voiceOverMagicTap'));

      expect(pressed).toEqual([]);
    });

    it('in a stored brew', async () => {
      const brew = brewAt(50, {}) as unknown as IBrew;
      await open(BrewStoredPage, { brew });

      await doubleTap();

      expect(form.session.pressed).toEqual([]);
      expect(switched).toEqual([]);
    });
  });

  it('ends a brew below a sheet that leaves its bar in use', async () => {
    await open();
    form.session.start();
    form.find('ion-content').setAttribute('inert', '');

    await doubleTap();

    expect(form.session.pressed).toEqual(['finish']);
  });

  it('is switched on at the phone with the form, and off with it', async () => {
    await open();
    expect(switched).toEqual([true]);

    form.close();

    expect(switched).toEqual([true, false]);
  });
});
