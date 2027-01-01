export interface IBrewParameter {
  // Properties
  brew_temperature_time: boolean;
  brew_time: boolean;
  grind_size: boolean;
  grind_weight: boolean;
  mill: boolean;
  mill_speed: boolean;
  mill_feed: boolean;
  target_weight: boolean;
  mill_timer: boolean;
  pressure_profile: boolean;
  method_of_preparation: boolean;
  brew_quantity: boolean;
  bean_type: boolean;
  brew_temperature: boolean;
  note: boolean;
  coffee_type: boolean;
  coffee_concentration: boolean;
  coffee_first_drip_time: boolean;
  coffee_blooming_time: boolean;
  rating: boolean;
  tds: boolean;
  brew_beverage_quantity: boolean;
  method_of_preparation_tool: boolean;
  water: boolean;
  bean_weight_in: boolean;
  vessel: boolean;
}

/** The brew list also shows the age of the bean at the brew. */
export interface IListViewBrewParameter extends IBrewParameter {
  bean_age_by_brew_date: boolean;
}
