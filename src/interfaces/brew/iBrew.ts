/**
 * Created by lars on 10/18/2017.
 */
import { BrewFlow } from '../../classes/brew/brewFlow';
import { BREW_QUANTITY_TYPES_ENUM } from '../../enums/brews/brewQuantityTypes';
import type { BrewReminders } from '../../stores/brews/reminder-rules';
import { ICupping } from '../cupping/iCupping';
import { IFlavor } from '../flavor/iFlavor';
import { IConfig } from '../objectConfig/iObjectConfig';
import { IBrewBeanPart } from './iBrewBeanPart';
import { IBrewCoordinates } from './iBrewCoordinates';
import { ICustomInformationBrew } from './ICustomInformationBrew';
import { IPreparationDeviceBrew } from './iPreparationDeviceBrew';
import { IReferenceGraph } from './iReferenceGraph';

export interface IBrew {
  // Properties
  /**
   * Inherits the grind size set on your hand/electric grinder
   */
  grind_size: string;
  /**
   * Inherits the actualy grinded size when starting a new brew
   */
  grind_weight: number;
  /**
   * Inherits the specific preparation method for a brew, default: Standard
   * E.g. "Chemex","Portafilter","Aeropress"
   */
  method_of_preparation: string;
  /**
   * Inherits the specific mill for a brew, default: Standard.
   * E.g. C40, Kinu M47, Mazzer, Eureka Mignon
   */
  mill: string;
  /** Uuid of burrs of this grinder; missing for its base burrs. */
  mill_burr?: string;
  /**
   * Inherits the used mill speed (rounds per minute), default: 0
   */
  mill_speed: number;
  /** Bean feed of the grinder, which names no unit; 0 or missing for none. */
  mill_feed?: number;
  /**
   * Grams that somebody wants: of the beverage of an espresso, of the water of any other brew.
   * Missing for none. Nothing stops at them.
   */
  target_weight?: number;
  /** Grams for each gram of the dose, where the target was entered so; never rounded. */
  target_ratio?: number;
  /** What the app says in the brew, see remindersOf(); missing where nobody has set any. */
  reminders?: BrewReminders;
  /**
   * Inherits the used timer settings (), default: 0
   */
  mill_timer: number;

  mill_timer_milliseconds: number;
  /**
   * Inherits the actual used pressure profile (name and number)
   */
  pressure_profile: string;
  /**
   * Inherits the used bean for a brew, default: Standard
   */
  bean: string;
  /**
   * Inherits the brew temperature for a brew
   */
  brew_temperature: number;
  /**
   * Inherits the temperature surfing time for the coffee-
   */
  brew_temperature_time: number;

  brew_temperature_time_milliseconds: number;
  /**
   * Inherits the brewing time for the coffee, shot-time, infusion-time etc.
   */
  brew_time: number;

  brew_time_milliseconds: number;
  /**
   * Inherits the output (user specific in g or ml)
   */
  brew_quantity: number;

  /**
   * Inherits the type of the brew quantity
   */
  brew_quantity_type: BREW_QUANTITY_TYPES_ENUM;
  /**
   * Inherits the notes the user doing during or after the shot
   */
  note: string;
  /**
   * Taste rating
   */
  rating: number;

  /**
   * Inherits the brewn type of coffee: Espresso, Ristretto, Long Black, Americano, Pour Over
   */
  coffee_type: string;

  /**
   * Inherits the extraction concentration
   */
  coffee_concentration: string;

  /**
   * Inherits the first drip in seconds
   */
  coffee_first_drip_time: number;

  coffee_first_drip_time_milliseconds: number;

  /**
   * Inherits the blooming / pid time
   */
  coffee_blooming_time: number;

  coffee_blooming_time_milliseconds: number;
  /**
   * Image attachments
   */
  attachments: Array<string>;

  /**
   * Inherits the brew beverage (user specific in g or ml)
   */
  brew_beverage_quantity: number;

  /**
   * Inherits the type of the brew quantity
   */
  brew_beverage_quantity_type: BREW_QUANTITY_TYPES_ENUM;

  /**
   * Total dissolved units
   */
  tds: number;

  config: IConfig;

  cupping: ICupping;

  coordinates: IBrewCoordinates;

  /**
   * Inherits list of all uuid of all preparation tools
   */
  method_of_preparation_tools: Array<string>;

  /**
   * UUIDs of the shared accessories the brew was made with; only stored when
   * there are some. Apart from the tools: 8.x and the data updates take what
   * is no tool of the preparation out of their list.
   */
  accessories?: string[];

  /**
   * UUID
   */
  water: string;

  /**
   * Used for rentention calculation
   */
  bean_weight_in: number;

  /**
   * Only for a brew with two beans or more, the first being `bean`. The
   * weights of the parts add up to `grind_weight` and `bean_weight_in`.
   */
  bean_parts?: IBrewBeanPart[];

  favourite: boolean;

  best_brew: boolean;

  // UUID
  vessel: string;

  cupped_flavor: IFlavor;

  flow_profile: string;

  reference_flow_profile: IReferenceGraph;

  preparationDeviceBrew: IPreparationDeviceBrew;

  customInformation: ICustomInformationBrew;

  // Functions
  formateDate(): string;
}
