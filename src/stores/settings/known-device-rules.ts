import { BluetoothTypes } from '../../classes/devices/types';
import {
  IKnownBluetoothDevice,
  KnownDeviceKind,
  KnownDevicePlatform,
} from '../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';

type KnownDevice = DeepReadonly<IKnownBluetoothDevice>;
type KnownDevices = readonly KnownDevice[];
type Fields = Record<string, unknown>;

/** What a connection tells about a device; the label stays the user's. */
export type ConnectedDevice = Omit<
  IKnownBluetoothDevice,
  'label' | 'last_connected'
>;

/** The settings that hold the device in use of each kind. */
const ACTIVE_FIELDS = {
  [BluetoothTypes.SCALE]: ['scale_id', 'scale_type'],
  [BluetoothTypes.PRESSURE]: ['pressure_id', 'pressure_type'],
  [BluetoothTypes.TEMPERATURE]: ['temperature_id', 'temperature_type'],
  [BluetoothTypes.TDS]: ['refractometer_id', 'refractometer_type'],
} as const satisfies Record<KnownDeviceKind, readonly [string, string]>;

type ActiveSettings = Pick<
  ISettings,
  (typeof ACTIVE_FIELDS)[KnownDeviceKind][number]
> &
  Partial<Pick<ISettings, 'scale_setups' | 'drink_scale'>>;

const KINDS = Object.keys(ACTIVE_FIELDS) as KnownDeviceKind[];

/** Kept per kind; the device in use is never dropped. */
export const MAX_KNOWN_DEVICES_PER_KIND = 10;

/** The longest name of a device; longer ones are cut on saving. */
export const DEVICE_LABEL_MAX = 40;

/** A cold start sooner than this after the last connection writes nothing. */
export const CONNECTED_REFRESH_SECONDS = 10 * 60;

function isObject(value: unknown): value is Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isKind(value: unknown): value is KnownDeviceKind {
  return KINDS.includes(value as KnownDeviceKind);
}

/** Ids differ in case between plugin versions; they are stored as reported. */
export function sameDevice(
  a: Pick<KnownDevice, 'kind' | 'id'>,
  b: Pick<KnownDevice, 'kind' | 'id'>,
): boolean {
  return a.kind === b.kind && a.id.toLowerCase() === b.id.toLowerCase();
}

/**
 * The entries of stored or imported settings that can be used; anything
 * else is left out, so that a broken list never stops the settings loading.
 */
export function sanitizeKnownDevices(raw: unknown): IKnownBluetoothDevice[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const devices: IKnownBluetoothDevice[] = [];
  for (const entry of raw) {
    if (
      !isObject(entry) ||
      !isKind(entry.kind) ||
      typeof entry.id !== 'string' ||
      entry.id === ''
    ) {
      continue;
    }
    const lastConnected = entry.last_connected;
    devices.push({
      kind: entry.kind,
      type: text(entry.type),
      id: entry.id,
      name: text(entry.name),
      label: text(entry.label),
      last_connected:
        typeof lastConnected === 'number' &&
        Number.isFinite(lastConnected) &&
        lastConnected >= 0
          ? lastConnected
          : 0,
      platform:
        entry.platform === 'ios' || entry.platform === 'android'
          ? entry.platform
          : '',
    });
  }
  return devices;
}

/** Settings from before the list: the device in use of each kind. */
export function seedKnownDevices(source: unknown): IKnownBluetoothDevice[] {
  if (!isObject(source)) {
    return [];
  }
  const devices: IKnownBluetoothDevice[] = [];
  for (const kind of KINDS) {
    const [idField, typeField] = ACTIVE_FIELDS[kind];
    const id = source[idField];
    if (typeof id === 'string' && id !== '') {
      devices.push({
        kind,
        type: text(source[typeField]),
        id,
        name: '',
        label: '',
        last_connected: 0,
        platform: '',
      });
    }
  }
  return devices;
}

