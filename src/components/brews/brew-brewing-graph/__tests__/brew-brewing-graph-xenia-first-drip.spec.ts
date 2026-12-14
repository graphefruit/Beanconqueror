import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { XeniaParams } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * A Xenia can run a script of its own at the first drip. It starts when the
 * scale sees the first drip, or, without a scale, when the first drip time is
 * set by hand; every start is written to the brew's notes.
 */
describe('BrewBrewingGraphComponent Xenia script at the first drip', () => {
  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let settings: Settings;
  let startScript: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let deviceType: PreparationDeviceType;
  let scale: object | null;
  let xenia: { startScript: jasmine.Spy; scriptList?: unknown[] };

  beforeEach(() => {
    data = new Brew();
    data.brew_time = 7;
    data.brew_time_milliseconds = 450;
    data.preparationDeviceBrew.params = new XeniaParams();
    data.preparationDeviceBrew.params.scriptStartId = 1;
    data.preparationDeviceBrew.params.scriptAtFirstDripId = 4;
    settings = new Settings();
    settings.brew_milliseconds = false;
    deviceType = PreparationDeviceType.XENIA;
    scale = null;
    startScript = jasmine.createSpy('startScript').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast');
    xenia = {
      startScript,
      scriptList: [
        { INDEX: 3, TITLE: 'Bloom' },
        { INDEX: 4, TITLE: 'Long pull' },
      ],
    };
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        settings,
        brewComponent: {
          brewBrewingPreparationDeviceEl: {
            preparationDeviceConnected: () => true,
            getPreparationDeviceType: () => deviceType,
            preparationDevice: xenia,
          },
        },
        platform: { is: () => true },
        bleManager: { getScale: () => scale },
        translate: { instant: (_key: string) => _key },
        uiToast: { showInfoToast },
        uiLog: jasmine.createSpyObj('UILog', ['log']),
      },
    );
  });

  it('starts the script when the first drip is seen and notes it with its name', () => {
    component.setFirstDripFromMachine();

    expect(startScript).toHaveBeenCalledOnceWith(4);
    expect(data.note).toBe('7: First drip script - Long pull (4)');
  });

  it('adds the start to notes already written, with milliseconds when they are shown', () => {
    data.note = 'Sweet';
    settings.brew_milliseconds = true;

    component.setFirstDripFromMachine();

    expect(data.note).toBe('Sweet\r\n7.450: First drip script - Long pull (4)');
  });

  it('names the general scripts by their translation', () => {
    data.preparationDeviceBrew.params.scriptAtFirstDripId = 2;

    component.setFirstDripFromMachine();

    expect(data.note).toBe(
      '7: First drip script - PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_2 (2)',
    );
  });

  it('notes an unknown script when the machine lists no scripts', () => {
    xenia.scriptList = undefined;

    component.setFirstDripFromMachine();

    expect(data.note).toBe('7: First drip script - Script not found (4)');
  });

  it('tells when the machine does not start the script', async () => {
    startScript.and.rejectWith('busy');

    component.setFirstDripFromMachine();
    await new Promise((_resolve) => setTimeout(_resolve));

    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
    );
  });

  it('starts nothing without a script at the start of the brew', () => {
    data.preparationDeviceBrew.params.scriptStartId = 0;

    component.setFirstDripFromMachine();
    component.coffeeFirstDripTimeChanged(undefined);

    expect(startScript).not.toHaveBeenCalled();
    expect(data.note).toBe('');
  });

  it('starts nothing on another machine', () => {
    deviceType = PreparationDeviceType.METICULOUS;

    component.setFirstDripFromMachine();

    expect(startScript).not.toHaveBeenCalled();
  });

  describe('first drip time set by hand', () => {
    it('starts the script when no scale is connected', () => {
      component.coffeeFirstDripTimeChanged(undefined);

      expect(startScript).toHaveBeenCalledOnceWith(4);
      expect(data.note).toBe('7: First drip script - Long pull (4)');
    });

    it('tells when the machine does not start the script', async () => {
      startScript.and.rejectWith('busy');

      component.coffeeFirstDripTimeChanged(undefined);
      await new Promise((_resolve) => setTimeout(_resolve));

      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
      );
    });

    it('leaves the start to the scale when one is connected', () => {
      scale = {};

      component.coffeeFirstDripTimeChanged(undefined);

      expect(startScript).not.toHaveBeenCalled();
    });

    it('starts nothing without a script at the first drip', () => {
      data.preparationDeviceBrew.params.scriptAtFirstDripId = 0;

      component.coffeeFirstDripTimeChanged(undefined);

      expect(startScript).not.toHaveBeenCalled();
    });
  });
});
