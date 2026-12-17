export interface IBeanParameter {
  name: boolean;
  buyDate: boolean;
  roastingDate: boolean;
  beanMix: boolean;
  aromatics: boolean;
  note: boolean;
  roaster: boolean;
  roast: boolean;
  roast_range: boolean;
  weight: boolean;
  cost: boolean;
  attachments: boolean;
  url: boolean;
  ean_article_number: boolean;
  cupping_points: boolean;
  /** The own aromas of a cupping: a value of the card only, no form field. */
  cupped_flavor?: boolean;
  decaffeinated: boolean;
  bean_roasting_type: boolean;

  bean_information: boolean;
  country: boolean;
  region: boolean;
  farm: boolean;
  farmer: boolean;
  elevation: boolean;
  harvest_time: boolean;
  variety: boolean;
  processing: boolean;
  certification: boolean;
  percentage: boolean;
  purchasing_price: boolean;
  fob_price: boolean;
  rating: boolean;

  bestDate: boolean;
  openDate: boolean;
  /** Emission data **/
  co2e_kg: boolean;
}
