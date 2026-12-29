import { ChartAnnotation } from '../../components/brews/graph/brew-chart-port';
import { UplotRenderer } from '../../components/brews/graph/uplot-renderer';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { BrewBarAction } from '../../interfaces/brew/brew-bar';
import { weighed } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import {
  aMeticulous,
  MachineStub,
  MeticulousStub,
  PlugStub,
  SanremoStub,
  START_P1,
  STOP_P1,
} from './machine-stubs';
import { MOVE2, Move2Stub } from './move2-stub';
import { RecordedScale } from './recorded-devices';
import { importedMachineStub } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';
import {
  chooseScriptAtWeight,
  runScript,
  STOP_SCRIPT,
  XeniaStub,
} from './xenia-stub';

/** Grams that are set at a machine, not those of the webhook. */
const OF_MACHINE = 37;

/** What stands beside the webhook. */
interface Beside {
  readonly name: string;
  readonly machine: () => MachineStub | undefined;
  /** The button that begins the brew. */
  readonly start?: BrewBarAction;
  /** What happens at the machine once the brew has begun. */
  readonly then?: (machine: MachineStub) => void;
  /** What the app tells the machine at the weight that is set there. */
  readonly told?: string;
}

const RECORDED: Beside = {
  name: 'a Sanremo YOU that is only recorded',
  machine: () => new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
  start: 'waitForMachine',
  then: (machine) => (machine as SanremoStub).pressProgram(1),
};

const RUNS_SCRIPT: Beside = {
  name: 'a Xenia that runs a script of its own at its weight',
  machine: () => new XeniaStub({ start: 1, atWeight: 5, grams: OF_MACHINE }),
  told: runScript(5),
};

const NOBODY_STOPS: readonly Beside[] = [
  { name: 'no machine', machine: () => undefined },
  {
    name: 'a GaggiMate',
    machine: () => importedMachineStub('GAGGIMATE'),
    start: 'timer',
  },
  {
    name: 'a Gaggiuino',
    machine: () => importedMachineStub('GAGGIUINO'),
    start: 'timer',
  },
  RECORDED,
  {
    name: 'a Sanremo YOU without a weight to stop at',
    machine: () => new SanremoStub(),
  },
  {
    name: 'a Xenia without a start script',
    machine: () => new XeniaStub({ start: 0, grams: OF_MACHINE }),
  },
  {
    name: 'a Xenia without a weight to stop at',
    machine: () => new XeniaStub({ start: 1 }),
  },
  RUNS_SCRIPT,
  {
    name: 'a Move 2 without a weight to stop at',
    machine: () => new Move2Stub(),
  },
];

interface Stopped extends Beside {
  /** The line of the graph, at the weight of the machine. */
  readonly line?: number;
}

const STOPPED_BY_APP: Stopped = {
  name: 'a Sanremo YOU',
  machine: () => new SanremoStub({ stopAtWeight: OF_MACHINE }),
  told: STOP_P1,
  line: OF_MACHINE,
};

const STOPPED: readonly Stopped[] = [
  STOPPED_BY_APP,
  {
    name: 'a Xenia',
    machine: () => new XeniaStub({ start: 1, grams: OF_MACHINE }),
    told: STOP_SCRIPT,
    line: OF_MACHINE,
  },
  {
    name: 'a Move 2',
    machine: () => new Move2Stub({ stopAtWeight: OF_MACHINE }),
    told: MOVE2.STOP,
    line: OF_MACHINE,
  },
  { name: 'a Meticulous', machine: () => aMeticulous() },
  {
    name: 'a Meticulous whose shot is started there',
    machine: () => aMeticulous({ chosen: false }),
    start: 'waitForMachine',
    then: (machine) => (machine as MeticulousStub).brew(),
  },
];

/** What a machine can be told at a weight. */
const AT_WEIGHT = [STOP_P1, STOP_SCRIPT, runScript(5), MOVE2.STOP];