/** The list of stored settings, or the one taken over from older ones. */
export function storedKnownDevices(settings: unknown): IKnownBluetoothDevice[] {
  const list = isObject(settings) ? settings.known_bluetooth_devices : null;
  return Array.isArray(list)
    ? sanitizeKnownDevices(list)
    : seedKnownDevices(settings);
}

/** The id of the device of the settings of a kind, '' for none. */
export function activeId(
  settings: DeepReadonly<ActiveSettings>,
  kind: KnownDeviceKind,
): string {
  return text(settings[ACTIVE_FIELDS[kind][0]]);
}

/**
 * The list after `device` connected at `nowSec`. Unchanged (the same array)
 * when it connected less than CONNECTED_REFRESH_SECONDS ago and nothing else
 * about it changed. On iOS a device gets another id on every phone and after
 * a reset, so a new id with the type and advertised name of a known iOS
 * device replaces that entry, unless that entry is a device of this phone in
 * use (the active one, one of two scales with a role, or the second one for
 * the drink). On Android the MAC stays, and two scales of the same name are
 * two devices.
 */
export function withConnected(
  list: KnownDevices,
  device: DeepReadonly<ConnectedDevice>,
  nowSec: number,
  settings: DeepReadonly<ActiveSettings>,
): KnownDevices {
  let index = list.findIndex((entry) => sameDevice(entry, device));
  if (index < 0 && device.platform === 'ios' && device.name !== '') {
    // The device in use and two scales with a role are this phone's own
    // devices: one of the same name beside them is another device.
    const own = [
      activeId(settings, device.kind),
      ...(device.kind === BluetoothTypes.SCALE && setupIds(settings).length > 1
        ? setupIds(settings)
        : []),
      ...drinkScaleIds(settings, device.kind),
    ];
    index = list.findIndex(
      (entry) =>
        entry.kind === device.kind &&
        entry.platform !== 'android' &&
        entry.type === device.type &&
        entry.name === device.name &&
        !own.some(
          (id) => id !== '' && sameDevice(entry, { kind: device.kind, id }),
        ),
    );
  }
  const known = index < 0 ? undefined : list[index];
  const updated: KnownDevice = {
    kind: device.kind,
    type: device.type || (known?.type ?? ''),
    id: device.id,
    name: device.name || (known?.name ?? ''),
    label: known?.label ?? '',
    last_connected: nowSec,
    platform: device.platform || (known?.platform ?? ''),
  };
  if (
    known &&
    nowSec - known.last_connected < CONNECTED_REFRESH_SECONDS &&
    (['kind', 'type', 'id', 'name', 'platform'] as const).every(
      (field) => known[field] === updated[field],
    )
  ) {
    return list;
  }
  const next =
    index < 0
      ? [...list, updated]
      : list.map((entry, i) => (i === index ? updated : entry));
  return withinLimit(next, device.kind, [
    device.id,
    activeId(settings, device.kind),
    ...(device.kind === BluetoothTypes.SCALE ? setupIds(settings) : []),
    ...drinkScaleIds(settings, device.kind),
  ]);
}

/** The scales with a role count as in use; read raw, as the list may come from any version. */
function setupIds(settings: DeepReadonly<ActiveSettings>): string[] {
  const setups: unknown = settings.scale_setups;
  return Array.isArray(setups)
    ? setups.map((setup: unknown) => (isObject(setup) ? text(setup.id) : ''))
    : [];
}

/** The second scale for the drink of a filter brew, in a list as it may be none; read raw as well. */
function drinkScaleIds(
  settings: DeepReadonly<ActiveSettings>,
  kind: KnownDeviceKind,
): string[] {
  const entry: unknown = settings.drink_scale;
  return kind === BluetoothTypes.SCALE && isObject(entry)
    ? [text(entry.id)]
    : [];
}

