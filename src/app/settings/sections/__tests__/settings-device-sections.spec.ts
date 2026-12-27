import { TestBed } from '@angular/core/testing';

import { BluetoothScale, BluetoothTypes } from '../../../../classes/devices';
import { Logger } from '../../../../classes/devices/common/logger';
import { RefractometerDevice } from '../../../../classes/devices/refractometerBluetoothDevice';
import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { AppEventType } from '../../../../enums/appEvent/appEvent';
import { TEST_TYPE_ENUM } from '../../../../enums/settings/refractometer';
import { UIHelper } from '../../../../services/uiHelper';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { SettingsDevices } from '../../settings-devices';
import { SettingsEditor } from '../../settings-editor';
import { SettingsGraphColorsComponent } from '../settings-graph-colors.component';
import { SettingsPressureComponent } from '../settings-pressure.component';
import { SettingsRefractometerComponent } from '../settings-refractometer.component';
import { SettingsScaleGraphsComponent } from '../settings-scale-graphs.component';
import { SettingsScaleComponent } from '../settings-scale.component';
import { SettingsTemperatureComponent } from '../settings-temperature.component';

describe('settings sections of the Bluetooth tabs', () => {
  describe('scale', () => {
    let harness: SectionHarness<SettingsScaleComponent>;

    beforeEach(async () => {
      harness = new SectionHarness(SettingsScaleComponent, [
        {
          provide: UIHelper,
          useValue: {
            toFixedIfNecessary: (value: unknown, digits: number) =>
              UIHelper.prototype.toFixedIfNecessary.call(
                undefined,
                value,
                digits,
              ) as number,
          },
        },
      ]);
      harness.configure();
      harness.given({ scale_id: 'scale-1', scale_log: false });
      await harness.render();
    });

    it('stores the lowest flow with two decimals', async () => {
      harness.call('changeMinFlow', 0.60000001);
      await harness.fixture.whenStable();

      expect(
        harness.stored()
          .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow,
      ).toBe(0.6);
    });

    it('lets the chooser connect a scale', async () => {
      await harness
        .field<SettingsDevices>('devices')
        .connect(BluetoothTypes.SCALE);

      expect(harness.modalCtrl.create.calls.mostRecent().args).toEqual([
        jasmine.objectContaining({
          componentProps: { bluetoothTypeSearch: BluetoothTypes.SCALE },
        }),
      ]);
      expect(harness.modal.onWillDismiss.calls.any()).toBeTrue();
    });

    it('disconnects the connected scale and forgets it', async () => {
      harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);

      await harness
        .field<SettingsDevices>('devices')
        .disconnect(BluetoothTypes.SCALE);

      expect(harness.eventQueue.dispatch.calls.mostRecent().args).toEqual([
        jasmine.objectContaining({
          type: AppEventType.BLUETOOTH_SCALE_DISCONNECT,
        }),
      ]);
      expect(harness.bluetooth.disconnect.calls.mostRecent().args).toEqual([
        'scale-1',
      ]);
      expect(harness.bluetooth.disconnectById.calls.any()).toBeFalse();
      expect(harness.stored().scale_id).toBe('');
      expect(harness.stored().scale_type).toBeNull();
    });

    it('keeps a scale that could not be disconnected', async () => {
      harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);
      harness.bluetooth.disconnect.and.resolveTo(false);

      await harness
        .field<SettingsDevices>('devices')
        .disconnect(BluetoothTypes.SCALE);

      expect(harness.stored().scale_id).toBe('scale-1');
    });

    it('offers no Acaia connection mode or heartbeat delay, also on iOS', async () => {
      harness.platforms = ['ios'];
      const section = await harness.render();
      // A missing key would show itself, so the keys are matched as well.
      const text = section.textContent ?? '';

      expect(
        section.querySelector(
          'ion-select-option[value="V1"], ion-select-option[value="V2"]',
        ),
      ).toBeNull();
      expect(text).not.toMatch(/heartbeat/i);
      expect(text).not.toMatch(/connection.mode/i);
    });

    it('writes the device log while a device asks for it', async () => {
      const enable = spyOn(Logger, 'enableLog');
      const disable = spyOn(Logger, 'disableLog');

      await harness
        .field<SettingsDevices>('devices')
        .changeLog({ scale_log: true });
      expect(harness.stored().scale_log).toBeTrue();
      expect(enable.calls.count()).toBe(1);

      await harness
        .field<SettingsDevices>('devices')
        .changeLog({ scale_log: false });
      expect(disable.calls.count()).toBe(1);
    });
  });

  for (const [section, type, id, disconnect, event] of [
    [
      SettingsPressureComponent,
      BluetoothTypes.PRESSURE,
      'pressure_id',
      'disconnectPressureDevice',
      AppEventType.BLUETOOTH_PRESSURE_DEVICE_DISCONNECT,
    ],
    [
      SettingsTemperatureComponent,
      BluetoothTypes.TEMPERATURE,
      'temperature_id',
      'disconnectTemperatureDevice',
      AppEventType.BLUETOOTH_TEMPERATURE_DEVICE_DISCONNECT,
    ],
    [
      SettingsRefractometerComponent,
      BluetoothTypes.TDS,
      'refractometer_id',
      'disconnectRefractometerDevice',
      AppEventType.BLUETOOTH_REFRACTOMETER_DEVICE_DISCONNECT,
    ],
  ] as const) {
    it(`${section.name} forgets a device that is not connected`, async () => {
      const harness = new SectionHarness<
        | SettingsPressureComponent
        | SettingsTemperatureComponent
        | SettingsRefractometerComponent
      >(section);
      harness.configure();
      harness.given({ [id]: 'device-1' });
      await harness.render();
      let storedWhenDisconnected: unknown;
      harness.bluetooth.disconnectById.and.callFake(() => {
        storedWhenDisconnected = harness.stored()[id];
        return Promise.resolve();
      });

      await harness.field<SettingsDevices>('devices').disconnect(type);

      expect(harness.eventQueue.dispatch.calls.mostRecent().args).toEqual([
        jasmine.objectContaining({ type: event }),
      ]);
      expect(harness.bluetooth[disconnect].calls.any()).toBeFalse();
      expect(harness.stored()[id]).toBe('');
      // Ends a native connecting that still waits for the forgotten device.
      expect(harness.bluetooth.disconnectById.calls.allArgs()).toEqual([
        ['device-1'],
      ]);
      // Forgotten first, so that the reconnect chain ends.
      expect(storedWhenDisconnected).toBe('');
    });
  }

  it('sets a connected refractometer to the stored test', async () => {
    const harness = new SectionHarness(SettingsRefractometerComponent);
    harness.configure();
    await harness.render();
    const device = jasmine.createSpyObj<RefractometerDevice>(
      'RefractometerDevice',
      ['setAutoTest', 'setTestType', 'setTestNumber'],
    );

    await harness.call('changeAutoTest', true);
    harness.bluetooth.getRefractometerDevice.and.returnValue(device);
    await harness.call('changeAutoTest', false);
    await harness.call('changeTestType', TEST_TYPE_ENUM.AVERAGE);
    await harness.call('changeTestNumber', 3);

    expect(device.setAutoTest.calls.allArgs()).toEqual([[false]]);
    expect(device.setTestType.calls.mostRecent().args).toEqual([
      TEST_TYPE_ENUM.AVERAGE,
    ]);
    expect(device.setTestNumber.calls.mostRecent().args).toEqual([3]);
    expect(harness.stored().refractometer_test_number).toBe(3);
  });

  it('shows the graphs of the second weight only for a scale that has it', async () => {
    const harness = new SectionHarness(SettingsScaleGraphsComponent);
    harness.configure();
    await harness.render();
    const title = () => harness.checkbox(harness.t('BREW_FLOW_WEIGHT_SECOND'));
    expect(title()).toBeUndefined();

    harness.bluetooth.getScale.and.returnValue({
      supportsTwoWeights: true,
    } as BluetoothScale);
    harness.bluetoothEvents.next(0);
    await harness.settle();

    expect(title()).toBeDefined();
  });

  it('hides the graphs of the second weight once the scale is disconnected here', async () => {
    const harness = new SectionHarness(SettingsScaleGraphsComponent);
    harness.configure();
    harness.given({ scale_id: 'scale-1' });
    harness.bluetooth.getScale.and.returnValue({
      supportsTwoWeights: true,
    } as BluetoothScale);
    await harness.render();
    const title = () => harness.checkbox(harness.t('BREW_FLOW_WEIGHT_SECOND'));
    expect(title()).toBeDefined();
    // Like the service: the scale is gone, and no device event is sent.
    harness.bluetooth.disconnect.and.callFake(() => {
      harness.bluetooth.getScale.and.returnValue(undefined);
      return Promise.resolve(true);
    });

    await TestBed.runInInjectionContext(() =>
      new SettingsDevices(new SettingsEditor()).disconnect(
        BluetoothTypes.SCALE,
      ),
    );
    await harness.settle();

    expect(title()).toBeUndefined();
  });

  describe('graph colors', () => {
    let harness: SectionHarness<SettingsGraphColorsComponent>;

    beforeEach(async () => {
      harness = new SectionHarness(SettingsGraphColorsComponent);
      harness.configure();
      harness.initial.graph_colors.pressure.active.light = '#000000';
      await harness.render();
    });

    function left(value: string): Event {
      return { target: { value } } as unknown as Event;
    }

    it('stores a color when its field is left', async () => {
      harness.call(
        'changeColor',
        'weight',
        'reference',
        'dark',
        left('#123456'),
      );
      await harness.fixture.whenStable();

      expect(harness.stored().graph_colors.weight.reference.dark).toBe(
        '#123456',
      );
    });

    it('stores nothing when the color stayed', async () => {
      const writes = harness.db.writes('SETTINGS');

      harness.call(
        'changeColor',
        'pressure',
        'active',
        'light',
        left('#000000'),
      );
      await harness.fixture.whenStable();

      expect(harness.db.writes('SETTINGS')).toBe(writes);
    });

    it('resets the colors of a graph once confirmed', async () => {
      harness.showConfirm.and.resolveTo('NO');
      await harness.call('resetColors', 'pressure');
      expect(harness.stored().graph_colors.pressure.active.light).toBe(
        '#000000',
      );

      harness.showConfirm.and.resolveTo('YES');
      await harness.call('resetColors', 'pressure');
      expect(harness.stored().graph_colors.pressure).toEqual(
        DEFAULT_GRAPH_COLORS.pressure,
      );
    });

    it('names each accordion after its graph in the markup', () => {
      // Ionic does not reflect the value; tests and styles find it by attribute.
      const accordion = harness.element.querySelector(
        'ion-accordion[value="weight"]',
      );

      expect(
        accordion?.querySelectorAll('ion-input[type="color"]').length,
      ).toBe(4);
    });

    it('names the reset of each graph after the graph', () => {
      // Ionic hands the name on to the button in its shadow root.
      const names = [...harness.element.querySelectorAll('ion-button')].map(
        (each) =>
          each.shadowRoot?.querySelector('button')?.getAttribute('aria-label'),
      );

      expect(names.length).toBe(7);
      expect(names[0]).toBe(
        harness.t('A11Y.RESET_GRAPH_COLORS', {
          graph: harness.t('BREW_FLOW_WEIGHT'),
        }),
      );
    });
  });
});
