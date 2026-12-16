const SPELLED_OUT: Readonly<Record<string, string>> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
  ß: 'ss',
};

function withoutAccents(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

/** Without accents; "ä" also as "ae", so "mahlkoenig" finds Mahlkönig. */
function foldings(text: string): string[] {
  const lower = text.toLowerCase();
  const spelled = lower.replace(/[äöüß]/g, (char) => SPELLED_OUT[char]);
  return [...new Set([lower, spelled])].map(withoutAccents);
}

function isWordStart(folded: string, at: number): boolean {
  return at === 0 || /[\s\-(]/.test(folded[at - 1]);
}

function startsAWord(name: string, wanted: string): boolean {
  let at = name.indexOf(wanted);
  while (at >= 0) {
    if (isWordStart(name, at)) {
      return true;
    }
    at = name.indexOf(wanted, at + 1);
  }
  return false;
}

/** A text in lower case and without accents, the form texts are compared in. */
export function searchKey(text: string): string {
  return foldings(text.trim())[0];
}

/**
 * Whether a word of `name` starts with `query`, ignoring case and accents
 * ("mahlkoenig" finds Mahlkönig); an empty query matches every name.
 */
export function nameMatches(name: string, query: string): boolean {
  const wanted = searchKey(query);
  return (
    wanted === '' ||
    foldings(name).some((variant) => startsAWord(variant, wanted))
  );
}

/** Whether two texts are the same spelling, but for case, accents and spaces around. */
export function sameSpelling(a: string, b: string): boolean {
  return searchKey(a) === searchKey(b);
}

/** A folding of a text, with where in the text each folded character comes from. */
interface Folding {
  readonly text: string;
  /** Undefined while each character keeps its place. */
  readonly from?: readonly number[];
}

/** A text folded once, to be searched for many queries. */
export interface Matchable {
  readonly text: string;
  readonly foldings: readonly Folding[];
}

/** Character by character, so a match can be marked in the text as written. */
function placedFolding(text: string, spelledOut: boolean): Folding {
  const lower = text.toLowerCase();
  // The lower case of the whole text where it keeps the length, so a final
  // sigma folds as in `foldings`.
  const sameLength = lower.length === text.length;
  let folded = '';
  const from: number[] = [];
  let at = 0;
  for (const char of text) {
    const charLower = sameLength
      ? lower.slice(at, at + char.length)
      : char.toLowerCase();
    const part = withoutAccents(
      (spelledOut && SPELLED_OUT[charLower]) || charLower,
    );
    folded += part;
    from.push(...new Array<number>(part.length).fill(at));
    at += char.length;
  }
  return { text: folded, from };
}

/** `text` folded for `matchPlace`. */
export function matchable(text: string): Matchable {
  if (/^[\x20-\x7e]*$/.test(text)) {
    return { text, foldings: [{ text: text.toLowerCase() }] };
  }
  const plain = placedFolding(text, false);
  const spelled = placedFolding(text, true);
  return {
    text,
    foldings: spelled.text === plain.text ? [plain] : [plain, spelled],
  };
}

/** How well a text matches a search; higher is better. */
export enum MatchQuality {
  /** Inside a word ("ica" in Arabica). */
  Inside = 1,
  /** At the start of a later word ("bour" in Pink Bourbon). */
  WordStart = 2,
  /** At the start of the text. */
  Start = 3,
}

/** Where a text matches a search: `text.slice(start, end)` is the match. */
export interface MatchPlace {
  readonly quality: MatchQuality;
  readonly start: number;
  readonly end: number;
}

function qualityAt(folded: string, at: number): MatchQuality {
  if (at === 0) {
    return MatchQuality.Start;
  }
  return isWordStart(folded, at) ? MatchQuality.WordStart : MatchQuality.Inside;
}

/** Where the character at `at` ends, with the accents written after it. */
function charEnd(text: string, at: number): number {
  let end = at + String.fromCodePoint(text.codePointAt(at)).length;
  while (end < text.length && /\p{M}/u.test(text[end])) {
    end++;
  }
  return end;
}

function bestPlace(
  text: string,
  folding: Folding,
  wanted: string,
): MatchPlace | undefined {
  const place = (at: number) => folding.from?.[at] ?? at;
  let best: MatchPlace | undefined;
  let at = folding.text.indexOf(wanted);
  while (at >= 0 && best?.quality !== MatchQuality.Start) {
    const quality = qualityAt(folding.text, at);
    if (!best || quality > best.quality) {
      best = {
        quality,
        start: place(at),
        end: charEnd(text, place(at + wanted.length - 1)),
      };
    }
    at = folding.text.indexOf(wanted, at + 1);
  }
  return best;
}

/**
 * The best place where a text contains a search, ignoring case and accents
 * ("mahlkoenig" finds Mahlkönig); undefined without a match and for an
 * empty search. `wanted` is the search as `searchKey` gives it.
 */
export function matchPlace(
  text: Matchable,
  wanted: string,
): MatchPlace | undefined {
  if (wanted === '') {
    return undefined;
  }
  let best: MatchPlace | undefined;
  for (const folding of text.foldings) {
    const place = bestPlace(text.text, folding, wanted);
    if (place && (!best || place.quality > best.quality)) {
      best = place;
    }
  }
  return best;
}
