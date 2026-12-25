import type {
  BrewPlan,
  ChosenAtMachine,
} from '../../../brew-session/brew-session';
import type { Brew } from '../../../classes/brew/brew';
import type { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../../interfaces/settings/iSettings';
import { managedBrewParameters } from '../../../stores/brews/brew-visibility-rules';

/** The fields of the times that are taken while the brew runs. */
type TakenTime = 'coffee_blooming_time' | 'coffee_first_drip_time';

/** What the old form is asked for its plan. */
export interface FormOfPlan {
  readonly data: () => Brew;
  readonly settings: () => Pick<ISettings, 'manage_parameters'>;
  /** That of the method in the form; undefined until it has one. */
  readonly style: () => PREPARATION_STYLE_TYPE | undefined;
  readonly choice: () => ChosenAtMachine | undefined;
  /** Grams that stood in the field of the beverage before a device wrote into it. */
  readonly typedBeverage: () => number;
  readonly oneOfTwoCups: () => boolean;
}

/**
 * What the user has set in the old form, as far as it runs the brew. Each value is worked out
 * only when it is asked for: a reading asks for one or two of them.
 */
export function planOfForm(form: FormOfPlan): BrewPlan {
  const wants = (field: TakenTime): boolean => {
    const data = form.data();
    return (
      data[field] <= 0 &&
      managedBrewParameters(data.getPreparation(), form.settings())[field]
    );
  };
  return {
    get style() {
      return form.style();
    },
    get choice() {
      return form.choice();
    },
    get dose() {
      return form.data().grind_weight;
    },
    get beverage() {
      return form.typedBeverage();
    },
    get oneOfTwoCups() {
      return form.oneOfTwoCups();
    },
    wants: {
      get bloom() {
        return wants('coffee_blooming_time');
      },
      get firstDrip() {
        return wants('coffee_first_drip_time');
      },
    },
  };
}
