import { storedYesNo } from '../../classes/storedFields';
import { IBrewBeanPart } from '../../interfaces/brew/iBrewBeanPart';
import { usedBeanWeight } from '../../services/beanUsage/used-bean-weight';
import { isStoredObject } from '../core/stored-entry-fields';

/**
 * Rules for brews made with more than one bean, as pure functions of the
 * stored brew, a `Brew` or a store entry. Every reader that needs the beans of
 * a brew, or the grams of one of them, asks these rules instead of `bean`.
 *
 * A brew keeps its first bean in `bean` and its total dose in `grind_weight`
 * and `bean_weight_in`; `bean_parts` adds the share of each bean once there
 * are two or more. Data from a version without parts, or changed by one, is
 * read so that nothing is lost: `bean` and the totals win over the parts.
 */

/** The fields of a brew these rules read, whatever they hold. */
export interface BrewBeanFields {
  readonly bean?: unknown;
  readonly grind_weight?: unknown;
  readonly bean_weight_in?: unknown;
  readonly bean_parts?: unknown;
}

export type BrewBeanPart = Readonly<IBrewBeanPart>;

/** The beans that exist, such as a `Set` or `Map` of the stored ones. */
export interface KnownBeans {
  has(uuid: string): boolean;
}

/** What a form or a deletion writes into the brew. */
export interface BrewBeans {
  bean: string;
  grind_weight: number;
  bean_weight_in: number;
  /** Absent for a single bean: the caller removes the field then. */
  bean_parts?: IBrewBeanPart[];
}

/** Grams to the hundredth, so that 17.999999 is 18. */
export function roundGrams(grams: number): number {
  return Math.round(grams * 100) / 100;
}

/** A weight as grams: anything else than a positive finite number is 0. */
function grams(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

/** A weight that was given, also 0; undefined when there is none. */
function givenGrams(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, value)
    : undefined;
}

function uuidOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * `total` split in the proportion of `weights`, to the hundredth; the
 * rounding difference goes to the largest share. Without weights or without
 * a total, the first share takes all, as a version without parts sees it.
 */
function distribute(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((_a, _b) => _a + _b, 0);
  if (total <= 0 || sum <= 0) {
    return weights.map((_weight, _i) => (_i === 0 ? roundGrams(total) : 0));
  }
  const shares = weights.map((_weight) => roundGrams((_weight * total) / sum));
  const largest = shares.indexOf(Math.max(...shares));
  const rest = roundGrams(total) - shares.reduce((_a, _b) => _a + _b, 0);
  shares[largest] = roundGrams(shares[largest] + rest);
  return shares;
}

interface LoosePart {
  bean: string;
  grind_weight: number;
  bean_weight_in: number | undefined;
}

/** One part per bean, in the order of first appearance; grams are added. */
function mergeDuplicates(parts: readonly LoosePart[]): LoosePart[] {
  const merged: LoosePart[] = [];
  const byBean = new Map<string, LoosePart>();
  for (const part of parts) {
    const known = byBean.get(part.bean);
    if (!known) {
      const own = { ...part };
      byBean.set(part.bean, own);
      merged.push(own);
      continue;
    }
    known.grind_weight += part.grind_weight;
    known.bean_weight_in =
      known.bean_weight_in === undefined || part.bean_weight_in === undefined
        ? undefined
        : known.bean_weight_in + part.bean_weight_in;
  }
  return merged;
}

function singlePart(bean: string, grindWeight: number, beanWeightIn: number) {
  const part: IBrewBeanPart = { bean, grind_weight: grindWeight };
  if (beanWeightIn > 0) {
    part.bean_weight_in = beanWeightIn;
  }
  return part;
}

/**
 * The parts of a brew, always at least one and always consistent: the first
 * is `bean`, the weights add up to the totals, no bean comes twice. A single
 * bean is one part with the totals. Parts are left aside when `bean` is not
 * among them (a version without parts chose another bean). A bean that is
 * not in `knownBeans` reads as '' (gone), its grams stay in the total.
 */
