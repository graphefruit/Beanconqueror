import {
  ChangeDetectionStrategy,
  Component,
  createEnvironmentInjector,
  EnvironmentInjector,
  input,
  runInInjectionContext,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Observable, Subject } from 'rxjs';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { BrewInformationComponent } from '../../../components/brew-information/brew-information.component';
import { VirtualListComponent } from '../../../components/virtual-list/virtual-list.component';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { BREW_SORT_AFTER } from '../../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../../enums/brews/brewSortOrder';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UIVesselStorage } from '../../../services/uiVesselStorage';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import { FakeStoreSource } from '../../../stores/core/__tests__/fake-store-source';
import { toPlainData } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BrewPage } from '../brew.page';

@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the selector of the real card
  selector: 'brew-information',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class BrewCardStubComponent {
  readonly brew = input<Brew>();
  readonly collapsed = input(false);
}

/** The stored brews, with the uuid in the event as the storage sends it. */
class FakeBrews {
  public entries: unknown[] = [];
  public listeners = 0;
  private readonly events = new Subject<{ type: string; uuid?: string }>();

  public getRawEntries(): readonly unknown[] {
    return this.entries;
  }

  public attachOnEvent() {
    return new Observable<{ type: string; uuid?: string }>((subscriber) => {
      this.listeners++;
      const subscription = this.events.subscribe(subscriber);
      return () => {
        this.listeners--;
        subscription.unsubscribe();
      };
    });
  }

  public storageReady(): Promise<unknown> {
    return Promise.resolve();
  }

  public isRead(): boolean {
    return true;
  }

  public change(entries: unknown[], uuid?: string): void {
    this.entries = entries;
    this.events.next({ type: 'UPDATE', uuid });
  }
}

function storedBrew(uuid: string, at: number, bean = 'bean') {
  return {
    bean,
    mill: 'mill',
    method_of_preparation: 'prep',
    config: { uuid, unix_timestamp: at },
  };
}

