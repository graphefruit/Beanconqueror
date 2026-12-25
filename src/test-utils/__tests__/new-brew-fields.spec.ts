import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { OpenedForm } from '../../app/brew/brew-form/__tests__/opened-form';
import { BrewEntryEditor } from '../../app/brew/brew-form/brew-entry-editor';
import { BrewFormSheets } from '../../app/brew/brew-form/brew-form-sheets';
import { BrewNewPage } from '../../app/brew/brew-form/brew-new.page';
import { DrawnSheets } from '../../app/brew/sheets/__tests__/drawn-sheets';
import { Announcer } from '../../services/a11y/announcer.service';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../fake-clock';
import { runFramesAtOnce } from '../frames-at-once';
import { NewBrewFields } from '../new-brew-fields';

describe('NewBrewFields', () => {
  let form: OpenedForm<BrewNewPage>;
  let fields: NewBrewFields;
  let chosen: (readonly string[])[];
  let sheets: DrawnSheets;

  beforeEach(async () => {
    runFramesAtOnce();
    sheets = new DrawnSheets();
    TestBed.overrideProvider(ModalController, { useValue: sheets });
    form = new OpenedForm(BrewNewPage);
    // What is said waits for its turn, longer than a case.
    spyOn(TestBed.inject(Announcer), 'announce');
    await form.filled();
    installFakeClock();
    chosen = [];
    fields = new NewBrewFields({
      form: () => form.element,
      chosen: (names) => chosen.push(names),
    });
  });

  afterEach(async () => {
    sheets.clear();
    form.close();
    await advance();
    discardPendingTimers();
    uninstallFakeClock();
  });

  it('calls them as the tests do, also where their unit stands behind the number now', async () => {
    const names = await fields.names();

    expect(names).toEqual(
      jasmine.arrayContaining([
        'Bean weight (g)',
        'Grind Speed (rpm)',
        'Total dissolved solids %',
        'Brew time',
      ]),
    );
    expect(names).not.toContain('Bean weight');
  });

  it('types in place of what stands in one, and leaves it', async () => {
    const SPEED = 'Grind Speed (rpm)';
    expect(await fields.empty(SPEED)).toBeTrue();
    expect(await fields.shown(SPEED)).toBe('–');

    await fields.type(SPEED, '900');

    expect(await fields.shown(SPEED)).toBe('900');
    expect(form.brew.asBrew().mill_speed).toBe(900);
    await fields.type(SPEED, '');
    expect(await fields.empty(SPEED)).toBeTrue();
  });

  it('enters a time, takes it as it is and deletes it', async () => {
    const TIME = 'Grind Time';
    await fields.setTime(TIME, '0:12');
    await fields.confirmTime(TIME);
    await fields.tapTimeTwice(TIME);
    expect(form.brew.asBrew().mill_timer).toBe(12);

    await fields.deleteTime(TIME);

    expect(await fields.empty(TIME)).toBeTrue();
    expect(form.brew.asBrew().mill_timer).toBe(0);
  });

  it('knows on what a field is typed, and what the phone does with a text', async () => {
    expect(await fields.keyboard('Grind Speed (rpm)')).toBe('decimal');
    expect(await fields.keyboard('Coffee Type')).toBe('');
    expect(await fields.writing('Notes')).toEqual({
      capitals: 'sentences',
      corrected: true,
      spellchecked: true,
      grows: true,
    });
    expect((await fields.writing('Coffee Type')).grows).toBeFalse();
  });

  it('taps a field that is chosen, and answers what that opens', async () => {
    await form.brews({});
    const tapped = spyOn(form.get(BrewFormSheets), 'open');
    expect(await fields.shown('Grinder')).toBe('comandante');
    expect(await fields.locked('Grinder')).toBeFalse();

    await fields.choose('Grinder', 'niche');

    expect(tapped).toHaveBeenCalledOnceWith('mill', jasmine.anything());
    expect(chosen).toEqual([['niche']]);
  });

  it('gives a rating in stars and takes it back, which is another thing than none yet', async () => {
    expect(await fields.rating()).toBe(0);
    expect(await fields.shown('Rating')).toBe('–');

    await fields.rate(4);
    expect(await fields.rating()).toBe(4);
    expect(await fields.shown('Rating')).toBe('4');
    expect(await fields.saidRating()).toBe('4 of 5');
    expect(form.brew.asBrew().rating).toBe(4);

    await fields.rate('none');
    expect(await fields.rating()).toBe('none');
    expect(form.brew.asBrew().rating).toBe(-1);
  });

  it('types one that stars cannot show', async () => {
    form.get(BrewEntryEditor).put('rating', { rating: 8 });
    await advance();
    expect(await fields.rating()).toBe(8);
    expect(await fields.saidRating()).toBe('Rating, of 5: 8');

    await fields.rate(3);
    expect(form.brew.asBrew().rating).toBe(3);
    await fields.rate('none');
    expect(form.brew.asBrew().rating).toBe(-1);
    await expectAsync(fields.rate(9)).toBeRejectedWithError(
      'The scale has no rating of 9',
    );
  });

  it('chooses the unit of an amount in the sheet that has them', async () => {
    const UNIT = 'Unit of Beverage quantity';
    await form.brews({});
    expect(await fields.shown(UNIT)).toBe('g');

    await fields.choose(UNIT, 'ml');

    expect(await fields.shown(UNIT)).toBe('ml');
    expect(await fields.shown('Unit of Amount of water')).toBe('g');
    expect(sheets.open).toEqual([]);
  });

  it('fails with the names there are for a field that the form lacks or that nobody can change', async () => {
    expect(await fields.locked('Coffee per litre')).toBeTrue();
    expect(await fields.shown('Coffee per litre')).toBe('61,5');

    expect(() => fields.shown('First drip time')).toThrowError(
      /^The form has no "First drip time", only .*Brew time/,
    );
    await expectAsync(
      fields.type('Coffee per litre', '60'),
    ).toBeRejectedWithError('Nobody can type into "Coffee per litre"');
    await expectAsync(fields.choose('Brew time')).toBeRejectedWithError(
      'Nothing can be chosen for "Brew time"',
    );
  });
});
