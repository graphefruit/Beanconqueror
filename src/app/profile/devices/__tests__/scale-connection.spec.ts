import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { NavController, ToastController } from '@ionic/angular';

import { BluetoothTypes, ScaleType } from '../../../../classes/devices/types';
import { BrewScaleRowComponent } from '../../../../components/brews/brew-scale-row/brew-scale-row.component';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { IKnownBluetoothDevice } from '../../../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { LIVE_REGION } from '../../../../services/a11y/live-region';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { ScaleSwitch } from '../../../../services/scale-switch.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIHelper } from '../../../../services/uiHelper';
import {
  FakeBleDevice,
  FakeBluetooth,
} from '../../../../test-utils/fake-bluetooth';
import {
  SectionHarness,
  until,
} from '../../../../test-utils/settings-section-harness';
import { ScaleSetupComponent } from '../scale-setup.component';

const ADDRESS = 'AA:BB:CC:DD:EE:0A';
const OTHER = 'AA:BB:CC:DD:EE:0B';

/** It only sends its weight and takes no command. */
class SelfMadeScale extends FakeBleDevice {
  public constructor() {
    super({
      id: ADDRESS,
      name: 'mpy-coffee',
      advertising: {},
      rssi: -50,
      characteristics: [],
    });
  }

  protected commandOf(): undefined {
    return undefined;
  }
}

/** As older versions left it in the settings: without a name. */
const known = (id: string, type: ScaleType): IKnownBluetoothDevice => ({
  kind: BluetoothTypes.SCALE,
  type,
  id,
  name: '',
  label: '',
  last_connected: 0,
  platform: '',
});

/**
 * The connection message says it, and so does whatever shows the scale. The
 * Bluetooth service, the driver, the message and the announcer are those of
 * the app; only the radio is not.
 */
describe('A scale known only by its type that connects', () => {
  const bluetooth = new FakeBluetooth();
  let scale: SelfMadeScale;
  let harness: SectionHarness<unknown>;
  let shown: string[];
  let heard: string[];

  beforeEach(() => {
    shown = [];
    heard = [];
    scale = new SelfMadeScale();
    bluetooth.install([scale]);
    scale.switchOff();
  });

  afterEach(() => bluetooth.uninstall());

  async function show(
    component: Type<unknown>,
    settings: Partial<ISettings>,
    inputs: Record<string, unknown> = {},
  ): Promise<void> {
    harness = new SectionHarness<unknown>(component, [
      CoffeeBluetoothDevicesService,
      {
        provide: LIVE_REGION,
        useValue: { announce: (text: string) => heard.push(text) },
      },
      {
        provide: ToastController,
        useValue: {
          create: ({ message }: { message: string }) => {
            shown.push(message);
            // Ionic is there only where another spec has brought it.
            const toast = {
              present: () => Promise.resolve(),
              dismiss: () => Promise.resolve(true),
              onDidDismiss: () => new Promise(() => undefined),
            };
            return Promise.resolve(
              Object.assign(document.createElement('ion-toast'), toast),
            );
          },
        },
      },
      { provide: UIHelper, useValue: { isActualAppStateActive: () => true } },
      { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      { provide: NavController, useValue: {} },
    ]);
    harness.configure();
    harness.given(settings);
    harness.inputs = inputs;
    await harness.render();
  }

  /** The search takes a while: what shows the scale says how it ended. */
  async function expectHeardOnceFound(): Promise<void> {
    await harness.settle();
    expect(harness.element.textContent).toContain('searching …');
    scale.switchOn();
    await until(() => shown.length > 0);
    await harness.settle();
    expect(shown).toEqual(['Scale connected - mpy-coffee']);
    expect(heard).toEqual(['mpy-coffee, connected']);
  }

  it('is heard once on its page', async () => {
    await show(
      ScaleSetupComponent,
      {
        scale_id: ADDRESS,
        known_bluetooth_devices: [
          known(ADDRESS, ScaleType.DIYPYTHONCOFFEESCALE),
        ],
      },
      { index: 0 },
    );

    harness.element
      .querySelector<HTMLElement>('[id="scale.setup.connect"]')
      .click();

    await expectHeardOnceFound();
  });

  it('is heard once in the form of a brew that looks for it', async () => {
    await show(BrewScaleRowComponent, {
      scale_id: OTHER,
      known_bluetooth_devices: [
        known(OTHER, ScaleType.LUNAR),
        known(ADDRESS, ScaleType.DIYPYTHONCOFFEESCALE),
      ],
      scale_setups: [
        { id: OTHER, role: 'filter' },
        { id: ADDRESS, role: 'espresso' },
      ],
    });

    TestBed.inject(ScaleSwitch).follow(PREPARATION_STYLE_TYPE.ESPRESSO, true);

    await expectHeardOnceFound();
  });
});
