import { Preparation } from '../../classes/preparation/preparation';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { styleOf } from '../../stores/preparations/preparation-type-rules';
import type { CustomParameters } from './custom-parameter-editor';

/**
 * The style of the form `data` is of, for its count, rows and previews. The
 * template is the form of filter and espresso alike.
 */
export function shownStyle(data: CustomParameters): PREPARATION_STYLE_TYPE {
  return data instanceof Preparation
    ? styleOf(data)
    : PREPARATION_STYLE_TYPE.POUR_OVER;
}

/** An espresso has no brew quantity of its own, only the beverage's. */
export function isBrewQuantityFixed(data: CustomParameters): boolean {
  return shownStyle(data) === PREPARATION_STYLE_TYPE.ESPRESSO;
}
