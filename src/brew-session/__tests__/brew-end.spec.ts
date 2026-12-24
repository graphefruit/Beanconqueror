import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  ENDS_WHEN_DRY,
  SAVES_ITSELF,
} from './brew-session-driver';
import { MachineStub, SanremoStub, START_P1 } from './machine-stubs';
import { MOVE2_STARTED, Move2Stub } from './move2-stub';
import { useBrewSession } from './use-brew-session';
import { OVERVIEW, runScript, STOP_SCRIPT, XeniaStub } from './xenia-stub';

/** The brew ends with a fall of the pressure to 4 bar, and not only once it is gone. */
const AT_4_BAR: Partial<ISettings> = {
  pressure_threshold_stop_shot_active: true,
  pressure_threshold_stop_shot_bar: 4,
};

/**
 * Without a scale the pressure tells that a shot is over. The machine goes on
 * reporting it, and the app reads that ten times a second.
 */
describe('Ending a brew by the pressure of its machine', () => {
  let driver: BrewSessionDriver;
  let machine: SanremoStub;
  /** What the machine reports. It brews on, or the end of its shot would end the brew. */
  let bar: number;
  const {
    awaitShot,
    startEspresso,
    openBaristaMode,
    phase,
    received,
    commands,
    pressures,
  } = useBrewSession((own) => (driver = own));

  beforeEach(() => {
    bar = 9;
    machine = new SanremoStub({
      mode: SanremoYOUMode.LISTENING,
      bar: () => bar,
    });
  });

  /** An espresso that was started at the machine and runs for 15 seconds. */
  const brew = async (settings: Partial<ISettings> = {}) => {
    await awaitShot({
      machine,
      scale: undefined,
      settings: { pressure_threshold_stop_shot_active: true, ...settings },
    });
    machine.pressProgram(1);
    await driver.wait(15_000);
    expect(phase()).toBe('running');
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
    bar = 0;
    await driver.wait(1000);
    expect(phase()).toBe('done');
    expect(saving()).toEqual({ countdowns: 1, stored: 0 });

    await driver.answerSaveCountdown('cancel');
    await driver.wait(6000);

    expect(saving()).toEqual({ countdowns: 1, stored: 0 });
  });

  it('is no second end for a brew that was ended with "Done"', async () => {
    await brew(SAVES_ITSELF);
    await driver.press('finish');
    await driver.answerSaveCountdown('cancel');

    bar = 0;
    await driver.wait(6000);

    expect(saving()).toEqual({ countdowns: 1, stored: 0 });
  });

  it('stores a shot of the barista mode once', async () => {
    machine = new SanremoStub({
      mode: SanremoYOUMode.LISTENING,
      // So the pressure ends the shot before the machine does.
      bar: (second) => (second < 10 ? 9 : 3),
    });
    await openBaristaMode({ machine, scale: undefined, settings: AT_4_BAR });
    machine.pressProgram(1);
    await driver.wait(11_500);
    expect(driver.result().shots.length)
      .withContext('while the machine brews on')
      .toBe(1);
    machine.endShot();
    await driver.wait(3000);

    expect(driver.result().shots.length).toBe(1);
  });

  it('ends the recording as well', async () => {
    await brew();
    bar = 0;
    await driver.wait(1000);
    expect(phase()).toBe('done');
    const { flow, stoppedBy } = driver.result();
    expect(stoppedBy).toBe('pressureEnded');

    await driver.wait(3000);

    expect(driver.result().flow).toEqual(flow);
  });

  it('comes as soon as that of a Xenia falls, although it is asked only twice a second', async () => {
    const xenia = new XeniaStub();
    await startEspresso({
      machine: xenia,
      scale: undefined,
      settings: { pressure_threshold_stop_shot_active: true },
    });
    await driver.wait(15_000);
    expect(phase()).toBe('running');

    xenia.endShot();
    await driver.wait(1000);
    expect(phase()).toBe('done');
    expect(driver.result().brew.brew_time).toBe(15);
  });

  it('comes at a threshold of 4 bar only with the fall to it, not with the 3 bar before the pressure rises', async () => {
    await startEspresso({
      machine: new XeniaStub({
        // From second 40 on a bar less each second.
        bar: (second) => (second < 15 ? 3 : Math.min(9, 49 - second)),
      }),
      scale: undefined,
      settings: AT_4_BAR,
    });
    await driver.wait(44_000);
    expect(phase()).toBe('running');
    await driver.wait(2000);
    expect(phase()).toBe('done');
    expect(driver.result().brew.brew_time).toBe(45);
    expect(received()).toEqual([
      [0, runScript(3)],
      [45_000, STOP_SCRIPT],
    ]);
  });

  describe('at a threshold of 4 bar, to which it falls while the machine presses on,', () => {
    /** It falls slowly from 9 bar on and is at 4 bar in second 25. */
    const falls = (second: number) =>
      Math.min(2 * second, Math.max(3, 9 - (second - 5) / 4));
    const brewDown = async (falling: MachineStub) => {
      await startEspresso({
        machine: falling,
        scale: undefined,
        settings: AT_4_BAR,
      });
      await driver.wait(30_000);
      expect(phase()).toBe('done');
    };

    it('stops a Xenia, whose script would brew on into the cup', async () => {
      await brewDown(new XeniaStub({ bar: falls }));
      expect(received()).toEqual([
        [0, runScript(3)],
        [25_000, STOP_SCRIPT],
      ]);
      expect(driver.result().brew.brew_time).toBe(25);
      expect(driver.result().machineNotes.at(-1)).toContain('25: Stop script');
    });

    it('tells a Sanremo YOU nothing', async () => {
      await brewDown(new SanremoStub({ bar: falls }));
      expect(commands()).toEqual([START_P1]);
    });

    it('tells a Move 2 nothing', async () => {
      await brewDown(new Move2Stub({ bar: falls }));
      expect(commands().slice(1)).toEqual(MOVE2_STARTED);
    });
  });

  it('comes at a threshold of 4 bar neither in the pause of a script nor with the rise after it', async () => {
    await startEspresso({
      machine: new XeniaStub({
        // After the pause a bar more with each value, and from second 40 on one less each second.
        bar: (second) =>
          second < 8
            ? 6
            : second < 20
              ? 0
              : Math.min(2 * (second - 20), 9, 49 - second),
      }),
      scale: undefined,
      settings: AT_4_BAR,
    });
    await driver.wait(44_000);
    expect(phase()).toBe('running');
    await driver.wait(2000);
    expect(phase()).toBe('done');
    expect(received()).toEqual([
      [0, runScript(3)],
      [45_000, STOP_SCRIPT],
    ]);
  });

  describe('in the pause of a script of a Xenia, which presses anew after it,', () => {
    let xenia: XeniaStub;
    /** Happens in second 11, once the first value is told that can end the brew. */
    let then: () => void;

    beforeEach(async () => {
      then = () => undefined;
      xenia = new XeniaStub({
        bar: (second) => {
          if (second >= 11) {
            then();
            then = () => undefined;
          }
          return second < 8 ? 3 : second < 20 ? 0 : 9;
        },
      });
      await startEspresso({
        machine: xenia,
        scale: undefined,
        settings: { pressure_threshold_stop_shot_active: true },
      });
    });

    it('does not come at all, but with the end of the script', async () => {
      await driver.wait(30_000);
      expect([phase(), pressures().at(-1)]).toEqual(['running', 9]);
      expect(pressures().filter((bar) => bar === 0).length).toBe(24);

      xenia.endShot();
      await driver.wait(1000);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(30);
      expect(commands()).toEqual([runScript(3)]);
    });

    it('comes with the end of the script where that is stopped in it', async () => {
      await driver.wait(15_000);
      xenia.endShot();
      await driver.wait(1000);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(15);
      expect(commands()).toEqual([runScript(3)]);
    });

    it('stops no more than the recording where the machine does not tell that it brews on, and that can go on with the script', async () => {
      then = () => xenia.failing.add(OVERVIEW);
      await driver.wait(15_000);
      xenia.failing.clear();
      expect(commands()).toEqual([runScript(3)]);
      expect(driver.result().brew.brew_time).toBe(11);

      await driver.press('resume');
      await driver.wait(15_000);
      expect([phase(), commands()]).toEqual(['running', [runScript(3)]]);
      expect(pressures().at(-1)).toBe(9);

      await driver.press('finish');
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
    });

    describe('when that answers only much later whether it brews on,', () => {
      let answered: number;

      beforeEach(async () => {
        then = () => {
          xenia.answersAfter = 17_000;
          answered = Date.now() + xenia.answersAfter;
          setTimeout(() => (xenia.answersAfter = 0));
        };
        await driver.wait(11_100);
      });

      /** Until it has answered with an error, which does not tell that it brews on. */
      const untilAnswer = async () => {
        await driver.wait(answered - 100 - Date.now());
        xenia.failing.add(OVERVIEW);
        await driver.wait(200);
        xenia.failing.clear();
        await driver.wait(1000);
      };

      it('asks for nothing more until then but its values', async () => {
        const { length } = xenia.asked;
        await driver.wait(8000);
        expect(xenia.asked.length).toBe(length + 16);
        await untilAnswer();
      });

      it('does not come where the pressure is back by then', async () => {
        await untilAnswer();
        expect([phase(), pressures().at(-1)]).toEqual(['running', 9]);
      });

      it('does not come where the next brew is in its pause by then', async () => {
        await driver.press('finish');
        await driver.press('reset');
        await driver.press('start');
        await untilAnswer();
        expect([phase(), pressures().at(-1)]).toEqual(['running', 0]);
        expect(driver.result().brew.brew_time).toBeGreaterThan(10);
      });
    });
  });

  it('waits for ten seconds of pressure, also in an edited brew that goes on from its time', async () => {
    const move2 = new Move2Stub();
    await driver.open({
      mode: 'edit',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      machine: move2,
      settings: { pressure_threshold_stop_shot_active: true },
    });
    expect(driver.result().brew.brew_time).toBe(30);
    await driver.press('start');
    await driver.wait(4000);

    move2.endShot();
    await driver.wait(5000);
    expect(phase()).toBe('running');
    await driver.wait(3000);
    expect(phase()).toBe('done');
  });

  it('asks a Xenia for nothing more, also when the weight had stopped it before', async () => {
    const xenia = new XeniaStub({ grams: 34 });
    await startEspresso({
      machine: xenia,
      settings: { ...ENDS_WHEN_DRY, pressure_threshold_stop_shot_active: true },
    });
    await driver.play(weighed(53, (second) => second * 0.65));
    expect(commands().at(-1)).toBe(STOP_SCRIPT);
    // The coffee cannot stand still any more; the pressure has gone.
    await driver.disconnectScale();
    await driver.wait(2000);
    expect(phase()).toBe('done');
    const { length } = xenia.asked;

    await driver.wait(3000);

    expect(xenia.asked.length).toBe(length);
  });
});
