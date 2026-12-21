/**
 * The suggestions of the brew search (V5 T3): values of beans, methods and
 * grinders the typed text names, each a filter to set. Pure functions of the
 * rows of the brew list.
 */

/** The fields of a brew whose values the search suggests as a filter. */
export type SearchFacet = 'bean' | 'method_of_preparation' | 'mill';

export const SEARCH_FACETS: readonly SearchFacet[] = [
  'bean',
  'method_of_preparation',
  'mill',
];

/** The names of the beans, methods and grinders by uuid. */
export type SearchNames = Readonly<
  Record<SearchFacet, ReadonlyMap<string, string>>
>;

/** A value with brews; one spelling of several entries is one candidate. */
export interface SearchCandidate {
  readonly facet: SearchFacet;
  /** The spelling of the entry with the most brews. */
  readonly label: string;
  readonly uuids: readonly string[];
  readonly count: number;
  /** The time of its newest brew. */
  readonly last: number;
}

export interface SearchSuggestion extends SearchCandidate {
  /** Where the typed text stands in the label. */
  readonly match: { readonly start: number; readonly end: number };
}

/** What a candidate needs of a row of the brew list. */
export interface SearchRow {
  readonly at: unknown;
  readonly bean: unknown;
  /** The beans of a brew of several. */
  readonly beans?: readonly string[];
  readonly method_of_preparation: unknown;
  readonly mill: unknown;
}

/** How many letters find a value inside a word, not only at its start. */
const INSIDE_FROM = 3;

/**
 * Printable ASCII has no accents and no letter whose lower case depends on
 * its neighbours (as the Greek sigma): it folds as a whole, without the slow
 * look at each character.
 */
const PLAIN = /^[ -~]*$/;

/**
 * Lower case without accents, one piece per character of `text`, so a match
 * in the folded text has its place in the text: "José" finds "jose".
 */
function folded(text: string): string[] {
  return PLAIN.test(text)
    ? [...text.toLocaleLowerCase()]
    : [...text].map((char) =>
        char.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(),
      );
}

function foldedText(text: string): string {
  return PLAIN.test(text) ? text.toLocaleLowerCase() : folded(text).join('');
}

interface Use {
  readonly facet: SearchFacet;
  readonly uuid: string;
  count: number;
  last: number;
}

function recordUse(
  map: Map<unknown, Use>,
  order: Use[],
  facet: SearchFacet,
  uuid: unknown,
  at: number,
): void {
  let use = map.get(uuid);
  if (!use) {
    use = { facet, uuid: uuid as string, count: 1, last: at };
    map.set(uuid, use);
    order.push(use);
  } else {
    use.count++;
    use.last = Math.max(use.last, at);
  }
}

/**
 * The values of the brews by facet and spelling, with their brews and the
 * time of the newest. Different entries of one spelling ("Kiambu AA",
 * "kiambu aa") are one candidate named as the one with most brews. Values
 * without a brew are none.
 */
export function searchCandidates(
  rows: readonly SearchRow[],
  names: SearchNames,
): SearchCandidate[] {
  // Counted by value first and checked against the names once per value: a
  // key built per brew made this the slowest step of the first keystroke.
  const order: Use[] = [];
  const beanSeen = new Map<unknown, Use>();
  const methodSeen = new Map<unknown, Use>();
  const millSeen = new Map<unknown, Use>();
  for (const row of rows) {
    const at = typeof row.at === 'number' ? row.at : 0;
    // Without an array per brew for its one bean.
    if (row.beans) {
      for (const bean of row.beans) {
        recordUse(beanSeen, order, 'bean', bean, at);
      }
    } else {
      recordUse(beanSeen, order, 'bean', row.bean, at);
    }
    recordUse(
      methodSeen,
      order,
      'method_of_preparation',
      row.method_of_preparation,
      at,
    );
    recordUse(millSeen, order, 'mill', row.mill, at);
  }
  const bySpelling = new Map<string, Use[]>();
  for (const use of order) {
    if (typeof use.uuid !== 'string') {
      continue;
    }
    const label = names[use.facet].get(use.uuid);
    if (label === undefined) {
      continue;
    }
    const spelling = `${use.facet}\u0000${foldedText(label.trim())}`;
    const group = bySpelling.get(spelling);
    if (group) {
      group.push(use);
    } else {
      bySpelling.set(spelling, [use]);
    }
  }
  return [...bySpelling.values()].map((same) => {
    const [most] = [...same].sort((a, b) => b.count - a.count);
    return {
      facet: most.facet,
      label: (names[most.facet].get(most.uuid) ?? '').trim(),
      uuids: same.map((use) => use.uuid).sort(),
      count: same.reduce((sum, use) => sum + use.count, 0),
      last: Math.max(...same.map((use) => use.last)),
    };
  });
}

/**
 * Where `query` (folded) stands in `label`: at the start of a word first,
 * inside a word only from three letters on; undefined when nowhere.
 */
function matchOf(
  label: string,
  query: string,
): { start: number; end: number; inside: boolean } | undefined {
  const pieces = folded(label);
  const text = pieces.join('');
  // The place in the label of each place in the folded text.
  const at = [
    ...pieces.flatMap((piece, index) =>
      Array<number>(piece.length).fill(index),
    ),
    pieces.length,
  ];
  let found = -1;
  let inside = true;
  for (
    let index = text.indexOf(query);
    index >= 0;
    index = text.indexOf(query, index + 1)
  ) {
    if (index === 0 || /[\s\-/(.,]/.test(text[index - 1])) {
      found = index;
      inside = false;
      break;
    }
    if (found < 0) {
      found = index;
    }
  }
  if (found < 0 || (inside && query.length < INSIDE_FROM)) {
    return undefined;
  }
  return { start: at[found], end: at[found + query.length], inside };
}

/**
 * The best `max` candidates for `query` (V5 T3): those that start a word
 * with it before those that only hold it, then the most brews, then the
 * newest brew.
 */
export function searchSuggestions(
  candidates: readonly SearchCandidate[],
  query: string,
  max = 3,
): SearchSuggestion[] {
  const typed = foldedText(query.trim());
  if (typed === '') {
    return [];
  }
  const found: (SearchSuggestion & { inside: boolean })[] = [];
  for (const candidate of candidates) {
    const match = matchOf(candidate.label, typed);
    if (match) {
      found.push({
        ...candidate,
        match: { start: match.start, end: match.end },
        inside: match.inside,
      });
    }
  }
  return found
    .sort(
      (a, b) =>
        Number(a.inside) - Number(b.inside) ||
        b.count - a.count ||
        b.last - a.last ||
        a.label.localeCompare(b.label),
    )
    .slice(0, max)
    .map(({ facet, label, uuids, count, last, match }) => ({
      facet,
      label,
      uuids,
      count,
      last,
      match,
    }));
}
