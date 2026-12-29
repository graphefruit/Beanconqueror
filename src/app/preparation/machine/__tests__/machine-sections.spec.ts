import { provideZonelessChangeDetection, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { MachineLink } from '../../../../services/machine-link.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { BaristamodeBrewStore } from '../../../../stores/baristamode/baristamode-brew.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { MachineStops } from '../machine-stops';
import { MachineWrites } from '../machine-writes';
import { MachineGaggimateSectionComponent } from '../sections/gaggimate-section.component';
import { MachineMeticulousSectionComponent } from '../sections/meticulous-section.component';
import { MachineStopSectionComponent } from '../sections/stop-section.component';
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
  let link: jasmine.SpyObj<MachineLink>;
  let chosen: unknown;

  beforeEach(() => {
    writes = jasmine.createSpyObj<MachineWrites>('MachineWrites', ['param']);
    writes.param.and.resolveTo(true);
    link = jasmine.createSpyObj<MachineLink>('MachineLink', ['profileCount']);
    chosen = undefined;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: MachineWrites, useValue: writes },
        { provide: MachineLink, useValue: link },
        { provide: BaristamodeBrewStore, useValue: { entries: () => [] } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: SanremoMachines, useValue: { use: () => undefined } },
        { provide: NavController, useValue: {} },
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
  ): { fixture: ComponentFixture<T>; element: HTMLElement } {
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

    it('shows the switch for the logs', () => {
      const { element } = render(
        MachineXeniaSectionComponent,
        method(PreparationDeviceType.XENIA, { saveLogfilesFromMachine: true }),
      );

      // "Stop at weight" has its own section on the page.
      expect(element.querySelector('.m-navrow')).toBeNull();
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

  it('takes no late answer of a Meticulous for a new address or a page left', async () => {
    const answers: ((count: number | undefined) => void)[] = [];
    link.profileCount.and.callFake(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const preparation = method(PreparationDeviceType.METICULOUS, {});
    const { fixture } = render(MachineMeticulousSectionComponent, preparation);
    const reached: boolean[] = [];
    fixture.componentInstance.reached.subscribe((is) => reached.push(is));

    fixture.componentRef.setInput('preparation', {
      ...preparation,
      connectedPreparationDevice: {
        ...preparation.connectedPreparationDevice,
        url: 'http://10.0.0.57',
      },
    });
    fixture.detectChanges();
    answers[1](40);
    answers[0](undefined);
    await fixture.whenStable();
    expect(reached).toEqual([true]);

    const refreshed = fixture.componentInstance['refresh']();
    fixture.destroy();
    answers[2](undefined);
    await expectAsync(refreshed).toBeResolved();
    expect(reached).toEqual([true]);
  });

  describe('Meticulous in an app language with a region', () => {
    it('shows when it read the profiles, as in Traditional Chinese', async () => {
      TestBed.inject(TranslateService).use('zh_TW');
      link.profileCount.and.resolveTo(40);
      const { fixture, element } = render(
        MachineMeticulousSectionComponent,
        method(PreparationDeviceType.METICULOUS, {}),
      );
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.querySelector('.m-value')?.textContent).toBe(
        'PREPARATION_MACHINE_PROFILES_AT',
      );
    });
  });

  describe('Stop at weight', () => {
    function stopSection(preparation: IPreparation) {
      const real = TestBed.inject(MachineStops);
      const open = spyOn(real, 'open').and.resolveTo();
      const { fixture, element } = render(
        MachineStopSectionComponent,
        preparation,
      );
      return { fixture, element, open };
    }

    it('has one row for new brews of a machine without programs', () => {
      const { element } = stopSection(
        method(PreparationDeviceType.XENIA, {
          brewStopAtWeight: 36,
          residualLagTime: 1.2,
        }),
      );

      // One part only: no heading of it, the start says it is for new brews.
      expect(element.querySelectorAll('h3').length).toBe(0);
      expect(
        [...element.querySelectorAll('.m-label')].map((label) =>
          label.textContent.trim(),
        ),
      ).toEqual([
        'PREPARATION_MACHINE_STOP_START',
        'PREPARATION_MACHINE_STOP_WEIGHT',
      ]);
      const values = [...element.querySelectorAll('.m-value')].map(
        (value) => value.textContent,
      );
      expect(values).toEqual([
        'PREPARATION_MACHINE_STOP_START_LAST',
        '36.0\u00a0g · PREPARATION_MACHINE_LAG_SHORT',
      ]);
      // No barista mode, no statistics of it.
      expect(element.textContent).not.toContain('STATISTICS');
    });

    it('leaves a Sanremo alone until the phone lets the app reach it, then asks once', () => {
      const getDoses = jasmine.createSpy('getDoses').and.resolveTo(null);
      const use = jasmine
        .createSpy('use')
        .and.returnValue({ device: { getDoses } });
      TestBed.overrideProvider(SanremoMachines, { useValue: { use } });
      const fixture = TestBed.createComponent(MachineStopSectionComponent);
      fixture.componentRef.setInput(
        'preparation',
        method(PreparationDeviceType.SANREMO_YOU, {}),
      );
      fixture.componentRef.setInput('reachable', false);
      fixture.detectChanges();
      expect(use).not.toHaveBeenCalled();

      for (const reachable of [true, false, true]) {
        fixture.componentRef.setInput('reachable', reachable);
        fixture.detectChanges();
      }
      expect(use).toHaveBeenCalledTimes(1);
      expect(getDoses).toHaveBeenCalledTimes(1);
    });

    it('parts the barista mode and new brews of a Sanremo, its statistics under the barista mode', () => {
      TestBed.overrideProvider(SanremoMachines, {
        useValue: { use: () => undefined },
      });
      const { element } = stopSection(
        method(PreparationDeviceType.SANREMO_YOU, { stopAtWeightP1: 36 }),
      );

      const order = [...element.querySelectorAll('h3, .m-navrow .m-label')].map(
        (node) => node.textContent.trim().replace(/\s+/g, ' '),
      );
      expect(order.slice(0, 7)).toEqual([
        'PREPARATION_MACHINE_STOP_BARISTA',
        'PREPARATION_MACHINE_PROGRAM_P1 , PREPARATION_MACHINE_STOP_BARISTA',
        'PREPARATION_MACHINE_PROGRAM_P2 , PREPARATION_MACHINE_STOP_BARISTA',
        'PREPARATION_MACHINE_PROGRAM_P3 , PREPARATION_MACHINE_STOP_BARISTA',
        'PREPARATION_MACHINE_PROGRAM_M , PREPARATION_MACHINE_STOP_BARISTA',
        'NAV_STATISTICS , PREPARATION_MACHINE_STOP_BARISTA',
        'PREPARATION_MACHINE_STOP_BREW',
      ]);
      // The mode is part of each row's name, as both parts have the programs.
      expect(order[7]).toBe('PREPARATION_MACHINE_STOP_START_SHORT');
      expect(order[8]).toBe(
        'PREPARATION_MACHINE_PROGRAM_P1 , PREPARATION_MACHINE_STOP_BREW',
      );
      expect(element.querySelector('.m-label .visually-hidden')).not.toBeNull();
    });

    it('warns in the row when the programmed volume ends the shot first', async () => {
      TestBed.overrideProvider(SanremoMachines, {
        useValue: {
          use: () => ({
            device: { getDoses: () => Promise.resolve({ key1: 30 }) },
          }),
        },
      });
      const { fixture, element } = stopSection(
        method(PreparationDeviceType.SANREMO_YOU, { stopAtWeightP1: 36 }),
      );
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.querySelector('.m-navrow .m-warn').textContent).toContain(
        'PREPARATION_MACHINE_STOP_VOLUME_SMALL_SHORT',
      );
    });

    it('opens a Sanremo program with the volume the machine is set to', async () => {
      const getDoses = jasmine
        .createSpy('getDoses')
        .and.resolveTo({ key1: 45, key2: 38, key3: 60 });
      TestBed.overrideProvider(SanremoMachines, {
        useValue: { use: () => ({ device: { getDoses } }) },
      });
      const { fixture, element, open } = stopSection(
        method(PreparationDeviceType.SANREMO_YOU, { stopAtWeightP1: 36 }),
      );
      await fixture.whenStable();

      element.querySelector<HTMLButtonElement>('.m-navrow').click();

      expect(getDoses).toHaveBeenCalledTimes(1);
      expect(open.calls.mostRecent().args[1].entry.program).toBe('P1');
      expect(open.calls.mostRecent().args[2]).toBe(45);
    });

    it('opens without a volume when the machine does not answer', () => {
      TestBed.overrideProvider(SanremoMachines, {
        useValue: { use: () => undefined },
      });
      const { element, open } = stopSection(
        method(PreparationDeviceType.SANREMO_YOU, {}),
      );

      element.querySelector<HTMLButtonElement>('.m-navrow').click();

      expect(open.calls.mostRecent().args[2]).toBeUndefined();
    });
  });
});
