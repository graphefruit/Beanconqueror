import { App } from '@capacitor/app';

import { Settings } from '../../classes/settings/settings';
import { BrewRecordings } from '../../stores/brews/brew-recordings';
import { AppComponent } from '../app.component';

const DEVICES = ['', 'PressureDevice', 'TemperatureDevice'];

/** What the app does with its devices and its database while another one is in front. */
describe('AppComponent in the background', () => {
  const brew = {};
  let recordings: BrewRecordings;
  let bleManager: Record<string, jasmine.Spy>;
  let readStorage: jasmine.Spy;
  let platform: 'android' | 'ios';
  let hidden: jasmine.Spy;

  const letGoOf = () =>
    DEVICES.map((name) => bleManager[`disconnect${name}`].calls.count());
  const askedFor = () =>
    ['Scale', ...DEVICES.slice(1)].map((name) =>
      bleManager[`autoConnect${name}`].calls.count(),
    );
  /** The phone shows this app, or another one, as the browser tells it. */
  function show(shown: boolean): void {
    hidden.and.returnValue(!shown);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(async () => {
    hidden = spyOnProperty(document, 'hidden').and.returnValue(false);
    platform = 'android';
    recordings = new BrewRecordings();
    readStorage = jasmine.createSpy('get').and.resolveTo([]);
    bleManager = {
      ...jasmine.createSpyObj<Record<string, jasmine.Spy>>('Bluetooth', [
        'disconnect',
        'disconnectPressureDevice',
        'disconnectTemperatureDevice',
        'disconnectRefractometerDevice',
        'autoConnectScale',
        'autoConnectPressureDevice',
        'autoConnectTemperatureDevice',
        'autoConnectRefractometerDevice',
      ]),
      scaleTarget: jasmine.createSpy('scaleTarget').and.returnValue('scale'),
    };
    const settings = Object.assign(new Settings(), {
      scale_id: 'scale',
      pressure_id: 'pressure',
      temperature_id: 'thermometer',
    });
    const app = Object.assign(Object.create(AppComponent.prototype), {
      bleManager,
      recordings,
      platform: { is: (name: string) => name === platform },
      uiHelper: { setActualAppState: () => undefined },
      uiLog: { log: () => undefined },
      uiSettingsStorage: { getSettings: () => settings },
      uiStorage: { get: readStorage },
    }) as Record<
      '__attachOnDevicePause' | '__attachOnDeviceResume',
      () => void
    >;
    // The first call loads the plugin, the last one comes after those of the app.
    await App.addListener('pause', () => undefined);
    app.__attachOnDevicePause();
    app.__attachOnDeviceResume();
    await App.addListener('pause', () => undefined);
  });

  afterEach(() => App.removeAllListeners());

  it('lets go of its devices at once without a brew, and asks for them when it is back', () => {
    show(false);
    expect(letGoOf()).toEqual([1, 1, 1]);
    show(true);
    expect(askedFor()).toEqual([1, 1, 1]);
  });

  it('lets go of those of a brew once it is over, also when it was sent there twice', () => {
    recordings.note(brew, true);
    show(false);
    show(false);
    expect(letGoOf()).toEqual([0, 0, 0]);

    recordings.note(brew, false);
    expect(letGoOf()).toEqual([1, 1, 1]);
    show(true);
    expect(askedFor()).toEqual([1, 1, 1]);
  });

  it('keeps those of a brew that is over only when the app is back', () => {
    recordings.note(brew, true);
    show(false);
    show(true);
    recordings.note(brew, false);
    expect(letGoOf()).toEqual([0, 0, 0]);
    expect(askedFor()).toEqual([0, 0, 0]);
  });

  it('reads from its database when it is back on an iPhone, which breaks the connection to it', () => {
    platform = 'ios';
    show(true);
    expect(readStorage).toHaveBeenCalledTimes(1);
  });
});
