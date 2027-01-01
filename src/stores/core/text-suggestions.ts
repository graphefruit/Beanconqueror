import type { ISuggestionGroups } from '../../interfaces/suggestion/iSuggestion';

/** The values of `pool` that contain `query`, ignoring case, in their order. */
export function matchSuggestions(
  pool: readonly string[],
  query: string,
  limit: number,
): string[] {
  const needle = query.toLowerCase();
  const hits: string[] = [];
  if (needle === '') {
    return hits;
  }
  for (const value of pool) {
    if (value.toLowerCase().includes(needle)) {
      hits.push(value);
      if (hits.length === limit) {
        break;
      }
    }
  }
  return hits;
}

/** A suggestion split around the first place it contains the query. */
export interface SuggestionParts {
  before: string;
  match: string;
  after: string;
}

export function splitAtMatch(
  suggestion: string,
  query: string,
): SuggestionParts {
  const lower = suggestion.toLowerCase();
  const needle = query.toLowerCase();
  // Lower case can change the length of a text (e.g. "İ"); its positions would not fit.
  const start =
    needle !== '' && lower.length === suggestion.length
      ? lower.indexOf(needle)
      : -1;
  if (start < 0) {
    return { before: suggestion, match: '', after: '' };
  }
  const end = start + needle.length;
  return {
    before: suggestion.slice(0, start),
    match: suggestion.slice(start, end),
    after: suggestion.slice(end),
  };
}

/**
 * What a field suggests of the texts that somebody has typed there before, in their order: for an
 * empty field the first of them, else those that hold what is typed. A space typed first is
 * dropped; one after the text narrows them to those with a following word.
 */
export function suggestedTexts(
  texts: readonly string[],
  typed: string,
  limit: number,
): ISuggestionGroups {
  const wanted = typed.trimStart();
  const found =
    wanted === ''
      ? texts.slice(0, limit)
      : matchSuggestions(texts, wanted, limit);
  const own = found.map((text) => ({
    value: text,
    text,
    ...splitAtMatch(text, wanted),
    alias: '',
    count: 0,
  }));
  return { own, known: [] };
}
