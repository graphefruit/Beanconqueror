import { FakeBle } from '../../../test-utils/fake-ble';
import { advance, useFakeClock } from '../../../test-utils/fake-clock';
import { JimmyScale } from '../jimmyScale';
import { ScaleType } from '../types';

/** The first byte of the commands. */
const NEXT_UNIT = 0x0b;
const NEXT_MODE = 0x04;
const TARE = 0x07;
const MODES = 6;
const SCALE_ONLY = 1;
/** Added to the mode of a scale that shows ounces. */
const OUNCES = 0x08;

describe('JimmyScale', () => {
  useFakeClock();

  let ble: FakeBle;
  let scale: JimmyScale;

  beforeEach(() => {
    ble = new FakeBle();
    ble.install();
    scale = new JimmyScale(
      { id: 'AA:BB', name: 'HIROIA JIMMY', rssi: -50 } as never,
      ScaleType.JIMMY,
    );
  });

  afterEach(async () => {
    scale.disconnectTriggered();
    // A wait between two commands runs out; the clock fails on any other timer.
    await advance(1_000);
    ble.uninstall();
  });

  /** A status message: mode with unit, and the weight in the unit's smallest step. */
  function status(mode: number, value = 0): number[] {
    const weight = value & 0xffff;
    return [mode, 0, 0, 0, weight & 0xff, weight >> 8, value < 0 ? 0xff : 0];
  }

  it('switches to grams and to weighing only, then leaves the scale alone', async () => {
    let ounces = true;
    let mode = 3;
    let heard = 0;
    /** The scale follows each command and tells its state ten times a second. */
    async function weigh(ms: number): Promise<void> {
      for (let passed = 0; passed < ms; passed += 100) {
        await advance(100);
        for (const [command] of ble.written.slice(heard)) {
          ounces = ounces !== (command === NEXT_UNIT);
          mode = command === NEXT_MODE ? (mode % MODES) + 1 : mode;
        }
        heard = ble.written.length;
        ble.notify(status(mode + (ounces ? OUNCES : 0), 362));
      }
    }

    await weigh(5_000);
    expect([ounces, mode]).toEqual([false, SCALE_ONLY]);
    expect(scale.getWeight()).toBe(36.2);

    const commands = ble.written.length;
    await weigh(10_000);
    expect(ble.written.length).toBe(commands);
  });

  it('sends nothing more once the connection is gone, also before the scale told its state', async () => {
    await advance(1_000);
    scale.disconnectTriggered();
    const commands = ble.written.length;

    await advance(10_000);

    expect(commands).toBeGreaterThan(0);
    expect(ble.written.length).toBe(commands);
  });

  it('gives up on a scale that never tells its state', async () => {
    await advance(60_000);
    const commands = ble.written.length;

    await advance(60_000);

    expect(commands).toBeGreaterThan(0);
    expect(ble.written.length).toBe(commands);
  });

  it('gets no command when it already weighs in grams, and two to tare', async () => {
    ble.notify(status(SCALE_ONLY, 362));
    await advance(1_000);
    expect(ble.written.length).toBe(0);

    void scale.tare();
    expect(scale.getWeight()).toBe(0);
    await advance(200);

    expect(ble.written.map(([command]) => command)).toEqual([TARE, TARE]);
  });

  it('reads grams and ounces, also below zero', () => {
    const weights: number[] = [];
    scale.weightChange.subscribe(({ actual }) => weights.push(actual));

    ble.notify(status(SCALE_ONLY, 362));
    ble.notify(status(SCALE_ONLY, -25));
    ble.notify(status(SCALE_ONLY + OUNCES, 1_277));

    expect(weights).toEqual([36.2, -2.5, 1.277]);
  });
});
