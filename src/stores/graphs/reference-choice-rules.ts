import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import type { BrewListRow, SegmentedRows } from '../brews/brew-list-rules';
import { numberField } from '../core/stored-entry-fields';

/**
 * The choice of a reference curve, as pure functions of store data: the
 * curves of the library and the brews with a curve, newest first, the
 * suggestions for a brew and what the search and the filters leave.
 */

export type ReferenceKind = 'graph' | 'brew';

/** A curve that can be chosen as reference. */
export interface ReferenceOption {
  /** Unique among all: kind and uuid. */
  readonly key: string;
  readonly kind: ReferenceKind;
  readonly uuid: string;
  /** The name of the curve, or the beans of the brew. */
  readonly name: string;
  /** When it was added or brewed, in seconds; 0 when unknown. */
  readonly at: number;
  /** How long the brew took, in seconds; 0 when unknown or a curve. */
  readonly seconds: number;
  /** The preparation method of the brew; empty for a curve. */
  readonly method: string;
  readonly archived: boolean;
  /** The words the search finds it by, in lower case. */
  readonly search: string;
}

/** A brew as option, with what the suggestions compare. */
export interface ReferenceBrew extends ReferenceOption {
  readonly beans: readonly string[];
  readonly methodId: string;
  readonly best: boolean;
  readonly rating: number;
}

/** Why a brew is suggested, as the row says it. */
export type SuggestionReason = 'SAME_BEAN' | 'BEST' | 'SAME_METHOD';

export interface ReferenceSuggestion {
  readonly option: ReferenceBrew;
  readonly reason: SuggestionReason;
}

/** What the filters of the choice set. */
export interface ReferenceFilter {
  /** Only the curves of the library, no brews. */
  readonly onlyCurves: boolean;
  /** Archived curves and brews of archived beans, grinders or methods too. */
  readonly withArchive: boolean;
  readonly oldestFirst: boolean;
}

export const NO_REFERENCE_FILTER: ReferenceFilter = {
  onlyCurves: false,
  withArchive: false,
  oldestFirst: false,
};

/** The brew a curve is chosen for: the suggestions are like it. */
export interface ReferenceFor {
  readonly uuid: string;
  readonly beans: readonly string[];
  readonly methodId: string;
}

export function optionKey(kind: ReferenceKind, uuid: string): string {
  return `${kind}:${uuid}`;
}

/** A reference as a brew stores it. */
export interface StoredReference {
  readonly type: REFERENCE_GRAPH_TYPE;
  readonly uuid: string;
}

/**
 * The key of the option a stored reference names; none for no reference and
 * for a curve imported with a brew, which the choice does not list.
 */
export function referenceKey(
  reference: StoredReference | undefined,
): string | undefined {
  switch (reference?.type) {
    case REFERENCE_GRAPH_TYPE.GRAPH:
      return optionKey('graph', reference.uuid);
    case REFERENCE_GRAPH_TYPE.BREW:
      return optionKey('brew', reference.uuid);
    default:
      return undefined;
  }
}

/** The stored reference of an option key; none for any other key. */
export function referenceOf(key: string): StoredReference {
  const [kind, ...rest] = key.split(':');
  const uuid = rest.join(':');
  if (uuid !== '' && (kind === 'graph' || kind === 'brew')) {
    return {
      type:
        kind === 'graph'
          ? REFERENCE_GRAPH_TYPE.GRAPH
          : REFERENCE_GRAPH_TYPE.BREW,
      uuid,
    };
  }
  return { type: REFERENCE_GRAPH_TYPE.NONE, uuid: '' };
}

interface StoredGraph {
  readonly name: string;
  readonly finished: boolean;
  readonly config: { readonly uuid: string; readonly unix_timestamp: number };
}

export function graphOptions(
  graphs: readonly StoredGraph[],
): ReferenceOption[] {
  return graphs.map((graph) => ({
    key: optionKey('graph', graph.config.uuid),
    kind: 'graph',
    uuid: graph.config.uuid,
    name: graph.name,
    at: graph.config.unix_timestamp || 0,
    seconds: 0,
    method: '',
    archived: !!graph.finished,
    search: (graph.name ?? '').toLowerCase(),
  }));
}

/** The names of beans and methods by uuid; unknown ones are empty. */
export interface ReferenceNames {
  readonly bean: (uuid: string) => string;
  readonly method: (uuid: string) => string;
}

