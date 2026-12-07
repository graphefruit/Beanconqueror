import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BluetoothScale, BluetoothTypes } from '../../../../classes/devices';
import { Logger } from '../../../../classes/devices/common/logger';
import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { ScaleDeviceComponent } from '../../../profile/devices/scale-device.component';
import { SettingsDevices } from '../../settings-devices';
import { SettingsEditor } from '../../settings-editor';
import { SettingsGraphColorsComponent } from '../settings-graph-colors.component';
import { SettingsScaleGraphsComponent } from '../settings-scale-graphs.component';

describe('settings of the Bluetooth devices', () => {
  describe('scale', () => {
    let harness: SectionHarness<ScaleDeviceComponent>;
    let devices: SettingsDevices;

    beforeEach(async () => {
      harness = new SectionHarness(ScaleDeviceComponent, [provideRouter([])]);
      harness.configure();
      harness.given({ scale_id: 'scale-1', scale_log: false });
      await harness.render();
      devices = TestBed.runInInjectionContext(
        () => new SettingsDevices(new SettingsEditor()),
      );
    });

    it('stores the lowest flow with two decimals and switches the stop on', async () => {
      const field = harness.stepper('Espresso stops below');
      expect(field?.value).toBe('Off');

      await harness.typeInto(field, '0.60000001');

      expect(
        harness.stored()
          .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow,
      ).toBe(0.6);
      expect(
        harness.stored().bluetooth_scale_espresso_stop_on_no_weight_change,
      ).toBeTrue();
    });

    it('stops and resets the scale timer with one switch', async () => {
      const toggle = harness.element.querySelector<HTMLElement>(
        '[id="scale.timerOnOpen"]',
      );
      expect(toggle?.getAttribute('aria-checked') ?? 'true').toBe('true');
      expect(
        harness.element.querySelector('[id="scale.stopTimerOnOpen"]'),
      ).toBeNull();

      toggle?.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
      await harness.settle();
      await harness.fixture.whenStable();

      expect(harness.stored().bluetooth_scale_stop_timer_on_brew).toBeFalse();
      expect(harness.stored().bluetooth_scale_reset_timer_on_brew).toBeFalse();
    });

    it('shows both scale timer switches under expert while they differ', async () => {
      await harness.field<SettingsEditor>('editor').change({
        bluetooth_scale_stop_timer_on_brew: true,
        bluetooth_scale_reset_timer_on_brew: false,
      });
      await harness.settle();

      expect(
        harness.element.querySelector('[id="scale.stopTimerOnOpen"]'),
      ).not.toBeNull();
      expect(
        harness.element.querySelector('[id="scale.resetTimerOnOpen"]'),
      ).not.toBeNull();
      const toggle = harness.element.querySelector('[id="scale.timerOnOpen"]');
      expect((toggle as HTMLElement & { helperText?: string }).helperText).toBe(
        harness.t('SMART_SCALE_TIMER_ON_BREW_MIXED'),
      );
    });

    it('no longer shows the negative values filter, which was fixed off', () => {
      expect(
        harness.element.querySelector('[id="scale.ignoreNegative"]'),
      ).toBeNull();
    });

    it('lets the chooser connect a scale', async () => {
      await devices.connect(BluetoothTypes.SCALE);

      expect(harness.modalCtrl.create.calls.mostRecent().args).toEqual([
        jasmine.objectContaining({
          componentProps: { bluetoothTypeSearch: BluetoothTypes.SCALE },
        }),
      ]);
      expect(harness.modal.onWillDismiss.calls.any()).toBeTrue();
    });

    it('disconnects the connected scale and forgets it', async () => {
      harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);

      await devices.disconnect(BluetoothTypes.SCALE);

      expect(harness.bluetooth.disconnect.calls.mostRecent().args).toEqual([
        'scale-1',
      ]);
      expect(harness.bluetooth.disconnectById.calls.any()).toBeFalse();
      expect(harness.stored().scale_id).toBe('');
      expect(harness.stored().scale_type).toBeNull();
    });

    describe('with two scales', () => {
      const E = 'AA:BB:CC:DD:EE:0E';
      const F = 'AA:BB:CC:DD:EE:0F';
      const scale = (id: string) => ({
        kind: BluetoothTypes.SCALE,
        type: 'LUNAR',
        id,
        name: 'LUNAR-' + id.slice(-2),
        label: '',
        last_connected: 100,
        platform: 'android' as const,
      });

      beforeEach(async () => {
        await harness.field<SettingsEditor>('editor').change({
          scale_id: E,
          known_bluetooth_devices: [scale(E), scale(F)],
          scale_setups: [
            { id: E, role: 'all' },
            { id: F, role: 'filter' },
          ],
        } as never);
      });

      it('disconnects one scale, which gives up its role, and the other one is for everything', async () => {
        harness.bluetooth.getScale.and.returnValue({
          device_id: E,
        } as BluetoothScale);

        expect(await devices.disconnectScale(E)).toBeTrue();

        expect(harness.bluetooth.disconnect.calls.mostRecent().args).toEqual([
          E,
        ]);
        expect(harness.stored().scale_setups).toEqual([{ id: F, role: 'all' }]);
        expect(harness.stored().scale_id).toBe(F);
        expect(harness.stored().scale_type).toBe('LUNAR' as never);
      });

      it('only disconnects the connected scale from the device menu, both keep their roles', async () => {
        harness.bluetooth.getScale.and.returnValue({
          device_id: F,
        } as BluetoothScale);

        expect(await devices.disconnect(BluetoothTypes.SCALE)).toBeTrue();

        expect(harness.bluetooth.leaveScale.calls.allArgs()).toEqual([[F]]);
        expect(harness.stored().scale_setups).toEqual([
          { id: E, role: 'all' },
          { id: F, role: 'filter' },
        ]);
        expect(harness.stored().scale_id).toBe(E);
      });

      it('forgets the scale with a role that is not connected and undoes it', async () => {
        harness.bluetooth.getScale.and.returnValue({
          device_id: E,
        } as BluetoothScale);
        const before = devices.scaleState();
        const entry = devices.known(BluetoothTypes.SCALE, F);

        expect(await devices.forget(BluetoothTypes.SCALE, F)).toBeTrue();

        expect(harness.bluetooth.disconnect.calls.any()).toBeFalse();
        expect(harness.bluetooth.disconnectById.calls.allArgs()).toEqual([[F]]);
        expect(harness.stored().scale_setups).toEqual([{ id: E, role: 'all' }]);
        expect(harness.stored().scale_id).toBe(E);
        expect(
          harness.stored().known_bluetooth_devices.map((d) => d.id),
        ).toEqual([E]);

        await devices.restore(entry, before);
        expect(harness.stored().scale_setups).toEqual([
          { id: E, role: 'all' },
          { id: F, role: 'filter' },
        ]);
        expect(
          harness.stored().known_bluetooth_devices.map((d) => d.id),
        ).toEqual([E, F]);
      });
    });

    it('keeps a scale that could not be disconnected', async () => {
      harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);
      harness.bluetooth.disconnect.and.resolveTo(false);

      await devices.disconnect(BluetoothTypes.SCALE);

      expect(harness.stored().scale_id).toBe('scale-1');
    });

    it('writes the device log while a device asks for it', async () => {
      const enable = spyOn(Logger, 'enableLog');
      const disable = spyOn(Logger, 'disableLog');

      await devices.changeLog({ scale_log: true });
      expect(harness.stored().scale_log).toBeTrue();
      expect(enable.calls.count()).toBe(1);

      await devices.changeLog({ scale_log: false });
      expect(disable.calls.count()).toBe(1);
    });
  });

  for (const [type, id, disconnect] of [
    [BluetoothTypes.PRESSURE, 'pressure_id', 'disconnectPressureDevice'],
    [
      BluetoothTypes.TEMPERATURE,
      'temperature_id',
      'disconnectTemperatureDevice',
    ],
    [BluetoothTypes.TDS, 'refractometer_id', 'disconnectRefractometerDevice'],
  ] as const) {
    it(`forgets a ${id} that is not connected`, async () => {
      const harness = new SectionHarness(SettingsScaleGraphsComponent);
      harness.configure();
      harness.given({ [id]: 'device-1' });
      await harness.render();
      let storedWhenDisconnected: unknown;
      harness.bluetooth.disconnectById.and.callFake(() => {
        storedWhenDisconnected = harness.stored()[id];
        return Promise.resolve();
      });

      await TestBed.runInInjectionContext(() =>
        new SettingsDevices(new SettingsEditor()).disconnect(type),
      );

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

    it('keeps the reset out of the accordion header, which is a button itself', () => {
      expect(
        harness.element.querySelector('ion-item[slot="header"] ion-button'),
      ).toBeNull();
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
