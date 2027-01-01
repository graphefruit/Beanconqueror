import { BluetoothTypes, ScaleType } from '../../../classes/devices';
import { Settings } from '../../../classes/settings/settings';
import { IKnownBluetoothDevice } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../../interfaces/settings/iSettings';
import {
  afterPickedSearch,
  CONNECTED_REFRESH_SECONDS,
  ConnectedDevice,
  connectedTitle,
  deviceLine,
  DeviceSighting,
  deviceTitle,
  inUseFields,
  knownDeviceRows,
  knownOfKind,
  knownRowWord,
  MAX_KNOWN_DEVICES_PER_KIND,
  mergedOnImport,
  phonePlatform,
  recordConnected,
  sanitizeKnownDevices,
  seedKnownDevices,
  shortId,
  withConnected,
  withDeviceKnownDevices,
  withLabel,
  withoutDevice,
} from '../known-device-rules';

const NOW = 1_800_000_000;
const IOS_ID = 'FE03A2F4-1B2C-4D5E-8F90-A1B2C3D4E5F6';

function known(fields: Partial<IKnownBluetoothDevice>): IKnownBluetoothDevice {
  return {
    kind: BluetoothTypes.SCALE,
    type: ScaleType.LUNAR,
    id: 'AA:BB:CC:DD:EE:01',
    name: 'LUNAR-123',
    label: '',
    last_connected: NOW - 3600,
    platform: 'android',
    ...fields,
  };
}

function connected(fields: Partial<ConnectedDevice>): ConnectedDevice {
  return {
    kind: BluetoothTypes.SCALE,
    type: ScaleType.LUNAR,
    id: 'AA:BB:CC:DD:EE:01',
    name: 'LUNAR-123',
    platform: 'android',
    ...fields,
  };
}

const NO_ACTIVE = {
  scale_id: '',
  scale_type: null,
  pressure_id: '',
  pressure_type: null,
  temperature_id: '',
  temperature_type: null,
  refractometer_id: '',
  refractometer_type: null,
} as Pick<
  ISettings,
  | 'scale_id'
  | 'scale_type'
  | 'pressure_id'
  | 'pressure_type'
  | 'temperature_id'
  | 'temperature_type'
  | 'refractometer_id'
  | 'refractometer_type'
>;

/** Stored settings of an app version before the list. */
function legacySettings(fields: Record<string, unknown> = {}): ISettings {
  const stored = JSON.parse(JSON.stringify(new Settings())) as Record<
    string,
    unknown
  >;
  delete stored.known_bluetooth_devices;
  return { ...stored, ...fields } as unknown as ISettings;
}

