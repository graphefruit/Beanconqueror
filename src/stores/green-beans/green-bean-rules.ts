import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { DeepReadonly } from '../core/read-only';

/** Rules about green beans for new code, as pure functions of store data. */

type GreenBeanFields<K extends keyof IGreenBean> = Pick<
  DeepReadonly<IGreenBean>,
  K
>;

type ListFields = GreenBeanFields<
  'name' | 'note' | 'aromatics' | 'ean_article_number' | 'date' | 'config'
>;

/** The tabs of the green bean page. */
export type GreenBeanSegment = 'open' | 'archive';

/** The key of a tab in the stored sorts. */
export const SORT_KEY = { open: 'OPEN', archive: 'ARCHIVED' } as const;

/** Whether a sort is chosen: both its field and its order. */
export function isSortActive(sort: Readonly<IBeanPageSort>): boolean {
  return (
    sort.sort_order !== BEAN_SORT_ORDER.UNKOWN &&
    sort.sort_after !== BEAN_SORT_AFTER.UNKOWN
  );
}

const compare = <V>(a: V, b: V): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The green beans of a list in the order given unless a sort is chosen,
 * then those that have the search text in their name, notes, flavours or
 * article number. By name, the upper-case names are compared by character
 * code. By either date, ascending puts the newest first, and descending is
 * the reverse of ascending: so the green bean page has always sorted.
 */
export function greenBeanView<G extends ListFields>(
  greenBeans: readonly G[],
  searchText: string,
  sort: Readonly<IBeanPageSort>,
): G[] {
  let view = [...greenBeans];
  if (isSortActive(sort)) {
    switch (sort.sort_after) {
      case BEAN_SORT_AFTER.NAME:
        view.sort((a, b) =>
          compare(a.name.toUpperCase(), b.name.toUpperCase()),
        );
        break;
      case BEAN_SORT_AFTER.PURCHASE_DATE:
        view.sort((a, b) => compare(b.date, a.date));
        break;
      case BEAN_SORT_AFTER.CREATION_DATE:
        view.sort((a, b) =>
          compare(b.config.unix_timestamp, a.config.unix_timestamp),
        );
        break;
    }
    if (sort.sort_order === BEAN_SORT_ORDER.DESCENDING) {
      view.reverse();
    }
  }
  const text = searchText.toLowerCase();
  if (text) {
    view = view.filter(
      (greenBean) =>
        greenBean.note?.toLowerCase().includes(text) ||
        greenBean.name?.toLowerCase().includes(text) ||
        greenBean.aromatics?.toLowerCase().includes(text) ||
        greenBean.ean_article_number?.toLowerCase().includes(text),
    );
  }
  return view;
}

type RoastedBean = Pick<
  DeepReadonly<IBean>,
  'bean_roast_information' | 'frozenGroupId'
>;

/** The beans roasted from the green bean with this uuid, in the order given. */
export function roastedFrom<
  B extends Pick<RoastedBean, 'bean_roast_information'>,
>(beans: readonly B[], greenBeanUuid: string): B[] {
  return beans.filter(
    (bean) => bean.bean_roast_information?.bean_uuid === greenBeanUuid,
  );
}

export interface RoastUse {
  /** The frozen portions of one bag count as one roast. */
  readonly count: number;
  /** The summed green bean weight of the roasts. */
  readonly used: number;
}

/** How often the green bean was roasted, and how much of it. */
export function roastUse(
  beans: readonly RoastedBean[],
  greenBeanUuid: string,
): RoastUse {
  const roasts = roastedFrom(beans, greenBeanUuid);
  const bags = new Set(
    roasts
      .filter((bean) => bean.frozenGroupId)
      .map((bean) => bean.frozenGroupId),
  );
  return {
    count: roasts.filter((bean) => !bean.frozenGroupId).length + bags.size,
    used: roasts.reduce(
      (sum, bean) => sum + bean.bean_roast_information.green_bean_weight,
      0,
    ),
  };
}

/** The fields a repeated green bean takes over from the one it repeats. */
type RepeatedFields =
  | 'name'
  | 'note'
  | 'aromatics'
  | 'weight'
  | 'cost'
  | 'decaffeinated'
  | 'url'
  | 'ean_article_number'
  | 'cupping_points'
  | 'bean_information';

/**
 * What a new green bean takes over from the one it repeats: roastable, with
 * copies of its varieties, so the form never changes the repeated one.
 * Neither its buy date, rating, photos nor change info.
 */
export function repeatedGreenBean(
  template: GreenBeanFields<RepeatedFields>,
): Pick<IGreenBean, RepeatedFields | 'finished'> {
  return {
    name: template.name,
    note: template.note,
    aromatics: template.aromatics,
    weight: template.weight,
    cost: template.cost,
    decaffeinated: template.decaffeinated,
    url: template.url,
    ean_article_number: template.ean_article_number,
    cupping_points: template.cupping_points,
    bean_information: structuredClone(
      template.bean_information,
    ) as IGreenBean['bean_information'],
    finished: false,
  };
}
