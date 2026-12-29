import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { inNumbers, weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  SAVES_ITSELF,
  TAKES_OVER_LAST,
} from './brew-session-driver';
import { aMeticulous } from './machine-stubs';
import { RecordedScale, SET_BACK } from './recorded-devices';
import { importedMachineStub, importShot } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';

const SHOT = { ms: 31_000, beverageQuantity: 36.2 };

/** What becomes of a brew in whose place a shot of the machine is imported. */
describe('A shot that is imported', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, openPourOver, awaitShot, phase } = useBrewSession(
    (own) => (driver = own),
  );

  /** The time and the coffee of the brew, as it would be saved. */
  const brewed = () => {
    const { brew_time, brew_beverage_quantity } = driver.result().brew;
    return [brew_time, brew_beverage_quantity];
  };

  const firstDrip = () => {
    const { brew } = driver.result();
    return [
      brew.coffee_first_drip_time,
      brew.coffee_first_drip_time_milliseconds,
    ];
  };
  /** The time that the form works out from the one of the brew and its first drip. */
  const sinceFirstDrip = () =>
    [...document.querySelectorAll('ion-label')]
      .map(({ textContent }) => /CALCULATED\w*:\s*(\S+)/.exec(textContent))
      .find((shown) => shown)?.[1];

  const coffee = weighed(12, (second) => 2 * second);
  const undo = async () => {
    document.querySelector<HTMLElement>('.import-undo').click();
    await driver.wait(200);
  };

  it('is over, and what a view is given to bring back with the reset', async () => {
    const scale = new RecordedScale();
    await openEspresso({ machine: importedMachineStub('GAGGIMATE'), scale });

    await importShot(driver, { ...SHOT, firstDripMs: 6250 });
    const measured = {
      time: { seconds: 31, milliseconds: 0 },
      firstDrip: { seconds: 6, milliseconds: 250 },
      beverage: 36.2,
    };
    expect(driver.measured()).toEqual(measured);
    expect(await driver.shown('time')).toBe('0:31');
    const state = driver.state();
    const shot = state.phase === 'done' ? state.shot : undefined;
    expect(shot?.stoppedBy).toBeNull();

    scale.pressButton(SCALE_TIMER_COMMAND.RESET);
    await driver.wait(2000);
    expect(driver.events().at(-1)).toEqual({ kind: 'reset', shot });
  });

  it('is none that the button of a scale goes on with, as it did with the brew from before', async () => {
    const scale = new RecordedScale();
    await openEspresso({ machine: importedMachineStub('GAGGIMATE'), scale });
    await driver.press('timer');
    await driver.play(coffee, { to: 8000 });
    await driver.press('finish');
    await importShot(driver, SHOT);

    scale.pressButton(SCALE_TIMER_COMMAND.START);
    await driver.play(coffee, { from: 8000 });

    expect(phase()).toBe('done');
    expect(brewed()).toEqual([31, 36.2]);
    expect(driver.events().at(-1)).toEqual({
      kind: 'startRefused',
      why: 'lockedByDevice',
    });
  });

  it('lets the voice say again what lies on the scale, as before a brew', async () => {
    const scale = new RecordedScale();
    await openEspresso({
      machine: importedMachineStub('GAGGIMATE'),
      scale,
      settings: {
        text_to_speech_active: true,
        text_to_speech_weight: true,
        text_to_speech_brew_time: false,
        text_to_speech_brew_start_end: false,
        text_to_speech_interval_rate: 1000,
      },
    });
    const spoken = () => driver.result().spoken;
    await driver.press('timer');
    await driver.play(coffee, { to: 4000 });
    await driver.press('finish');
    const { length } = spoken();
    await driver.wait(3000);
    expect(spoken().length).withContext('in a pause').toBe(length);

    await importShot(driver, SHOT);
    scale.put({ vessel: 18.3, brew: 0 });
    await driver.wait(2000);
    expect(spoken().at(-1)).toBe('18.3');
  });

  it('is saved with the moment at which the brew began where its machine tells none, also a second one', async () => {
    await openEspresso({ machine: importedMachineStub('GAGGIMATE') });
    const began = Math.floor(Date.now() / 1000);
    await driver.press('timer');
    await driver.wait(300);
    await driver.press('finish');
    for (const shot of [SHOT, { ...SHOT, ms: 28_000 }]) {
      await driver.wait(20_000);
      await importShot(driver, shot);
    }
    await driver.press('save');

    const [{ brew }] = driver.result().brews;
    expect(brew.brew_time).toBe(28);
    expect(brew.config.unix_timestamp - began).toBeLessThan(2);
  });

  it('has the scale read again beside it, and nothing of what the brew before has weighed', async () => {
    const scale = new RecordedScale();
    await openEspresso({ machine: importedMachineStub('GAGGIMATE'), scale });
    await driver.press('timer');
    await driver.play(coffee, { to: 5000 });
    await driver.press('finish');
    await importShot(driver, SHOT);
    const { length } = driver.readings();

    scale.put({ vessel: 18.3, brew: 0 });
    await driver.wait(3000);

    expect(driver.readings().length).toBeGreaterThan(length);
    const { weight, onScale } = driver.reading();
    expect([weight, onScale]).toEqual([18.3, 18.3]);
    expect(brewed()).toEqual([31, 36.2]);
    expect(driver.result().flow.weight).toEqual([]);
  });

  describe('is taken back', () => {
    it('for the brew of before: what was measured, its curve, and that it can go on', async () => {
      await openEspresso({
        machine: importedMachineStub('GAGGIMATE'),
        settings: {},
      });
      await driver.press('timer');
      await driver.play(coffee, { to: 8000 });
      await driver.press('finish');
      const [before, amounts, measured, bar] = [
        driver.result(),
        brewed(),
        driver.measured(),
        driver.buttons(),
      ];

      await importShot(driver, SHOT);
      expect(inNumbers(driver.result().flow)).toEqual({});
      await driver.wait(3000);
      await undo();

      expect(driver.result().said).toContain('SHOT_IMPORT.UNDONE');
      expect(brewed()).toEqual(amounts);
      expect(driver.measured()).toEqual(measured);
      expect(driver.result().flow).toEqual(before.flow);
      expect(driver.result().stoppedBy).toBe('button');
      expect(driver.buttons()).toEqual(bar);

      await driver.press('resume');
      await driver.play(coffee, { from: 8000 });
      const { flow, brew } = driver.result();
      // From the whole second that it showed.
      expect([before.brew.brew_time, brew.brew_time]).toEqual([8, 11]);
      expect(brew.brew_beverage_quantity).toBeGreaterThan(20);
      expect(flow.pauses).toEqual([
        // As long as the other one lay there, and that was chosen.
        { start: 7.999, duration: jasmine.any(Number) as unknown as number },
      ]);
      expect(flow.pauses[0].duration).toBeGreaterThan(3);
    });

    describe('for a brew whose scale was tared since', () => {
      let scale: RecordedScale;
      let before: number[];

      beforeEach(async () => {
        scale = new RecordedScale();
        await openEspresso({
          machine: importedMachineStub('GAGGIMATE'),
          scale,
          settings: {},
        });
        await driver.press('timer');
        await driver.play(coffee, { to: 8000 });
        await driver.press('finish');
        before = brewed();
        expect(sinceFirstDrip()).toBe('0:07');
        await importShot(driver, SHOT);
        expect(sinceFirstDrip()).toBe('0:30');
        scale.pressButton(SCALE_TIMER_COMMAND.RESET);
        await driver.wait(2000);
        expect(scale.commands.slice(-3)).toEqual(SET_BACK);
      });

      /** It is there as it was, but would count from 0 g again. */
      const isBackButOver = async () => {
        expect(brewed()).toEqual(before);
        expect(sinceFirstDrip()).toBe('0:07');
        expect(driver.result().stoppedBy).toBe('button');
        // It is saved or reset. The timer would begin over it, and is not offered.
        expect(driver.buttons()).toEqual({
          phase: 'done',
          side: ['tare', 'reset', 'rate'],
          main: 'save',
        });

        scale.pressButton(SCALE_TIMER_COMMAND.START);
        await driver.play(coffee, { from: 8000 });
        expect(driver.state().phase).toBe('done');
        expect(brewed()).toEqual(before);
      };

      it('which can be saved or thrown away, but not go on', async () => {
        await undo();
        await isBackButOver();
      });

      it('also where the scale has begun another one by then', async () => {
        scale.pressButton(SCALE_TIMER_COMMAND.START);
        await driver.play(coffee, { to: 3000 });
        expect(phase()).toBe('running');

        await undo();
        await isBackButOver();
      });
    });

    it('with its bloom time, also where that was thrown away with a reset since', async () => {
      const scale = new RecordedScale();
      await openPourOver({ machine: importedMachineStub('GAGGIMATE'), scale });
      await driver.press('timer');
      await driver.wait(3000);
      await driver.press('bloom');
      await driver.press('finish');
      const { bloom } = driver.measured();
      expect(await driver.shown('bloomTime')).toBe('0:03');

      await importShot(driver, SHOT);
      scale.pressButton(SCALE_TIMER_COMMAND.RESET);
      await driver.wait(2000);
      expect(await driver.shown('bloomTime')).toBe('0:00');

      await undo();
      expect(driver.measured().bloom).toEqual(bloom);
      expect(driver.result().brew.coffee_blooming_time).toBe(3);
      expect(await driver.shown('bloomTime')).toBe('0:03');
    });

    describe('without the bloom time', () => {
      const brewWithBloom = async (ms: number) => {
        await driver.wait(ms);
        await driver.press('bloom');
        await driver.press('finish');
      };
      let scale: RecordedScale;

      beforeEach(async () => {
        scale = new RecordedScale();
        await openPourOver({
          machine: importedMachineStub('GAGGIMATE'),
          scale,
        });
        await driver.press('timer');
        await brewWithBloom(3000);
        await importShot(driver, SHOT);
      });

      it('that somebody has typed since, which another shot leaves alone as well', async () => {
        await driver.enterTime('bloomTime', 30);
        await importShot(driver, { ...SHOT, ms: 25_000 });
        expect(await driver.shown('bloomTime')).toBe('0:30');

        await undo();
        expect(await driver.shown('bloomTime')).toBe('0:30');
        expect(driver.result().brew.coffee_blooming_time).toBe(30);
      });

      it('that a brew has taken which came in between', async () => {
        scale.pressButton(SCALE_TIMER_COMMAND.RESET);
        await driver.wait(2000);
        scale.pressButton(SCALE_TIMER_COMMAND.START);
        await brewWithBloom(5000);
        expect(await driver.shown('bloomTime')).toBe('0:05');

        await undo();
        expect(await driver.shown('bloomTime')).toBe('0:03');
      });
    });

    for (const [cells, open, second] of [
      ['its scale', openEspresso, undefined],
      ['both cells of its scale', openPourOver, 12],
    ] as const) {
      it(`for a brew that has left ${cells}, which is read no more`, async () => {
        const scale = new RecordedScale('scale', { twoCells: !!second });
        await open({ machine: importedMachineStub('GAGGIMATE'), scale });
        await driver.press('timer');
        scale.put({ secondCell: 12 });
        await driver.play(coffee, { to: 5000 });
        await driver.press('finish');
        const shows = () => {
          const { weight, flow, averageFlow } = driver.reading();
          const { secondWeight, secondFlow } = driver.reading();
          const { live } = driver.result();
          return { weight, flow, averageFlow, secondWeight, secondFlow, live };
        };
        const before = shows();
        expect([before.weight, before.secondWeight]).toEqual([9.8, second]);
        await importShot(driver, SHOT);
        scale.put({ vessel: 250, brew: 0, secondCell: 80 });
        await driver.wait(500);
        expect(shows().weight).toBe(250);

        await undo();
        expect(shows()).toEqual(before);
        const { length } = driver.readings();
        scale.put({ vessel: 0, brew: 0, secondCell: 0 });
        await driver.wait(2000);
        expect(driver.readings().length).toBe(length);
        expect(shows()).toEqual(before);
      });
    }

    it('for the time that somebody had entered over the one of the clock, from which it goes on', async () => {
      await openEspresso({
        machine: importedMachineStub('GAGGIMATE'),
        scale: undefined,
      });
      await driver.press('timer');
      await driver.wait(8000);
      await driver.press('finish');
      await driver.enterTime('time', 25);

      await importShot(driver, SHOT);
      await undo();
      expect(await driver.shown('time')).toBe('0:25');

      await driver.press('resume');
      await driver.wait(2000);
      expect(driver.result().brew.brew_time).toBe(27);
    });

    it('also from under a brew that the scale has begun since, which is over with it', async () => {
      const scale = new RecordedScale();
      await openEspresso({ machine: importedMachineStub('GAGGIMATE'), scale });
      await importShot(driver, SHOT);
      scale.pressButton(SCALE_TIMER_COMMAND.RESET);
      await driver.wait(2000);
      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.play(coffee, { to: 3000 });
      expect(phase()).toBe('running');

      await undo();
      await driver.play(coffee, { from: 3000, to: 6000 });

      expect(driver.state()).toEqual({ phase: 'before' });
      expect(brewed()).toEqual([0, 0]);
      expect(inNumbers(driver.result().flow)).toEqual({});
    });

    it('for nothing where the form was empty, not even its milliseconds, and the scale hears of neither', async () => {
      const scale = new RecordedScale();
      await openEspresso({
        machine: importedMachineStub('GAGGIMATE'),
        scale,
        settings: { brew_milliseconds: true },
      });
      const told = scale.commands.length;

      await importShot(driver, { ...SHOT, ms: 31_340, firstDripMs: 6250 });
      expect(firstDrip()).toEqual([6, 250]);
      await undo();

      expect(brewed()).toEqual([0, 0]);
      expect(driver.result().brew.brew_time_milliseconds).toBe(0);
      expect(firstDrip()).toEqual([0, 0]);
      expect(driver.state()).toEqual({ phase: 'before' });
      expect(driver.measured()).toEqual({});
      expect(scale.commands.length).toBe(told);
      scale.put({ brew: 12 });
      await driver.wait(300);
      expect(driver.reading().onScale).toBe(12);
    });
  });

  it('leaves the brew what the scale has weighed of it where its machine tells no amount', async () => {
    await openEspresso({
      machine: importedMachineStub('GAGGIMATE'),
      before: { brew_beverage_quantity: 30 },
      settings: TAKES_OVER_LAST,
    });
    await driver.press('timer');
    await driver.play(coffee, { to: 5000 });
    await driver.press('finish');
    expect(driver.result().brew.brew_beverage_quantity).toBe(9.8);

    await importShot(driver, { ms: 31_000, beverageQuantity: undefined });
    await driver.wait(1000);
    expect(driver.result().brew.brew_beverage_quantity).toBe(9.8);
  });

  it('takes the place of a start that gets ready, of which nothing begins then', async () => {
    await openEspresso({
      machine: importedMachineStub('GAGGIMATE'),
      settings: {
        brew_timer_start_delay_active: true,
        brew_timer_start_delay_time: 5,
      },
    });
    await driver.tap('timer');
    await driver.wait(1000);
    expect(driver.state().phase).toBe('starting');

    await importShot(driver, SHOT);
    expect(driver.shows('SHOT_IMPORT.ORIGIN')).toBeTrue();
    const imported = brewed();
    expect(imported[0]).toBe(31);
    expect(driver.isCovered()).toBeFalse();

    await driver.wait(6000);
    expect(driver.state().phase).toBe('done');
    expect(brewed()).toEqual(imported);
  });

  describe('ends what is still under way', () => {
    it('a brew that runs: its clock stands, and nothing is recorded any more', async () => {
      const scale = new RecordedScale();
      await openEspresso({
        machine: importedMachineStub('GAGGIMATE'),
        scale,
        settings: SAVES_ITSELF,
      });
      await driver.press('timer');
      await driver.play(weighed(8, (second) => 2 * second));

      await importShot(driver, SHOT);
      scale.put({ brew: 40 });
      await driver.wait(6000);

      expect(brewed()).toEqual([31, 36.2]);
      expect(phase()).toBe('done');
      expect(driver.result().flow.weight).toEqual([]);
      expect(driver.result().messages).toEqual([]);
      expect(driver.result().closed)
        .withContext('it does not save itself')
        .toBeFalse();
    });

    it('the countdown to its save, or the form would close with a shot that nobody has looked at', async () => {
      await openEspresso({
        machine: importedMachineStub('GAGGIMATE'),
        settings: SAVES_ITSELF,
      });
      await driver.press('timer');
      await driver.play(coffee, { to: 8000 });
      await driver.press('finish');
      expect(driver.result().messages).toContain('SAVING_BREW_COUNTDOWN');

      await importShot(driver, SHOT);
      await driver.wait(8000);

      expect(driver.result().closed).toBeFalse();
      expect(driver.result().brews).toEqual([]);
      expect(brewed()).toEqual([31, 36.2]);
    });

    it('the wait for the first weight, which starts nothing any more', async () => {
      const scale = new RecordedScale();
      await openEspresso({
        machine: importedMachineStub('GAGGIMATE'),
        scale,
        settings: { bluetooth_scale_listening_threshold_active: true },
      });
      await driver.press('waitForScale');

      await importShot(driver, SHOT);
      const { messages } = driver.result();
      scale.put({ brew: 4 });
      await driver.wait(2000);

      expect(driver.state().phase).not.toBe('waiting');
      expect(brewed()).toEqual([31, 36.2]);
      expect(driver.result().messages).toEqual(messages);
    });

    it('the wait for the machine, whose next shot is none of this brew', async () => {
      const machine = aMeticulous({ chosen: false });
      await awaitShot({ machine, scale: undefined });
      await driver.wait(2000);

      await importShot(driver, SHOT);
      machine.brew();
      await driver.wait(10_000);

      expect(brewed()).toEqual([31, 36.2]);
      expect(phase()).toBe('done');
      expect(driver.result().flow.pressureFlow).toEqual([]);
    });
  });
});
