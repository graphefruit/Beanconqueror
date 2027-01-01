import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import type { ChosenAtMachine } from '../brew-session';
import { MachineLink } from '../machine-link';
import type { MachineFrame } from '../machines/brew-machine';
import type { ConnectedForBrew } from '../rules/measure-sources';
import type { StartCause } from '../rules/start-rules';
import { SensorLinks, type Sensor } from '../sensor-links';
import { StandingReadings } from '../standing-readings';
import { howMachineStands } from './how-machine-stands';
import { MACHINE_KINDS } from './machine-kinds';
import { aMeticulous, SanremoStub, type MachineStub } from './machine-stubs';
import { PathByHand } from './path-by-hand';
import { RecordedPressure } from './recorded-devices';
import { steady } from './recorder-by-hand';
import { ScreenWithMachine } from './screen-with-machine';
import { asksBrew, notedInto } from './told-of-machine';

const { METICULOUS, SANREMO_YOU } = PreparationDeviceType;

describe('What is measured before a brew', () => {
  describe('is shown', () => {
    let hand: PathByHand;
    /** What the driver of the machine holds; undefined while that is away. */
    let held: MachineFrame | undefined;
    /** One for each machine. */
    let part: { standing(): MachineFrame | undefined };
    let looks: number;
    let isToBegin: boolean;
    let standing: StandingReadings;

    useFakeClock();

    beforeEach(() => {
      hand = new PathByHand();
      held = undefined;
      looks = 0;
      part = aPart();
      isToBegin = true;
      standing = new StandingReadings(
        { machine: () => part, isToBegin: () => isToBegin },
        {
          show: (from, reading) => hand.path.show(from, reading),
          machineAnswered: () => hand.sources.machineAnswered(),
          machineLost: () => hand.sources.machineLost(),
        },
      );
    });

    const aPart = () => ({
      standing: () => {
        looks++;
        return held;
      },
    });

    // The fake clock fails a test that leaves a timer behind.
    afterEach(() => standing.dispose());

    const connect = (devices: Partial<ConnectedForBrew>) =>
      hand.connect(devices);
    const machineIs = () => howMachineStands(hand.sources.current());

    it('of a machine as the brew opens, and once a second from then on', async () => {
      connect({ machine: SANREMO_YOU });
      held = { pressure: 0, temperature: 92.846 };
      await advance(5000);
      expect(hand.told).withContext('before it opens').toEqual([]);

      standing.open();
      await advance();
      expect(hand.told).toEqual([
        { seconds: 0, pressure: 0, temperature: 92.85 },
      ]);

      held = { pressure: 1.2, temperature: 93 };
      await advance(999);
      expect(hand.told.length).toBe(1);
      await advance(1);
      expect(hand.path.latest()).toEqual({
        seconds: 0,
        pressure: 1.2,
        temperature: 93,
      });
      await advance(3000);
      expect([hand.told.length, looks]).toEqual([5, 5]);
    });

    it('and recorded nowhere, nor taken for a weight of the brew', async () => {
      connect({ machine: METICULOUS });
      held = { pressure: 3, weight: steady(84), flow: 2 };
      standing.open();
      await advance(3000);

      expect(hand.path.latest()).toEqual({
        seconds: 0,
        weight: 84,
        flow: 0,
        averageFlow: 0,
        pressure: 3,
      });
      expect(hand.brew.recorder.hasData()).toBeFalse();
      expect(hand.heard).toEqual([]);
    });

    it('until its machine is away, which is told once', async () => {
      connect({ machine: SANREMO_YOU });
      held = { pressure: 0, temperature: 93 };
      standing.open();
      await advance();
      held = undefined;
      await advance(5000);
      expect(hand.told.slice(1)).toEqual([{ seconds: 0 }]);

      held = { pressure: 0, temperature: 91 };
      await advance(1000);
      expect(hand.path.latest().temperature).toBe(91);
    });

    it('also of a machine that was lost between two shots: that it answers again is said first', async () => {
      connect({ machine: SANREMO_YOU });
      hand.sources.machineLost();
      standing.open();
      await advance(2000);
      expect(hand.told).toEqual([]);

      held = { pressure: 0, temperature: 93 };
      await advance(1000);
      expect(hand.told).toEqual([{ seconds: 0, pressure: 0, temperature: 93 }]);
    });

    it('but not once the brew has begun, whose readings tell that', async () => {
      connect({ machine: SANREMO_YOU });
      held = { pressure: 0, temperature: 93 };
      standing.open();
      await advance();
      isToBegin = false;
      hand.path.frame(SANREMO_YOU, { pressure: 9, temperature: 92 });
      const { length } = hand.told;
      held = undefined;
      await advance(5000);

      expect(hand.told.length).toBe(length);
      expect(hand.path.latest().pressure).toBe(9);
      expect(machineIs())
        .withContext('the brew hears that itself')
        .toBe('there');
    });

    for (const machineAway of [false, true]) {
      it(`by what stands beside a machine that has gone, until that is back (${machineAway ? 'looked for in vain before' : 'connected'})`, async () => {
        connect({ machine: METICULOUS, machineAway, scale: true });
        hand.path.showScale();
        hand.scale.weigh(18);
        const isShown = () => [hand.path.latest().weight, machineIs()];
        const { sources } = hand;
        const there: MachineFrame = { pressure: 3, weight: steady(84) };
        held = there;
        standing.open();
        await advance();
        expect(isShown()).toEqual([84, 'there']);
        expect(sources.current().unused).toEqual([
          { device: 'scale', why: 'machineMeasures' },
        ]);

        held = undefined;
        await advance(1000);
        expect(isShown()).toEqual([18, 'missing']);
        expect(sources.current().unused).toEqual([]);

        held = there;
        await advance(1000);
        expect(isShown()).toEqual([84, 'there']);
      });
    }

    it('of no machine that the brew before has lost, which goes on to count as away', async () => {
      connect({ machine: SANREMO_YOU, thermometer: true });
      isToBegin = false;
      standing.open();
      held = { pressure: 9, temperature: 92 };
      await advance(2000);
      held = undefined;
      await advance(2000);
      hand.sources.release();
      isToBegin = true;
      await advance(1000);

      expect(machineIs()).toBe('missing');
      expect(hand.sources.current().temperature).toBe('thermometer');
    });

    it('and takes no machine for gone whose connection nobody has opened yet, nor that of another method', async () => {
      connect({ machine: SANREMO_YOU });
      standing.open();
      await advance(2000);
      expect(machineIs()).toBe('there');

      held = { pressure: 0, temperature: 93 };
      await advance(1000);
      part = aPart();
      held = undefined;
      await advance(1000);
      expect(machineIs()).toBe('there');
      expect(hand.path.latest()).toEqual({ seconds: 0 });
    });

    it('by whoever will measure the brew alone', async () => {
      connect({ machine: METICULOUS, scale: true, thermometer: true });
      hand.scale.weigh(18);
      held = { pressure: 3, temperature: 60, weight: steady(84) };
      standing.open();
      await advance();
      standing.pressure({ actual: 5.2, old: 0 });
      standing.temperature({ actual: 88.123, old: 0 });

      const { weight, pressure, temperature } = hand.path.latest();
      expect([weight, pressure, temperature]).toEqual([84, 3, undefined]);
    });

    it('of the sensors with each reading that their links tell', () => {
      const sensors = {
        pressure: new RecordedPressure(),
        temperature: new FakeThermometer(),
      };
      const unexpected = () => fail('That is no part of the brew');
      const links = new SensorLinks(
        {
          pressureSensor: () => sensors.pressure,
          thermometer: () => sensors.temperature,
          isSource: () => true,
          running: () => false,
          waitsForWeight: () => false,
          startsAt: () => ({}),
        },
        {
          standing,
          pressure: unexpected,
          temperature: unexpected,
          reached: unexpected,
          silent: unexpected,
          failed: unexpected,
        },
      );
      const report = (sensor: Sensor, actual: number) => {
        const reading = { actual, old: 0, date: new Date() };
        if (sensor === 'pressure') {
          sensors.pressure.pressureChange.emit(reading);
        } else {
          sensors.temperature.temperatureChange.emit(reading);
        }
      };
      connect({ pressureSensor: true, thermometer: true });
      links.open();
      report('pressure', 0.123);
      report('temperature', 92.456);
      report('pressure', 0.2);

      expect(hand.told).toEqual([
        { seconds: 0, pressure: 0.12 },
        { seconds: 0, pressure: 0.12, temperature: 92.46 },
        { seconds: 0, pressure: 0.2, temperature: 92.46 },
      ]);
      expect(hand.brew.recorder.hasData()).toBeFalse();
      links.dispose();
    });

    it('to nobody once the brew is left, whoever opens it then', async () => {
      connect({ machine: SANREMO_YOU });
      held = { pressure: 0, temperature: 93 };
      standing.open();
      await advance(1000);
      const { length } = hand.told;
      standing.dispose();
      standing.open();
      await advance(5000);

      expect(hand.told.length).toBe(length);
      expect(looks).toBe(length);
    });
  });

  describe('of the machine of a method, through its driver', () => {
    let screen: ScreenWithMachine;
    let hand: PathByHand;
    let link: MachineLink;
    let runs: boolean;
    let standing: StandingReadings | undefined;

    beforeEach(() => {
      screen = new ScreenWithMachine();
      hand = new PathByHand();
      runs = false;
    });

    afterEach(async () => {
      link?.dispose();
      standing?.dispose();
      expect(await screen.close())
        .withContext('still going on')
        .toEqual([]);
    });

    /** Shows it from the opening of a brew on, as whoever runs that joins the parts. */
    const open = async (stub: MachineStub) => {
      await screen.open(stub);
      await advance(1000);
      const { type } = stub.connection;
      link = new MachineLink(
        asksBrew({
          connection: screen.machine.connection,
          choice: () => ({ type, params: stub.brewParams }) as ChosenAtMachine,
        }),
        {
          ...notedInto([]),
          frame: (machine, frame) => hand.path.frame(machine.type, frame),
        },
      );
      hand.connect({ machine: type });
      standing = new StandingReadings(
        {
          machine: () => link.part(),
          isToBegin: () => !runs || link.awaitsReadings(),
        },
        {
          show: (from, reading) => hand.path.show(from, reading),
          machineAnswered: () => hand.sources.machineAnswered(),
          machineLost: () => hand.sources.machineLost(),
        },
      );
      screen.sent();
      standing.open();
      await advance();
    };
    const start = (cause: StartCause) => {
      runs = true;
      link.prepareStart(cause);
      link.begin();
    };

    const KNOWN: Readonly<Record<string, object>> = {
      Meticulous: { pressure: 0, weight: 0, flow: 0, averageFlow: 0 },
      'Move 2': { pressure: 0, temperature: 93 },
      // The others tell nothing, or only once a brew has opened their connection.
    };
    for (const [name, kind] of Object.entries(MACHINE_KINDS)) {
      const known = KNOWN[name];
      it(`is ${known ? 'there' : 'not known'} without a word to a ${name}`, async () => {
        await open(kind.there());
        await advance(5000);
        expect(hand.path.latest()).toEqual({ seconds: 0, ...known });
        expect(screen.sent()).toEqual([]);
      });
    }

    describe('goes on in a brew that runs, until the machine shows its shot', () => {
      /** A brew before this one has opened the connection of a Sanremo YOU. */
      const openAgain = async (machine: SanremoStub) => {
        await open(machine);
        start('scaleButton');
        await advance(1000);
        runs = false;
        link.leave();
        link.forget();
        await advance(1000);
        expect(hand.path.latest().temperature).toBe(93);
        machine.celsius = 94.5;
      };

      it('where somebody has begun it with the button of the scale', async () => {
        const machine = new SanremoStub();
        await openAgain(machine);
        start('scaleButton');
        await advance(2000);
        expect(hand.path.latest().temperature).toBe(94.5);

        machine.pressProgram(1);
        await advance(500);
        const { length } = hand.told;
        await advance(1000);
        expect(hand.path.latest().pressure).toBeGreaterThan(2);
        expect(hand.told.length - length).toBe(10);
      });

      it('where a Sanremo YOU has not taken the start', async () => {
        const machine = new SanremoStub();
        await openAgain(machine);
        machine.unreachable = true;
        start('button');
        await advance(2000);
        expect(hand.path.latest().temperature).toBe(94.5);
      });

      it('where a Meticulous could not load the profile', async () => {
        const machine = aMeticulous();
        machine.failing.add('load');
        await open(machine);
        start('button');
        machine.put(84);
        await advance(2000);
        expect(hand.path.latest().weight).toBe(84);

        machine.brew();
        await advance(3000);
        expect(hand.path.latest()).toEqual(
          jasmine.objectContaining({ weight: 0, pressure: 3 }),
        );
      });
    });
  });
});
