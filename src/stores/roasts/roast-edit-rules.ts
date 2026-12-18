import { IBean } from '../../interfaces/bean/iBean';
import { IBeanRoastInformation } from '../../interfaces/bean/iBeanRoastInformation';
import { DeepReadonly } from '../core/read-only';
import {
  GroupBean,
  parsedValue,
  portionsOf,
  RoastDraft,
  SHARED_ROAST_FIELDS,
  SharedRoast,
} from './roast-rules';

/** Rules of editing a roast, as pure functions of store data and the typed texts. */

/** What one save of the edit mask writes: only what was typed anew. */
export interface RoastEdit {
  /** For the bean and every portion frozen from the same roast. */
  readonly shared: Partial<SharedRoast>;
  /** For the bean alone; `weight` is the weight after roasting. */
  readonly own: Partial<Record<'green_bean_weight' | 'weight', number>>;
}

/**
 * The fields whose text differs from the draft the mask opened with; a
 * value is never written only because it was shown, and a change made
 * elsewhere while the mask was open stays.
 */
export function roastEditOf(
  draft: RoastDraft,
  start: RoastDraft,
  language?: string,
): RoastEdit {
  const shared: Partial<SharedRoast> = {};
  const own: RoastEdit['own'] = {};
  for (const field of SHARED_ROAST_FIELDS) {
    if (draft[field] !== start[field]) {
      (shared[field] as unknown) =
        field === 'roaster_machine'
          ? draft.roaster_machine
          : parsedValue(field, draft[field], language);
    }
  }
  if (draft.green_bean_weight !== start.green_bean_weight) {
    own.green_bean_weight = parsedValue(
      'green_bean_weight',
      draft.green_bean_weight,
      language,
    );
  }
  if (draft.weight !== start.weight) {
    own.weight = parsedValue('green_bean_weight', draft.weight, language);
  }
  return { shared, own };
}

/** A field an edit writes: one of the roast, or the weight of the bean. */
export type RoastChangeKey = keyof IBeanRoastInformation | 'weight';
type Values = Partial<Record<RoastChangeKey, unknown>>;

/** What an edit changes on one bean, before and after. */
export interface RoastChange {
  readonly uuid: string;
  readonly before: Values;
  readonly after: Values;
}

function valueOf(bean: GroupBean, key: RoastChangeKey): unknown {
  return key === 'weight' ? bean.weight : bean.bean_roast_information?.[key];
}

/**
 * The changes an edit of the roast of the bean `uuid` makes: to that bean
 * all of it, to the other portions of the same roast the shared fields.
 * A bean that already holds a value keeps out of it, and a bean with
 * nothing to change is not written at all.
 */
export function roastChanges(
  beans: readonly GroupBean[],
  uuid: string,
  edit: RoastEdit,
): RoastChange[] {
  const bean = beans.find((entry) => entry.config.uuid === uuid);
  if (!bean) {
    return [];
  }
  return portionsOf(beans, bean).flatMap((portion) => {
    const wanted: Values =
      portion === bean ? { ...edit.shared, ...edit.own } : { ...edit.shared };
    const before: Values = {};
    const after: Values = {};
    for (const [key, value] of Object.entries(wanted) as [
      RoastChangeKey,
      unknown,
    ][]) {
      if (valueOf(portion, key) !== value) {
        before[key] = valueOf(portion, key);
        after[key] = value;
      }
    }
    return Object.keys(after).length
      ? [{ uuid: portion.config.uuid, before, after }]
      : [];
  });
}

/** A copy of `bean` with `values` written. */
function withValues(bean: DeepReadonly<IBean>, values: Values): IBean {
  const copy = structuredClone(bean) as IBean;
  const roast = { ...copy.bean_roast_information } as Record<string, unknown>;
  for (const [key, value] of Object.entries(values)) {
    if (key === 'weight') {
      copy.weight = value as number;
    } else {
      roast[key] = value;
    }
  }
  copy.bean_roast_information = roast as unknown as IBeanRoastInformation;
  return copy;
}

/** The beans to store for `changes`, as copies of the stored ones. */
export function changedBeans(
  beans: readonly DeepReadonly<IBean>[],
  changes: readonly RoastChange[],
): IBean[] {
  return changes.flatMap(({ uuid, after }) => {
    const bean = beans.find((entry) => entry.config.uuid === uuid);
    return bean ? [withValues(bean, after)] : [];
  });
}

/**
 * The beans to store to take `changes` back: a field goes back only while
 * it still holds what the edit wrote, so a change made since stays.
 */
export function undoneBeans(
  beans: readonly DeepReadonly<IBean>[],
  changes: readonly RoastChange[],
): IBean[] {
  return changes.flatMap(({ uuid, before, after }) => {
    const bean = beans.find((entry) => entry.config.uuid === uuid);
    if (!bean) {
      return [];
    }
    const back: Values = {};
    for (const key of Object.keys(after) as RoastChangeKey[]) {
      if (valueOf(bean, key) === after[key]) {
        back[key] = before[key];
      }
    }
    return Object.keys(back).length ? [withValues(bean, back)] : [];
  });
}
