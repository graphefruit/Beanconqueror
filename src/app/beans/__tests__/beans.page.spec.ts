import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { cloneDeep } from 'lodash';
import { Subject } from 'rxjs';

import en from '../../../assets/i18n/en.json';
import { Bean } from '../../../classes/bean/bean';
import { Settings } from '../../../classes/settings/settings';
import { BeanInformationComponent } from '../../../components/bean-information/bean-information.component';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { BeanGroup } from '../../../interfaces/bean/beanGroup';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../../interfaces/bean/iBeanPageFilter';
import { IBeanPageSort } from '../../../interfaces/bean/iBeanPageSort';
import type { ServerBean } from '../../../models/bean/serverBean';
import { AppleIntelligenceAIBeanImportService } from '../../../services/aiBeanImport/apple-intelligence-ai-bean-import.service';
import { CloudAIBeanImportService } from '../../../services/aiBeanImport/cloud-ai-bean-import.service';
import { BeanSortFilterHelperService } from '../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { IntentHandlerService } from '../../../services/intentHandler/intent-handler.service';
import { NFC_PORT } from '../../../services/ports/nfc-port';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { FakeNfcPort } from '../../../test-utils/fake-nfc-port';
import {
  BeanScanComponent,
  BeanScanResult,
} from '../bean-scan/bean-scan.component';
import { BeansPage } from '../beans.page';

/** The list only needs to know which bean a row is. */
@Component({
  selector: 'bean-information',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '{{ bean().name }}',
})
class FakeBeanCardComponent {
  public readonly bean = input.required<Bean>();
  public readonly beanGroup = input<BeanGroup>();
  public readonly collapsed = input(false);
  public readonly groupExpanded = input(false);
  public readonly beanAction = output<unknown>();
  public readonly groupToggled = output<void>();
}

function storedBean(name: string, fields: Partial<IBean> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, { name, ...fields });
  bean.config.uuid = name;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const FROZEN = '2025-08-13T08:00:00.000Z';

/** The beans of the E2E data set, in every state the list knows. */
const BEANS: IBean[] = [
  storedBean('Alpha Filter', { favourite: true }),
  storedBean('Äthiopien Natural'),
  storedBean('Gamma Blend'),
  storedBean('Delta Minus'),
  storedBean('Epsilon Rest'),
  // What is left of a bag that was frozen in three portions.
  storedBean('Zeta Original', { frozenGroupId: 'zeta' }),
  ...['ZP1', 'ZP2', 'ZP3'].map((frozenId) =>
    storedBean(`Zeta Portion ${frozenId}`, {
      frozenDate: FROZEN,
      frozenId,
      frozenGroupId: 'zeta',
    }),
  ),
  storedBean('Eta Frost', { frozenDate: FROZEN, frozenId: 'EF1' }),
  storedBean('Theta Aufgetaut', {
    frozenDate: FROZEN,
    unfrozenDate: '2026-02-24T08:00:00.000Z',
    frozenId: 'TA1',
  }),
  storedBean('Iota Archiv', { finished: true }),
  storedBean('Kappa Archiv Frost', {
    finished: true,
    frozenDate: FROZEN,
    frozenId: 'KA1',
  }),
  storedBean('Lambda Archiv', {
    finished: true,
    frozenDate: FROZEN,
    frozenId: 'LA1',
  }),
];

