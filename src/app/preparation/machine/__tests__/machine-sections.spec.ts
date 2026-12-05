import { provideZonelessChangeDetection, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { MachineLink } from '../../../../services/machine-link.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { SanremoLibraryStore } from '../../../../stores/sanremo/sanremo-library.store';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import { MachineLags } from '../machine-lags';
import { MachineWrites } from '../machine-writes';
import { MachineGaggimateSectionComponent } from '../sections/gaggimate-section.component';
import { MachineMeticulousSectionComponent } from '../sections/meticulous-section.component';
import { MachineMove2SectionComponent } from '../sections/move2-section.component';
import { MachineSanremoSectionComponent } from '../sections/sanremo-section.component';
import { MachineXeniaSectionComponent } from '../sections/xenia-section.component';

function method(
  type: PreparationDeviceType,
  customParams: Record<string, unknown>,
): IPreparation {
  const preparation = new Preparation();
  preparation.config.uuid = 'm1';
  preparation.connectedPreparationDevice.type = type;
  preparation.connectedPreparationDevice.customParams = customParams;
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('machine sections', () => {
  let writes: jasmine.SpyObj<MachineWrites>;
  let lags: { open: jasmine.Spy; reset: jasmine.Spy };
  let link: jasmine.SpyObj<MachineLink>;
  let chosen: unknown;
  let navigateForward: jasmine.Spy;

  beforeEach(() => {
    writes = jasmine.createSpyObj<MachineWrites>('MachineWrites', ['param']);
    writes.param.and.resolveTo(true);
    link = jasmine.createSpyObj<MachineLink>('MachineLink', ['profileCount']);
    chosen = undefined;
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: MachineWrites, useValue: writes },
        { provide: MachineLink, useValue: link },
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: NavController, useValue: { navigateForward } },
        {
          provide: SanremoLibraryStore,
          useValue: {
            profiles: () => [
              { group: 'builtin' },
              { group: 'builtin' },
              { group: 'lever' },
            ],
          },
        },
        {
          provide: SanremoProfileStore,
          useValue: { profiles: () => [{}] },
        },
        {
          provide: ModalController,
          useValue: {
            create: () =>
              Promise.resolve({
                present: () => Promise.resolve(),
                onWillDismiss: () =>
                  Promise.resolve({ data: chosen, role: 'choose' }),
              }),
          },
        },
      ],
    });
  });

  function render<T>(
    component: Type<T>,
    preparation: IPreparation,
    fakeLags = false,
  ): { fixture: ComponentFixture<T>; element: HTMLElement } {
    if (fakeLags) {
      const real = TestBed.inject(MachineLags);
      lags = {
        open: spyOn(real, 'open').and.resolveTo(),
        reset: spyOn(real, 'reset').and.resolveTo(),
      };
    }
    const fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput('preparation', preparation);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  describe('Xenia', () => {
    it('stores the API version chosen', () => {
      const { element } = render(
        MachineXeniaSectionComponent,
        method(PreparationDeviceType.XENIA, { apiVersion: 'V2' }),
      );
      const radios =
        element.querySelectorAll<HTMLInputElement>('input[type=radio]');
      expect(radios[1].checked).toBeTrue();

      radios[0].click();

      expect(writes.param.calls.mostRecent().args.slice(1)).toEqual([
        'apiVersion',
        'V1',
      ]);
    });

    it('shows the lag preset and the switch for the logs', () => {
      const { element } = render(
        MachineXeniaSectionComponent,
        method(PreparationDeviceType.XENIA, {
          residualLagTime: 1.5,
          saveLogfilesFromMachine: true,
        }),
      );

      expect(element.querySelector('.m-navrow .m-label')?.textContent).toBe(
        'PREPARATION_MACHINE_PRESET',
      );
      expect(element.querySelector('ion-toggle')?.checked).toBeTrue();
      element
        .querySelector('ion-toggle')
        .dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: false } }),
        );
      expect(writes.param.calls.mostRecent().args.slice(1)).toEqual([
        'saveLogfilesFromMachine',
        false,
      ]);
    });

    it('opens the preset with a stepper', () => {
      const { element } = render(
        MachineXeniaSectionComponent,
        method(PreparationDeviceType.XENIA, {}),
        true,
      );
      element.querySelector<HTMLButtonElement>('.m-navrow').click();

      expect(lags.open.calls.mostRecent().args[2]).toBeTrue();
    });
  });

  describe('GaggiMate', () => {
    it('shows how many shots it imports and stores another count', async () => {
      chosen = 5;
      const { fixture, element } = render(
        MachineGaggimateSectionComponent,
        method(PreparationDeviceType.GAGGIMATE, { latestShotsToImport: 1 }),
      );
      expect(element.querySelector('.m-choice')?.textContent).toBe('1');

      element.querySelector<HTMLButtonElement>('.m-navrow').click();
      await fixture.whenStable();

      expect(writes.param.calls.mostRecent().args.slice(1)).toEqual([
        'latestShotsToImport',
        5,
      ]);
    });

    it('has a switch for each import setting, notes to the machine off', () => {
      const { element } = render(
        MachineGaggimateSectionComponent,
        method(PreparationDeviceType.GAGGIMATE, {
          confirmDuplicateImport: true,
          confirmBeanAdd: true,
        }),
      );
      const toggles = element.querySelectorAll('ion-toggle');

      expect(toggles.length).toBe(4);
      expect([...toggles].map((toggle) => toggle.checked)).toEqual([
        true,
        true,
        false,
        false,
      ]);
      toggles[3].dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
      expect(writes.param.calls.mostRecent().args.slice(1)).toEqual([
        'writeBackNotes',
        true,
      ]);
    });
  });

  describe('Meticulous', () => {
    it('reads how many profiles the machine holds and again on Refresh', async () => {
      link.profileCount.and.resolveTo(40);
      const { fixture, element } = render(
        MachineMeticulousSectionComponent,
        method(PreparationDeviceType.METICULOUS, {}),
      );
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.querySelector('[role=status]')?.textContent).toBe(
        'PREPARATION_MACHINE_PROFILES_OTHER',
      );

      link.profileCount.and.resolveTo(undefined);
      element.querySelector<HTMLButtonElement>('.m-text').click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(link.profileCount.calls.count()).toBe(2);
      expect(element.querySelector('.m-value')?.textContent).toBe(
        'PREPARATION_MACHINE_PROFILES_UNREACHABLE',
      );
    });
  });

  describe('Move 2', () => {
    it('shows its lag as set by the user, to change or to reset', () => {
      const { element } = render(
        MachineMove2SectionComponent,
        method(PreparationDeviceType.MOVE2, { residualLagTime: 0.6 }),
        true,
      );
      const buttons = element.querySelectorAll<HTMLButtonElement>(
        'app-lag-card button',
      );

      expect(element.querySelector('app-lag-card h3')?.textContent).toContain(
        'PREPARATION_MACHINE_LAG_TITLE',
      );
      buttons[0].click();
      buttons[1].click();

      expect(lags.open.calls.mostRecent().args[2]).toBeTrue();
      expect(lags.reset.calls.mostRecent().args[1].seconds).toBe(0.6);
    });
  });

  describe('Sanremo YOU', () => {
    it('leads to its profiles, with how many there are', async () => {
      const { element } = render(
        MachineSanremoSectionComponent,
        method(PreparationDeviceType.SANREMO_YOU, {}),
      );
      const row = element.querySelector<HTMLButtonElement>(
        '#machine-sanremo-profiles',
      );

      expect(row.getAttribute('aria-label')).toBe(
        'PREPARATION_MACHINE_SANREMO_PROFILES_SAID',
      );
      expect(row.querySelector('.m-value')?.textContent).toBe(
        'PREPARATION_MACHINE_SANREMO_PROFILES',
      );
      row.click();
      await new Promise((resolve) => setTimeout(resolve));

      expect(navigateForward).toHaveBeenCalledOnceWith([
        '/home/profile/preparations',
        'm1',
        'sanremo',
        'profiles',
      ]);
    });
  });
});
