import { askFor } from './ask-for';
import { injectChoose } from './choosing';
import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';

/** The grinder, with its burrs where it has a choice of them. */
export const open: SheetOpener = async ({ above }) => {
  const first = setUpFirst('mill');
  if (first) {
    await first;
    return false;
  }
  const choose = injectChoose(above);
  const chosen = await askFor(
    'mill',
    above,
    ({ mill, mill_burr, method_of_preparation }, isStored) => ({
      selectedValues: [mill],
      withBurrs: true,
      selectedBurr: mill_burr,
      keepsBurr: isStored,
      preparationId: method_of_preparation,
      showFinished: isStored,
    }),
  );
  return chosen?.uuids[0]
    ? choose({ of: 'mill', mill: chosen.uuids[0], mill_burr: chosen.burr })
    : false;
};
