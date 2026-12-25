import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import type { ChosenAtMachine } from '../brew-session';
import { MachineLink } from '../machine-link';
import type { MachineFrame } from '../machines/brew-machine';
import type { ConnectedForBrew } from '../rules/measure-sources';
import { SensorLinks, type Sensor } from '../sensor-links';
import { StandingReadings } from '../standing-readings';
import { MACHINE_KINDS } from './machine-kinds';
import type { MachineStub } from './machine-stubs';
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
    let looks: number;
    let machineAnswered: () => void;
    let isToBegin: boolean;
    let standing: StandingReadings;

    useFakeClock();

    beforeEach(() => {
      hand = new PathByHand();
      held = undefined;
      looks = 0;
      machineAnswered = () => undefined;
      isToBegin = true;
      standing = new StandingReadings(
        {
          machine: () => ({
            standing: () => {
              looks++;
              return held;
            },
          }),
          isToBegin: () => isToBegin,
        },
        {
          show: (from, reading) => hand.path.show(from, reading),
          machineAnswered: () => machineAnswered(),
        },
      );
    });

    // The fake clock fails a test that leaves a timer behind.
    afterEach(() => standing.dispose());

    const connect = (devices: Partial<ConnectedForBrew>) =>
      hand.connect(devices);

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
      connect({ machine: SANREMO_YOU, machineAway: true });
      machineAnswered = () => connect({ machine: SANREMO_YOU });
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
      expect(looks).toBe(1);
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
      expect([weight, pressure, temperature]).toEqual([84, 3, 88.12]);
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
    let standing: StandingReadings | undefined;

    beforeEach(() => (screen = new ScreenWithMachine()));

    afterEach(async () => {
      standing?.dispose();
      expect(await screen.close())
        .withContext('still going on')
        .toEqual([]);
    });

    /** Shows five seconds of it, and returns what a view has by then. */
    const showsOf = async (stub: MachineStub) => {
      await screen.open(stub);
      await advance(1000);
      const { type } = stub.connection;
      const link = new MachineLink(
        asksBrew({
          connection: screen.machine.connection,
          choice: () => ({ type, params: stub.brewParams }) as ChosenAtMachine,
        }),
        notedInto([]),
      );
      const hand = new PathByHand();
      hand.connect({ machine: type });
      standing = new StandingReadings(
        { machine: () => link.part(), isToBegin: () => true },
        {
          show: (from, reading) => hand.path.show(from, reading),
          machineAnswered: () => undefined,
        },
      );
      screen.sent();
      standing.open();
      await advance(5000);
      return hand.path.latest();
    };

    const KNOWN: Readonly<Record<string, object>> = {
      Meticulous: { pressure: 0, weight: 0, flow: 0, averageFlow: 0 },
      'Move 2': { pressure: 0, temperature: 93 },
      // The others tell nothing, or only once a brew has opened their connection.
    };
    for (const [name, kind] of Object.entries(MACHINE_KINDS)) {
      const known = KNOWN[name];
      it(`is ${known ? 'there' : 'not known'} without a word to a ${name}`, async () => {
        expect(await showsOf(kind.there())).toEqual({ seconds: 0, ...known });
        expect(screen.sent()).toEqual([]);
      });
    }
  });
});
