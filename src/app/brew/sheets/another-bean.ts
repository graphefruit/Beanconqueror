import { beansOfOpenBrew } from './beans-of-brew';
import type { SheetOpener } from './sheet-opener';
import { untilBegun } from './until-begun';

/** The beans of the brew, to add one more. */
export const open: SheetOpener = async ({ above }) => {
  const { end, stop } = untilBegun();
  const isLedElsewhere = await beansOfOpenBrew(end, above).openAll();
  stop();
  return isLedElsewhere;
};
