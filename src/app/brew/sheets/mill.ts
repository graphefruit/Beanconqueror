import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';

/** The grinder, with its burrs where it has a choice of them. */
export const open: SheetOpener = async () => {
  await setUpFirst('mill');
};
