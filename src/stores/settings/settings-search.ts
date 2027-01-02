import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';
import {
  GROUP_LABEL_KEYS,
  SettingCapability,
  SettingEntry,
  settingEntry,
  settingPathKeys,
  SETTINGS_REGISTRY,
  SettingsField,
  SettingsGroup,
} from './settings-registry';
import { SettingsPatch } from './settings-rules';

/** A translation file as ngx-translate loads it. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- imported JSON is assignable to a type literal only
export type Translations = {
  readonly [key: string]: Translation;
};
type Translation = string | readonly string[] | Translations;

export type MatchField =
  'name' | 'search' | 'description' | 'group' | 'enName' | 'enSearch';

export interface SettingHit {
  readonly id: string;
  readonly score: number;
  readonly matchedIn: readonly MatchField[];
  /** The name is shown in English (lang="en"): the translation is missing. */
  readonly usedEnglishFallback: boolean;
}

const WEIGHTS: Readonly<Record<MatchField, number>> = {
  name: 100,
  search: 60,
  description: 30,
  group: 20,
  enName: 15,
  enSearch: 12,
};

/** Share of the weight for a hit inside a word instead of at its start. */
const INSIDE_WORD = 0.75;
/** Share of the weight for a shortened query word. */
const SHORTENED = 0.5;
const SHORTEN_FROM = 4;
const SHORTEST = 3;

/** English texts are searched always, but never with shortened words. */
const ACTIVE_FIELDS: readonly MatchField[] = [
  'name',
  'search',
  'description',
  'group',
];

interface IndexedEntry {
  readonly entry: SettingEntry;
  readonly texts: readonly (readonly [MatchField, string])[];
  readonly usedEnglishFallback: boolean;
}

interface WordMatch {
  readonly score: number;
  readonly field: MatchField;
}

function isTranslations(value: Translation | undefined): value is Translations {
  return typeof value === 'object' && !Array.isArray(value);
}

/** The text of a dotted key, or undefined when it is missing or empty. */
export function translated(
  dict: Translations,
  key: string,
): string | undefined {
  let value: Translation | undefined = dict;
  for (const part of key.split('.')) {
    value = isTranslations(value) ? value[part] : undefined;
  }
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * Text as the search compares it: NFKC (full width becomes half width), lower
 * case, without accents and soft hyphens, ß as ss and katakana as hiragana.
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (kana) =>
      String.fromCharCode(kana.charCodeAt(0) - 0x60),
    )
    .normalize('NFD')
    .replace(/[\p{M}\u00ad]/gu, '')
    .replace(/ß/g, 'ss');
}

const indexes = new WeakMap<
  Translations,
  WeakMap<Translations, readonly IndexedEntry[]>
>();

function buildIndex(
  dict: Translations,
  enDict: Translations,
): readonly IndexedEntry[] {
  return SETTINGS_REGISTRY.map((entry) => {
    const name = translated(dict, entry.labelKey);
    const shown = (key: string | undefined): string | undefined =>
      key === undefined
        ? undefined
        : (translated(dict, key) ?? translated(enDict, key));
    const texts: [MatchField, string | undefined][] = [
      ['name', name ?? translated(enDict, entry.labelKey) ?? entry.labelKey],
      [
        'search',
        entry.searchKey === undefined
          ? undefined
          : translated(dict, entry.searchKey),
      ],
      ['description', shown(entry.descKey)],
      ['group', shown(GROUP_LABEL_KEYS[entry.group])],
      ['enName', translated(enDict, entry.labelKey)],
      [
        'enSearch',
        entry.searchKey === undefined
          ? undefined
          : translated(enDict, entry.searchKey),
      ],
    ];
    return {
      entry,
      texts: texts
        .filter((text): text is [MatchField, string] => text[1] !== undefined)
        .map(([field, text]) => [field, normalizeForSearch(text)] as const),
      usedEnglishFallback: name === undefined,
    };
  });
}

