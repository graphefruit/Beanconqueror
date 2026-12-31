import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  AccessoryKind,
  IAccessory,
} from '../../interfaces/accessory/iAccessory';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { brewsWithoutListed } from '../brews/brew-listed-rules';
import { DeepReadonly } from '../core/read-only';
import { field } from '../core/stored-entry-fields';
import { styleOf } from '../preparations/preparation-type-rules';

/** Rules about the shared accessories, as pure functions of store data. */

type AccessoryFields<K extends keyof IAccessory> = Pick<
  DeepReadonly<IAccessory>,
  K
>;

/** The kinds in the order every list, filter and choice shows them. */
export const ACCESSORY_KINDS: readonly AccessoryKind[] = [
  'general',
  'espresso',
  'filter',
];

/** The kind of an accessory; general when a newer version stored another. */
export function accessoryKind({
  kind,
}: AccessoryFields<'kind'>): AccessoryKind {
  return ACCESSORY_KINDS.includes(kind) ? kind : 'general';
}

/**
 * Whether the accessory is offered with the method: a general one with every
 * method, one for espresso with the espresso methods, one for filter with all
 * others. One that stands for a tool of the method fits it whatever its kind,
 * or that method could not choose it any more. Without a method all fit.
 */
export function accessoryFits(
  accessory: AccessoryFields<'kind' | 'tool_uuids'>,
  method:
    | Pick<DeepReadonly<IPreparation>, 'type' | 'style_type' | 'tools'>
    | undefined,
): boolean {
  const kind = accessoryKind(accessory);
  if (!method || kind === 'general') {
    return true;
  }
  const espresso = styleOf(method) === PREPARATION_STYLE_TYPE.ESPRESSO;
  return (
    espresso === (kind === 'espresso') ||
    (method.tools ?? []).some((tool) =>
      accessory.tool_uuids.includes(tool.config.uuid),
    )
  );
}

/**
 * The shared accessory that stands for a tool of a method, by the uuid of the
 * tool. Of several that name the same tool the one stored first stands for it.
 */
export function replacedTools<A extends AccessoryFields<'tool_uuids'>>(
  accessories: readonly A[],
): ReadonlyMap<string, A> {
  const replaced = new Map<string, A>();
  for (const accessory of accessories) {
    for (const tool of accessory.tool_uuids) {
      if (!replaced.has(tool)) {
        replaced.set(tool, accessory);
      }
    }
  }
  return replaced;
}

/**
 * The uuids of the shared accessories a stored brew was made with, each once:
 * those it names itself and those that stand for its tools (`replaced`).
 */
export function accessoriesOfBrew(
  brew: Record<string, unknown>,
  replaced: ReadonlyMap<string, { readonly config: { readonly uuid: string } }>,
): ReadonlySet<string> {
  const uuids = new Set<string>();
  const named = field(brew, 'accessories', []);
  if (Array.isArray(named)) {
    for (const uuid of named as unknown[]) {
      if (typeof uuid === 'string') {
        uuids.add(uuid);
      }
    }
  }
  const tools = field(brew, 'method_of_preparation_tools', []);
  if (replaced.size > 0 && Array.isArray(tools)) {
    for (const tool of tools as unknown[]) {
      const accessory = replaced.get(tool as string);
      if (accessory) {
        uuids.add(accessory.config.uuid);
      }
    }
  }
  return uuids;
}

/**
 * The stored brews that name the accessory, as stored but without it
 * (`brewsWithoutListed`). A list left empty goes, as in a brew that never
 * had one.
 */
export function brewsWithoutAccessory(
  storedBrews: readonly unknown[],
  uuid: string,
): Record<string, unknown>[] {
  return brewsWithoutListed(storedBrews, 'accessories', uuid).map((brew) => {
    if ((brew.accessories as unknown[]).length === 0) {
      delete brew.accessories;
    }
    return brew;
  });
}
