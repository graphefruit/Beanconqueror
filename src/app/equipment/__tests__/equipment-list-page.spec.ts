import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
  Signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { ListHeadComponent } from '../../../components/list-head/list-head.component';
import { ActiveChipsComponent } from '../../../components/ui/active-chips/active-chips.component';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../../../components/ui/filter-sheet/filter-sheet.component';
import { GroupHeadComponent } from '../../../components/ui/group-head/group-head.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import { EquipmentUsage } from '../../../stores/brews/brew-usage.store';
import { advance, withMockClock } from '../../../test-utils/fake-clock';
import {
  EquipmentKind,
  EquipmentListPage,
  ListEntry,
} from '../equipment-list-page';

interface Item extends ListEntry {
  readonly use: string;
}

function item(name: string, use: string, finished = false): Item {
  return { name, use, finished, config: { uuid: name } };
}

const BASKET = item('Basket', 'ESPRESSO');
const TAMPER = item('Tamper', 'ESPRESSO');
const PAPER = item('Paper', 'FILTER');
const SCALE = item('Scale', 'GENERAL');
const OLD_BASKET = item('Old basket', 'ESPRESSO', true);
const OLD_PAPER = item('Old paper', 'FILTER', true);
const ALL = [BASKET, TAMPER, PAPER, SCALE, OLD_BASKET, OLD_PAPER];

const entries = signal<readonly Item[]>([]);
const usage = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());

const GROUPS = {
  title: 'Use',
  options: [
    { value: 'GENERAL', label: 'General' },
    { value: 'ESPRESSO', label: 'Espresso' },
    { value: 'FILTER', label: 'Filter' },
  ],
  valueOf: (entry: Item) => entry.use,
};

const byName = (some: readonly Item[]) =>
  [...some].sort((a, b) => a.name.localeCompare(b.name));

const KIND: EquipmentKind<Item> = {
  entries,
  hidden: signal<ReadonlySet<string>>(new Set()),
  lists: (all) => ({
    open: byName(all.filter((entry) => !entry.finished)),
    archive: byName(all.filter((entry) => entry.finished)),
  }),
  showArchive: signal(true),
  title: 'Items',
  route: '/items',
  cardAttr: 'data-item',
  texts: 'ITEM',
  usage,
  firstSort: 'name',
  groups: GROUPS,
};

/** A list of equipment in groups, as plain as it can be. */
@Component({
  selector: 'app-probe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListHeadComponent, ActiveChipsComponent, GroupHeadComponent],
  template: `
    <app-list-head
      searchName="Search"
      [searchable]="showSearch()"
      [query]="query()"
      [filterLabel]="filterSay()"
      [filterCount]="chips().length"
    />
    @if (chips().length > 0) {
      <app-active-chips
        [chips]="chips()"
        [status]="status()"
        (removed)="removeChip($event)"
        (cleared)="resetFilters()"
      />
    }
    @if (shownEntries().length === 0) {
      <p class="empty">None</p>
    }
    @for (row of rows(); track row.key) {
      @switch (row.kind) {
        @case ('card') {
          <div class="card">{{ row.entry.name }}</div>
        }
        @case ('group') {
          <app-group-head
            [label]="groupWords()[row.key].label"
            [count]="row.count"
            [say]="groupWords()[row.key].say"
          />
        }
      }
    }
  `,
})
class ProbePage extends EquipmentListPage<Item, never> {
  protected readonly kind: EquipmentKind<Item> = KIND;
  protected readonly paneForm: Signal<undefined> = signal(undefined);
  /** What the form adds before it closes. */
  public adds: Item | undefined;

  protected openForm(): Promise<void> {
    const added = this.adds;
    if (added) {
      entries.update((all) => [...all, added]);
    }
    return Promise.resolve();
  }

  protected pick(): Promise<string | undefined> {
    return Promise.resolve(undefined);
  }

  protected run(): Promise<void> {
    return Promise.resolve();
  }
}

@Component({
  selector: 'app-section-probe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GroupHeadComponent],
  template: `
    @for (row of rows(); track row.key) {
      @if (row.kind === 'group') {
        <app-group-head
          [label]="groupWords()[row.key].label"
          [count]="row.count"
          [say]="groupWords()[row.key].say"
        />
      }
    }
  `,
})
class SectionProbePage extends ProbePage {
  protected override readonly kind: EquipmentKind<Item> = {
    ...KIND,
    groups: { ...GROUPS, asSections: true },
  };
}

