import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { EquipmentUsage } from '../brews/brew-usage-rules';
import { ListSegment, nameMatching } from '../core/archive-list';
import { isArchived } from '../core/archive-rules';
import { DeepReadonly } from '../core/read-only';
import { RoastIndex, roastStats } from '../roasts/roast-history-rules';
import { lastRoast } from '../roasts/roast-rules';

/** Rules about roasting machines for new code, as pure functions of store data. */

type MachineFields<K extends keyof IRoastingMachine> = Pick<
  DeepReadonly<IRoastingMachine>,
  K
>;

/**
 * The current and the archived machines, each in the order given. Green
 * beans pass their own `archived` rule.
 */
export function byArchive<M extends MachineFields<'finished'>>(
  machines: readonly M[],
  archived: (machine: M) => boolean = isArchived,
): Record<ListSegment, M[]> {
  return {
    open: machines.filter((machine) => !archived(machine)),
    archive: machines.filter((machine) => archived(machine)),
  };
}

/** A copy sorted by name in the order of the language. */
export function byName<M extends MachineFields<'name'>>(
  machines: readonly M[],
): M[] {
  return [...machines].sort((a, b) => a.name.localeCompare(b.name));
}

interface RoastedBean {
  readonly bean_roast_information?: {
    readonly roaster_machine?: string;
  } | null;
}

/** The beans roasted on the machine with this uuid. */
export function roastedOn<B extends RoastedBean>(
  beans: readonly B[],
  machineUuid: string,
): B[] {
  return beans.filter(
    (bean) => bean.bean_roast_information?.roaster_machine === machineUuid,
  );
}

/**
 * The name a machine is shown and said by. Older versions stored machines
 * without one; such a machine is never shown with an empty title.
 */
export function machineName(
  machine: MachineFields<'name'>,
  unnamed: string,
): string {
  return machine.name.trim() ? machine.name : unnamed;
}

/**
 * The roasts of each machine as the equipment lists sort by use: "used
 * last" is the day of its newest roast, the count its roasts, the frozen
 * portions of a bag once, as at the green bean.
 */
export function machineUsage(
  index: RoastIndex,
): ReadonlyMap<string, EquipmentUsage> {
  const usage = new Map<string, EquipmentUsage>();
  for (const [uuid, roasts] of index.byMachine) {
    const stats = roastStats(roasts);
    usage.set(uuid, {
      brews: stats.count,
      grindWeight: 0,
      quantity: stats.green,
      beans: new Set(),
      // A date that cannot be read counts as before every other one.
      lastBrew: {
        config: {
          unix_timestamp: (Date.parse(stats.last ?? '') || 0) / 1000,
        },
      },
    });
  }
  return usage;
}

type PresetBean = Parameters<typeof lastRoast>[0][number];

/** The machine a new roast starts with. */
export interface PresetMachine {
  readonly uuid: string;
  /** It roasted this green bean last; else it roasted last of all. */
  readonly own: boolean;
}

/**
 * The machine of the last roast of the green bean `greenBeanUuid`, else of
 * the last roast of all. Roasts without a machine, or on one no longer in
 * `machines`, are passed over; null before the first roast on a machine.
 */
export function presetMachine(
  beans: readonly PresetBean[],
  machines: readonly { readonly config: { readonly uuid: string } }[],
  greenBeanUuid: string,
): PresetMachine | null {
  const known = new Set(machines.map((machine) => machine.config.uuid));
  const roast = lastRoast(
    beans.filter((bean) =>
      known.has(bean.bean_roast_information?.roaster_machine ?? ''),
    ),
    greenBeanUuid,
  )?.bean_roast_information;
  return roast
    ? {
        uuid: roast.roaster_machine,
        own: greenBeanUuid !== '' && roast.bean_uuid === greenBeanUuid,
      }
    : null;
}

/** The rows of the sheet that chooses the machine of a roast. */
export interface MachinePick<M> {
  /** The machine the roast starts with, above the others; none while searching. */
  readonly recent: M | undefined;
  /** By name; archived ones only when found or chosen. */
  readonly all: readonly M[];
}

/**
 * The machines to choose from: without a search the preset one on top and
 * the current ones by name below, the chosen one also when archived. A
 * search finds among all machines, archived ones too.
 */
export function machinePick<
  M extends MachineFields<'name' | 'finished'> & {
    readonly config: { readonly uuid: string };
  },
>(
  machines: readonly M[],
  preset: PresetMachine | null,
  chosen: string,
  query: string,
): MachinePick<M> {
  const searching = query.trim() !== '';
  const shown = byName(
    searching
      ? nameMatching(machines, query)
      : machines.filter(
          (machine) => !isArchived(machine) || machine.config.uuid === chosen,
        ),
  );
  const recent = searching
    ? undefined
    : shown.find((machine) => machine.config.uuid === preset?.uuid);
  return { recent, all: shown.filter((machine) => machine !== recent) };
}
