import { TestBed } from '@angular/core/testing';

import { sentenceText } from '../../../../interfaces/i18n/sentence';
import type { IGrindScale } from '../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  brewAt,
  kitchen,
  list,
  mill,
  settings,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { DRAFT_FIELDS } from '../../../../stores/brews/brew-draft';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewEntryEditor } from '../../brew-form/brew-entry-editor';
import { BrewFormFacts } from '../../brew-form/brew-form-facts';
import { BrewFormSheets } from '../../brew-form/brew-form-sheets';
import { BrewNewPage } from '../../brew-form/brew-new.page';
import { BrewStoredPage } from '../../brew-form/brew-stored.page';
import type { GrindHistoryView } from '../grind-history-rules';
import { GrindHistorySheetComponent } from '../grind-history-sheet.component';

const NICHE: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };

const groundAt = (at: number, grind_size: string, changes: object = {}) =>
  brewAt(at, {
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_size,
    brew_beverage_quantity: 36,
    ...changes,
  });
/** Two with what the brew is made with, and one each of another method, other burrs, another bean. */
const BREWS = [
  groundAt(10, '14'),
  groundAt(20, '14.5'),
  groundAt(6, '16', { method_of_preparation: 'v60' }),
  groundAt(7, '17', { mill_burr: 'ssp' }),
  groundAt(8, '18', { bean: 'brazil' }),
];
/** It came with its own burrs; a brew on those does not name them. */
const TWO_BURRS = ['Stock', 'SSP Red'].map((name, at) => ({
  name,
  archived: false,
  config: { uuid: at === 0 ? 'niche' : 'ssp', unix_timestamp: at + 1 },
}));
const NICHE_ZERO = mill('niche', { grind_scale: NICHE, burrs: TWO_BURRS });
/** A new brew takes over everything but the bean. */
const WITHOUT_BEAN = settings(true, {
  default_last_coffee_parameters: list(
    DRAFT_FIELDS.filter((field) => field !== 'bean_type'),
  ),
});

describe('the grind sizes of a bean over the form of a brew', () => {
  let form: OpenedForm<BrewNewPage | BrewStoredPage>;
  let said: jasmine.Spy<Announcer['announce']>;

  beforeEach(() => runFramesAtOnce());
  afterEach(() => form.close());

  async function open(stored: Partial<Kitchen> = {}): Promise<void> {
    form = new OpenedForm(
      BrewNewPage,
      {},
      kitchen({
        mills: [NICHE_ZERO, mill('comandante')],
        brews: BREWS,
        ...stored,
      }),
    );
    said = spyOn(TestBed.inject(Announcer), 'announce');
    await form.filled();
  }

  const word = () => form.find('app-earlier-grinds .word');
  const opened = () => form.questions.sheets;
  const shown = () =>
    opened().at(-1).componentProps.history as GrindHistoryView;
  const rows = () => shown().brews.map((brew) => shown().rowOf(brew));
  const set = () => form.brew.entry().draft.values.grind_size;

  /** Taps "last", with this as what is chosen there. */
  async function choose(grind?: string): Promise<void> {
    form.questions.chosen = grind;
    word().click();
    // The sheet loads with its first tap.
    for (let i = 0; i < 40 && opened().length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve));
    }
    await form.drawn();
  }

  it('are those of the same bean, grinder, burrs and method, the newest first', async () => {
    await open();
    await choose();

    expect(opened()[0].component).toBe(GrindHistorySheetComponent);
    expect(opened()[0].cssClass).toContain('bq-sheet');
    expect(shown().of).toEqual(['kenya', 'niche', 'Stock', 'espresso']);
    expect(rows().map(({ stored, isSet }) => [stored, isSet])).toEqual([
      ['14.5', true],
      ['14', false],
    ]);
    // The beverage of an espresso.
    expect(rows()[0].result).toEqual([{ number: '36', unit: 'g' }]);
    expect('from' in shown()).toBeFalse();
  });

  it('are those of the burrs that were chosen, whichever were used last', async () => {
    await open();
    form.get(BrewEntryEditor).chooseMill('niche', 'ssp');
    await form.drawn();
    await form.get(BrewFormSheets).open('grindHistory');

    expect(shown().of).toEqual(['kenya', 'niche', 'SSP Red', 'espresso']);
    expect(rows().map(({ stored }) => stored)).toEqual(['17']);
  });

  it('have those of the other burrs below, which can be taken unless the brew runs', async () => {
    await open();
    await choose();
    const [ssp] = shown().others;
    expect(shown().burrs).toEqual({
      name: 'Stock',
      note: 'chosen, installed',
    });
    expect([ssp.name, ssp.rows[0].stored, ssp.take]).toEqual([
      'SSP Red',
      '17',
      'Use SSP Red',
    ]);

    form.session.start();
    await form.drawn();
    await form.get(BrewFormSheets).open('grindHistory');
    expect(shown().others[0].take).toBeUndefined();
  });

  it('are in a stored brew that names no burrs those of the ones that the grinder came with', async () => {
    const later = groundAt(90, '19', { mill_burr: 'ssp' });
    form = new OpenedForm(
      BrewStoredPage,
      { brew: { ...BREWS[0], attachments: [] } },
      kitchen({ mills: [NICHE_ZERO], brews: [...BREWS, later] }),
    );
    await form.filled();

    expect(
      form
        .get(BrewFormFacts)
        .grindHistory()
        .map(({ grind }) => grind),
    ).toEqual(['14.5', '14']);
  });

  it('are taken with a tap, which is said, and the focus goes back', async () => {
    await open();
    await choose('14');

    expect(set()).toBe('14');
    expect(said.calls.allArgs().map(([text]) => text)).toEqual([
      'Grind setting 14',
    ]);
    expect(document.activeElement).toBe(word());
  });

  it('leave the one that is set where nothing is chosen', async () => {
    await open();
    await choose();

    expect(set()).toBe('14.5');
    expect(said).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(word());
  });

  it('say from which other bean the one comes that is set', async () => {
    await open({ brews: [groundAt(10, '14', { bean: 'brazil' })] });
    form.get(BrewEntryEditor).chooseBean('kenya');
    await form.drawn();
    await choose();

    expect(rows()).toEqual([]);
    expect(sentenceText(shown().from)).toMatch(/^14 comes from brazil, /);
  });

  it('say so as well where the last brew has brought it along without its bean', async () => {
    // Brazil stands first in the list, and has been ground before.
    await open({ settings: WITHOUT_BEAN });
    await choose();

    expect(shown().of[0]).toBe('brazil');
    expect(rows().map(({ stored, isSet }) => [stored, isSet])).toEqual([
      ['18', false],
    ]);
    expect(sentenceText(shown().from)).toMatch(/^14.5 comes from kenya, /);
  });

  it('mark none as set where that is for another grinder', async () => {
    await open({
      brews: [...BREWS, groundAt(5, '14.5', { mill: 'comandante' })],
    });
    form.get(BrewEntryEditor).type('grind_size', '14.5');
    form.get(BrewEntryEditor).chooseMill('comandante', '');
    await form.drawn();
    await form.get(BrewFormSheets).open('grindHistory');

    expect(rows().map(({ isSet }) => isSet)).toEqual([false]);
  });

  it('end above the bar of a brew that is under way', async () => {
    await open();
    form.session.start();
    await form.drawn();
    await choose();

    expect(opened()[0].cssClass).toContain('bq-sheet--above');
  });
});
