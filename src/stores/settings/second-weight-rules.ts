import { ScaleType } from '../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  readSetups,
  scaleFor,
  ScaleSetupSettings,
  scaleTypeOf,
} from './scale-role-rules';

/**
 * Whether a filter brew can record two weights, so that their curves can be
 * chosen: the scale set up for filter is the one with two weights. It need
 * not be connected.
 */
export function hasTwoWeights(settings: ScaleSetupSettings): boolean {
  const scale = scaleFor(
    PREPARATION_STYLE_TYPE.POUR_OVER,
    readSetups(settings),
  );
  return (
    scale !== undefined &&
    scaleTypeOf(settings, scale.id) === ScaleType.TIMEMORESCALE
  );
}
