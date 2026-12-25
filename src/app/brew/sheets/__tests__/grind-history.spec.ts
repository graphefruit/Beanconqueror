import { TestBed } from '@angular/core/testing';

import { sentenceText } from '../../../../interfaces/i18n/sentence';
import type { IGrindScale } from '../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  brewAt,
  kitchen,
  mill,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewEntryEditor } from '../../brew-form/brew-entry-editor';
import { BrewFormSheets } from '../../brew-form/brew-form-sheets';
import { BrewNewPage } from '../../brew-form/brew-new.page';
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
const BREWS = [
  groundAt(10, '14'),
  groundAt(20, '16', { method_of_preparation: 'v60' }),
  groundAt(30, '14.5'),
];

describe('the grind sizes of a bean over the form of a brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let said: jasmine.Spy<Announcer['announce']>;

  beforeEach(() => runFramesAtOnce());
  afterEach(() => form.close());

  async function open(stored: Partial<Kitchen> = {}): Promise<void> {
    form = new OpenedForm(
      BrewNewPage,
      {},
      kitchen({
        mills: [mill('niche', { grind_scale: NICHE }), mill('comandante')],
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

  it('are those of the same bean, grinder and method, the newest first', async () => {
    await open();
    await choose();

    expect(opened()[0].component).toBe(GrindHistorySheetComponent);
    expect(opened()[0].cssClass).toContain('bq-sheet--flat');
    expect(shown().of).toEqual(['kenya', 'niche', 'espresso']);
    expect(shown().rows.map(({ stored, isSet }) => [stored, isSet])).toEqual([
      ['14.5', true],
      ['14', false],
    ]);
    // The beverage of an espresso.
    expect(shown().rows[0].result).toEqual([{ number: '36', unit: 'g' }]);
    expect('from' in shown()).toBeFalse();
  });

  it('are taken with a tap, which is said, and the focus goes back', async () => {
    await open();
    await choose('14');

    expect(set()).toBe('14');
    expect(said.calls.allArgs().map(([text]) => text)).toEqual([
      'Grind size 14',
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

  it('say where the one that is set comes from while this bean has none', async () => {
    await open({ brews: [groundAt(10, '14', { bean: 'brazil' })] });
    form.get(BrewEntryEditor).chooseBean('kenya');
    await form.drawn();
    await choose();

    expect(shown().rows).toEqual([]);
    expect(sentenceText(shown().from)).toMatch(/^14 comes from brazil, /);
  });

  it('mark none as set where that is for another grinder', async () => {
    await open({
      brews: [...BREWS, groundAt(5, '14.5', { mill: 'comandante' })],
    });
    form.get(BrewEntryEditor).type('grind_size', '14.5');
    form.get(BrewEntryEditor).chooseMill('comandante', '');
    await form.drawn();
    await form.get(BrewFormSheets).open('grindHistory');

    expect(shown().rows.map(({ isSet }) => isSet)).toEqual([false]);
  });

  it('end above the bar of a brew that is under way', async () => {
    await open();
    form.session.start();
    await form.drawn();
    await choose();

    expect(opened()[0].cssClass).toContain('bq-sheet--above');
  });
});
