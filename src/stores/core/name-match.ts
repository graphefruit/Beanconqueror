const SPELLED_OUT: Readonly<Record<string, string>> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
  ß: 'ss',
};

/** A text in lower case and without accents, for a search. */
interface Folded {
  readonly text: string;
  /** For each character of `text`, where the character it came from starts. */
  readonly from: readonly number[];
}

/** Character by character, so a match can be marked in the text as written. */
function fold(text: string, spelledOut: boolean): Folded {
  let folded = '';
  const from: number[] = [];
  let at = 0;
  for (const char of text) {
    const lower = char.toLowerCase();
    const part =
      char < '\u0080'
        ? lower
        : (spelledOut && SPELLED_OUT[lower]) ||
          lower.normalize('NFD').replace(/\p{Diacritic}/gu, '');
    folded += part;
    from.push(...new Array<number>(part.length).fill(at));
    at += char.length;
  }
  return { text: folded, from };
}

/** Without accents; "ä" also as "ae", so "mahlkoenig" finds Mahlkönig. */
function foldings(text: string): Folded[] {
  const plain = fold(text, false);
  const spelled = fold(text, true);
  return spelled.text === plain.text ? [plain] : [plain, spelled];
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
  return /[\s\-(]/.test(folded[at - 1])
    ? MatchQuality.WordStart
    : MatchQuality.Inside;
}

function bestPlace(
  text: string,
  folded: Folded,
  wanted: string,
): MatchPlace | undefined {
  let best: MatchPlace | undefined;
  let at = folded.text.indexOf(wanted);
  while (at >= 0 && best?.quality !== MatchQuality.Start) {
    const quality = qualityAt(folded.text, at);
    if (!best || quality > best.quality) {
      const last = folded.from[at + wanted.length - 1];
      best = {
        quality,
        start: folded.from[at],
        end: last + String.fromCodePoint(text.codePointAt(last)).length,
      };
    }
    at = folded.text.indexOf(wanted, at + 1);
  }
  return best;
}

/**
 * The best place where `text` contains `query`, ignoring case and accents
 * ("mahlkoenig" finds Mahlkönig); undefined without a match and for an empty
 * query.
 */
export function matchPlace(
  text: string,
  query: string,
): MatchPlace | undefined {
  const wanted = fold(query.trim(), false).text;
  if (wanted === '') {
    return undefined;
  }
  let best: MatchPlace | undefined;
  for (const folded of foldings(text)) {
    const place = bestPlace(text, folded, wanted);
    if (place && (!best || place.quality > best.quality)) {
      best = place;
    }
  }
  return best;
}

/**
 * Whether a word of `name` starts with `query`, ignoring case and accents
 * ("mahlkoenig" finds Mahlkönig); an empty query matches every name.
 */
export function nameMatches(name: string, query: string): boolean {
  return (
    fold(query.trim(), false).text === '' ||
    (matchPlace(name, query)?.quality ?? 0) >= MatchQuality.WordStart
  );
}

/** Whether two texts are the same spelling, but for case, accents and spaces around. */
export function sameSpelling(a: string, b: string): boolean {
  return fold(a.trim(), false).text === fold(b.trim(), false).text;
}
