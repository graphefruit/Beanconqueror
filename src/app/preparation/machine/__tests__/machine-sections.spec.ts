import { provideZonelessChangeDetection, signal, Type } from '@angular/core';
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
        element.querySelectorAll<HTMLButtonElement>('button[role=radio]');
      expect(radios[1].getAttribute('aria-checked')).toBe('true');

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
      expect(element.querySelector('app-open-row')).toBeNull();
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
      const row = element.querySelector<HTMLButtonElement>(
        'app-open-row button',
      );
      expect(row.querySelector('.value')?.textContent?.trim()).toBe('1');

      row.click();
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
      element.querySelector<HTMLButtonElement>('.entry button').click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(link.profileCount.calls.count()).toBe(2);
      expect(element.querySelector('.entry .hint')?.textContent).toBe(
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
    fixture.componentInstance.reached.subscribe((is) => {
      // It says as well that it asks.
      if (is !== undefined) {
        reached.push(is);
      }
    });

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

    const refreshed = fixture.componentInstance.refresh();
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

      expect(element.querySelector('.entry .hint')?.textContent).toBe(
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

    const texts = (element: HTMLElement, selector: string) =>
      [...element.querySelectorAll(selector)].map((part) =>
        part.textContent.trim().replace(/\s+/g, ' '),
      );

    it('has one row for new brews of a machine without programs', () => {
      const { element } = stopSection(
        method(PreparationDeviceType.XENIA, {
          brewStopAtWeight: 36,
          residualLagTime: 1.2,
        }),
      );

      // One card only, whose heading need not say that it is for brews.
      expect(texts(element, 'h3')).toEqual(['MACHINE_STOP.TITLE']);
      expect(texts(element, 'app-open-row .name')).toEqual([
        'PREPARATION_MACHINE_STOP_START_SHORT',
        'MACHINE_STOP.TITLE',
      ]);
      expect(texts(element, 'app-open-row .value')[0]).toBe(
        'PREPARATION_MACHINE_STOP_START_LAST',
      );
      expect(texts(element, 'app-open-row .value')[1]).toMatch(
        /^36 g, 1\.20 s$/,
      );
      // No barista mode, no statistics of it.
      expect(element.textContent).not.toContain('STATISTICS');
    });

    it('leaves a Sanremo alone until the phone lets the app reach it, then asks once', () => {
      const getDoses = jasmine.createSpy('getDoses').and.resolveTo(null);
      const use = jasmine
        .createSpy('use')
        .and.returnValue({ device: { getDoses }, telemetry: () => undefined });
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

      expect(texts(element, 'h3, app-open-row .name')).toEqual([
        'MACHINE_STOP.TITLE MACHINE_STOP.TAG_BREW',
        'PREPARATION_MACHINE_STOP_START_SHORT',
        'P1',
        'P2',
        'P3',
        'PREPARATION_MACHINE_PROGRAM_M',
        'PREPARATION_MACHINE_STOP_BARISTA',
        'P1',
        'P2',
        'P3',
        'PREPARATION_MACHINE_PROGRAM_M',
        'NAV_STATISTICS',
      ]);
      // The mode is part of each name that is read, as both cards have the programs.
      const said = (id: string) =>
        element.querySelector(`${id} .visually-hidden`).textContent.trim();
      expect(said('#machine-stop-baristaP1')).toBe(
        'MACHINE_STOP.BARISTA_ROW_SCREEN_READER',
      );
      expect(said('#machine-stop-brewP1')).toBe(
        'MACHINE_STOP.BREW_ROW_OFF_SCREEN_READER',
      );
    });

    it('shows a Xenia whether its lag counts, and stores that alone', () => {
      const { element } = stopSection(
        method(PreparationDeviceType.XENIA, { brewStopAtWeight: 36 }),
      );
      const toggle = element.querySelector('ion-toggle');
      expect(toggle.checked).toBeFalse();

      toggle.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
      expect(writes.param.calls.mostRecent().args.slice(1)).toEqual([
        'brewByWeightActive',
        true,
      ]);
    });

    it('has no such switch for a machine that always counts it', () => {
      const { element } = stopSection(method(PreparationDeviceType.MOVE2, {}));
      expect(element.querySelector('ion-toggle')).toBeNull();
    });

    it('warns in the row when the programmed volume ends the shot first', async () => {
      TestBed.overrideProvider(SanremoMachines, {
        useValue: {
          use: () => ({
            device: { getDoses: () => Promise.resolve({ key1: 30 }) },
            telemetry: () => undefined,
          }),
        },
      });
      const { fixture, element } = stopSection(
        method(PreparationDeviceType.SANREMO_YOU, { stopAtWeightP1: 36 }),
      );
      await fixture.whenStable();
      fixture.detectChanges();

      expect(
        element.querySelector('#machine-stop-baristaP1 .warning').textContent,
      ).toContain('PREPARATION_MACHINE_STOP_VOLUME_SMALL_SHORT');
    });

    it('asks for the volumes again as the machine comes back, and keeps what it said before', async () => {
      const telemetry = signal<object | undefined>(undefined);
      const getDoses = jasmine.createSpy('getDoses').and.resolveTo(null);
      TestBed.overrideProvider(SanremoMachines, {
        useValue: { use: () => ({ device: { getDoses }, telemetry }) },
      });
      const preparation = method(PreparationDeviceType.SANREMO_YOU, {
        stopAtWeightP1: 36,
        brewStopAtWeightP1: 20,
      });
      const first = render(MachineStopSectionComponent, preparation);
      const at = (element: HTMLElement, part: string) =>
        element.querySelector(`#machine-stop-${part}`);
      const settle = async (fixture: ComponentFixture<unknown>) => {
        await fixture.whenStable();
        fixture.detectChanges();
      };
      await settle(first.fixture);
      expect(at(first.element, 'baristaP1 .warning')).toBeNull();
      // The place of a warning that may come, only where one can.
      expect(at(first.element, 'baristaP1 .room')).not.toBeNull();
      expect(at(first.element, 'brewP1 .room')).not.toBeNull();
      expect(at(first.element, 'baristaP2 .room')).toBeNull();

      getDoses.and.resolveTo({ key1: 30 });
      telemetry.set({});
      await settle(first.fixture);
      expect(at(first.element, 'baristaP1 .warning')).not.toBeNull();
      expect(at(first.element, 'baristaP1 .room')).toBeNull();
      // It does not go again once the volume turns out to be enough.
      expect(at(first.element, 'brewP1 .room')).not.toBeNull();

      getDoses.and.resolveTo(null);
      telemetry.set(undefined);
      await settle(first.fixture);
      telemetry.set({});
      await settle(first.fixture);
      expect(at(first.element, 'baristaP1 .warning')).not.toBeNull();

      // The next time the page knows it from the start, and keeps no empty line.
      first.fixture.destroy();
      telemetry.set(undefined);
      const next = render(MachineStopSectionComponent, preparation);
      expect(at(next.element, 'baristaP1 .warning')).not.toBeNull();
      await settle(next.fixture);
      expect(at(next.element, 'brewP1 .room')).toBeNull();
    });

    it('asks the machine at a new address, and forgets the volumes of the old one', async () => {
      const doses: Record<string, object> = {
        'http://a': { key1: 30 },
        'http://b': { key1: 60 },
      };
      let url = 'http://a';
      const release = jasmine.createSpy('release');
      TestBed.overrideProvider(SanremoMachines, {
        useValue: {
          use: () => {
            const answer = doses[url];
            return {
              device: { getDoses: () => Promise.resolve(answer) },
              telemetry: () => undefined,
              release,
            };
          },
        },
      });
      const at = (address: string) => {
        const preparation = method(PreparationDeviceType.SANREMO_YOU, {
          stopAtWeightP1: 36,
        });
        preparation.connectedPreparationDevice.url = address;
        return preparation;
      };
      const { fixture, element } = stopSection(at(url));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(element.querySelector('.warning')).not.toBeNull();

      url = 'http://b';
      fixture.componentRef.setInput('preparation', at(url));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(release).toHaveBeenCalledTimes(1);
      expect(element.querySelector('.warning')).toBeNull();
    });

    it('opens a Sanremo program with the volume the machine is set to', async () => {
      const getDoses = jasmine
        .createSpy('getDoses')
        .and.resolveTo({ key1: 45, key2: 38, key3: 60 });
      TestBed.overrideProvider(SanremoMachines, {
        useValue: {
          use: () => ({ device: { getDoses }, telemetry: () => undefined }),
        },
      });
      const { fixture, element, open } = stopSection(
        method(PreparationDeviceType.SANREMO_YOU, { stopAtWeightP1: 36 }),
      );
      await fixture.whenStable();

      element
        .querySelector<HTMLButtonElement>('#machine-stop-baristaP1')
        .click();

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

      element
        .querySelector<HTMLButtonElement>('#machine-stop-baristaP1')
        .click();

      expect(open.calls.mostRecent().args[2]).toBeUndefined();
    });
  });
});
