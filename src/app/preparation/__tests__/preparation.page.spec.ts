import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_SEGMENT } from '../../../enums/preparations/preparationSegment';
import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { PreparationSortFilterHelperService } from '../../../services/preparationSortFilterHelper/preparation-sort-filter-helper.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { DeepReadonly, toPlainData } from '../../../stores/core/read-only';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { PreparationPage } from '../preparation.page';

function preparation(
  name: string,
  finished = false,
): DeepReadonly<IPreparation> {
  const entry = new Preparation();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IPreparation;
}

const BY_NAME = {
  sort_after: PREPARATION_SORT_AFTER.NAME,
  sort_order: PREPARATION_SORT_ORDER.ASCENDING,
};

describe('PreparationPage', () => {
  const entries = signal<readonly DeepReadonly<IPreparation>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(
    toPlainData<ISettings>(new Settings()),
  );
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let sortHelper: jasmine.SpyObj<PreparationSortFilterHelperService>;
  let update: jasmine.Spy;
  let uiAlert: jasmine.SpyObj<UIAlert>;

  beforeEach(() => {
    entries.set([
      preparation('V60'),
      preparation('Aeropress'),
      preparation('Moka', true),
    ]);
    settings.set(toPlainData<ISettings>(new Settings()));
    helper = jasmine.createSpyObj<UIPreparationHelper>('UIPreparationHelper', [
      'addPreparation',
    ]);
    helper.addPreparation.and.resolveTo();
    sortHelper = jasmine.createSpyObj<PreparationSortFilterHelperService>(
      'PreparationSortFilterHelperService',
      ['showSort'],
    );
    update = jasmine
      .createSpy('update')
      .and.callFake((change: (draft: ISettings) => void) => {
        const draft = JSON.parse(JSON.stringify(settings())) as ISettings;
        change(draft);
        settings.set(draft);
        return Promise.resolve(true);
      });
    uiAlert = jasmine.createSpyObj<UIAlert>('UIAlert', ['showMessage']);
    uiAlert.showMessage.and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: PreparationStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings, update } },
        { provide: UIPreparationHelper, useValue: helper },
        { provide: UIAlert, useValue: uiAlert },
        { provide: PreparationSortFilterHelperService, useValue: sortHelper },
        { provide: ModalController, useValue: {} },
      ],
    });
  });

  function page(): PreparationPage {
    return TestBed.runInInjectionContext(() => new PreparationPage());
  }

  const names = (shown: PreparationPage) =>
    shown.preparations().map((entry) => entry.name);

  it('lists the methods of each segment in stored order, following the store', () => {
    const shown = page();

    expect(names(shown)).toEqual(['V60', 'Aeropress']);
    expect(shown.counts()).toEqual({ open: 2, archive: 1 });

    shown.segment.set(PREPARATION_SEGMENT.ARCHIVE);
    expect(names(shown)).toEqual(['Moka']);

    entries.set([preparation('Moka', false)]);
    expect(shown.preparations()).toEqual([]);
    expect(shown.showToolbar()).toBeFalse();
    shown.segment.set(PREPARATION_SEGMENT.OPEN);
    expect(names(shown)).toEqual(['Moka']);
  });

  it('keeps a search per segment', () => {
    const shown = page();

    shown.uiSearchText.set('AERO');
    shown.research();
    expect(names(shown)).toEqual(['Aeropress']);
    expect(shown.isTextSearchActive()).toBeTrue();
    expect(shown.views.open().length).toBe(1);

    shown.segment.set(PREPARATION_SEGMENT.ARCHIVE);
    shown.segmentChanged();
    expect(shown.uiSearchText()).toBe('');
    expect(shown.isTextSearchActive()).toBeFalse();
    expect(names(shown)).toEqual(['Moka']);

    shown.segment.set(PREPARATION_SEGMENT.OPEN);
    shown.segmentChanged();
    expect(shown.uiSearchText()).toBe('AERO');
  });

  it('shows the toolbar while a search finds nothing', () => {
    const shown = page();
    shown.uiSearchText.set('nothing');
    shown.research();

    expect(shown.preparations()).toEqual([]);
    expect(shown.showToolbar()).toBeTrue();
  });

  it('sorts with the stored sort of the segment and stores a new one', async () => {
    const shown = page();
    expect(shown.isSortActive()).toBeFalse();
    sortHelper.showSort.and.resolveTo(BY_NAME);

    await shown.showSort();

    expect(sortHelper.showSort.calls.mostRecent().args[0]).toEqual({
      sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
      sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
    });
    expect(settings().preparation_sort.OPEN).toEqual(BY_NAME);
    expect(names(shown)).toEqual(['Aeropress', 'V60']);
    expect(shown.isSortActive()).toBeTrue();

    // The archive keeps its own sort.
    shown.segment.set(PREPARATION_SEGMENT.ARCHIVE);
    expect(shown.isSortActive()).toBeFalse();
    sortHelper.showSort.and.resolveTo(undefined);
    await shown.showSort();
    expect(update).toHaveBeenCalledTimes(1);
    expect(settings().preparation_sort.ARCHIVED.sort_after).toBe(
      PREPARATION_SORT_AFTER.UNKNOWN,
    );
  });

  it('reports a sort that could not be stored and keeps the old one', async () => {
    const shown = page();
    sortHelper.showSort.and.resolveTo(BY_NAME);
    update.and.resolveTo(false);

    await shown.showSort();

    expect(uiAlert.showMessage.calls.allArgs()).toEqual([
      ['STORAGE_SAVE_FAILED', undefined, undefined, true],
    ]);
    expect(names(shown)).toEqual(['V60', 'Aeropress']);
    expect(shown.isSortActive()).toBeFalse();
  });

  it('offers the archive only when the settings show archived methods', () => {
    const shown = page();
    settings.set({ ...settings(), show_archived_preparations: false });
    expect(shown.showArchive()).toBeFalse();

    settings.set({ ...settings(), show_archived_preparations: true });
    expect(shown.showArchive()).toBeTrue();
  });

  it('adds a method through the method dialogs', async () => {
    await page().add();

    expect(helper.addPreparation.calls.allArgs()).toEqual([[]]);
  });

  it('says which segment has no method', () => {
    entries.set([]);
    const fixture = TestBed.createComponent(PreparationPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain(
      'PAGE_PREPARATION_LIST_NO_PREPARATION_EXISTING',
    );
    expect(element.querySelector('ion-searchbar')).toBeNull();

    fixture.componentInstance.segment.set(PREPARATION_SEGMENT.ARCHIVE);
    fixture.detectChanges();
    expect(element.textContent).toContain(
      'PAGE_PREPARATION_LIST_NO_ARCHIVED_PREPARATION_EXISTING',
    );
  });
});
