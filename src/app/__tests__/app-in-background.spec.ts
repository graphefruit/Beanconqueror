import { App } from '@capacitor/app';

import { Settings } from '../../classes/settings/settings';
import { BrewRecordings } from '../../stores/brews/brew-recordings';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../test-utils/fake-clock';
import { AppComponent } from '../app.component';

const DEVICES = ['', 'PressureDevice', 'TemperatureDevice'];
/** By then every scale has stopped its timer. */
const STOPPED_MS = 2000;

/** What the app does with its devices and its database while another one is in front. */
describe('AppComponent in the background', () => {
  const brew = {};
  let recordings: BrewRecordings;
  let bleManager: Record<string, jasmine.Spy>;
  let grinder: Record<'pause' | 'resume', jasmine.Spy>;
  let readStorage: jasmine.Spy;
  /** What the Bluetooth service is told: while the app counts as active, it looks for a device that is lost. */
  let isActive: boolean;
  /** The same at the moment the scale was let go of. */
  let wasActive: boolean | undefined;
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
    grinder = jasmine.createSpyObj<typeof grinder>('GrinderConnection', [
      'pause',
      'resume',
    ]);
    isActive = true;
    wasActive = undefined;
    bleManager['disconnect'].and.callFake(() => (wasActive = isActive));
    const settings = Object.assign(new Settings(), {
      scale_id: 'scale',
      pressure_id: 'pressure',
      temperature_id: 'thermometer',
    });
    const app = Object.assign(Object.create(AppComponent.prototype), {
      bleManager,
      grinder,
      recordings,
      platform: { is: (name: string) => name === platform },
      uiHelper: {
        setActualAppState: (active: boolean) => (isActive = active),
      },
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
    installFakeClock();
  });

  afterEach(async () => {
    uninstallFakeClock();
    await App.removeAllListeners();
  });

  it('lets go of its devices at once without a brew, and asks for them when it is back', () => {
    show(false);
    expect(letGoOf()).toEqual([1, 1, 1]);
    expect(wasActive).withContext('they go on purpose').toBeFalse();
    show(true);
    expect(askedFor()).toEqual([1, 1, 1]);
    expect(isActive).toBeTrue();
  });

  it('lets go of those of a brew once it is over, also when it was sent there twice', async () => {
    recordings.note(brew, true);
    show(false);
    show(false);
    expect(letGoOf()).toEqual([0, 0, 0]);
    expect(isActive).withContext('a lost one is looked for').toBeTrue();

    recordings.note(brew, false);
    await advance(STOPPED_MS);
    expect(letGoOf()).toEqual([1, 1, 1]);
    expect(wasActive).withContext('they go on purpose').toBeFalse();
    show(true);
    expect(askedFor()).toEqual([1, 1, 1]);
  });

  it('tells the connection of the grinder at once, also while a brew runs', () => {
    recordings.note(brew, true);
    show(false);
    expect(grinder.pause).toHaveBeenCalledTimes(1);
    expect(grinder.resume).not.toHaveBeenCalled();
    show(true);
    expect(grinder.resume).toHaveBeenCalledTimes(1);
  });

  it('keeps those of a brew that is over only when the app is back', async () => {
    recordings.note(brew, true);
    show(false);
    show(true);
    recordings.note(brew, false);
    await advance(STOPPED_MS);
    expect(letGoOf()).toEqual([0, 0, 0]);
    expect(askedFor()).toEqual([0, 0, 0]);
  });

  describe('while the scale of a brew that is over still stops its timer', () => {
    beforeEach(() => {
      recordings.note(brew, true);
      show(false);
      recordings.note(brew, false);
      expect(letGoOf()).toEqual([0, 0, 0]);
    });

    it('keeps its devices when it is back by then', async () => {
      show(true);
      await advance(STOPPED_MS);
      expect(letGoOf()).toEqual([0, 0, 0]);
      expect(askedFor()).toEqual([0, 0, 0]);
    });

    it('keeps them for another brew that begins, until that is over', async () => {
      const another = {};
      recordings.note(another, true);
      await advance(STOPPED_MS);
      expect(letGoOf()).toEqual([0, 0, 0]);

      recordings.note(another, false);
      await advance(STOPPED_MS);
      expect(letGoOf()).toEqual([1, 1, 1]);
    });
  });

  it('reads from its database when it is back on an iPhone, which breaks the connection to it', () => {
    platform = 'ios';
    show(true);
    expect(readStorage).toHaveBeenCalledTimes(1);
  });
});
