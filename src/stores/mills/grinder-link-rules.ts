import { GrinderType } from '../../classes/devices/types';
import { storedYesNo } from '../../classes/storedFields';
import { IConnectedMillDevice } from '../../interfaces/mill/iConnectedMillDevice';
import { IMill } from '../../interfaces/mill/iMill';
import { isArchived } from '../core/archive-rules';
import { DeepReadonly, jsonCopy } from '../core/read-only';
import type { ScaleSearch } from '../devices/device-state';

/**
 * The Bluetooth device a grinder is, as pure functions of store data. The
 * link always goes from the grinder to its device, and a device belongs to
 * one grinder.
 */

type Mill = DeepReadonly<IMill>;
type WithDevice = Pick<Mill, 'connectedMillDevice'>;

/** A device as a search or a connection names it. */
export interface GrinderIdentity {
  readonly id: string;
  readonly name: string;
}

/** A device to connect; what is left out stays as known, or starts afresh. */
export type FoundGrinder = Readonly<
  Pick<IConnectedMillDevice, 'type' | 'bluetoothId' | 'bluetoothName'> &
    Partial<Pick<IConnectedMillDevice, 'label' | 'stayConnected'>>
>;

const isSame = (one: string, other: string): boolean =>
  one.toLowerCase() === other.toLowerCase();

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/**
 * The device stored at `mill`, cleaned; undefined for none. An entry of an
 * unknown type or without an id counts as none and stays stored as it is.
 */
export function storedGrinder(
  mill: WithDevice | null | undefined,
): IConnectedMillDevice | undefined {
  const device = mill?.connectedMillDevice;
  const type = Object.values(GrinderType).find((one) => one === device?.type);
  const bluetoothId = text(device?.bluetoothId);
  if (!type || bluetoothId.trim() === '') {
    return undefined;
  }
  return {
    type,
    bluetoothId,
    bluetoothName: text(device?.bluetoothName),
    label: text(device?.label),
    stayConnected: storedYesNo(device?.stayConnected ?? true) ?? true,
  };
}

/** What the user calls a device, else what it calls itself. */
export function grinderName(device: IConnectedMillDevice | undefined): string {
  return device?.label || device?.bluetoothName || device?.bluetoothId || '';
}

/**
 * Whether `device` is the one of `mill`: by its id, or by its name, as each
 * iPhone gives a device an id of its own. Capitals make no difference.
 */
export function isGrinderOf(
  mill: WithDevice,
  { id, name }: GrinderIdentity,
): boolean {
  const stored = storedGrinder(mill);
  return (
    !!stored &&
    (isSame(stored.bluetoothId, id) ||
      (name !== '' && isSame(stored.bluetoothName, name)))
  );
}

/** The other grinder with `device`, a current one first. */
export function ownerOf<M extends Mill>(
  mills: readonly M[],
  device: GrinderIdentity,
  except: string,
): M | undefined {
  const owners = mills.filter(
    (mill) => mill.config.uuid !== except && isGrinderOf(mill, device),
  );
  return owners.find((mill) => !isArchived(mill)) ?? owners[0];
}

/** A copy of `mill` without its device; the field is gone, not empty. */
export function withoutGrinder(mill: Mill): IMill {
  const copy = jsonCopy(mill as IMill);
  delete copy.connectedMillDevice;
  return copy;
}

/**
 * `found` as it is stored. The name the user gave it and whether it stays
 * connected come from `known`, the entry the same device had; a device
 * connected for the first time stays connected.
 */
export function linkedGrinder(
  found: FoundGrinder,
  known: DeepReadonly<IConnectedMillDevice> | undefined,
): IConnectedMillDevice {
  return {
    type: found.type,
    bluetoothId: found.bluetoothId,
    bluetoothName: found.bluetoothName,
    label: found.label ?? known?.label ?? '',
    stayConnected: found.stayConnected ?? known?.stayConnected ?? true,
  };
}

/** How a grinder stands to its device; `never` when it has none. */
export type GrinderStanding =
  | 'never'
  | 'away'
  | 'searching'
  | 'connected'
  | 'unreachable'
  | 'bluetooth-off'
  | 'permission';

/**
 * How `mill` stands to its device, one rule for every place that shows it.
 * `connected` is the grinder connected now, `search` the last search, by the
 * stored id. An archived grinder is not connected, whatever runs.
 */
export function grinderStanding(
  mill: Pick<Mill, 'connectedMillDevice' | 'finished'>,
  connected: GrinderIdentity | undefined,
  search: ScaleSearch | undefined,
): GrinderStanding {
  const stored = storedGrinder(mill);
  if (!stored) {
    return 'never';
  }
  if (isArchived(mill)) {
    return 'away';
  }
  if (connected && isGrinderOf(mill, connected)) {
    return 'connected';
  }
  if (!search || !isSame(search.id, stored.bluetoothId)) {
    return 'away';
  }
  switch (search.state) {
    case 'connected':
      // It was found and is gone again.
      return 'away';
    case 'not-found':
      return 'unreachable';
    default:
      return search.state;
  }
}
