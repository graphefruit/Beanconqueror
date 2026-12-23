import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  brewSessionDriver,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import { SanremoStub } from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import { STOP_SCRIPT, XeniaStub } from './xenia-stub';

const SAVES_ITSELF: Partial<ISettings> = {
  brew_save_automatic_active: true,
  brew_save_automatic_active_delay: 4,
};

/**
 * Without a scale the pressure tells that a shot is over. The machine goes on
 * reporting it, and the app reads that ten times a second.
 */
describe('Ending a brew by the pressure of its machine', () => {
  let driver: BrewSessionDriver;
  let machine: SanremoStub;

  beforeEach(() => {
    driver = brewSessionDriver();
    machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen, or still going on')
      .toEqual([]);
  });

  /** An espresso that was started at the machine and runs for 15 seconds. */
  const brew = async (settings: Partial<ISettings> = {}) => {
    await driver.open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      machine,
      settings: { pressure_threshold_stop_shot_active: true, ...settings },
    });
    // Whatever the main button offers for a start at the machine.
    await driver.press(driver.buttons().main);
    machine.pressProgram(1);
    await driver.wait(15_000);
    expect(driver.buttons().phase).toBe('running');
  };
  /** How often the app offered to save the brew, and what it stored. */
  const saving = () => {
    const { messages, brews } = driver.result();
    return {
      countdowns: messages.filter((key) => key === 'SAVING_BREW_COUNTDOWN')
        .length,
      stored: brews.length,
    };
  };

  it('leaves the brew unsaved once its countdown is cancelled', async () => {
    await brew(SAVES_ITSELF);
    machine.endShot();
    await driver.wait(1000);
    expect(driver.buttons().phase).toBe('done');
    expect(saving()).toEqual({ countdowns: 1, stored: 0 });

    await driver.answerSaveCountdown('cancel');
    await driver.wait(6000);

    expect(saving()).toEqual({ countdowns: 1, stored: 0 });
  });

  it('is no second end for a brew that was ended with "Done"', async () => {
    await brew(SAVES_ITSELF);
    await driver.press('finish');
    await driver.answerSaveCountdown('cancel');

    machine.endShot();
    await driver.wait(6000);

    expect(saving()).toEqual({ countdowns: 1, stored: 0 });
  });

  it('stores a shot of the barista mode once', async () => {
    await driver.open({
      mode: 'barista',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      machine,
      settings: {
        pressure_threshold_stop_shot_active: true,
        // As much as the machine brews with, so the pressure ends the shot before the machine does.
        pressure_threshold_stop_shot_bar: 9,
      },
    });
    machine.pressProgram(1);
    await driver.wait(11_500);
    machine.endShot();
    await driver.wait(3000);

    expect(driver.result().shots.length).toBe(1);
  });

  it('ends the recording as well', async () => {
    await brew();
    machine.endShot();
    await driver.wait(1000);
    expect(driver.buttons().phase).toBe('done');
    const { flow } = driver.result();

    await driver.wait(3000);

    expect(driver.result().flow).toEqual(flow);
  });

  it('asks a Xenia for nothing more, also when the weight had stopped it before', async () => {
    const xenia = new XeniaStub({ grams: 34 });
    await driver.open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      machine: xenia,
      scale: new RecordedScale(),
      settings: { ...ENDS_WHEN_DRY, pressure_threshold_stop_shot_active: true },
    });
    await driver.press('start');
    // It is asked twice a second, and the rule wants a hundred values.
    await driver.play(weighed(53, (second) => second * 0.65));
    expect(driver.result().toMachine.at(-1)[1]).toBe(STOP_SCRIPT);
    // The coffee cannot stand still any more; the pressure has gone.
    await driver.disconnectScale();
    await driver.wait(2000);
    expect(driver.buttons().phase).toBe('done');
    const { length } = xenia.asked;

    await driver.wait(3000);

    expect(xenia.asked.length).toBe(length);
  });
});
