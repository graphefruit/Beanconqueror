import type {
  BrewPlan,
  ChosenAtMachine,
} from '../../../brew-session/brew-session';
import type { Brew } from '../../../classes/brew/brew';
import type { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';

/** What the old form is asked for its plan. */
export interface FormOfPlan {
  readonly data: () => Brew;
  /** That of the method in the form; undefined until it has one. */
  readonly style: () => PREPARATION_STYLE_TYPE | undefined;
  readonly choice: () => ChosenAtMachine | undefined;
  /** Grams that stood in the field of the beverage before a device wrote into it. */
  readonly typedBeverage: () => number;
  readonly showsBloom: () => boolean;
  readonly showsFirstDrip: () => boolean;
  /** The scale takes the first drip, no tap. */
  readonly findsFirstDrip: () => boolean;
  readonly oneOfTwoCups: () => boolean;
}

/**
 * What the user has set in the old form, as far as it runs the brew. Each value is worked out
 * only when it is asked for: a reading asks for one or two of them.
 */
export function planOfForm(form: FormOfPlan): BrewPlan {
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
    // A tap takes a time also over one that was typed or stands there from the last brew.
    wants: {
      get bloom() {
        return form.showsBloom();
      },
      get firstDrip() {
        return (
          form.showsFirstDrip() &&
          (!form.findsFirstDrip() || form.data().coffee_first_drip_time <= 0)
        );
      },
    },
  };
}