export function beanPartsOfBrew(
  brew: BrewBeanFields,
  knownBeans?: KnownBeans,
): BrewBeanPart[] {
  const known = (_uuid: string) =>
    !knownBeans || knownBeans.has(_uuid) ? _uuid : '';
  const main = uuidOf(brew.bean);
  const total = grams(brew.grind_weight);
  const totalIn = grams(brew.bean_weight_in);
  const stored = Array.isArray(brew.bean_parts)
    ? (brew.bean_parts as unknown[]).filter(isStoredObject)
    : [];
  const first = stored.findIndex((_part) => uuidOf(_part.bean) === main);
  if (stored.length < 2 || first < 0) {
    return [singlePart(known(main), total, totalIn)];
  }
  const parts = mergeDuplicates(
    [stored[first], ...stored.filter((_part, _i) => _i !== first)].map(
      (_part) => ({
        bean: known(uuidOf(_part.bean)),
        grind_weight: grams(_part.grind_weight),
        bean_weight_in: givenGrams(_part.bean_weight_in),
      }),
    ),
  );
  if (parts.length < 2) {
    return [singlePart(parts[0].bean, total, totalIn)];
  }
  const grindWeights = distribute(
    total,
    parts.map((_part) => _part.grind_weight),
  );
  const weightsIn = parts.map((_part) => _part.bean_weight_in);
  const beanWeightsIn =
    totalIn <= 0
      ? undefined
      : weightsIn.every((_weight) => _weight !== undefined)
        ? distribute(totalIn, weightsIn)
        : distribute(totalIn, grindWeights);
  return parts.map((_part, _i) =>
    singlePart(_part.bean, grindWeights[_i], beanWeightsIn?.[_i] ?? 0),
  );
}

/**
 * Whether a brew stores parts of more than one bean. Without, `bean` and the
 * totals are all there is, and hot paths read them as before.
 */
export function hasBeanParts(brew: unknown): boolean {
  const parts = isStoredObject(brew) ? brew.bean_parts : undefined;
  return Array.isArray(parts) && parts.length >= 2;
}

/** The beans of a brew in their order, without the ones that are gone. */
export function beanUuidsOfBrew(
  brew: BrewBeanFields,
  knownBeans?: KnownBeans,
): string[] {
  if (!hasBeanParts(brew)) {
    const bean = uuidOf(brew.bean);
    return bean !== '' && (!knownBeans || knownBeans.has(bean)) ? [bean] : [];
  }
  return beanPartsOfBrew(brew, knownBeans)
    .map((_part) => _part.bean)
    .filter((_bean) => _bean !== '');
}

/**
 * The grams a brew took from the package of a bean, by the rule of
 * `usedBeanWeight`; 0 when the bean is not in the brew.
 */
export function doseOfBeanInBrew(
  brew: BrewBeanFields,
  beanUuid: string,
): number {
  const part = beanPartsOfBrew(brew).find((_part) => _part.bean === beanUuid);
  return part && beanUuid !== '' ? doseOfPart(part) : 0;
}

/** The grams a part took from its package, by the rule of `usedBeanWeight`. */
export function doseOfPart(part: BrewBeanPart): number {
  return usedBeanWeight({
    grind_weight: part.grind_weight,
    bean_weight_in: part.bean_weight_in ?? 0,
  });
}

export type BeanPartsProblem =
  | 'single-part'
  | 'first-is-not-bean'
  | 'duplicate-bean'
  | 'grind-weight-sum'
  | 'bean-weight-in-sum'
  | 'mixed-bean-weight-in'
  | 'invalid-weight';

/**
 * What is wrong with the stored parts of a brew, for tests and logs. A brew
 * without parts has no problem, nor has a part without a bean.
 */
