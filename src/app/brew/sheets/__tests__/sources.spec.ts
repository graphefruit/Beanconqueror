import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  brewAt,
  BREWS,
  kitchen,
  settings,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { tap } from '../../../../test-utils/tap';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewAnew } from '../../brew-form/brew-anew';
import { BrewEntryEditor } from '../../brew-form/brew-entry-editor';
import { BrewNewPage } from '../../brew-form/brew-new.page';
import { formFoot } from '../../brew-form/form-foot';
import { KeptDraft } from '../../brew-form/kept-draft';
// In the app each of them loads with its first tap, and no case is to wait for that.
import '../change';
import '../sources';

import { DrawnSheets } from './drawn-sheets';

const AT = 1_798_000_000;
const HOUR = 3600;
/** Two espressos of Kenya, the last one with a finer grind. */
const LAST = [
  brewAt(AT, { ...BREWS[2], grind_size: '14' }),
  brewAt(AT - HOUR, { ...BREWS[2], grind_size: '15', grind_weight: 17 }),
  brewAt(AT - 2 * HOUR, BREWS[0]),
];

describe('where the values of a new brew come from', () => {
  let form: OpenedForm<BrewNewPage>;
  let sheets: DrawnSheets;
  let said: string[];

  beforeEach(() => {
    runFramesAtOnce();
    sheets = new DrawnSheets();
    said = [];
    TestBed.overrideProvider(Announcer, {
      useValue: { announce: (text: string) => said.push(text) },
    });
  });
  afterEach(() => {
    sheets.clear();
    form.close();
  });

  const settled = async () => {
    for (let i = 0; i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await form.drawn();
    }
  };
  async function opened(stored: Partial<Kitchen> = {}): Promise<void> {
    TestBed.overrideProvider(ModalController, { useValue: sheets });
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'espresso' } } },
      kitchen({ brews: LAST, ...stored }),
    );
    await form.filled();
  }
  const line = () =>
    form
      .all('app-form-line button')
      .find((key) => key.getClientRects().length > 0);
  const tapsLine = async () => {
    line().click();
    await settled();
  };
  const values = () => form.brew.entry().draft.values;
  const radios = () => sheets.top.all('ion-radio') as HTMLIonRadioElement[];
  const chooses = (at: number) => {
    const value = radios()[at].value as string;
    sheets.top
      .find('ion-radio-group')
      .dispatchEvent(
        new CustomEvent('ionChange', { bubbles: true, detail: { value } }),
      );
    return settled();
  };

  it('are the earlier brews with its bean and method, the one in use chosen', async () => {
    await opened();
    await tapsLine();

    expect(sheets.top.find('h1').textContent).toBe('Filled in like');
    expect(radios().map(({ value }) => value as string)).toEqual([
      `at ${AT}`,
      `at ${AT - HOUR}`,
    ]);
    const group = sheets.top.find<HTMLIonRadioGroupElement>('ion-radio-group');
    expect(group.value).toBe(`at ${AT}`);
    expect(group.getAttribute('aria-label')).toBe('Filled in like');
    expect(sheets.top.all('.hint').map(({ ariaHidden }) => ariaHidden)).toEqual(
      ['true', 'true'],
    );
  });

  it('is another one with a tap, which a line tells of that takes it back', async () => {
    await opened();
    await tapsLine();
    await chooses(1);

    expect(values()).toEqual(
      jasmine.objectContaining({ grind_size: '15', grind_weight: 17 }),
    );
    expect(sheets.open).toEqual([]);
    tap(form.find('app-note-line'), 'Undo: Preset changed');
    await settled();
    expect(values().grind_size).toBe('14');
    expect(document.activeElement).toBe(line());
  });

  it('are none after "Clear preset", until somebody wants them back', async () => {
    await opened();
    await tapsLine();
    sheets.top.tap('Clear preset');
    await settled();

    expect([values().grind_size, values().grind_weight]).toEqual(['', 0]);
    expect(line()).toBeUndefined();
    expect(document.activeElement).toBe(form.find('h1'));
    expect(form.messages.texts).toEqual([
      'BREW_SOURCE.EMPTIED · TOAST_UNDO_BUTTON',
    ]);
    expect(form.messages.above).toEqual([formFoot(form.element)]);

    await form.messages.tap('TOAST_UNDO_BUTTON');
    await settled();
    expect(values().grind_size).toBe('14');
    expect(said).toEqual(['Preset is back']);
    expect(document.activeElement).toBe(line());
  });

  it('cannot be had back once the brew has begun', async () => {
    await opened();
    await tapsLine();
    sheets.top.tap('Clear preset');
    await settled();

    form.session.start();
    await settled();

    expect(form.messages.texts).toEqual([]);
    expect(values().grind_size).toBe('');
  });

  it('has nothing to clear where somebody has typed all of it', async () => {
    const stored = settings(true);
    await opened({
      settings: stored,
      brews: [
        brewAt(AT, { ...BREWS[2], grind_weight: 0, brew_temperature: 0 }),
      ],
    });
    form.get(BrewEntryEditor).type('grind_size', '9');
    await form.drawn();

    expect(line()).toBeUndefined();
  });

  it('closes by itself once a scale begins the brew', async () => {
    await opened();
    await tapsLine();

    form.session.start();
    await settled();

    expect(sheets.open).toEqual([]);
    expect(values().grind_size).toBe('14');
  });

  it('are those of a draft, which stays unless somebody begins anew', async () => {
    const page = () =>
      new OpenedForm(BrewNewPage, {}, kitchen({ brews: LAST }));
    form = page();
    await form.drawn();
    const draft = form.brew.kept(AT);
    form.close();
    TestBed.resetTestingModule();
    form = page();
    TestBed.inject(KeptDraft).keep(draft);
    await form.filled();
    const anew = spyOn(form.get(BrewAnew), 'begin').and.resolveTo();

    await tapsLine();
    expect(form.questions.title).toContain('Draft from ');
    expect(form.questions.text).toBe(
      'It stays until you save it, start anew or quit the app.',
    );
    await form.questions.answer('Close');
    await settled();
    expect(anew).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(line());

    await tapsLine();
    await form.questions.answer('Start anew');
    expect(anew).toHaveBeenCalled();
  });
});
