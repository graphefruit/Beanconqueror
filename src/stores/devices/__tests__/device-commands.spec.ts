import { TestBed } from '@angular/core/testing';

import { SettingsScaleGraphsComponent } from '../../../app/settings/sections/settings-scale-graphs.component';
import { SettingsEditor } from '../../../app/settings/settings-editor';
import {
  BluetoothScale,
  BluetoothTypes,
  ScaleType,
} from '../../../classes/devices';
import { Logger } from '../../../classes/devices/common/logger';
import { StorageClass } from '../../../classes/storageClass';
import { IKnownBluetoothDevice } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { SectionHarness } from '../../../test-utils/settings-section-harness';
import {
  rolePatch,
  scaleValuesPatch,
  setupValues,
} from '../../settings/scale-role-rules';
import { DeviceCommands } from '../device-commands';

const E = 'AA:BB:CC:DD:EE:0E';
const F = 'AA:BB:CC:DD:EE:0F';
const scale = (id: string): IKnownBluetoothDevice => ({
  kind: BluetoothTypes.SCALE,
  type: 'LUNAR',
  id,
  name: 'LUNAR-' + id.slice(-2),
  label: '',
  last_connected: 100,
  platform: 'android',
});
const TWO_SCALES = {
  scale_id: E,
  scale_type: 'LUNAR',
  known_bluetooth_devices: [scale(E), scale(F)],
  scale_setups: [
    { id: E, role: 'all' },
    { id: F, role: 'filter' },
  ],
} as unknown as Partial<ISettings>;

