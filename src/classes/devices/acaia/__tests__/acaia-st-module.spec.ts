import { FakeBle } from '../../../../test-utils/fake-ble';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { Characteristic } from '../../ble.types';
import { AcaiaScale } from '../acaia';

// The layout of a newer Pyxis with an STMicroelectronics BLE module: service
// FE40, write characteristic FE41, notify characteristic FE42.
const ST_SERVICE = '0000fe40-cc7a-482a-984a-7f2ed5b3e58f';
const ST_TX = '0000fe41-8e22-4541-9d4c-21edae82ed19';
const ST_RX = '0000fe42-8e22-4541-9d4c-21edae82ed19';

function stModule(): Characteristic[] {
  return [
    { service: ST_SERVICE, characteristic: ST_RX },
    { service: ST_SERVICE, characteristic: ST_TX },
  ] as Characteristic[];
}

describe('AcaiaScale on a Pyxis with an ST BLE module', () => {
  let ble: FakeBle;
  let scale: AcaiaScale | null;

  beforeEach(() => {
    installFakeClock();
    ble = new FakeBle();
    ble.install();
    scale = null;
  });

  afterEach(() => {
    scale?.disconnectTriggered();
    discardPendingTimers();
    uninstallFakeClock();
    ble.uninstall();
  });

  it('finds the FE40 service with its FE41 write and FE42 notify characteristics', async () => {
    // Arrange
    const startNotification = spyOn(
      (
        window as unknown as {
          ble: { startNotification: (...args: unknown[]) => void };
        }
      ).ble,
      'startNotification',
    ).and.callThrough();

    // Act
    scale = new AcaiaScale('AA:BB', stModule());
    void scale.connect(() => undefined);
    await advance(200);

    // Assert
    expect(startNotification).toHaveBeenCalledWith(
      'AA:BB',
      ST_SERVICE,
      ST_RX,
      jasmine.any(Function),
      jasmine.any(Function),
    );
  });
});
