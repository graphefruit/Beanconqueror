import { FakeBle } from '../../../test-utils/fake-ble';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../test-utils/fake-clock';
import { PeripheralData, Property } from '../ble.types';
import { LunarScale } from '../lunarScale';
import { ScaleType } from '../types';

const SERVICE = '0000fe40-cc7a-482a-984a-7f2ed5b3e58f';
const TX = '0000fe41-8e22-4541-9d4c-21edae82ed19';
const RX = '0000fe42-8e22-4541-9d4c-21edae82ed19';

const PYXIS: PeripheralData = {
  id: 'AA:BB',
  name: 'ACAIAS-P 0A1B2C',
  advertising: {},
  rssi: -50,
  characteristics: [
    { service: SERVICE, characteristic: RX, properties: [Property.NOTIFY] },
    {
      service: SERVICE,
      characteristic: TX,
      properties: [Property.WRITE_WITHOUT_RESPONSE],
    },
  ],
};

describe('LunarScale that stops sending', () => {
  let ble: FakeBle;
  let scale: LunarScale;
  let stalls: number;

  beforeEach(async () => {
    installFakeClock();
    ble = new FakeBle();
    ble.install();
    stalls = 0;
    scale = new LunarScale(PYXIS, ScaleType.LUNAR);
    scale.connectionStalled.subscribe(() => stalls++);
    await advance(200);
  });

  afterEach(() => {
    scale.disconnectTriggered();
    discardPendingTimers();
    uninstallFakeClock();
    ble.uninstall();
  });

  it('reports a stalled connection once, 3 s after the last notification', async () => {
    // Arrange
    ble.notify([0x00]);
    await advance(1_000);

    // Act
    await advance(10_000);

    // Assert
    expect(stalls).toBe(1);
  });

  it('reports nothing while notifications keep coming', async () => {
    // Arrange & Act
    for (let i = 0; i < 20; i++) {
      ble.notify([0x00]);
      await advance(500);
    }

    // Assert
    expect(stalls).toBe(0);
  });

  it('reports nothing before the first notification', async () => {
    // Act
    await advance(10_000);

    // Assert
    expect(stalls).toBe(0);
  });

  it('reports nothing once the link was dropped', async () => {
    // Arrange
    ble.notify([0x00]);

    // Act
    scale.disconnectTriggered();
    await advance(10_000);

    // Assert
    expect(stalls).toBe(0);
  });
});
