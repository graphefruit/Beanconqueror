import { BluetoothTypes, ScaleType } from '../../classes/devices';
import { Settings } from '../../classes/settings/settings';
import { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import { AppComponent } from '../app.component';

type ConnectMethod =
  | '__connectSmartScale'
  | '__pauseScale'
  | '__resumeScale'
  | '__connectPressureDevice'
  | '__connectTemperatureDevice'
  | '__connectRefractometerDevice';

const LABEL = 'Grandma’s kitchen scale';
const NOW = 1_800_000_000;

/**
 * The app component with the connection of a saved device stubbed: each
 * `autoConnect*` call is recorded, its success callback can be called like
 * the chain of the service does on every reconnect.
 */
function app(settings: Settings, platform = 'android') {
  const calls: { type: string; id: string; success: () => void }[] = [];
  const autoConnect = (
    type: string,
    id: string,
    _scan: boolean,
    success: () => void,
  ) => calls.push({ type, id, success });
  let target = settings.scale_id;
  const device = { device_name: 'LUNAR-123', device_id: settings.scale_id };
  const writes: IKnownBluetoothDevice[][] = [];
  const log = jasmine.createSpyObj('UILog', ['log', 'info', 'error']);
  const analytics = jasmine.createSpyObj('UIAnalytics', [
    'trackEvent',
    'trackBulkContentImpressions',
  ]);
  const component = Object.assign(Object.create(AppComponent.prototype), {
    uiSettingsStorage: { getSettings: () => settings },
    deviceState: { scaleSearch: () => undefined },
    uiLog: log,
    uiAnalytics: analytics,
    platform: { is: (name: string) => name === platform },
    settingsStore: {
      update: (change: (draft: Settings) => void) => {
        const before = JSON.stringify(settings.known_bluetooth_devices);
        change(settings);
        if (JSON.stringify(settings.known_bluetooth_devices) !== before) {
          writes.push(structuredClone(settings.known_bluetooth_devices));
        }
        return Promise.resolve(true);
      },
    },
    bleManager: {
      // With one scale the app wants the stored one.
      scaleTarget: () => target,
      useScale: jasmine
        .createSpy('useScale')
        .and.callFake((id: string) => (target = id)),
      disconnect: jasmine.createSpy('disconnect'),
      autoConnectScale: autoConnect,
      autoConnectPressureDevice: autoConnect,
      autoConnectTemperatureDevice: autoConnect,
      autoConnectRefractometerDevice: autoConnect,
      getScale: () => device,
      getPressureDevice: () => device,
      getTemperatureDevice: () => device,
      getRefractometerDevice: () => undefined,
    },
  }) as Record<ConnectMethod, (coldStart?: boolean) => void> & {
    bleManager: { useScale: jasmine.Spy; disconnect: jasmine.Spy };
    deviceState: {
      scaleSearch: () => { id: string; state: string } | undefined;
    };
  };
  return { component, calls, writes, log, analytics };
}

function withScale(list: IKnownBluetoothDevice[] = []): Settings {
  return Object.assign(new Settings(), {
    scale_id: 'AA:BB:CC:DD:EE:01',
    scale_type: ScaleType.LUNAR,
    pressure_id: 'AA:BB:CC:DD:EE:02',
    temperature_id: 'AA:BB:CC:DD:EE:03',
    refractometer_id: 'AA:BB:CC:DD:EE:04',
    known_bluetooth_devices: list,
  });
}

describe('AppComponent known devices at the start', () => {
  beforeEach(() =>
    jasmine
      .clock()
      .install()
      .mockDate(new Date(NOW * 1000)),
  );
  afterEach(() => jasmine.clock().uninstall());

  it('notes the first connection after a cold start', () => {
    const settings = withScale();
    const { component, calls, writes } = app(settings);

    component.__connectSmartScale(true);
    calls[0].success();

    expect(writes).toEqual([
      [
        {
          kind: BluetoothTypes.SCALE,
          type: ScaleType.LUNAR,
          id: 'AA:BB:CC:DD:EE:01',
          name: 'LUNAR-123',
          label: '',
          last_connected: NOW,
          platform: 'android',
        },
      ],
    ]);
  });

  it('notes each kind with the id as saved and the platform', () => {
    const settings = withScale();
    const { component, calls } = app(settings, 'ios');

    component.__connectPressureDevice(true);
    component.__connectTemperatureDevice(true);
    component.__connectRefractometerDevice(true);
    calls.forEach((call) => call.success());

    expect(
      settings.known_bluetooth_devices.map((d) => [
        d.kind,
        d.id,
        d.name,
        d.platform,
      ]),
    ).toEqual([
      [BluetoothTypes.PRESSURE, 'AA:BB:CC:DD:EE:02', 'LUNAR-123', 'ios'],
      [BluetoothTypes.TEMPERATURE, 'AA:BB:CC:DD:EE:03', 'LUNAR-123', 'ios'],
      [BluetoothTypes.TDS, 'AA:BB:CC:DD:EE:04', '', 'ios'],
    ]);
  });

  it('writes nothing on later connections of the same chain', () => {
    const settings = withScale();
    const { component, calls, writes } = app(settings);

    component.__connectSmartScale(true);
    calls[0].success();
    jasmine.clock().mockDate(new Date((NOW + 3600) * 1000));
    calls[0].success();

    expect(writes.length).toBe(1);
    expect(settings.known_bluetooth_devices[0].last_connected).toBe(NOW);
  });

  it('writes nothing on the connection after a resume', () => {
    const settings = withScale();
    const { component, calls, writes } = app(settings);

    // The resume and every other caller connect without the cold start.
    component.__connectSmartScale();
    calls[0].success();

    expect(writes).toEqual([]);
  });

  it('writes nothing when the device connected minutes ago', () => {
    const settings = withScale([
      {
        kind: BluetoothTypes.SCALE,
        type: ScaleType.LUNAR,
        id: 'AA:BB:CC:DD:EE:01',
        name: 'LUNAR-123',
        label: '',
        last_connected: NOW - 60,
        platform: 'android',
      },
    ]);
    const { component, calls, writes } = app(settings);

    component.__connectSmartScale(true);
    calls[0].success();

    expect(writes).toEqual([]);
  });

  it('never logs or tracks the label the user gave the device', async () => {
    const settings = withScale([
      {
        kind: BluetoothTypes.SCALE,
        type: ScaleType.LUNAR,
        id: 'AA:BB:CC:DD:EE:01',
        name: 'LUNAR-123',
        label: LABEL,
        last_connected: 0,
        platform: 'android',
      },
    ]);
    const { component, calls, writes, log, analytics } = app(settings);

    component.__connectSmartScale(true);
    calls[0].success();
    await Promise.resolve();

    expect(writes[0][0].label).toBe(LABEL);
    const said = JSON.stringify([
      log.log.calls.allArgs(),
      log.info.calls.allArgs(),
      log.error.calls.allArgs(),
      analytics.trackEvent.calls.allArgs(),
      analytics.trackBulkContentImpressions.calls.allArgs(),
    ]);
    expect(said).not.toContain(LABEL);
  });

  it('logs a failed write without the list', async () => {
    const settings = withScale();
    const { component, calls, log } = app(settings);
    Object.assign(component, {
      settingsStore: { update: () => Promise.reject(new Error('full')) },
    });

    component.__connectSmartScale(true);
    calls[0].success();
    await Promise.resolve();
    await Promise.resolve();

    expect(log.error).toHaveBeenCalledWith(
      'Known Bluetooth device not noted',
      jasmine.any(Error),
    );
  });
});

describe('AppComponent with two scales', () => {
  const E = 'AA:BB:CC:DD:EE:0E';
  const F = 'AA:BB:CC:DD:EE:0F';

  function twoScales(): Settings {
    const scale = (id: string, type: ScaleType): IKnownBluetoothDevice => ({
      kind: BluetoothTypes.SCALE,
      type,
      id,
      name: '',
      label: '',
      last_connected: NOW,
      platform: 'android',
    });
    return Object.assign(
      withScale([scale(E, ScaleType.LUNAR), scale(F, ScaleType.BOKOOSCALE)]),
      {
        scale_id: E,
        scale_type: ScaleType.LUNAR,
        bluetooth_scale_stay_connected: true,
        scale_setups: [
          { id: E, role: 'espresso', stay_connected: false },
          { id: F, role: 'all' },
        ],
      },
    );
  }

  it('connects the scale for everything on start, with its type, and wants it', () => {
    const { component, calls } = app(twoScales());

    component.__connectSmartScale(true);

    expect(component.bleManager.useScale).toHaveBeenCalledWith(F);
    expect(calls.map((call) => [call.type, call.id])).toEqual([
      [ScaleType.BOKOOSCALE, F],
    ]);
  });

  it('leaves the scale a brew already looks for during the start', () => {
    const { component, calls } = app(twoScales());
    component.deviceState.scaleSearch = () => ({ id: E, state: 'searching' });

    component.__connectSmartScale(true);

    expect(component.bleManager.useScale).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('disconnects on pause only the scale in use, by its own "stay connected"', () => {
    const settings = twoScales();
    const { component, calls } = app(settings);

    // The scale for everything stays by the global setting.
    component.bleManager.useScale(F);
    component.__pauseScale();
    component.__resumeScale();
    expect(component.bleManager.disconnect).not.toHaveBeenCalled();
    expect(calls).toEqual([]);

    // The scale for espresso goes by its own setting, and comes back on resume.
    component.bleManager.useScale(E);
    component.__pauseScale();
    component.__resumeScale();
    expect(component.bleManager.disconnect).toHaveBeenCalledOnceWith(E, false);
    expect(calls.map((call) => [call.type, call.id])).toEqual([
      [ScaleType.LUNAR, E],
    ]);
  });

  it('never connects the second scale for the drink on start or resume', () => {
    const settings = twoScales();
    settings.known_bluetooth_devices.push({
      ...settings.known_bluetooth_devices[0],
      id: 'AA:BB:CC:DD:EE:10',
    });
    settings.drink_scale = { id: 'AA:BB:CC:DD:EE:10' };
    const { component, calls } = app(settings);

    component.__connectSmartScale(true);
    component.bleManager.useScale(E);
    component.__pauseScale();
    component.__resumeScale();

    expect(calls.map((call) => call.id)).toEqual([F, E]);
  });
});
