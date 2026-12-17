import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { GreenBean } from '../../../../classes/green-bean/green-bean';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import { BEAN_SORT_AFTER } from '../../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../../enums/beans/beanSortOrder';
import { IBeanPageSort } from '../../../../interfaces/bean/iBeanPageSort';
import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIAlert } from '../../../../services/uiAlert';
import { UIGreenBeanHelper } from '../../../../services/uiGreenBeanHelper';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  GreenBeanStore,
  ingestGreenBean,
} from '../../../../stores/green-beans/green-bean.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { legacyGreenBeanEntry } from '../../../../test-utils/legacy-bean-entries';
import { GreenBeanSortComponent } from '../green-bean-sort/green-bean-sort.component';
import { GreenBeansPage } from '../green-beans.page';

function greenBean(
  name: string,
  fields: Partial<IGreenBean> = {},
): DeepReadonly<IGreenBean> {
  const entry = new GreenBean();
  Object.assign(entry, fields);
  entry.name = name;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IGreenBean;
}

const byName: IBeanPageSort = {
  sort_after: BEAN_SORT_AFTER.NAME,
  sort_order: BEAN_SORT_ORDER.DESCENDING,
};

describe('GreenBeansPage', () => {
  const entries = signal<readonly DeepReadonly<IGreenBean>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let update: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let addGreenBean: jasmine.Spy;
  let create: jasmine.Spy;
  let dismissedWith: unknown;

  beforeEach(() => {
    entries.set([
      greenBean('Kenya', { date: '2026-02-19' }),
      greenBean('Sumatra', { finished: true, note: 'Mandheling' }),
      greenBean('Brazil', { date: '2026-01-30', note: 'Cooperative' }),
      greenBean('Aceh', { finished: true }),
      greenBean('ethiopia'),
    ]);
    settings.set(new Settings());
    dismissedWith = undefined;
    // Like the settings store: the change is applied to a copy and saved.
    update = jasmine
      .createSpy('update')
      .and.callFake(async (change: (draft: ISettings) => void) => {
        const draft = JSON.parse(JSON.stringify(settings())) as ISettings;
        change(draft);
        settings.set(draft);
        return true;
      });
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    addGreenBean = jasmine.createSpy('addGreenBean').and.resolveTo();
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve(dismissedWith),
    };
    create = jasmine.createSpy('create').and.resolveTo(modal);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: GreenBeanStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings, update } },
        { provide: ModalController, useValue: { create } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIGreenBeanHelper, useValue: { addGreenBean } },
      ],
    });
    // The cards and the list are covered on their own.
    TestBed.overrideComponent(GreenBeansPage, {
      set: { template: '', imports: [] },
    });
  });

  function page(): GreenBeansPage {
    return TestBed.runInInjectionContext(() => new GreenBeansPage());
  }

  const names = (shown: GreenBeansPage) =>
    shown.greenBeans().map((entry) => entry.name);

  it('lists the roastable and the archived green beans by name, following the store', () => {
    const shown = page();

    expect(names(shown)).toEqual(['Brazil', 'ethiopia', 'Kenya']);
    shown.segment.set('archive');
    expect(names(shown)).toEqual(['Aceh', 'Sumatra']);

    entries.set([greenBean('Sumatra')]);
    expect(names(shown)).toEqual([]);
    shown.segment.set('open');
    expect(names(shown)).toEqual(['Sumatra']);
  });

  it('offers the archive tab by the green bean setting but lists it by the bean setting', () => {
    const shown = page();
    settings.set({
      ...new Settings(),
      show_archived_green_beans: false,
      show_archived_beans: true,
    });
    expect(shown.showArchiveTab()).toBeFalse();

    settings.set({
      ...new Settings(),
      show_archived_green_beans: true,
      show_archived_beans: false,
    });
    expect(shown.showArchiveTab()).toBeTrue();
    expect(shown.listShown()).toBeTrue();
    shown.segment.set('archive');
    expect(shown.listShown()).toBeFalse();
    expect(shown.greenBeans()).toEqual([]);
    expect(shown.showToolbar()).toBeFalse();
  });

  it('sorts each tab by its stored sort', () => {
    const shown = page();
    settings.set({
      ...new Settings(),
      green_bean_sort: {
        OPEN: byName,
        ARCHIVED: {
          sort_after: BEAN_SORT_AFTER.UNKOWN,
          sort_order: BEAN_SORT_ORDER.UNKOWN,
        },
      },
    });

    expect(names(shown)).toEqual(['Kenya', 'ethiopia', 'Brazil']);
    expect(shown.isFilterActive()).toBeTrue();
    shown.segment.set('archive');
    expect(names(shown)).toEqual(['Aceh', 'Sumatra']);
    expect(shown.isFilterActive()).toBeFalse();
  });

  it('searches each tab with a text of its own', () => {
    const shown = page();

    shown.uiSearchText.set('cooperative');
    shown.research();
    expect(names(shown)).toEqual(['Brazil']);
    expect(shown.isFilterActive()).toBeTrue();

    shown.segment.set('archive');
    shown.segmentChanged();
    expect(shown.uiSearchText()).toBe('');
    expect(names(shown)).toEqual(['Aceh', 'Sumatra']);
    shown.uiSearchText.set('mandheling');
    shown.research();
    expect(names(shown)).toEqual(['Sumatra']);

    shown.segment.set('open');
    shown.segmentChanged();
    expect(shown.uiSearchText()).toBe('cooperative');
  });

  it('shows the search and the sort while the tab has green beans or a filter', () => {
    const shown = page();
    expect(shown.showToolbar()).toBeTrue();

    shown.uiSearchText.set('nothing');
    shown.research();
    expect(shown.greenBeans()).toEqual([]);
    expect(shown.showToolbar()).toBeTrue();

    entries.set([greenBean('Kenya', { finished: true })]);
    shown.uiSearchText.set('');
    shown.research();
    expect(shown.showToolbar()).toBeFalse();
  });

  it('searches no origin, but the article number an older version stored as a number', () => {
    entries.set([
      ingestGreenBean(JSON.stringify(legacyGreenBeanEntry())),
      greenBean('Aceh', {
        bean_information: [
          { country: 'Indonesia', region: 'Gayo' },
        ] as IGreenBean['bean_information'],
      }),
    ]);
    const shown = page();

    expect(names(shown)).toEqual(['Aceh', 'Raw Kenya']);
    for (const text of ['indonesia', 'gayo', 'kenya']) {
      shown.uiSearchText.set(text);
      shown.research();
      expect(names(shown))
        .withContext(text)
        .toEqual(text === 'kenya' ? ['Raw Kenya'] : []);
    }
    shown.uiSearchText.set('4006');
    shown.research();
    expect(names(shown)).toEqual(['Raw Kenya']);
  });

  it('adds a green bean through its dialog', async () => {
    await page().add();

    expect(addGreenBean.calls.allArgs()).toEqual([[]]);
  });

  describe('sort sheet', () => {
    it('opens with a copy of the sort of the tab shown', async () => {
      const shown = page();
      shown.segment.set('archive');

      await shown.showFilter();

      const options = create.calls.mostRecent().args[0] as {
        component: unknown;
        id: string;
        componentProps: { bean_filter: IBeanPageSort };
      };
      expect(options.component).toBe(GreenBeanSortComponent);
      expect(options.id).toBe(GreenBeanSortComponent.COMPONENT_ID);
      expect(options.componentProps.bean_filter).toEqual(
        settings().green_bean_sort.ARCHIVED,
      );
      expect(options.componentProps.bean_filter).not.toBe(
        settings().green_bean_sort.ARCHIVED,
      );
    });

    // Swiping the sheet away closes it without data.
    it('keeps the sort when the sheet is closed without a choice', async () => {
      for (const closed of [{ data: undefined, role: 'gesture' }, undefined]) {
        dismissedWith = closed;
        await page().showFilter();
      }

      expect(update).not.toHaveBeenCalled();
    });

    it('stores the sort chosen for the tab shown', async () => {
      dismissedWith = { data: { bean_filter: byName } };
      const shown = page();

      await shown.showFilter();

      expect(settings().green_bean_sort.OPEN).toEqual(byName);
      expect(names(shown)).toEqual(['Kenya', 'ethiopia', 'Brazil']);
      expect(showMessage).not.toHaveBeenCalled();
    });

    it('tells the user once and keeps the sort when it could not be stored', async () => {
      dismissedWith = { data: { bean_filter: byName } };
      update.and.resolveTo(false);
      spyOn(StorageClass, 'getMessagesShown').and.returnValue(0);
      const shown = page();

      await shown.showFilter();

      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(names(shown)).toEqual(['Brazil', 'ethiopia', 'Kenya']);
    });
  });
});