/** A webhook, e.g. of a smart plug, stops what neither the app nor the machine ends at a weight. */
describe('The webhook at the weight of a brew', () => {
  let driver: BrewSessionDriver;
  const { test, openEspresso, openBaristaMode, commands } = useBrewSession(
    (own) => (driver = own),
  );
  let plug: PlugStub;

  /** One that is to be called at 36 g. */
  const usePlug = (
    ...different: [ConstructorParameters<typeof PlugStub>[1]?]
  ) => {
    plug = new PlugStub(36, ...different);
    plug.install();
  };

  beforeEach(() => usePlug());

  const open = (
    machine: MachineStub | undefined,
    different: Parameters<typeof openEspresso>[0] = {},
  ) =>
    openEspresso({
      machine,
      settings: { ...ENDS_WHEN_DRY, brew_by_weight_webhook: plug.webhook },
      ...different,
    });
  /** 5 g a second, 40 g in the end. */
  const POUR = weighed(8.1, (second) => 5 * second);
  const brewBeside = async ({ machine: make, start, then }: Beside) => {
    const machine = make();
    await open(machine);
    const prefilled = await driver.shown('beverageQuantity');
    await driver.press(start ?? 'start');
    then?.(machine);
    await driver.wait(1000);
    await driver.play(POUR);
    return prefilled;
  };
  const toldAtWeight = () =>
    commands().filter((command) => AT_WEIGHT.includes(command));
  /** The weights at which the graph says that the shot is stopped. */
  const lines = () => {
    const [marks] = (
      UplotRenderer.prototype.setAnnotations as jasmine.Spy
    ).calls.mostRecent().args as [readonly ChartAnnotation[]];
    return marks.filter(({ id }) => id === 'target').map(({ y }) => y);
  };

  for (const { told, ...beside } of NOBODY_STOPS) {
    it(`is called once with ${beside.name}, and a new brew shows its weight`, async () => {
      expect(await brewBeside(beside)).toBe('36');
      expect(plug.calls).toBe(1);
      expect(lines()).toEqual([36]);
      expect(toldAtWeight()).toEqual(told ? [told] : []);
    });
  }

  for (const { told, line, ...beside } of STOPPED) {
    it(`is not called with ${beside.name}, and a new brew does not show its weight`, async () => {
      expect(await brewBeside(beside)).toBe('0');
      expect(plug.calls).toBe(0);
      expect(lines()).toEqual(line ? [line] : []);
      expect(toldAtWeight()).toEqual(told ? [told] : []);
    });
  }

  it('is called at its weight after the script that a Xenia has run at a lower one', async () => {
    await open(new XeniaStub({ start: 1, atWeight: 5, grams: 20 }));
    await driver.press('start');
    await driver.play(POUR, { to: 6000 });
    expect(toldAtWeight()).toEqual([runScript(5)]);
    expect(plug.calls).withContext('by 30 g').toBe(0);

    await driver.play(POUR, { from: 6000 });
    expect(plug.calls).toBe(1);
    expect(lines()).toEqual([36]);
    expect(toldAtWeight()).toEqual([runScript(5)]);
  });

  it('is called with a Move 2 out of reach, which the app has given up for this brew', async () => {
    const machine = new Move2Stub({ stopAtWeight: OF_MACHINE });
    machine.goAway();
    await open(machine, { unanswered: true });
    await driver.wait(15_000);
    expect(await driver.shown('beverageQuantity')).toBe('36');

    await driver.press('start');
    machine.comeBack();
    await driver.play(POUR);
    expect(plug.calls).toBe(1);
    expect(commands()).toEqual([]);
  });

  test('is not called by a cup that is put on the scale while the app waits for the shot, but by its coffee', async () => {
    const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
    const scale = new RecordedScale('scale', { tareTakes: 400 });
    await open(machine, {
      scale,
      settings: {
        ...ENDS_WHEN_DRY,
        bluetooth_scale_tare_on_start_timer: true,
        brew_by_weight_webhook: plug.webhook,
      },
    });
    await driver.press('waitForMachine');
    scale.put({ vessel: 80 });
    await driver.wait(3000);
    expect(plug.calls).withContext('in the wait').toBe(0);

    machine.pressProgram(1);
    await driver.wait(1000);
    expect(plug.calls).withContext('while it is tared').toBe(0);
    await driver.play(POUR);
    expect(plug.calls).toBe(1);
  });

  test('is not called by a cup that is put on the scale while the start of a Sanremo YOU has to wait, but by its coffee', async () => {
    const machine = new SanremoStub();
    const scale = new RecordedScale('scale', { tareTakes: 300 });
    await open(machine, {
      scale,
      settings: {
        ...ENDS_WHEN_DRY,
        bluetooth_scale_tare_on_start_timer: true,
        brew_by_weight_webhook: plug.webhook,
      },
    });
    await driver.press('start');
    await driver.wait(5000);
    await driver.press('finish');
    await driver.press('reset');
    await driver.press('start');
    // It takes the first two weights of an espresso whatever they are.
    scale.put({ vessel: 250 });
    await driver.wait(5000);
    expect(commands()).toEqual([START_P1, STOP_P1, START_P1]);
    expect(plug.calls).withContext('by then').toBe(0);

    await driver.play(POUR);
    expect(plug.calls).toBe(1);
  });

  test('is called once in a brew, also when that goes on after a pause', async () => {
    await open(undefined);
    await driver.press('start');
    await driver.play(POUR);
    await driver.press('finish');
    expect(plug.calls).toBe(1);

    await driver.press('resume');
    await driver.play(weighed(4, (second) => 40 + 5 * second));
    expect(driver.result().flow.weight.at(-1).actual_weight).toBeGreaterThan(
      55,
    );
    expect(plug.calls).toBe(1);
  });

  describe('goes by what the app holds for a shot that runs', () => {
    it('and is called where a weight is typed only then, which stops the next one', async () => {
      await open(new Move2Stub());
      await driver.press('start');
      await driver.play(POUR, { to: 3000 });
      await driver.enter('stopWeightOfMove2', String(OF_MACHINE));
      await driver.play(POUR, { from: 3000 });
      expect(plug.calls).toBe(1);
      expect(lines()).toEqual([36]);
      expect(toldAtWeight()).toEqual([]);
    });

    it('and is not called where that was typed in a pause, as the app stops the shot then', async () => {
      await open(new Move2Stub());
      await driver.press('start');
      await driver.play(POUR, { to: 3000 });
      await driver.press('finish');
      await driver.enter('stopWeightOfMove2', String(OF_MACHINE));
      await driver.press('resume');
      await driver.play(POUR, { from: 3000 });
      expect(plug.calls).toBe(0);
      expect(toldAtWeight()).toEqual([MOVE2.STOP, MOVE2.STOP]);
    });

    it('and is not called where a Xenia gets the stop in place of its script only then, as the app stops it', async () => {
      await open(RUNS_SCRIPT.machine());
      await driver.press('start');
      await driver.play(POUR, { to: 3000 });
      await chooseScriptAtWeight(driver, 0);
      await driver.play(POUR, { from: 3000 });
      expect(plug.calls).toBe(0);
      expect(toldAtWeight()).toEqual([STOP_SCRIPT]);
    });

    for (const [name, chosen, calls] of [
      ['a Move 2', () => new Move2Stub({ stopAtWeight: OF_MACHINE }), 1],
      ['a Meticulous', () => aMeticulous(), 0],
    ] as const) {
      it(`and is ${calls ? 'called' : 'not called'} with ${name} that is chosen in the middle of it`, async () => {
        await open(undefined, { otherMethod: { machine: chosen() } });
        await driver.press('start');
        await driver.changeMethod();
        await driver.play(POUR);
        expect(plug.calls).toBe(calls);
        expect(toldAtWeight()).toEqual([]);
      });
    }
  });

  describe('that looks ahead by the lag it has learned', () => {
    const learned = () =>
      driver.result().settings.brew_by_weight_webhook.learnedLagTime;

    /** What each stop of the brew has taught. */
    const lessons = () =>
      driver
        .events()
        .flatMap((event) =>
          event.kind === 'stopped' ? [event.shot.lesson] : [],
        );

    beforeEach(() => usePlug({ predictiveMode: true }));

    it('learns from a shot of a Sanremo YOU that is only recorded', async () => {
      await brewBeside(RECORDED);
      await driver.press('finish');
      expect(plug.calls).toBe(1);
      expect(learned()).toBeGreaterThan(0.5);
      expect(lessons()).toEqual([{ used: 0.5, lag: learned(), of: 'webhook' }]);

      // The same recording teaches it once.
      await driver.press('resume');
      await driver.press('finish');
      expect(lessons().slice(1)).toEqual([undefined]);
    });

    it('learns nothing from one in which a Xenia ran a script at its weight, which has a lag of its own', async () => {
      await brewBeside(RUNS_SCRIPT);
      await driver.press('finish');
      expect(plug.calls).toBe(1);
      expect(learned()).toBe(0.5);
    });

    it('learns nothing from one that the app has stopped, also once its weight is taken back', async () => {
      await brewBeside(STOPPED_BY_APP);
      expect(toldAtWeight()).toEqual([STOP_P1]);
      await driver.enter('stopWeightOfSanremo', '0');
      await driver.press('finish');
      expect(learned()).toBe(0.5);
    });
  });

  describe('in the barista mode', () => {
    let machine: SanremoStub;
    let scale: RecordedScale;

    const brewWith = async (stopAtWeightP1: number) => {
      machine = new SanremoStub({ stored: { stopAtWeightP1 } });
      scale = new RecordedScale();
      await openBaristaMode({
        machine,
        scale,
        settings: { brew_by_weight_webhook: plug.webhook },
      });

      machine.pressProgram(1);
      await driver.wait(8000);
      for (let brew = 4; brew <= 40; brew += 4) {
        scale.put({ brew });
        await driver.wait(500);
      }
      expect(driver.result().flow.weight.at(-1).actual_weight).toBe(40);
    };

    it('is not called', async () => {
      await brewWith(0);
      expect(plug.calls).toBe(0);
      expect(lines()).toEqual([]);
    });

    it('leaves the line of the graph to the weight of the program, also once the shot is over', async () => {
      await brewWith(OF_MACHINE);
      expect(plug.calls).toBe(0);
      expect(lines()).toEqual([OF_MACHINE]);

      for (let i = 0; i < 50 && driver.result().stoppedBy === null; i++) {
        await driver.wait(100);
      }
      expect(driver.result().stoppedBy).not.toBeNull();
      expect(lines()).toEqual([OF_MACHINE]);
    });
  });
});