describe('BrewPage', () => {
  let brews: FakeBrews;
  let settings: WritableSignal<ISettings>;
  let saved: boolean;
  let showSort: jasmine.Spy;
  let addBrew: jasmine.Spy;
  let modalCtrl: jasmine.SpyObj<ModalController>;
  let waters: FakeStoreSource;
  let vessels: FakeStoreSource;

  beforeEach(async () => {
    brews = new FakeBrews();
    const beans = new FakeStoreSource();
    const mills = new FakeStoreSource();
    const preparations = new FakeStoreSource();
    waters = new FakeStoreSource();
    vessels = new FakeStoreSource();
    settings = signal(toPlainData(new Settings()) as ISettings);
    saved = true;
    showSort = jasmine.createSpy('showSort');
    addBrew = jasmine.createSpy('addBrew').and.resolveTo();
    modalCtrl = jasmine.createSpyObj<ModalController>('ModalController', [
      'create',
    ]);
    TestBed.overrideComponent(BrewPage, {
      remove: { imports: [BrewInformationComponent] },
      add: { imports: [BrewCardStubComponent] },
    });
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: UIBrewStorage, useValue: brews },
        { provide: UIBeanStorage, useValue: beans },
        { provide: UIMillStorage, useValue: mills },
        { provide: UIPreparationStorage, useValue: preparations },
        { provide: UIWaterStorage, useValue: waters },
        { provide: UIVesselStorage, useValue: vessels },
        {
          provide: SettingsStore,
          useValue: {
            settings,
            update: async (change: (draft: ISettings) => void) => {
              if (!saved) {
                return false;
              }
              const draft = toPlainData(settings());
              change(draft);
              settings.set(draft);
              return true;
            },
          },
        },
        {
          provide: UIBrewHelper,
          useValue: { showSort, addBrew, longPressAddBrew: addBrew },
        },
        { provide: ModalController, useValue: modalCtrl },
      ],
    });
    await beans.load([
      { name: 'Open', config: { uuid: 'bean' }, finished: false },
      { name: 'Done', config: { uuid: 'done' }, finished: true },
    ]);
    await mills.load([{ name: 'Mill', config: { uuid: 'mill' } }]);
    await preparations.load([{ name: 'V60', config: { uuid: 'prep' } }]);
    await waters.load([{ name: 'Tap', config: { uuid: 'water' } }]);
    await vessels.load([{ name: 'Carafe', config: { uuid: 'vessel' } }]);
  });

  function useLanguage(language: 'en' | 'de'): void {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(language, language === 'en' ? en : de);
    translate.use(language);
  }

  function page(): BrewPage {
    return TestBed.runInInjectionContext(() => new BrewPage());
  }

  function render() {
    const fixture = TestBed.createComponent(BrewPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const toolbar = () => [
      ...element.querySelectorAll<HTMLElement>('.list-head ion-button'),
    ];
    return { fixture, toolbar };
  }

  const names = (buttons: HTMLElement[]) =>
    buttons.map((button) => button.getAttribute('aria-label'));
  const uuids = (rows: readonly { uuid: string }[]) =>
    rows.map((row) => row.uuid);

  // The list tells screen readers its size (VirtualListComponent): the
  // number the segment shows.
  it('lists the brews of the segment newest first and follows the store', () => {
    const shown = page();
    brews.change([
      storedBrew('a', 1),
      storedBrew('b', 2, 'done'),
      storedBrew('c', 3),
    ]);

    expect(uuids(shown.shownRows())).toEqual(['c', 'a']);
    expect(shown.count()).toEqual({ open: 2, archive: 1 });

    brews.change([storedBrew('a', 1), storedBrew('d', 4)]);
    expect(uuids(shown.shownRows())).toEqual(['d', 'a']);

    settings.set({ ...settings(), show_archived_brews: false });
    shown.segment.set('archive');
    expect(shown.segmentShown()).toBeFalse();
    expect(shown.shownRows()).toEqual([]);
    settings.set({ ...settings(), show_archived_brews: true });
    expect(shown.segmentShown()).toBeTrue();
  });

  it('searches the segment shown and keeps the text per segment', () => {
    const shown = page();
    brews.change([
      { ...storedBrew('a', 1), note: 'Juicy' },
      storedBrew('b', 2),
    ]);

    shown.uiSearchText.set('JUICY');
    shown.research();

    expect(uuids(shown.shownRows())).toEqual(['a']);
    expect(shown.isFilterActive()).toBeTrue();

    shown.segment.set('archive');
    shown.segmentChanged();
    expect(shown.uiSearchText()).toBe('');
    shown.segment.set('open');
    shown.segmentChanged();
    expect(shown.uiSearchText()).toBe('JUICY');
  });

  it('shows the toolbar while a filter leaves out every brew', () => {
    const shown = page();
    expect(shown.showToolbar()).toBeFalse();
    brews.change([storedBrew('a', 1)]);
    expect(shown.showToolbar()).toBeTrue();

    const filter = { ...settings().brew_filter.OPEN, bean: ['x'] };
    settings.set({
      ...settings(),
      brew_filter: { ...settings().brew_filter, OPEN: filter },
    });

    expect(shown.shownRows()).toEqual([]);
    expect(shown.showToolbar()).toBeTrue();
  });

  it('brings a changed brew and the brew of a card action on the screen', () => {
    brews.change([storedBrew('a', 1), storedBrew('b', 2)]);
    const scrollToKey = spyOn(VirtualListComponent.prototype, 'scrollToKey');
    const { fixture } = render();

    brews.change([storedBrew('a', 1), storedBrew('b', 3)], 'b');
    expect(scrollToKey).toHaveBeenCalledOnceWith('b');

    const brew = new Brew();
    brew.config.uuid = 'a';
    fixture.componentInstance.brewAction([BREW_ACTION.DETAIL, brew]);
    expect(scrollToKey).toHaveBeenCalledWith('a');

    scrollToKey.calls.reset();
    fixture.componentInstance.brewAction([BREW_ACTION.DELETE, new Brew()]);
    brews.change([storedBrew('a', 1)], 'gone');
    expect(scrollToKey).not.toHaveBeenCalled();
  });

  // A new value builds the brews of the cards shown again (BrewOfRowPipe).
  it('tells the cards when settings or names they show change', () => {
    const shown = page();
    const first = shown.shownWith();
    expect(shown.shownWith()).toBe(first);

    const visible = settings().visible_list_view_parameters;
    settings.set({
      ...settings(),
      visible_list_view_parameters: { ...visible, mill: !visible.mill },
    });
    const second = shown.shownWith();
    expect(second).not.toBe(first);

    waters.change([{ name: 'Spring', config: { uuid: 'water' } }]);
    expect(shown.shownWith()).not.toBe(second);
    const third = shown.shownWith();

    // A vessel edited elsewhere shows at once on every card.
    vessels.change([{ name: 'Jug', config: { uuid: 'vessel' } }]);
    expect(shown.shownWith()).not.toBe(third);
  });

  it('stops listening when the page is destroyed', () => {
    const injector = createEnvironmentInjector(
      [],
      TestBed.inject(EnvironmentInjector),
    );
    page();
    const before = brews.listeners;
    runInInjectionContext(injector, () => new BrewPage());
    expect(brews.listeners).toBe(before + 1);

    injector.destroy();

    expect(brews.listeners).toBe(before);
  });

  it('names its buttons and tells whether the list is collapsed', async () => {
    useLanguage('en');
    brews.change([storedBrew('a', 1)]);
    const { fixture, toolbar } = render();

    expect(names(toolbar())).toEqual([
      'Filter brews',
      'Sort brews',
      'Collapse brew list items',
    ]);
    const collapse = () => toolbar()[2];
    expect(collapse().getAttribute('aria-pressed')).toBe('false');
    await fixture.componentInstance.toggleCollapseBrews();
    fixture.detectChanges();
    expect(collapse().getAttribute('aria-pressed')).toBe('true');
    expect(settings().brew_collapsed.OPEN).toBeTrue();
    expect(settings().brew_collapsed.ARCHIVED).toBeFalse();

    saved = false;
    await fixture.componentInstance.toggleCollapseBrews();
    fixture.detectChanges();
    expect(collapse().getAttribute('aria-pressed')).toBe('true');
  });

  // The icon shows an active sort order; the name says it, too.
  it('names the sort button active once another order is chosen', async () => {
    useLanguage('en');
    brews.change([storedBrew('a', 1)]);
    const newSort = {
      sort_after: BREW_SORT_AFTER.BEAN_NAME,
      sort_order: BREW_SORT_ORDER.DESCENDING,
    };
    showSort.and.resolveTo(newSort);
    const { fixture, toolbar } = render();

    await fixture.componentInstance.showSort();
    fixture.detectChanges();

    expect(names(toolbar())[1]).toBe('Sort brews (active)');
    expect(settings().brew_sort.OPEN).toEqual(newSort);

    showSort.and.resolveTo(undefined);
    await fixture.componentInstance.showSort();
    expect(settings().brew_sort.OPEN).toEqual(newSort);
  });

  it('sorts, stores and collapses each segment by its own setting', async () => {
    const oldestFirst = {
      sort_after: BREW_SORT_AFTER.BREW_DATE,
      sort_order: BREW_SORT_ORDER.ASCENDING,
    };
    showSort.and.resolveTo(oldestFirst);
    const shown = page();
    brews.change([
      storedBrew('a', 1),
      storedBrew('b', 2),
      storedBrew('x', 3, 'done'),
      storedBrew('y', 4, 'done'),
    ]);
    shown.segment.set('archive');
    shown.segmentChanged();

    await shown.showSort();
    await shown.toggleCollapseBrews();

    expect(settings().brew_sort.ARCHIVED).toEqual(oldestFirst);
    expect(settings().brew_sort.OPEN).toEqual(new Settings().brew_sort.OPEN);
    expect(settings().brew_collapsed.ARCHIVED).toBeTrue();
    expect(settings().brew_collapsed.OPEN).toBeFalse();
    expect(uuids(shown.shownRows())).toEqual(['x', 'y']);
    expect(shown.isSortActive()).toBeTrue();
    expect(shown.isCollapseActive()).toBeTrue();

    shown.segment.set('open');
    shown.segmentChanged();
    expect(uuids(shown.shownRows())).toEqual(['b', 'a']);
    expect(shown.isSortActive()).toBeFalse();
    expect(shown.isCollapseActive()).toBeFalse();
  });

  it('keeps the filter the filter sheet returns, for its segment', async () => {
    const filter = { ...new Settings().GET_BREW_FILTER(), favourite: true };
    const dismissed = [{ data: { brew_filter: filter } }, { data: {} }];
    modalCtrl.create.and.callFake(
      async () =>
        ({
          present: async () => undefined,
          onWillDismiss: async () => dismissed.shift(),
        }) as never,
    );
    const shown = page();

    await shown.showFilter();
    expect(settings().brew_filter.OPEN).toEqual(filter);
    expect(settings().brew_filter.ARCHIVED.favourite).toBeFalse();
    const props = modalCtrl.create.calls.mostRecent().args[0].componentProps;
    expect(props?.['segment']).toBe('open');
    expect(props?.['brew_filter']).toEqual(new Settings().GET_BREW_FILTER());

    await shown.showFilter();
    expect(settings().brew_filter.OPEN).toEqual(filter);
  });

  it('adds a brew through the brew dialogs', async () => {
    const shown = page();
    const event = {
      target: { blur: jasmine.createSpy() },
      preventDefault: jasmine.createSpy(),
      stopImmediatePropagation: jasmine.createSpy(),
      stopPropagation: jasmine.createSpy(),
    };

    await shown.add();
    await shown.longPressAdd(event);

    expect(addBrew).toHaveBeenCalledTimes(2);
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it('names its buttons in German', () => {
    useLanguage('de');
    brews.change([storedBrew('a', 1)]);
    const { toolbar } = render();

    expect(names(toolbar())).toEqual([
      'Brühungen filtern',
      'Brühungen sortieren',
      'Einträge der Brühliste einklappen',
    ]);
    expect(toolbar()[2].getAttribute('aria-pressed')).toBe('false');
  });
});
