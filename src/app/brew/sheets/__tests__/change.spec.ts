import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { ScreenLoader } from '../../../../services/screenLoader/screen-loader.service';
import {
  brewAt,
  BREWS,
  espresso,
  kitchen,
  tool,
  v60,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { Choice } from '../../../../stores/brews/brew-entry-held-choice-rules';
import type { TypedField } from '../../../../stores/brews/field-text-rules';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { tap } from '../../../../test-utils/tap';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewEntryEditor } from '../../brew-form/brew-entry-editor';
import { BrewFormActions } from '../../brew-form/brew-form-actions';
import { BrewFormView } from '../../brew-form/brew-form-view';
import { BrewNewPage } from '../../brew-form/brew-new.page';
import { formFoot } from '../../brew-form/form-foot';
import { injectChoose } from '../choosing';
import type { SheetAsked } from '../sheet-opener';
// In the app it loads with its first tap, and no case is to wait for that.
import '../change';

import { DrawnSheets } from './drawn-sheets';

describe('what a choice has changed in the form of a brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let sheets: DrawnSheets;
  let said: string[];
  let load: jasmine.Spy;

  beforeEach(() => {
    runFramesAtOnce();
    sheets = new DrawnSheets();
    said = [];
    TestBed.overrideProvider(ModalController, { useValue: sheets });
    TestBed.overrideProvider(Announcer, {
      useValue: { announce: (text: string) => said.push(text) },
    });
  });
  afterEach(() => {
    sheets.clear();
    form.close();
  });

  /** An espresso like the last one. */
  async function opened(stored: Partial<Kitchen> = {}): Promise<void> {
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'espresso' } } },
      kitchen(stored),
    );
    await form.filled();
    load = spyOn(form.get(ScreenLoader), 'load').and.callThrough();
  }
  /** A sheet loads first, which takes longer than a few turns on a busy computer. */
  const settled = async (isThere = () => true) => {
    for (let i = 0; i < 20 || (!isThere() && i < 500); i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await form.drawn();
    }
  };
  /** As a chooser does it that closes with what was chosen; then "Apply", unless a case asks. */
  const asks = async (choice: Choice) => {
    const sheet = choice.of === 'source' ? 'bean' : choice.of;
    load.and.resolveTo({
      open: ({ above }: SheetAsked) => injectChoose(above)(choice),
    });
    form.find(`app-brew-choice button.${sheet}`).click();
    load.and.callThrough();
    await settled();
  };
  const chooses = async (choice: Choice) => {
    await asks(choice);
    sheets.top.tap('Apply');
    await settled();
  };
  const V60: Choice = { of: 'method', uuid: 'v60' };
  const BRAZIL: Choice = { of: 'bean', uuid: 'brazil', at: 0 };
  const types = (field: TypedField, text: string) =>
    form.get(BrewEntryEditor).type(field, text);
  const rows = () =>
    sheets.top
      .all('.rows .visually-hidden')
      .map(({ textContent }) => textContent.trim());
  const line = () => form.find('app-note-line button.words');
  const text = (part: HTMLElement) =>
    part.innerText.replace(/\s+/g, ' ').trim();
  const values = () => form.brew.entry().draft.values;
  const marked = () => {
    const { target } = form.get(BrewFormView).recipe();
    const dose = form.get(BrewFormView).choices().beans[0].amounts.at(-1);
    return [dose, target].map((value) => value?.fresh ?? false);
  };

  it('is shown before it is done, and only "Apply" does it', async () => {
    await opened();
    const before = form.brew.entry();
    await asks(V60);

    expect(sheets.top.find('h1').textContent).toBe('Change preparation');
    expect(document.activeElement).toBe(sheets.top.find('h1'));
    expect(rows()).toEqual([
      'Grinder: niche before, now comandante',
      'Grind Setting: 14 before, now 26',
      'Dose: 18 grams before, now 16 grams',
      'Amount of water: empty before, now 260 grams',
      'Brew Temperature: 93 degrees Celsius before, now 96 degrees Celsius',
    ]);
    expect(form.brew.entry()).toBe(before);

    sheets.top.tap('Apply');
    await settled();
    expect(values()).toEqual(
      jasmine.objectContaining({
        method_of_preparation: 'v60',
        grind_size: '26',
        grind_weight: 16,
      }),
    );
  });

  it('leaves the brew as it is, whichever way the sheet is closed', async () => {
    await opened();
    const before = form.brew.entry();
    for (const close of [
      () => sheets.top.tap('Cancel'),
      () => void sheets.top.close(undefined, 'backdrop'),
      () => void sheets.top.close(),
    ]) {
      await asks(V60);
      close();
      await settled();

      expect(sheets.open).toEqual([]);
      expect(form.brew.entry()).toBe(before);
      expect(form.all('app-note-line')).toEqual([]);
      expect(document.activeElement).toBe(
        form.find('app-brew-choice button.method'),
      );
    }
  });

  it('is not done where a scale begins the brew meanwhile', async () => {
    await opened();
    await asks(V60);

    form.session.start('scaleWeight');
    await settled();

    expect(sheets.open).toEqual([]);
    expect(values().method_of_preparation).toBe('espresso');
  });

  it('says which machine goes and which one comes', async () => {
    const connectedPreparationDevice = {
      type: PreparationDeviceType.SANREMO_YOU,
      url: 'http://you.local',
      customParams: {},
    };
    await opened({
      methods: [espresso({ connectedPreparationDevice } as never), v60()],
    });
    await asks(V60);
    expect(text(sheets.top.find('.machine'))).toContain('will be disconnected');
  });

  it('asks also where only a machine is let go of', async () => {
    const connectedPreparationDevice = {
      type: PreparationDeviceType.METICULOUS,
      url: 'http://local',
      customParams: {},
    };
    await opened({
      brews: [],
      methods: [espresso({ connectedPreparationDevice } as never), v60()],
    });
    await asks(V60);

    expect(values().method_of_preparation).toBe('espresso');
    expect(text(sheets.top.find('.machine'))).toContain('will be disconnected');
  });

  it('stays in a line that opens it again, and is marked', async () => {
    await opened();
    await chooses(V60);

    expect(sheets.open).toEqual([]);
    expect(marked()).toEqual([true, true]);
    expect(said.at(-1)).toMatch(/^Preparation changed\. before: espresso/);
    expect(document.activeElement).toBe(
      form.find('app-brew-choice button.method'),
    );
    expect(text(line())).toBe(
      'Preparation changed before: espresso, also changed: Grinder, Grind Setting and 3 more',
    );

    line().click();
    await settled(() => sheets.open.length > 0);
    expect(sheets.top.find('h1').textContent).toBe('Preparation changed');
    expect(rows().length).toBe(5);
    sheets.top.close();
    await settled();
    expect(document.activeElement).toBe(line());
  });

  it('is no sheet where nothing has moved, but a line that takes the choice back', async () => {
    const same = brewAt(5, { ...BREWS[2], bean: 'brazil' });
    await opened({ brews: [BREWS[2], same] });

    await asks(BRAZIL);

    expect(values().bean).toBe('brazil');
    expect(sheets.open).toEqual([]);
    expect(document.activeElement).toBe(
      form.find('app-brew-choice button.bean'),
    );
    expect(text(line())).toBe('Bean changed before: kenya');

    tap(form.find('app-note-line'), 'Undo: Bean changed');
    await settled();
    expect(values().bean).toBe('kenya');
    expect(form.all('app-note-line')).toEqual([]);
  });

  it('is taken back from its sheet as well as in the line', async () => {
    await opened();
    await chooses(V60);
    line().click();
    await settled(() => sheets.open.length > 0);
    sheets.top.tap('Undo');
    await settled();

    expect(values()).toEqual(
      jasmine.objectContaining({ grind_size: '14', brew_quantity: 0 }),
    );
    expect(form.all('app-note-line')).toEqual([]);
    expect([said.at(-1), form.messages.texts]).toEqual(['Change undone.', []]);
    expect(document.activeElement).toBe(
      form.find('app-brew-choice button.method'),
    );

    await chooses(BRAZIL);
    types('grind_weight', '16,5');
    // The only value that had come with the bean.
    types('grind_size', '9');
    await form.drawn();
    tap(form.find('app-note-line'), 'Undo: Bean changed');
    await settled();

    expect([values().bean, values().grind_size]).toEqual(['kenya', '14']);
    expect(form.messages.texts).toEqual([
      'Change undone. Dose 16,5 g stays. Grind Setting 9 is removed.',
    ]);
    expect(form.messages.above).toEqual([formFoot(form.element)]);
    expect(document.activeElement).toBe(
      form.find('app-brew-choice button.bean'),
    );
  });

  it('has the other value of what was entered, to be taken with one tap before and after', async () => {
    await opened();
    types('grind_weight', '18,5');
    await asks(V60);
    expect(text(sheets.top.find('.kept'))).toContain('Dose 18,5 g');

    sheets.top.find('.kept button').click();
    await settled();
    expect(said).toEqual(['Dose 16 g taken over']);
    expect(rows()).toContain('Dose: 18,5 grams before, now 16 grams');
    expect(values().grind_weight).toBe(18.5);

    sheets.top.tap('Cancel');
    await settled();
    expect(values().grind_weight).toBe(18.5);

    await chooses(V60);
    line().click();
    await settled(() => sheets.open.length > 0);
    sheets.top.find('.kept button').click();
    await settled();
    expect(values().grind_weight).toBe(16);
  });

  it('takes back the last choice alone, and none before it', async () => {
    await opened();
    await chooses(BRAZIL);
    await chooses(V60);
    tap(form.find('app-note-line'), 'Undo: Preparation changed');
    await settled();

    expect([values().method_of_preparation, values().bean]).toEqual([
      'espresso',
      'brazil',
    ]);
    expect(form.all('app-note-line')).toEqual([]);
  });

  it('is no card any more once its shot is over', async () => {
    await opened();
    await chooses(V60);
    await form.brews({ water: 250 });
    expect(form.all('app-note-line button.words')).toEqual([]);
    expect(values().method_of_preparation).toBe('v60');
  });

  it('is done at once with a bean that is taken out, which its line tells', async () => {
    await opened();
    const editor = form.get(BrewEntryEditor);
    editor.addBean('brazil');
    editor.type('grind_weight', '10', 0);
    editor.type('grind_weight', '8', 1);

    form.get(BrewFormActions).run({ do: 'removeBean', bean: 1 });
    await settled();

    expect(sheets.open).toEqual([]);
    line().click();
    await settled(() => sheets.open.length > 0);
    expect(sheets.top.find('h1').textContent).toBe('Bean removed');
    expect(rows()).toEqual(['Dose: 18 grams before, now 10 grams']);
  });

  it('is told of what is put right after the shot as well', async () => {
    const methods = [espresso({ tools: [tool('tamper')] }), v60()];
    await opened({ methods });
    form.get(BrewEntryEditor).put('method_of_preparation_tool', {
      method_of_preparation_tools: ['tamper'],
    });
    await form.brews({ beverage: 36 });

    await asks(V60);
    expect(sheets.top.find('h1').textContent).toBe('Correct preparation');
    expect(rows()).toEqual(['Accessories: tamper before, now cleared']);
    expect(text(sheets.top.all('.quiet').at(-1))).toContain(
      'Curve, time, amounts',
    );
    sheets.top.tap('Apply');
    await settled();
    expect(form.get(BrewFormView).cards()[0].card).toBe('changed');
    form.get(BrewFormActions).run({ do: 'undo' });
    await settled();
    expect(values().method_of_preparation_tools).toEqual(['tamper']);
  });

  it('has nothing more to tell once the brew begins, so its sheet closes', async () => {
    await opened();
    await chooses(V60);
    line().click();
    await settled(() => sheets.open.length > 0);

    form.session.start();
    await settled();

    expect(sheets.open).toEqual([]);
    expect(form.all('app-note-line')).toEqual([]);
  });
});
