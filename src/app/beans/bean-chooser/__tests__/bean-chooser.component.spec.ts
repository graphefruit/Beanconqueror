import { TestBed } from '@angular/core/testing';

import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../../../components/ui/filter-sheet/filter-sheet.component';
import { BEAN_SORT_AFTER } from '../../../../enums/beans/beanSortAfter';
import { BeanSortFilterHelperService } from '../../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { noBeanFilter } from '../../../../stores/beans/bean-sheet-rules';
import {
  ARCHIVED,
  FROZEN,
  OpenedBeanChooser,
  storedBean,
} from './opened-bean-chooser';

describe('BeanChooserComponent', () => {
  let chooser: OpenedBeanChooser;

  const SOME = [
    storedBean('Kiambu', { weight: 250 }),
    storedBean('Daterra'),
    storedBean('Huila', FROZEN),
    storedBean('Sidamo', ARCHIVED),
  ];
  const many = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      storedBean(`Bean ${String(i).padStart(3, '0')}`),
    );

  /** Whether its row lies in the part of the sheet that scrolls. */
  function isInSight(name: string): boolean {
    const row = chooser.element.querySelector(`[data-bean="${name}"]`);
    const list = chooser.element
      .querySelector('ion-content')
      .getBoundingClientRect();
    const { top, bottom } = row?.getBoundingClientRect() ?? new DOMRect(0, -1);
    return top >= list.top - 1 && bottom <= list.bottom + 1;
  }

  afterEach(() => chooser.close());

  it('shows the beans in stock by name, the frozen ones folded below them', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open();

    expect(chooser.names()).toEqual(['Daterra', 'Kiambu']);
    expect(chooser.folds()).toEqual(['Gefroren, 1 Bohne: false']);
    expect(chooser.element.querySelector('h1').textContent).toBe(
      'Bohne wählen',
    );
  });

  it('is asked for by its title', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({
      title: 'Bohne 2 wählen',
    });

    expect(chooser.element.querySelector('h1').textContent).toBe(
      'Bohne 2 wählen',
    );
  });

  it('chooses with one tap and closes, the chosen one as well', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({
      selectedValues: ['Kiambu'],
    });
    expect(chooser.row('Kiambu').ariaChecked).toBe('true');
    expect(chooser.row('Daterra').ariaChecked).toBe('false');

    await chooser.tap(chooser.row('Daterra'));
    await chooser.tap(chooser.row('Kiambu'));

    expect(chooser.answers).toEqual([
      { uuids: ['Daterra'] },
      { uuids: ['Kiambu'] },
    ]);
  });

  it('closes without a choice by its ✕', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open();

    await chooser.tap(chooser.button('Schließen'));

    expect(chooser.answers).toEqual([undefined]);
  });

  it('offers the archive only where it is asked for, folded as well', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({ showFinished: true });
    expect(chooser.folds()).toEqual([
      'Gefroren, 1 Bohne: false',
      'Archiv, 1 Bohne: false',
    ]);

    await chooser.tap(chooser.button('Archiv, 1 Bohne'));

    expect(chooser.names('Archiv')).toEqual(['Sidamo']);
    await chooser.tap(chooser.row('Sidamo'));
    expect(chooser.answers).toEqual([{ uuids: ['Sidamo'] }]);
  });

  it('leads with the archived bean of a brew and says so', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({
      selectedValues: ['Sidamo'],
    });

    expect(chooser.names()).toEqual(['Sidamo', 'Daterra', 'Kiambu']);
    expect(chooser.row('Sidamo').ariaLabel).toContain('Sidamo, Archiviert');
    expect(chooser.folds()).toEqual(['Gefroren, 1 Bohne: false']);
  });

  it('opens on the frozen beans of whoever brews with these', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({
      selectedValues: ['Huila'],
    });

    expect(chooser.folds()).toEqual(['Gefroren, 1 Bohne: true']);
    expect(chooser.names('Gefroren')).toEqual(['Huila']);

    await chooser.tap(chooser.button('Gefroren, 1 Bohne'));
    expect(chooser.folds()).toEqual(['Gefroren, 1 Bohne: false']);
  });

  it('has the frozen beans also while freezing is switched off', async () => {
    chooser = new OpenedBeanChooser(...SOME);
    chooser.settings.update((settings) => ({
      ...settings,
      freeze_coffee_beans: false,
    }));
    await chooser.open();

    expect(chooser.folds()).toEqual(['Gefroren, 1 Bohne: false']);
  });

  it('has the last grind size of the chosen one alone', async () => {
    chooser = new OpenedBeanChooser(...SOME);
    await chooser.open({ selectedValues: ['Kiambu'], last: '14,5' });

    expect(chooser.row('Kiambu').ariaLabel).toMatch(/, zuletzt 14,5$/);
    expect(chooser.row('Kiambu').innerText).toContain('14,5');
    expect(chooser.row('Daterra').innerText).not.toContain('14,5');
  });

  it('sorts the beans anew only for what it shows of them', async () => {
    chooser = new OpenedBeanChooser(...SOME);
    const sorted = spyOn(
      TestBed.inject(BeanSortFilterHelperService),
      'initializeBeansView',
    ).and.callThrough();
    await chooser.open();
    sorted.calls.reset();

    chooser.settings.update((settings) => ({
      ...settings,
      wake_lock: !settings.wake_lock,
    }));
    await chooser.drawn();

    expect(sorted).not.toHaveBeenCalled();
  });

  it('leaves out the other beans of a blend', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({
      excluded: ['Daterra', 'Huila'],
    });

    expect(chooser.names()).toEqual(['Kiambu']);
    expect(chooser.folds()).toEqual([]);
  });

  it('says why there is nothing to choose from', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({
      excluded: SOME.map(({ config }) => config.uuid),
    });

    expect(chooser.element.textContent).toContain(
      'Alle deine Bohnen sind schon in dieser Brühung.',
    );
  });

  it('does not say that all are in the brew where some are only not on offer', async () => {
    chooser = new OpenedBeanChooser(
      storedBean('Kiambu'),
      storedBean('Empty', ARCHIVED),
    );
    await chooser.open({ excluded: ['Kiambu'] });

    expect(chooser.element.textContent).toContain(
      'Keine weitere Bohne vorrätig.',
    );
  });

  it('brings into sight what unfolds at its end', async () => {
    const frozen = Array.from({ length: 8 }, (_, i) =>
      storedBean(`Frozen ${i}`, FROZEN),
    );
    chooser = await new OpenedBeanChooser(...many(6), ...frozen).open();
    expect(isInSight('Frozen 7')).toBeFalse();

    await chooser.tap(chooser.button('Gefroren, 8 Bohnen'));

    expect(await chooser.until(() => isInSight('Frozen 7'))).toBeTrue();
  });

  describe('with many beans', () => {
    it('has a search from nine on', async () => {
      chooser = await new OpenedBeanChooser(...many(8)).open();
      expect(chooser.element.querySelector('ion-searchbar')).toBeNull();

      chooser.stored.set(many(9));
      await chooser.drawn();
      expect(chooser.element.querySelector('ion-searchbar')).not.toBeNull();
    });

    it('draws only the rows in sight, the chosen one among them', async () => {
      chooser = await new OpenedBeanChooser(...many(300)).open({
        selectedValues: ['Bean 200'],
      });

      expect(chooser.rows().length).toBeLessThan(40);
      expect(chooser.names()).toContain('Bean 200');
    });

    it('shows the chosen one where the rows are higher than they were taken for', async () => {
      const long = (i: number) => `${i} Ethiopia Gesha Village `.repeat(4);
      chooser = await new OpenedBeanChooser(
        ...Array.from({ length: 8 }, (_, i) =>
          storedBean(`Bean ${i}`, { name: long(i) }),
        ),
      ).open({ selectedValues: ['Bean 6'] });

      const { height } = chooser.row('Bean 6').getBoundingClientRect();
      expect(height).toBeGreaterThan(80);
      expect(isInSight('Bean 6')).toBeTrue();
    });

    it('searches all groups, unfolds what it finds and folds it again', async () => {
      chooser = await new OpenedBeanChooser(
        ...many(9),
        storedBean('Huila', { ...FROZEN, roaster: 'Rösterei Nord' }),
      ).open();

      await chooser.search('nord');
      expect(chooser.names()).toEqual([]);
      expect(chooser.folds()).toEqual(['Gefroren, 1 Bohne: true']);
      expect(chooser.element.textContent).toContain('1 von 10 Bohnen');

      await chooser.search('');
      expect(chooser.names().length).toBe(9);
      expect(chooser.folds()).toEqual(['Gefroren, 1 Bohne: false']);
    });

    it('begins at its first row again with each search', async () => {
      chooser = await new OpenedBeanChooser(...many(300)).open({
        selectedValues: ['Bean 200'],
      });

      await chooser.search('bean');

      expect(await chooser.until(() => isInSight('Bean 000'))).toBeTrue();
    });

    it('begins at its top again where a search leaves nothing', async () => {
      chooser = new OpenedBeanChooser(...many(300));
      chooser.height = 100;
      await chooser.open({ selectedValues: ['Bean 200'] });
      const scroller = await chooser.scroller();

      await chooser.search('Mars');

      expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
      expect(await chooser.until(() => scroller.scrollTop === 0)).toBeTrue();
    });

    it('says that nothing was found', async () => {
      chooser = await new OpenedBeanChooser(...many(9)).open();

      await chooser.search('Mars');

      const said = chooser.element.querySelector('[role="status"]');
      expect(said.textContent).toBe('Keine Treffer für „Mars“.');
    });
  });

  describe('sorted and filtered', () => {
    let sheet: FilterSheetModel;
    let state: FilterState;

    function choosing(change: Partial<FilterState>): jasmine.Spy {
      return spyOn(FilterSheetComponent, 'open').and.callFake(
        (_modals, _tablet, model, given) => {
          sheet = model;
          state = given;
          return Promise.resolve({ ...given, ...change });
        },
      );
    }

    const openFilter = () =>
      chooser.tap(
        chooser.element.querySelector<HTMLElement>('app-sheet-head .action'),
      );

    it('keeps to what was chosen, for all groups, and stores it', async () => {
      const opened = choosing({
        sort: BEAN_SORT_AFTER.ROASTER,
        reversed: true,
        picked: ['roaster:Nord', 'roaster:Süd'],
      });
      chooser = await new OpenedBeanChooser(
        storedBean('Kiambu', { roaster: 'Nord' }),
        storedBean('Daterra', { roaster: 'Süd' }),
        storedBean('Gesha'),
        storedBean('Huila', { ...FROZEN, roaster: 'Nord' }),
        storedBean('Sidamo', FROZEN),
      ).open();

      await openFilter();

      expect(chooser.names()).toEqual(['Daterra', 'Kiambu']);
      expect(chooser.folds()).toEqual(['Gefroren, 1 Bohne: false']);
      expect(chooser.element.textContent).toContain('3 von 5 Bohnen');
      const stored = chooser.settings();
      expect(stored.bean_filter_selection.OPEN.bean_roaster).toEqual([
        'Nord',
        'Süd',
      ]);
      expect(stored.bean_sort_selection.OPEN.sort_after).toBe(
        BEAN_SORT_AFTER.ROASTER,
      );
      // The list of the beans has its own.
      expect(stored.bean_filter.OPEN.bean_roaster).toBeUndefined();
    });

    for (const [what, filter] of Object.entries({
      'a filter whose last roaster was unticked': {
        ...noBeanFilter(5),
        bean_roaster: [],
      },
      'a filter with less in it than one has today': { favourite: false },
    })) {
      it(`leaves no bean out for ${what}`, async () => {
        chooser = new OpenedBeanChooser(...SOME);
        chooser.storeFilter(filter);
        await chooser.open();

        expect(chooser.names()).toEqual(['Daterra', 'Kiambu']);
        expect(chooser.element.querySelector('app-active-chips')).toBeNull();
      });
    }

    it('takes a filter back by its chip', async () => {
      choosing({ picked: ['roaster:Nord'] });
      chooser = await new OpenedBeanChooser(
        storedBean('Kiambu', { roaster: 'Nord' }),
        storedBean('Daterra', { roaster: 'Süd' }),
      ).open();
      await openFilter();
      expect(chooser.names()).toEqual(['Kiambu']);

      await chooser.tap(
        chooser.element.querySelector<HTMLElement>('app-active-chips .chip'),
      );

      expect(chooser.names()).toEqual(['Daterra', 'Kiambu']);
    });

    it('takes all of them back where no bean passes', async () => {
      choosing({ only: ['favourite'] });
      chooser = await new OpenedBeanChooser(...SOME).open();
      await openFilter();
      expect(chooser.element.textContent).toContain(
        'Keine Bohne passt zu den Filtern.',
      );

      await chooser.tap(chooser.button('Filter zurücksetzen'));

      expect(chooser.names()).toEqual(['Daterra', 'Kiambu']);
    });

    it('begins at its top again where a filter leaves nothing', async () => {
      choosing({ only: ['favourite'] });
      chooser = new OpenedBeanChooser(...many(300));
      chooser.height = 100;
      await chooser.open({ selectedValues: ['Bean 200'] });
      const scroller = await chooser.scroller();

      await openFilter();

      expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
      expect(await chooser.until(() => scroller.scrollTop === 0)).toBeTrue();
    });

    it('shows how many are set as it opens, also far down at the chosen bean', async () => {
      const count = () =>
        chooser.element.querySelector('app-sheet-head .badge')?.textContent;
      chooser = new OpenedBeanChooser(
        ...many(300).map((bean) => ({ ...bean, roaster: 'Nord' })),
      );
      chooser.storeFilter({ bean_roaster: ['Nord', 'Süd'] });
      await chooser.open({ selectedValues: ['Bean 200'] });

      expect(isInSight('Bean 200')).toBeTrue();
      expect(count()).toBe('2');

      chooser.storeFilter({});
      await chooser.drawn();
      expect(count()).toBeUndefined();
    });

    it('asks for rating, degree and days as well, and counts before it is applied', async () => {
      choosing({
        range: { lower: 3, upper: 5 },
        facets: { roast: ['1.5', '4', '', ''] },
      });
      chooser = await new OpenedBeanChooser(
        storedBean('Kiambu', { rating: 4, roast_range: 2 }),
        storedBean('Daterra', { rating: 4, roast_range: 5 }),
        storedBean('Huila', { rating: 2, roast_range: 2 }),
      ).open();
      await openFilter();

      expect(chooser.names()).toEqual(['Kiambu']);
      expect(sheet.result(state)).toBe('3 Bohnen');
      expect(sheet.result({ ...state, range: { lower: 3, upper: 5 } })).toBe(
        '2 Bohnen',
      );
      const [roast] = sheet.facets;
      expect(roast.title).toBe('Röstung');
      expect(roast.text(['1.5', '4', '', ''])).toBe('Röstgrad 1,5–4');
      expect(roast.text([])).toBe('');
    });
  });

  describe('with a new bean', () => {
    it('chooses what was saved', async () => {
      chooser = await new OpenedBeanChooser(...SOME).open();
      chooser.addBean = () =>
        chooser.stored.update((beans) => [...beans, storedBean('Gesha')]);

      await chooser.tap(chooser.button('Neue Bohne'));

      expect(chooser.answers).toEqual([{ uuids: ['Gesha'] }]);
    });

    it('stays as it was where none was saved, with the focus on its key', async () => {
      chooser = await new OpenedBeanChooser(...SOME).open();

      await chooser.tap(chooser.button('Neue Bohne'));

      expect(chooser.answers).toEqual([]);
      expect(document.activeElement).toBe(chooser.button('Neue Bohne'));
    });
  });

  it('answers with the key at its foot that was pressed', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({
      selectedValues: ['Kiambu'],
      keys: [{ press: 'another', text: 'Weitere Bohne' }],
    });

    await chooser.tap(chooser.button('Weitere Bohne'));

    expect(chooser.answers).toEqual([
      { uuids: ['Kiambu'], pressed: 'another' },
    ]);
  });

  it('ticks several and answers with them by one key', async () => {
    chooser = await new OpenedBeanChooser(...SOME).open({
      multiple: true,
      selectedValues: ['Kiambu'],
    });
    expect(chooser.element.querySelector('h1').textContent).toBe(
      'Bohnen auswählen',
    );
    expect(chooser.row('Kiambu').role).toBe('checkbox');

    await chooser.tap(chooser.row('Daterra'));
    await chooser.tap(chooser.row('Kiambu'));
    expect(chooser.answers).toEqual([]);
    await chooser.tap(chooser.button('Auswählen'));

    expect(chooser.answers).toEqual([{ uuids: ['Daterra'] }]);
  });

  describe('by the keyboard', () => {
    const tabStops = () =>
      chooser
        .rows()
        .filter(({ tabIndex }) => tabIndex === 0)
        .map(({ dataset }) => dataset.bean);

    it('is reached at the chosen bean, else at the first one', async () => {
      chooser = await new OpenedBeanChooser(...SOME).open({
        selectedValues: ['Kiambu'],
      });
      expect(tabStops()).toEqual(['Kiambu']);

      await chooser.with({ selectedValues: [] });
      expect(tabStops()).toEqual(['Daterra']);
    });

    it('moves with the arrow keys and chooses with Enter or Space only', async () => {
      chooser = await new OpenedBeanChooser(...SOME).open();
      chooser.row('Daterra').focus();

      await chooser.press(chooser.row('Daterra'), 'ArrowDown');
      expect(document.activeElement).toBe(chooser.row('Kiambu'));
      expect(chooser.answers).toEqual([]);
      expect(tabStops()).toEqual(['Kiambu']);

      await chooser.press(chooser.row('Kiambu'), 'Enter');
      await chooser.press(chooser.row('Kiambu'), ' ');
      expect(chooser.answers).toEqual([
        { uuids: ['Kiambu'] },
        { uuids: ['Kiambu'] },
      ]);
    });

    it('reaches the last of many beans, which is not drawn before', async () => {
      chooser = await new OpenedBeanChooser(...many(300)).open();
      chooser.row('Bean 000').focus();

      await chooser.press(chooser.row('Bean 000'), 'End');

      expect(document.activeElement).toBe(chooser.row('Bean 299'));
    });
  });
});
