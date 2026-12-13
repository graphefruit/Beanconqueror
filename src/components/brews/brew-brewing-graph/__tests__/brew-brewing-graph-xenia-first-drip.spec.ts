import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { XeniaParams } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * A Xenia can run a script at the first drip; the brew's note records which
 * script ran when, so the shot can be repeated.
 */
describe('BrewBrewingGraphComponent Xenia script at the first drip', () => {
  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let startScript: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let scale: object | null;
  let xenia: { startScript: jasmine.Spy; scriptList?: unknown[] };

  beforeEach(() => {
    data = new Brew();
    data.brew_time = 12;
    data.brew_time_milliseconds = 300;
    data.note = '';
    data.preparationDeviceBrew.params = Object.assign(new XeniaParams(), {
      scriptStartId: 1,
      scriptAtFirstDripId: 5,
    });
    startScript = jasmine.createSpy('startScript').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast');
    scale = null;
    xenia = {
      startScript,
      scriptList: [
        { INDEX: 4, TITLE: 'Preinfusion' },
        { INDEX: 5, TITLE: 'Bloom pulse' },
      ],
    };
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        settings: { brew_milliseconds: false },
        platform: { is: () => true },
        bleManager: { getScale: () => scale },
        uiLog: { log: jasmine.createSpy('log') },
        uiToast: { showInfoToast },
        translate: { instant: (key: string) => key },
        brewComponent: {
          brewBrewingPreparationDeviceEl: {
            preparationDeviceConnected: () => true,
            getPreparationDeviceType: () => PreparationDeviceType.XENIA,
            preparationDevice: xenia,
          },
        },
      },
    ) as BrewBrewingGraphComponent;
  });

  it('runs the script when the machine reports the first drip and notes it', () => {
    component.setFirstDripFromMachine();

    expect(startScript).toHaveBeenCalledOnceWith(5);
    expect(data.note).toBe('12: First drip script - Bloom pulse (5)');
  });

  it('notes the milliseconds when they are shown and keeps the note before', () => {
    data.note = 'Sweet';
    Object.assign(component, { settings: { brew_milliseconds: true } });

    component.setFirstDripFromMachine();

    expect(data.note).toBe(
      'Sweet\r\n12.300: First drip script - Bloom pulse (5)',
    );
  });

  it('says so when the machine does not start the script', async () => {
    startScript.and.rejectWith('offline');

    component.setFirstDripFromMachine();
    await new Promise((resolve) => setTimeout(resolve));

    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
    );
  });

  it('runs nothing when no script starts the shot', () => {
    data.preparationDeviceBrew.params.scriptStartId = 0;

    component.setFirstDripFromMachine();
    component.coffeeFirstDripTimeChanged(undefined);

    expect(startScript).not.toHaveBeenCalled();
    expect(data.note).toBe('');
  });

  it('runs the script when the first drip is taken by hand without a scale', () => {
    component.coffeeFirstDripTimeChanged(undefined);

    expect(startScript).toHaveBeenCalledOnceWith(5);
    expect(data.note).toBe('12: First drip script - Bloom pulse (5)');
  });

  it('says so when the script taken by hand does not start', async () => {
    startScript.and.rejectWith('offline');

    component.coffeeFirstDripTimeChanged(undefined);
    await new Promise((resolve) => setTimeout(resolve));

    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
    );
  });

  it('leaves the first drip by hand to the scale when one is connected', () => {
    scale = {};

    component.coffeeFirstDripTimeChanged(undefined);

    expect(startScript).not.toHaveBeenCalled();
  });

  it('names the general scripts of the machine by their text', () => {
    data.preparationDeviceBrew.params.scriptAtFirstDripId = 2;

    component.setFirstDripFromMachine();

    expect(data.note).toBe(
      '12: First drip script - PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_2 (2)',
    );
  });

  it('notes an unknown script when the machine lists no scripts', () => {
    xenia.scriptList = undefined;

    component.setFirstDripFromMachine();

    expect(data.note).toBe('12: First drip script - Script not found (5)');
  });
});