describe('EquipmentListPage with groups', () => {
  const split = signal(false);
  let toast: jasmine.SpyObj<UIToast>;
  let sheet: jasmine.Spy<typeof FilterSheetComponent.open>;
  let fixture: ComponentFixture<ProbePage>;
  let page: ProbePage;

  beforeEach(() => {
    entries.set(ALL);
    usage.set(new Map());
    split.set(false);
    sheet = spyOn(FilterSheetComponent, 'open');
    toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.resolveTo(false);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: UIToast, useValue: toast },
        { provide: ModalController, useValue: {} },
        { provide: NavController, useValue: {} },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
        {
          provide: TabletLayoutService,
          useValue: { tablet: computed(() => split()), split },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      PREPARATION_LIST_SHOW_ARCHIVE: 'Archive',
      LIST_FILTER_REMOVED: 'Filter {{name}} removed, {{count}}',
      ITEM_STATUS_OTHER: '{{shown}} of {{total}} items',
      ITEM_COUNT_ONE: '{{count}} item',
      ITEM_COUNT_OTHER: '{{count}} items',
      ITEM_ARCHIVE_ROW_ONE: 'Archive, {{count}} item',
      ITEM_ARCHIVE_ROW_OTHER: 'Archive, {{count}} items',
      ITEM_IN_ARCHIVE_SAY_ONE: 'In the archive, {{count}} item',
    });
    translate.use('en');
    fixture = TestBed.createComponent(ProbePage);
    page = fixture.componentInstance;
  });

  /** The sheet, closed with `change` of what it was given. */
  async function choose(change: Partial<FilterState>): Promise<{
    model: FilterSheetModel;
    state: FilterState;
  }> {
    let given: { model: FilterSheetModel; state: FilterState } | undefined;
    sheet.and.callFake(
      (
        _modals: ModalController,
        _tablet: boolean,
        model: FilterSheetModel,
        state: FilterState,
      ) => {
        given = { model, state };
        return Promise.resolve({ ...state, ...change });
      },
    );
    await page.openFilter();
    if (!given) {
      throw new Error('The sheet did not open');
    }
    return given;
  }

  const names = () => page.shownEntries().map((entry) => entry.name);
  const chips = () => page.chips().map((chip) => chip.label);
  const element = () => fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(element().querySelectorAll(selector), (one) =>
      one.textContent?.trim(),
    );
  const chip = (label: string) =>
    Array.from(element().querySelectorAll<HTMLElement>('.chip')).find(
      (one) => one.textContent?.trim() === label,
    );

  it('offers the groups in the sheet with what is picked', async () => {
    await choose({ picked: ['FILTER'] });
    const { model, state } = await choose({});

    expect(state.picked).toEqual(['FILTER']);
    expect(model.groups).toEqual([{ title: 'Use', options: GROUPS.options }]);
  });

  it('shows only the entries of the group picked, with its chip and the count of all', async () => {
    await choose({ picked: ['ESPRESSO'] });

    expect(names()).toEqual(['Basket', 'Tamper']);
    expect(page.chips()).toEqual([{ key: 'ESPRESSO', label: 'Espresso' }]);
    expect(page.status()).toBe('2 of 6 items');
    // The way to the archive counts what waits there under the filter.
    expect(page.rows().at(-1)).toEqual(
      jasmine.objectContaining({ kind: 'archiveRow', count: 1 }),
    );
    expect(page.archiveTexts().row).toBe('Archive, 1 item');
  });

  it('shows the entries of several groups, each with a chip', async () => {
    await choose({ picked: ['FILTER', 'ESPRESSO'] });

    expect(names()).toEqual(['Basket', 'Paper', 'Tamper']);
    expect(chips()).toEqual(['Espresso', 'Filter']);
  });

  it('has no way to an archive without an entry that passes', async () => {
    await choose({ picked: ['GENERAL'] });

    expect(page.rows().map((row) => row.kind)).toEqual(['card']);
  });

  it('takes only the group of the chip removed and stays in the archive', async () => {
    await choose({ picked: ['ESPRESSO', 'FILTER'], only: ['archive'] });
    fixture.detectChanges();
    expect(texts('.chip')).toEqual(['Archive', 'Espresso', 'Filter']);

    chip('Filter')?.click();
    fixture.detectChanges();

    expect(page.segment()).toBe('archive');
    expect(chips()).toEqual(['Archive', 'Espresso']);
    expect(names()).toEqual(['Old basket']);
  });

  it('keeps the group when the archive is left by its chip', async () => {
    await choose({ picked: ['ESPRESSO'], only: ['archive'] });
    fixture.detectChanges();

    chip('Archive')?.click();
    fixture.detectChanges();

    expect(page.segment()).toBe('open');
    expect(chips()).toEqual(['Espresso']);
    expect(names()).toEqual(['Basket', 'Tamper']);
  });

  it(
    'says which filter went with the count that stays',
    withMockClock(async () => {
      const announce = spyOn(TestBed.inject(Announcer), 'announce');
      await choose({ picked: ['ESPRESSO', 'FILTER'] });
      fixture.detectChanges();
      await advance(600);
      announce.calls.reset();

      page.removeChip('ESPRESSO');
      fixture.detectChanges();
      await advance(600);

      expect(announce).toHaveBeenCalledOnceWith(
        'Filter Espresso removed, 1 of 6 items',
        'polite',
        'equipment-list-status',
      );
    }),
  );

  it('counts the archive and the groups at the button of the list', async () => {
    await choose({ picked: ['ESPRESSO', 'FILTER'], only: ['archive'] });
    fixture.detectChanges();

    expect(element().querySelector('app-list-head')?.textContent).toContain(
      '3',
    );
  });

  it('counts in the sheet what is ticked before it is applied', async () => {
    const { model, state } = await choose({});
    const espresso = { ...state, picked: ['ESPRESSO'] };
    const archived = { ...espresso, only: ['archive'] };

    expect(model.result(state)).toBe('4 items');
    expect(model.result(espresso)).toBe('2 items');
    expect(model.result(archived)).toBe('1 item');
    // A group counts in the section ticked, whatever else is picked.
    expect(model.counts?.(espresso)).toEqual(
      new Map([
        ['GENERAL', 1],
        ['ESPRESSO', 2],
        ['FILTER', 1],
        ['archive', 1],
      ]),
    );
    expect(model.counts?.(archived)).toEqual(
      new Map([
        ['GENERAL', 0],
        ['ESPRESSO', 1],
        ['FILTER', 1],
        ['archive', 1],
      ]),
    );
    expect(model.counts?.(state).get('archive')).toBe(2);
  });

  it('applies a group and the archive changed together', async () => {
    await choose({ picked: ['FILTER'], only: ['archive'] });

    expect(page.segment()).toBe('archive');
    expect(names()).toEqual(['Old paper']);
    expect(page.status()).toBe('1 of 6 items');
  });

  it('stays in the archive without a hit, with the button of the filter', async () => {
    await choose({ picked: ['GENERAL'], only: ['archive'] });
    fixture.detectChanges();

    expect(page.segment()).toBe('archive');
    expect(names()).toEqual([]);
    expect(texts('.empty')).toEqual(['None']);
    expect(page.showSearch()).toBeTrue();
    expect(page.filterSay()).not.toBe('');
  });

  it('narrows with the search, in the list and in the sheet', async () => {
    page.query.set('bas');
    const { model, state } = await choose({ picked: ['ESPRESSO'] });
    expect(names()).toEqual(['Basket', 'Old basket']);
    expect(page.status()).toBe('2 of 6 items');
    expect(page.archiveTexts().headSay).toBe('In the archive, 1 item');
    // The button of the sheet promises what the list then shows.
    expect(model.result({ ...state, picked: ['ESPRESSO'] })).toBe('2 items');
    expect(model.result({ ...state, picked: ['FILTER'] })).toBe('0 items');

    await choose({ picked: ['FILTER'] });
    expect(names()).toEqual([]);
  });

  it('resets the search, the groups and the archive, and brings them back with undo', async () => {
    let answer: (undone: boolean) => void = () => undefined;
    toast.showUndoToast.and.returnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    await choose({ picked: ['FILTER'], only: ['archive'], sort: 'brews' });
    page.query.set('old');
    fixture.detectChanges();

    element().querySelector<HTMLElement>('.reset')?.click();

    expect(page.chips()).toEqual([]);
    expect(page.query()).toBe('');
    expect(page.segment()).toBe('open');
    expect(names().length).toBe(4);
    expect(toast.showUndoToast.calls.allArgs()).toEqual([
      [
        'LIST_FILTER_RESET_UNDO',
        undefined,
        jasmine.objectContaining({ until: jasmine.anything() }),
      ],
    ]);

    answer(true);
    await fixture.whenStable();

    expect(chips()).toEqual(['Archive', 'Filter']);
    expect(page.query()).toBe('old');
    expect(names()).toEqual(['Old paper']);
    expect(toast.announceUndone.calls.count()).toBe(1);
    // The sort is no filter.
    expect((await choose({})).state.sort).toBe('brews');
  });

  it('clears the groups for a new entry they would hide, not for one they show', async () => {
    await choose({ picked: ['FILTER'], only: ['archive'] });
    page.adds = item('Cloth', 'FILTER');
    await page.add();
    expect(page.segment()).toBe('open');
    expect(names()).toEqual(['Cloth', 'Paper']);

    page.adds = item('Funnel', 'ESPRESSO');
    await page.add();
    expect(page.chips()).toEqual([]);
    expect(names()).toContain('Funnel');
  });

  it('keeps the groups when the form closes without a new entry', async () => {
    await choose({ picked: ['FILTER'] });

    await page.add();

    expect(chips()).toEqual(['Filter']);
  });

  it('shows a new entry of another group beside the list', async () => {
    split.set(true);
    await choose({ picked: ['FILTER'] });
    expect(chips()).toEqual(['Filter']);
    await page.add();
    entries.update((all) => [...all, item('Funnel', 'ESPRESSO')]);

    page.formClosed(true);

    expect(page.chips()).toEqual([]);
    expect(page.selected()?.name).toBe('Funnel');
  });

  describe('as sections', () => {
    beforeEach(() => {
      fixture = TestBed.createComponent(SectionProbePage);
      page = fixture.componentInstance;
    });

    /** The heads with their counts and the names below them, in order. */
    const outline = () =>
      page
        .rows()
        .map((row) =>
          row.kind === 'card'
            ? row.entry.name
            : row.kind === 'group'
              ? `# ${page.groupWords()[row.key].say}`
              : row.kind,
        );

    it('follows the order of the groups, each under a heading with its count', () => {
      expect(outline()).toEqual([
        '# General, 1 item',
        'Scale',
        '# Espresso, 2 items',
        'Basket',
        'Tamper',
        '# Filter, 1 item',
        'Paper',
        'archiveRow',
      ]);

      fixture.detectChanges();
      const heads = Array.from(element().querySelectorAll('h2'));
      expect(heads.map((head) => head.getAttribute('aria-label'))).toEqual([
        'General, 1 item',
        'Espresso, 2 items',
        'Filter, 1 item',
      ]);
    });

    it('turns a reversed sort only within the groups', async () => {
      await choose({ reversed: true });
      expect(names()).toEqual(['Scale', 'Tamper', 'Basket', 'Paper']);

      usage.set(
        new Map([
          ['Paper', { brews: 9 } as EquipmentUsage],
          ['Tamper', { brews: 5 } as EquipmentUsage],
        ]),
      );
      await choose({ sort: 'brews', reversed: false });
      expect(names()).toEqual(['Scale', 'Tamper', 'Basket', 'Paper']);
    });

    it('counts the hits of a search in each group; archived ones keep their own head', () => {
      page.query.set('bas');

      expect(outline()).toEqual([
        '# Espresso, 1 item',
        'Basket',
        'archiveHead',
        'Old basket',
      ]);
    });

    it('keeps the headings in the archive and leaves out empty groups', async () => {
      await choose({ only: ['archive'] });
      expect(outline()).toEqual([
        '# Espresso, 1 item',
        'Old basket',
        '# Filter, 1 item',
        'Old paper',
      ]);

      await choose({ picked: ['GENERAL'] });
      expect(outline()).toEqual([]);
    });

    it('lists an entry of no known group first, without a heading', () => {
      entries.set([PAPER, item('Zebra', 'STRAY')]);

      expect(outline()).toEqual(['Zebra', '# Filter, 1 item', 'Paper']);
    });

    it('selects the first entry of the first group beside the list', () => {
      split.set(true);

      expect(page.selected()?.name).toBe('Scale');
    });
  });
});
