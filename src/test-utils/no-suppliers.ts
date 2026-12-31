import type { Suppliers } from '../brew-session/rules/measure-sources';

/** A brew of which no device measures anything. */
export const NO_SUPPLIERS: Suppliers = {
  weight: null,
  secondWeight: null,
  pressure: null,
  temperature: null,
  water: null,
};
