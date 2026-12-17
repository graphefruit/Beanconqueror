import {
  ORIGIN_COUNTRIES,
  ORIGIN_PROCESSING,
  ORIGIN_VARIETIES,
} from '../../data/origin-base-list';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import {
  ISuggestion,
  ISuggestionGroups,
} from '../../interfaces/suggestion/iSuggestion';
import { countValues } from '../core/count-values';
import {
  Matchable,
  matchable,
  MatchPlace,
  matchPlace,
  MatchQuality,
  searchKey,
} from '../core/name-match';
import { languageTag } from '../core/number-text';
import { beanVarietyValues, lastVarietyPart } from './bean-form-rules';

/**
 * Suggestions for the origin fields of beans and green beans: the user's own
 * values first, then the values the app knows. Nothing stored is changed;
 * a known spelling only helps to find an own one.
 */

/** A value of the user's beans and green beans, and in how many of them it is. */
export interface OwnValue {
  readonly value: string;
  readonly count: number;
}

/** A value the app knows, with the other spellings that find it. */
export interface KnownValue {
  readonly value: string;
  readonly aliases: readonly string[];
}

/**
 * The values of an origin field across `entries`, the beans and the green
 * beans together, each with the number of entries that hold it; blanks are
 * left out.
 */
export function ownOriginValues(
  entries: readonly Parameters<typeof beanVarietyValues>[0][],
  field: keyof IBeanInformation,
): OwnValue[] {
  const { counts } = countValues(entries, (entry) =>
    beanVarietyValues(entry, field),
  );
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
): readonly KnownValue[] {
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

const countriesByLanguage = new Map<string, readonly KnownValue[]>();

function knownCountries(language: string): readonly KnownValue[] {
  const cached = countriesByLanguage.get(language);
  if (cached) {
    return cached;
  }
  try {
    const names = new Intl.DisplayNames([languageTag(language), 'en'], {
      type: 'region',
    });
    const english = new Intl.DisplayNames(['en'], { type: 'region' });
    const countries = ORIGIN_COUNTRIES.map(({ code, aliases = [] }) => ({
      value: names.of(code),
      aliases: [english.of(code), code, ...aliases],
    }));
    countriesByLanguage.set(language, countries);
    return countries;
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

interface Pooled {
  readonly value: string;
  readonly count: number;
  readonly order: number;
  /** The value first, then the spellings that also find it. */
  readonly spellings: readonly Matchable[];
}

/** The values of a field prepared once, to be searched on every key. */
export interface OriginPool {
  readonly own: readonly Pooled[];
  readonly known: readonly Pooled[];
}

/**
 * Prepares the own and the known values of a field for `originSuggestions`.
 * An own spelling of a known value is found by the known spellings too; a
 * known value that is an own spelling is left out.
 */
export function originPool(
  own: readonly OwnValue[],
  known: readonly KnownValue[],
): OriginPool {
  const knownByKey = new Map<string, KnownValue>();
  for (const entry of known) {
    for (const spelling of [entry.value, ...entry.aliases]) {
      const key = searchKey(spelling);
      if (!knownByKey.has(key)) {
        knownByKey.set(key, entry);
      }
    }
  }
  const ownKeys = new Set<string>();
  const pooledOwn = own.map(({ value, count }, order) => {
    const key = searchKey(value);
    ownKeys.add(key);
    const entry = knownByKey.get(key);
    const others = entry
      ? [entry.value, ...entry.aliases].filter(
          (spelling) => searchKey(spelling) !== key,
        )
      : [];
    return {
      value,
      count,
      order,
      spellings: [value, ...others].map(matchable),
    };
  });
  const pooledKnown = known
    .filter(({ value }) => !ownKeys.has(searchKey(value)))
    .map(({ value, aliases }, order) => ({
      value,
      count: 0,
      order,
      spellings: [value, ...aliases].map(matchable),
    }));
  return { own: pooledOwn, known: pooledKnown };
}

interface Hit {
  readonly entry: Pooled;
  readonly quality: MatchQuality;
  readonly parts: Pick<ISuggestion, 'before' | 'match' | 'after' | 'alias'>;
}

/**
 * How a value matches the search, itself or through another spelling.
 * Inside a word only from three characters on, as one or two would match
 * almost everything.
 */
function hit(entry: Pooled, wanted: string): Hit | undefined {
  const lowest =
    wanted.length >= 3 ? MatchQuality.Inside : MatchQuality.WordStart;
  const good = (place: MatchPlace | undefined) =>
    place && place.quality >= lowest ? place : undefined;
  const [value, ...others] = entry.spellings;
  const own = good(matchPlace(value, wanted));
  let alias: { name: string; place: MatchPlace } | undefined;
  for (const other of others) {
    const place = good(matchPlace(other, wanted));
    if (place && place.quality > (alias?.place.quality ?? 0)) {
      alias = { name: other.text, place };
    }
  }
  if (own && own.quality >= (alias?.place.quality ?? 0)) {
    return {
      entry,
      quality: own.quality,
      parts: {
        before: entry.value.slice(0, own.start),
        match: entry.value.slice(own.start, own.end),
        after: entry.value.slice(own.end),
        alias: '',
      },
    };
  }
  // The value does not show the better match, so the spelling that matched is named.
  return (
    alias && {
      entry,
      quality: alias.place.quality,
      parts: { before: entry.value, match: '', after: '', alias: alias.name },
    }
  );
}

function hits(pooled: readonly Pooled[], wanted: string): Hit[] {
  return pooled
    .map((entry) => hit(entry, wanted))
    .filter((found) => !!found)
    .sort(
      (a, b) =>
        b.quality - a.quality ||
        b.entry.count - a.entry.count ||
        a.entry.order - b.entry.order,
    );
}

/**
 * The suggestions for the text of a field, at most `limit` of them: the own
 * values that match, most used first, then the known values, in the order of
 * their list. Each group gets at least half of the places while the other
 * has more matches than fit. Empty for an empty field. A field holding
 * several values suggests for the last one.
 */
export function originSuggestions(
  pool: OriginPool,
  text: string,
  limit: number,
  list = false,
): ISuggestionGroups {
  const { kept, last } = list
    ? lastVarietyPart(text)
    : { kept: '', last: text };
  const wanted = searchKey(last);
  if (wanted === '') {
    return { own: [], known: [] };
  }
  const own = hits(pool.own, wanted);
  const known = hits(pool.known, wanted);
  const ownShown = Math.min(
    own.length,
    Math.max(Math.ceil(limit / 2), limit - known.length),
  );
  const suggestion = ({ entry, parts }: Hit): ISuggestion => ({
    value: entry.value,
    text: kept === '' ? entry.value : `${kept.trimEnd()} ${entry.value}`,
    count: entry.count,
    ...parts,
  });
  return {
    own: own.slice(0, ownShown).map(suggestion),
    known: known.slice(0, limit - ownShown).map(suggestion),
  };
}
