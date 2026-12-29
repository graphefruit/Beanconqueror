import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Capacitor } from '@capacitor/core';
import { provideTranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceBrew } from '../../../../classes/brew/preparationDeviceBrew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import {
  Move2Device,
  Move2Params,
} from '../../../../classes/preparationDevice/move2/move2Device';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../../../stores/brews/brew-prefill.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { FakeBle } from '../../../../test-utils/fake-ble';
import {
  advance,
  flushTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/** Within this time the driver tries at least once more. */
const NEXT_TRY_MS = 15_000;
/** Within this time the driver has reported that the machine does not answer. */
const NO_ANSWER_MS = 35_000;
/** The driver remembers a machine it has seen, so each test has its own. */
let machines = 0;

/**
 * A Move 2 that is switched off or carried out of reach leaves the brew form
 * as it is: its group says so and offers to connect again. The machine has its
 * own driver here, so the form is only told what that really reports.
 */
describe('BrewBrewingPreparationDeviceComponent - Move 2 out of reach', () => {
  let fixture: ComponentFixture<BrewBrewingPreparationDeviceComponent>;
  let component: BrewBrewingPreparationDeviceComponent;
  let ble: FakeBle;
  /** The search before a first try; without one it ends at once. */
  let search: Promise<boolean> | undefined;
  let params: Move2Params;
  let preparation: Preparation;
  let alert: Record<string, jasmine.Spy>;
  let showInfoToast: jasmine.Spy;
  let announce: jasmine.Spy;

  function method(uuid: string, type: PreparationDeviceType): Preparation {
    return {
      config: { uuid },
      connectedPreparationDevice: {
        type,
        bluetoothId: `machine-${machines}`,
        customParams: {},
      },
    } as unknown as Preparation;
  }

  beforeEach(async () => {
    machines++;
    alert = jasmine.createSpyObj('UIAlert', {
      showLoadingSpinner: Promise.resolve(),
      hideLoadingSpinner: Promise.resolve(),
      showMessage: Promise.resolve(),
    });
    showInfoToast = jasmine.createSpy('showInfoToast');
    announce = jasmine.createSpy('announce');
    ble = new FakeBle();
    ble.install();
    search = undefined;
    spyOn(Capacitor, 'getPlatform').and.returnValue('android');
    spyOn(CoffeeBluetoothDevicesService, 'getInstance').and.returnValue({
      findDeviceWithDirectId: () => search ?? Promise.resolve(ble.inReach),
    } as unknown as CoffeeBluetoothDevicesService);
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    await TestBed.configureTestingModule({
      imports: [BrewBrewingPreparationDeviceComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        stub(UIAlert, alert),
        stub(UILog, jasmine.createSpyObj('UILog', ['error'])),
        stub(UIPreparationHelper, {
          getConnectedDevice: (_preparation: Preparation) =>
            _preparation.connectedPreparationDevice.type ===
            PreparationDeviceType.MOVE2
              ? new Move2Device(undefined, _preparation)
              : null,
        }),
        stub(UIBrewStorage, { getAllEntries: () => [] }),
        stub(BrewPrefillStore, { index: () => prefillIndex([]) }),
        stub(BrewUsageStore, { storedBrewsOf: () => [] }),
        stub(UISettingsStorage, { getSettings: () => ({}) }),
        stub(UIToast, { showInfoToast }),
        stub(Announcer, { announce }),
        ...[
          UIHelper,
          UIBeanStorage,
          UIPreparationStorage,
          ModalController,
          UIBrewHelper,
        ].map((token) => stub(token)),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BrewBrewingPreparationDeviceComponent);
    component = fixture.componentInstance;
    preparation = method('espresso', PreparationDeviceType.MOVE2);
    const deviceBrew = new PreparationDeviceBrew();
    deviceBrew.type = PreparationDeviceType.MOVE2;
    params = Object.assign(new Move2Params(), { stopAtWeight: 36.5 });
    deviceBrew.params = params;
    component.data = {
      getPreparation: () => preparation,
      preparationDeviceBrew: deviceBrew,
    } as unknown as Brew;
    await fixture.whenStable();
    installFakeClock();
  });

  afterEach(async () => {
    fixture.destroy();
    // A driver that went on without the form would never let the timers end.
    await flushTimers();
    uninstallFakeClock();
    ble.uninstall();
    delete (window as { move2Device?: unknown }).move2Device;
  });

  /** Lets time pass for the driver, and the form follow what it reported. */
  async function pass(ms = 0): Promise<void> {
    await advance(ms);
    await fixture.whenStable();
  }

  /** Connects the machine of the method, as opening the form and choosing it do. */
  async function connect(): Promise<void> {
    const connecting = component.instancePreparationDevice();
    await advance(NO_ANSWER_MS);
    await connecting;
    await fixture.whenStable();
  }

  async function lose(): Promise<void> {
    ble.goOutOfReach();
    await pass();
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const awayGroup = () =>
    host().querySelector<HTMLElement>('section.sanremo-group');
  const settings = () => host().querySelector('ion-checkbox');
  const again = () =>
    awayGroup()?.querySelector<HTMLElement>('ion-item[button]') ?? null;

  it('says so in the group when the connection is lost, over nothing, and closes no form', async () => {
    await connect();
    expect(settings()).not.toBeNull();
    const machine = component.preparationDevice;

    await lose();

    const text = awayGroup()?.textContent ?? '';
    expect(text).toContain('SHOT_IMPORT.GROUP');
    expect(text).toContain('SANREMO_MACHINE_AWAY_TITLE');
    expect(text).toContain('PREPARATION_DEVICE.TYPE_MOVE2.AWAY_CHECK');
    expect(text).toContain('PREPARATION_DEVICE.TYPE_MOVE2.STOP_AT_WEIGHT');
    expect(text).toContain('36.5 g');
    expect(awayGroup()?.getAttribute('aria-labelledby')).toBe(
      'machine-group-title',
    );
    expect(settings()).toBeNull();
    expect(component.uiPreparationDeviceConnected).toBeFalse();
    // Only the connecting on opening covered the form.
    expect(alert.showLoadingSpinner).toHaveBeenCalledTimes(1);
    expect(alert.showMessage).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledOnceWith(
      'SHOT_IMPORT.GROUP_SPOKEN, SANREMO_MACHINE_AWAY_TITLE',
    );
    // The driver keeps the machine and goes on trying.
    const tries = ble.connects;
    await pass(NEXT_TRY_MS);
    expect(ble.connects).toBeGreaterThan(tries);
    expect(component.preparationDevice).toBe(machine);
  });

  it('shows the stop that was typed before the machine went out of reach', async () => {
    await connect();
    params.stopAtWeight = 41.5;

    await lose();

    expect(awayGroup()?.textContent).toContain('41.5 g');
  });

  it('shows the settings again once the driver got through', async () => {
    await connect();
    await lose();

    ble.inReach = true;
    await pass(NEXT_TRY_MS);

    expect(settings()).not.toBeNull();
    expect(awayGroup()).toBeNull();
    expect(component.uiPreparationDeviceConnected).toBeTrue();
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECTION_COULD_BE_ESTABLISHED',
    );
  });

  it('connects again on a tap without covering the form and keeps what was set', async () => {
    await connect();
    params.remotePreinfusionEnable = true;
    await lose();
    expect(again()?.textContent).toContain('PREPARATION_MACHINE_RECONNECT');
    const tries = ble.connects;

    again()?.click();
    await pass();

    expect(ble.connects).toBe(tries + 1);
    expect(again()?.textContent).toContain(
      'PREPARATION_MACHINE_STATE_CHECKING',
    );
    // A second tap asks for no third connection.
    again()?.click();
    await pass();
    expect(ble.connects).toBe(tries + 1);

    ble.inReach = true;
    await pass(NEXT_TRY_MS);

    // The next try got through; the driver from before tries no more.
    expect(ble.connects).toBe(tries + 2);
    expect(alert.showLoadingSpinner).toHaveBeenCalledTimes(1);
    expect(settings()).not.toBeNull();
    expect(component.uiPreparationDeviceConnected).toBeTrue();
    expect(component.data.preparationDeviceBrew.params).toBe(params);
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECTION_COULD_BE_ESTABLISHED',
    );
    // The row that was tapped is gone; its place names the machine.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement?.getAttribute('role')).toBe('heading');
  });

  it('tells the brew with a tap that its driver goes, but not that it is back', async () => {
    await connect();
    await lose();
    const told = jasmine.createSpy('moments');
    component.moments.subscribe(told);

    again()?.click();
    ble.inReach = true;
    await pass(NEXT_TRY_MS);

    expect(component.connection()).toEqual(
      jasmine.objectContaining({
        connected: true,
        driver: jasmine.any(Move2Device),
      }),
    );
    expect(told).toHaveBeenCalledOnceWith({ kind: 'goes' });
  });

  it('leaves the focus in a field the user went on to while it connected', async () => {
    await connect();
    await lose();
    again()?.click();
    await pass();
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();

    ble.inReach = true;
    await pass(NEXT_TRY_MS);
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(settings()).not.toBeNull();
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it('goes on trying by itself after a tap in vain, and shows the settings once it got through', async () => {
    await connect();
    await lose();

    again()?.click();
    await pass(NO_ANSWER_MS);

    expect(again()?.textContent).toContain('PREPARATION_MACHINE_RECONNECT');
    expect(alert.showMessage).not.toHaveBeenCalled();
    expect(showInfoToast).not.toHaveBeenCalled();

    // The machine is switched on; nobody taps.
    ble.inReach = true;
    await pass(NEXT_TRY_MS);

    expect(settings()).not.toBeNull();
    expect(component.uiPreparationDeviceConnected).toBeTrue();
    expect(component.data.preparationDeviceBrew.params).toBe(params);
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECTION_COULD_BE_ESTABLISHED',
    );
  });

  it('holds the machine a tap asks, so that a brew started meanwhile asks it for the shot', async () => {
    await connect();
    await lose();
    const { driver } = component.connection();
    /** Whether the brew has a machine to ask, and whether that is in reach. */
    const machine = () => [
      component.connection().driver instanceof Move2Device,
      component.connection().connected,
    ];
    expect(machine()).toEqual([true, false]);

    again()?.click();
    await pass();
    expect(machine()).toEqual([true, false]);
    expect(component.connection().driver).not.toBe(driver);

    await pass(NO_ANSWER_MS);
    expect(again()?.textContent).toContain('PREPARATION_MACHINE_RECONNECT');
    expect(machine()).toEqual([true, false]);
  });

  it('can connect again when the machine did not answer on opening', async () => {
    ble.inReach = false;
    await connect();
    expect(alert.showMessage).toHaveBeenCalledTimes(1);
    expect(awayGroup()?.textContent).toContain('SANREMO_MACHINE_AWAY_TITLE');
    // Told once, the user decides: the driver does not go on by itself.
    const tries = ble.connects;
    await pass(NO_ANSWER_MS);
    expect(ble.connects).toBe(tries);
    expect(component.preparationDevice).toBeUndefined();

    again()?.click();
    await pass(NO_ANSWER_MS);

    // Still away: the group says it, no second message covers the form.
    expect(again()?.textContent).toContain('PREPARATION_MACHINE_RECONNECT');
    expect(alert.showMessage).toHaveBeenCalledTimes(1);
    expect(announce.calls.allArgs()).toEqual([
      ['SHOT_IMPORT.GROUP_SPOKEN, PREPARATION_MACHINE_STATE_CHECKING'],
      ['SHOT_IMPORT.GROUP_SPOKEN, SANREMO_MACHINE_AWAY_TITLE'],
    ]);

    ble.inReach = true;
    again()?.click();
    await pass(NEXT_TRY_MS);

    expect(settings()).not.toBeNull();
  });

  it('leaves the machine of a running brew to the driver', async () => {
    await connect();
    fixture.componentRef.setInput('brewRunning', true);
    await lose();

    expect(awayGroup()?.textContent).toContain('SANREMO_MACHINE_AWAY_TITLE');
    // A new connection would drop the machine the stop is sent to.
    expect(again()).toBeNull();

    fixture.componentRef.setInput('brewRunning', false);
    await pass();
    expect(again()).not.toBeNull();
  });

  it('can connect again after another method was chosen while it connected', async () => {
    const espresso = preparation;
    await connect();
    await lose();
    again()?.click();
    await pass();

    // The driver answers nobody any more once the form gave it up.
    preparation = method('filter', PreparationDeviceType.NONE);
    await connect();
    expect(awayGroup()).toBeNull();

    preparation = espresso;
    await connect();
    expect(again()?.textContent).toContain('PREPARATION_MACHINE_RECONNECT');

    ble.inReach = true;
    again()?.click();
    await pass(NEXT_TRY_MS);

    expect(settings()).not.toBeNull();
    expect(component.uiPreparationDeviceConnected).toBeTrue();
  });

  it('goes by the machine asked last, whatever one given up still reports', async () => {
    ble.inReach = false;
    await connect();
    let endSearch!: (found: boolean) => void;
    search = new Promise((resolve) => (endSearch = resolve));
    again()?.click();
    await pass();
    search = undefined;

    // The method is chosen again, and its machine asked again.
    await connect();
    again()?.click();
    await pass();
    endSearch(false);
    await pass();

    expect(again()?.textContent).toContain(
      'PREPARATION_MACHINE_STATE_CHECKING',
    );
  });

  it('asks the machine no more once the form was left', async () => {
    await connect();
    await lose();
    again()?.click();
    await pass();

    fixture.destroy();
    const tries = ble.connects;
    ble.inReach = true;
    await advance(NO_ANSWER_MS);

    expect(ble.connects).toBe(tries);
    expect(component.preparationDevice).toBeUndefined();
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  describe('let go while the message about the search still closes', () => {
    /** Another method is chosen once the machine has answered, or did not. */
    const chooseAnother = async () => {
      let isGone!: () => void;
      alert.hideLoadingSpinner.and.returnValue(
        new Promise<void>((resolve) => (isGone = resolve)),
      );
      void component.instancePreparationDevice();
      await pass(NO_ANSWER_MS);
      expect(alert.hideLoadingSpinner).toHaveBeenCalledTimes(1);

      preparation = method('filter', PreparationDeviceType.NONE);
      await component.instancePreparationDevice();
      isGone();
      await pass();
    };

    it('is no machine of the next method', async () => {
      const told = jasmine.createSpy('moments');
      component.moments.subscribe(told);
      await chooseAnother();

      expect(component.preparationDevice).toBeUndefined();
      expect(told).toHaveBeenCalledOnceWith({ kind: 'goes' });
    });

    it('is not said to be away any more', async () => {
      ble.inReach = false;
      await chooseAnother();

      expect(alert.showMessage).not.toHaveBeenCalled();
    });
  });

  it('leaves the message of the next search on the form where that begins while the one of the first still opens', async () => {
    let isUp!: () => void;
    alert.showLoadingSpinner.and.returnValues(
      new Promise<void>((resolve) => (isUp = resolve)),
      Promise.resolve(),
    );
    ble.inReach = false;
    void component.instancePreparationDevice();
    await pass();
    void component.instancePreparationDevice();
    await pass();
    isUp();
    await pass();
    expect(alert.hideLoadingSpinner).not.toHaveBeenCalled();

    await pass(NO_ANSWER_MS);
    expect(alert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
  });

  it('asks the machine for nothing where the form is left while the message about the search still opens', async () => {
    let isUp!: () => void;
    alert.showLoadingSpinner.and.returnValue(
      new Promise<void>((resolve) => (isUp = resolve)),
    );
    void component.instancePreparationDevice();
    await pass();
    fixture.destroy();
    isUp();
    await advance(NO_ANSWER_MS);

    expect(ble.connects).toBe(0);
    expect(alert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
  });
});
