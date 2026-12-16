/** A value offered while typing, split around the part that matched. */
export interface ISuggestion {
  readonly value: string;
  /** The text of the field once this value is picked. */
  readonly text: string;
  readonly before: string;
  readonly match: string;
  readonly after: string;
  /** The other spelling that matched, when the value does not show the match; '' otherwise. */
  readonly alias: string;
  /** How often the user's own entries hold the value; 0 for a value the app knows. */
  readonly count: number;
}

/** The user's own values first, then the values the app knows. */
export interface ISuggestionGroups {
  readonly own: readonly ISuggestion[];
  readonly known: readonly ISuggestion[];
}

/** The suggestions for the text of a field, at most `limit` of them. */
export type Suggest = (text: string, limit: number) => ISuggestionGroups;
