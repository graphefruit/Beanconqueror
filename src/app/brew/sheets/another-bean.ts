import { beansOfOpenBrew } from './beans-of-brew';
import type { SheetOpener } from './sheet-opener';

/** The beans of the brew, to add one more. */
export const open: SheetOpener = ({ above }) =>
  beansOfOpenBrew(above).openAll();
