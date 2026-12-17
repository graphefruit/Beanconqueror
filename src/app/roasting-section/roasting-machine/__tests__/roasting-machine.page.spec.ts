import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { RoastingMachine } from '../../../../classes/roasting-machine/roasting-machine';
import { Settings } from '../../../../classes/settings/settings';
import { RoastingMachineInformationCardComponent } from '../../../../components/roasting-machine-information-card/roasting-machine-information-card.component';
import { IRoastingMachine } from '../../../../interfaces/roasting-machine/iRoastingMachine';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIRoastingMachineHelper } from '../../../../services/uiRoastingMachineHelper';
import { UIToast } from '../../../../services/uiToast';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { DeleteCommands } from '../../../../stores/delete-commands';
import { RoastingMachineCommands } from '../../../../stores/roasting-machines/roasting-machine-commands';
import {
  ingestRoastingMachine,
  RoastingMachineStore,
} from '../../../../stores/roasting-machines/roasting-machine.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { createLegacyBackup } from '../../../../test-utils/legacy-data-fixture';
import { RoastingMachinePage } from '../roasting-machine.page';

function machine(
  name: string,
  finished = false,
): DeepReadonly<IRoastingMachine> {
  const entry = new RoastingMachine();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IRoastingMachine;
}

describe('RoastingMachinePage', () => {
  const entries = signal<readonly DeepReadonly<IRoastingMachine>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let helper: jasmine.SpyObj<UIRoastingMachineHelper>;

  beforeEach(() => {
    entries.set([]);
    settings.set(new Settings());
    helper = jasmine.createSpyObj<UIRoastingMachineHelper>(
      'UIRoastingMachineHelper',
      ['addRoastingMachine'],
    );
    helper.addRoastingMachine.and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: RoastingMachineStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIRoastingMachineHelper, useValue: helper },
        { provide: BeanStore, useValue: { entries: signal([]) } },
        ...[
          ModalController,
          RoastingMachineCommands,
          DeleteCommands,
          UIAlert,
          UIAnalytics,
          UIImage,
          UIToast,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    // The cards are covered on their own.
    TestBed.overrideComponent(RoastingMachineInformationCardComponent, {
      set: { template: '', imports: [] },
    });
  });

  function page(): RoastingMachinePage {
    return TestBed.runInInjectionContext(() => new RoastingMachinePage());
  }

  it('lists the current and the archived machines by name, following the store', () => {
    const shown = page();
    entries.set([
      machine('Gene', false),
      machine('Behmor', true),
      machine('Ikawa'),
      machine('Aillio'),
      machine('Arc', true),
    ]);

    expect(shown.roastingMachines().map((entry) => entry.name)).toEqual([
      'Aillio',
      'Gene',
      'Ikawa',
    ]);
    shown.segment.set('archive');
    expect(shown.roastingMachines().map((entry) => entry.name)).toEqual([
      'Arc',
      'Behmor',
    ]);

    entries.set([machine('Behmor', false)]);
    expect(shown.roastingMachines()).toEqual([]);
    shown.segment.set('open');
    expect(shown.roastingMachines().map((entry) => entry.name)).toEqual([
      'Behmor',
    ]);
  });

  it('lists a machine an older version stored without a name first, with an empty name', () => {
    const [legacy] = createLegacyBackup().ROASTING_MACHINES as unknown[];
    const shown = page();
    entries.set([
      machine('Gene'),
      ingestRoastingMachine(JSON.stringify(legacy)),
      machine('Aillio'),
    ]);

    expect(shown.roastingMachines().map((entry) => entry.name)).toEqual([
      '',
      'Aillio',
      'Gene',
    ]);
  });

  it('offers the archive when the settings show archived grinders', () => {
    const shown = page();
    settings.set({ ...new Settings(), show_archived_mills: false });
    expect(shown.showArchive()).toBeFalse();

    settings.set({ ...new Settings(), show_archived_mills: true });
    expect(shown.showArchive()).toBeTrue();
  });

  it('adds a machine through the machine dialogs', async () => {
    await page().add();

    expect(helper.addRoastingMachine.calls.allArgs()).toEqual([[]]);
  });

  it('says which segment has no machine and shows a card per machine', () => {
    const fixture = TestBed.createComponent(RoastingMachinePage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain(
      'PAGE_ROASTING_MACHINE_LIST_NO_MACHINES_EXISTING',
    );

    fixture.componentInstance.segment.set('archive');
    fixture.detectChanges();
    expect(element.textContent).toContain(
      'PAGE_ROASTING_MACHINE_LIST_NO_ARCHIVED_MACHINES_EXISTING',
    );
    expect(element.textContent).not.toContain(
      'PAGE_ROASTING_MACHINE_LIST_NO_MACHINES_EXISTING',
    );

    entries.set([machine('Behmor', true), machine('Arc', true)]);
    fixture.detectChanges();
    expect(
      element.querySelectorAll('roasting-machine-information-card').length,
    ).toBe(2);
    expect(element.textContent).not.toContain(
      'PAGE_ROASTING_MACHINE_LIST_NO_ARCHIVED_MACHINES_EXISTING',
    );
  });
});
