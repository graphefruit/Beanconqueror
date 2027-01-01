import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import {
  FoundMachine,
  MachineLink,
} from '../../../../services/machine-link.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  FakeBluetoothAccess,
  fakePlatform,
} from '../../../../test-utils/fake-bluetooth-access';
import { drainMicrotasks } from '../../../../test-utils/fake-clock';
import { DISCOVER_SERVICES } from '../machine-wifi-search.component';
import { MachineWizardComponent } from '../machine-wizard.component';
import { MachineWrites } from '../machine-writes';

function method(type: string): IPreparation {
  const preparation = new Preparation();
  preparation.name = 'Espresso';
  preparation.type = type as PREPARATION_TYPES;
  preparation.config.uuid = 'm1';
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

/** The device the last connection write makes of the one the method had. */
function written(writes: jasmine.SpyObj<MachineWrites>) {
  const [preparation, change] = writes.connection.calls.mostRecent().args;
  return change(
    JSON.parse(
      JSON.stringify(preparation.connectedPreparationDevice),
    ) as IConnectedPreparationDevice,
  );
}

describe('MachineWizardComponent', () => {
  let link: jasmine.SpyObj<MachineLink>;
  let writes: jasmine.SpyObj<MachineWrites>;
  let update: jasmine.Spy;
  let settings: Partial<ISettings>;
  let dismiss: jasmine.Spy;
  let phone: FakeBluetoothAccess;
  let platform: ReturnType<typeof fakePlatform>;
  let openSettings: jasmine.Spy;

  beforeEach(() => {
    link = jasmine.createSpyObj<MachineLink>('MachineLink', [
      'reachable',
      'searchMachines',
    ]);
    writes = jasmine.createSpyObj<MachineWrites>('MachineWrites', [
      'connection',
    ]);
    writes.connection.and.resolveTo(true);
    settings = {
      wake_lock: false,
      bluetooth_scale_stay_connected: false,
      bluetooth_scale_espresso_stop_on_no_weight_change: false,
    };
    update = jasmine
      .createSpy('update')
      .and.callFake((change: (draft: ISettings) => void) => {
        change(settings as ISettings);
        return Promise.resolve(true);
      });
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    phone = new FakeBluetoothAccess();
    platform = fakePlatform('android');
    openSettings = jasmine.createSpy('openSettings').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: MachineLink, useValue: link },
        { provide: CoffeeBluetoothDevicesService, useValue: phone },
        { provide: Platform, useValue: platform },
        {
          provide: LocalNetworkAccess,
          useValue: { openSettings, allowed: () => Promise.resolve(true) },
        },
        { provide: MachineWrites, useValue: writes },
        {
          provide: SettingsStore,
          useValue: { update, settings: () => settings },
        },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: UILog, useValue: { error: () => undefined } },
        { provide: IonModalToken, useValue: { dismiss } },
      ],
    });
  });

  function open(preparation: IPreparation): {
    fixture: ComponentFixture<MachineWizardComponent>;
    element: HTMLElement;
  } {
    const fixture = TestBed.createComponent(MachineWizardComponent);
    fixture.componentRef.setInput('preparation', preparation);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  async function settle(fixture: ComponentFixture<MachineWizardComponent>) {
    await drainMicrotasks();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function buttonNamed(element: HTMLElement, text: string): HTMLButtonElement {
    return [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === text,
    );
  }

  /** The machine at 192.168.1.40 answers; every other address is silent. */
  function sanremoAt(youmod: boolean) {
    return spyOn(window, 'fetch').and.callFake((input) => {
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      if (url.hostname !== '192.168.1.40') {
        return Promise.reject(new Error('silent'));
      }
      const answers: Record<string, unknown> = {
        '/api/runtime': {
          status: 1,
          tempBoilerCoffe: 93,
          pumpPress: 0,
          doses: { keyTea: youmod ? 10924 : 40 },
        },
        '/api/name': { name: 'Küche' },
        '/api/id': { fwBoard: '12.26', fwDisplay: '1.39' },
      };
      return Promise.resolve(Response.json(answers[url.pathname] ?? {}));
    });
  }

  async function until(
    fixture: ComponentFixture<MachineWizardComponent>,
    done: () => boolean,
  ) {
    for (let i = 0; i < 200 && !done(); i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await settle(fixture);
    }
  }

  it('finds a Sanremo YOU in the Wi-Fi, proposes its firmware and stores only at Done', async () => {
    sanremoAt(true);
    const known = method('SANREMO_YOU');
    known.connectedPreparationDevice.url = 'http://192.168.1.40';
    const { fixture, element } = open(known);

    await until(fixture, () => !!element.querySelector('[name=machine-found]'));
    await until(
      fixture,
      () => !element.textContent.includes('SANREMO_MACHINE_STOP_SEARCH'),
    );
    expect(element.textContent).toContain('SANREMO_MACHINE_FOUND_IN_WIFI');
    expect(element.textContent).toContain('Küche');
    const radio = element.querySelector<HTMLInputElement>(
      'input[name=machine-found]',
    );
    expect(radio.checked).toBeTrue();

    buttonNamed(element, 'SANREMO_MACHINE_CONNECT').click();
    await until(fixture, () =>
      element.textContent.includes('SANREMO_MACHINE_DETECTED'),
    );

    const custom = element.querySelector<HTMLInputElement>(
      'app-sanremo-firmware input[value=custom]',
    );
    expect(custom.checked).toBeTrue();
    expect(writes.connection.calls.count()).toBe(0);

    buttonNamed(element, 'PREPARATION_MACHINE_DONE').click();
    await settle(fixture);

    const stored = written(writes);
    expect(stored.type).toBe(PreparationDeviceType.SANREMO_YOU);
    expect(stored.url).toBe('http://192.168.1.40');
    expect(stored.customParams).toEqual(
      jasmine.objectContaining({ firmware: 'custom' }),
    );
    expect(dismiss).toHaveBeenCalledWith(undefined, 'done');
  });

  it('asks for the address by hand when no Sanremo YOU answers, and keeps the standard firmware', async () => {
    sanremoAt(false);
    link.reachable.and.resolveTo('ok');
    const { fixture, element } = open(method('SANREMO_YOU'));
    expect(element.querySelector('.counter')?.textContent).toBe(
      'PREPARATION_MACHINE_WIZARD_STEP',
    );
    await until(fixture, () =>
      element.textContent.includes('SANREMO_MACHINE_NOTHING_TITLE'),
    );
    expect(element.querySelector('app-machine-problem')).not.toBeNull();

    const input = element.querySelector<HTMLInputElement>(
      'app-machine-address input',
    );
    input.value = '192.168.1.40';
    input.dispatchEvent(new Event('input'));
    buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
    await until(fixture, () =>
      element.textContent.includes('SANREMO_MACHINE_FIRMWARE_LATER'),
    );

    expect(
      element.querySelector<HTMLInputElement>(
        'app-sanremo-firmware input[value=standard]',
      ).checked,
    ).toBeTrue();
    expect(element.textContent).not.toContain('SANREMO_MACHINE_DETECTED');
    const toggles = element.querySelectorAll('ion-toggle');
    expect(toggles.length).toBe(3);
    expect([...toggles].map((toggle) => toggle.checked)).toEqual([
      false,
      false,
      false,
    ]);
    toggles[0].dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );

    buttonNamed(element, 'PREPARATION_MACHINE_DONE').click();
    await settle(fixture);

    const stored = written(writes);
    expect(stored.url).toBe('http://192.168.1.40');
    expect(stored.customParams).toEqual(
      jasmine.objectContaining({ firmware: 'standard' }),
    );
    expect(settings).toEqual({
      wake_lock: true,
      bluetooth_scale_stay_connected: false,
      bluetooth_scale_espresso_stop_on_no_weight_change: false,
    });
  });

  it('finds a Meticulous in the Wi-Fi and stores its address only at Done', async () => {
    spyOn(window, 'fetch').and.callFake((input) => {
      const url = input instanceof Request ? input.url : input.toString();
      return url === 'http://192.168.1.40/api/v1/machine'
        ? Promise.resolve(
            Response.json({ name: 'MeticulousFierceFox', serial: '1234' }),
          )
        : Promise.reject(new Error('silent'));
    });
    const known = method('METICULOUS');
    known.connectedPreparationDevice.url = 'http://192.168.1.7';
    const { fixture, element } = open(known);
    await until(
      fixture,
      () => !!element.querySelector('[name=machine-found]:checked'),
    );
    const row = element.querySelector('.m-row.radio');
    expect(row?.querySelector('.m-plain')?.textContent).toBe(
      'MeticulousFierceFox',
    );
    expect(row?.querySelector('.m-value')?.textContent).toBe('192.168.1.40');

    buttonNamed(element, 'SANREMO_MACHINE_CONNECT').click();
    await settle(fixture);
    expect(element.querySelector('app-sanremo-firmware')).toBeNull();
    expect(writes.connection.calls.count()).toBe(0);
    buttonNamed(element, 'PREPARATION_MACHINE_DONE').click();
    await settle(fixture);

    const stored = written(writes);
    expect(stored.type).toBe(PreparationDeviceType.METICULOUS);
    expect(stored.url).toBe('http://192.168.1.40');
  });

  it('finds a Xenia by probing only announced addresses, and stores its address on Done', async () => {
    const fetched = spyOn(window, 'fetch').and.callFake((input) => {
      const url = input instanceof Request ? input.url : input.toString();
      return Promise.resolve(
        Response.json(
          url === 'http://192.168.1.40/api/v2/status' ? { MA_STATUS: 0 } : {},
        ),
      );
    });
    let finishSearch: () => void = () => undefined;
    const discover = jasmine
      .createSpy('discover')
      .and.callFake((_type: string, onFound: (ip: string) => void) => {
        onFound('192.168.1.7');
        onFound('192.168.1.40');
        return new Promise<void>((resolve) => (finishSearch = resolve));
      });
    TestBed.overrideProvider(DISCOVER_SERVICES, { useValue: discover });
    const { fixture, element } = open(method('XENIA'));
    await until(
      fixture,
      () => !!element.querySelector('[name=machine-found]:checked'),
    );

    // Found while the search is still running, with no address count to show.
    expect(element.textContent).toContain('SANREMO_MACHINE_STOP_SEARCH');
    expect(element.querySelector('[role=progressbar]')).toBeNull();
    expect(discover.calls.mostRecent().args[0]).toBe('_http._tcp');
    expect(fetched).toHaveBeenCalledTimes(2);
    const rows = element.querySelectorAll('.m-row.radio');
    expect(rows.length).toBe(1);
    expect(rows[0].querySelector('.m-plain')?.textContent).toBe(
      'PREPARATION_DEVICE.TYPE.XENIA',
    );
    expect(rows[0].querySelector('.m-value')?.textContent).toBe('192.168.1.40');
    finishSearch();
    await until(
      fixture,
      () => !element.textContent.includes('SANREMO_MACHINE_STOP_SEARCH'),
    );

    buttonNamed(element, 'SANREMO_MACHINE_CONNECT').click();
    await settle(fixture);
    buttonNamed(element, 'PREPARATION_MACHINE_DONE').click();
    await settle(fixture);

    const stored = written(writes);
    expect(stored.type).toBe(PreparationDeviceType.XENIA);
    expect(stored.url).toBe('http://192.168.1.40');
  });

  it('asks all addresses for a Xenia where no announcement comes through', async () => {
    spyOn(window, 'fetch').and.callFake((input) => {
      const url = input instanceof Request ? input.url : input.toString();
      return url === 'http://192.168.1.40/api/v2/status'
        ? Promise.resolve(Response.json({ MA_STATUS: 0 }))
        : Promise.reject(new Error('silent'));
    });
    let end: () => void = () => undefined;
    TestBed.overrideProvider(DISCOVER_SERVICES, {
      useValue: () => new Promise<void>((resolve) => (end = resolve)),
    });
    const known = method('XENIA');
    known.connectedPreparationDevice.url = 'http://192.168.1.7';
    const { fixture, element } = open(known);
    await settle(fixture);
    expect(element.querySelector('[role=progressbar]')).toBeNull();

    end();
    await until(
      fixture,
      () => !!element.querySelector('[name=machine-found]:checked'),
    );
    expect(element.querySelector('.m-row.radio .m-value')?.textContent).toBe(
      '192.168.1.40',
    );
  });

  /** The rows of a list that go on when pressed, named by the list. */
  function rowsOf(element: HTMLElement, list: string): HTMLButtonElement[] {
    return [
      ...element.querySelectorAll<HTMLButtonElement>(
        `ul[aria-label=${list}] > li > button`,
      ),
    ];
  }

  function machineRow(
    element: HTMLElement,
    type: PreparationDeviceType,
  ): HTMLButtonElement {
    return rowsOf(element, 'PREPARATION_MACHINE_ROLE').find((row) =>
      row.textContent.includes(`PREPARATION_DEVICE.TYPE.${type}`),
    );
  }

  it('lists the machines as buttons, so arrow keys only move the focus and a press goes on', async () => {
    const { fixture, element } = open(method('PORTAFILTER'));
    expect(element.querySelector('[role=radiogroup], [role=radio]')).toBeNull();
    expect(element.querySelector('input[type=radio]')).toBeNull();
    const rows = rowsOf(element, 'PREPARATION_MACHINE_ROLE');
    expect(rows.length).toBeGreaterThanOrEqual(4);
    // The name says that the row goes on.
    expect(rows[0].textContent).toContain('PREPARATION_MACHINE_NEXT_STEP');
    expect(rows.some((row) => row.hasAttribute('aria-current'))).toBeFalse();

    rows[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    await settle(fixture);
    expect(rowsOf(element, 'PREPARATION_MACHINE_ROLE').length).toBe(
      rows.length,
    );

    machineRow(element, PreparationDeviceType.XENIA).click();
    await until(
      fixture,
      () => element.querySelector('app-machine-address') !== null,
    );
    expect(element.querySelector('app-machine-address')).not.toBeNull();

    // Back again, the chosen machine is marked as the current one.
    element.querySelector<HTMLElement>('ion-buttons ion-button').click();
    await settle(fixture);
    const current = rowsOf(element, 'PREPARATION_MACHINE_ROLE').filter((row) =>
      row.hasAttribute('aria-current'),
    );
    expect(current).toEqual([machineRow(element, PreparationDeviceType.XENIA)]);
    expect(current[0].getAttribute('aria-current')).toBe('true');
  });

  it('lets the user choose the machine and finds a Move 2 over Bluetooth', async () => {
    link.searchMachines.and.returnValue(
      of<FoundMachine>({ id: 'AA', name: 'MOVE2' }),
    );
    const { fixture, element } = open(method('PORTAFILTER'));
    machineRow(element, PreparationDeviceType.MOVE2).click();
    await settle(fixture);

    const [found] = rowsOf(element, 'PREPARATION_MACHINE_FOUND_GROUP');
    expect(found.textContent).toContain('MOVE2');
    expect(found.textContent).toContain('PREPARATION_MACHINE_NEXT_STEP');
    found.click();
    await settle(fixture);
    buttonNamed(element, 'PREPARATION_MACHINE_DONE').click();
    await settle(fixture);

    const stored = written(writes);
    expect(stored.type).toBe(PreparationDeviceType.MOVE2);
    expect(stored.bluetoothId).toBe('AA');
    expect(stored.bluetoothName).toBe('MOVE2');
  });

  describe('where the search cannot run', () => {
    /** Title, sentence and buttons of the card. */
    async function told(
      fixture: ComponentFixture<MachineWizardComponent>,
    ): Promise<string[]> {
      await drainMicrotasks();
      await settle(fixture);
      const card = (fixture.nativeElement as HTMLElement).querySelector(
        'app-machine-problem',
      );
      return [...(card?.querySelectorAll('h3, p, button') ?? [])].map((each) =>
        each.textContent.trim(),
      );
    }

    const press = (element: HTMLElement, text: string) =>
      buttonNamed(element, text).click();
    const NO_ACCESS = [
      'PREPARATION_MACHINE_ERROR_PERMISSION_TITLE',
      'PREPARATION_MACHINE_ERROR_PERMISSION_TEXT',
    ];

    beforeEach(() =>
      link.searchMachines.and.returnValue(new Subject<FoundMachine>()),
    );

    it('says on Android that Bluetooth is off and searches again', async () => {
      phone.on = false;
      const { fixture, element } = open(method('MOVE2'));
      expect(await told(fixture)).toEqual([
        'SCALE_SEARCH.BLUETOOTH_OFF',
        'BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON',
        'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN',
      ]);

      phone.on = true;
      press(element, 'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN');
      expect(await told(fixture)).toEqual([]);
      expect(link.searchMachines.calls.count()).toBe(1);
    });

    it('says on an iPhone the one sentence for off and not allowed, with the settings beside it', async () => {
      Object.assign(platform, fakePlatform('ios'));
      phone.on = false;
      const { fixture, element } = open(method('MOVE2'));
      expect(await told(fixture)).toEqual([
        'SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED',
        'BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON_OR_ALLOW',
        'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN',
        'SCAN_OPEN_SETTINGS',
      ]);

      // They do not open: then the button is of no use.
      openSettings.and.resolveTo(false);
      press(element, 'SCAN_OPEN_SETTINGS');
      expect(await told(fixture)).toEqual([
        'SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED',
        'BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON_OR_ALLOW',
        'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN',
      ]);
    });

    it('leads into the settings after a refusal for good, and searches once on the way back', async () => {
      phone.nearby = false;
      phone.answer = () => (phone.askable = false);
      const { fixture, element } = open(method('MOVE2'));
      expect(await told(fixture)).toEqual([...NO_ACCESS, 'SCAN_OPEN_SETTINGS']);
      expect(phone.asked).toEqual(['nearby']);

      // On Android both the settings and the app tell of the return.
      openSettings.and.callFake(() => {
        phone.nearby = true;
        platform.resume.next();
        return Promise.resolve(true);
      });
      press(element, 'SCAN_OPEN_SETTINGS');
      expect(await told(fixture)).toEqual([]);

      expect(openSettings).toHaveBeenCalledTimes(1);
      expect(link.searchMachines.calls.count()).toBe(1);
      expect(phone.asked).toEqual(['nearby']);
    });

    it('asks nothing by itself when the user comes back without having allowed it', async () => {
      phone.nearby = false;
      const { fixture, element } = open(method('MOVE2'));
      expect(await told(fixture)).toEqual([
        ...NO_ACCESS,
        'PREPARATION_MACHINE_ALLOW_ACCESS',
      ]);

      phone.askable = false;
      platform.resume.next();
      expect(await told(fixture)).toEqual([...NO_ACCESS, 'SCAN_OPEN_SETTINGS']);
      expect(phone.asked).toEqual(['nearby']);
      expect(link.searchMachines.calls.count()).toBe(0);

      // Asked for with a press only.
      phone.askable = true;
      platform.resume.next();
      await told(fixture);
      phone.answer = () => (phone.nearby = true);
      press(element, 'PREPARATION_MACHINE_ALLOW_ACCESS');
      expect(await told(fixture)).toEqual([]);
      expect(phone.asked).toEqual(['nearby', 'nearby']);
      expect(link.searchMachines.calls.count()).toBe(1);
    });
  });

  it('starts no search once the wizard is closed during the permission check', async () => {
    let allow: (allowed: boolean) => void = () => undefined;
    phone.hasLocationPermission = () =>
      new Promise((resolve) => (allow = resolve));
    link.searchMachines.and.returnValue(new Subject<FoundMachine>());
    const { fixture } = open(method('MOVE2'));

    fixture.destroy();
    allow(true);
    await drainMicrotasks();

    expect(link.searchMachines.calls.count()).toBe(0);
  });

  it('says that nothing was found when the search ends empty', async () => {
    const search = new Subject<FoundMachine>();
    link.searchMachines.and.returnValue(search);
    const { fixture, element } = open(method('MOVE2'));
    await settle(fixture);
    expect(element.querySelector('[role=status]')).not.toBeNull();

    search.complete();
    await settle(fixture);

    expect(element.querySelector('app-machine-problem h3')?.textContent).toBe(
      'PREPARATION_MACHINE_ERROR_NOTHING_TITLE',
    );
  });

  it('asks nothing for a machine that only imports', async () => {
    link.reachable.and.resolveTo('ok');
    const { fixture, element } = open(method('GAGGIMATE'));
    buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
    await settle(fixture);
    expect(element.querySelector('app-machine-problem')).not.toBeNull();

    const input = element.querySelector('input');
    input.value = 'gaggimate.local';
    input.dispatchEvent(new Event('input'));
    buttonNamed(element, 'PREPARATION_MACHINE_CHECK').click();
    await settle(fixture);
    expect(element.querySelector('ion-toggle')).toBeNull();

    buttonNamed(element, 'PREPARATION_MACHINE_DONE').click();
    await settle(fixture);
    expect(update).not.toHaveBeenCalled();
  });

  it('goes back a step and closes without storing', async () => {
    const { fixture, element } = open(method('PORTAFILTER'));
    machineRow(element, PreparationDeviceType.XENIA).click();
    await until(
      fixture,
      () => element.querySelector('app-machine-address') !== null,
    );
    expect(element.querySelector('app-machine-address')).not.toBeNull();

    element.querySelector<HTMLElement>('ion-buttons ion-button').click();
    await settle(fixture);
    expect(machineRow(element, PreparationDeviceType.XENIA)).toBeDefined();

    element.querySelector<HTMLElement>('ion-buttons ion-button').click();
    expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
    expect(writes.connection.calls.count()).toBe(0);
  });

  it('opens over everything and tells whether a machine was connected', async () => {
    const present = jasmine.createSpy('present').and.resolveTo();
    const create = jasmine.createSpy('create').and.resolveTo({
      present,
      onWillDismiss: () => Promise.resolve({ role: 'done' }),
    });

    const connected = await MachineWizardComponent.open(
      { create } as unknown as ModalController,
      method('XENIA'),
    );

    expect(connected).toBeTrue();
    expect(create.calls.mostRecent().args[0].component).toBe(
      MachineWizardComponent,
    );
  });
});