function brewOption(
  row: BrewListRow,
  archived: boolean,
  names: ReferenceNames,
): ReferenceBrew {
  const beans = row.beans ?? (typeof row.bean === 'string' ? [row.bean] : []);
  const methodId =
    typeof row.method_of_preparation === 'string'
      ? row.method_of_preparation
      : '';
  const name = beans
    .map((bean) => names.bean(bean))
    .filter((bean) => bean !== '')
    .join(' + ');
  const method = names.method(methodId);
  return {
    key: optionKey('brew', row.uuid),
    kind: 'brew',
    uuid: row.uuid,
    name,
    at: row.time ?? 0,
    seconds: numberField(row.raw, 'brew_time'),
    method,
    archived,
    search: `${name} ${method} ${row.note}`.toLowerCase(),
    beans,
    methodId,
    best: row.best_brew === true,
    rating: typeof row.rating === 'number' ? row.rating : 0,
  };
}

/** The brews with a curve, current and archived, each once. */
export function brewOptions(
  segments: Pick<SegmentedRows, 'open' | 'archive'>,
  names: ReferenceNames,
): ReferenceBrew[] {
  const seen = new Set<string>();
  const options: ReferenceBrew[] = [];
  const add = (rows: readonly BrewListRow[], archived: boolean) => {
    for (const row of rows) {
      if (row.hasFlow && row.uuid !== '' && !seen.has(row.uuid)) {
        seen.add(row.uuid);
        options.push(brewOption(row, archived, names));
      }
    }
  };
  add(segments.open, false);
  add(segments.archive, true);
  return options;
}

const newestFirst = (a: ReferenceOption, b: ReferenceOption) => b.at - a.at;

/**
 * Up to three current brews like `brew`, each once and never the one saved
 * or the brew itself: the newest of the same bean, the best of the same
 * method (marked best, else rated highest), the newest of the same method.
 */
export function referenceSuggestions(
  brew: ReferenceFor | undefined,
  brews: readonly ReferenceBrew[],
  saved: string | undefined,
): ReferenceSuggestion[] {
  if (!brew) {
    return [];
  }
  const taken = new Set([saved, optionKey('brew', brew.uuid)]);
  const candidates = brews
    .filter((one) => !one.archived && !taken.has(one.key))
    .sort(newestFirst);
  const sameMethod = candidates.filter(
    (one) => brew.methodId !== '' && one.methodId === brew.methodId,
  );
  const best = [...sameMethod].sort(
    (a, b) =>
      Number(b.best) - Number(a.best) || b.rating - a.rating || b.at - a.at,
  );
  const picks: [ReferenceBrew | undefined, SuggestionReason][] = [
    [
      candidates.find((one) =>
        one.beans.some((bean) => brew.beans.includes(bean)),
      ),
      'SAME_BEAN',
    ],
    [best.find((one) => one.best || one.rating > 0), 'BEST'],
    [sameMethod[0], 'SAME_METHOD'],
  ];
  const suggestions: ReferenceSuggestion[] = [];
  for (const [option, reason] of picks) {
    if (option && !suggestions.some((one) => one.option.key === option.key)) {
      suggestions.push({ option, reason });
    }
  }
  return suggestions;
}

/**
 * What "All" lists: by the search and the filters, newest first unless the
 * filter turns it round. Without search and filter the rows already on top
 * (`top`: the saved one and the suggestions) are left out, so the count of
 * the list is the count of these rows, whatever was shown before.
 */
export function shownOptions(
  graphs: readonly ReferenceOption[],
  brews: readonly ReferenceOption[],
  filter: ReferenceFilter,
  query: string,
  top: ReadonlySet<string>,
): ReferenceOption[] {
  const term = query.trim().toLowerCase();
  const narrowed = term !== '' || filter.onlyCurves || filter.withArchive;
  const all = filter.onlyCurves ? graphs : [...graphs, ...brews];
  const shown = all.filter(
    (one) =>
      (filter.withArchive || !one.archived) &&
      (term === '' || one.search.includes(term)) &&
      (narrowed || !top.has(one.key)),
  );
  shown.sort(newestFirst);
  return filter.oldestFirst ? shown.reverse() : shown;
}

/** How many filters are set, for the count on the filter button. */
export function filterCount(filter: ReferenceFilter): number {
  return Number(filter.onlyCurves) + Number(filter.withArchive);
}
