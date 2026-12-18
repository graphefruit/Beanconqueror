import { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';

export interface IBeanPageFilter {
  // Properties
  favourite: boolean;
  /** Only beans roasted from own green beans; missing in filters stored before. */
  self_roasted?: boolean;
  rating: {
    upper: number;
    lower: number;
  };
  roast_range: {
    upper: number;
    lower: number;
  };
  bean_roasting_type: Array<BEAN_ROASTING_TYPE_ENUM>;
  roastingDateStart: string;
  roastingDateEnd: string;
  bean_roaster: Array<string>;
}
