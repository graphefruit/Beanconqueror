import { filterScale, hasTwoCells } from './drink-scale-rules';
import { ScaleSetupSettings } from './scale-role-rules';

/**
 * Whether a filter brew can record two weights, so that their curves can be
 * chosen: the scale set up for filter is the one with two weights. It need
 * not be connected.
 */
export function hasTwoWeights(settings: ScaleSetupSettings): boolean {
  const scale = filterScale(settings);
  return scale !== undefined && hasTwoCells(settings, scale.id);
}
