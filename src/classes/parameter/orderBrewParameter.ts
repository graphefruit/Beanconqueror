import { IOrderBrewParameter } from '../../interfaces/parameter/iOrderBrewParameter';

/** The name of each field. */
const LABELS: Readonly<Record<string, string>> = {
  brew_temperature_time: 'BREW_DATA_TEMPERATURE_TIME',
  brew_time: 'BREW_DATA_TIME',
  grind_size: 'BREW_DATA_GRIND_SIZE',
  grind_weight: 'BREW_DATA_GRIND_WEIGHT',
  note: 'BREW_DATA_NOTES',
  method_of_preparation: 'BREW_DATA_PREPARATION_METHOD',
  method_of_preparation_tool: 'BREW_DATA_PREPARATION_METHOD_TOOL',
  mill: 'BREW_DATA_MILL',
  mill_speed: 'BREW_DATA_MILL_SPEED',
  mill_feed: 'BREW_DATA_MILL_FEED',
  mill_timer: 'BREW_DATA_MILL_TIMER',
  brew_quantity: 'BREW_DATA_BREW_QUANTITY',
  target_weight: 'BREW_DATA_TARGET_WEIGHT',
  bean_type: 'BREW_DATA_BEAN_TYPE',
  brew_temperature: 'BREW_DATA_BREW_TEMPERATURE',
  pressure_profile: 'BREW_DATA_PRESSURE_PROFILE',
  coffee_type: 'BREW_DATA_COFFEE_TYPE',
  coffee_concentration: 'BREW_DATA_COFFEE_CONCENTRATION',
  coffee_first_drip_time: 'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
  coffee_blooming_time: 'BREW_DATA_COFFEE_BLOOMING_TIME',
  attachments: 'BREW_DATA_ATTACHMENTS',
  rating: 'BREW_DATA_RATING',
  set_custom_brew_time: 'BREW_DATA_CUSTOM_BREW_TIME',
  tds: 'BREW_DATA_TDS',
  brew_beverage_quantity: 'BREW_DATA_BREW_BEVERAGE_QUANTITY',
  water: 'BREW_DATA_WATER',
  bean_weight_in: 'BREW_DATA_BEAN_WEIGHT_IN',
  vessel: 'BREW_DATA_VESSEL',
};

export class OrderBrewParameter implements IOrderBrewParameter {
  public before: {
    bean_type: number;
    bean_weight_in: number;
    grind_weight: number;
    mill: number;
    grind_size: number;
    mill_timer: number;
    mill_speed: number;
    mill_feed: number;
    method_of_preparation: number;
    method_of_preparation_tool: number;
    brew_temperature: number;
    water: number;
    vessel: number;
    pressure_profile: number;
  };

  public while: {
    brew_temperature_time: number;
    brew_time: number;
    coffee_blooming_time: number;
    coffee_first_drip_time: number;
  };

  public after: {
    coffee_type: number;
    coffee_concentration: number;
    brew_quantity: number;
    target_weight: number;
    brew_beverage_quantity: number;
    tds: number;
    rating: number;
    note: number;
    set_custom_brew_time: number;
    attachments: number;
  };

  /**
   * All fields as one list, written beside the parts once the fields were
   * sorted as one list. Not set here: settings and preparations without it
   * keep the order of their parts.
   */
  public fields?: string[];

  constructor() {
    this.before = {
      bean_type: 1,
      bean_weight_in: 2,
      grind_weight: 3,
      mill: 4,
      grind_size: 5,
      mill_timer: 6,
      mill_speed: 7,
      mill_feed: 8,
      method_of_preparation: 9,
      method_of_preparation_tool: 10,
      brew_temperature: 11,
      water: 12,
      vessel: 13,
      pressure_profile: 14,
    };

    this.while = {
      brew_temperature_time: 1,
      brew_time: 2,
      coffee_blooming_time: 3,
      coffee_first_drip_time: 4,
    };

    this.after = {
      coffee_type: 1,
      coffee_concentration: 2,
      brew_quantity: 3,
      target_weight: 4,
      brew_beverage_quantity: 5,
      tds: 6,
      rating: 7,
      note: 8,
      set_custom_brew_time: 9,
      attachments: 10,
    };
  }

  /**
   * Get the translation label for the specific enum key
   * @param _key Specific enum key
   * @return The translation label
   */
  public getLabel(_key: string): string {
    return LABELS[_key] ?? _key;
  }
}