/** Text as a reader gets it: whitespace collapsed. */
function readable(element: Element | null): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('BeansPage', () => {
  let settings: Settings;
  let entries: ReturnType<typeof signal<IBean[]>>;
  let saveSettings: jasmine.Spy;
  let nfc: FakeNfcPort;
  let trackEvent: jasmine.Spy;
  let intentHandler: {
    handleQRCodeLink: jasmine.Spy;
    openLink: jasmine.Spy;
    addRoasterBean: jasmine.Spy;
  };

  beforeEach(() => {
    nfc = new FakeNfcPort();
    nfc.current = 'none';
    trackEvent = jasmine.createSpy('trackEvent');
    intentHandler = {
      handleQRCodeLink: jasmine.createSpy('handleQRCodeLink').and.resolveTo(),
      openLink: jasmine.createSpy('openLink'),
      addRoasterBean: jasmine.createSpy('addRoasterBean').and.resolveTo(),
    };
    settings = new Settings();
    entries = signal<IBean[]>([]);
    saveSettings = jasmine.createSpy('saveSettings').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [BeansPage, TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: BeanStore,
          useValue: { entries, changes: new Subject<void>() },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings, saveSettings },
        },
        {
          provide: UIHelper,
          useValue: { cloneData: <T>(value: T): T => cloneDeep(value) },
        },
        { provide: Platform, useValue: { is: () => false } },
        { provide: NFC_PORT, useValue: nfc },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: IntentHandlerService, useValue: intentHandler },
        {
          provide: UILog,
          useValue: {
            log: () => undefined,
            warn: () => undefined,
            error: () => undefined,
          },
        },
        ...[
          UIBeanHelper,
          ModalController,
          AppleIntelligenceAIBeanImportService,
          CloudAIBeanImportService,
          UIAlert,
          UIFileHelper,
          BeanUsageStore,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    TestBed.overrideComponent(BeansPage, {
      remove: { imports: [BeanInformationComponent] },
      add: { imports: [FakeBeanCardComponent] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function enter(): Promise<ComponentFixture<BeansPage>> {
    const fixture = TestBed.createComponent(BeansPage);
    fixture.componentInstance.ionViewWillEnter();
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture;
  }

  async function show(
    fixture: ComponentFixture<BeansPage>,
    segment: 'open' | 'frozen' | 'archive',
  ): Promise<void> {
    fixture.componentInstance.segment.set(segment);
    fixture.componentInstance.segmentChanged();
    await fixture.whenStable();
  }

  /** The name each segment tab is read with, by its value. */
  function tabs(fixture: ComponentFixture<BeansPage>): Record<string, string> {
    const element = fixture.nativeElement as HTMLElement;
    return Object.fromEntries(
      [...element.querySelectorAll('ion-segment-button')].map((tab) => [
        tab.getAttribute('value'),
        readable(tab.querySelector('.visually-hidden')),
      ]),
    );
  }

  /** The names of the beans in the list shown, a group by its first bean. */
  function listed(fixture: ComponentFixture<BeansPage>): string[] {
    return fixture.componentInstance
      .shownRows()
      .map((row) => ('beans' in row ? row.beans[0] : row).name);
  }

  /** The search field and the names of the buttons next to it. */
  async function toolbar(fixture: ComponentFixture<BeansPage>) {
    const element = fixture.nativeElement as HTMLElement;
    // Ionic moves the name of ion-button to the button in its shadow root.
    await new Promise((resolve) => setTimeout(resolve));
    return {
      search: element.querySelector('ion-searchbar') !== null,
      buttons: [...element.querySelectorAll('.list-head ion-button')].map(
        (button) =>
          button.shadowRoot
            ?.querySelector('button')
            ?.getAttribute('aria-label') ?? button.getAttribute('aria-label'),
      ),
    };
  }

  describe('with beans in every state', () => {
    beforeEach(() => {
      settings.freeze_coffee_beans = true;
      entries.set(BEANS);
    });

    it('counts the available, frozen and archived beans in the segments', async () => {
      const fixture = await enter();

      // Known defect: the three frozen portions are one entry, so the counter
      // reads "shown / all" as if a filter hid two of four beans.
      expect(tabs(fixture)).toEqual({
        open: 'Available, 7 in total',
        frozen: 'Frozen, 2 of 4 shown',
        archive: 'Archive, 3 in total',
      });
    });

    it('lists the frozen portions of one bag as one group', async () => {
      const fixture = await enter();
      await show(fixture, 'frozen');

      const rows = fixture.componentInstance.shownRows();
      expect(rows.length).toBe(2);
      const group = rows.find((row): row is BeanGroup => 'beans' in row);
      expect(group.frozenGroupId).toBe('zeta');
      expect(group.beans.map((bean) => bean.frozenId)).toEqual([
        'ZP1',
        'ZP2',
        'ZP3',
      ]);
      // The bag it came from is available, not part of the group.
      await show(fixture, 'open');
      expect(listed(fixture)).toContain('Zeta Original');
    });

    it('lists archived beans in the archive only, frozen or not', async () => {
      const fixture = await enter();

      await show(fixture, 'archive');
      expect(listed(fixture)).toEqual([
        'Iota Archiv',
        'Kappa Archiv Frost',
        'Lambda Archiv',
      ]);

      await show(fixture, 'frozen');
      expect(listed(fixture)).not.toContain('Kappa Archiv Frost');
      await show(fixture, 'open');
      expect(listed(fixture)).not.toContain('Kappa Archiv Frost');
    });

    it('hides the archive when archived beans are switched off', async () => {
      settings.show_archived_beans = false;
      const fixture = await enter();

      expect(Object.keys(tabs(fixture))).toEqual(['open', 'frozen']);
      await show(fixture, 'frozen');
      expect(fixture.componentInstance.shownRows().length).toBe(2);
      expect(listed(fixture)).not.toContain('Kappa Archiv Frost');
    });
  });

  it('shows no frozen segment and empty lists without a toolbar after a fresh install', async () => {
    const fixture = await enter();
    const element = fixture.nativeElement as HTMLElement;

    expect(tabs(fixture)).toEqual({
      open: 'Available, 0 in total',
      archive: 'Archive, 0 in total',
    });
    expect(readable(element.querySelector('ion-content'))).toBe(
      "You're out of fresh beans!",
    );
    expect(await toolbar(fixture)).toEqual({ search: false, buttons: [] });

    await show(fixture, 'archive');

    expect(readable(element.querySelector('ion-content'))).toBe(
      "You've got no archived beans.",
    );
    expect((await toolbar(fixture)).search).toBeFalse();
  });

  it('shows the search field and the filter once there is a bean', async () => {
    entries.set([storedBean('Alpha Filter')]);
    const fixture = await enter();

    expect(await toolbar(fixture)).toEqual({
      search: true,
      buttons: ['Filter beans', 'Sort beans', 'Collapse bean list items'],
    });
  });
  describe('sort, filter and collapsed state of each segment', () => {
    const byNameDescending: IBeanPageSort = {
      sort_after: BEAN_SORT_AFTER.NAME,
      sort_order: BEAN_SORT_ORDER.DESCENDING,
    };

    function favouritesOnly(): IBeanPageFilter {
      return { ...settings.GET_BEAN_FILTER(), favourite: true };
    }

    beforeEach(() => {
      settings.freeze_coffee_beans = true;
      entries.set(BEANS);
    });

    it('restores the sort, filter and collapsed state each segment was left with', async () => {
      settings.bean_sort.OPEN = byNameDescending;
      settings.bean_filter.ARCHIVED = {
        ...settings.GET_BEAN_FILTER(),
        favourite: true,
      };
      entries.set([
        ...BEANS,
        storedBean('Mu Archiv', { finished: true, favourite: true }),
      ]);
      settings.bean_collapsed.FROZEN = true;

      const fixture = await enter();
      const page = fixture.componentInstance;

      // Without the umlaut, whose place the sort spec covers.
      expect(listed(fixture).filter((name) => !name.startsWith('Ä'))).toEqual([
        'Zeta Original',
        'Theta Aufgetaut',
        'Gamma Blend',
        'Epsilon Rest',
        'Delta Minus',
        'Alpha Filter',
      ]);
      expect(page.isSortActive()).toBeTrue();
      expect(page.isFilterActive()).toBeFalse();
      expect(page.isCollapseActive()).toBeFalse();

      await show(fixture, 'archive');
      expect(listed(fixture)).toEqual(['Mu Archiv']);
      expect(page.isFilterActive()).toBeTrue();
      expect(page.isSortActive()).toBeFalse();

      await show(fixture, 'frozen');
      expect(page.isCollapseActive()).toBeTrue();
      expect(page.isFilterActive()).toBeFalse();
    });

    it('stores a new sort for the segment shown and keeps it for the next visit', async () => {
      const fixture = await enter();
      await show(fixture, 'archive');
      spyOn(
        TestBed.inject(BeanSortFilterHelperService),
        'showSort',
      ).and.resolveTo(byNameDescending);

      await fixture.componentInstance.showSort();

      expect(saveSettings).toHaveBeenCalledWith(settings);
      expect(settings.bean_sort.ARCHIVED).toEqual(byNameDescending);
      expect(settings.bean_sort.OPEN.sort_after).toBe(BEAN_SORT_AFTER.UNKOWN);
      expect(settings.bean_sort.FROZEN.sort_after).toBe(BEAN_SORT_AFTER.UNKOWN);
      expect(listed(fixture)).toEqual([
        'Lambda Archiv',
        'Kappa Archiv Frost',
        'Iota Archiv',
      ]);

      const next = await enter();
      await show(next, 'archive');
      expect(next.componentInstance.isSortActive()).toBeTrue();
      await show(next, 'open');
      expect(next.componentInstance.isSortActive()).toBeFalse();
    });

    it('keeps the stored sort when the sort dialog is closed without a choice', async () => {
      settings.bean_sort.OPEN = byNameDescending;
      const fixture = await enter();
      spyOn(
        TestBed.inject(BeanSortFilterHelperService),
        'showSort',
      ).and.resolveTo(undefined);

      await fixture.componentInstance.showSort();

      expect(saveSettings).not.toHaveBeenCalled();
      expect(fixture.componentInstance.isSortActive()).toBeTrue();
    });

    it('stores a new filter for the segment shown only', async () => {
      const fixture = await enter();
      spyOn(
        TestBed.inject(BeanSortFilterHelperService),
        'showFilter',
      ).and.resolveTo(favouritesOnly());

      await fixture.componentInstance.showFilter();

      expect(saveSettings).toHaveBeenCalledWith(settings);
      expect(settings.bean_filter.OPEN.favourite).toBeTrue();
      expect(settings.bean_filter.ARCHIVED).toEqual(settings.GET_BEAN_FILTER());
      expect(settings.bean_filter.FROZEN).toEqual(settings.GET_BEAN_FILTER());
      expect(listed(fixture)).toEqual(['Alpha Filter']);
      expect(fixture.componentInstance.isFilterActive()).toBeTrue();

      await show(fixture, 'archive');
      expect(fixture.componentInstance.isFilterActive()).toBeFalse();
    });

    it('stores the collapsed state of the segment shown only', async () => {
      settings.bean_collapsed.ARCHIVED = true;
      const fixture = await enter();
      await show(fixture, 'frozen');

      fixture.componentInstance.toggleCollapseBeans();

      expect(saveSettings).toHaveBeenCalledWith(settings);
      expect(settings.bean_collapsed).toEqual(
        jasmine.objectContaining({
          OPEN: false,
          ARCHIVED: true,
          FROZEN: true,
        }),
      );
      expect(fixture.componentInstance.isCollapseActive()).toBeTrue();
      await show(fixture, 'open');
      expect(fixture.componentInstance.isCollapseActive()).toBeFalse();
    });

    it('keeps the search of each segment apart until the page is closed', async () => {
      const fixture = await enter();
      const page = fixture.componentInstance;

      page.uiSearchText.set('alpha');
      page.research();
      await fixture.whenStable();
      expect(listed(fixture)).toEqual(['Alpha Filter']);

      await show(fixture, 'archive');
      expect(page.uiSearchText()).toBe('');
      expect(listed(fixture).length).toBe(3);

      await show(fixture, 'open');
      expect(page.uiSearchText()).toBe('alpha');
      expect(listed(fixture)).toEqual(['Alpha Filter']);
      expect(page.isTextSearchActive()).toBeTrue();

      const reopened = await enter();
      expect(reopened.componentInstance.uiSearchText()).toBe('');
      expect(listed(reopened).length).toBe(7);
    });
  });

  describe('whether a filter or sort is active', () => {
    beforeEach(() => entries.set([storedBean('Alpha Filter')]));

    it('counts a filter as active only when it differs from the default of the rating scale', async () => {
      settings.bean_filter.OPEN = settings.GET_BEAN_FILTER();
      expect((await enter()).componentInstance.isFilterActive()).toBeFalse();

      // A filter stored for a 1-5 scale hides the beans rated above 5 once
      // the scale goes up to 10.
      settings.bean_rating = 10;
      expect((await enter()).componentInstance.isFilterActive()).toBeTrue();
    });

    it('counts a sort as active only with both a criterion and a direction', async () => {
      settings.bean_sort.OPEN = {
        sort_after: BEAN_SORT_AFTER.NAME,
        sort_order: BEAN_SORT_ORDER.UNKOWN,
      };
      expect((await enter()).componentInstance.isSortActive()).toBeFalse();

      settings.bean_sort.OPEN = {
        sort_after: BEAN_SORT_AFTER.UNKOWN,
        sort_order: BEAN_SORT_ORDER.ASCENDING,
      };
      expect((await enter()).componentInstance.isSortActive()).toBeFalse();
    });

    it('keeps the search field while a filter hides every bean', async () => {
      settings.bean_filter.OPEN = {
        ...settings.GET_BEAN_FILTER(),
        favourite: true,
      };
      const fixture = await enter();

      expect(fixture.componentInstance.shownRows()).toEqual([]);
      expect((await toolbar(fixture)).search).toBeTrue();
    });

    it('shows the search field in an empty segment while its filter or sort is active', async () => {
      settings.bean_filter.ARCHIVED = {
        ...settings.GET_BEAN_FILTER(),
        favourite: true,
      };
      const fixture = await enter();
      await show(fixture, 'archive');

      expect((await toolbar(fixture)).search).toBeTrue();
    });

    it('shows the search field in an empty segment while only its sort is active', async () => {
      settings.bean_sort.ARCHIVED = {
        sort_after: BEAN_SORT_AFTER.NAME,
        sort_order: BEAN_SORT_ORDER.ASCENDING,
      };
      const fixture = await enter();
      await show(fixture, 'archive');

      expect(fixture.componentInstance.isFilterActive()).toBeFalse();
      expect((await toolbar(fixture)).search).toBeTrue();
    });

    it('keeps the search field while the default filter hides every bean of the segment', async () => {
      // A rating above the scale, e.g. after the scale was made smaller.
      entries.set([storedBean('Alpha Filter', { rating: 8 })]);
      const fixture = await enter();

      expect(fixture.componentInstance.shownRows()).toEqual([]);
      expect(fixture.componentInstance.isFilterActive()).toBeFalse();
      expect(fixture.componentInstance.isSortActive()).toBeFalse();
      expect((await toolbar(fixture)).search).toBeTrue();
    });
  });

  describe('frozen portions with a filter or search', () => {
    beforeEach(() => {
      settings.freeze_coffee_beans = true;
    });

    function portions(favourites: string[]): IBean[] {
      return ['ZP1', 'ZP2', 'ZP3'].map((frozenId) =>
        storedBean(`Zeta Portion ${frozenId}`, {
          frozenDate: FROZEN,
          frozenId,
          frozenGroupId: 'zeta',
          favourite: favourites.includes(frozenId),
        }),
      );
    }

    async function frozenRows() {
      const fixture = await enter();
      await show(fixture, 'frozen');
      return fixture.componentInstance
        .shownRows()
        .map((row) =>
          'beans' in row
            ? row.beans.map((bean) => bean.frozenId)
            : row.frozenId,
        );
    }

    it('groups only the portions the filter lets through', async () => {
      entries.set(portions(['ZP1', 'ZP3']));
      settings.bean_filter.FROZEN = {
        ...settings.GET_BEAN_FILTER(),
        favourite: true,
      };

      expect(await frozenRows()).toEqual([['ZP1', 'ZP3']]);
    });

    it('shows a single portion the filter lets through as a bean, not a group', async () => {
      entries.set(portions(['ZP2']));
      settings.bean_filter.FROZEN = {
        ...settings.GET_BEAN_FILTER(),
        favourite: true,
      };

      expect(await frozenRows()).toEqual(['ZP2']);
    });

    it('groups only the portions the search finds', async () => {
      entries.set(portions([]));
      const fixture = await enter();
      await show(fixture, 'frozen');
      fixture.componentInstance.uiSearchText.set('zp1, zp3');
      fixture.componentInstance.research();
      await fixture.whenStable();

      const [group] = fixture.componentInstance.shownRows();
      expect('beans' in group && group.beans.map((b) => b.frozenId)).toEqual([
        'ZP1',
        'ZP3',
      ]);
    });
  });

  describe('"Scan pack"', () => {
    const LINK = 'https://beanconqueror.com/?qr=e7ada0a6';

    async function scanEnding(result: BeanScanResult | undefined) {
      const open = spyOn(BeanScanComponent, 'open').and.resolveTo(result);
      const fixture = await enter();
      await fixture.componentInstance.scan();
      return { open, page: fixture.componentInstance };
    }

    it('names NFC only where the device reads tags', async () => {
      const fixture = await enter();
      expect(fixture.componentInstance.scanLabel()).toBe('SCAN_PACK_CAMERA');

      nfc.current = 'off';
      const withNfc = await enter();
      expect(withNfc.componentInstance.scanLabel()).toBe(
        'SCAN_PACK_CAMERA_NFC',
      );
    });

    it('opens the camera page and loads a scanned code as before, tracked as before', async () => {
      const { open } = await scanEnding({ kind: 'scanned', link: LINK });

      expect(open).toHaveBeenCalledOnceWith(jasmine.anything(), {
        aiImport: false,
      });
      expect(trackEvent).toHaveBeenCalledWith('QR', 'SCANNED_LINK', LINK);
      expect(intentHandler.handleQRCodeLink).toHaveBeenCalledOnceWith(LINK);
    });

    it('loads a typed code without tracking its content', async () => {
      await scanEnding({ kind: 'typed', link: LINK });

      expect(intentHandler.handleQRCodeLink).toHaveBeenCalledOnceWith(LINK);
      expect(trackEvent).not.toHaveBeenCalledWith(
        jasmine.anything(),
        jasmine.anything(),
        LINK,
      );
    });

    it('opens the link of a tag like a tag held to the closed app', async () => {
      const tagLink = 'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW';
      await scanEnding({ kind: 'tag', link: tagLink });

      expect(intentHandler.openLink).toHaveBeenCalledOnceWith(tagLink);
      expect(trackEvent).toHaveBeenCalledWith('BEAN', 'NFC_SCAN');
      expect(intentHandler.handleQRCodeLink).not.toHaveBeenCalled();
    });

    it('opens the roaster bean the page loaded, tracked as before', async () => {
      const bean = { error: null } as unknown as ServerBean;

      await scanEnding({ kind: 'scanned', link: LINK, bean });

      expect(trackEvent).toHaveBeenCalledWith('QR', 'SCANNED_LINK', LINK);
      expect(intentHandler.addRoasterBean).toHaveBeenCalledOnceWith(bean);
      expect(intentHandler.handleQRCodeLink).not.toHaveBeenCalled();
    });

    it('opens the roaster bean of a tag the page loaded', async () => {
      const bean = { error: null } as unknown as ServerBean;

      await scanEnding({ kind: 'tag', link: LINK, bean });

      expect(trackEvent).toHaveBeenCalledWith('BEAN', 'NFC_SCAN');
      expect(intentHandler.addRoasterBean).toHaveBeenCalledOnceWith(bean);
      expect(intentHandler.openLink).not.toHaveBeenCalled();
    });

    it('adds a bean by hand from a code that loads none', async () => {
      const addBean = jasmine.createSpy('addBean').and.resolveTo();
      Object.assign(TestBed.inject(UIBeanHelper), { addBean });

      await scanEnding({ kind: 'manual' });

      expect(addBean).toHaveBeenCalledTimes(1);
      expect(intentHandler.handleQRCodeLink).not.toHaveBeenCalled();
    });

    it('starts the AI import with one photo', async () => {
      const single = spyOn(BeansPage.prototype, 'aiImportBean').and.resolveTo();

      await scanEnding({ kind: 'ai' });

      expect(single).toHaveBeenCalledTimes(1);
    });

    it('starts the AI import with several photos', async () => {
      const multi = spyOn(
        BeansPage.prototype,
        'aiImportBeanMulti',
      ).and.resolveTo();

      await scanEnding({ kind: 'aiMulti' });

      expect(multi).toHaveBeenCalledTimes(1);
    });

    it('does nothing after Close', async () => {
      await scanEnding(undefined);

      expect(intentHandler.handleQRCodeLink).not.toHaveBeenCalled();
      expect(intentHandler.openLink).not.toHaveBeenCalled();
    });

    it('keeps the list when a code cannot be handled', async () => {
      intentHandler.handleQRCodeLink.and.rejectWith(new Error('offline'));

      await expectAsync(
        scanEnding({ kind: 'scanned', link: LINK }),
      ).toBeResolved();
    });
  });
});
