import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { field } from '../core/stored-entry-fields';

/**
 * What the brews made with one grinder, one preparation method or one water
 * add up to.
 */
export interface EquipmentUsage {
  readonly brews: number;
  /** Sum of `grind_weight`, in grams. */
  readonly grindWeight: number;
  /** Sum of the beverage quantity, of the brew quantity where there is none. */
  readonly quantity: number;
  /** The different beans of the brews: `bean`, or each of several. */
  readonly beans: ReadonlySet<unknown>;
  /**
   * The stored brew with the latest `config.unix_timestamp`; of several
   * with that time the one stored first, as a stable sort leaves it in front.
   */
  readonly lastBrew: Record<string, unknown>;
}

/** Grams in kilograms to one decimal; 0 below 50 g, which would read "0.0 kg". */
export function kilograms(grams: number): number {
  return Math.round(grams / 100) / 10;
}

/**
 * When a grinder, method or water was used last: the time of its last brew,
 * -1 when that brew has none (damaged import), undefined without brews.
 */
export function lastUseOf(
  usage: EquipmentUsage | undefined,
): number | undefined {
  if (!usage) {
    return undefined;
  }
  const config = usage.lastBrew.config as { unix_timestamp?: number } | null;
  return config?.unix_timestamp ?? -1;
}

/**
 * The reference curve of the library a stored brew was brewed against; empty
 * when its reference is none, another brew or a curve imported with it.
 */
export function referencedGraph(brew: Record<string, unknown>): string {
  const reference = field(brew, 'reference_flow_profile', null) as {
    type?: unknown;
    uuid?: unknown;
  } | null;
  return reference?.type === REFERENCE_GRAPH_TYPE.GRAPH &&
    typeof reference.uuid === 'string'
    ? reference.uuid
    : '';
}