/** Only the kind of the connected device can have grown. */
function withinLimit(
  devices: KnownDevices,
  kind: KnownDeviceKind,
  kept: readonly string[],
): KnownDevices {
  const keep = (entry: KnownDevice) =>
    kept.some((id) => id !== '' && sameDevice(entry, { kind, id }));
  const ofKind = devices.filter((entry) => entry.kind === kind);
  const room = MAX_KNOWN_DEVICES_PER_KIND - ofKind.filter(keep).length;
  const dropped = ofKind
    .filter((entry) => !keep(entry))
    .sort((a, b) => b.last_connected - a.last_connected)
    .slice(Math.max(0, room));
  return dropped.length === 0
    ? devices
    : devices.filter((entry) => !dropped.includes(entry));
}

/** The list without the device. */
export function withoutDevice(
  list: KnownDevices,
  device: Pick<KnownDevice, 'kind' | 'id'>,
): KnownDevices {
  return list.filter((entry) => !sameDevice(entry, device));
}

/** The list with the user's name for the device; blank removes it. */
export function withLabel(
  list: KnownDevices,
  device: Pick<KnownDevice, 'kind' | 'id'>,
  label: string,
): KnownDevices {
  return list.map((entry) =>
    sameDevice(entry, device) ? { ...entry, label: label.trim() } : entry,
  );
}

/**
 * The known devices of a kind, the one in use first, then the most recently
 * connected. The device in use is there also when the list lacks it, for
 * instance after an older app version or another phone changed it.
 */
export function knownOfKind(
  list: KnownDevices,
  kind: KnownDeviceKind,
  settings: DeepReadonly<ActiveSettings>,
): KnownDevice[] {
  const id = activeId(settings, kind);
  const ofKind = list.filter((entry) => entry.kind === kind);
  if (id !== '' && !ofKind.some((entry) => sameDevice(entry, { kind, id }))) {
    ofKind.push({
      kind,
      type: text(settings[ACTIVE_FIELDS[kind][1]]),
      id,
      name: '',
      label: '',
      last_connected: 0,
      platform: '',
    });
  }
  const isActive = (entry: KnownDevice) =>
    id !== '' && sameDevice(entry, { kind, id });
  return ofKind.sort(
    (a, b) =>
      Number(isActive(b)) - Number(isActive(a)) ||
      b.last_connected - a.last_connected,
  );
}

/**
 * The devices of this phone and those of a backup together. Of a device in
 * both the more recent connection is kept, with the label of the other one
 * when it has none itself.
 */
export function mergedOnImport(
  current: KnownDevices,
  imported: KnownDevices,
): KnownDevice[] {
  const merged: KnownDevice[] = [...current];
  for (const entry of imported) {
    const index = merged.findIndex((own) => sameDevice(own, entry));
    if (index < 0) {
      merged.push(entry);
      continue;
    }
    const own = merged[index];
    const newer = entry.last_connected >= own.last_connected ? entry : own;
    const other = newer === entry ? own : entry;
    merged[index] = { ...newer, label: newer.label || other.label };
  }
  return merged;
}

/**
 * Imported settings with the known devices of this phone kept (the device in
 * use is the imported one, as for every other setting). Unchanged when this
 * phone knows no device.
 */
export function withDeviceKnownDevices<T>(imported: T, device: unknown): T {
  const own = storedKnownDevices(device);
  if (!isObject(imported) || own.length === 0) {
    return imported;
  }
  return {
    ...imported,
    known_bluetooth_devices: mergedOnImport(own, storedKnownDevices(imported)),
  };
}

/** `draft` with the device noted as connected now. */
export function recordConnected(
  draft: ISettings,
  device: ConnectedDevice,
  nowSec: number,
): void {
  draft.known_bluetooth_devices = withConnected(
    draft.known_bluetooth_devices ?? [],
    device,
    nowSec,
    draft,
  ) as IKnownBluetoothDevice[];
}

/** What the device chooser shows of a known device. */
export type KnownDeviceStatus =
  'connected' | 'in-range' | 'searching' | 'not-found' | 'other-phone';

