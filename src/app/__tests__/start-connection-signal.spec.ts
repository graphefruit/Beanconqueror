import { Settings } from '../../classes/settings/settings';
import { DeviceState } from '../../stores/devices/device-state';
import { useRunningClock } from '../../test-utils/fake-clock';
import { AppComponent } from '../app.component';

interface StartConnection {
  __connectSavedDevicesAtStart(): Promise<void>;
}

/** The app component with the Bluetooth service stubbed; `scan` stands in for the start scan. */
function app(scan: () => Promise<boolean>) {
  const deviceState = new DeviceState();
  const settings = Object.assign(new Settings(), {
    scale_id: 'AA:BB:CC:DD:EE:01',
  });
  const autoConnectScale = jasmine.createSpy('autoConnectScale');
  const component = Object.assign(Object.create(AppComponent.prototype), {
    deviceState,
    uiSettingsStorage: { getSettings: () => settings },
    uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
    platform: { is: () => false },
    bleManager: {
      findDeviceWithDirectIds: scan,
      autoConnectScale,
    },
  }) as StartConnection;
  return { component, deviceState, autoConnectScale };
}

describe('AppComponent start connection signal', () => {
  useRunningClock();

  it('is on while the saved devices are searched and connected, then off', async () => {
    let finishScan: (found: boolean) => void = () => undefined;
    const { component, deviceState, autoConnectScale } = app(
      () => new Promise<boolean>((resolve) => (finishScan = resolve)),
    );

    const start = component.__connectSavedDevicesAtStart();
    expect(deviceState.startConnectionRunning()).toBeTrue();

    finishScan(true);
    await start;

    expect(autoConnectScale).toHaveBeenCalledTimes(1);
    expect(deviceState.startConnectionRunning()).toBeFalse();
  });

  it('is off again when the start connection fails', async () => {
    const { component, deviceState } = app(() => Promise.resolve(false));
    const failing = Object.assign(component, {
      __connectPressureDevice: () => {
        throw new Error('Bluetooth stack gone');
      },
    });

    await expectAsync(failing.__connectSavedDevicesAtStart()).toBeRejected();

    expect(deviceState.startConnectionRunning()).toBeFalse();
  });
});
