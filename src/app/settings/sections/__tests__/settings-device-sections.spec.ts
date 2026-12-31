import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BluetoothScale, BluetoothTypes } from '../../../../classes/devices';
import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { DeviceCommands } from '../../../../stores/devices/device-commands';
import { DeviceState } from '../../../../stores/devices/device-state';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { ScaleDeviceComponent } from '../../../profile/devices/scale-device.component';
import { SettingsEditor } from '../../settings-editor';
import { SettingsGraphColorsComponent } from '../settings-graph-colors.component';
import { SettingsScaleGraphsComponent } from '../settings-scale-graphs.component';

describe('settings of the Bluetooth devices', () => {
  describe('scale', () => {
    let harness: SectionHarness<ScaleDeviceComponent>;

    beforeEach(async () => {
      harness = new SectionHarness(ScaleDeviceComponent, [provideRouter([])]);
      harness.configure();
      harness.given({ scale_id: 'scale-1' });
      await harness.render();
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

    it('no longer shows the filters of negative and anomaly values, which were fixed off', () => {
      for (const id of ['scale.ignoreNegative', 'scale.ignoreAnomalies']) {
        expect(harness.element.querySelector(`[id="${id}"]`))
          .withContext(id)
          .toBeNull();
      }
    });
  });

  it('shows the graphs of the second weight only for a scale that has it', async () => {
    const harness = new SectionHarness(SettingsScaleGraphsComponent);
    harness.configure();
    await harness.render();
    const title = () => harness.checkbox(harness.t('BREW_FLOW_WEIGHT_SECOND'));
    expect(title()).toBeUndefined();

    TestBed.inject(DeviceState).setScale({
      supportsTwoWeights: true,
    } as BluetoothScale);
    await harness.settle();

    expect(title()).toBeDefined();
  });

  it('hides the graphs of the second weight once the scale is disconnected here', async () => {
    const harness = new SectionHarness(SettingsScaleGraphsComponent);
    harness.configure();
    harness.given({ scale_id: 'scale-1' });
    const deviceState = TestBed.inject(DeviceState);
    const scale = { supportsTwoWeights: true } as BluetoothScale;
    deviceState.setScale(scale);
    harness.bluetooth.getScale.and.returnValue(scale);
    await harness.render();
    const title = () => harness.checkbox(harness.t('BREW_FLOW_WEIGHT_SECOND'));
    expect(title()).toBeDefined();
    // Like the service: the scale is gone, and no device event is sent.
    harness.bluetooth.disconnect.and.callFake(() => {
      deviceState.setScale(null);
      harness.bluetooth.getScale.and.returnValue(undefined);
      return Promise.resolve(true);
    });

    await TestBed.inject(DeviceCommands).disconnect(BluetoothTypes.SCALE);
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
