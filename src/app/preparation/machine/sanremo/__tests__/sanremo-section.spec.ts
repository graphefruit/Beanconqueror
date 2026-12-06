import '../../../../sanremo/__tests__/load-first';

import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../../../assets/i18n/en.json';
import { Preparation } from '../../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../../classes/preparationDevice';
import {
  SanremoApiError,
  SanremoSchedulerSlot,
} from '../../../../../classes/preparationDevice/sanremo/sanremo-api';
import { YoumodState } from '../../../../../classes/preparationDevice/sanremo/youmod-telemetry';
import { CHOSEN_ROLE } from '../../../../../components/ui/choice-sheet/choice-sheet.component';
import { IPreparation } from '../../../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../../../services/uiToast';
import { BaristamodeBrewStore } from '../../../../../stores/baristamode/baristamode-brew.store';
import { SanremoLibraryStore } from '../../../../../stores/sanremo/sanremo-library.store';
import { SanremoTelemetry } from '../../../../../stores/sanremo/sanremo-machine-rules';
import { SanremoProfileStore } from '../../../../../stores/sanremo/sanremo-profile.store';
import { FakeModals, textOf } from '../../../../../test-utils/sanremo-testing';
import { SanremoMachines } from '../../../../sanremo/sanremo-machines.service';
import { SrConfirmSheetComponent } from '../../../../sanremo/sr-confirm-sheet.component';
import { SR_APPLY } from '../../../../sanremo/sr-sheet';
import { SrValueSheetComponent } from '../../../../sanremo/sr-value-sheet.component';
import { MachineLagSheetComponent } from '../../machine-lag-sheet.component';
import { MachineWrites } from '../../machine-writes';
import { MachineSanremoSectionComponent } from '../../sections/sanremo-section.component';
import {
  SanremoSetpointWrite,
  SanremoTempSheetComponent,
} from '../sanremo-temp-sheet.component';

const WEEKDAYS: SanremoSchedulerSlot = {
  onHour: 6,
  onMinute: 45,
  offHour: 9,
  offMinute: 30,
  days: 31,
  after: 'eco',
};

const ON: SanremoTelemetry = {
  status: 1,
  alarms: 0,
  warnings: 0,
  coffeeCelsius: 93.1,
  steamCelsius: 133,
  brewing: false,
};

