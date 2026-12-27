import { FakeBle } from '../../../test-utils/fake-ble';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../test-utils/fake-clock';
import {
  characteristicsOf,
  NAMES,
  peripheral,
  ST_SERVICE,
  usePlatform,
  weightFrame,
} from '../acaia/__tests__/acaia-test-kit';
import { LunarScale } from '../lunarScale';
import { ScaleType } from '../types';

// A Pyxis2 with the ST module: service FE40, notify FE42, write FE41. On the Open
// Protocol driver, no valid frame for 5 s (counted from the start of the connection
// until the first frame) is a stall, checked every 250 ms.
const PYXIS = peripheral(NAMES.PYXIS2, characteristicsOf(ST_SERVICE));

describe('LunarScale that stops sending', () => {
  let ble: FakeBle;
  let scale: LunarScale;
  let stalls: number;

  beforeEach(async () => {
    installFakeClock();
    ble = new FakeBle();
    ble.install();
    usePlatform('android');
    stalls = 0;
    scale = new LunarScale(PYXIS, ScaleType.LUNAR);
    scale.connectionStalled.subscribe(() => stalls++);
    await advance(0);
  });

  afterEach(() => {
    scale.disconnectTriggered();
    discardPendingTimers();
    uninstallFakeClock();
    ble.uninstall();
  });

  it('reports a stalled connection once, 5 s after the last frame', async () => {
    // Arrange
    ble.notify(weightFrame(0));
    await advance(4_999);
    expect(stalls).withContext('before 5 s').toBe(0);

    // Act
    await advance(10_000);

    // Assert
    expect(stalls).toBe(1);
  });

  it('reports nothing while frames keep coming', async () => {
    // Arrange & Act
    for (let i = 0; i < 20; i++) {
      ble.notify(weightFrame(0));
      await advance(500);
    }

    // Assert
    expect(stalls).toBe(0);
  });

  it('reports a scale that never answers, 5 s after the start', async () => {
    // Act
    await advance(4_999);
    const before = stalls;
    await advance(10_000);

    // Assert
    expect(before).toBe(0);
    expect(stalls).toBe(1);
  });

  it('reports nothing once the link was dropped', async () => {
    // Arrange
    ble.notify(weightFrame(0));

    // Act
    scale.disconnectTriggered();
    await advance(10_000);

    // Assert
    expect(stalls).toBe(0);
  });
});
