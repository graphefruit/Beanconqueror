import type {
  Suggestion,
  SuggestionGroups,
} from '../../components/ui/typeahead/typeahead.component';
import {
  ORIGIN_COUNTRIES,
  ORIGIN_PROCESSING,
  ORIGIN_VARIETIES,
} from '../../data/origin-base-list';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import {
  MatchPlace,
  matchPlace,
  MatchQuality,
  sameSpelling,
} from '../core/name-match';
import { languageTag } from '../core/number-text';

/**
 * Suggestions for the origin fields of beans and green beans: the user's own
 * values first, then the values the app knows. Nothing stored is changed;
 * a known spelling only helps to find an own one.
 */

/** A value of the user's beans and how often they hold it. */
export interface OwnValue {
  readonly value: string;
  readonly count: number;
}

/** A value the app knows, with the other spellings that find it. */
export interface KnownValue {
  readonly value: string;
  readonly aliases: readonly string[];
}

/** Each stored value once, with how often it is stored. */
export function countedValues(values: readonly string[]): OwnValue[] {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].map(([value, count]) => ({ value, count }));
}

/** What the known lists of the origin fields need from the app. */
export interface KnownContext {
  /** The app language ('de', 'zh_TW'). */
  readonly language: string;
  readonly year: number;
  /** Translates a key in the app language. */
  readonly text: (key: string) => string;
}

/** The values the app knows for an origin field; none for the other fields. */
export function knownOriginValues(
  field: keyof IBeanInformation,
  context: KnownContext,
): KnownValue[] {
  switch (field) {
    case 'country':
      return knownCountries(context.language);
    case 'variety':
      return ORIGIN_VARIETIES.map(({ value, aliases = [] }) => ({
        value,
        aliases,
      }));
    case 'processing':
      return ORIGIN_PROCESSING.map(({ key, aliases }) => ({
        value: context.text(key),
        aliases,
      }));
    case 'harvest_time':
      return harvests(context.year);
    default:
      return [];
  }
}

function knownCountries(language: string): KnownValue[] {
  try {
    const names = new Intl.DisplayNames([languageTag(language), 'en'], {
      type: 'region',
    });
    const english = new Intl.DisplayNames(['en'], { type: 'region' });
    return ORIGIN_COUNTRIES.map(({ code, aliases = [] }) => ({
      value: names.of(code),
      aliases: [english.of(code), code, ...aliases],
    }));
  } catch {
    // Without country names in this web view the field suggests the user's own countries only.
    return [];
  }
}

/** This year's harvest and those before, by year and as a season over the turn of the year. */
function harvests(year: number): KnownValue[] {
  const short = (of: number) => String(of % 100).padStart(2, '0');
  return [0, 1, 2]
    .flatMap((back) => {
      const of = year - back;
      return back === 0
        ? [`${of}`, `${of}/${short(of + 1)}`]
        : [`${of}/${short(of + 1)}`, `${of}`];
    })
    .map((value) => ({ value, aliases: [] }));
}

/**
 * The part of the text the user is typing: a list field ("Bourbon, Typica;
 * Gei") is typed after its last comma or semicolon.
 */
function typedPart(
  text: string,
  list: boolean,
): { kept: string; typed: string } {
  const cut = list
    ? Math.max(text.lastIndexOf(','), text.lastIndexOf(';')) + 1
    : 0;
  return { kept: text.slice(0, cut), typed: text.slice(cut) };
}

interface Hit {
  readonly value: string;
  readonly quality: MatchQuality;
  readonly order: number;
  readonly count: number;
  readonly parts: Pick<Suggestion, 'before' | 'match' | 'after' | 'alias'>;
}

/**
 * How `value` matches the typed text, itself or through one of its aliases.
 * Inside a word only from three characters on, as one or two would match
 * almost everything.
 */
function hit(
  value: string,
  aliases: readonly string[],
  typed: string,
): Pick<Hit, 'quality' | 'parts'> | undefined {
  const lowest =
    typed.trim().length >= 3 ? MatchQuality.Inside : MatchQuality.WordStart;
  const good = (place: MatchPlace | undefined) =>
    place && place.quality >= lowest ? place : undefined;
  const own = good(matchPlace(value, typed));
  let alias: { name: string; place: MatchPlace } | undefined;
  for (const name of aliases) {
    const place = good(matchPlace(name, typed));
    if (place && place.quality > (alias?.place.quality ?? 0)) {
      alias = { name, place };
    }
  }
  if (own && own.quality >= (alias?.place.quality ?? 0)) {
    return {
      quality: own.quality,
      parts: {
        before: value.slice(0, own.start),
        match: value.slice(own.start, own.end),
        after: value.slice(own.end),
        alias: '',
      },
    };
  }
  // The value does not show the better match, so the alias that matched is named.
  return (
    alias && {
      quality: alias.place.quality,
      parts: { before: value, match: '', after: '', alias: alias.name },
    }
  );
}

/** The known value an own spelling belongs to, so it is found by the known aliases too. */
function aliasesOf(value: string, known: readonly KnownValue[]): string[] {
  const entry = known.find((candidate) =>
    [candidate.value, ...candidate.aliases].some((spelling) =>
      sameSpelling(spelling, value),
    ),
  );
  return entry
    ? [entry.value, ...entry.aliases].filter(
        (spelling) => !sameSpelling(spelling, value),
      )
    : [];
}

function byQuality(a: Hit, b: Hit): number {
  return b.quality - a.quality || b.count - a.count || a.order - b.order;
}

/**
 * The suggestions for the text of a field, at most `limit` of them: the own
 * values that match, most used first, then the known values that are no own
 * spelling, in the order of their list. Each group gets at least half of the
 * places while the other has more matches than fit. Empty for an empty field.
 * A list field suggests for the part after its last comma or semicolon.
 */
export function originSuggestions(
  own: readonly OwnValue[],
  known: readonly KnownValue[],
  text: string,
  limit: number,
  list = false,
): SuggestionGroups {
  const { kept, typed } = typedPart(text, list);
  if (typed.trim() === '') {
    return { own: [], known: [] };
  }
  const ownHits = own
    .map((entry, order) => {
      const match = hit(entry.value, aliasesOf(entry.value, known), typed);
      return match && { ...match, ...entry, order };
    })
    .filter((entry) => !!entry)
    .sort(byQuality);
  const knownHits = known
    .filter(
      ({ value }) => !own.some((entry) => sameSpelling(entry.value, value)),
    )
    .map((entry, order) => {
      const match = hit(entry.value, entry.aliases, typed);
      return match && { ...match, value: entry.value, count: 0, order };
    })
    .filter((entry) => !!entry)
    .sort(byQuality);
  const ownShown = Math.min(
    ownHits.length,
    Math.max(Math.ceil(limit / 2), limit - knownHits.length),
  );
  const suggestion = (entry: Hit): Suggestion => ({
    value: entry.value,
    text: kept === '' ? entry.value : `${kept} ${entry.value}`,
    count: entry.count,
    ...entry.parts,
  });
  return {
    own: ownHits.slice(0, ownShown).map(suggestion),
    known: knownHits.slice(0, limit - ownShown).map(suggestion),
  };
}
