import {
  somethingDelivers,
  type Suppliers,
} from '../../../brew-session/rules/measure-sources';

/**
 * What a live view consists of: its numbers and the chart, the chart alone, or the clock where
 * there is nothing to draw.
 */
export type LiveParts = 'both' | 'chart' | 'clock';

export interface LivePartsFacts {
  /** Who fills the lines of the chart, see chartSuppliers(). */
  readonly suppliers: Suppliers;
  /** Something is recorded, or a reference is chosen. */
  readonly hasCurve: boolean;
  /** The machine sends nothing in the shot, its curve is taken over afterwards. */
  readonly importsCurve: boolean;
  /** Somebody has put the numbers away. */
  readonly graphOnly: boolean;
}

export function livePartsOf({
  suppliers,
  hasCurve,
  importsCurve,
  graphOnly,
}: LivePartsFacts): LiveParts {
  if (!somethingDelivers(suppliers) && !hasCurve && !importsCurve) {
    return 'clock';
  }
  return graphOnly ? 'chart' : 'both';
}
