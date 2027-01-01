import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  input,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { IonContent, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { HeaderButtonComponent } from '../../../../components/header/header-button.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../../components/virtual-list/virtual-list.component';
import { BEAN_ROASTING_TYPE_ENUM } from '../../../../enums/beans/beanRoastingType';
import { BEAN_SORT_AFTER } from '../../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../../enums/beans/beanSortOrder';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../../../interfaces/bean/iBeanPageFilter';
import { BeanSortFilterHelperService } from '../../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { isFrozen } from '../../../../stores/beans/bean-rules';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { BeanModalSelectComponent } from '../bean-modal-select.component';

/** The list without its scroller: every row is rendered. */
@Component({
  selector: 'app-virtual-list',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (item of items(); track item) {
      <ng-container
        [ngTemplateOutlet]="row().template"
        [ngTemplateOutletContext]="{ $implicit: item }"
      />
    }
  `,
})
class AllRowsComponent {
  public readonly items = input.required<readonly unknown[]>();
  public readonly itemKey = input<unknown>();
  public readonly estimateSize = input<number>();
  public readonly clearOfAddButton = input<boolean>();
  protected readonly row = contentChild.required(VirtualRowDirective);
}

/** A bean as the store holds it. */
function bean(
  name: string,
  state: 'open' | 'frozen' | 'archive',
  fields: Partial<IBean> = {},
): IBean {
  const created = Object.assign(new Bean(), fields);
  created.name = name;
  created.config.uuid = name;
  created.finished = state === 'archive';
  if (state === 'frozen') {
    created.frozenDate = '2026-11-01T00:00:00.000Z';
  }
  return JSON.parse(JSON.stringify(created)) as IBean;
}

/** The beans of a tab, narrowed by the search text, as the helper gives them. */
function beansOfTab<T extends DeepReadonly<IBean>>(
  type: string,
  beans: readonly T[],
  searchText: string,
): T[] {
  return beans.filter(
    (e) =>
      (type === 'archive'
        ? e.finished
        : !e.finished && isFrozen(e) === (type === 'frozen')) &&
      e.name.toLowerCase().includes(searchText),
  );
}

describe('BeanModalSelectComponent', () => {
  let entries: WritableSignal<DeepReadonly<IBean>[]>;
  let usage: WritableSignal<ReadonlyMap<string, BeanUsage>>;
  let settings: Settings;
  let helper: jasmine.SpyObj<BeanSortFilterHelperService>;
  let dismiss: jasmine.Spy;
  let saveSettings: jasmine.Spy;
  /** 21 March 2026. */
  const today = signal(new Date(2026, 2, 21).getTime());

  function create(
    inputs: Partial<{
      multiple: boolean;
      showFinished: boolean;
      selectedValues: string[];
      excluded: string[];
    }> = {},
  ): BeanModalSelectComponent {
    const fixture = TestBed.createComponent(BeanModalSelectComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    const component = fixture.componentInstance;
    // No change detection in this test: the list and its scroller are not rendered.
    Object.defineProperty(component, 'content', {
      value: () => ({ scrollToTop: () => Promise.resolve() }) as IonContent,
    });
    Object.defineProperty(component, 'list', { value: () => undefined });
    component.ngOnInit();
    return component;
  }

  const names = (component: BeanModalSelectComponent) =>
    component.shownRows().map((row) => row.bean.name);

  beforeEach(() => {
    entries = signal([
      bean('Kenya', 'open'),
      bean('Ethiopia', 'open', {
        bean_roasting_type: BEAN_ROASTING_TYPE_ENUM.FILTER,
      }),
      bean('Brazil', 'frozen'),
      bean('Colombia', 'archive'),
    ]);
    usage = signal(
      new Map([['Kenya', { brews: 2, grams: 36.5, lastBrewAt: 1 }]]),
    );
    settings = new Settings();
    settings.freeze_coffee_beans = true;
    helper = jasmine.createSpyObj<BeanSortFilterHelperService>(
      'BeanSortFilterHelperService',
      ['initializeBeansView', 'showSort', 'showFilter'],
    );
    helper.initializeBeansView.and.callFake(beansOfTab);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    saveSettings = jasmine.createSpy('saveSettings').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: BeanStore,
          useValue: {
            entries,
            byUuid: computed(
              () => new Map(entries().map((e) => [e.config.uuid, e])),
            ),
          },
        },
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: AppClock, useValue: { today } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings, saveSettings },
        },
        { provide: BeanSortFilterHelperService, useValue: helper },
        {
          provide: UIBeanHelper,
          useValue: { addBean: () => Promise.resolve() },
        },
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
  });

  it('shows the open beans first, by name', () => {
    const component = create();

    expect(component.segment()).toBe('open');
    expect(names(component)).toEqual(['Ethiopia', 'Kenya']);
    expect(component.beanCount()).toEqual({ open: 2, frozen: 1, archive: 1 });
  });

  it('leaves out the beans excluded, such as the others of the brew', () => {
    const component = create({ excluded: ['Kenya'] });

    expect(names(component)).toEqual(['Ethiopia']);
  });

  it('shows the beans of the tab chosen', () => {
    const component = create();

    component.segment.set('frozen');
    component.segmentChanged();
    expect(names(component)).toEqual(['Brazil']);

    component.segment.set('archive');
    component.segmentChanged();
    expect(names(component)).toEqual(['Colombia']);
  });

  it('opens on the frozen beans when there is no open one', () => {
    entries.update((beans) => beans.filter((e) => e.finished || e.frozenDate));

    const component = create();

    expect(component.segment()).toBe('frozen');
    expect(names(component)).toEqual(['Brazil']);
  });

  it('stays on the open beans when freezing is switched off', () => {
    entries.update((beans) => beans.filter((e) => e.finished || e.frozenDate));
    settings.freeze_coffee_beans = false;

    expect(create().segment()).toBe('open');
  });

  it('narrows only the tab searched in, and keeps its search text', () => {
    const component = create();

    component.uiSearchText.set('KEN');
    component.research();
    expect(names(component)).toEqual(['Kenya']);

    component.segment.set('archive');
    component.segmentChanged();
    expect(component.uiSearchText()).toBe('');
    expect(names(component)).toEqual(['Colombia']);

    component.segment.set('open');
    component.segmentChanged();
    expect(component.uiSearchText()).toBe('KEN');
    expect(names(component)).toEqual(['Kenya']);
  });

  it('shows a bean added while it is open', () => {
    const component = create();

    entries.update((beans) => [...beans, bean('Burundi', 'open')]);

    expect(names(component)).toEqual(['Burundi', 'Ethiopia', 'Kenya']);
  });

  it('shows the grams used and whether the roast is known', () => {
    const component = create();

    expect(
      component
        .shownRows()
        .map((row) => [row.bean.name, row.usedGrams, row.roastKnown]),
    ).toEqual([
      ['Ethiopia', 0, true],
      ['Kenya', 36.5, false],
    ]);

    usage.set(new Map([['Ethiopia', { brews: 1, grams: 18, lastBrewAt: 2 }]]));
    expect(component.shownRows()[0].usedGrams).toBe(18);
  });

  it('shows the age of a bean today, of an archived one on the day of its last brew', async () => {
    const march = (day: number) => new Date(2026, 2, day, 12);
    const roastingDate = march(1).toISOString();
    entries.set([
      bean('Kenya', 'open', { roastingDate }),
      bean('Colombia', 'archive', { roastingDate }),
      bean('Peru', 'archive', { roastingDate }),
      bean('Rwanda', 'open', { roastingDate: march(30).toISOString() }),
    ]);
    const lastBrewAt = march(8).getTime() / 1000;
    usage.set(new Map([['Colombia', { brews: 1, grams: 18, lastBrewAt }]]));
    TestBed.overrideComponent(BeanModalSelectComponent, {
      remove: { imports: [VirtualListComponent] },
      add: { imports: [AllRowsComponent] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BEAN_AGE: { DAYS_OTHER: '{{count}} days' },
    });
    translate.use('en');
    const fixture = TestBed.createComponent(BeanModalSelectComponent);
    const ages = async () => {
      await fixture.whenStable();
      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      return [...text.matchAll(/\((\S*) days\)/g)].map(([, days]) => days);
    };

    // Rwanda has a roast date still to come, and so no age.
    expect(await ages()).toEqual(['20']);

    fixture.componentInstance.segment.set('archive');
    // Colombia was brewed last on the 8th, Peru never.
    expect(await ages()).toEqual(['7', '20']);
  });

  it('says on its buttons how many filters are set and whether it is sorted', async () => {
    const selection = settings.bean_filter_selection;
    const none = settings.GET_BEAN_FILTER();
    selection.OPEN = { ...none, favourite: true, roastingDateStart: '2026' };
    // As stored before the filter knew self-roasted beans or a date.
    selection.ARCHIVED = {
      favourite: false,
      rating: none.rating,
      roast_range: none.roast_range,
      bean_roasting_type: [],
    } as IBeanPageFilter;
    settings.bean_sort_selection.OPEN = {
      sort_after: BEAN_SORT_AFTER.NAME,
      sort_order: BEAN_SORT_ORDER.ASCENDING,
    };
    const fixture = TestBed.createComponent(BeanModalSelectComponent);
    const buttons = async (segment: 'open' | 'archive' | 'frozen') => {
      fixture.componentInstance.segment.set(segment);
      await fixture.whenStable();
      return fixture.debugElement
        .query(By.css('.container'))
        .queryAll(By.directive(HeaderButtonComponent))
        .map((button) => [
          (button.componentInstance as HeaderButtonComponent).ariaLabel(),
          (button.nativeElement as HTMLElement).querySelector('.badge')
            ?.textContent,
        ]);
    };

    expect(await buttons('open')).toEqual([
      ['A11Y.FILTER_BEANS, LIST_FILTER_SAY_SET_OTHER', '2'],
      ['A11Y.SORT_BEANS_ACTIVE', '1'],
    ]);
    expect(await buttons('archive')).toEqual([
      ['A11Y.FILTER_BEANS, LIST_FILTER_SAY_SET_ONE', '1'],
      ['A11Y.SORT_BEANS', undefined],
    ]);
    expect(await buttons('frozen')).toEqual([
      ['A11Y.FILTER_BEANS', undefined],
      ['A11Y.SORT_BEANS', undefined],
    ]);
    // The head ends in a line of its own.
    expect(fixture.debugElement.query(By.css('ion-header hr'))).toBeNull();
  });

  it('names a frozen and a thawed bean by a sign with its word', async () => {
    const frozen = { frozenId: 'A1', frozenDate: '2026-11-01T00:00:00.000Z' };
    entries.set([
      bean('Brazil', 'open', { frozenId: 'A2' }),
      bean('Kenya', 'open', {
        ...frozen,
        unfrozenDate: '2026-12-01T00:00:00.000Z',
      }),
    ]);
    TestBed.overrideComponent(BeanModalSelectComponent, {
      remove: { imports: [VirtualListComponent] },
      add: { imports: [AllRowsComponent] },
    });
    const fixture = TestBed.createComponent(BeanModalSelectComponent);
    await fixture.whenStable();

    const signs = (
      fixture.nativeElement as HTMLElement
    ).querySelectorAll<HTMLElement>('app-card-sign');
    expect(
      [...signs].map((sign) => [
        sign.querySelector<HTMLIonIconElement>('ion-icon').name,
        sign.textContent.trim(),
      ]),
    ).toEqual([
      ['beanconqueror-nodo-snowflake', 'FROZEN_BEANS'],
      ['beanconqueror-iconoven-thaw', 'BEAN_CARD_THAWED'],
    ]);
  });

  it('keys a row by the bean', () => {
    const component = create();

    expect(component.rowKey(component.shownRows()[1])).toBe('Kenya');
  });

  it('keeps a bean tapped before the modal has entered', () => {
    const component = create({ selectedValues: ['Ethiopia'] });

    expect(component.radioSelection()).toBe('Ethiopia');
  });

  it('ticks the beans chosen before', () => {
    const component = create({ multiple: true, selectedValues: ['Ethiopia'] });

    expect(component.multipleSelection).toEqual({
      Brazil: false,
      Colombia: false,
      Ethiopia: true,
      Kenya: false,
    });
  });

  it('hands back the bean chosen with its name', async () => {
    const component = create({ selectedValues: ['Ethiopia'] });
    component.radioSelection.set('Kenya');

    await component.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['Kenya'], selected_text: 'Kenya' },
      undefined,
      BeanModalSelectComponent.COMPONENT_ID,
    );
  });

  it('hands back the beans ticked with their names', async () => {
    const component = create({ multiple: true, selectedValues: ['Ethiopia'] });
    component.multipleSelection.Brazil = true;

    await component.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        selected_values: ['Brazil', 'Ethiopia'],
        selected_text: 'Brazil, Ethiopia',
      },
      undefined,
      BeanModalSelectComponent.COMPONENT_ID,
    );
  });

  it('stays open when nothing is chosen, as before', async () => {
    const component = create();

    await expectAsync(component.choose()).toBeRejected();

    expect(dismiss).not.toHaveBeenCalled();
  });

  it('closes without a choice', async () => {
    await create().dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      BeanModalSelectComponent.COMPONENT_ID,
    );
  });

  it('opens with the sort and filter stored for the chooser of each tab, not those of the bean list', () => {
    const listSort = {
      sort_after: BEAN_SORT_AFTER.NAME,
      sort_order: BEAN_SORT_ORDER.DESCENDING,
    };
    const chooserSort = {
      sort_after: BEAN_SORT_AFTER.ROASTER,
      sort_order: BEAN_SORT_ORDER.ASCENDING,
    };
    const favourites: IBeanPageFilter = {
      ...settings.GET_BEAN_FILTER(),
      favourite: true,
    };
    settings.bean_sort.OPEN = listSort;
    settings.bean_filter.OPEN = favourites;
    settings.bean_sort_selection.ARCHIVED = chooserSort;
    settings.bean_filter_selection.ARCHIVED = favourites;
    const frozenChooserSort = {
      sort_after: BEAN_SORT_AFTER.RATING,
      sort_order: BEAN_SORT_ORDER.DESCENDING,
    };
    const frozenChooserFilter: IBeanPageFilter = {
      ...settings.GET_BEAN_FILTER(),
      rating: { lower: 2, upper: settings.GET_BEAN_FILTER().rating.upper },
    };
    settings.bean_sort.FROZEN = listSort;
    settings.bean_filter.FROZEN = favourites;
    settings.bean_sort_selection.FROZEN = frozenChooserSort;
    settings.bean_filter_selection.FROZEN = frozenChooserFilter;
    const component = create();

    component.shownRows();
    const [, , , openSort, openFilter] =
      helper.initializeBeansView.calls.mostRecent().args;
    expect(openSort).toEqual(settings.bean_sort_selection.OPEN);
    expect(openFilter).toEqual(settings.GET_BEAN_FILTER());
    expect(component.isSortActive()).toBeFalse();
    expect(component.isFilterActive()).toBeFalse();

    component.segment.set('archive');
    component.shownRows();
    const [, , , archiveSort, archiveFilter] =
      helper.initializeBeansView.calls.mostRecent().args;
    expect(archiveSort).toEqual(chooserSort);
    expect(archiveFilter).toEqual(favourites);
    expect(component.isSortActive()).toBeTrue();
    expect(component.isFilterActive()).toBeTrue();

    component.segment.set('frozen');
    component.shownRows();
    const [, , , frozenSort, frozenFilter] =
      helper.initializeBeansView.calls.mostRecent().args;
    expect(frozenSort).toEqual(frozenChooserSort);
    expect(frozenFilter).toEqual(frozenChooserFilter);
  });

  it('sorts the tab shown and stores the sort of the chooser', async () => {
    const sort = {
      sort_after: BEAN_SORT_AFTER.NAME,
      sort_order: BEAN_SORT_ORDER.ASCENDING,
    };
    helper.showSort.and.resolveTo(sort);
    const component = create();
    expect(component.isSortActive()).toBeFalse();

    await component.showSort();

    expect(component.isSortActive()).toBeTrue();
    component.shownRows();
    expect(helper.initializeBeansView.calls.mostRecent().args[3]).toEqual(sort);
    expect(settings.bean_sort_selection.OPEN).toEqual(sort);
    expect(settings.bean_sort_selection.FROZEN.sort_after).toBe(
      BEAN_SORT_AFTER.UNKOWN,
    );
    expect(saveSettings).toHaveBeenCalledOnceWith(settings);
  });

  it('filters the tab shown and stores the filter of the chooser', async () => {
    const filter: IBeanPageFilter = {
      ...settings.GET_BEAN_FILTER(),
      favourite: true,
    };
    helper.showFilter.and.resolveTo(filter);
    const component = create();
    component.segment.set('archive');
    expect(component.isFilterActive()).toBeFalse();

    await component.showFilter();

    expect(helper.showFilter.calls.allArgs()).toEqual([
      [settings.GET_BEAN_FILTER(), 'archive'],
    ]);
    expect(component.isFilterActive()).toBeTrue();
    expect(settings.bean_filter_selection.ARCHIVED).toEqual(filter);
    expect(saveSettings).toHaveBeenCalledOnceWith(settings);
  });

  it('changes nothing when sort or filter are cancelled', async () => {
    helper.showSort.and.resolveTo(undefined);
    helper.showFilter.and.resolveTo(undefined);
    const component = create();

    await component.showSort();
    await component.showFilter();

    expect(component.isSortActive()).toBeFalse();
    expect(component.isFilterActive()).toBeFalse();
    expect(saveSettings).not.toHaveBeenCalled();
  });
});
