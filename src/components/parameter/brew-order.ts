import { OrderBrewParameter } from '../../classes/parameter/orderBrewParameter';
import { IOrderBrewParameter } from '../../interfaces/parameter/iOrderBrewParameter';
import { DeepReadonly } from '../../stores/core/read-only';

/** The phases of a brew, each with its own order of fields. */
export type BrewPhase = 'before' | 'while' | 'after';

export interface BrewOrderEntry {
  readonly key: string;
  readonly label: string;
}

const LABELS = new OrderBrewParameter();

/** The fields of `phase` in their order, with their labels. */
export function brewOrderEntries(
  order: DeepReadonly<IOrderBrewParameter>,
  phase: BrewPhase,
): BrewOrderEntry[] {
  const numbers: Readonly<Record<string, number>> = order[phase];
  return Object.keys(numbers)
    .sort((one, other) => numbers[one] - numbers[other])
    .map((key) => ({ key, label: LABELS.getLabel(key) }));
}

/**
 * The numbers of the fields of a phase after the field at `from` moved to
 * `to`, counted from 0.
 */
export function movedBrewOrder(
  entries: readonly BrewOrderEntry[],
  from: number,
  to: number,
): Record<string, number> {
  const keys = entries.map((entry) => entry.key);
  keys.splice(to, 0, ...keys.splice(from, 1));
  return Object.fromEntries(keys.map((key, index) => [key, index]));
}