describe('DeviceCommands', () => {
  let harness: SectionHarness<SettingsScaleGraphsComponent>;
  let devices: DeviceCommands;
  /** The Bluetooth calls and writes, in their order. */
  let steps: string[];

  async function given(fields: Partial<ISettings>): Promise<void> {
    harness = new SectionHarness(SettingsScaleGraphsComponent);
    harness.configure();
    harness.given(fields);
    await harness.render();
    devices = TestBed.inject(DeviceCommands);
    steps = [];
    const bluetooth = harness.bluetooth;
    const store = (name: string) => () => {
      const stored = harness.stored();
      steps.push(`${name} (scale_id ${stored.scale_id || '-'})`);
    };
    bluetooth.disconnect.and.callFake((id) => {
      store('disconnect ' + id)();
      bluetooth.getScale.and.returnValue(undefined);
      return Promise.resolve(true);
    });
    bluetooth.disconnectById.and.callFake((id) => {
      store('disconnectById ' + id)();
      return Promise.resolve();
    });
    bluetooth.leaveScale.and.callFake((id) => {
      store('leaveScale ' + id)();
      return Promise.resolve(true);
    });
    bluetooth.connectScale.and.callFake((id, type) => {
      store(`connectScale ${id} ${type}`)();
      return Promise.resolve('connected' as never);
    });
    bluetooth.endScaleTrial.and.callFake(store('endScaleTrial'));
    bluetooth.useScale.and.callFake((id) => store('useScale ' + id)());
  }

  describe('with one scale', () => {
    beforeEach(() =>
      given({ scale_id: 'scale-1', scale_type: ScaleType.LUNAR }),
    );

    it('lets the chooser connect a scale', async () => {
      const title = document.createElement('h1');
      title.tabIndex = -1;
      document.body.append(title);
      harness.modal.querySelector.and.returnValue(title);

      await devices.connect(BluetoothTypes.SCALE);

      // Shown, the chooser starts on its title.
      expect(document.activeElement).toBe(title);
      title.remove();

      // From the bottom of a phone, as high as what it holds.
      expect(harness.modalCtrl.create.calls.mostRecent().args).toEqual([
        jasmine.objectContaining({
          componentProps: { bluetoothTypeSearch: BluetoothTypes.SCALE },
          cssClass: 'bq-sheet',
          initialBreakpoint: 1,
        }),
      ]);
      expect(harness.modal.onWillDismiss.calls.any()).toBeTrue();
    });

    it('opens the chooser as a dialog where list and detail stand side by side', async () => {
      const layout = TestBed.inject(TabletLayoutService) as {
        split: () => boolean;
      };
      layout.split = () => true;

      await devices.connect(BluetoothTypes.SCALE);

      const options = harness.modalCtrl.create.calls.mostRecent().args[0];
      expect(options.cssClass).toBe('bq-sheet');
      expect(options.breakpoints).toBeUndefined();
    });

    it('disconnects the connected scale before it forgets it', async () => {
      harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);

      expect(await devices.disconnect(BluetoothTypes.SCALE)).toBeTrue();

      expect(steps).toEqual(['disconnect scale-1 (scale_id scale-1)']);
      expect(harness.stored().scale_id).toBe('');
      expect(harness.stored().scale_type).toBeNull();
    });

    it('forgets a scale that is not connected before it stops its connecting', async () => {
      expect(await devices.disconnect(BluetoothTypes.SCALE)).toBeTrue();

      expect(steps).toEqual(['disconnectById scale-1 (scale_id -)']);
    });

    it('keeps a scale that could not be disconnected and says so', async () => {
      harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);
      harness.bluetooth.disconnect.and.resolveTo(false);

      expect(await devices.disconnect(BluetoothTypes.SCALE)).toBeFalse();

      expect(harness.stored().scale_id).toBe('scale-1');
      expect(harness.showMessage.calls.mostRecent().args[0]).toBe(
        'BLUETOOTH_DISCONNECT_FAILED',
      );
    });

    it('keeps a scale whose disconnecting threw and says so', async () => {
      harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);
      harness.bluetooth.disconnect.and.rejectWith(new Error('gone'));

      expect(await devices.disconnect(BluetoothTypes.SCALE)).toBeFalse();

      expect(harness.stored().scale_id).toBe('scale-1');
      expect(harness.showMessage.calls.mostRecent().args[0]).toBe(
        'BLUETOOTH_DISCONNECT_FAILED',
      );
    });

    it('tells the user when the forgotten scale could not be saved and the storage stayed silent', async () => {
      harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);
      harness.db.failingWrites.add('SETTINGS');
      spyOn(StorageClass, 'getMessagesShown').and.returnValue(0);

      expect(await devices.disconnect(BluetoothTypes.SCALE)).toBeFalse();

      expect(harness.stored().scale_id).toBe('scale-1');
      expect(harness.showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
    });

    it('stores a second scale with its role and uses it', async () => {
      expect(
        await devices.storeSecondScale(
          { id: F, type: 'LUNAR' } as never,
          'filter',
        ),
      ).toBeTrue();

      expect(steps).toEqual([`useScale ${F} (scale_id scale-1)`]);
      expect(harness.stored().scale_setups).toEqual([
        { id: 'scale-1', role: 'all' },
        { id: F, role: 'filter' },
      ] as never);
    });

    it('leaves a second scale without a role and connects the first again', async () => {
      expect(
        await devices.storeSecondScale(
          { id: F, type: 'LUNAR' } as never,
          undefined,
        ),
      ).toBeFalse();

      expect(steps).toEqual([
        'endScaleTrial (scale_id scale-1)',
        `leaveScale ${F} (scale_id scale-1)`,
        'connectScale scale-1 LUNAR (scale_id scale-1)',
      ]);
      expect(harness.stored().scale_setups).toBeUndefined();
    });

    it('writes the Bluetooth log while it is switched on', async () => {
      const enable = spyOn(Logger, 'enableLog');
      const disable = spyOn(Logger, 'disableLog');

      const editor = TestBed.runInInjectionContext(() => new SettingsEditor());

      await devices.switchLog(true, editor);
      expect(harness.stored().bluetooth_log).toBeTrue();
      expect(enable.calls.count()).toBe(1);

      await devices.switchLog(false, editor);
      expect(harness.stored().bluetooth_log).toBeFalse();
      expect(disable.calls.count()).toBe(1);
    });
  });

  describe('with two scales', () => {
    beforeEach(() => given(TWO_SCALES));

    it('only disconnects the connected scale from the device menu, both keep their roles', async () => {
      harness.bluetooth.getScale.and.returnValue({
        device_id: F,
      } as BluetoothScale);

      expect(await devices.disconnect(BluetoothTypes.SCALE)).toBeTrue();

      expect(steps).toEqual([`leaveScale ${F} (scale_id ${E})`]);
      expect(harness.stored().scale_setups).toEqual(
        TWO_SCALES.scale_setups as never,
      );
      expect(harness.stored().scale_id).toBe(E);
    });

    it('says so when the connected scale could not be left', async () => {
      harness.bluetooth.getScale.and.returnValue({
        device_id: F,
      } as BluetoothScale);
      harness.bluetooth.leaveScale.and.rejectWith(new Error('gone'));

      expect(await devices.disconnect(BluetoothTypes.SCALE)).toBeTrue();

      expect(harness.showMessage.calls.mostRecent().args[0]).toBe(
        'BLUETOOTH_DISCONNECT_FAILED',
      );
    });

    it('forgets the connected scale and then connects the one left over', async () => {
      harness.bluetooth.getScale.and.returnValue({
        device_id: E,
      } as BluetoothScale);

      expect(await devices.forget(BluetoothTypes.SCALE, E)).toBeTrue();

      expect(steps).toEqual([
        `disconnect ${E} (scale_id ${E})`,
        `connectScale ${F} LUNAR (scale_id ${F})`,
      ]);
      expect(harness.stored().scale_setups).toEqual([
        { id: F, role: 'all' },
      ] as never);
      expect(
        harness.stored().known_bluetooth_devices.map((each) => each.id),
      ).toEqual([F]);
    });

    it('forgets the scale with a role that is not connected and undoes it', async () => {
      harness.bluetooth.getScale.and.returnValue({
        device_id: E,
      } as BluetoothScale);
      const before = devices.inUseState(BluetoothTypes.SCALE);
      const entry = devices.known(BluetoothTypes.SCALE, F);

      expect(await devices.forget(BluetoothTypes.SCALE, F)).toBeTrue();
      const after = devices.inUseState(BluetoothTypes.SCALE);

      expect(steps).toEqual([`disconnectById ${F} (scale_id ${E})`]);
      expect(harness.stored().scale_setups).toEqual([{ id: E, role: 'all' }]);
      expect(
        harness.stored().known_bluetooth_devices.map((each) => each.id),
      ).toEqual([E]);

      await devices.restore(entry, before, after);
      expect(harness.stored().scale_setups).toEqual(
        TWO_SCALES.scale_setups as never,
      );
      expect(
        harness.stored().known_bluetooth_devices.map((each) => each.id),
      ).toEqual([E, F]);
    });

    it('gives both scales their own values back when forgetting one is undone', async () => {
      const editor = TestBed.runInInjectionContext(() => new SettingsEditor());
      await editor.change({
        bluetooth_scale_stay_connected: true,
        bluetooth_command_delay: 120,
        bluetooth_scale_acaia_connection_mode: 'V2',
        acaia_heartbeat_command_delay: 700,
        scale_setups: [
          { id: E, role: 'all' },
          {
            id: F,
            role: 'filter',
            stay_connected: false,
            command_delay: 300,
            acaia_mode: 'V3',
            acaia_heartbeat: 500,
          },
        ],
      });
      const values = () =>
        [E, F].map((id) => setupValues(harness.stored(), id));
      const before = values();
      const scales = devices.inUseState(BluetoothTypes.SCALE);
      const entry = devices.known(BluetoothTypes.SCALE, E);

      expect(await devices.forget(BluetoothTypes.SCALE, E)).toBeTrue();
      // The scale left over is for everything, so its values are the global ones.
      expect(harness.stored().bluetooth_command_delay).toBe(300);

      expect(
        await devices.restore(
          entry,
          scales,
          devices.inUseState(BluetoothTypes.SCALE),
        ),
      ).toBeTrue();
      expect(values()).toEqual(before);
    });

    it('keeps a value of the other scale that was changed while the undo was offered', async () => {
      const editor = TestBed.runInInjectionContext(() => new SettingsEditor());
      const before = devices.inUseState(BluetoothTypes.SCALE);
      const entry = devices.known(BluetoothTypes.SCALE, F);
      expect(await devices.forget(BluetoothTypes.SCALE, F)).toBeTrue();
      const after = devices.inUseState(BluetoothTypes.SCALE);
      await editor.change({ bluetooth_scale_acaia_connection_mode: 'V1' });

      expect(await devices.restore(entry, before, after)).toBeTrue();

      expect(harness.stored().bluetooth_scale_acaia_connection_mode).toBe('V1');
      expect(harness.stored().scale_setups).toEqual(
        TWO_SCALES.scale_setups as never,
      );
    });

    it('leaves the scales as they are when forgetting a device of another kind is undone', async () => {
      const thermometer: IKnownBluetoothDevice = {
        ...scale('T1'),
        kind: BluetoothTypes.TEMPERATURE,
        type: 'MEATER',
      };
      const editor = TestBed.runInInjectionContext(() => new SettingsEditor());
      await editor.change((current) => ({
        known_bluetooth_devices: [
          ...(current.known_bluetooth_devices as IKnownBluetoothDevice[]),
          thermometer,
        ],
      }));
      const scales = devices.inUseState(BluetoothTypes.TEMPERATURE);

      expect(await devices.forget(BluetoothTypes.TEMPERATURE, 'T1')).toBeTrue();
      const after = devices.inUseState(BluetoothTypes.TEMPERATURE);
      // Changed while the undo was offered.
      await editor.change({ bluetooth_command_delay: 400 });

      expect(await devices.restore(thermometer, scales, after)).toBeTrue();
      expect(
        harness.stored().known_bluetooth_devices.map((each) => each.id),
      ).toEqual([E, F, 'T1']);
      expect(harness.stored().bluetooth_command_delay).toBe(400);
    });

    it('keeps the connected scale listed when it could not be disconnected', async () => {
      harness.bluetooth.getScale.and.returnValue({
        device_id: E,
      } as BluetoothScale);
      harness.bluetooth.disconnect.and.resolveTo(false);

      expect(await devices.forget(BluetoothTypes.SCALE, E)).toBeFalse();

      expect(harness.bluetooth.connectScale.calls.any()).toBeFalse();
      expect(harness.stored().scale_setups).toEqual(
        TWO_SCALES.scale_setups as never,
      );
      expect(harness.stored().known_bluetooth_devices.length).toBe(2);
    });

    it('keeps a value of the other scale still being saved when the connected scale is forgotten', async () => {
      harness.bluetooth.getScale.and.returnValue({
        device_id: E,
      } as BluetoothScale);
      const editor = TestBed.runInInjectionContext(() => new SettingsEditor());

      const changed = editor.change(
        scaleValuesPatch(editor.settings(), F, { command_delay: 500 }),
      );
      const forgotten = devices.forget(BluetoothTypes.SCALE, E);

      expect(await changed).toBeTrue();
      expect(await forgotten).toBeTrue();
      expect(harness.stored().scale_setups).toEqual([{ id: F, role: 'all' }]);
      expect(harness.stored().bluetooth_command_delay).toBe(500);
    });

    it('keeps a forgotten scale out of a role change made while it is still being saved', async () => {
      harness.bluetooth.getScale.and.returnValue({
        device_id: E,
      } as BluetoothScale);
      const editor = TestBed.runInInjectionContext(() => new SettingsEditor());

      const forgotten = devices.forget(BluetoothTypes.SCALE, F);
      const changed = editor.change((current) =>
        rolePatch(current, E, 'filter'),
      );

      expect(await forgotten).toBeTrue();
      expect(await changed).toBeTrue();
      expect(harness.stored().scale_setups.map((each) => each.id)).toEqual([E]);
    });

    it('keeps a name still being saved when another scale is forgotten', async () => {
      harness.bluetooth.getScale.and.returnValue({
        device_id: E,
      } as BluetoothScale);

      const renamed = devices.rename(BluetoothTypes.SCALE, E, 'Kitchen');
      const forgotten = devices.forget(BluetoothTypes.SCALE, F);

      expect(await renamed).toBeTrue();
      expect(await forgotten).toBeTrue();
      expect(harness.stored().known_bluetooth_devices).toEqual([
        { ...scale(E), label: 'Kitchen' },
      ] as never);
      expect(harness.stored().scale_setups).toEqual([{ id: E, role: 'all' }]);
    });

    it('connects one of two scales with its own type', () => {
      devices.connectScaleNow(F);

      expect(steps).toEqual([`connectScale ${F} LUNAR (scale_id ${E})`]);
    });
  });

  describe('with a second scale for the drink', () => {
    const G = 'AA:BB:CC:DD:EE:10';
    const H = 'AA:BB:CC:DD:EE:11';
    const ENTRY = { id: G, command_delay: 200 };

    beforeEach(() =>
      given({
        ...TWO_SCALES,
        known_bluetooth_devices: [scale(E), scale(F), scale(G), scale(H)],
        drink_scale: ENTRY,
      }),
    );

    /** The entry as its JSON keeps it, without the values that are not set. */
    function entry(): unknown {
      return JSON.parse(JSON.stringify(harness.stored().drink_scale));
    }

    /** The chooser closes as if it had connected `id`. */
    function found(id: string): void {
      harness.modal.onWillDismiss.and.resolveTo({
        data: { added: { id, type: 'LUNAR', title: 'LUNAR' } },
      });
    }

    it('forgets its entry with it and brings it back on undo', async () => {
      const before = devices.forgetState(BluetoothTypes.SCALE);
      const device = devices.known(BluetoothTypes.SCALE, G);

      expect(await devices.forget(BluetoothTypes.SCALE, G)).toBeTrue();
      const after = devices.forgetState(BluetoothTypes.SCALE);
      expect(harness.stored().drink_scale).toBeUndefined();

      await devices.restore(device, before, after);
      expect(entry()).toEqual(ENTRY);
      expect(harness.stored().scale_setups).toEqual(
        TWO_SCALES.scale_setups as never,
      );
    });

    it('forgets the entry of a scale that has a role as well', async () => {
      await devices.setDrinkScale(E);

      expect(await devices.forget(BluetoothTypes.SCALE, E)).toBeTrue();

      expect(harness.stored().drink_scale).toBeUndefined();
      expect(harness.stored().scale_setups).toEqual([{ id: F, role: 'all' }]);
    });

    it('keeps it when another device is forgotten', async () => {
      await devices.forget(BluetoothTypes.SCALE, F);
      await devices.forget(BluetoothTypes.PRESSURE, G);

      expect(entry()).toEqual(ENTRY);
    });

    it('keeps one chosen while the undo of forgetting was offered', async () => {
      const before = devices.forgetState(BluetoothTypes.SCALE);
      const device = devices.known(BluetoothTypes.SCALE, G);
      await devices.forget(BluetoothTypes.SCALE, G);
      const after = devices.forgetState(BluetoothTypes.SCALE);
      await devices.setDrinkScale(H);

      await devices.restore(device, before, after);

      expect(harness.stored().drink_scale.id).toBe(H);
    });

    it('chooses another one without connecting it, and takes that back', async () => {
      const undo = await devices.setDrinkScale(H);

      expect(entry()).toEqual({
        id: H,
      });
      expect(steps).toEqual([]);

      expect(await undo()).toBeTrue();
      expect(entry()).toEqual(ENTRY);
    });

    it('chooses none, and takes that back', async () => {
      const undo = await devices.setDrinkScale(undefined);
      expect(harness.stored().drink_scale).toBeUndefined();

      await undo();
      expect(entry()).toEqual(ENTRY);
    });

    it('does not take a later choice back', async () => {
      const undo = await devices.setDrinkScale(H);
      await devices.setDrinkScale(E);

      await undo();

      expect(harness.stored().drink_scale.id).toBe(E);
    });

    it('does not take the scale for filter', async () => {
      expect(await devices.setDrinkScale(F)).toBeUndefined();

      expect(entry()).toEqual(ENTRY);
    });

    it('stores the scale the search found and connects the one from before again', async () => {
      // Connected is the scale for filter, not the one stored as in use.
      harness.bluetooth.getScale.and.returnValue({
        device_id: F,
      } as BluetoothScale);
      found(H);

      expect(await devices.searchDrinkScale()).toBeDefined();

      expect(harness.stored().drink_scale.id).toBe(H);
      expect(harness.stored().scale_id).toBe(E);
      expect(harness.stored().scale_setups).toEqual(
        TWO_SCALES.scale_setups as never,
      );
      expect(steps).toEqual([
        `endScaleTrial (scale_id ${E})`,
        `leaveScale ${H} (scale_id ${E})`,
        `connectScale ${F} LUNAR (scale_id ${E})`,
      ]);
    });

    it('does not take the scale for filter when the search found that', async () => {
      found(F);

      expect(await devices.searchDrinkScale()).toBeUndefined();

      expect(entry()).toEqual(ENTRY);
      expect(steps.at(-1)).toBe(`connectScale ${E} LUNAR (scale_id ${E})`);
    });

    it('stores nothing when the search was closed', async () => {
      expect(await devices.searchDrinkScale()).toBeUndefined();

      expect(entry()).toEqual(ENTRY);
      expect(steps).toEqual([]);
    });
  });

  describe('undoing forgetting the device in use', () => {
    const POPSICLE = {
      kind: BluetoothTypes.PRESSURE,
      type: 'POPSICLE',
      id: 'P1',
      name: 'Popsicle',
      label: '',
      last_connected: 100,
      platform: 'android' as const,
    };

    beforeEach(() =>
      given({
        pressure_id: 'P1',
        pressure_type: 'POPSICLE',
        known_bluetooth_devices: [POPSICLE],
      } as Partial<ISettings>),
    );

    async function forgetPopsicle() {
      const before = devices.inUseState(BluetoothTypes.PRESSURE);
      const entry = devices.known(BluetoothTypes.PRESSURE, 'P1');
      expect(await devices.forget(BluetoothTypes.PRESSURE, 'P1')).toBeTrue();
      expect(harness.stored().pressure_id).toBe('');
      return {
        before,
        entry,
        after: devices.inUseState(BluetoothTypes.PRESSURE),
      };
    }

    it('makes it the device in use again, so that it connects on the next start', async () => {
      const { before, entry, after } = await forgetPopsicle();

      expect(await devices.restore(entry, before, after)).toBeTrue();

      expect(harness.stored().pressure_id).toBe('P1');
      expect(harness.stored().pressure_type).toBe('POPSICLE');
      expect(harness.stored().known_bluetooth_devices).toEqual([
        POPSICLE,
      ] as never);
      // It stays disconnected until then.
      expect(harness.bluetooth.disconnectById.calls.count()).toBe(1);
    });

    it('keeps a device connected in the meantime in use', async () => {
      const { before, entry, after } = await forgetPopsicle();
      const editor = TestBed.runInInjectionContext(() => new SettingsEditor());
      await editor.change({ pressure_id: 'P2' });

      await devices.restore(entry, before, after);

      expect(harness.stored().pressure_id).toBe('P2');
      expect(
        harness.stored().known_bluetooth_devices.map((each) => each.id),
      ).toEqual(['P1']);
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
    it(`forgets a ${id} that is not connected before it stops its connecting`, async () => {
      await given({ [id]: 'device-1' });
      let storedWhenDisconnected: unknown;
      harness.bluetooth.disconnectById.and.callFake(() => {
        storedWhenDisconnected = harness.stored()[id];
        return Promise.resolve();
      });

      await devices.disconnect(type);

      expect(harness.bluetooth[disconnect].calls.any()).toBeFalse();
      expect(harness.stored()[id]).toBe('');
      // Ends a native connecting that still waits for the forgotten device.
      expect(harness.bluetooth.disconnectById.calls.allArgs()).toEqual([
        ['device-1', type],
      ]);
      // Forgotten first, so that the reconnect chain ends.
      expect(storedWhenDisconnected).toBe('');
    });
  }
});
