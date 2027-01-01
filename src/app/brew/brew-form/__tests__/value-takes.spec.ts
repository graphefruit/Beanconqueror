import type { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Announcer } from '../../../../services/a11y/announcer.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import type { BrewFieldKey } from '../../../../stores/brews/brew-fields';
import type { FieldView } from '../../../../stores/brews/field-view';
import { fieldView } from '../../../../stores/brews/field-view-rules';
import {
  FakeRefractometer,
  FakeScale,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { advance, useFakeClock } from '../../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormFacts } from '../brew-form-facts';
import { BrewFormSources } from '../brew-form-sources';
import { BrewFormView } from '../brew-form-view';
import { BrewNewPage } from '../brew-new.page';
import { FieldAnswers } from '../field-answers';
import type { ToldAs } from '../told';
import { withAnswers } from '../tool-answers';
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

  it('is for one bean of several what came since the one before', async () => {
    const doses = () =>
      form
        .get(BrewFormView)
        .choices()
        .beans.map(({ amounts }) => amounts.at(-1));
    form.session.send({ onScale: 12 });
    await take({});
    form.get(BrewEntryEditor).addBean('brazil');
    form.session.send({ onScale: 20.5 });
    await take({ bean: 1 });

    expect(doses().map(({ text }) => text)).toEqual(['12', '8,5']);
    expect(doses()[1].note).toContain('12');
    expect(said.calls.mostRecent().args[0]).toContain('8,5');

    // The first one lies below the other.
    await take({ bean: 0 });
    expect(doses().map(({ text }) => text)).toEqual(['12', '8,5']);

    // The cup was emptied, or the scale tared.
    form.session.send({ onScale: 0 });
    form.session.send({ onScale: 11 });
    await take({ bean: 0 });
    expect(doses().map(({ text }) => text)).toEqual(['11', '8,5']);
  });

  it('goes on in the place of a bean that another one has taken, and of one that is back', async () => {
    const editor = form.get(BrewEntryEditor);
    const doses = () =>
      form.brew.entry().draft.values.bean_parts?.map((one) => one.grind_weight);
    form.session.send({ onScale: 10 });
    await take({});
    editor.addBean('brazil');
    form.session.send({ onScale: 18 });
    await take({ bean: 1 });
    expect(doses()).toEqual([10, 8]);

    // It is poured out of the cup, and the other one in.
    editor.chooseBean('sidamo', 1);
    form.session.send({ onScale: 10 });
    form.session.send({ onScale: 19 });
    await take({ bean: 1 });
    expect(doses()).toEqual([10, 9]);

    editor.removeBean(0);
    editor.undoChoice();
    form.session.send({ onScale: 20 });
    await take({ bean: 1 });
    expect(doses()).toEqual([10, 10]);
  });

  it('counts from nothing again once the scale was away', async () => {
    form.session.send({ onScale: 12 });
    await take({});
    form.get(BrewEntryEditor).addBean('brazil');
    form.session.send({ weight: 3 });
    form.session.send({ onScale: 14 });
    await take({ bean: 1 });

    expect(
      form.brew.entry().draft.values.bean_parts?.map((one) => one.grind_weight),
    ).toEqual([12, 14]);
  });

  it('lets its number flash each time that one has come, and only then', async () => {
    TestBed.inject(DeviceState).setScale(new FakeScale('mine'));
    await form.drawn();
    const taps = async () => {
      form.all('.amounts .scale').at(-1).click();
      await form.drawn();
      return form
        .all('.taken')
        .map((number) => number.closest('.amounts') !== null);
    };
    expect(await taps()).toEqual([]);

    form.session.send({ onScale: 0 });
    expect(await taps()).toEqual([]);

    form.session.send({ onScale: 17.6 });
    expect(await taps()).toEqual([true]);
    const times = () =>
      form.get(BrewFormView).choices().beans[0].amounts.at(-1)?.taken;
    const before = times();
    await taps();
    expect(times()).toBeGreaterThan(before);
  });

  describe('while nothing lies there', () => {
    useFakeClock();

    it('changes nothing either as long as the scale sends no weight, and says so', async () => {
      const shown = () =>
        form.get(BrewFormView).choices().beans[0].amounts.at(-1)?.scaleShows;
      form.session.send({ weight: 12 });
      await take({});
      expect(form.number('Dose').value).toBe('16');
      expect(shown()).toBe('–');
      expect(said.calls.allArgs()).toEqual([
        ['Scale sends no weight: nothing taken'],
      ]);

      await advance(5000);
      await form.drawn();
      expect(shown()).toBeUndefined();
    });

    it('changes nothing, and shows for a moment what the scale does', async () => {
      const shown = () =>
        form.get(BrewFormView).choices().beans[0].amounts.at(-1)?.scaleShows;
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
      await form.drawn();
      expect(shown()).toBeUndefined();
    });
  });

  describe('of what came out', () => {
    const beverage = () => field(form, 'brew_beverage_quantity');

    async function standsIn(vessel: object): Promise<void> {
      const { equipment } = TestBed.inject(BrewFormSources);
      const jug = { name: 'Jug', config: { uuid: 'jug' }, ...vessel };
      (equipment as WritableSignal<unknown>).set({
        waters: [],
        vessels: [jug],
      });
      form.get(BrewEntryEditor).put('vessel', { vessel: 'jug' });
      await form.drawn();
    }

    it('is less its vessel, and says so as long as that number stands there', async () => {
      await standsIn({ weight: 238 });
      form.session.send({ onScale: 459.5 });

      await take({ field: 'brew_beverage_quantity' });

      expect(beverage()).toEqual(
        jasmine.objectContaining({
          text: '221,5',
          from: 'device',
          note: 'Vessel 238 g subtracted',
        }),
      );
      expect(said.calls.allArgs()).toEqual([
        ['Beverage quantity: 221,5 grams, Vessel 238 g subtracted'],
      ]);

      form.get(BrewEntryEditor).type('brew_beverage_quantity', '220');
      expect(beverage().note).toBeUndefined();
    });

    it('is all of it where the scale was tared with the vessel on it', async () => {
      await standsIn({ weight: 238 });
      form.session.isTaredWithLoad = true;
      form.session.send({ onScale: 221.5 });

      await take({ field: 'brew_beverage_quantity' });

      expect(beverage().text).toBe('221,5');
      expect(beverage().note).toBe('Tared at the start, vessel not subtracted');
    });

    it('is all of it without a vessel, and there is nothing more to say', async () => {
      form.session.send({ onScale: 221.5 });

      await take({ field: 'brew_beverage_quantity' });

      expect(beverage().text).toBe('221,5');
      expect(beverage().note).toBeUndefined();
      expect(said.calls.allArgs()).toEqual([
        ['Beverage quantity: 221,5 grams'],
      ]);
    });

    it('says nothing any more in the next brew, whatever was taken before', async () => {
      await standsIn({ weight: 238 });
      form.session.send({ onScale: 459.5 });
      await take({ field: 'brew_beverage_quantity' });

      form.get(BrewEntryEditor).beginAnew();
      form.session.send({ onScale: 221.5 });
      form.get(BrewEntryEditor).type('brew_beverage_quantity', '221,5');

      expect(beverage().text).toBe('221,5');
      expect(beverage().note).toBeUndefined();
    });
  });

  describe('where somebody has the app speak', () => {
    let spoken: jasmine.Spy;

    beforeEach(() => {
      const speech = TestBed.inject(TextToSpeechService);
      Object.assign(speech, { available: true });
      spoken = spyOn(speech, 'speakInFull');
      const { settings } = TestBed.inject(BrewFormSources);
      (settings as WritableSignal<object>).update((before) => ({
        ...before,
        text_to_speech_active: true,
        text_to_speech_whole_grams: true,
      }));
    });

    it('is said aloud, in whole grams where these are chosen, and by nobody else', async () => {
      form.session.send({ onScale: 17.6 });
      for (const field of [
        'grind_weight',
        'bean_weight_in',
        'brew_quantity',
      ] as const) {
        await take({ field });
      }

      expect(spoken.calls.allArgs().flat()).toEqual([
        'Dose: 18 grams',
        'Bean weight: 18 grams',
        'Amount of water: 18 grams',
      ]);
      expect(said).not.toHaveBeenCalled();
    });

    it('is not said aloud for what came out, only to a screen reader', async () => {
      form.session.send({ onScale: 221.5 });
      await take({ field: 'brew_beverage_quantity' });

      expect(spoken).not.toHaveBeenCalled();
      expect(said).toHaveBeenCalledTimes(1);
    });
  });
});

