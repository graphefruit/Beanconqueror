import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { BrewSetup } from '../../../../services/brew-setup.service';
import {
  espresso,
  kitchen,
  mill,
  v60,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewEntryEditor } from '../../brew-form/brew-entry-editor';
import { BrewNewPage } from '../../brew-form/brew-new.page';
// In the app they load with the first tap, and no case is to wait for that.
import '../method';
import '../mill';

import { DrawnSheets } from './drawn-sheets';

describe('the list of a method or a grinder for a brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let sheets: DrawnSheets;

  beforeEach(() => {
    runFramesAtOnce();
    sheets = new DrawnSheets();
    TestBed.overrideProvider(ModalController, { useValue: sheets });
  });
  afterEach(() => {
    sheets.clear();
    form.close();
  });

  /** A sheet loads first, which takes longer than a few turns on a busy computer. */
  const settled = async (isThere = () => true) => {
    for (let i = 0; i < 20 || (!isThere() && i < 500); i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await form.drawn();
    }
  };
  const open = async (
    kind: 'method' | 'mill',
    stored: Partial<Kitchen> = {},
  ) => {
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'espresso' } } },
      kitchen(stored),
    );
    await form.filled();
    form.find(`app-brew-choice button.${kind}`).click();
    await settled(() => sheets.open.length > 0);
  };
  const rows = () => sheets.top.all('[role="radio"]');
  const rowOf = (name: string) => {
    const found = rows().find((row) => row.textContent?.includes(name));
    expect(found).withContext(name).toBeDefined();
    return found;
  };
  const values = () => form.brew.entry().draft.values;
  const press = (key: string) =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );

  it('shows what is chosen, and a tap on another leads on to what it changes', async () => {
    await open('method');
    expect(rows().map((row) => row.ariaChecked)).toEqual(['true', 'false']);

    rowOf('v60').click();
    await settled();

    expect(sheets.open.length).toBe(1);
    expect(sheets.top.find('h1').textContent).toBe('Change preparation');
    expect(values().method_of_preparation).toBe('espresso');
    sheets.top.tap('Apply');
    await settled();
    expect(values().method_of_preparation).toBe('v60');
  });

  it('only moves the focus with the arrow keys, and takes one with Enter', async () => {
    await open('mill');
    const [first, second] = rows();
    rows()
      .find((row) => row.tabIndex === 0)
      ?.focus();
    press('End');
    expect(document.activeElement).toBe(rows().at(-1));
    press('Home');
    expect(document.activeElement).toBe(first);
    expect(sheets.open.length).toBe(1);

    press('ArrowDown');
    expect(document.activeElement).toBe(second);
    press('Enter');
    await settled();
    expect(sheets.open.every((sheet) => !sheet.all('app-pick-list').length))
      .withContext('closed')
      .toBeTrue();
  });

  it('changes nothing with ✕, or with what is chosen already', async () => {
    await open('mill');
    const before = form.brew.entry();
    sheets.top.find('app-sheet-head button').click();
    await settled();
    expect(form.brew.entry()).toBe(before);

    form.find('app-brew-choice button.mill').click();
    await settled(() => sheets.open.length > 0);
    rows()
      .find((row) => row.ariaChecked === 'true')
      ?.click();
    await settled();
    expect(sheets.open).toEqual([]);
    expect(form.brew.entry()).toBe(before);
  });

  it('closes as a scale begins the brew', async () => {
    await open('method');
    form.session.start('scaleWeight');
    await settled();
    expect(sheets.open).toEqual([]);
  });

  it('chooses one that was added from here, and stays where none was saved', async () => {
    await open('mill');
    const add = spyOn(TestBed.inject(BrewSetup), 'add').and.resolveTo();
    sheets.top.tap('New grinder');
    await settled();
    expect(add).toHaveBeenCalledOnceWith('mill');
    expect(sheets.open.length).toBe(1);

    add.and.callFake(() => {
      form.setUp({ mills: [...kitchen().mills, mill('added')] as never });
      return Promise.resolve();
    });
    sheets.top.tap('New grinder');
    await settled();
    sheets.open.forEach((sheet) => sheet.tap('Apply'));
    await settled();
    expect(values().mill).toBe('added');
  });

  it('has the archive open where the chosen one is in there', async () => {
    await open('mill');
    sheets.top.find('app-sheet-head button').click();
    await settled();
    form.get(BrewEntryEditor).chooseMill('comandante');
    form.setUp({
      mills: [mill('comandante', { finished: true }), mill('niche')] as never,
    });
    await settled();
    form.find('app-brew-choice button.mill').click();
    await settled(() => sheets.open.length > 0);

    const chosen = rows().find((row) => row.ariaChecked === 'true');
    expect(chosen?.textContent).toContain('comandante');
    expect(chosen?.closest('app-fold-section')).not.toBeNull();
  });

  it('can be searched once it is long, and says where nothing is found', async () => {
    const many = Array.from({ length: 9 }, (_, at) =>
      v60({
        name: `Dripper ${at}`,
        config: { uuid: `dripper-${at}` },
      } as never),
    );
    await open('method', { methods: [espresso(), ...many] });
    const search = sheets.top.find('ion-searchbar');
    const type = async (value: string) => {
      search.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
      await settled();
    };

    await type('dripper 3');
    expect(rows().length).toBe(1);
    await type('nothing like it');
    expect(rows()).toEqual([]);
    expect(sheets.top.find('app-empty-state').textContent).toContain(
      'nothing like it',
    );
  });
});
