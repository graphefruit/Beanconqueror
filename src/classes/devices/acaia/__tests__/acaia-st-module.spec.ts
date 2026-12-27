import { FakeBle } from '../../../../test-utils/fake-ble';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { Characteristic, Property } from '../../ble.types';
import { AcaiaScale } from '../acaia';

// The layout of a newer Pyxis with an STMicroelectronics BLE module: service
// FE40, write characteristic FE41, notify characteristic FE42.
const ST_SERVICE = '0000fe40-cc7a-482a-984a-7f2ed5b3e58f';
const ST_TX = '0000fe41-8e22-4541-9d4c-21edae82ed19';
const ST_RX = '0000fe42-8e22-4541-9d4c-21edae82ed19';

function stModule(txProperties: Property[]): Characteristic[] {
  return [
    {
      service: ST_SERVICE,
      characteristic: ST_RX,
      properties: [Property.NOTIFY],
    },
    { service: ST_SERVICE, characteristic: ST_TX, properties: txProperties },
  ];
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
    scale = new AcaiaScale(
      'AA:BB',
      stModule([Property.WRITE_WITHOUT_RESPONSE]),
    );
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

  it('writes everything without response when FE41 only allows that', async () => {
    // Arrange
    const api = (
      window as unknown as {
        ble: {
          write: (...args: unknown[]) => void;
          writeWithoutResponse: (...args: unknown[]) => void;
        };
      }
    ).ble;
    const write = spyOn(api, 'write').and.callThrough();
    const writeWithoutResponse = spyOn(
      api,
      'writeWithoutResponse',
    ).and.callThrough();
    scale = new AcaiaScale(
      'AA:BB',
      stModule([Property.WRITE_WITHOUT_RESPONSE]),
    );
    void scale.connect(() => undefined);
    await advance(200);

    // Act: a notification makes the driver send its heartbeat.
    await advance(5_000);
    ble.notify([0x00]);
    await advance(10);

    // Assert
    expect(write).not.toHaveBeenCalled();
    expect(writeWithoutResponse).toHaveBeenCalledWith(
      'AA:BB',
      ST_SERVICE,
      ST_TX,
      jasmine.any(ArrayBuffer),
      jasmine.any(Function),
      jasmine.any(Function),
    );
  });

  it('still writes the heartbeat with response when FE41 allows it', async () => {
    // Arrange
    const api = (
      window as unknown as { ble: { write: (...args: unknown[]) => void } }
    ).ble;
    const write = spyOn(api, 'write').and.callThrough();
    scale = new AcaiaScale(
      'AA:BB',
      stModule([Property.WRITE, Property.WRITE_WITHOUT_RESPONSE]),
    );
    void scale.connect(() => undefined);
    await advance(200);

    // Act
    await advance(5_000);
    ble.notify([0x00]);
    await advance(10);

    // Assert
    expect(write).toHaveBeenCalled();
  });
});
