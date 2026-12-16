export interface IFlavor {
  /** Whether an aroma of the aroma wheel is ticked, by the aroma's value. */
  predefined_flavors: Record<string, boolean>;
  custom_flavors: string[];
}
