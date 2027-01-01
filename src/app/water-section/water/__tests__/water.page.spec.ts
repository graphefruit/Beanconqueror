import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Settings } from '../../../../classes/settings/settings';
import { Water } from '../../../../classes/water/water';
import {
  ActionSheetComponent,
  ActionSheetOptions,
} from '../../../../components/ui/action-sheet/action-sheet.component';
import { FilterSheetComponent } from '../../../../components/ui/filter-sheet/filter-sheet.component';
import { VirtualListComponent } from '../../../../components/virtual-list/virtual-list.component';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { IWater } from '../../../../interfaces/water/iWater';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { FOCUS_LOST_EVENT } from '../../../../services/a11y/page-focus.service';
import { ReducedMotion } from '../../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { WaterActionRunner } from '../../../../stores/waters/water-action-runner';
import { WaterStore } from '../../../../stores/waters/water.store';
import {
  advance,
  discardPendingTimers,
  withMockClock,
} from '../../../../test-utils/fake-clock';
import { WaterDetailComponent } from '../water-detail/water-detail.component';
import { WaterFormComponent } from '../water-form/water-form.component';
import { WaterPage } from '../water.page';

function water(name: string, finished = false): DeepReadonly<IWater> {
  const entry = new Water();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IWater;
}

