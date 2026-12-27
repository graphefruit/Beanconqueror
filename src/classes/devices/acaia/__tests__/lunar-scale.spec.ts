/**
 * LunarScale on the new Acaia driver: it passes the advertised name and the discovered
 * characteristics on, forwards weights, tare and timer events, keeps the battery level,
 * and its commands reach the scale.
 */
import { FakeBle } from '../../../../test-utils/fake-ble';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import {
  SCALE_TIMER_COMMAND,
  TimerEvent,
  WeightChangeEvent,
} from '../../bluetoothDevice';
import { LunarScale } from '../../lunarScale';
import { ScaleType } from '../../types';
import {
  batteryItem,
  characteristicsOf,
  eventFrame,
  ISSC_SERVICE,
  KEY,
  keyItem,
  label,
  LEGACY_SERVICE,
  NAMES,
  peripheral,
  ST_SERVICE,
  timerItem,
  usePlatform,
  weightFrame,
  weightItem,
} from './acaia-test-kit';

describe('LunarScale on the Open Protocol driver', () => {
  let ble: FakeBle;
  let scale: LunarScale | null;
  let weights: WeightChangeEvent[];
  let timers: (TimerEvent | null)[];
  let tares: number;
  /** The order of tare, timer and weight reports. */
  let reports: string[];

  beforeEach(() => {
    installFakeClock();
    ble = new FakeBle();
    ble.install();
    usePlatform('android');
    scale = null;
    weights = [];
    timers = [];
    tares = 0;
    reports = [];
  });

  afterEach(() => {
    expect(ble.calls.filter((call) => call.method === 'write'))
      .withContext('written with response')
      .toEqual([]);
    scale?.disconnectTriggered();
    discardPendingTimers();
    uninstallFakeClock();
    ble.uninstall();
  });

  async function connected(
    name: string | undefined,
    characteristics = characteristicsOf(ISSC_SERVICE),
  ): Promise<LunarScale> {
    const lunar = new LunarScale(
      peripheral(name, characteristics),
      ScaleType.LUNAR,
    );
    scale = lunar;
    lunar.weightChange.subscribe((event) => {
      weights.push(event);
      reports.push(`weight ${event.actual}`);
    });
    lunar.timerEvent.subscribe((event) => {
      timers.push(event);
      reports.push(`timer ${event?.command}`);
    });
    lunar.tareEvent.subscribe(() => {
      tares++;
      reports.push('tare');
    });
    await advance(0);
    return lunar;
  }

  async function send(bytes: Uint8Array | number[]): Promise<void> {
    ble.notify(bytes);
    await advance(0);
  }

  const writeNames = () =>
    ble.writes.map((call) => label(call.bytes ?? new Uint8Array(0)));

  it('passes the advertised name on: an Umbra, which has no timer, gets no timer command', async () => {
    const lunar = await connected(NAMES.UMBRA, characteristicsOf(ST_SERVICE));
    await send(weightFrame(0));

    await lunar.setTimer(SCALE_TIMER_COMMAND.START);
    await advance(300);

    expect(writeNames().slice(0, 3)).toEqual([
      'identify',
      'notification request',
      'heartbeat',
    ]);
    expect(writeNames().some((name) => name.startsWith('timer'))).toBe(false);
  });

  it('connects a scale whose name is missing, heartbeat first', async () => {
    await connected(undefined, characteristicsOf(LEGACY_SERVICE));

    expect(writeNames().slice(0, 2)).toEqual(['heartbeat', 'identify']);
  });

  it('stops the driver on release, with no Bluetooth call', async () => {
    // Arrange
    const lunar = await connected(NAMES.LUNAR);
    await send(weightFrame(0));
    let stalls = 0;
    lunar.connectionStalled.subscribe(() => stalls++);
    const callsBefore = ble.calls.length;

    // Act
    lunar.release();
    await advance(10_000);

    // Assert: no heartbeat, request or stall after the release.
    expect(ble.calls.length).toBe(callsBefore);
    expect(stalls).toBe(0);
  });

  it('throws from its constructor when the scale offers no Acaia service', () => {
    expect(
      () => new LunarScale(peripheral(NAMES.LUNAR, []), ScaleType.LUNAR),
    ).toThrow();
  });

  it('reports the weight, never as stable', async () => {
    await connected(NAMES.LUNAR);

    await send(weightFrame(362, 1));
    await send(weightFrame(25, 1, { negative: true, changing: true }));

    expect(weights.map((event) => event.actual)).toEqual([36.2, -2.5]);
    expect(weights.map((event) => event.stable)).toEqual([false, false]);
    expect(scale?.getWeight()).toBe(-2.5);
  });

  it('reports the tare button before the weight of its notification', async () => {
    await connected(NAMES.LUNAR);

    await send(eventFrame(keyItem(KEY.TARE), weightItem(100, 1)));

    expect(reports).toEqual(['tare', 'weight 10']);
    expect(tares).toBe(1);
  });

  it('reports the timer buttons as timer events with their data', async () => {
    await connected(NAMES.LUNAR);

    await send(eventFrame(keyItem(KEY.START), weightItem(0, 1)));
    await send(
      eventFrame(keyItem(KEY.STOP), timerItem(0, 5, 3), weightItem(0, 1)),
    );
    await send(
      eventFrame(keyItem(KEY.RESET), timerItem(0, 0, 0), weightItem(0, 1)),
    );

    expect(timers).toEqual([
      { command: SCALE_TIMER_COMMAND.START, data: jasmine.any(Number) },
      { command: SCALE_TIMER_COMMAND.STOP, data: 5300 },
      { command: SCALE_TIMER_COMMAND.RESET, data: 0 },
    ]);
  });

  it('keeps the battery level of a battery item', async () => {
    const lunar = await connected(NAMES.LUNAR);

    await send(eventFrame(batteryItem(64)));

    expect(lunar.batteryLevel).toBe(64);
  });

  it('sends a tare and timer commands asked for before the first frame once it arrives', async () => {
    const lunar = await connected(NAMES.LUNAR);
    await lunar.tare();
    await lunar.setTimer(SCALE_TIMER_COMMAND.START);
    const before = writeNames();

    await advance(500);
    await send(weightFrame(0));
    await advance(1000);

    expect(before).not.toContain('tare');
    expect(writeNames()).toContain('tare');
    expect(writeNames()).toContain('timer start #0');
  });

  it('routes setTimer to start, stop and reset', async () => {
    const lunar = await connected(NAMES.LUNAR);
    await send(weightFrame(0));

    await lunar.setTimer(SCALE_TIMER_COMMAND.START);
    await advance(300);
    await lunar.setTimer(SCALE_TIMER_COMMAND.STOP);
    await advance(300);
    await lunar.setTimer(SCALE_TIMER_COMMAND.RESET);
    await advance(300);

    expect(writeNames().filter((name) => name.startsWith('timer'))).toEqual([
      'timer start #0',
      'timer stop #1',
      'timer reset #2',
    ]);
  });
});