describe('known Bluetooth devices', () => {
  describe('settings from before the list', () => {
    const allFour = {
      scale_id: 'AA:BB:CC:DD:EE:01',
      scale_type: 'LUNAR',
      pressure_id: 'AA:BB:CC:DD:EE:02',
      pressure_type: 'POPSICLE',
      temperature_id: IOS_ID,
      temperature_type: 'ETI',
      refractometer_id: 'AA:BB:CC:DD:EE:04',
      refractometer_type: 'R2',
    };

    it('take over the device in use of each of the four kinds', () => {
      const settings = new Settings();
      settings.initializeByObject(legacySettings(allFour));

      expect(settings.known_bluetooth_devices).toEqual([
        {
          kind: BluetoothTypes.SCALE,
          type: 'LUNAR',
          id: 'AA:BB:CC:DD:EE:01',
          name: '',
          label: '',
          last_connected: 0,
          platform: '',
        },
        {
          kind: BluetoothTypes.PRESSURE,
          type: 'POPSICLE',
          id: 'AA:BB:CC:DD:EE:02',
          name: '',
          label: '',
          last_connected: 0,
          platform: '',
        },
        {
          kind: BluetoothTypes.TEMPERATURE,
          type: 'ETI',
          id: IOS_ID,
          name: '',
          label: '',
          last_connected: 0,
          platform: '',
        },
        {
          kind: BluetoothTypes.TDS,
          type: 'R2',
          id: 'AA:BB:CC:DD:EE:04',
          name: '',
          label: '',
          last_connected: 0,
          platform: '',
        },
      ]);
      // The device in use and how it connects stay as they were.
      expect(settings.scale_id).toBe('AA:BB:CC:DD:EE:01');
      expect(settings.scale_type).toBe('LUNAR' as ScaleType);
    });

    it('take over nothing when no device is in use', () => {
      const settings = new Settings();
      settings.initializeByObject(legacySettings());

      expect(settings.known_bluetooth_devices).toEqual([]);
    });

    it('are taken over once: loading the result again changes nothing', () => {
      const first = new Settings();
      first.initializeByObject(legacySettings(allFour));
      const saved = JSON.parse(JSON.stringify(first)) as ISettings;

      const second = new Settings();
      second.initializeByObject(saved);

      expect(second.known_bluetooth_devices).toEqual(
        first.known_bluetooth_devices,
      );
    });

    it('do not replace a list that is there, also an empty one', () => {
      const list = [known({ id: 'AA:BB:CC:DD:EE:09', label: 'Kitchen' })];
      const withList = new Settings();
      withList.initializeByObject(
        legacySettings({ ...allFour, known_bluetooth_devices: list }),
      );
      const withEmpty = new Settings();
      withEmpty.initializeByObject(
        legacySettings({ ...allFour, known_bluetooth_devices: [] }),
      );

      expect(withList.known_bluetooth_devices).toEqual(list);
      expect(withEmpty.known_bluetooth_devices).toEqual([]);
    });

    it('get a list without unusable entries', () => {
      const settings = new Settings();
      settings.initializeByObject(
        legacySettings({ known_bluetooth_devices: [null, known({})] }),
      );

      expect(settings.known_bluetooth_devices).toEqual([known({})]);
    });

    it('seed nothing from something that is not settings', () => {
      expect(seedKnownDevices(null)).toEqual([]);
      expect(seedKnownDevices('scale')).toEqual([]);
    });
  });

  describe('sanitizeKnownDevices', () => {
    it('gives an empty list for anything but a list', () => {
      expect(sanitizeKnownDevices(null)).toEqual([]);
      expect(sanitizeKnownDevices(undefined)).toEqual([]);
      expect(sanitizeKnownDevices({ 0: known({}) })).toEqual([]);
      expect(sanitizeKnownDevices('[]')).toEqual([]);
    });

    it('keeps usable entries of a mixed list and drops the others', () => {
      const raw = [
        known({ id: 'A' }),
        null,
        7,
        [known({})],
        { ...known({}), kind: BluetoothTypes.MACHINE },
        { ...known({}), kind: 'CAMERA' },
        { ...known({}), id: 42 },
        { ...known({}), id: '' },
        known({ id: 'B', kind: BluetoothTypes.TDS }),
      ];

      expect(sanitizeKnownDevices(raw)).toEqual([
        known({ id: 'A' }),
        known({ id: 'B', kind: BluetoothTypes.TDS }),
      ]);
    });

    it('repairs the fields of an entry without guessing', () => {
      const raw = [
        {
          kind: BluetoothTypes.PRESSURE,
          id: 'P',
          type: 5,
          name: null,
          label: { text: 'x' },
          last_connected: 'yesterday',
          platform: 'web',
        },
        { kind: BluetoothTypes.SCALE, id: 'S', last_connected: -5 },
        { kind: BluetoothTypes.SCALE, id: 'T', last_connected: NaN },
        // Milliseconds by mistake stay, only what is no number becomes 0.
        { kind: BluetoothTypes.SCALE, id: 'U', last_connected: NOW * 1000 },
      ];

      const devices = sanitizeKnownDevices(raw);

      expect(devices[0]).toEqual({
        kind: BluetoothTypes.PRESSURE,
        type: '',
        id: 'P',
        name: '',
        label: '',
        last_connected: 0,
        platform: '',
      });
      expect(devices.map((device) => device.last_connected)).toEqual([
        0,
        0,
        0,
        NOW * 1000,
      ]);
    });
  });

  describe('withConnected', () => {
    it('adds a device connected for the first time', () => {
      const list = withConnected([], connected({}), NOW, NO_ACTIVE);

      expect(list).toEqual([known({ last_connected: NOW })]);
    });

    it('updates a known device and keeps its label', () => {
      const before = [known({ label: 'Kitchen', name: '', type: '' })];

      const list = withConnected(before, connected({}), NOW, NO_ACTIVE);

      expect(list).toEqual([known({ label: 'Kitchen', last_connected: NOW })]);
    });

    it('keeps the advertised name and type when the connection has none', () => {
      const before = [known({})];

      const list = withConnected(
        before,
        connected({ name: '', type: '' }),
        NOW,
        NO_ACTIVE,
      );

      expect(list).toEqual([known({ last_connected: NOW })]);
    });

    it('writes nothing within minutes of the last connection', () => {
      const before = [
        known({ last_connected: NOW - CONNECTED_REFRESH_SECONDS + 1 }),
      ];

      expect(withConnected(before, connected({}), NOW, NO_ACTIVE)).toBe(before);
    });

    it('notes a connection again once the minutes are over', () => {
      const before = [
        known({ last_connected: NOW - CONNECTED_REFRESH_SECONDS }),
      ];

      expect(withConnected(before, connected({}), NOW, NO_ACTIVE)).toEqual([
        known({ last_connected: NOW }),
      ]);
    });

    it('notes a recent connection when something about the device changed', () => {
      const before = [known({ last_connected: NOW - 5, name: '' })];

      expect(withConnected(before, connected({}), NOW, NO_ACTIVE)).toEqual([
        known({ last_connected: NOW }),
      ]);
    });

    it('stores the id exactly as reported, also in capitals', () => {
      const before = [known({ id: IOS_ID.toLowerCase(), platform: 'ios' })];

      const list = withConnected(
        before,
        connected({ id: IOS_ID, platform: 'ios' }),
        NOW,
        NO_ACTIVE,
      );

      expect(list.map((device) => device.id)).toEqual([IOS_ID]);
      expect(
        withConnected([], connected({ id: IOS_ID }), NOW, NO_ACTIVE)[0].id,
      ).toBe(IOS_ID);
    });

    it('drops the longest unused device of the kind beyond the limit', () => {
      const before = Array.from(
        { length: MAX_KNOWN_DEVICES_PER_KIND },
        (_, i) => known({ id: `S${i}`, last_connected: NOW - 1000 - i }),
      );
      const otherKind = known({
        kind: BluetoothTypes.PRESSURE,
        id: 'P',
        last_connected: 1,
      });

      const list = withConnected(
        [...before, otherKind],
        connected({ id: 'NEW' }),
        NOW,
        NO_ACTIVE,
      );

      const scales = list.filter((d) => d.kind === BluetoothTypes.SCALE);
      expect(scales.length).toBe(MAX_KNOWN_DEVICES_PER_KIND);
      expect(scales.map((d) => d.id)).not.toContain(
        `S${MAX_KNOWN_DEVICES_PER_KIND - 1}`,
      );
      expect(scales.map((d) => d.id)).toContain('NEW');
      expect(list).toContain(otherKind);
    });

    it('never drops the device in use for the limit', () => {
      const before = Array.from(
        { length: MAX_KNOWN_DEVICES_PER_KIND },
        (_, i) => known({ id: `S${i}`, last_connected: NOW - 1000 - i }),
      );
      const oldest = `S${MAX_KNOWN_DEVICES_PER_KIND - 1}`;

      const list = withConnected(before, connected({ id: 'NEW' }), NOW, {
        ...NO_ACTIVE,
        scale_id: oldest,
      });

      const ids = list.map((d) => d.id);
      expect(ids.length).toBe(MAX_KNOWN_DEVICES_PER_KIND);
      expect(ids).toContain(oldest);
      expect(ids).toContain('NEW');
      expect(ids).not.toContain(`S${MAX_KNOWN_DEVICES_PER_KIND - 2}`);
    });

    it('never drops a scale with a role for the limit', () => {
      const before = Array.from(
        { length: MAX_KNOWN_DEVICES_PER_KIND },
        (_, i) => known({ id: `S${i}`, last_connected: NOW - 1000 - i }),
      );
      const oldest = `S${MAX_KNOWN_DEVICES_PER_KIND - 1}`;
      const second = `S${MAX_KNOWN_DEVICES_PER_KIND - 2}`;

      const list = withConnected(before, connected({ id: 'NEW' }), NOW, {
        ...NO_ACTIVE,
        scale_id: oldest,
        scale_setups: [
          { id: oldest, role: 'all' },
          { id: second.toLowerCase(), role: 'filter' },
        ],
      });

      const ids = list.map((d) => d.id);
      expect(ids.length).toBe(MAX_KNOWN_DEVICES_PER_KIND);
      expect(ids).toContain(oldest);
      expect(ids).toContain(second);
      expect(ids).toContain('NEW');
      expect(ids).not.toContain(`S${MAX_KNOWN_DEVICES_PER_KIND - 3}`);
    });

    it('never drops the second scale for the drink for the limit', () => {
      const before = Array.from(
        { length: MAX_KNOWN_DEVICES_PER_KIND },
        (_, i) => known({ id: `S${i}`, last_connected: NOW - 1000 - i }),
      );
      const oldest = `S${MAX_KNOWN_DEVICES_PER_KIND - 1}`;

      const list = withConnected(before, connected({ id: 'NEW' }), NOW, {
        ...NO_ACTIVE,
        scale_id: 'S0',
        drink_scale: { id: oldest.toLowerCase() },
      });

      const ids = list.map((d) => d.id);
      expect(ids.length).toBe(MAX_KNOWN_DEVICES_PER_KIND);
      expect(ids).toContain(oldest);
      expect(ids).not.toContain(`S${MAX_KNOWN_DEVICES_PER_KIND - 2}`);
    });

    it('keeps the second scale for the drink beside another iOS scale of the same name', () => {
      const before = [known({ id: IOS_ID, platform: 'ios' })];

      const list = withConnected(
        before,
        connected({ id: 'OTHER-IOS', platform: 'ios' }),
        NOW,
        { ...NO_ACTIVE, drink_scale: { id: IOS_ID } },
      );

      expect(list.map((d) => d.id)).toEqual([IOS_ID, 'OTHER-IOS']);
    });

    it('replaces an iOS device that came back with a new id', () => {
      const before = [
        known({ id: IOS_ID, platform: 'ios', label: 'Kitchen' }),
        known({ id: 'OTHER', platform: 'ios', name: 'LUNAR-999' }),
      ];

      const list = withConnected(
        before,
        connected({ id: 'NEW-UUID', platform: 'ios' }),
        NOW,
        NO_ACTIVE,
      );

      expect(list).toEqual([
        known({
          id: 'NEW-UUID',
          platform: 'ios',
          label: 'Kitchen',
          last_connected: NOW,
        }),
        before[1],
      ]);
    });

    it('keeps a second iOS scale of the same name apart from the scales in use', () => {
      const first = known({
        id: IOS_ID,
        platform: 'ios',
        name: 'Decent Scale',
      });
      // Adding a second scale: the first one is the scale in use.
      const added = withConnected(
        [first],
        connected({ id: 'SECOND', platform: 'ios', name: 'Decent Scale' }),
        NOW,
        { ...NO_ACTIVE, scale_id: IOS_ID },
      );
      expect(added.map((d) => d.id)).toEqual([IOS_ID, 'SECOND']);

      // After a restart the first one connects again; both keep their roles.
      const restarted = withConnected(
        added.map((d) => ({ ...d, last_connected: NOW - 3600 })),
        connected({ id: IOS_ID, platform: 'ios', name: 'Decent Scale' }),
        NOW,
        {
          ...NO_ACTIVE,
          scale_id: 'OTHER-IN-USE',
          scale_setups: [
            { id: IOS_ID, role: 'all' },
            { id: 'SECOND', role: 'espresso' },
          ],
        },
      );
      expect(restarted.map((d) => d.id)).toEqual([IOS_ID, 'SECOND']);
      const third = withConnected(
        added,
        connected({ id: 'THIRD', platform: 'ios', name: 'Decent Scale' }),
        NOW,
        {
          ...NO_ACTIVE,
          scale_id: 'THIRD',
          scale_setups: [
            { id: IOS_ID, role: 'all' },
            { id: 'SECOND', role: 'espresso' },
          ],
        },
      );
      expect(third.map((d) => d.id)).toEqual([IOS_ID, 'SECOND', 'THIRD']);
    });

    it('still replaces a scale of one role that came back with a new id', () => {
      const list = withConnected(
        [known({ id: IOS_ID, platform: 'ios' })],
        connected({ id: 'NEW-UUID', platform: 'ios' }),
        NOW,
        {
          ...NO_ACTIVE,
          scale_id: 'NEW-UUID',
          scale_setups: [{ id: IOS_ID, role: 'all' }],
        },
      );
      expect(list.map((d) => d.id)).toEqual(['NEW-UUID']);
    });

    it('keeps two Android devices of the same name apart', () => {
      const before = [known({ id: 'AA:01' })];

      const list = withConnected(
        before,
        connected({ id: 'AA:02' }),
        NOW,
        NO_ACTIVE,
      );

      expect(list.map((d) => d.id)).toEqual(['AA:01', 'AA:02']);
    });

    it('does not take an Android entry or a nameless one for an iOS device', () => {
      const before = [
        known({ id: 'AA:01', platform: 'android' }),
        known({ id: 'X', platform: 'ios', name: '' }),
      ];

      const list = withConnected(
        before,
        connected({ id: 'NEW-UUID', platform: 'ios' }),
        NOW,
        NO_ACTIVE,
      );
      const nameless = withConnected(
        before,
        connected({ id: 'NEW-UUID', platform: 'ios', name: '' }),
        NOW,
        NO_ACTIVE,
      );

      expect(list.length).toBe(3);
      expect(nameless.length).toBe(3);
    });
  });

  describe('recordConnected', () => {
    it('notes the device in the settings draft', () => {
      const draft = {
        ...NO_ACTIVE,
        scale_id: 'AA:BB:CC:DD:EE:01',
      } as ISettings;

      recordConnected(draft, connected({}), NOW);

      expect(draft.known_bluetooth_devices).toEqual([
        known({ last_connected: NOW }),
      ]);
    });
  });

  describe('forgetting and naming', () => {
    const list = [
      known({ id: IOS_ID }),
      known({ id: 'P', kind: BluetoothTypes.PRESSURE }),
      known({ id: IOS_ID, kind: BluetoothTypes.TEMPERATURE }),
    ];

    it('forgets only the device of that kind', () => {
      expect(
        withoutDevice(list, {
          kind: BluetoothTypes.SCALE,
          id: IOS_ID.toLowerCase(),
        }),
      ).toEqual([list[1], list[2]]);
    });

    it('names only the device of that kind, without surrounding spaces', () => {
      const named = withLabel(
        list,
        { kind: BluetoothTypes.SCALE, id: IOS_ID },
        '  Kitchen  ',
      );

      expect(named[0].label).toBe('Kitchen');
      expect(named[2].label).toBe('');
      expect(withLabel(named, list[0], '   ')[0].label).toBe('');
    });
  });

  describe('knownOfKind', () => {
    it('lists the device in use first, then the most recently connected', () => {
      const list = [
        known({ id: 'OLD', last_connected: 10 }),
        known({ id: 'P', kind: BluetoothTypes.PRESSURE }),
        known({ id: 'NEW', last_connected: 30 }),
        known({ id: 'USED', last_connected: 20 }),
      ];

      const scales = knownOfKind(list, BluetoothTypes.SCALE, {
        ...NO_ACTIVE,
        scale_id: 'used',
      });

      expect(scales.map((d) => d.id)).toEqual(['USED', 'NEW', 'OLD']);
    });

    it('includes the device in use when the list lacks it', () => {
      const scales = knownOfKind([known({ id: 'A' })], BluetoothTypes.SCALE, {
        ...NO_ACTIVE,
        scale_id: IOS_ID,
        scale_type: ScaleType.DECENT,
      });

      expect(scales).toEqual([
        {
          kind: BluetoothTypes.SCALE,
          type: ScaleType.DECENT,
          id: IOS_ID,
          name: '',
          label: '',
          last_connected: 0,
          platform: '',
        },
        known({ id: 'A' }),
      ]);
    });

    it('lists the known devices alone when none is in use', () => {
      expect(
        knownOfKind([known({ id: 'A' })], BluetoothTypes.TDS, NO_ACTIVE),
      ).toEqual([]);
    });
  });

  describe('import', () => {
    it('keeps the devices of both, the more recent connection of one in both', () => {
      const own = [
        known({ id: 'MINE' }),
        known({ id: 'BOTH', label: 'Kitchen', last_connected: 100 }),
        known({ id: 'NEWER-HERE', last_connected: 500, name: 'here' }),
      ];
      const imported = [
        known({ id: 'both', last_connected: 200, name: 'backup' }),
        known({ id: 'NEWER-HERE', last_connected: 400, label: 'Old' }),
        known({ id: 'THEIRS' }),
      ];

      expect(mergedOnImport(own, imported)).toEqual([
        known({ id: 'MINE' }),
        known({
          id: 'both',
          last_connected: 200,
          name: 'backup',
          label: 'Kitchen',
        }),
        known({
          id: 'NEWER-HERE',
          last_connected: 500,
          name: 'here',
          label: 'Old',
        }),
        known({ id: 'THEIRS' }),
      ]);
    });

    it('keeps the devices of this phone next to an older backup without a list', () => {
      const phone = { known_bluetooth_devices: [known({ id: 'MINE' })] };
      const backup = legacySettings({ scale_id: 'OLD', scale_type: 'LUNAR' });

      const result = withDeviceKnownDevices(backup, phone);

      expect(result.scale_id).toBe('OLD');
      expect(result.known_bluetooth_devices).toEqual([
        known({ id: 'MINE' }),
        {
          kind: BluetoothTypes.SCALE,
          type: 'LUNAR',
          id: 'OLD',
          name: '',
          label: '',
          last_connected: 0,
          platform: '',
        },
      ]);
    });

    it('takes over the device in use of a phone that has no list yet', () => {
      const phone = legacySettings({ scale_id: 'MINE', scale_type: 'LUNAR' });

      const result = withDeviceKnownDevices(
        { known_bluetooth_devices: [known({ id: 'THEIRS' })] },
        phone,
      );

      expect(result.known_bluetooth_devices.map((d) => d.id)).toEqual([
        'MINE',
        'THEIRS',
      ]);
    });

    it('leaves the backup as it is when this phone knows no device', () => {
      const backup = { language: 'de' };

      expect(withDeviceKnownDevices(backup, legacySettings())).toBe(backup);
      expect(withDeviceKnownDevices(backup, undefined)).toBe(backup);
      expect(withDeviceKnownDevices(null, { scale_id: 'A' })).toBeNull();
    });
  });

  it('tells the platform of the phone, none in the browser', () => {
    const on = (name: string) => ({ is: (each: string) => each === name });

    expect(phonePlatform(on('ios'))).toBe('ios');
    expect(phonePlatform(on('android'))).toBe('android');
    expect(phonePlatform(on('desktop'))).toBe('');
  });

  describe('deviceTitle', () => {
    it('is the label, else the advertised name, else the type, else the id', () => {
      expect(deviceTitle(known({ label: 'Kitchen' }))).toBe('Kitchen');
      expect(deviceTitle(known({}))).toBe('LUNAR-123');
      expect(deviceTitle(known({ name: '' }))).toBe(ScaleType.LUNAR);
      expect(deviceTitle(known({ name: '', type: '' }))).toBe(
        'AA:BB:CC:DD:EE:01',
      );
    });
  });

  describe('connectedTitle', () => {
    const device = connected({ name: 'LUNAR-9' });
    const title = (...list: IKnownBluetoothDevice[]) =>
      connectedTitle(list, device);

    it('is the name the user gave the device, else the one it is listed with', () => {
      expect(title(known({ label: 'Kitchen' }))).toBe('Kitchen');
      expect(title(known({ id: device.id.toLowerCase() }))).toBe('LUNAR-123');
    });

    it('is what the device calls itself while it is not listed, or listed without a name', () => {
      expect(title()).toBe('LUNAR-9');
      expect(title(known({ id: 'AA:BB:CC:DD:EE:02' }))).toBe('LUNAR-9');
      expect(title(known({ kind: BluetoothTypes.PRESSURE }))).toBe('LUNAR-9');
      expect(title(known({ name: '' }))).toBe('LUNAR-9');
    });

    it('is the type of a device without a name, never its address', () => {
      const nameless = connected({ name: '' });
      expect(connectedTitle([], nameless)).toBe('LUNAR');
      expect(connectedTitle([known({ name: '' })], nameless)).toBe('LUNAR');
      expect(connectedTitle([], connected({ name: '', type: '' }))).toBe('');
    });
  });

  describe('knownDeviceRows', () => {
    const sighting = (fields: Partial<DeviceSighting>): DeviceSighting => ({
      connectedId: '',
      foundIds: [],
      searching: false,
      platform: 'android',
      ...fields,
    });
    const list = [
      known({ id: 'A1', name: 'old', last_connected: NOW - 7200 }),
      known({ id: 'A2', name: 'new', last_connected: NOW - 60 }),
      known({ id: IOS_ID, name: 'ios', platform: 'ios', last_connected: NOW }),
      known({ id: 'T1', kind: BluetoothTypes.TEMPERATURE }),
    ];

    it('puts the device in use first, then the most recent, those of another phone last', () => {
      const rows = knownDeviceRows(
        list,
        BluetoothTypes.SCALE,
        { ...NO_ACTIVE, scale_id: 'a1' },
        sighting({ connectedId: 'A1', foundIds: ['A2'] }),
      );

      expect(rows.map((row) => [row.id, row.status, row.active])).toEqual([
        ['A1', 'connected', true],
        ['A2', 'in-range', false],
        [IOS_ID, 'other-phone', false],
      ]);
      expect(rows[1]).toEqual({
        id: 'A2',
        type: ScaleType.LUNAR,
        title: 'new',
        name: 'new',
        label: '',
        short: 'A2',
        status: 'in-range',
        lastConnected: NOW - 60,
        active: false,
      });
    });

    it('says connected for the scale connected, not for the scale for everything beside it', () => {
      const rows = knownDeviceRows(
        list,
        BluetoothTypes.SCALE,
        {
          ...NO_ACTIVE,
          scale_id: 'A1',
          scale_setups: [
            { id: 'A1', role: 'all' },
            { id: 'A2', role: 'espresso' },
          ],
        },
        sighting({ connectedId: 'a2' }),
      );

      expect(rows.map((row) => [row.id, row.status, row.active])).toEqual([
        ['A1', 'not-found', true],
        ['A2', 'connected', false],
        [IOS_ID, 'other-phone', false],
      ]);
    });

    it('tells a device not seen yet while searching from one not found', () => {
      const status = (searching: boolean) =>
        knownDeviceRows(
          list,
          BluetoothTypes.SCALE,
          NO_ACTIVE,
          sighting({ searching }),
        ).map((row) => row.status);

      expect(status(true)).toEqual(['searching', 'searching', 'other-phone']);
      expect(status(false)).toEqual(['not-found', 'not-found', 'other-phone']);
    });

    it('shows the device in use that is not connected like the others, found in any case of its id', () => {
      const rows = knownDeviceRows(
        list,
        BluetoothTypes.SCALE,
        { ...NO_ACTIVE, scale_id: 'A1' },
        sighting({ foundIds: ['a1'] }),
      );

      expect(rows[0].status).toBe('in-range');
    });

    it('counts every entry as of this phone in the browser and an unknown platform as own', () => {
      const rows = knownDeviceRows(
        [...list, known({ id: 'X', platform: '' })],
        BluetoothTypes.SCALE,
        NO_ACTIVE,
        sighting({ platform: '' }),
      );
      expect(rows.some((row) => row.status === 'other-phone')).toBeFalse();

      const onIos = knownDeviceRows(
        [known({ id: 'X', platform: '' })],
        BluetoothTypes.SCALE,
        NO_ACTIVE,
        sighting({ platform: 'ios' }),
      );
      expect(onIos[0].status).toBe('not-found');
    });
  });

  describe('shortId', () => {
    it('is the last four characters of a MAC or iOS id, in capitals', () => {
      expect(shortId('c4:5e:21:08:3f:2a')).toBe('3F2A');
      expect(shortId('7C1E9A52-0B4D-4F3A-8E21-5D9B6A0C91c0')).toBe('91C0');
    });

    it('takes six when another device of the list ends the same', () => {
      const ids = [
        'AA:BB:CC:11:3F:2A',
        'AA:BB:CC:22:3F:2A',
        'AA:BB:CC:33:00:01',
      ];

      expect(shortId(ids[0], ids)).toBe('113F2A');
      expect(shortId(ids[1], ids)).toBe('223F2A');
      expect(shortId(ids[2], ids)).toBe('0001');
    });

    it('does not count the device itself, also in another case', () => {
      expect(shortId('AA:BB:CC:DD:3F:2A', ['aa:bb:cc:dd:3f:2a'])).toBe('3F2A');
    });
  });

  describe('the rows give the short id', () => {
    it('with six characters for two devices that end the same', () => {
      const rows = knownDeviceRows(
        [
          known({ id: 'AA:BB:CC:11:3F:2A' }),
          known({ id: 'AA:BB:CC:22:3F:2A' }),
        ],
        BluetoothTypes.SCALE,
        NO_ACTIVE,
        {
          connectedId: '',
          foundIds: [],
          searching: false,
          platform: 'android',
        },
      );

      expect(rows.map((row) => row.short)).toEqual(['113F2A', '223F2A']);
    });
  });

  describe('deviceLine', () => {
    it('puts the short id first and leaves out what does not apply', () => {
      expect(
        deviceLine('BOOKOO_SC', '3F2A', ['for filter', undefined], 'connected'),
      ).toEqual({
        line: '3F2A · for filter · connected',
        said: 'BOOKOO_SC, 3F2A, for filter, connected',
        lead: '3F2A · for filter · ',
        word: 'connected',
      });
      expect(deviceLine('MEATER', 'EE11')).toEqual({
        line: 'EE11',
        said: 'MEATER, EE11',
        lead: 'EE11',
        word: '',
      });
    });

    it('keeps the word of the state apart, to be set in bold', () => {
      expect(deviceLine('Popsicle', '0C02', [], 'from another phone')).toEqual({
        line: '0C02 · from another phone',
        said: 'Popsicle, 0C02, from another phone',
        lead: '0C02 · ',
        word: 'from another phone',
      });
      expect(deviceLine('Office', '', [], undefined).lead).toBe('');
    });
  });

  describe('knownRowWord', () => {
    it('says connected, in use or from another phone; nothing for the rest', () => {
      expect(knownRowWord({ status: 'connected', active: true })).toBe(
        'connected',
      );
      expect(knownRowWord({ status: 'not-found', active: true })).toBe(
        'in-use',
      );
      expect(knownRowWord({ status: 'other-phone', active: false })).toBe(
        'other-phone',
      );
      expect(knownRowWord({ status: 'not-found', active: false })).toBe(
        undefined,
      );
    });

    it('leaves in use out where a role or the status card says it', () => {
      const row = { status: 'not-found', active: true } as const;

      expect(knownRowWord(row, { roleShown: true })).toBe(undefined);
      expect(knownRowWord(row, { quiet: true })).toBe(undefined);
      expect(
        knownRowWord({ status: 'connected', active: true }, { quiet: true }),
      ).toBe('connected');
      expect(
        knownRowWord(
          { status: 'connected', active: false },
          { roleShown: true },
        ),
      ).toBe('connected');
    });
  });

  describe('inUseFields', () => {
    it('are the id and type of the device in use of the kind', () => {
      const settings = {
        ...NO_ACTIVE,
        pressure_id: 'P1',
        pressure_type: 'POPSICLE',
        scale_id: 'S1',
      } as typeof NO_ACTIVE;

      expect(inUseFields(settings, BluetoothTypes.PRESSURE)).toEqual({
        pressure_id: 'P1',
        pressure_type: settings.pressure_type,
      });
      expect(settings.pressure_type as string).toBe('POPSICLE');
      expect(inUseFields(settings, BluetoothTypes.TDS)).toEqual({
        refractometer_id: '',
        refractometer_type: null,
      });
    });

    it('take the roles of the scales along', () => {
      const setups = [
        { id: 'S1', role: 'filter' as const },
        { id: 'S2', role: 'espresso' as const },
      ];

      expect(
        inUseFields(
          { ...NO_ACTIVE, scale_id: 'S1', scale_setups: setups },
          BluetoothTypes.SCALE,
        ),
      ).toEqual({
        scale_id: 'S1',
        scale_type: null,
        scale_setups: setups,
      });
    });
  });

  describe('afterPickedSearch', () => {
    it('connects a found device', () => {
      expect(afterPickedSearch('found', false)).toBe('found');
      expect(afterPickedSearch('found', true)).toBe('found');
    });

    it('starts a search taken over by another scan once again, then says it was interrupted', () => {
      expect(afterPickedSearch('displaced', false)).toBe('restart');
      expect(afterPickedSearch('displaced', true)).toBe('interrupted');
    });

    it('says offline only when the search ran its time', () => {
      expect(afterPickedSearch('timeout', false)).toBe('offline');
      expect(afterPickedSearch('ended', true)).toBe('offline');
    });
  });
});