describe('what the refractometer reads', () => {
  let form: OpenedForm<BrewNewPage>;
  let said: jasmine.Spy;
  let device: FakeRefractometer;

  const tds = () => field(form, 'tds');
  const reads = (percent: number) => {
    device.setTdsReading(percent);
    device.resultEvent.emit(null);
  };
  const ask = () =>
    form
      .get(BrewFormActions)
      .run({ do: 'take', field: 'tds', from: 'refractometer' });

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage);
    said = spyOn(TestBed.inject(Announcer), 'announce');
    device = new FakeRefractometer();
    TestBed.inject(DeviceState).setRefractometerDevice(device);
    await form.filled();
  });
  afterEach(() => form.close());

  it('comes into its field, which says that it waits for it', async () => {
    ask();
    expect(tds().isReading).toBeTrue();

    reads(1.38);
    await form.drawn();

    expect(tds()).toEqual(
      jasmine.objectContaining({ text: '1,38', from: 'device' }),
    );
    expect(tds().isReading).toBeUndefined();
    expect(said.calls.allArgs()).toEqual([
      ['Refractometer is reading'],
      ['TDS: 1,38 percent'],
    ]);
    // It stands where somebody looks, so no message has to tell of it.
    expect(form.messages.texts).toEqual([]);
  });

  it('comes with a message where it was read at the device itself', async () => {
    reads(1.42);
    await form.drawn();

    expect(tds().text).toBe('1,42');
    expect(form.messages.texts).toEqual(['REFRACTOMETER.READ_END']);
    expect(form.messages.above).toEqual([form.find('app-form-foot')]);
  });

  it('is none of this brew while that is to be weighed or runs, or has no place for it', async () => {
    form.session.sources.set(sourcesWith({ scale: true }));
    reads(1.42);
    form.session.start();
    reads(1.43);
    form.session.stop();
    await form.drawn();
    expect(form.brew.shown().values.tds).toBe(0);

    reads(1.44);
    expect(form.brew.shown().values.tds).toBe(1.44);
    expect(form.messages.texts.length).toBe(1);
  });

  describe('or does not', () => {
    useFakeClock();
    // A change that is still to be drawn leaves a timer behind.
    afterEach(() => form.drawn());

    it('is said after five seconds, until something else stands in the field', async () => {
      ask();
      await advance(5000);

      expect(tds().isReading).toBeUndefined();
      expect(tds().hint).toBe('Refractometer does not answer');
      expect(said.calls.allArgs()).toEqual([
        ['Refractometer is reading'],
        ['Refractometer does not answer'],
      ]);

      form.get(BrewEntryEditor).type('tds', '1,4');
      await advance();
      expect(tds().hint).toBeUndefined();
    });

    it('is nothing to the brew that was begun anew since it was asked', async () => {
      ask();
      form.get(BrewEntryEditor).type('note', 'sour');
      form.get(BrewEntryEditor).beginAnew();
      await advance();
      reads(1.38);
      await advance();
      expect(form.brew.shown().values.tds).toBe(0);

      ask();
      form.get(BrewEntryEditor).type('note', 'sweet');
      form.get(BrewEntryEditor).beginAnew();
      await advance(5000);
      expect(tds().hint).toBeUndefined();

      // What is read from then on is of this one.
      reads(1.4);
      await advance();
      expect(form.brew.shown().values.tds).toBe(1.4);
    });

    it('is said no more once it is asked again, and a second tap asks nobody', async () => {
      const asked = spyOn(device, 'requestRead');
      ask();
      await advance(5000);
      ask();
      ask();

      expect(tds().hint).toBeUndefined();
      expect(tds().isReading).toBeTrue();
      expect(asked).toHaveBeenCalledTimes(2);

      await advance(5000);
      expect(tds().hint).toBe('Refractometer does not answer');
    });
  });
});

/** A field as the form gives it to its cards, whatever card it stands in. */
function field(form: OpenedForm<BrewNewPage>, key: BrewFieldKey): FieldView {
  return withAnswers(
    fieldView(
      key,
      form.get(BrewFormFacts).now(),
      form.get(BrewFormFacts).words(),
    ),
    form.get(FieldAnswers).now(),
  );
}
