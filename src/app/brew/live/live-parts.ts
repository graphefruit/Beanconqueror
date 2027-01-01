import {
  somethingDelivers,
  type Suppliers,
} from '../../../brew-session/rules/measure-sources';
import type { ISettings } from '../../../interfaces/settings/iSettings';
import type { DeepReadonly } from '../../../stores/core/read-only';

/** What somebody wants to see of it, for this brew and those to come. */
export type KeptLiveParts = 'both' | 'numbers' | 'graph';

type PartsSettings = Pick<
  ISettings,
  'live_view_parts' | 'maximize_hide_value_cards_on_maximize_screen'
>;

/**
 * The older switch knows only the graph alone. Where somebody has moved that since, as in a version
 * that does not know the other setting, it counts.
 */
export function keptLiveParts({
  live_view_parts,
  maximize_hide_value_cards_on_maximize_screen: isGraphAlone,
}: DeepReadonly<PartsSettings>): KeptLiveParts {
  if (isGraphAlone === true) {
    return 'graph';
  }
  return live_view_parts === 'numbers' ? 'numbers' : 'both';
}

/** What to store of it, so that an older version shows the same. */
export function livePartsToKeep(parts: KeptLiveParts): PartsSettings {
  return {
    live_view_parts: parts,
    maximize_hide_value_cards_on_maximize_screen: parts === 'graph',
  };
}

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