function method(customParams: Record<string, unknown>): IPreparation {
  const preparation = new Preparation();
  preparation.config.uuid = 'm1';
  preparation.connectedPreparationDevice.type =
    PreparationDeviceType.SANREMO_YOU;
  preparation.connectedPreparationDevice.customParams = customParams;
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('MachineSanremoSectionComponent', () => {
  let device: jasmine.SpyObj<{
    getIdInfo: () => Promise<unknown>;
    getApiTemperature: (target: string) => Promise<number>;
    getSteamPressure: () => Promise<number>;
    setApiTemperature: (target: string, value: number) => Promise<void>;
    setSteamPressure: (bar: number) => Promise<void>;
    sendYoumodCommand: (command: unknown) => Promise<void>;
    deviceConnected: () => Promise<boolean>;
    isConnected: () => boolean;
    connectToSocket: () => Promise<boolean>;
  }>;
  let detected: ReturnType<typeof signal<boolean>>;
  let youmod: ReturnType<typeof signal<YoumodState>>;
  let telemetry: ReturnType<typeof signal<SanremoTelemetry | undefined>>;
  let machineThere: boolean;
  let modals: FakeModals;
  let writes: { param: jasmine.Spy; resetLag: jasmine.Spy };
  let toast: { showInfoToast: jasmine.Spy };
  let navigateForward: jasmine.Spy;
  let shots: unknown[];

  beforeEach(() => {
    device = jasmine.createSpyObj('SanremoYOUDevice', [
      'getIdInfo',
      'getApiTemperature',
      'getSteamPressure',
      'setApiTemperature',
      'setSteamPressure',
      'sendYoumodCommand',
      'deviceConnected',
      'isConnected',
      'connectToSocket',
    ]);
    device.getIdInfo.and.resolveTo({ fwBoard: '1.41' });
    device.getApiTemperature.and.callFake((target) =>
      Promise.resolve(target === 'group' ? 92 : 93),
    );
    device.getSteamPressure.and.resolveTo(1.5);
    device.sendYoumodCommand.and.resolveTo();
    device.deviceConnected.and.resolveTo(true);
    device.isConnected.and.returnValue(false);
    device.connectToSocket.and.resolveTo(true);
    detected = signal(false);
    youmod = signal<YoumodState>({ detected: false });
    telemetry = signal<SanremoTelemetry | undefined>(ON);
    machineThere = true;
    shots = [];
    modals = new FakeModals();
    writes = {
      param: jasmine.createSpy('param').and.resolveTo(true),
      resetLag: jasmine.createSpy('resetLag').and.resolveTo(),
    };
    toast = {
      showInfoToast: jasmine.createSpy('showInfoToast').and.resolveTo(),
    };
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    const scheduler = signal({
      enabled: true,
      slots: [
        WEEKDAYS,
        { ...WEEKDAYS, days: 96, after: 'off' as const },
        null,
        null,
        null,
        null,
      ],
    });
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: MachineWrites, useValue: writes },
        { provide: UIToast, useValue: toast },
        { provide: ModalController, useValue: modals },
        { provide: NavController, useValue: { navigateForward } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: BaristamodeBrewStore, useValue: { entries: () => shots } },
        {
          provide: SanremoLibraryStore,
          useValue: { profiles: () => [{ group: 'builtin' }] },
        },
        { provide: SanremoProfileStore, useValue: { profiles: () => [] } },
        {
          provide: SanremoMachines,
          useValue: {
            use: () =>
              machineThere
                ? {
                    detected,
                    youmod,
                    telemetry,
                    scheduler,
                    readScheduler: () => Promise.resolve(),
                    device,
                  }
                : undefined,
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(customParams: Record<string, unknown> = {}): Promise<{
    fixture: ComponentFixture<MachineSanremoSectionComponent>;
    element: HTMLElement;
  }> {
    const fixture = TestBed.createComponent(MachineSanremoSectionComponent);
    fixture.componentRef.setInput('preparation', method(customParams));
    fixture.detectChanges();
    await settle(fixture);
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  async function settle(fixture: ComponentFixture<unknown>) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function rowNamed(element: HTMLElement, label: string): HTMLButtonElement {
    return [...element.querySelectorAll<HTMLButtonElement>('.m-navrow')].find(
      (row) => textOf(row.querySelector('.m-label')) === label,
    );
  }

  function custom() {
    detected.set(true);
    youmod.set({ detected: true, groupCelsius: 92.4, eco: 'ready' });
    return render({ firmware: 'custom' });
  }

  it('shows the standard firmware with its board, temperatures and schedule, without profiles and care', async () => {
    detected.set(true);
    const { element } = await render();

    const radios = element.querySelectorAll<HTMLInputElement>(
      'app-sanremo-firmware input',
    );
    expect(radios[0].checked).toBeTrue();
    expect(textOf(element.querySelector('app-sanremo-firmware'))).toContain(
      'Firmware by Sanremo · Board 1.41',
    );
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain(
      'Set 93.0 · now 93.1 °C',
    );
    expect(textOf(rowNamed(element, 'Group'))).toContain('Set 92.0 °C');
    expect(textOf(rowNamed(element, 'Steam pressure'))).toContain(
      'Set 1.5 bar · Boiler 133 °C',
    );
    expect(textOf(rowNamed(element, 'Schedule'))).toContain(
      'on · 2 time windows · Mo–Fr 06:45',
    );
    expect(element.querySelector('#machine-sanremo-profiles')).toBeNull();
    expect(element.querySelector('[data-care]')).toBeNull();
  });

  it('stores the firmware chosen', async () => {
    const { element } = await render();
    element
      .querySelectorAll<HTMLInputElement>('app-sanremo-firmware input')[1]
      .dispatchEvent(new Event('change'));

    expect(writes.param).toHaveBeenCalledWith(
      jasmine.anything(),
      'firmware',
      'custom',
    );
  });

  it('says custom is not detected yet and asks the machine again', async () => {
    const { element, fixture } = await render({ firmware: 'custom' });

    expect(textOf(element)).toContain('YOUmod not detected yet');
    expect(element.querySelector('#machine-sanremo-profiles')).toBeNull();
    expect(element.querySelector('[data-care]')).toBeNull();

    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => textOf(button) === 'Check again')
      .click();
    await settle(fixture);

    expect(device.deviceConnected).toHaveBeenCalled();
    expect(device.connectToSocket).toHaveBeenCalled();
  });

  it('tells when the machine cannot be asked again', async () => {
    device.deviceConnected.and.rejectWith(new Error('away'));
    const { element, fixture } = await render({ firmware: 'custom' });
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => textOf(button) === 'Check again')
      .click();
    await settle(fixture);

    expect(toast.showInfoToast).toHaveBeenCalledWith(
      'PREPARATION_DEVICE.SANREMO_YOU_ERROR.UNREACHABLE',
    );
  });

  it('shows profiles, care and energy once YOUmod is detected, and leads to the profiles', async () => {
    const { element, fixture } = await custom();

    expect(textOf(element)).toContain('YOUmod detected');
    expect(textOf(element)).toContain('Group 92.4 °C · Ready');
    expect(textOf(rowNamed(element, 'Group'))).toContain(
      'Set 92.0 · now 92.4 °C',
    );
    expect(
      [...element.querySelectorAll('[data-care]')].map((row) =>
        row.getAttribute('data-care'),
      ),
    ).toEqual(['backflush', 'purge', 'light', 'energy']);

    element
      .querySelector<HTMLButtonElement>('#machine-sanremo-profiles')
      .click();
    await settle(fixture);
    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/preparations',
      'm1',
      'sanremo',
      'profiles',
    ]);
  });

  it('starts a backflush only after the question', async () => {
    const { element, fixture } = await custom();
    const backflush = element.querySelector<HTMLButtonElement>(
      '[data-care=backflush]',
    );

    backflush.click();
    await settle(fixture);
    expect(modals.created.at(-1).component).toBe(SrConfirmSheetComponent);
    expect(device.sendYoumodCommand).not.toHaveBeenCalled();

    modals.results.push({ role: SR_APPLY });
    backflush.click();
    await settle(fixture);
    expect(device.sendYoumodCommand).toHaveBeenCalledOnceWith({
      kind: 'backflush',
    });
    expect(toast.showInfoToast).toHaveBeenCalledWith(
      'SANREMO_MACHINE_BACKFLUSH_STARTED',
    );
  });

  it('purges for the seconds chosen and keeps them', async () => {
    const { element, fixture } = await custom();
    modals.results.push({ data: 5, role: SR_APPLY });

    element.querySelector<HTMLButtonElement>('[data-care=purge]').click();
    await settle(fixture);

    const props = modals.propsOf(SrValueSheetComponent);
    expect(props.applyLabel).toBe('SANREMO_MACHINE_PURGE_START');
    expect(device.sendYoumodCommand).toHaveBeenCalledOnceWith({
      kind: 'purge',
      seconds: 5,
    });
    expect(writes.param).toHaveBeenCalledWith(
      jasmine.anything(),
      'purgeSeconds',
      5,
    );
  });

  it('sets the deck light and the energy mode, and says what went wrong', async () => {
    const { element, fixture } = await custom();
    modals.results.push({ data: 100, role: CHOSEN_ROLE });
    element.querySelector<HTMLButtonElement>('[data-care=light]').click();
    await settle(fixture);
    expect(device.sendYoumodCommand).toHaveBeenCalledWith({
      kind: 'deckLights',
      percent: 100,
    });
    expect(writes.param).toHaveBeenCalledWith(
      jasmine.anything(),
      'deckLight',
      100,
    );

    device.sendYoumodCommand.and.rejectWith(new SanremoApiError('BREWING'));
    modals.results.push({ data: 'coffeeEco', role: CHOSEN_ROLE });
    element.querySelector<HTMLButtonElement>('[data-care=energy]').click();
    await settle(fixture);
    expect(device.sendYoumodCommand).toHaveBeenCalledWith({
      kind: 'eco',
      mode: 'coffeeEco',
    });
    expect(toast.showInfoToast).toHaveBeenCalledWith(
      'PREPARATION_DEVICE.SANREMO_YOU_ERROR.BREWING',
    );
  });

  it('keeps backflush and purge for a machine that is on and not brewing', async () => {
    telemetry.set({ ...ON, status: 2 });
    const { element, fixture } = await custom();
    const purge = element.querySelector<HTMLButtonElement>('[data-care=purge]');

    expect(purge.getAttribute('aria-disabled')).toBe('true');
    expect(textOf(purge)).toContain('only after switching on');
    purge.click();
    await settle(fixture);

    expect(modals.created.length).toBe(0);
    expect(device.sendYoumodCommand).not.toHaveBeenCalled();
    expect(toast.showInfoToast).toHaveBeenCalledWith(
      'SANREMO_MACHINE_CARE_STANDBY',
    );

    telemetry.set({ ...ON, brewing: true });
    fixture.detectChanges();
    expect(textOf(purge)).toContain('not during a shot');
  });

  it('names alarms and warnings in plain words', async () => {
    telemetry.set({ ...ON, alarms: 0x02, warnings: 0x100 });
    const { element } = await render();
    const report = element.querySelector('.m-state.bare');

    expect(report.getAttribute('role')).toBe('alert');
    expect(textOf(report)).toContain('The machine reports a fault');
    expect(textOf(report)).toContain('Water tank empty');
    expect(textOf(report)).toContain('Low water level in the steam boiler');
  });

  it('shows nothing old when the machine does not answer', async () => {
    device.getApiTemperature.and.rejectWith(new SanremoApiError('UNREACHABLE'));
    const { element } = await render();

    expect(rowNamed(element, 'Coffee boiler')).toBeUndefined();
    expect(rowNamed(element, 'Schedule')).toBeUndefined();
    expect(textOf(element)).toContain(
      'Temperatures, steam pressure and schedule are read once',
    );
  });

  it('has no machine to ask without an address', async () => {
    machineThere = false;
    const { element } = await render();

    expect(rowNamed(element, 'Coffee boiler')).toBeUndefined();
    expect(rowNamed(element, 'Program 1')).toBeDefined();
  });

  it('shows every program as a row that says how its lag gets on', async () => {
    shots = [0.6, 0.7, 0.1, 0.6, 0.2].map((miss, index) => ({
      config: { uuid: `b${index}`, unix_timestamp: 100 + index },
      method_of_preparation: 'm1',
      pressure_profile: 'P1',
      stopped_by_weight: true,
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 36 + miss,
    }));
    const { element, fixture } = await render();

    expect(element.querySelector('app-lag-card')).toBeNull();
    const p1 = rowNamed(element, 'Program 1');
    // The row has no label of its own: a screen reader says what it shows.
    expect(p1.hasAttribute('aria-label')).toBeFalse();
    expect(textOf(p1)).toBe(
      'Program 1Lag 0.90 s · still learning · 2 of last 5 on target',
    );
    expect(textOf(rowNamed(element, 'Manual'))).toContain(
      'no weight-stopped shot in the barista mode yet',
    );

    modals.results.push({ data: 'reset', role: 'done' });
    p1.click();
    await settle(fixture);

    // The sheet keeps what the card of program 1 showed, Reset included.
    const props = modals.propsOf(MachineLagSheetComponent);
    expect(props.stepper).toBeFalse();
    expect(props.misses).toEqual([0.6, 0.7, 0.1, 0.6, 0.2]);
    expect(writes.resetLag.calls.mostRecent().args[1]).toBe(
      'residualLagTimeP1',
    );
  });

  it('opens the temperatures with a write that reads back', async () => {
    const { element, fixture } = await render();
    modals.results.push({
      data: { coffee: 94, group: 92, steam: 1.5 },
      role: SR_APPLY,
    });
    rowNamed(element, 'Coffee boiler').click();
    await settle(fixture);

    const props = modals.propsOf(SanremoTempSheetComponent);
    expect(props.values).toEqual({ coffee: 93, group: 92, steam: 1.5 });
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain('Set 94.0');

    const write = props.write as SanremoSetpointWrite;
    expect(await write('group', 93)).toBe(92);
    expect(device.setApiTemperature).toHaveBeenCalledWith('group', 93);
    await write('steam', 1.2);
    expect(device.setSteamPressure).toHaveBeenCalledWith(1.2);
  });

  it('leads to the schedule page', async () => {
    const { element, fixture } = await render();
    rowNamed(element, 'Schedule').click();
    await settle(fixture);

    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/preparations',
      'm1',
      'machine',
      'schedule',
    ]);
  });
});
