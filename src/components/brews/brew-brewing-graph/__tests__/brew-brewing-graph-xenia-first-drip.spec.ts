import {
  BrewSessionDriver,
  brewSessionDriver,
} from '../../../../brew-session/__tests__/brew-session-driver';
import {
  runScript,
  STOP_SCRIPT,
  XeniaStub,
} from '../../../../brew-session/__tests__/xenia-stub';
import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { XeniaParams } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * A Xenia can run a script of its own at the first drip. It starts when the
 * scale sees the first drip, or, without a scale, with a tap on "First drip";
 * every start is written to the brew's notes.
 */
describe('BrewBrewingGraphComponent Xenia script at the first drip', () => {
  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let settings: Settings;
  let startScript: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let deviceType: PreparationDeviceType;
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

    expect(startScript).not.toHaveBeenCalled();
    expect(data.note).toBe('');
  });

  it('starts nothing without a script at the first drip', () => {
    data.preparationDeviceBrew.params.scriptAtFirstDripId = 0;

    component.setFirstDripFromMachine();

    expect(startScript).not.toHaveBeenCalled();
    expect(data.note).toBe('');
  });

  it('starts nothing on another machine', () => {
    deviceType = PreparationDeviceType.METICULOUS;

    component.setFirstDripFromMachine();

    expect(startScript).not.toHaveBeenCalled();
  });
});

/** A time that is entered says when it dripped; it is no moment to start anything. */
describe('The time of the first drip entered beside a Xenia', () => {
  let driver: BrewSessionDriver;

  beforeEach(async () => {
    driver = brewSessionDriver();
    await driver.open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      machine: new XeniaStub({ firstDrip: 4 }),
    });
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen, or still going on')
      .toEqual([]);
  });

  const told = () => driver.result().toMachine.map(([, command]) => command);
  const start = async () => {
    await driver.press('start');
    await driver.wait(6000);
  };

  it('corrects the time and does not run the script of its button once more', async () => {
    await start();
    await driver.press('drip');
    await driver.enterTime('firstDrip', 5);

    expect(told()).toEqual([runScript(3), runScript(4)]);
    const { brew } = driver.result();
    expect(brew.coffee_first_drip_time).toBe(5);
    expect(brew.note.split('\r\n')).toEqual([
      '0: Start script - Bloom (3)',
      '6: First drip script - Long pull (4)',
    ]);
  });

  it('starts nothing at the machine once the brew is over', async () => {
    await start();
    await driver.press('finish');
    await driver.enterTime('firstDrip', 5);

    expect(told()).toEqual([runScript(3), STOP_SCRIPT]);
    expect(driver.result().brew.coffee_first_drip_time).toBe(5);
  });

  it('starts nothing at the machine without a brew', async () => {
    await driver.enterTime('firstDrip', 8);

    expect(told()).toEqual([]);
    const { brew } = driver.result();
    expect([brew.coffee_first_drip_time, brew.note]).toEqual([8, '']);
  });
});