export interface KnownDeviceRow {
  readonly id: string;
  readonly type: string;
  /** See `deviceTitle`. */
  readonly title: string;
  /** The advertised name, '' when not known. */
  readonly name: string;
  /** The user's name for it, '' for none. */
  readonly label: string;
  /** The end of the id that tells it from the others, see `shortId`. */
  readonly short: string;
  readonly status: KnownDeviceStatus;
  /** Unix seconds, 0 when not known. */
  readonly lastConnected: number;
  /** The device of the settings (`scale_id`, ...). */
  readonly active: boolean;
}

/** What the chooser knows right now about the devices around. */
export interface DeviceSighting {
  /** The id of the connected device of the kind, '' for none; with two scales not always the one of the settings. */
  readonly connectedId: string;
  /** Ids the search of the chooser reported. */
  readonly foundIds: readonly string[];
  readonly searching: boolean;
  /** Of this phone; '' in the browser, where every entry counts as its own. */
  readonly platform: KnownDevicePlatform;
}

/** The platform of this phone; '' in the browser. */
export function phonePlatform(platform: {
  is(name: 'ios' | 'android'): boolean;
}): KnownDevicePlatform {
  if (platform.is('ios')) {
    return 'ios';
  }
  return platform.is('android') ? 'android' : '';
}

/** Whether the id of a known device can be one on `platform`; iOS gives every phone its own. */
export function connectsHere(
  device: Pick<KnownDevice, 'platform'>,
  platform: KnownDevicePlatform,
): boolean {
  return (
    platform === '' || device.platform === '' || device.platform === platform
  );
}

/** The name the user knows a device by; the id when nothing else is known. */
export function deviceTitle(
  device: Pick<KnownDevice, 'label' | 'name' | 'type' | 'id'>,
): string {
  return device.label || device.name || device.type || device.id;
}

/**
 * The name of `device` from its entry among the known ones and from what it
 * tells itself: a new one is listed only after it has connected. Its type
 * stands in for a missing name, but never its id as in `deviceTitle`: that is
 * an address, which tells nobody what has connected. '' when none is known.
 */
export function connectedTitle(
  list: KnownDevices,
  device: Omit<ConnectedDevice, 'platform'>,
): string {
  const known = list.find((entry) => sameDevice(entry, device));
  return (
    known?.label || known?.name || device.name || known?.type || device.type
  );
}

/**
 * The rows of the known devices of a kind: the one in use first, then the
 * most recently connected, those connected on another phone last (their id
 * does not work here on iOS).
 */
export function knownDeviceRows(
  list: KnownDevices,
  kind: KnownDeviceKind,
  settings: DeepReadonly<ActiveSettings>,
  sighting: DeviceSighting,
): KnownDeviceRow[] {
  const id = activeId(settings, kind);
  const entries = knownOfKind(list, kind, settings);
  const ids = entries.map((entry) => entry.id);
  const rows = entries.map((entry): KnownDeviceRow => {
    const active = id !== '' && sameDevice(entry, { kind, id });
    const found = sighting.foundIds.some((foundId) =>
      sameDevice(entry, { kind, id: foundId }),
    );
    let status: KnownDeviceStatus;
    if (
      sighting.connectedId !== '' &&
      sameDevice(entry, { kind, id: sighting.connectedId })
    ) {
      status = 'connected';
    } else if (found) {
      status = 'in-range';
    } else if (
      sighting.platform !== '' &&
      entry.platform !== '' &&
      entry.platform !== sighting.platform
    ) {
      status = 'other-phone';
    } else {
      status = sighting.searching ? 'searching' : 'not-found';
    }
    return {
      id: entry.id,
      type: entry.type,
      title: deviceTitle(entry),
      name: entry.name,
      label: entry.label,
      short: shortId(entry.id, ids),
      status,
      lastConnected: entry.last_connected,
      active,
    };
  });
  return [
    ...rows.filter((row) => row.status !== 'other-phone'),
    ...rows.filter((row) => row.status === 'other-phone'),
  ];
}