export function beanPartsProblems(brew: BrewBeanFields): BeanPartsProblem[] {
  if (!Array.isArray(brew.bean_parts) || brew.bean_parts.length === 0) {
    return [];
  }
  const parts = (brew.bean_parts as unknown[]).map((_part) =>
    isStoredObject(_part) ? _part : {},
  );
  const problems: BeanPartsProblem[] = [];
  const add = (_problem: BeanPartsProblem, _when: boolean) => {
    if (_when) {
      problems.push(_problem);
    }
  };
  const beans = parts.map((_part) => uuidOf(_part.bean));
  const sum = (_key: 'grind_weight' | 'bean_weight_in') =>
    roundGrams(parts.reduce((_s, _part) => _s + grams(_part[_key]), 0));
  const withWeightIn = parts.filter(
    (_part) => givenGrams(_part.bean_weight_in) !== undefined,
  ).length;
  const real = beans.filter((_bean) => _bean !== '');

  add('single-part', parts.length < 2);
  add('first-is-not-bean', beans[0] !== uuidOf(brew.bean));
  add('duplicate-bean', new Set(real).size !== real.length);
  const isWeight = (_value: unknown) =>
    typeof _value === 'number' && Number.isFinite(_value) && _value >= 0;
  add(
    'invalid-weight',
    parts.some(
      (_part) =>
        !isWeight(_part.grind_weight) ||
        (_part.bean_weight_in !== undefined && !isWeight(_part.bean_weight_in)),
    ),
  );
  add(
    'grind-weight-sum',
    sum('grind_weight') !== roundGrams(grams(brew.grind_weight)),
  );
  add('mixed-bean-weight-in', withWeightIn > 0 && withWeightIn < parts.length);
  add(
    'bean-weight-in-sum',
    (withWeightIn > 0 || grams(brew.bean_weight_in) > 0) &&
      sum('bean_weight_in') !== roundGrams(grams(brew.bean_weight_in)),
  );
  return problems;
}

/**
 * What a brew stores for the parts it is saved with: one part per bean, the
 * first real bean first and in `bean`, the totals as the sums, to the
 * hundredth. Parts without a bean and of 0 g stay, so no grams go missing.
 * A part without `bean_weight_in` takes its ground weight when others have
 * one; with a single part left the brew is a single bean again. When no real
 * bean is left, `bean` is '' and the caller decides.
 */
export function normalizeBeanParts(
  parts: readonly {
    readonly bean?: unknown;
    readonly grind_weight?: unknown;
    readonly bean_weight_in?: unknown;
  }[],
): BrewBeans {
  const merged = mergeDuplicates(
    parts.map((_part) => {
      const weightIn = givenGrams(_part.bean_weight_in);
      return {
        bean: uuidOf(_part.bean),
        grind_weight: roundGrams(grams(_part.grind_weight)),
        bean_weight_in:
          weightIn === undefined ? undefined : roundGrams(weightIn),
      };
    }),
  );
  const first = merged.findIndex((_part) => _part.bean !== '');
  const ordered =
    first > 0
      ? [merged[first], ...merged.filter((_part, _i) => _i !== first)]
      : merged;
  const withWeightIn = ordered.some((_part) => (_part.bean_weight_in ?? 0) > 0);
  const stored = ordered.map((_part) =>
    singlePart(
      _part.bean,
      roundGrams(_part.grind_weight),
      withWeightIn ? roundGrams(_part.bean_weight_in ?? _part.grind_weight) : 0,
    ),
  );
  if (withWeightIn) {
    // A part of 0 g before grinding keeps its field: all or none have one.
    for (const part of stored) {
      part.bean_weight_in ??= 0;
    }
  }
  const total = (_key: 'grind_weight' | 'bean_weight_in') =>
    roundGrams(stored.reduce((_sum, _part) => _sum + (_part[_key] ?? 0), 0));
  const brewBeans: BrewBeans = {
    bean: stored[0]?.bean ?? '',
    grind_weight: total('grind_weight'),
    bean_weight_in: total('bean_weight_in'),
  };
  if (stored.length >= 2) {
    brewBeans.bean_parts = stored;
  }
  return brewBeans;
}

/** What a new brew takes over of the beans of a previous brew. */
export interface PreviousBrewBeans {
  /** The first bean that is still open, in the order of the parts; '' when none is. */
  readonly bean: string;
  /**
   * Every bean with the weights that are taken over (0 g for the others);
   * only for several beans that are all still open.
   */
  readonly parts?: IBrewBeanPart[];
}