describe('WaterPage', () => {
  const entries = signal<readonly DeepReadonly<IWater>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  const hidden = signal<ReadonlySet<string>>(new Set());
  let openForm: jasmine.Spy;
  let runner: jasmine.SpyObj<WaterActionRunner> & {
    hidden: typeof hidden;
  };
  let brewHelper: jasmine.SpyObj<UIBrewHelper>;
  let modals: { create: jasmine.Spy };
  let sheetAnswer: { data?: string; role?: string };
  let navigateForward: jasmine.Spy;
  const split = signal(false);
  const usage = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());

  beforeEach(() => {
    runner = Object.assign(
      jasmine.createSpyObj<WaterActionRunner>('WaterActionRunner', [
        'archive',
        'unarchive',
        'delete',
      ]),
      { hidden },
    );
    runner.archive.and.resolveTo(true);
    runner.unarchive.and.resolveTo(true);
    runner.delete.and.callFake(async (_water, ask, gone) => {
      const choice = await ask(4);
      if (choice === 'delete') {
        gone();
        return 'deleted';
      }
      return choice === 'archive' ? 'archived' : 'cancelled';
    });
    brewHelper = jasmine.createSpyObj<UIBrewHelper>('UIBrewHelper', [
      'showAssociatedBrews',
    ]);
    brewHelper.showAssociatedBrews.and.resolveTo();
    sheetAnswer = { data: 'delete', role: 'chosen' };
    modals = {
      create: jasmine.createSpy('create').and.callFake(() =>
        Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve(sheetAnswer),
        }),
      ),
    };
    entries.set([]);
    hidden.set(new Set());
    split.set(false);
    usage.set(new Map());
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    settings.set({ ...new Settings(), show_archived_waters: true });
    openForm = spyOn(WaterFormComponent, 'open').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: WaterStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: ModalController, useValue: modals },
        { provide: WaterActionRunner, useValue: runner },
        { provide: BrewUsageStore, useValue: { byWater: usage } },
        { provide: UIBrewHelper, useValue: brewHelper },
        { provide: UIImage, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split },
        },
        { provide: NavController, useValue: { navigateForward } },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
      ],
    });
  });

  function page(): WaterPage {
    return TestBed.createComponent(WaterPage).componentInstance;
  }

  const names = (shown: WaterPage) =>
    shown.shownEntries().map((entry) => entry.name);

  it('lists the current and the archived waters by name, following the store', () => {
    const shown = page();
    entries.set([
      water('Zassenhaus', true),
      water('Öl-Mühle'),
      water('Hand water'),
      water('Comandante', true),
    ]);

    expect(names(shown)).toEqual(['Hand water', 'Öl-Mühle']);
    shown.showArchive();
    expect(names(shown)).toEqual(['Comandante', 'Zassenhaus']);
    expect(shown.archiveCount()).toBe(2);
  });

  it('leaves out the waters whose deletion can still be undone', () => {
    const shown = page();
    entries.set([water('Hand water'), water('Niche')]);
    hidden.set(new Set(['Niche']));

    expect(names(shown)).toEqual(['Hand water']);
  });

  it('ends the list with the archive while waters are archived and the settings show them (V5 T10)', () => {
    const shown = page();
    const kinds = () => shown.rows().map((row) => row.kind);
    entries.set([water('Hand water')]);
    expect(kinds()).toEqual(['card']);

    entries.set([water('Hand water'), water('Zassenhaus', true)]);
    expect(kinds()).toEqual(['card', 'archiveRow']);
    expect(shown.chips()).toEqual([]);
    shown.showArchive();
    expect(shown.segment()).toBe('archive');
    // The same head with the chip "Archive ×", no head above the cards (V4 K3).
    expect(kinds()).toEqual(['card']);
    expect(shown.chips()).toEqual([
      { key: 'show', label: 'PREPARATION_LIST_SHOW_ARCHIVE' },
    ]);
    expect(shown.status()).toBe('WATER_LIST_STATUS_OTHER');

    shown.removeChip();
    expect(shown.segment()).toBe('open');
    expect(shown.chips()).toEqual([]);

    shown.showArchive();
    settings.set({ ...new Settings(), show_archived_waters: false });
    expect(shown.segment()).toBe('open');
    expect(kinds()).toEqual(['card']);
    expect(shown.chips()).toEqual([]);
  });

  it('says how many waters the archive shows of all (V4 K3 "1 of 2 waters")', () => {
    TestBed.inject(TranslateService).setTranslation('en', {
      PREPARATION_LIST_SHOW_ARCHIVE: 'Archive',
      WATER_LIST_STATUS_OTHER: '{{shown}} of {{total}} waters',
    });
    TestBed.inject(TranslateService).use('en');
    const shown = page();
    entries.set([water('Hand water'), water('Zassenhaus', true)]);
    shown.showArchive();
    expect(shown.chips()).toEqual([{ key: 'show', label: 'Archive' }]);
    // The number on the button to sort and filter is said, too.
    expect(shown.filterSay()).toBe(
      'LIST_FILTER_SORTED_SCREEN_READER, LIST_FILTER_SAY_SET_ONE',
    );
    expect(shown.status()).toBe('1 of 2 waters');
  });

  it(
    'says the status of the archive politely once the list has settled, and which filter went with the count left',
    withMockClock(async () => {
      TestBed.inject(TranslateService).setTranslation('en', {
        WATER_LIST_STATUS_OTHER: '{{shown}} of {{total}} waters',
        WATER_LIST_COUNT_ONE: '1 water',
        PREPARATION_LIST_SHOW_ARCHIVE: 'Archive',
        LIST_FILTER_REMOVED: 'Filter {{name}} removed, {{count}}',
      });
      TestBed.inject(TranslateService).use('en');
      const announce = spyOn(TestBed.inject(Announcer), 'announce');
      entries.set([water('Hand water'), water('Zassenhaus', true)]);
      const fixture = TestBed.createComponent(WaterPage);
      fixture.detectChanges();
      await advance(600);
      expect(announce).not.toHaveBeenCalled();

      fixture.componentInstance.showArchive();
      fixture.detectChanges();
      await advance(599);
      expect(announce).not.toHaveBeenCalled();
      await advance(1);
      expect(announce).toHaveBeenCalledOnceWith(
        '1 of 2 waters',
        'polite',
        'equipment-list-status',
      );

      // What changes within the pause is said once, as it ends.
      announce.calls.reset();
      fixture.componentInstance.query.set('q');
      fixture.detectChanges();
      await advance(300);
      fixture.componentInstance.query.set('');
      fixture.detectChanges();
      await advance(599);
      expect(announce).not.toHaveBeenCalled();
      await advance(1);
      expect(announce).toHaveBeenCalledOnceWith(
        '1 of 2 waters',
        'polite',
        'equipment-list-status',
      );

      // Without a filter left: the count that shows, without "of".
      announce.calls.reset();
      fixture.componentInstance.removeChip();
      fixture.detectChanges();
      await advance(600);
      expect(announce).toHaveBeenCalledOnceWith(
        'Filter Archive removed, 1 water',
        'polite',
        'equipment-list-status',
      );
      announce.calls.reset();

      // Leaving the page drops a status still waiting.
      fixture.componentInstance.showArchive();
      fixture.detectChanges();
      fixture.destroy();
      await advance(600);
      expect(announce).not.toHaveBeenCalled();
      discardPendingTimers();
    }),
  );

  it('shows the current waters from their top once the chip is removed', async () => {
    entries.set([water('Hand water'), water('Zassenhaus', true)]);
    const fixture = TestBed.createComponent(WaterPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.showArchive();
    const toTop = spyOn(VirtualListComponent.prototype, 'scrollToTop');

    fixture.componentInstance.removeChip();

    expect(toTop).toHaveBeenCalledTimes(1);
  });

  it('brings the archive row on the screen on Back from the archive, where the focus goes (V4 2.1)', async () => {
    entries.set([water('Hand water'), water('Zassenhaus', true)]);
    const fixture = TestBed.createComponent(WaterPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.showArchive();
    const toRow = spyOn(VirtualListComponent.prototype, 'scrollToKey');
    const toTop = spyOn(VirtualListComponent.prototype, 'scrollToTop');

    await fixture.componentInstance.mayLeave('/home/profile');

    expect(toRow).toHaveBeenCalledOnceWith('archive-row');
    expect(toTop).not.toHaveBeenCalled();
  });

  it('leaves the archive first on Back to the profile', async () => {
    const shown = page();
    entries.set([water('Hand water'), water('Zassenhaus', true)]);
    shown.showArchive();

    // Back is named after where it goes: the current waters first.
    expect(shown.backTo()).toBe('WATER_SECTION.NAV_WATER');
    expect(await shown.mayLeave('/home/profile')).toBeFalse();
    expect(shown.segment()).toBe('open');
    expect(shown.backTo()).toBe('NAV_PROFILE');
    expect(await shown.mayLeave('/home/profile')).toBeTrue();
  });

  it('goes back to the current waters when the archive is emptied', () => {
    const shown = page();
    entries.set([water('Hand water'), water('Zassenhaus', true)]);
    shown.showArchive();

    entries.set([water('Hand water'), water('Zassenhaus')]);

    expect(shown.segment()).toBe('open');
    expect(names(shown)).toEqual(['Hand water', 'Zassenhaus']);
  });

  it('offers the search as soon as there is a water, by a word of the name', () => {
    const shown = page();
    expect(shown.showSearch()).toBeFalse();
    entries.set([water('Grinder 1'), water('Mahlkönig EK43', true)]);
    expect(shown.showSearch()).toBeTrue();
    shown.query.set('ek');
    expect(names(shown)).toEqual(['Mahlkönig EK43']);
    expect(shown.rows()[0].kind).toBe('archiveHead');
    expect(shown.searching()).toBeTrue();

    entries.set([water('Grinder 1'), water('Mahlkönig EK43')]);
    expect(names(shown)).toEqual(['Mahlkönig EK43']);
    expect(shown.rows()[0].kind).toBe('card');
  });

  it('finds archived waters under their head while searching, and counts what it shows (V5-11)', () => {
    TestBed.inject(TranslateService).setTranslation('en', {
      TAB_ARCHIVE: 'Archive',
      LIST_IN_ARCHIVE_HEAD: 'In the archive',
      WATER_LIST_ARCHIVE_ROW_SAY_OTHER: 'Archive, {{count}} waters',
      WATER_LIST_ARCHIVE_ROW_SAY_ONE: 'Archive, 1 water',
      WATER_LIST_IN_ARCHIVE_SAY_ONE: 'In the archive, 1 water',
    });
    TestBed.inject(TranslateService).use('en');
    const shown = page();
    entries.set([
      water('Comandante C40'),
      water('Zassenhaus', true),
      water('Kinu', true),
      water('Comandante MK3', true),
    ]);

    shown.query.set('zass');
    expect(shown.rows().map((row) => row.kind)).toEqual([
      'archiveHead',
      'card',
    ]);
    expect(names(shown)).toEqual(['Zassenhaus']);
    expect(shown.archiveTexts().head).toBe('In the archive');
    expect(shown.archiveTexts().headSay).toBe('In the archive, 1 water');

    shown.query.set('');
    shown.showArchive();
    shown.query.set('coman');
    expect(shown.rows().map((row) => row.kind)).toEqual(['card']);
  });

  it('opens and closes each card on its own', () => {
    const shown = page();
    shown.toggle(water('A'));
    shown.toggle(water('B'));
    expect([...shown.open()]).toEqual(['A', 'B']);
    shown.toggle(water('A'));
    expect([...shown.open()]).toEqual(['B']);
  });

  it('closes every card when the archive or the current waters are shown', () => {
    entries.set([water('A'), water('B'), water('C', true)]);
    const shown = page();
    shown.toggle(water('A'));
    shown.toggle(water('B'));
    shown.showArchive();
    expect(shown.open().size).toBe(0);
  });

  it('restores an archived water from the bar of its card (V4 K3)', async () => {
    const shown = page();
    entries.set([water('A'), water('Z', true)]);
    shown.showArchive();
    shown.toggle(water('Z', true));

    await shown.act(water('Z', true), 'UNARCHIVE');

    expect(runner.unarchive.calls.allArgs()).toEqual([
      [{ uuid: 'Z', name: 'Z' }],
    ]);
    expect(shown.open().has('Z')).toBeFalse();
  });

  it('adds and edits a water in dialogs and shows its page on a phone', async () => {
    const shown = page();
    await shown.add();
    await shown.act(water('A'), 'EDIT');
    await shown.act(water('A'), 'DETAIL');

    expect(openForm.calls.allArgs()).toEqual([
      [modals, { water: undefined, copyOf: undefined }],
      [modals, { water: water('A'), copyOf: undefined }],
    ]);
    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/water',
      'A',
    ]);
  });

  it('shows the current waters once a water added from the archive is saved', async () => {
    const shown = page();
    entries.set([water('A'), water('Z', true)]);
    shown.showArchive();
    openForm.and.callFake(async () => {
      entries.set([water('A'), water('B'), water('Z', true)]);
    });
    await shown.add();
    expect(shown.segment()).toBe('open');
    expect(names(shown)).toEqual(['A', 'B']);

    // Closed without saving: the archive stays.
    shown.showArchive();
    openForm.and.resolveTo();
    await shown.add();
    expect(shown.segment()).toBe('archive');
  });

  describe('on a wide tablet', () => {
    let confirmLeave: jasmine.Spy;

    beforeEach(() => {
      split.set(true);
      confirmLeave = jasmine.createSpy('confirmLeave').and.resolveTo(true);
      entries.set([water('A'), water('B'), water('C')]);
    });

    /** The page with a form in the right column that answers `confirmLeave`. */
    function withForm(shown: WaterPage): WaterPage {
      (shown as unknown as { paneForm: () => unknown }).paneForm = () =>
        shown.paneForming() ? { confirmLeave } : undefined;
      return shown;
    }

    it('shows the first water beside the list, then the one chosen', async () => {
      const shown = withForm(page());
      expect(shown.selected()?.name).toBe('A');
      await shown.choose(water('B'));
      expect(shown.selected()?.name).toBe('B');
      expect(confirmLeave).not.toHaveBeenCalled();
      expect(shown.columns()).toBeTrue();
    });

    it('edits and adds in the right column', async () => {
      const shown = withForm(page());
      shown.edit(water('B'));
      expect(shown.editing()?.name).toBe('B');

      await shown.add();
      expect(shown.pane().kind).toBe('new');
      expect(openForm.calls.count()).toBe(0);
    });

    it('keeps the water being edited marked in the list, none while adding', async () => {
      const shown = withForm(page());
      expect(shown.current()).toBe(water('A').config.uuid);
      shown.edit(water('B'));
      expect(shown.current()).toBe(water('B').config.uuid);
      await shown.add();
      expect(shown.current()).toBeUndefined();
    });

    it('asks before another water replaces a form with changes', async () => {
      const shown = withForm(page());
      shown.edit(water('A'));
      confirmLeave.and.resolveTo(false);
      await shown.choose(water('C'));
      expect(shown.pane().kind).toBe('edit');
      expect(await shown.mayLeave()).toBeFalse();

      confirmLeave.and.resolveTo(true);
      await shown.choose(water('C'));
      expect(shown.pane().kind).toBe('detail');
      expect(shown.selected()?.name).toBe('C');
    });

    it('offers no "+" while a form is open beside the list', async () => {
      // Detail and form have their own specs; here only the "+" counts.
      TestBed.overrideComponent(WaterPage, {
        remove: { imports: [WaterDetailComponent, WaterFormComponent] },
        add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      });
      const fixture = TestBed.createComponent(WaterPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('app-add-button button')).not.toBeNull();

      withForm(fixture.componentInstance).edit(water('B'));
      fixture.detectChanges();
      expect(element.querySelector('app-add-button button')).toBeNull();
    });

    it('offers the "+" in the archive, too, which adds a current water (V4 K3 2.8)', async () => {
      TestBed.overrideComponent(WaterPage, {
        remove: { imports: [WaterDetailComponent, WaterFormComponent] },
        add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      });
      entries.set([water('A'), water('Z', true)]);
      const fixture = TestBed.createComponent(WaterPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('app-add-button button')).not.toBeNull();

      fixture.componentInstance.showArchive();
      fixture.detectChanges();
      expect(element.querySelector('app-add-button button')).not.toBeNull();
    });

    it('edits in the right column from the sheet, which has no details there', async () => {
      const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo('EDIT');
      const shown = withForm(page());

      await shown.more(water('B'));

      const roles = pick.calls
        .mostRecent()
        .args[1].groups()
        .flatMap((group) => group.actions.map((entry) => entry.role));
      expect(roles).not.toContain('DETAIL');
      expect(shown.editing()?.name).toBe('B');
      expect(openForm.calls.count()).toBe(0);
    });

    it('asks before an action of the sheet takes the place of a form with changes', async () => {
      const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo('ARCHIVE');
      const shown = withForm(page());
      shown.edit(water('A'));
      confirmLeave.and.resolveTo(false);

      await shown.more(water('A'));
      expect(runner.archive.calls.count()).toBe(0);
      expect(shown.pane().kind).toBe('edit');

      confirmLeave.and.resolveTo(true);
      await shown.more(water('A'));
      expect(runner.archive.calls.count()).toBe(1);
      expect(shown.pane().kind).toBe('detail');

      // Showing the brews leaves the form as it is.
      pick.and.resolveTo('SHOW_BREWS');
      shown.edit(water('B'));
      confirmLeave.calls.reset();
      await shown.more(water('B'));
      expect(confirmLeave).not.toHaveBeenCalled();
      expect(shown.pane().kind).toBe('edit');
    });

    it('edits the water as it was when the form opened, whatever the store hands later', () => {
      const shown = withForm(page());
      const opened = water('B');
      shown.edit(opened);

      entries.set([water('A'), { ...water('B'), name: 'B2' }, water('C')]);
      expect(shown.editing()).toBe(opened);
    });

    it('duplicates beside the list, not in a dialog over it', async () => {
      spyOn(ActionSheetComponent, 'pick').and.resolveTo('DUPLICATE');
      const shown = withForm(page());

      await shown.more(water('B'));

      expect(openForm).not.toHaveBeenCalled();
      expect(shown.pane().kind).toBe('new');
      expect(shown.copying()?.name).toBe('B');
      expect(shown.current()).toBeUndefined();
    });

    it('keeps the form when the tablet is turned', () => {
      const shown = page();
      shown.edit(water('A'));
      split.set(false);
      expect(shown.columns()).toBeTrue();
      shown.formClosed(false);
      expect(shown.columns()).toBeFalse();
    });

    it('shows a water just added once it is saved, from the archive, too', async () => {
      entries.set([water('A'), water('B'), water('C'), water('Z', true)]);
      const shown = withForm(page());
      shown.showArchive();
      await shown.add();
      entries.set([
        water('A'),
        water('B'),
        water('C'),
        water('D'),
        water('Z', true),
      ]);
      shown.formClosed(true);
      expect(shown.pane().kind).toBe('detail');
      expect(shown.segment()).toBe('open');
      expect(shown.selected()?.name).toBe('D');
    });

    it('shows the next water once the one shown has left the list', async () => {
      const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo('ARCHIVE');
      runner.archive.and.callFake(() => {
        entries.set([water('A'), water('B', true), water('C')]);
        return Promise.resolve(true);
      });
      const shown = page();
      await shown.choose(water('B'));
      await shown.more(water('B'));
      expect(pick).toHaveBeenCalledTimes(1);
      expect(shown.selected()?.name).toBe('C');
    });
  });

  describe('sort and filter (V4 C6)', () => {
    it('sorts by last use first, then as the sheet sets it: by brews, by name, the archive (V4 K3, V5-11 b)', async () => {
      usage.set(
        new Map([
          [
            'B',
            {
              brews: 5,
              lastBrew: { config: { unix_timestamp: 10 } },
            } as unknown as EquipmentUsage,
          ],
        ]),
      );
      entries.set([water('A'), water('B'), water('Z', true)]);
      const open = spyOn(FilterSheetComponent, 'open').and.resolveTo({
        sort: 'brews',
        reversed: false,
        only: [],
        picked: [],
      });
      const shown = page();
      // Used last first; B has a brew.
      expect(names(shown)).toEqual(['B', 'A']);
      expect(shown.filterSay()).toBe('LIST_FILTER_SORTED_SCREEN_READER');

      await shown.openFilter();

      const [, , model, state] = open.calls.mostRecent().args;
      expect(model.sorts.map((sort) => sort.value)).toEqual([
        'lastUsed',
        'name',
        'brews',
      ]);
      expect(model.only.map((only) => [only.value, only.count])).toEqual([
        ['archive', 1],
      ]);
      expect(model.result({ ...state, only: ['archive'] })).toBe(
        'WATER_LIST_COUNT_ONE',
      );
      expect(model.groups).toEqual([]);
      expect(state).toEqual({
        sort: 'lastUsed',
        reversed: false,
        only: [],
        picked: [],
      });
      expect(names(shown)).toEqual(['B', 'A']);

      open.and.resolveTo({
        sort: 'name',
        reversed: true,
        only: ['archive'],
        picked: [],
      });
      await shown.openFilter();
      expect(shown.segment()).toBe('archive');
      expect(names(shown)).toEqual(['Z']);
      expect(shown.chips()).toEqual([
        { key: 'show', label: 'PREPARATION_LIST_SHOW_ARCHIVE' },
      ]);

      // Z to A in the order of the language, the current ones as well.
      open.and.resolveTo({
        sort: 'name',
        reversed: true,
        only: [],
        picked: [],
      });
      await shown.openFilter();
      expect(names(shown)).toEqual(['B', 'A']);
    });

    it('keeps the list as it was when the sheet closes without its button', async () => {
      entries.set([water('B'), water('A')]);
      spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);
      const shown = page();
      await shown.openFilter();
      expect(names(shown)).toEqual(['A', 'B']);
    });

    it('offers neither sort nor filter without a water', () => {
      expect(page().filterSay()).toBe('');
    });
  });

  it('says that no water was added and offers to add the first', () => {
    const fixture = TestBed.createComponent(WaterPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('WATER_LIST_EMPTY');
    expect(element.querySelector('app-archive-row')).toBeNull();
    expect(element.querySelector('ion-searchbar')).toBeNull();
    // V4 C7: the first one is added from the empty list, too.
    const first = element.querySelector<HTMLElement>(
      'app-empty-state ion-button.main',
    );
    expect(first?.textContent?.trim()).toBe('ADD_WATER');
    const add = spyOn(fixture.componentInstance, 'add').and.resolveTo();
    first?.click();
    expect(add).toHaveBeenCalledTimes(1);
  });

  describe('the menu of a card', () => {
    let pick: jasmine.Spy;

    beforeEach(() => {
      pick = spyOn(ActionSheetComponent, 'pick');
    });

    async function choose(
      role: string | undefined,
      name = 'Hand',
    ): Promise<void> {
      pick.and.resolveTo(role);
      const shown = page();
      await shown.more(water(name));
    }

    it('names the brews and offers archiving for a current water', async () => {
      const shown = page();
      pick.and.resolveTo(undefined);
      await shown.more(water('Hand'));

      const items = (pick.calls.mostRecent().args[1] as ActionSheetOptions)
        .groups()
        .flatMap((group) => group.actions.map((entry) => entry.role));
      expect(items).toEqual([
        'DETAIL',
        'EDIT',
        'DUPLICATE',
        'ARCHIVE',
        'DELETE',
      ]);
      expect(shown.menuFor()).toBeNull();
    });

    it('carries out Edit and Details of the sheet as the buttons of the card do', async () => {
      await choose('EDIT');
      await choose('DETAIL');
      expect(openForm.calls.count()).toBe(1);
      expect(navigateForward).toHaveBeenCalledOnceWith([
        '/home/profile/water',
        'Hand',
      ]);
      expect(runner.archive.calls.count()).toBe(0);
    });

    it('shows the brews of the water', async () => {
      await choose('SHOW_BREWS');
      expect(brewHelper.showAssociatedBrews.calls.allArgs()).toEqual([
        ['Hand', 'water'],
      ]);
    });

    it('opens a copy of the water in the form, without asking anything else', async () => {
      await choose('DUPLICATE');
      expect(openForm.calls.allArgs()).toEqual([
        [modals, { water: undefined, copyOf: water('Hand') }],
      ]);
      expect(runner.archive.calls.count()).toBe(0);
    });

    it('archives and restores through the runner', async () => {
      await choose('ARCHIVE');
      await choose('UNARCHIVE');
      expect(runner.archive.calls.allArgs()).toEqual([
        [{ uuid: 'Hand', name: 'Hand' }],
      ]);
      expect(runner.unarchive.calls.count()).toBe(1);
    });

    it('keeps the other cards open once a card has left the list', async () => {
      const shown = page();
      shown.toggle(water('Hand'));
      shown.toggle(water('Niche'));
      pick.and.resolveTo('ARCHIVE');
      await shown.more(water('Hand'));
      expect([...shown.open()]).toEqual(['Niche']);

      shown.toggle(water('Rest'));
      pick.and.resolveTo('DELETE');
      await shown.more(water('Niche'));
      expect([...shown.open()]).toEqual(['Rest']);
    });

    it('asks in a sheet before deleting a water with brews', async () => {
      await choose('DELETE');
      expect(runner.delete.calls.count()).toBe(1);
      const options = modals.create.calls.mostRecent().args[0] as {
        componentProps: object;
        htmlAttributes: Record<string, string>;
      };
      // The brews stay: the sheet says so and deleting is "Delete anyway".
      expect(options.componentProps).toEqual({
        brews: 4,
        deletePlural: 'WATER_DELETE_SHEET_DELETE',
        titlePlural: 'WATER_DELETE_SHEET_TITLE',
        textPlural: 'WATER_DELETE_SHEET_TEXT',
        params: { name: 'Hand' },
        archived: false,
      });
      // Named for the water (V4 B2), the brews in the text.
      expect(options.htmlAttributes['aria-label']).toBe(
        'WATER_DELETE_SHEET_TITLE_OTHER',
      );

      sheetAnswer = { role: 'cancel' };
      await choose('DELETE');
      sheetAnswer = { data: 'archive', role: 'chosen' };
      await choose('DELETE');
      expect(runner.delete.calls.count()).toBe(3);
    });

    it('moves the focus to the next card once a card has left the list', async () => {
      entries.set([water('Hand'), water('Niche')]);
      const fixture = TestBed.createComponent(WaterPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const focus = spyOn(HTMLElement.prototype, 'focus');
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);

      await fixture.componentInstance.more(water('Niche'));
      fixture.detectChanges();
      await fixture.whenStable();

      // None is left: the way to add the first.
      // A test before may still look for its own focus.
      const target = focus.calls
        .all()
        .map(({ object }) => object as HTMLElement)
        .find((part) => (fixture.nativeElement as HTMLElement).contains(part));
      expect(target.matches('app-empty-state ion-button.main')).toBeTrue();
    });

    it('gives focus that is lost once the menu has closed to the next card, not the title', async () => {
      entries.set([water('Hand'), water('Niche')]);
      const fixture = TestBed.createComponent(WaterPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const fab = (
        fixture.nativeElement as HTMLElement
      ).querySelector<HTMLElement>('app-add-button button');
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);
      await fixture.componentInstance.more(water('Niche'));
      const focus = spyOn(fab, 'focus');

      const lost = new Event(FOCUS_LOST_EVENT, { cancelable: true });
      document.dispatchEvent(lost);
      const again = new Event(FOCUS_LOST_EVENT, { cancelable: true });
      document.dispatchEvent(again);

      expect(lost.defaultPrevented).toBeTrue();
      expect(focus.calls.count()).toBe(1);
      // Only once: a later loss of focus is left to the page.
      expect(again.defaultPrevented).toBeFalse();
    });

    it('leaves focus lost later to the page once the next card has it', async () => {
      entries.set([water('Hand'), water('Niche')]);
      const fixture = TestBed.createComponent(WaterPage);
      fixture.detectChanges();
      await fixture.whenStable();
      spyOn(HTMLElement.prototype, 'focus').and.callFake(function (
        this: HTMLElement,
      ) {
        Object.defineProperty(document, 'activeElement', {
          configurable: true,
          get: () => this,
        });
      });
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);
      await fixture.componentInstance.more(water('Niche'));
      fixture.detectChanges();
      await fixture.whenStable();
      delete (document as { activeElement?: unknown }).activeElement;

      const lost = new Event(FOCUS_LOST_EVENT, { cancelable: true });
      document.dispatchEvent(lost);

      expect(lost.defaultPrevented).toBeFalse();
    });

    it('leaves focus lost to the page while the list is hidden in the stack', async () => {
      entries.set([water('Hand'), water('Niche')]);
      const fixture = TestBed.createComponent(WaterPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      const fab = element.querySelector<HTMLElement>('app-add-button button');
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);
      await fixture.componentInstance.more(water('Niche'));
      const focus = spyOn(fab, 'focus');
      element.classList.add('ion-page-hidden');

      const lost = new Event(FOCUS_LOST_EVENT, { cancelable: true });
      document.dispatchEvent(lost);

      expect(lost.defaultPrevented).toBeFalse();
      expect(focus).not.toHaveBeenCalled();
    });
  });

  it('opens a card and scrolls it clear of the add button', async () => {
    entries.set([water('Hand')]);
    const fixture = TestBed.createComponent(WaterPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const shown = fixture.componentInstance;

    shown.toggle(water('Hand'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(shown.open().has('Hand')).toBeTrue();
  });

  it('heads the list with its title and searches what the head reports', async () => {
    entries.set([water('Niche'), water('Hand')]);
    const fixture = TestBed.createComponent(WaterPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-bar-title h1')).not.toBeNull();
    // The search scrolls with the list; the bar with the title stays.
    expect(element.querySelector('ion-header app-list-head')).toBeNull();
    expect(element.querySelector('ion-content app-list-head')).not.toBeNull();
    element
      .querySelector('ion-searchbar')
      .dispatchEvent(new CustomEvent('ionInput', { detail: { value: 'ni' } }));
    expect(fixture.componentInstance.query()).toBe('ni');
    expect(names(fixture.componentInstance)).toEqual(['Niche']);
  });

  it('heads the right column with the bar of the details, and counts the filter set', async () => {
    entries.set([water('Niche'), water('Old', true)]);
    split.set(true);
    const fixture = TestBed.createComponent(WaterPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const bar = element.querySelector('app-detail-bar');
    expect(bar.querySelector('h1').textContent).toBe('BREW_DATA_WATER');
    expect(bar.querySelector('.back')).toBeNull();
    expect(element.querySelector('app-list-head .badge')).toBeNull();

    bar.querySelector<HTMLElement>('.edit').click();
    expect(fixture.componentInstance.editing()?.name).toBe('Niche');
    fixture.componentInstance.formClosed(false);
    fixture.componentInstance.showArchive();
    fixture.detectChanges();
    expect(element.querySelector('app-list-head .badge').textContent).toBe('1');
  });
});
