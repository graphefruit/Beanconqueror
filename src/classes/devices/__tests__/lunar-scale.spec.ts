import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { FakeScale } from '../../../stores/devices/__tests__/fake-devices';
import { FakeBle, settle } from '../../../test-utils/fake-ble';
import { Settings } from '../../settings/settings';
import { Characteristic, PeripheralData } from '../ble.types';
import { SCALE_TIMER_COMMAND } from '../bluetoothDevice';
import { LunarScale } from '../lunarScale';
import { BluetoothTypes, ScaleType } from '../types';

const FE40 = '0000FE40-CC7A-482A-984A-7F2ED5B3E58F';
const FE40_CHARACTERISTICS = [
  { service: FE40, characteristic: '0000FE42-8E22-4541-9D4C-21EDAE82ED19' },
  { service: FE40, characteristic: '0000FE41-8E22-4541-9D4C-21EDAE82ED19' },
] as Characteristic[];
const SHORT_1820_CHARACTERISTICS = [
  { service: '1820', characteristic: '2A80' },
] as Characteristic[];

/** A frame with the checksum of section 3 of the Acaia Open Protocol. */
function frame(type: number, payload: number[]): number[] {
  let even = 0;
  let odd = 0;
  payload.forEach((byte, i) =>
    i % 2 === 0 ? (even = (even + byte) & 0xff) : (odd = (odd + byte) & 0xff),
  );
  return [0xef, 0xdd, type, ...payload, even, odd];
}
const hex = (data: Uint8Array) =>
  Array.from(data, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(
    ' ',
  );
const OPEN_IDENTIFY =
  'EF DD 0B 30 31 32 33 34 35 36 37 38 39 30 31 32 33 34 9A 6D';

describe('LunarScale', () => {
  describe('recognises an Acaia scale', () => {
    it('by every name it recognised before', () => {
      for (const name of [
        'ACAIAL1279B',
        'ACAIAS-P1A2B',
        'ACAIAM-O1A2B',
        'LUNAR1234',
        'PYXIS89A81F',
        'PROCHBT001',
        'PEARLS1A2B',
        'CINCO',
      ]) {
        expect(LunarScale.test({ name })).withContext(name).toBeTrue();
      }
    });

    it('by the Umbra and Cosmo prefixes, ignoring case', () => {
      for (const name of ['UMBRA-1A2B', 'umbra1A2B', 'COSMO-1A2B', 'Cosmo1']) {
        expect(LunarScale.test({ name })).withContext(name).toBeTrue();
      }
    });

    it('not by other names', () => {
      for (const name of ['INFOS1A2B', 'Decent Scale', 'UMBR']) {
        expect(LunarScale.test({ name })).withContext(name).toBeFalsy();
      }
      expect(LunarScale.test({})).toBeFalsy();
    });
  });

  describe('connected', () => {
    let ble: FakeBle;
    let scale: LunarScale;
    let connectionMode: string;
    /** The name the settings know the scale by, '' for none. */
    let knownName: string;

    beforeEach(() => {
      jasmine.clock().install();
      ble = new FakeBle();
      ble.install();
      connectionMode = 'V3';
      knownName = '';
      spyOn(UISettingsStorage, 'getInstance').and.callFake(
        () =>
          ({
            getSettings: () =>
              Object.assign(new Settings(), {
                bluetooth_scale_acaia_connection_mode: connectionMode,
                known_bluetooth_devices: [
                  {
                    kind: BluetoothTypes.SCALE,
                    type: ScaleType.LUNAR,
                    id: 'aa:bb',
                    name: knownName,
                    label: 'Kitchen',
                    last_connected: 0,
                    platform: 'android' as const,
                  },
                ],
              }),
          }) as unknown as UISettingsStorage,
      );
    });

    afterEach(() => {
      scale?.disconnectTriggered();
      ble.uninstall();
      jasmine.clock().uninstall();
    });

    async function connect(
      name: string,
      characteristics: Characteristic[],
      mode = 'V3',
    ) {
      connectionMode = mode;
      scale = new LunarScale(
        { id: 'AA:BB', name, characteristics } as unknown as PeripheralData,
        ScaleType.LUNAR,
      );
      await settle(200);
    }

    it('opens a scale that offers only the FE40 service even in legacy mode', async () => {
      await connect('ACAIA', FE40_CHARACTERISTICS, 'V1');

      expect(ble.written.map(hex)).toContain(OPEN_IDENTIFY);
    });

    it('opens a Pyxis2 with the open protocol and reads its weight in grams', async () => {
      await connect('ACAIAS-P1A2B', FE40_CHARACTERISTICS, 'V1');
      const weights: number[] = [];
      scale.weightChange.subscribe((event) => weights.push(event.actual));

      ble.notify(frame(0x0c, [0x08, 0x05, 0xef, 0x04, 0x00, 0x00, 0x01, 0x0c]));
      await settle(100);

      expect(weights).toEqual([126.3]);
    });

    it('opens a Pearl S and a Lunar with the open protocol in the open protocol mode', async () => {
      await connect('PEARLS1A2B', SHORT_1820_CHARACTERISTICS, 'V3');
      expect(ble.written.map(hex)).toContain(OPEN_IDENTIFY);
      scale.disconnectTriggered();
      ble.written.length = 0;

      await connect('ACAIAL1279B', SHORT_1820_CHARACTERISTICS, 'V3');
      expect(ble.written.map(hex)).toContain(OPEN_IDENTIFY);
    });

    describe('connected by its address, which tells no name', () => {
      const START_TIMER = 'EF DD 0D 00 00 00 00';
      const HEARTBEAT = 'EF DD 00 02 00 02 00';

      async function writtenAfterStart(): Promise<string[]> {
        await connect('', SHORT_1820_CHARACTERISTICS);
        await scale.setTimer(SCALE_TIMER_COMMAND.START);
        await settle(100);
        return ble.written.map(hex);
      }

      it('starts the timer of a scale known as a Pearl S', async () => {
        knownName = 'PEARLS1A2B';

        expect(await writtenAfterStart()).toContain(START_TIMER);
      });

      it('sends the heartbeat to a scale known by a name that needs it', async () => {
        knownName = 'PROCHBT001';

        expect(await writtenAfterStart()).toContain(HEARTBEAT);
      });

      it('opens a scale known as a Pyxis2 with the open protocol even in legacy mode', async () => {
        knownName = 'ACAIAS-P1A2B';

        await connect('', SHORT_1820_CHARACTERISTICS, 'V1');

        expect(ble.written.map(hex)).toContain(OPEN_IDENTIFY);
      });

      it('sends no timer command while no name is known either', async () => {
        const written = await writtenAfterStart();

        expect(written).toContain(OPEN_IDENTIFY);
        expect(written).not.toContain(START_TIMER);
      });
    });

    it('goes by the name the connection tells, also when it identifies no model', async () => {
      knownName = 'PEARLS1A2B';
      await connect('ACAIA', SHORT_1820_CHARACTERISTICS);

      await scale.setTimer(SCALE_TIMER_COMMAND.START);
      await settle(100);

      expect(ble.written.map(hex)).not.toContain('EF DD 0D 00 00 00 00');
    });

    it('tells that its connection is lost when it goes silent', async () => {
      jasmine.clock().mockDate();
      await connect('ACAIAS-P1A2B', FE40_CHARACTERISTICS);
      const lost = jasmine.createSpy('connectionLost');
      scale.connectionLost.subscribe(lost);
      expect(scale.hasSentData).toBeFalse();
      ble.notify(frame(0x0c, [0x08, 0x05, 0xef, 0x04, 0x00, 0x00, 0x01, 0x0c]));

      await settle(6000);

      expect(lost).toHaveBeenCalledTimes(1);
      expect(scale.hasSentData).toBeTrue();
    });

    it('has sent no data when it is lost without ever answering', async () => {
      jasmine.clock().mockDate();
      await connect('ACAIAS-P1A2B', FE40_CHARACTERISTICS);
      const lost = jasmine.createSpy('connectionLost');
      scale.connectionLost.subscribe(lost);

      await settle(6000);

      expect(lost).toHaveBeenCalledTimes(1);
      expect(scale.hasSentData).toBeFalse();
    });

    it('keeps the legacy path for an old Lunar on the 1820 service in legacy mode', async () => {
      await connect('ACAIAL1279B', SHORT_1820_CHARACTERISTICS, 'V2');

      // The legacy identify of 1820 scales: fifteen '-' characters.
      expect(hex(ble.written[0])).toBe(
        'EF DD 0B 2D 2D 2D 2D 2D 2D 2D 2D 2D 2D 2D 2D 2D 2D 2D 68 3B',
      );
    });

    it('reads the battery of a legacy scale from its status message', async () => {
      await connect('ACAIAL1279B', SHORT_1820_CHARACTERISTICS, 'V2');

      ble.notify(frame(0x08, [0x05, 0xda, 0x02, 0x00, 0x01]));
      await settle(100);

      expect(scale.batteryLevel).toBe(90);
    });

    it('reads the battery of a legacy scale from its battery item, at most 100', async () => {
      await connect('LUNAR-1A2B', SHORT_1820_CHARACTERISTICS, 'V2');

      ble.notify(frame(0x0c, [0x03, 0x06, 0x37]));
      await settle(100);
      expect(scale.batteryLevel).toBe(55);
      expect(scale.battery()).toBe(55);

      ble.notify(frame(0x08, [0x05, 0x7f, 0x02, 0x00, 0x01]));
      await settle(100);
      expect(scale.batteryLevel).toBe(100);
      expect(scale.battery()).toBe(100);
    });

    it('reads the battery of a legacy scale that follows the weight or the timer in one message', async () => {
      await connect('PYXIS-1A2B', SHORT_1820_CHARACTERISTICS, 'V2');
      const weights: number[] = [];
      scale.weightChange.subscribe((event) => weights.push(event.actual));

      // The vector "weight_and_battery" of the Acaia SDK.
      ble.notify(
        frame(
          0x0c,
          [0x0a, 0x05, 0x1a, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x55],
        ),
      );
      await settle(100);
      expect(scale.battery()).toBe(85);
      expect(weights).toEqual([2.6]);

      ble.notify(frame(0x0c, [0x07, 0x07, 0x00, 0x05, 0x02, 0x06, 0x54]));
      ble.notify(frame(0x0c, [0x08, 0x05, 0x1b, 0x00, 0x00, 0x00, 0x01, 0x00]));
      await settle(100);
      expect(scale.battery()).toBe(84);
      expect(weights).toEqual([2.6, 2.7]);
    });

    it('reads the battery of a scale on the open protocol', async () => {
      await connect('UMBRA-1A2B', FE40_CHARACTERISTICS);

      ble.notify(frame(0x0c, [0x03, 0x06, 0x50]));
      await settle(100);

      expect(scale.batteryLevel).toBe(80);
      expect(scale.battery()).toBe(80);
    });
  });
});

describe('The battery of a scale', () => {
  it('is unknown until reported, then kept between 0 and 100', () => {
    const scale = new FakeScale();
    expect(scale.battery()).toBeUndefined();

    scale.reportBattery(0);
    expect(scale.battery()).toBe(0);
    scale.reportBattery(120);
    expect(scale.battery()).toBe(100);
    expect(scale.batteryLevel).toBe(100);
  });

  it('ignores what is no number', () => {
    const scale = new FakeScale();
    scale.reportBattery(Number.NaN);
    scale.reportBattery(undefined);
    expect(scale.battery()).toBeUndefined();
  });
});
