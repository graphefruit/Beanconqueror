import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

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
import type { TypedField } from '../../../../stores/brews/field-text-rules';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { tap } from '../../../../test-utils/tap';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewEntryEditor } from '../../brew-form/brew-entry-editor';
import { BrewFormActions } from '../../brew-form/brew-form-actions';
import { BrewFormSheets } from '../../brew-form/brew-form-sheets';
import { BrewFormView } from '../../brew-form/brew-form-view';
import { BrewNewPage } from '../../brew-form/brew-new.page';
import { formFoot } from '../../brew-form/form-foot';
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
  const settled = async () => {
    for (let i = 0; i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await form.drawn();
    }
  };
  /** As a chooser does it that opens with `sheet`, and closes with what was chosen. */
  const chooses = async (
    choose: (editor: BrewEntryEditor) => void,
    sheet: 'bean' | 'method' = 'method',
  ) => {
    const open = () => void choose(form.get(BrewEntryEditor));
    load.and.resolveTo({ open });
    form.find(`app-brew-choice button.${sheet}`).click();
    // The sheet of the change comes by itself afterwards.
    load.and.callThrough();
    await settled();
  };
  const types = (field: TypedField, text: string) =>
    form.get(BrewEntryEditor).type(field, text);
  const rows = () =>
    sheets.top
      .all('.grind > .visually-hidden, .rows .visually-hidden')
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

  it('is shown at once, whatever sheet it was chosen in', async () => {
    await opened();
    await chooses((editor) => editor.chooseMethod('v60'));

    expect(sheets.top.find('h1').textContent).toBe('Preparation changed');
    expect(document.activeElement).toBe(sheets.top.find('h1'));
    expect(rows()).toEqual([
      'Grind Setting: 14 before, now 26',
      'Dose: 18 grams before, now 16 grams',
      'Amount of water: empty before, now 260 grams',
      'Brew Temperature: 93 degrees Celsius before, now 96 degrees Celsius',
    ]);
  });

  it('stays in a line that opens it again, and is marked once it was read', async () => {
    await opened();
    await chooses((editor) => editor.chooseMethod('v60'));
    expect(marked()).toEqual([false, false]);

    sheets.top.tap('Close');
    await settled();

    expect(sheets.open).toEqual([]);
    expect(marked()).toEqual([true, true]);
    expect(document.activeElement).toBe(line());
    expect(text(line())).toBe('Preparation → v60: 4 new values');

    line().click();
    await settled();
    expect(rows().length).toBe(4);
    sheets.top.close();
    await settled();
    expect(document.activeElement).toBe(line());
  });

  it('is no sheet where nothing has moved, but a line that takes the choice back', async () => {
    const same = brewAt(5, { ...BREWS[2], bean: 'brazil' });
    await opened({ brews: [BREWS[2], same] });

    await chooses((editor) => editor.chooseBean('brazil'), 'bean');

    expect(values().bean).toBe('brazil');
    expect(sheets.open).toEqual([]);
    expect(form.brew.isUntold()).toBeFalse();
    expect(document.activeElement).toBe(
      form.find('app-brew-choice button.bean'),
    );
    expect(text(line())).toBe('Bean → brazil: changed');

    tap(form.find('app-note-line'), 'Undo');
    await settled();
    expect(values().bean).toBe('kenya');
    expect(form.all('app-note-line')).toEqual([]);
  });

  it('is taken back from its sheet as well as in the line', async () => {
    await opened();
    await chooses((editor) => editor.chooseMethod('v60'));
    sheets.top.tap('Undo');
    await settled();

    expect(values()).toEqual(
      jasmine.objectContaining({ grind_size: '14', brew_quantity: 0 }),
    );
    expect(form.all('app-note-line')).toEqual([]);
    expect([said, form.messages.texts]).toEqual([['Change undone.'], []]);
    expect(document.activeElement).toBe(
      form.find('app-brew-choice button.method'),
    );

    await chooses((editor) => editor.chooseBean('brazil'), 'bean');
    sheets.top.tap('Close');
    await settled();
    types('grind_weight', '16,5');
    // The only value that had come with the bean.
    types('grind_size', '9');
    await form.drawn();
    tap(form.find('app-note-line'), 'Undo');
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

  it('has the other value of what was entered, to be taken with one tap', async () => {
    await opened();
    types('grind_weight', '18,5');
    await chooses((editor) => editor.chooseMethod('v60'));
    expect(text(sheets.top.find('.kept'))).toContain('Dose 18,5 g stays');

    sheets.top.find('.kept button').click();
    await settled();

    expect(values().grind_weight).toBe(16);
    expect(said).toEqual(['Dose 16 g taken over']);
    expect(rows()).toContain('Dose: 18,5 grams before, now 16 grams');
    expect(sheets.open.length).toBe(1);
  });

  it('is told also of a bean that is taken out of its card', async () => {
    await opened();
    const editor = form.get(BrewEntryEditor);
    editor.addBean('brazil');
    editor.type('grind_weight', '10', 0);
    editor.type('grind_weight', '8', 1);

    form.get(BrewFormActions).run({ do: 'removeBean', bean: 1 });
    await settled();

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

    form.get(BrewEntryEditor).chooseMethod('v60');
    void form.get(BrewFormSheets).tellOfChoice();
    await settled();

    expect(rows()).toEqual(['Accessories: tamper before, now cleared']);
    sheets.top.tap('Close');
    await settled();
    expect(form.get(BrewFormView).cards()[0].card).toBe('changed');
    form.get(BrewFormActions).run({ do: 'undo' });
    await settled();
    expect(values().method_of_preparation_tools).toEqual(['tamper']);
  });

  it('has nothing more to tell once the brew begins, so its sheet closes', async () => {
    await opened();
    await chooses((editor) => editor.chooseMethod('v60'));

    form.session.start();
    await settled();

    expect(sheets.open).toEqual([]);
    expect(form.brew.isUntold()).toBeFalse();
    expect(form.all('app-note-line')).toEqual([]);
  });

  it('counts as told where its sheet cannot be loaded', async () => {
    await opened();
    form.get(BrewEntryEditor).chooseMethod('v60');
    load.and.resolveTo(undefined);

    expect(await form.get(BrewFormSheets).tellOfChoice()).toBeFalse();
    await settled();

    expect(marked()).toEqual([true, true]);
    expect(text(line())).toContain('4 new values');
  });
});
