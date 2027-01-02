import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { BEAN_VARIETY_FIELDS } from '../../../stores/beans/bean-field-rows-rules';

/**
 * How the bean page groups the fields of a section in the order of the
 * layout: values and dates in a grid of boxes, single values as rows, the
 * origins and the mix by their own part.
 */

/** The fields that hold a date. */
export const DATE_KEYS: ReadonlySet<string> = new Set([
  'roastingDate',
  'buyDate',
  'date',
  'openDate',
  'bestDate',
  'frozenDate',
  'unfrozenDate',
]);

/** The fields shown as a box of the grid. */
const CELL_KEYS: ReadonlySet<string> = new Set([
  ...DATE_KEYS,
  'name',
  'roaster',
  'weight',
  'cost',
  'url',
  'ean_article_number',
  'co2e_kg',
  'aromatics',
  'cupping_points',
  'roast_custom',
  'note',
  'frozenNote',
]);

const ORIGIN_KEYS: ReadonlySet<string> = new Set(
  BEAN_VARIETY_FIELDS.map(([key]) => key),
);

export type BeanBlock =
  | { readonly kind: 'cells'; readonly keys: readonly string[] }
  | { readonly kind: 'row'; readonly key: string }
  | {
      readonly kind: 'origin-fields';
      readonly keys: readonly (keyof IBeanInformation)[];
    }
  | { readonly kind: 'mix' }
  | { readonly kind: 'origins' };

/**
 * The fields `keys` as blocks: neighbouring cells share a grid, the fields of
 * an origin a block; `roast_custom` follows the roast type where `custom`.
 */
export function beanBlocks(
  keys: readonly string[],
  custom: boolean,
): BeanBlock[] {
  const blocks: BeanBlock[] = [];
  const shown = keys.flatMap((key) =>
    key === 'roast' && custom ? [key, 'roast_custom'] : [key],
  );
  for (const key of shown) {
    const last = blocks.at(-1);
    if (CELL_KEYS.has(key)) {
      if (last?.kind === 'cells') {
        blocks[blocks.length - 1] = {
          kind: 'cells',
          keys: [...last.keys, key],
        };
      } else {
        blocks.push({ kind: 'cells', keys: [key] });
      }
    } else if (ORIGIN_KEYS.has(key)) {
      const origin = key as keyof IBeanInformation;
      if (last?.kind === 'origin-fields') {
        blocks[blocks.length - 1] = {
          kind: 'origin-fields',
          keys: [...last.keys, origin],
        };
      } else {
        blocks.push({ kind: 'origin-fields', keys: [origin] });
      }
    } else if (key === 'beanMix') {
      blocks.push({ kind: 'mix' });
    } else if (key === 'bean_information') {
      blocks.push({ kind: 'origins' });
    } else {
      blocks.push({ kind: 'row', key });
    }
  }
  return blocks;
}

/**
 * The dates of a grid that take a row of their own: an empty one, which has the keys
 * "Today" and "Yesterday", and one that none beside it shares the row with. Two with a
 * value stand side by side, and so does one behind the roaster.
 */
export function wideDates(
  keys: readonly string[],
  hasValue: (key: string) => boolean,
): ReadonlySet<string> {
  const isShown = (key: string | undefined) =>
    key !== undefined && DATE_KEYS.has(key) && hasValue(key);
  const wide = new Set<string>();
  let roomBeside = false;
  keys.forEach((key, index) => {
    if (!DATE_KEYS.has(key)) {
      roomBeside = key === 'roaster';
    } else if (isShown(key) && roomBeside) {
      roomBeside = false;
    } else {
      roomBeside = isShown(key) && isShown(keys[index + 1]);
      if (!roomBeside) {
        wide.add(key);
      }
    }
  });
  return wide;
}
