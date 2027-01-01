import { askFor } from './ask-for';
import { injectChoose } from './choosing';
import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';

/** The method of preparation. */
export const open: SheetOpener = async ({ above }) => {
  const first = setUpFirst('method');
  if (first) {
    await first;
    return false;
  }
  const choose = injectChoose(above);
  const chosen = await askFor(
    'preparation',
    above,
    ({ method_of_preparation }, showFinished) => ({
      selectedValues: [method_of_preparation],
      showFinished,
    }),
  );
  return chosen?.uuids[0]
    ? choose({ of: 'method', uuid: chosen.uuids[0] })
    : false;
};