/** Why connecting a picked device did not work. */
export type ConnectProblem =
  | 'offline'
  | 'interrupted'
  | 'bluetooth-off'
  | 'permission'
  | 'timeout'
  | 'failed'
  | 'no-pressure'
  | 'thermometer-set-up'
  | 'thermometer-already'
  | 'model-unread'
  | 'paused';

/** What the search for one picked device reported. */
export type PickedSearchEvent = 'found' | 'displaced' | 'ended' | 'timeout';

/**
 * The next step of the search for a picked device. Another caller (the start
 * scan, a reconnect, the Move 2) can take the one native scan; the search is
 * started again once, and only a search that ran its time says "offline".
 */
export function afterPickedSearch(
  event: PickedSearchEvent,
  restarted: boolean,
): 'found' | 'restart' | ConnectProblem {
  switch (event) {
    case 'found':
      return 'found';
    case 'displaced':
      return restarted ? 'interrupted' : 'restart';
    default:
      return 'offline';
  }
}

/**
 * The end of an id that tells two devices of the same name apart: the last
 * four letters and digits in capitals ("3F2A"), six when another id of
 * `others` ends with the same four.
 */
export function shortId(id: string, others: readonly string[] = []): string {
  const end = (value: string, length: number) =>
    value
      .replace(/[^0-9a-z]/gi, '')
      .slice(-length)
      .toUpperCase();
  const own = end(id, 4);
  const clash = others.some(
    (other) =>
      other.toLowerCase() !== id.toLowerCase() && end(other, 4) === own,
  );
  return clash ? end(id, 6) : own;
}

/** The one word a row of the known devices shows after its id. */
export type KnownRowWord = 'connected' | 'in-use' | 'other-phone';

/**
 * Only what differs from a device lying idle gets a word. "In use" goes
 * where the role of the scale already says it (`roleShown`); on the page of
 * the kind its head names the device in use (`quiet`), and the row only says
 * that it is connected.
 */
export function knownRowWord(
  row: Pick<KnownDeviceRow, 'status' | 'active'>,
  { roleShown = false, quiet = false } = {},
): KnownRowWord | undefined {
  if (row.status === 'connected') {
    return 'connected';
  }
  if (quiet && row.active) {
    return undefined;
  }
  if (row.status === 'other-phone') {
    return 'other-phone';
  }
  return row.active && !roleShown ? 'in-use' : undefined;
}

/**
 * The settings that make a device the one in use of its kind, with the
 * roles of the scales: what forgetting changes, to undo it.
 */
export function inUseFields(
  settings: DeepReadonly<ActiveSettings>,
  kind: KnownDeviceKind,
): Partial<ISettings> {
  const [idField, typeField] = ACTIVE_FIELDS[kind];
  const fields: Record<string, unknown> = {
    [idField]: settings[idField],
    [typeField]: settings[typeField],
  };
  if (kind === BluetoothTypes.SCALE) {
    fields.scale_setups = settings.scale_setups;
  }
  return fields;
}

/**
 * The line below the name of a device, its id short and then what else
 * applies, "3F2A · for filter · connected", and what a screen reader hears
 * for the whole row: "BOOKOO_SC, 3F2A, for filter, connected". The id is
 * said as shown, so that a name spoken by voice control matches the label.
 * The word of the state comes last and apart (`word`), in bold after the
 * rest of the line (`lead`, with its separator).
 */
export function deviceLine(
  title: string,
  short: string,
  extras: readonly (string | undefined)[] = [],
  word = '',
): {
  readonly line: string;
  readonly said: string;
  readonly lead: string;
  readonly word: string;
} {
  const shown = extras.filter((extra): extra is string => !!extra);
  const parts = word ? [short, ...shown, word] : [short, ...shown];
  const line = parts.join(' · ');
  return {
    line,
    said: [title, ...parts].join(', '),
    lead: line.slice(0, line.length - word.length),
    word,
  };
}
