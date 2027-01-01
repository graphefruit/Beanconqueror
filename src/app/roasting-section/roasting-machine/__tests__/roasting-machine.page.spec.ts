import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { NavController } from '@ionic/angular';

import { Settings } from '../../../../classes/settings/settings';
import { FilterSheetComponent } from '../../../../components/ui/filter-sheet/filter-sheet.component';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { ReducedMotion } from '../../../../services/a11y/reduced-motion.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { RoastingMachineActionRunner } from '../../../../stores/roasting-machines/roasting-machine-action-runner';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  BEHMOR,
  BULLET,
  GENE,
  machine,
  machineProviders,
  MachineStores,
  NANO,
  restoreLocale,
  useEnglish,
} from '../../../../test-utils/roasting-machine-fixture';
import { RoastingMachineFormComponent } from '../roasting-machine-form/roasting-machine-form.component';
import { RoastingMachinePage } from '../roasting-machine.page';

describe('RoastingMachinePage', () => {
  afterEach(restoreLocale);

  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  const hidden = signal<ReadonlySet<string>>(new Set());
  let stores: MachineStores;
  let navigateForward: jasmine.Spy;
  let openForm: jasmine.Spy;
  let runner: jasmine.SpyObj<RoastingMachineActionRunner>;

  beforeEach(() => {
    const setup = machineProviders([NANO, GENE, BULLET, BEHMOR]);
    stores = setup.stores;
    settings.set(new Settings());
    hidden.set(new Set());
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    openForm = spyOn(RoastingMachineFormComponent, 'open').and.resolveTo(
      undefined,
    );
    runner = Object.assign(
      jasmine.createSpyObj<RoastingMachineActionRunner>(
        'RoastingMachineActionRunner',
        ['archive', 'unarchive', 'delete'],
      ),
      { hidden },
    );
    runner.unarchive.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        ...setup.providers,
        { provide: SettingsStore, useValue: { settings } },
        { provide: RoastingMachineActionRunner, useValue: runner },
        { provide: NavController, useValue: { navigateForward } },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
        {
          provide: UIImage,
          useValue: { deleteAddedPhotos: () => Promise.resolve() },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    useEnglish();
  });

  function page(): RoastingMachinePage {
    return TestBed.createComponent(RoastingMachinePage).componentInstance;
  }

  const names = (shown: RoastingMachinePage) =>
    shown.shownEntries().map((entry) => entry.name);

  it('keeps the first card off the bar without a search, as with one', async () => {
    const fixture = TestBed.createComponent(RoastingMachinePage);
    const element = fixture.nativeElement as HTMLElement;
    element.style.setProperty('--bq-space-3', '12px');
    element.style.setProperty('--bq-space-1', '4px');
    document.body.append(element);
    try {
      await fixture.whenStable();
      const head = element.querySelector('app-list-head');
      expect(head.classList).not.toContain('searchable');
      expect(getComputedStyle(head).marginBottom).toBe('14px');

      // The sentence of an empty list brings its own room.
      stores.machines.set([]);
      await fixture.whenStable();
      expect(getComputedStyle(head).marginBottom).toBe('0px');
    } finally {
      element.remove();
    }
  });

  it('lists the machines used last first, those never used at the end by name', () => {
    stores.machines.set([NANO, GENE, BULLET, BEHMOR, machine('a', 'Ikawa')]);

    expect(names(page())).toEqual([
      'Kaffelogic Nano 7',
      'Gene Café CBR-101',
      'Aillio Bullet R2',
      'Ikawa',
    ]);
  });

  it('ends with the archive row while the own setting shows the archive', () => {
    const shown = page();
    expect(shown.rows().map((row) => row.kind)).toEqual([
      'card',
      'card',
      'card',
      'archiveRow',
    ]);
    expect(shown.archiveTexts().row).toBe(
      'Archive\u00a0· 1\u00a0roasting machine',
    );

    settings.set({
      ...new Settings(),
      show_archived_roasting_machines: false,
    });
    expect(shown.rows().map((row) => row.kind)).toEqual([
      'card',
      'card',
      'card',
    ]);

    // The setting of the grinders no longer decides it.
    settings.set({
      ...new Settings(),
      show_archived_mills: false,
      show_archived_roasting_machines: true,
    });
    shown.showArchive();
    expect(names(shown)).toEqual(['Behmor 1600+']);
    // The archive counts its own machines, not those of the whole list.
    expect(shown.status()).toBe('1 roasting machine in the archive');
  });

  it('offers the search only from nine machines on, sort and filter from the first', () => {
    const shown = page();
    expect(shown.showSearch()).toBeFalse();
    expect(shown.filterSay()).toMatch(/^Sort and filter, /);

    stores.machines.set([]);
    expect(shown.filterSay()).toBe('');

    stores.machines.set(
      Array.from({ length: 9 }, (_, index) =>
        machine(`m${index}`, `M ${index}`),
      ),
    );
    expect(shown.showSearch()).toBeTrue();
  });

  it('names the sort by count "Roasts" in the sheet', async () => {
    stores.machines.set(
      Array.from({ length: 9 }, (_, index) =>
        machine(`m${index}`, `M ${index}`),
      ),
    );
    const open = spyOn(FilterSheetComponent, 'open').and.resolveTo(undefined);

    await page().openFilter();

    const model = open.calls.mostRecent().args[2];
    expect(model.sorts.map((sort) => sort.label)).toEqual([
      'Last used',
      'Name',
      'Roasts',
    ]);
  });

  it('opens the detail in the profile and the form on a phone', async () => {
    const shown = page();

    await shown.act(NANO, 'DETAIL');
    expect(navigateForward).toHaveBeenCalledWith([
      '/home/profile/roasting-machines',
      'nano',
    ]);

    await shown.act(NANO, 'EDIT');
    expect(openForm).toHaveBeenCalledWith(jasmine.anything(), {
      machine: NANO,
    });

    await shown.add();
    expect(openForm).toHaveBeenCalledWith(jasmine.anything(), {
      machine: undefined,
    });
  });

  it('takes an archived machine out of the archive from its card', async () => {
    await page().act(BEHMOR, 'UNARCHIVE');

    expect(runner.unarchive.calls.mostRecent().args).toEqual([
      { uuid: 'behmor', name: 'Behmor 1600+' },
    ]);
  });

  it('shows the machine chosen beside the list on a wide tablet, and its form there', () => {
    stores.split.set(true);
    const fixture = TestBed.createComponent(RoastingMachinePage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(
      element.querySelector('app-roasting-machine-detail h2')?.textContent,
    ).toBe('Kaffelogic Nano 7');
    expect(element.querySelector('app-detail-bar .back')).toBeNull();

    fixture.componentInstance.edit(GENE);
    fixture.detectChanges();
    expect(element.querySelector('app-roasting-machine-form')).not.toBeNull();
  });

  it('opens "All roasts" of the machine beside the list over list and detail', async () => {
    stores.split.set(true);
    const fixture = TestBed.createComponent(RoastingMachinePage);
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('app-roasting-machine-detail ion-item.all')
      ?.click();
    await fixture.whenStable();

    expect(stores.modals.create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        id: 'roast-history',
        componentProps: { at: 'machine', uuid: 'nano' },
      }),
    );
    expect(navigateForward).not.toHaveBeenCalled();
  });

  it('says in the right column when there is no machine yet', () => {
    stores.split.set(true);
    stores.machines.set([]);
    const fixture = TestBed.createComponent(RoastingMachinePage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.pane-title')?.textContent?.trim()).toBe(
      'No roasting machine yet',
    );
    expect(
      element.querySelector('app-empty-state p')?.textContent?.trim(),
    ).toBe('No roasting machine added yet.');
  });
});
