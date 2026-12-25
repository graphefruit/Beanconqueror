import { beansOfOpenBrew } from './beans-of-brew';
import type { SheetOpener } from './sheet-opener';

/** One more bean for the brew. */
export const open: SheetOpener = ({ above }) =>
  beansOfOpenBrew().addAnother(above);
