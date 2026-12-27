import {
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { Property } from '../../ble.types';
import { sameUuid } from '../open-protocol';
import {
  AcaiaHarness,
  characteristicsOf,
  DEVICE_ID,
  NAMES,
  ST_SERVICE,
  weightFrame,
} from './acaia-test-kit';

// The layout of a newer Pyxis with an STMicroelectronics BLE module: service
// FE40, write characteristic FE41, notify characteristic FE42. The Open
// Protocol driver writes everything without response, on every service.
describe('AcaiaScale on a Pyxis with an ST BLE module', () => {
  let h: AcaiaHarness | null;

  beforeEach(() => {
    installFakeClock();
    h = null;
  });

  afterEach(() => {
    h?.dispose();
    discardPendingTimers();
    uninstallFakeClock();
  });

  async function connected(writeProperties: Property[]): Promise<AcaiaHarness> {
    h = new AcaiaHarness({
      name: NAMES.PYXIS2,
      characteristics: characteristicsOf(ST_SERVICE, 'long', writeProperties),
    });
    await h.connect();
    await h.at(100);
    await h.send(weightFrame(0));
    await h.at(200);
    h.scale.tare();
    h.scale.startTimer();
    await h.at(2000);
    return h;
  }

  it('finds the FE40 service with its FE41 write and FE42 notify characteristics', async () => {
    // Act
    const scale = await connected([Property.WRITE_WITHOUT_RESPONSE]);

    // Assert
    const start = scale.ble.calls.find(
      (call) => call.method === 'startNotification',
    );
    expect(start?.deviceId).toBe(DEVICE_ID);
    expect(sameUuid(start?.service, ST_SERVICE.service)).toBe(true);
    expect(sameUuid(start?.characteristic, ST_SERVICE.notify)).toBe(true);
    for (const write of scale.ble.writes) {
      expect(sameUuid(write.service, ST_SERVICE.service)).toBe(true);
      expect(sameUuid(write.characteristic, ST_SERVICE.write)).toBe(true);
    }
  });

  for (const [title, properties] of [
    ['only allows that', [Property.WRITE_WITHOUT_RESPONSE]],
    ['also allows Write', [Property.WRITE, Property.WRITE_WITHOUT_RESPONSE]],
  ] as const) {
    it(`writes everything without response when FE41 ${title}`, async () => {
      // Act
      const scale = await connected([...properties]);

      // Assert
      expect(scale.writeNamesWithoutHeartbeats()).toEqual([
        'identify',
        'notification request',
        'tare',
        'timer start #0',
      ]);
      expect(
        scale.ble.writes.every(
          (call) => call.method === 'writeWithoutResponse',
        ),
      ).toBe(true);
    });
  }
});
