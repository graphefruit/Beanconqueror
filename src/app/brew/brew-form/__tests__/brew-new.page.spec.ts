import { TestBed } from '@angular/core/testing';

import {
  BREWS,
  written,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { tap } from '../../../../test-utils/tap';
import { BrewDuties } from '../brew-duties';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewNewPage } from '../brew-new.page';
import { KeptDraft } from '../kept-draft';
import { OpenedForm } from './opened-form';

describe('the page of a new brew', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => form.close());

  const openedWith = (inputs: Record<string, unknown> = {}) => {
    form = new OpenedForm(BrewNewPage, inputs);
    return form;
  };

  const uuid = (id: string) => ({ config: { uuid: id } });
  const WAYS: readonly [string, Record<string, unknown>, string][] = [
    [
      'the last brew',
      {},
      'kenya, v60, comandante: 26, 16 g, 96 °C, 260 g of water',
    ],
    [
      'the bean that it was begun at',
      { bean_preset: uuid('brazil') },
      'brazil, v60, comandante: 24, 16 g, 96 °C, 260 g of water',
    ],
    [
      'the method that it was begun at',
      { loadSpecificLastPreparation: uuid('espresso') },
      'kenya, espresso, niche: 14, 18 g, 93 °C',
    ],
    [
      'the method and the bean of a tag',
      {
        loadSpecificLastPreparation: uuid('espresso'),
        bean_preset: uuid('brazil'),
      },
      'brazil, espresso, niche: 13, 18 g, 93 °C',
    ],
    [
      'the brew to repeat',
      { brew_template: BREWS[2] },
      'kenya, espresso, niche: 14, 18 g, 93 °C',
    ],
  ];
  for (const [name, inputs, brew] of WAYS) {
    it(`begins with ${name}`, async () => {
      openedWith(inputs);
      await form.drawn();

      expect(written(form.brew.entry())).toBe(brew);
      expect(form.brew.isBegun()).toBeFalse();
    });
  }

  it('goes on with the brew that was put aside, unless somebody comes with something', async () => {
    openedWith();
    await form.drawn();
    const kept = form.brew.kept(1_700_000_000);
    form.close();
    TestBed.resetTestingModule();

    openedWith();
    TestBed.inject(KeptDraft).keep({
      ...kept,
      entry: {
        ...kept.entry,
        draft: {
          ...kept.entry.draft,
          values: { ...kept.entry.draft.values, note: 'fruity' },
        },
      },
    });
    await form.drawn();

    expect(form.brew.entry().draft.values.note).toBe('fruity');
    expect(form.brew.keptAt()).toBe(1_700_000_000);
  });

  it('says that it is one in its only main heading, and is counted once', async () => {
    openedWith();
    await form.filled();

    expect(form.all('h1').map(({ textContent }) => textContent)).toEqual([
      'New brew',
    ]);
    expect(form.tracked).toEqual(['ADD']);
    expect(form.session.options?.mode.stored).toBeFalse();
  });

  it('has the blocks of a redesigned page, as every part of it counts on them', () => {
    openedWith();

    expect(form.element.classList).toContain('bq-page');
  });

  it('leaves its brew for the next one where a sheet leads to a page below it', async () => {
    openedWith();
    await form.drawn();
    form.get(BrewEntryEditor).type('note', 'fruity');
    const closedBefore: number[] = [];

    const isLeft = await form
      .get(BrewDuties)
      .leaveFor(() => closedBefore.push(form.closed));

    expect(isLeft).toBeTrue();
    expect(closedBefore).toEqual([1]);
    const kept = TestBed.inject(KeptDraft).get();
    expect(kept?.entry.draft.values.note).toBe('fruity');
    expect(kept?.at).toBeCloseTo(Date.now() / 1000, -1);
  });

  it('leaves none that nobody has begun', async () => {
    openedWith();
    await form.drawn();
    await form.get(BrewDuties).leaveFor(() => undefined);

    expect(form.closed).toBe(1);
    expect(TestBed.inject(KeptDraft).get()).toBeUndefined();
  });

  it('closes with ✕', async () => {
    openedWith();
    await form.filled();

    tap(form.find('app-form-head'), 'Close');

    expect(form.closed).toBe(1);
  });
});
