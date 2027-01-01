import { GrinderType } from '../../../classes/devices/types';
import { IConnectedMillDevice } from '../../../interfaces/mill/iConnectedMillDevice';
import { IMill } from '../../../interfaces/mill/iMill';
import {
  GrinderStanding,
  grinderStanding,
  isGrinderOf,
  linkedGrinder,
  ownerOf,
  storedGrinder,
  withoutGrinder,
} from '../grinder-link-rules';

const DEVICE: IConnectedMillDevice = {
  type: GrinderType.BOOKOO_MOTTO,
  bluetoothId: 'Invented-ID-1',
  bluetoothName: 'invented grinder 1',
  label: 'Kitchen',
  stayConnected: false,
};

function mill(
  uuid: string,
  device: unknown = undefined,
  fields: Partial<IMill> = {},
): IMill {
  return {
    name: uuid,
    note: '',
    finished: false,
    attachments: [],
    has_timer: false,
    has_adjustable_speed: false,
    config: { uuid, unix_timestamp: 1_700_000_000 },
    ...(device === undefined
      ? {}
      : { connectedMillDevice: device as IConnectedMillDevice }),
    ...fields,
  };
}

describe('grinder link rules', () => {
  describe('storedGrinder', () => {
    it('reads the device as it is stored', () => {
      expect(storedGrinder(mill('a', DEVICE))).toEqual(DEVICE);
    });

    it('finds none where none or something damaged is stored', () => {
      for (const damaged of [
        undefined,
        null,
        5,
        'text',
        [],
        {},
        { ...DEVICE, type: 'SOMETHING_ELSE' },
        { ...DEVICE, type: undefined },
        { ...DEVICE, bluetoothId: '' },
        { ...DEVICE, bluetoothId: '  ' },
        { ...DEVICE, bluetoothId: null },
        { ...DEVICE, bluetoothId: 7 },
      ]) {
        expect(storedGrinder(mill('a', damaged)))
          .withContext(JSON.stringify(damaged))
          .toBeUndefined();
      }
      expect(storedGrinder(undefined)).toBeUndefined();
    });

    it('reads names only as text', () => {
      const read = storedGrinder(
        mill('a', { ...DEVICE, bluetoothName: 5, label: null }),
      );

      expect([read?.bluetoothName, read?.label]).toEqual(['', '']);
    });

    it('stays connected unless a no is stored', () => {
      const stays = (stayConnected: unknown) =>
        storedGrinder(mill('a', { ...DEVICE, stayConnected }))?.stayConnected;

      expect([undefined, null, true, 'true', 'damaged', {}].map(stays)).toEqual(
        [true, true, true, true, true, true],
      );
      expect([false, 'false', 0].map(stays)).toEqual([false, false, false]);
    });
  });

  describe('isGrinderOf', () => {
    const is = (id: string, name: string, device: unknown = DEVICE) =>
      isGrinderOf(mill('a', device), { id, name });

    it('knows the device by its id, in capitals or not', () => {
      expect(is('INVENTED-id-1', 'renamed')).toBeTrue();
    });

    it('knows it by its name when another phone gives it another id', () => {
      expect(is('other', 'invented grinder 1')).toBeTrue();
      expect(is('other', 'INVENTED Grinder 1')).toBeTrue();
      expect(is('other', 'invented grinder 2')).toBeFalse();
    });

    it('takes no two devices without a name for one', () => {
      expect(is('other', '', { ...DEVICE, bluetoothName: '' })).toBeFalse();
    });

    it('knows none at a grinder without a device', () => {
      expect(is('', '', null)).toBeFalse();
    });
  });

  describe('ownerOf', () => {
    const device = { id: DEVICE.bluetoothId, name: DEVICE.bluetoothName };
    const archived = mill('old', DEVICE, { finished: true });

    it('names the other grinder, also an archived one', () => {
      expect(ownerOf([mill('a', DEVICE), archived], device, 'a')).toBe(
        archived,
      );
    });

    it('names a current one first', () => {
      const current = mill('b', DEVICE);

      expect(ownerOf([archived, current], device, 'a')).toBe(current);
    });

    it('names none once the owner is deleted', () => {
      expect(
        ownerOf([mill('a', DEVICE), mill('b')], device, 'a'),
      ).toBeUndefined();
    });
  });

  it('takes the field away and leaves the grinder read as it was', () => {
    const before = mill('a', DEVICE);

    expect(withoutGrinder(before)).toEqual(mill('a'));
    expect('connectedMillDevice' in withoutGrinder(before)).toBeFalse();
    expect(before.connectedMillDevice).toEqual(DEVICE);
  });

  it('starts a new device without a name of its own, connected in the background', () => {
    const { type, bluetoothId, bluetoothName } = DEVICE;
    const found = { type, bluetoothId, bluetoothName };

    expect(linkedGrinder(found, undefined)).toEqual({
      ...found,
      label: '',
      stayConnected: true,
    });
    expect(linkedGrinder(found, DEVICE)).toEqual(DEVICE);
    expect(linkedGrinder({ ...found, stayConnected: true }, DEVICE)).toEqual({
      ...DEVICE,
      stayConnected: true,
    });
  });

  describe('grinderStanding', () => {
    const own = { id: DEVICE.bluetoothId, name: DEVICE.bluetoothName };
    const other = { id: 'other', name: 'invented grinder 2' };
    const search = (
      state: 'searching' | 'connected' | 'not-found' | 'permission',
    ) => ({ id: 'invented-id-1', state });

    it('says how a grinder stands to its device', () => {
      const rows: [
        GrinderStanding,
        IMill,
        Parameters<typeof grinderStanding>[1],
        Parameters<typeof grinderStanding>[2],
      ][] = [
        ['never', mill('a'), own, search('searching')],
        ['never', mill('a', { type: 'x' }), own, undefined],
        ['away', mill('a', DEVICE), undefined, undefined],
        ['away', mill('a', DEVICE), other, undefined],
        ['connected', mill('a', DEVICE), own, search('searching')],
        ['searching', mill('a', DEVICE), other, search('searching')],
        ['unreachable', mill('a', DEVICE), undefined, search('not-found')],
        ['permission', mill('a', DEVICE), undefined, search('permission')],
        [
          'bluetooth-off',
          mill('a', DEVICE),
          undefined,
          { id: DEVICE.bluetoothId, state: 'bluetooth-off' },
        ],
        // Found, and lost again since.
        ['away', mill('a', DEVICE), undefined, search('connected')],
        // The search was for another grinder.
        [
          'away',
          mill('a', DEVICE),
          undefined,
          { id: 'other', state: 'searching' },
        ],
        [
          'away',
          mill('a', DEVICE, { finished: true }),
          own,
          search('searching'),
        ],
      ];

      for (const [standing, entry, connected, running] of rows) {
        expect(grinderStanding(entry, connected, running))
          .withContext(JSON.stringify([entry, connected, running]))
          .toBe(standing);
      }
    });
  });
});
