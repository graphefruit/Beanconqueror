import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { Vessel } from '../../../classes/vessel/vessel';
import {
  ActionSheetComponent,
  ActionSheetOptions,
} from '../../../components/ui/action-sheet/action-sheet.component';
import { FilterSheetComponent } from '../../../components/ui/filter-sheet/filter-sheet.component';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIToast } from '../../../services/uiToast';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { VesselActionRunner } from '../../../stores/vessels/vessel-action-runner';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { VesselCardComponent } from '../vessel-card/vessel-card.component';
import { VesselDetailComponent } from '../vessel-detail/vessel-detail.component';
import { VesselFormComponent } from '../vessel-form/vessel-form.component';
import { VesselMergeComponent } from '../vessel-merge/vessel-merge.component';
import { VesselPage } from '../vessel.page';

function vessel(
  name: string,
  sort_index = 0,
  finished = false,
): DeepReadonly<IVessel> {
  const entry = Object.assign(new Vessel(), { name, sort_index, finished });
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IVessel;
}

describe('VesselPage', () => {
  const split = signal(false);
  const entries = signal<readonly DeepReadonly<IVessel>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  const hidden = signal<ReadonlySet<string>>(new Set());
  const usage = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());
  let runner: jasmine.SpyObj<VesselActionRunner> & { hidden: typeof hidden };
  let modals: { create: jasmine.Spy };
  let sheetAnswer: { data?: string; role?: string };
  let navigateForward: jasmine.Spy;
  let change: jasmine.Spy;
  let showAssociatedBrews: jasmine.Spy;
  let showInfoToast: jasmine.Spy;

  beforeEach(() => {
    runner = Object.assign(
      jasmine.createSpyObj<VesselActionRunner>('VesselActionRunner', [
        'archive',
        'unarchive',
        'delete',
      ]),
      { hidden },
    );
    runner.archive.and.resolveTo(true);
    runner.delete.and.callFake(async (_vessel, ask, gone) => {
      const choice = await ask(312);
      if (choice === 'delete') {
        gone?.();
        return 'deleted';
      }
      return choice === 'archive' ? 'archived' : 'cancelled';
    });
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
    split.set(false);
    hidden.set(new Set());
    usage.set(new Map());
    settings.set(new Settings());
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    change = jasmine
      .createSpy('change')
      .and.callFake((patch: Partial<ISettings>) => {
        settings.set({ ...settings(), ...patch });
        return Promise.resolve(true);
      });
    showAssociatedBrews = jasmine
      .createSpy('showAssociatedBrews')
      .and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast');
    runner.unarchive.and.resolveTo(true);
    spyOn(VesselFormComponent, 'open').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: VesselStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change } },
        { provide: ModalController, useValue: modals },
        { provide: VesselActionRunner, useValue: runner },
        { provide: BrewUsageStore, useValue: { byVessel: usage } },
        { provide: UIBrewHelper, useValue: { showAssociatedBrews } },
        { provide: UIToast, useValue: { showInfoToast } },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split },
        },
        { provide: NavController, useValue: { navigateForward } },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
      ],
    });
  });

  function page(): VesselPage {
    return TestBed.createComponent(VesselPage).componentInstance;
  }

  const names = (shown: VesselPage) =>
    shown.shownEntries().map((entry) => entry.name);

  it('lists the current vessels by name and ends with the archive', () => {
    entries.set([vessel('Mug'), vessel('Carafe'), vessel('Old', 0, true)]);
    const shown = page();

    expect(names(shown)).toEqual(['Carafe', 'Mug']);
    expect(shown.rows().map((row) => row.kind)).toEqual([
      'card',
      'card',
      'archiveRow',
    ]);
  });

  it('opens the detail of the vessel chosen as already in the list', async () => {
    (VesselFormComponent.open as jasmine.Spy).and.resolveTo({
      uuid: 'Carafe',
      picked: true,
    });
    await page().add();

    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/vessels',
      'Carafe',
    ]);
  });

  it('shows the vessel chosen as already in the list beside it', () => {
    entries.set([vessel('Carafe'), vessel('Mug')]);
    const shown = page();
    shown.edit(vessel('Carafe'));

    (shown as unknown as { showPicked(uuid: string): void }).showPicked('Mug');

    expect(shown.pane()).toEqual({ kind: 'detail' });
    expect(shown.selected()?.name).toBe('Mug');
  });

  describe('sort', () => {
    it('offers the custom sort, keeps the sort in the settings and follows the own order', async () => {
      entries.set([vessel('Carafe', 2), vessel('Mug', 0), vessel('Cup', 1)]);
      const open = spyOn(FilterSheetComponent, 'open').and.resolveTo({
        sort: 'own',
        reversed: true,
        only: [],
        picked: [],
      });
      const shown = page();

      await shown.openFilter();

      const [, , model] = open.calls.mostRecent().args;
      expect(model.sorts.map((sort) => sort.value)).toEqual([
        'lastUsed',
        'name',
        'brews',
        'own',
      ]);
      expect(model.arrange).toEqual({ sort: 'own', label: 'LIST_SORT_SET' });
      // The custom sort has no direction.
      expect(change).toHaveBeenCalledWith({
        vessel_list_order: { sort: 'own', reversed: false },
      });
      expect(names(shown)).toEqual(['Mug', 'Cup', 'Carafe']);
      expect(navigateForward).not.toHaveBeenCalled();
    });

    it('opens "Set sort order" from the sheet', async () => {
      entries.set([vessel('A'), vessel('B')]);
      spyOn(FilterSheetComponent, 'open').and.resolveTo({
        sort: 'own',
        reversed: false,
        only: [],
        picked: [],
        arrange: true,
      });

      await page().openFilter();

      expect(navigateForward).toHaveBeenCalledOnceWith(
        '/home/profile/vessels/order',
      );
    });

    it('starts with the sort kept in the settings', () => {
      settings.set({
        ...new Settings(),
        vessel_list_order: { sort: 'name', reversed: true },
      });
      entries.set([vessel('A'), vessel('B')]);

      expect(names(page())).toEqual(['B', 'A']);
    });
  });

  describe('the menu of a card', () => {
    let pick: jasmine.Spy;

    beforeEach(() => {
      pick = spyOn(ActionSheetComponent, 'pick');
    });

    it('offers merging while another current vessel is there', async () => {
      entries.set([vessel('Carafe'), vessel('Crafe')]);
      pick.and.resolveTo(undefined);
      await page().more(vessel('Carafe'));

      const roles = (pick.calls.mostRecent().args[1] as ActionSheetOptions)
        .groups()
        .flatMap((group) => group.actions.map((entry) => entry.role));
      expect(roles).toEqual(['DETAIL', 'EDIT', 'MERGE', 'ARCHIVE', 'DELETE']);
    });

    it('names the empty weight and the brews below the name', async () => {
      usage.set(
        new Map([['Carafe', { brews: 312 } as unknown as EquipmentUsage]]),
      );
      pick.and.resolveTo(undefined);
      await page().more({ ...vessel('Carafe'), weight: 238 });

      const options = pick.calls.mostRecent().args[1] as ActionSheetOptions;
      expect(options.title).toBe('Carafe');
      expect(options.subtitle).toEqual([
        '238\u00a0g',
        'PREPARATION_LIST_BREWS_OTHER',
      ]);
      expect(options.subtitleSaid).toBe(
        '238 SETTINGS_STEPPER.UNIT_GRAMS, PREPARATION_LIST_BREWS_OTHER',
      );
    });

    it('opens "Merge vessels" with the vessel to keep', async () => {
      const merge = spyOn(VesselMergeComponent, 'open').and.resolveTo(
        undefined,
      );
      pick.and.resolveTo('MERGE');
      await page().more(vessel('Carafe'));

      expect(merge.calls.mostRecent().args.slice(1)).toEqual([
        false,
        'Carafe',
        'VESSEL.MERGE',
      ]);
    });

    it('shows its brews, archives and restores it', async () => {
      const shown = page();
      for (const role of ['SHOW_BREWS', 'ARCHIVE', 'UNARCHIVE']) {
        pick.and.resolveTo(role);
        await shown.more(vessel('Carafe'));
      }

      expect(showAssociatedBrews.calls.allArgs()).toEqual([
        ['Carafe', 'vessel'],
      ]);
      expect(runner.archive.calls.allArgs()).toEqual([
        [{ uuid: 'Carafe', name: 'Carafe' }],
      ]);
      expect(runner.unarchive.calls.count()).toBe(1);
    });

    it('says once vessels were merged', async () => {
      entries.set([vessel('Carafe'), vessel('Crafe')]);
      spyOn(VesselMergeComponent, 'open').and.resolveTo('Carafe');
      pick.and.resolveTo('MERGE');

      await page().more(vessel('Carafe'));

      expect(showInfoToast.calls.allArgs()).toEqual([
        ['VESSEL.MERGE_DONE', false],
      ]);
    });

    it('asks before deleting a vessel with brews: reset in them, archive or cancel', async () => {
      pick.and.resolveTo('DELETE');
      await page().more(vessel('Carafe'));

      const options = modals.create.calls.mostRecent().args[0] as {
        componentProps: object;
      };
      expect(options.componentProps).toEqual({
        brews: 312,
        deletePlural: 'VESSEL.DELETE_SHEET_DELETE',
        titlePlural: 'VESSEL.DELETE_SHEET_TITLE',
        textPlural: 'VESSEL.DELETE_SHEET_TEXT',
        params: { name: 'Carafe' },
        cancel: true,
        archived: false,
      });

      sheetAnswer = { data: 'archive', role: 'chosen' };
      await page().more(vessel('Carafe'));
      sheetAnswer = { role: 'cancel' };
      await page().more(vessel('Carafe'));
      expect(await runner.delete.calls.all()[1].returnValue).toBe('archived');
      expect(await runner.delete.calls.all()[2].returnValue).toBe('cancelled');
    });

    it('offers no archiving when deleting a vessel in the archive', async () => {
      pick.and.resolveTo('DELETE');
      await page().more(vessel('Old', 0, true));

      const options = modals.create.calls.mostRecent().args[0] as {
        componentProps: { textPlural: string; archived: boolean };
      };
      expect(options.componentProps.archived).toBeTrue();
      expect(options.componentProps.textPlural).toBe(
        'VESSEL.DELETE_SHEET_TEXT_ARCHIVED',
      );
    });
  });

  it('shows the archive with its chip, the count and "+" as the other lists do', async () => {
    TestBed.inject(TranslateService).setTranslation('en', {
      PREPARATION_LIST_SHOW_ARCHIVE: 'Archive',
      VESSEL: { LIST_STATUS_OTHER: '{{shown}} of {{total}} vessels' },
    });
    TestBed.inject(TranslateService).use('en');
    entries.set([vessel('Mug'), vessel('Old', 0, true)]);
    const fixture = TestBed.createComponent(VesselPage);
    fixture.detectChanges();
    fixture.componentInstance.showArchive();
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.status()).toBe('1 of 2 vessels');
    expect(element.querySelector('app-active-chips')).not.toBeNull();
    expect(element.querySelector('app-add-button')).not.toBeNull();
  });

  it('says "preparation" in English, not "method"', () => {
    expect(en.VESSEL.PREPARATIONS).toBe('Preparations');
    expect(en.PREPARATION_FORM_TOOLS_RECENT).not.toMatch(/method/i);
  });

  it('heads the right column with the bar of the details, and counts the filter set', async () => {
    entries.set([vessel('Niche'), vessel('Old', 0, true)]);
    split.set(true);
    // The card and the detail are tested on their own.
    TestBed.overrideComponent(VesselPage, {
      remove: { imports: [VesselCardComponent, VesselDetailComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(VesselPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const bar = element.querySelector('app-detail-bar');
    expect(bar.querySelector('h2').textContent).toBe('BREW_DATA_VESSEL');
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
