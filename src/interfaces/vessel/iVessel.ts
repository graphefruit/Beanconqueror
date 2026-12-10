import { IConfig } from '../objectConfig/iObjectConfig';

/** A vessel the drink is weighed in: its empty weight is taken off the scale. */
export interface IVessel {
  name: string;
  /** The empty weight in grams. */
  weight: number;
  finished: boolean;
  /** The place in the own order of the list, smallest first. */
  sort_index: number;
  config: IConfig;
}
