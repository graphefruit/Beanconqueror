import { IBean } from '../../interfaces/bean/iBean';
import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { ListSegment } from '../core/archive-list';
import { isArchived } from '../core/archive-rules';
import { DeepReadonly } from '../core/read-only';

/** Rules about roasting machines for new code, as pure functions of store data. */

/**
 * The current and the archived machines, each in the order given: the
 * machine page passes them by name (`byName`), the chooser in stored order.
 * Green beans pass their own `archived` rule.
 */
export function byArchive<
  M extends Pick<DeepReadonly<IRoastingMachine>, 'finished'>,
>(
  machines: readonly M[],
  archived: (machine: M) => boolean = isArchived,
): Record<ListSegment, M[]> {
  return {
    open: machines.filter((machine) => !archived(machine)),
    archive: machines.filter((machine) => archived(machine)),
  };
}

/** A copy sorted by name in the order of the language. */
export function byName<M extends Pick<DeepReadonly<IRoastingMachine>, 'name'>>(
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

export interface RoastTotals {
  readonly count: number;
  /** The summed weight of the beans roasted on the machine. */
  readonly quantity: number;
}

/** How many beans were roasted on the machine, and how much of them. */
export function roastTotals(
  beans: readonly (RoastedBean & Pick<DeepReadonly<IBean>, 'weight'>)[],
  machineUuid: string,
): RoastTotals {
  const roasted = roastedOn(beans, machineUuid);
  return {
    count: roasted.length,
    quantity: roasted.reduce((sum, bean) => sum + bean.weight, 0),
  };
}
