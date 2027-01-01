import '../../../../sanremo/__tests__/load-first';

import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../../assets/i18n/en.json';
import { Preparation } from '../../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../../classes/preparationDevice';
import {
  SanremoApiError,
  SanremoScheduler,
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
import { SanremoMachines } from '../../../../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileStore } from '../../../../../stores/sanremo/sanremo-profile.store';
import { FakeModals, textOf } from '../../../../../test-utils/sanremo-testing';
import { SrConfirmSheetComponent } from '../../../../sanremo/sr-confirm-sheet.component';
import { SR_APPLY } from '../../../../sanremo/sr-sheet';
import { SrValueSheetComponent } from '../../../../sanremo/sr-value-sheet.component';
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
  steamBar: 2.02,
  brewing: false,
};

function method(
  customParams: Record<string, unknown>,
  url = 'http://you.test',
): IPreparation {
  const preparation = new Preparation();
  preparation.config.uuid = 'm1';
  preparation.connectedPreparationDevice.type =
    PreparationDeviceType.SANREMO_YOU;
  preparation.connectedPreparationDevice.url = url;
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
  let writes: { param: jasmine.Spy };
  let toast: Record<
    'showInfoToast' | 'showNoteToast' | 'showErrorToast',
    jasmine.Spy
  >;
  let navigateForward: jasmine.Spy;
  let use: jasmine.Spy;
  let release: jasmine.Spy;
  let announce: jasmine.Spy;
  let scheduler: ReturnType<typeof signal<SanremoScheduler | undefined>>;
  let readScheduler: () => Promise<void>;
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
    };
    toast = {
      showInfoToast: jasmine.createSpy('showInfoToast').and.resolveTo(),
      showNoteToast: jasmine.createSpy('showNoteToast').and.resolveTo(),
      showErrorToast: jasmine.createSpy('showErrorToast').and.resolveTo(),
    };
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    release = jasmine.createSpy('release');
    announce = jasmine.createSpy('announce');
    readScheduler = () => Promise.resolve();
    scheduler = signal<SanremoScheduler | undefined>({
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
    use = jasmine.createSpy('use').and.callFake(() =>
      machineThere
        ? {
            detected,
            youmod,
            telemetry,
            scheduler,
            readScheduler: () => readScheduler(),
            device,
            release,
          }
        : undefined,
    );
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: MachineWrites, useValue: writes },
        { provide: UIToast, useValue: toast },
        { provide: ModalController, useValue: modals },
        { provide: NavController, useValue: { navigateForward } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: Announcer, useValue: { announce } },
        { provide: BaristamodeBrewStore, useValue: { entries: () => shots } },
        {
          provide: SanremoLibraryStore,
          useValue: { profiles: () => [{ group: 'builtin' }] },
        },
        { provide: SanremoProfileStore, useValue: { profiles: () => [] } },
        { provide: SanremoMachines, useValue: { use } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(
    customParams: Record<string, unknown> = {},
    url?: string,
  ): Promise<{
    fixture: ComponentFixture<MachineSanremoSectionComponent>;
    element: HTMLElement;
  }> {
    const fixture = TestBed.createComponent(MachineSanremoSectionComponent);
    fixture.componentRef.setInput('preparation', method(customParams, url));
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
    return [
      ...element.querySelectorAll<HTMLButtonElement>('app-open-row button'),
    ].find((row) => textOf(row.querySelector('.name')) === label);
  }

  /** A machine that answers nothing. */
  function away() {
    device.getApiTemperature.and.rejectWith(new SanremoApiError('UNREACHABLE'));
    device.getSteamPressure.and.rejectWith(new SanremoApiError('UNREACHABLE'));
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
      'Set 1.5 · now 2.0 bar · Boiler 133 °C',
    );
    expect(textOf(rowNamed(element, 'Schedule'))).toContain(
      'on · 2 time windows · Mo–Fr 06:45',
    );
    expect(element.querySelector('#machine-sanremo-profiles')).toBeNull();
    expect(element.querySelector('[id^=machine-care-]')).toBeNull();
  });

  it('writes the temperatures for an app language with a region, as Traditional Chinese', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('zh_TW', en);
    translate.use('zh_TW');
    detected.set(true);
    const { element } = await render();

    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain(
      'Set 93.0 · now 93.1 °C',
    );
  });

  it('shows no steam boiler value the machine did not send', async () => {
    telemetry.set({ ...ON, steamCelsius: undefined, steamBar: undefined });
    const { element } = await render();

    const steam = textOf(rowNamed(element, 'Steam pressure'));
    expect(steam).toContain('Set 1.5 bar');
    expect(steam).not.toContain('Boiler');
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

    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => textOf(button) === 'Check again')
      .click();
    await settle(fixture);

    expect(device.deviceConnected).toHaveBeenCalled();
    expect(device.connectToSocket).toHaveBeenCalled();
  });

  it('does not say that YOUmod is missing while the machine does not answer', async () => {
    away();
    telemetry.set(undefined);
    const { element } = await render({ firmware: 'custom' });
    const firmware = textOf(element.querySelector('app-sanremo-firmware'));

    expect(firmware).not.toContain('YOUmod not detected yet');
    expect(firmware).toContain('machine not reachable');
  });

  it('shows the profiles of custom before detection and greys out care with the reason', async () => {
    const { element, fixture } = await render({ firmware: 'custom' });

    expect(element.querySelector('#machine-sanremo-profiles')).not.toBeNull();
    const rows = [...element.querySelectorAll('[id^=machine-care-]')];
    expect(rows.map((row) => row.getAttribute('aria-disabled'))).toEqual([
      'true',
      'true',
      'true',
      'true',
    ]);
    expect(textOf(rows[2])).toContain('waits for YOUmod');

    element.querySelector<HTMLButtonElement>('#machine-care-light').click();
    await settle(fixture);
    expect(modals.created.length).toBe(0);
    expect(device.sendYoumodCommand).not.toHaveBeenCalled();
    expect(toast.showNoteToast).toHaveBeenCalledOnceWith(
      'SANREMO_MACHINE_CARE_NOT_DETECTED',
    );
  });

  it('lets the care that needs the machine wait for it until it has answered', async () => {
    telemetry.set(undefined);
    device.getApiTemperature.and.returnValue(new Promise(() => undefined));
    const { element } = await render({ firmware: 'custom' });
    const care = (id: string) =>
      textOf(element.querySelector(`#machine-care-${id}`));

    expect(care('backflush')).toContain('waiting for the machine');
    expect(care('purge')).toContain('waiting for the machine');
    expect(care('light')).toContain('waits for YOUmod');
  });

  it('reads the machine again once Check again reached it', async () => {
    away();
    const { element, fixture } = await render({ firmware: 'custom' });
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain(
      'machine not reachable',
    );

    device.getApiTemperature.and.resolveTo(93);
    device.getSteamPressure.and.resolveTo(1.5);
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => textOf(button) === 'Check again')
      .click();
    await settle(fixture);
    await settle(fixture);

    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain('Set 93.0');
  });

  it('tells when the machine cannot be asked again', async () => {
    device.deviceConnected.and.rejectWith(new Error('away'));
    const { element, fixture } = await render({ firmware: 'custom' });
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => textOf(button) === 'Check again')
      .click();
    await settle(fixture);

    expect(toast.showErrorToast).toHaveBeenCalledWith(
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
      [...element.querySelectorAll('[id^=machine-care-]')].map((row) =>
        row.id.replace('machine-care-', ''),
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
      '#machine-care-backflush',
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

    element.querySelector<HTMLButtonElement>('#machine-care-purge').click();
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
    element.querySelector<HTMLButtonElement>('#machine-care-light').click();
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
    element.querySelector<HTMLButtonElement>('#machine-care-energy').click();
    await settle(fixture);
    expect(device.sendYoumodCommand).toHaveBeenCalledWith({
      kind: 'eco',
      mode: 'coffeeEco',
    });
    expect(toast.showErrorToast).toHaveBeenCalledWith(
      'PREPARATION_DEVICE.SANREMO_YOU_ERROR.BREWING',
    );
  });

  it('keeps backflush and purge for a machine that is on and not brewing', async () => {
    telemetry.set({ ...ON, status: 2 });
    const { element, fixture } = await custom();
    const purge = element.querySelector<HTMLButtonElement>(
      '#machine-care-purge',
    );

    expect(purge.getAttribute('aria-disabled')).toBe('true');
    expect(textOf(purge)).toContain('only after switching on');
    purge.click();
    await settle(fixture);

    expect(modals.created.length).toBe(0);
    expect(device.sendYoumodCommand).not.toHaveBeenCalled();
    expect(toast.showNoteToast).toHaveBeenCalledWith(
      'SANREMO_MACHINE_CARE_STANDBY',
    );

    telemetry.set({ ...ON, brewing: true });
    fixture.detectChanges();
    expect(textOf(purge)).toContain('not during a shot');
  });

  it('tells the page of alarms and warnings, once each time they change', async () => {
    telemetry.set({ ...ON, alarms: 0x02, warnings: 0x100 });
    const fixture = TestBed.createComponent(MachineSanremoSectionComponent);
    fixture.componentRef.setInput('preparation', method({}));
    const reported: unknown[] = [];
    fixture.componentInstance.reported.subscribe((report) =>
      reported.push(report),
    );
    const faults = () => reported.filter((report) => report !== undefined);
    await settle(fixture);
    expect(faults()).toEqual([{ alarm: true, keys: jasmine.any(Array) }]);

    telemetry.set({ ...ON, alarms: 0x02, warnings: 0x100, coffeeCelsius: 90 });
    await settle(fixture);
    expect(faults().length).toBe(1);

    telemetry.set(ON);
    await settle(fixture);
    expect(reported.at(-1)).toBeUndefined();
  });

  it('greys out temperatures and schedule while the machine does not answer, with nothing old', async () => {
    away();
    telemetry.set(undefined);
    const { element, fixture } = await render();
    const coffee = rowNamed(element, 'Coffee boiler');
    const schedule = rowNamed(element, 'Schedule');

    for (const row of [coffee, schedule]) {
      expect(row.getAttribute('aria-disabled')).toBe('true');
      expect(textOf(row.querySelector('.line'))).toBe('machine not reachable');
    }

    expect(coffee.hasAttribute('aria-haspopup')).toBeFalse();
    coffee.click();
    schedule.click();
    await settle(fixture);
    expect(modals.created.length).toBe(0);
    expect(navigateForward).not.toHaveBeenCalled();
    expect(toast.showNoteToast.calls.allArgs()).toEqual([
      ['SANREMO_MACHINE_AWAY'],
      ['SANREMO_MACHINE_AWAY'],
    ]);
  });

  it('shows what the machine answers when it refuses one value, as a Sanremo YOU does for the coffee boiler', async () => {
    device.getApiTemperature.and.callFake((target) =>
      target === 'group'
        ? Promise.resolve(87)
        : Promise.reject(new SanremoApiError('REJECTED')),
    );
    device.getSteamPressure.and.resolveTo(0.9);
    const { element, fixture } = await render();

    const coffee = rowNamed(element, 'Coffee boiler');
    expect(textOf(coffee.querySelector('.line'))).toBe('not readable');
    // A tap reads it again, so the row is a button that says so.
    expect(coffee.getAttribute('aria-disabled')).toBeNull();
    expect(textOf(coffee.querySelector('.visually-hidden'))).toBe(
      'Coffee boiler, not readable, tap to read again',
    );
    expect(coffee.hasAttribute('aria-haspopup')).toBeFalse();
    expect(rowNamed(element, 'Group').hasAttribute('aria-label')).toBeFalse();
    expect(textOf(rowNamed(element, 'Group'))).toContain('Set 87.0');
    expect(textOf(rowNamed(element, 'Steam pressure'))).toContain(
      'Set 0.9 · now 2.0 bar',
    );
    expect(textOf(rowNamed(element, 'Schedule'))).toContain('on · 2 time');
    expect(textOf(element)).not.toContain('machine not reachable');

    // A tap asks again; only when it is refused again does it say so.
    coffee.click();
    await settle(fixture);
    expect(device.getApiTemperature).toHaveBeenCalledWith('coffeeBoiler');
    expect(
      device.getApiTemperature.calls
        .allArgs()
        .filter(([target]) => target === 'coffeeBoiler').length,
    ).toBe(2);
    expect(modals.created.length).toBe(0);
    expect(toast.showNoteToast).toHaveBeenCalledOnceWith(
      'SANREMO_MACHINE_UNREADABLE',
    );
    expect(announce).not.toHaveBeenCalled();

    rowNamed(element, 'Group').click();
    await settle(fixture);
    const props = modals.propsOf(SanremoTempSheetComponent);
    expect(props.values).toEqual({ group: 87, steam: 0.9 });
    // The sheet holds only the value tapped, not every value read.
    expect((props.rows as { key: string }[]).map((row) => row.key)).toEqual([
      'group',
    ]);

    rowNamed(element, 'Steam pressure').click();
    await settle(fixture);
    const steam = modals.propsOf(SanremoTempSheetComponent);
    expect((steam.rows as { key: string }[]).map((row) => row.key)).toEqual([
      'steam',
    ]);
  });

  /** As a Sanremo YOU answers: group and steam, the coffee boiler refused. */
  function refusesCoffee() {
    device.getApiTemperature.and.callFake((target) =>
      target === 'group'
        ? Promise.resolve(87)
        : Promise.reject(new SanremoApiError('REJECTED')),
    );
    device.getSteamPressure.and.resolveTo(0.9);
  }

  it('reads only the value it could not read once tapped, says it, and opens it', async () => {
    refusesCoffee();
    let schedulerReads = 0;
    readScheduler = () => {
      schedulerReads++;
      return Promise.resolve();
    };
    const { element, fixture } = await render();

    let give: (value: number) => void;
    device.getApiTemperature.and.returnValue(
      new Promise<number>((resolve) => (give = resolve)),
    );
    const coffee = rowNamed(element, 'Coffee boiler');
    coffee.click();
    await settle(fixture);
    // While it is asked, a tap does nothing.
    expect(textOf(coffee.querySelector('.line'))).toBe('Asking the machine …');
    expect(coffee.getAttribute('aria-disabled')).toBe('true');
    coffee.click();
    await settle(fixture);

    give(93);
    await settle(fixture);
    await settle(fixture);

    expect(toast.showInfoToast).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledOnceWith(
      'Coffee boiler read: 93.0\u00a0°C',
    );
    expect(modals.created.length).toBe(1);
    expect(modals.propsOf(SanremoTempSheetComponent).values).toEqual({
      coffee: 93,
      group: 87,
      steam: 0.9,
    });
    // Neither the other values, nor the scheduler, nor the board again.
    expect(device.getApiTemperature).toHaveBeenCalledTimes(3);
    expect(device.getSteamPressure).toHaveBeenCalledTimes(1);
    expect(schedulerReads).toBe(1);
    expect(device.getIdInfo).toHaveBeenCalledTimes(1);
  });

  it('calls the machine away when it does not answer the value asked again', async () => {
    refusesCoffee();
    const { element, fixture } = await render();

    device.getApiTemperature.and.rejectWith(new SanremoApiError('UNREACHABLE'));
    device.getSteamPressure.and.rejectWith(new SanremoApiError('UNREACHABLE'));
    rowNamed(element, 'Coffee boiler').click();
    await settle(fixture);
    await settle(fixture);

    expect(modals.created.length).toBe(0);
    expect(toast.showNoteToast).toHaveBeenCalledOnceWith(
      'SANREMO_MACHINE_AWAY',
    );
    for (const name of ['Coffee boiler', 'Group']) {
      expect(textOf(rowNamed(element, name).querySelector('.line'))).toBe(
        'machine not reachable',
      );
    }
  });

  it('asks the board version once per machine, not with each read again', async () => {
    refusesCoffee();
    const { element, fixture } = await render({ firmware: 'custom' });
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => textOf(button) === 'Check again')
      .click();
    await settle(fixture);
    await settle(fixture);

    expect(device.getSteamPressure).toHaveBeenCalledTimes(2);
    expect(device.getIdInfo).toHaveBeenCalledTimes(1);
  });

  it('asks the board version again when the machine was not reached before', async () => {
    away();
    telemetry.set(undefined);
    const { fixture } = await render();

    device.getApiTemperature.and.resolveTo(93);
    device.getSteamPressure.and.resolveTo(1.5);
    telemetry.set(ON);
    await settle(fixture);
    await settle(fixture);

    expect(device.getIdInfo).toHaveBeenCalledTimes(2);
  });

  it('reads what it could not read when the socket comes up, once', async () => {
    refusesCoffee();
    readScheduler = () => Promise.reject(new SanremoApiError('BAD_ANSWER'));
    scheduler.set(undefined);
    telemetry.set(undefined);
    const { element, fixture } = await render();
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain(
      'not readable',
    );

    device.getApiTemperature.and.resolveTo(93);
    let schedulerReads = 0;
    readScheduler = () => {
      schedulerReads++;
      return Promise.resolve();
    };
    telemetry.set(ON);
    await settle(fixture);
    await settle(fixture);

    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain('Set 93.0');
    expect(schedulerReads).toBe(1);
    expect(device.getSteamPressure).toHaveBeenCalledTimes(2);

    // Further reports read nothing again.
    telemetry.set({ ...ON, coffeeCelsius: 93.4 });
    await settle(fixture);
    expect(device.getSteamPressure).toHaveBeenCalledTimes(2);
  });

  it('reads what it could not read on Check again', async () => {
    refusesCoffee();
    const { element, fixture } = await render({ firmware: 'custom' });
    expect(device.getSteamPressure).toHaveBeenCalledTimes(1);

    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => textOf(button) === 'Check again')
      .click();
    await settle(fixture);
    await settle(fixture);

    expect(device.getSteamPressure).toHaveBeenCalledTimes(2);
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain(
      'not readable',
    );
  });

  it('takes a machine answering every read as no Sanremo as not reached', async () => {
    device.getApiTemperature.and.rejectWith(
      new SanremoApiError('HTTP_STATUS', '404'),
    );
    device.getSteamPressure.and.rejectWith(new SanremoApiError('BAD_ANSWER'));
    const { element } = await render();

    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain(
      'machine not reachable',
    );
  });

  it('says the schedule cannot be read when the machine answers it with nothing usable', async () => {
    readScheduler = () => Promise.reject(new SanremoApiError('BAD_ANSWER'));
    scheduler.set(undefined);
    const { element } = await render();

    const schedule = rowNamed(element, 'Schedule');
    expect(textOf(schedule.querySelector('.line'))).toBe('not readable');
    expect(textOf(rowNamed(element, 'Group'))).toContain('Set 92.0');
  });

  it('greys out what it read once the socket drops, and fills in again when the machine is back', async () => {
    const { element, fixture } = await render();
    const reached: boolean[] = [];
    fixture.componentInstance.reached.subscribe((is) => reached.push(is));
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain('Set 93.0');

    telemetry.set(undefined);
    await settle(fixture);
    const coffee = rowNamed(element, 'Coffee boiler');
    expect(coffee.getAttribute('aria-disabled')).toBe('true');
    expect(textOf(coffee.querySelector('.line'))).toBe('machine not reachable');
    expect(textOf(rowNamed(element, 'Schedule'))).toContain(
      'machine not reachable',
    );
    expect(reached).toEqual([false]);
    expect(announce).not.toHaveBeenCalled();

    telemetry.set(ON);
    await settle(fixture);
    await settle(fixture);
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain('Set 93.0');
    expect(reached).toEqual([false, true]);
    expect(announce).toHaveBeenCalledOnceWith('Machine reachable, values read');
  });

  it('names the machine being away, not YOUmod, as the reason care waits', async () => {
    away();
    telemetry.set(undefined);
    const { element, fixture } = await render({ firmware: 'custom' });

    const light = element.querySelector<HTMLButtonElement>(
      '#machine-care-light',
    );
    expect(textOf(light)).toContain('machine not reachable');
    expect(light.hasAttribute('aria-haspopup')).toBeFalse();
    expect(textOf(element)).not.toContain('Temperatures and schedule work');
    light.click();
    await settle(fixture);
    expect(toast.showNoteToast).toHaveBeenCalledOnceWith(
      'SANREMO_MACHINE_AWAY',
    );
  });

  it('reads the machine again as soon as its socket reports', async () => {
    away();
    telemetry.set(undefined);
    const { element, fixture } = await render();
    expect(device.getSteamPressure).toHaveBeenCalledTimes(1);

    device.getApiTemperature.and.resolveTo(93);
    device.getSteamPressure.and.resolveTo(1.5);
    telemetry.set(ON);
    await settle(fixture);
    await settle(fixture);

    const coffee = rowNamed(element, 'Coffee boiler');
    expect(coffee.getAttribute('aria-disabled')).toBeNull();
    expect(textOf(coffee)).toContain('Set 93.0 · now 93.1 °C');
    expect(textOf(rowNamed(element, 'Schedule'))).toContain('on · 2 time');

    // Further reports read nothing again.
    telemetry.set({ ...ON, coffeeCelsius: 93.4 });
    await settle(fixture);
    expect(device.getSteamPressure).toHaveBeenCalledTimes(2);
  });

  it('connects once an address is given and lets the old machine go for a new one', async () => {
    machineThere = false;
    const { element, fixture } = await render({}, '');
    expect(
      rowNamed(element, 'Coffee boiler').getAttribute('aria-disabled'),
    ).toBe('true');

    machineThere = true;
    fixture.componentRef.setInput('preparation', method({}));
    await settle(fixture);
    await settle(fixture);
    expect(use).toHaveBeenCalledTimes(2);
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain('Set 93.0');

    fixture.componentRef.setInput(
      'preparation',
      method({ firmware: 'custom' }),
    );
    await settle(fixture);
    expect(use).toHaveBeenCalledTimes(2);

    fixture.componentRef.setInput('preparation', method({}, 'http://new.test'));
    await settle(fixture);
    expect(release).toHaveBeenCalledTimes(1);
    expect(use).toHaveBeenCalledTimes(3);
  });

  it('opens the temperatures with a write that reads back and tells the page at once', async () => {
    const { element, fixture } = await render();
    // The sheet is swiped away: it hands nothing back.
    modals.results.push({ role: 'gesture' });
    rowNamed(element, 'Coffee boiler').click();
    await settle(fixture);

    const props = modals.propsOf(SanremoTempSheetComponent);
    expect(props.values).toEqual({ coffee: 93, group: 92, steam: 1.5 });

    const write = props.write as SanremoSetpointWrite;
    device.getApiTemperature.and.resolveTo(94);
    expect(await write('coffee', 94)).toEqual({
      status: 'fulfilled',
      value: 94,
    });
    expect(device.setApiTemperature).toHaveBeenCalledWith('coffeeBoiler', 94);
    fixture.detectChanges();
    expect(textOf(rowNamed(element, 'Coffee boiler'))).toContain('Set 94.0');

    device.getSteamPressure.and.resolveTo(1.2);
    await write('steam', 1.2);
    expect(device.setSteamPressure).toHaveBeenCalledWith(1.2);
    fixture.detectChanges();
    expect(textOf(rowNamed(element, 'Steam pressure'))).toContain(
      'Set 1.2 · now 2.0 bar',
    );

    // Taken, but the machine refuses to read it back: asked again on a tap.
    device.getApiTemperature.and.rejectWith(new SanremoApiError('REJECTED'));
    const refused = await write('group', 93);
    expect(device.setApiTemperature).toHaveBeenCalledWith('group', 93);
    expect(refused.status).toBe('rejected');
    fixture.detectChanges();
    expect(textOf(rowNamed(element, 'Group').querySelector('.line'))).toBe(
      'not readable',
    );

    // A read back that does not get through is handed on as such.
    device.getApiTemperature.and.rejectWith(new SanremoApiError('UNREACHABLE'));
    const failed = await write('coffee', 95);
    expect(
      failed.status === 'rejected' && (failed.reason as SanremoApiError).code,
    ).toBe('UNREACHABLE');
    fixture.detectChanges();
    expect(
      textOf(rowNamed(element, 'Coffee boiler').querySelector('.line')),
    ).toBe('not readable');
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
