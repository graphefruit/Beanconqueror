import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';

/** The method of preparation. */
export const open: SheetOpener = async () => {
  await setUpFirst('method');
};