/**
 * The beans a new brew starts with from a previous brew, for the last used
 * values and for a repeat alike; undefined unless the bean is taken over.
 * When one of several beans is no longer open, the second bean cannot be
 * guessed: the first open bean comes alone and the totals stay with the
 * caller, as for a single bean.
 */
export function beansFromPreviousBrew(
  brew: BrewBeanFields,
  taken: {
    readonly bean_type: boolean;
    readonly grind_weight: boolean;
    readonly bean_weight_in: boolean;
  },
  isOpen: (_uuid: string) => boolean,
): PreviousBrewBeans | undefined {
  if (!taken.bean_type) {
    return undefined;
  }
  const parts = beanPartsOfBrew(brew);
  const open = parts.map((_part) => _part.bean !== '' && isOpen(_part.bean));
  const bean = parts[open.indexOf(true)]?.bean ?? '';
  if (parts.length < 2 || open.includes(false)) {
    return { bean };
  }
  return {
    bean,
    parts: parts.map((_part) =>
      singlePart(
        _part.bean,
        taken.grind_weight ? _part.grind_weight : 0,
        taken.bean_weight_in ? (_part.bean_weight_in ?? 0) : 0,
      ),
    ),
  };
}

/**
 * Whether the beans of a brew let it be repeated as it is: 'gone' when one
 * was deleted, 'archived' when one is archived, else 'open'. An empty place
 * counts as archived: older repeats left one where the bean was archived.
 * `beanOf` gives a bean as it is stored, whose mark can be a text ("no").
 */
export function repeatBeansState(
  brew: BrewBeanFields,
  beanOf: (_uuid: string) => { readonly finished?: unknown } | undefined,
): 'open' | 'archived' | 'gone' {
  const beans = beanPartsOfBrew(brew).map((_part) =>
    _part.bean === '' ? { finished: true } : beanOf(_part.bean),
  );
  if (beans.includes(undefined)) {
    return 'gone';
  }
  return beans.some((_bean) => storedYesNo(_bean?.finished))
    ? 'archived'
    : 'open';
}

/**
 * The archive mark of a brew by its beans: archived (true) only when every
 * bean is, since the rest of an old package is often brewed with a new one;
 * current (false) when one is not. Otherwise the first mark that is neither,
 * from a damaged import. A brew without a bean asks `finishedOf('')`.
 */
export function beansArchiveMark(
  beans: readonly string[],
  finishedOf: (_uuid: string) => unknown,
): unknown {
  const marks = (beans.length > 0 ? beans : ['']).map(finishedOf);
  if (marks.includes(false)) {
    return false;
  }
  const odd = marks.findIndex((_mark) => _mark !== true);
  return odd < 0 ? true : marks[odd];
}

/** How a part is named: its bean, or that the bean is not there. */
export interface BeanPartLabel {
  /** Name of the bean; '' when it is gone or not chosen. */
  readonly name: string;
  /** Only when another part has the same name. */
  readonly roastingDate?: string;
  /** Position from 1, only when name and roasting date do not tell apart. */
  readonly number?: number;
}

/** Names of the parts, told apart when two beans have the same name. */
export function partLabels(
  parts: readonly BrewBeanPart[],
  beanOf: (
    _uuid: string,
  ) => { readonly name: string; readonly roastingDate?: string } | undefined,
): BeanPartLabel[] {
  const beans = parts.map((_part) =>
    _part.bean === '' ? undefined : beanOf(_part.bean),
  );
  const count = (_key: (_i: number) => string, _i: number) =>
    beans.filter((_bean, _j) => _bean && _key(_j) === _key(_i)).length;
  const name = (_i: number) => beans[_i]?.name ?? '';
  const nameAndDate = (_i: number) =>
    `${name(_i)}\u0000${beans[_i]?.roastingDate ?? ''}`;
  return beans.map((_bean, _i) => {
    if (!_bean || count(name, _i) < 2) {
      return { name: name(_i) };
    }
    const label: { name: string; roastingDate?: string; number?: number } = {
      name: _bean.name,
    };
    if (_bean.roastingDate) {
      label.roastingDate = _bean.roastingDate;
    }
    if (count(nameAndDate, _i) > 1) {
      label.number = _i + 1;
    }
    return label;
  });
}
