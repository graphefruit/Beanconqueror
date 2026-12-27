/**
 * Replays the notifications captured from a real Pyxis2 (ACAIAS-P, ST module) during a
 * pour through AcaiaScale: every weight the reference implementation decodes, and
 * exactly one TIMER_START and one TIMER_STOP from the scale's two timer messages.
 */
import {
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { EventType } from '../acaia';
import { hex } from '../open-protocol/__tests__/hex';
import pour from '../open-protocol/__tests__/pyxis2-pour.json';
import {
  AcaiaHarness,
  characteristicsOf,
  NAMES,
  ST_SERVICE,
  TIMER_EVENTS,
} from './acaia-test-kit';

/** Time between two captured notifications; the scale sends about 20 a second. */
const NOTIFICATION_GAP_MS = 50;

describe('AcaiaScale replaying a captured Pyxis2 pour', () => {
  let h: AcaiaHarness;

  beforeEach(() => installFakeClock());

  afterEach(() => {
    h?.dispose();
    discardPendingTimers();
    uninstallFakeClock();
  });

  async function replay(): Promise<AcaiaHarness> {
    h = new AcaiaHarness({
      name: NAMES.PYXIS2,
      characteristics: characteristicsOf(ST_SERVICE),
    });
    await h.connect();
    for (const chunk of pour.chunks) {
      await h.at(h.now + NOTIFICATION_GAP_MS);
      await h.send(hex(chunk));
    }
    return h;
  }

  it('reports every weight of the pour, as the reference implementation decodes them', async () => {
    // Act
    const scale = await replay();

    // Assert
    const expected = pour.expected.weights.map(Number);
    expect(expected.length).toBe(602);
    expect(scale.weights()).toEqual(expected);
    expect(scale.weights()[scale.weights().length - 1]).toBe(45.92);
  });

  it('reports exactly one TIMER_START and one TIMER_STOP, in that order', async () => {
    // Act
    const scale = await replay();

    // Assert
    expect(scale.eventsOf(...TIMER_EVENTS)).toEqual([
      [EventType.TIMER_START, jasmine.any(Number)],
      [EventType.TIMER_STOP, jasmine.any(Number)],
    ]);
  });

  it('reports the status of the pour as settings, and no tare', async () => {
    // Act
    const scale = await replay();

    // Assert
    expect(scale.eventsOf(EventType.SETTINGS)[0]).toEqual([
      EventType.SETTINGS,
      { battery: 0x4f, units: 'grams' },
    ]);
    expect(scale.eventsOf(EventType.TARE)).toEqual([]);
  });

  it('stays connected through the pour and writes only the sequence, without response', async () => {
    // Act
    const scale = await replay();

    // Assert
    expect(scale.stalls).toBe(0);
    expect(scale.writeNamesWithoutHeartbeats()).toEqual([
      'identify',
      'notification request',
    ]);
    expect(
      scale.ble.writes.every((call) => call.method === 'writeWithoutResponse'),
    ).toBe(true);
  });
});
