import {
  AccessoryKind,
  IAccessory,
} from '../../interfaces/accessory/iAccessory';
import { DeepReadonly } from '../core/read-only';

const ACCESSORY_KINDS: readonly AccessoryKind[] = [
  'general',
  'espresso',
  'filter',
];

/** The kind of an accessory; general when a newer version stored another. */
export function accessoryKind({
  kind,
}: DeepReadonly<Pick<IAccessory, 'kind'>>): AccessoryKind {
  return ACCESSORY_KINDS.includes(kind) ? kind : 'general';
}