function indexFor(
  dict: Translations,
  enDict: Translations,
): readonly IndexedEntry[] {
  let byEnglish = indexes.get(dict);
  if (byEnglish === undefined) {
    byEnglish = new WeakMap();
    indexes.set(dict, byEnglish);
  }
  let index = byEnglish.get(enDict);
  if (index === undefined) {
    index = buildIndex(dict, enDict);
    byEnglish.set(enDict, index);
  }
  return index;
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

function atWordStart(text: string, at: number): boolean {
  return at === 0 || !LETTER_OR_DIGIT.test(text[at - 1]);
}

/** 1 at the start of a word, INSIDE_WORD inside one, 0 for no hit. */
function hitShare(text: string, word: string, startOnly: boolean): number {
  let share = 0;
  for (
    let at = text.indexOf(word);
    at !== -1;
    at = text.indexOf(word, at + 1)
  ) {
    if (atWordStart(text, at)) {
      return 1;
    }
    share = startOnly ? 0 : INSIDE_WORD;
  }
  return share;
}

function bestMatch(
  item: IndexedEntry,
  word: string,
  shortened: boolean,
): WordMatch | undefined {
  let best: WordMatch | undefined;
  for (const [field, text] of item.texts) {
    if (shortened && !ACTIVE_FIELDS.includes(field)) {
      continue;
    }
    const share = hitShare(text, word, shortened);
    const score = share * WEIGHTS[field] * (shortened ? SHORTENED : 1);
    if (score > 0 && (best === undefined || score > best.score)) {
      best = { score, field };
    }
  }
  return best;
}

/**
 * The matches of one query word. A word of four or more characters that hits
 * nothing is shortened one character at a time (to three at least) and then
 * counts at the start of a word of the active language, at half weight.
 */
function wordMatches(
  index: readonly IndexedEntry[],
  word: string,
): (WordMatch | undefined)[] {
  const direct = index.map((item) => bestMatch(item, word, false));
  const characters = [...word];
  if (direct.some(Boolean) || characters.length < SHORTEN_FROM) {
    return direct;
  }
  for (let length = characters.length - 1; length >= SHORTEST; length--) {
    const prefix = characters.slice(0, length).join('');
    const shortened = index.map((item) => bestMatch(item, prefix, true));
    if (shortened.some(Boolean)) {
      return shortened;
    }
  }
  return direct;
}

/** The entry itself, or the nearest switch that shows it while it is hidden. */
export function shownEntry(
  entry: SettingEntry | undefined,
  settings: DeepReadonly<ISettings>,
): SettingEntry | undefined {
  while (entry?.visible !== undefined && !entry.visible(settings)) {
    entry = entry.parent === undefined ? undefined : settingEntry(entry.parent);
  }
  return entry;
}

/**
 * The settings matching `query`, best first. Every word of the query has to
 * occur; the active language counts more than English (`enDict`). A hidden
 * row is found as the switch that shows it, which is not switched on. A row
 * that needs what the device lacks (`available`) is never found.
 */
export function searchSettings(
  query: string,
  dict: Translations,
  enDict: Translations,
  settings: DeepReadonly<ISettings>,
  available?: ReadonlySet<SettingCapability>,
): SettingHit[] {
  const words = normalizeForSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const index = indexFor(dict, enDict);
  const perWord = words.map((word) => wordMatches(index, word));
  // By registry position, so that equal scores keep the order of the hub.
  const hits: SettingHit[] = [];
  index.forEach((item, order) => {
    const matches = perWord
      .map((wordHits) => wordHits[order])
      .filter((match): match is WordMatch => match !== undefined);
    if (
      matches.length < words.length ||
      (item.entry.requires !== undefined &&
        available?.has(item.entry.requires) === false)
    ) {
      return;
    }
    const target = shownEntry(item.entry, settings);
    if (target === undefined) {
      return;
    }
    const score = matches.reduce((sum, match) => sum + match.score, 0);
    const at = index.findIndex((other) => other.entry === target);
    if ((hits[at]?.score ?? 0) >= score) {
      return;
    }
    hits[at] = {
      id: target.id,
      score,
      matchedIn: [...new Set(matches.map((match) => match.field))],
      usedEnglishFallback: index[at].usedEnglishFallback,
    };
  });
  return hits.filter(Boolean).sort((a, b) => b.score - a.score);
}

/** A hit as the hub lists it. */
export interface HitRow {
  readonly id: string;
  /** In the active language, or in English (`lang` is then "en"). */
  readonly label: string;
  /** Where it is, e.g. "Devices › Scale", in the active language. */
  readonly path: string;
  readonly lang?: 'en';
  /** The search word the hit came from, e.g. "Tara", when not the name. */
  readonly also?: string;
  /** A switch that can be switched in the hit, with its state. */
  readonly toggle?: { readonly field: SettingsField; readonly on: boolean };
}

/** The hits of one group, in the order of the hits. */
export interface HitGroup {
  readonly group: SettingsGroup;
  readonly labelKey: string;
  readonly rows: readonly HitRow[];
}

/** The stored value of a field, nested ones by their dotted path. */
export function fieldValue(
  settings: DeepReadonly<ISettings>,
  field: SettingsField,
): unknown {
  let value: unknown = settings;
  for (const part of field.split('.')) {
    value =
      value !== null && typeof value === 'object'
        ? (value as Readonly<Record<string, unknown>>)[part]
        : undefined;
  }
  return value;
}

/** The patch that stores `value` in a field, nested ones by their dotted path. */
export function fieldPatch(
  field: SettingsField,
  value: unknown,
): SettingsPatch {
  return field
    .split('.')
    .reduceRight<unknown>((inner, part) => ({ [part]: inner }), value);
}

/** The first of the comma-separated search words, e.g. "Tara". */
function firstWord(text: string | undefined): string | undefined {
  return text?.split(',')[0].trim() || undefined;
}

/** A switch the hit switches in place, where storing the value is all it does. */
function inPlaceToggle(
  entry: SettingEntry,
  settings: DeepReadonly<ISettings>,
): Pick<HitRow, 'toggle'> {
  if (
    entry.kind !== 'toggle' ||
    entry.onlyInPlace === true ||
    entry.field === undefined
  ) {
    return {};
  }
  const on = fieldValue(settings, entry.field);
  return typeof on === 'boolean' ? { toggle: { field: entry.field, on } } : {};
}

/**
 * The hits grouped as the hub lists them: groups in the order of their best
 * hit, a switch to switch in place where storing the value is all it does.
 */
export function hitGroups(
  hits: readonly SettingHit[],
  dict: Translations,
  enDict: Translations,
  settings: DeepReadonly<ISettings>,
): HitGroup[] {
  const groups = new Map<SettingsGroup, HitRow[]>();
  for (const hit of hits) {
    const entry = settingEntry(hit.id);
    if (entry === undefined) {
      continue;
    }
    const also =
      hit.matchedIn.includes('name') || entry.searchKey === undefined
        ? undefined
        : firstWord(
            translated(dict, entry.searchKey) ??
              translated(enDict, entry.searchKey),
          );
    const row: HitRow = {
      id: entry.id,
      label:
        translated(hit.usedEnglishFallback ? enDict : dict, entry.labelKey) ??
        entry.labelKey,
      path: settingPathKeys(entry)
        .map((key) => translated(dict, key) ?? translated(enDict, key) ?? key)
        .join(' › '),
      ...(hit.usedEnglishFallback ? { lang: 'en' as const } : {}),
      ...(also === undefined ? {} : { also }),
      ...inPlaceToggle(entry, settings),
    };
    groups.set(entry.group, [...(groups.get(entry.group) ?? []), row]);
  }
  return [...groups].map(([group, rows]) => ({
    group,
    labelKey: GROUP_LABEL_KEYS[group],
    rows,
  }));
}

/** A piece of a shown text, `hit` where a word of the query occurs. */
export interface TextPart {
  readonly text: string;
  readonly hit: boolean;
}

/**
 * Where `word` first occurs in `folded`, and how much of it: a word that does
 * not occur is shortened as the search shortens it (wordMatches) and then
 * only counts at the start of a word.
 */
function firstOccurrence(
  folded: string,
  word: string,
): { readonly at: number; readonly length: number } | undefined {
  const at = folded.indexOf(word);
  if (at !== -1) {
    return { at, length: word.length };
  }
  const characters = [...word];
  if (characters.length < SHORTEN_FROM) {
    return undefined;
  }
  for (let length = characters.length - 1; length >= SHORTEST; length--) {
    const prefix = characters.slice(0, length).join('');
    for (
      let start = folded.indexOf(prefix);
      start !== -1;
      start = folded.indexOf(prefix, start + 1)
    ) {
      if (atWordStart(folded, start)) {
        return { at: start, length: prefix.length };
      }
    }
  }
  return undefined;
}

/**
 * `text` in pieces, the first occurrence of each word of `query` marked,
 * compared as the search compares (normalizeForSearch): "tara" marks "Tära".
 */
export function markHits(text: string, query: string): TextPart[] {
  const words = normalizeForSearch(query).split(/\s+/).filter(Boolean);
  const characters = [...text];
  // Each character folded on its own, so a hit maps back to the characters
  // it came from even where folding changes the length (ß → ss).
  let folded = '';
  const source: number[] = [];
  characters.forEach((character, at) => {
    const part = normalizeForSearch(character);
    folded += part;
    source.push(...Array<number>(part.length).fill(at));
  });
  const marked = new Array<boolean>(characters.length).fill(false);
  for (const word of words) {
    const found = firstOccurrence(folded, word);
    if (found !== undefined) {
      marked.fill(
        true,
        source[found.at],
        source[found.at + found.length - 1] + 1,
      );
    }
  }
  const parts: TextPart[] = [];
  characters.forEach((character, at) => {
    const last = parts.at(-1);
    if (last?.hit === marked[at]) {
      parts[parts.length - 1] = { text: last.text + character, hit: last.hit };
    } else {
      parts.push({ text: character, hit: marked[at] });
    }
  });
  return parts;
}
