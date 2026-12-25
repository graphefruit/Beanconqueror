import { OpenedForm } from '../../app/brew/brew-form/__tests__/opened-form';
import { BrewFormSheets } from '../../app/brew/brew-form/brew-form-sheets';
import { BrewNewPage } from '../../app/brew/brew-form/brew-new.page';
import { advance, installFakeClock, uninstallFakeClock } from '../fake-clock';
import { runFramesAtOnce } from '../frames-at-once';
import { NewBrewFields } from '../new-brew-fields';

describe('NewBrewFields', () => {
  let form: OpenedForm<BrewNewPage>;
  let fields: NewBrewFields;
  let chosen: (readonly string[])[];

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage);
    await form.filled();
    installFakeClock();
    chosen = [];
    fields = new NewBrewFields({
      form: () => form.element,
      chosen: (names) => chosen.push(names),
    });
  });

  afterEach(async () => {
    form.close();
    await advance();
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
