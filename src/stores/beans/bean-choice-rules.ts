import type { IBean } from '../../interfaces/bean/iBean';
import { beanStock, type StockWords } from '../brews/bean-line-rules';
import type { DeepReadonly } from '../core/read-only';
import { asText } from '../core/stored-entry-fields';
import { beanPickRow, type Part } from './bean-card-rules';
import { perSegment, segmentOf, type BeanSegment } from './bean-list-rules';
import type { BeanUsage } from './bean-usage.store';

/**
 * The beans that a brew can be made with, as its chooser offers them: those in stock first, the
 * frozen and the archived ones in groups that are folded until somebody asks for them.
 */

type ChoiceBean = DeepReadonly<IBean>;

/** Which beans are on offer, all of them by uuid. */
export interface BeanOffer {
  readonly chosen: readonly string[];
  /** Such as the other beans of a blend. */
  readonly excluded: readonly string[];
  /** The app keeps frozen beans apart. */
  readonly withFrozen: boolean;
  readonly withArchive: boolean;
}

/** What is chosen is on offer as well, in whatever state it is by now. */
export function offeredBeans<T extends ChoiceBean>(
  beans: readonly T[],
  { chosen, excluded, withFrozen, withArchive }: BeanOffer,
): T[] {
  const isOffered: Record<BeanSegment, boolean> = {
    open: true,
    frozen: withFrozen,
    archive: withArchive,
  };
  return beans.filter(
    (bean) =>
      !excluded.includes(bean.config.uuid) &&
      (isOffered[segmentOf(bean)] || chosen.includes(bean.config.uuid)),
  );
}

/** Why none of the stored `beans` is on offer: the key of the sentence that says it. */
export function noBeanOnOffer(
  beans: readonly ChoiceBean[],
  excluded: readonly string[],
): string {
  if (beans.length === 0) {
    return 'BEAN_LIST_EMPTY';
  }
  return beans.every(({ config }) => excluded.includes(config.uuid))
    ? 'BEAN_CHOICE.ALL_IN_BREW'
    : 'BEAN_CHOICE.NONE_IN_STOCK';
}

export type BeanChoices<T> = Record<BeanSegment, T[]>;

/**
 * The beans by their state, in the order they come in. A chosen one from the archive leads those
 * in stock: so it is seen at once, and the archive can stay folded.
 */
export function beanChoices<T extends ChoiceBean>(
  beans: readonly T[],
  chosen: readonly string[],
): BeanChoices<T> {
  const groups = perSegment((): T[] => []);
  const kept: T[] = [];
  for (const bean of beans) {
    const state = segmentOf(bean);
    const isKept = state === 'archive' && chosen.includes(bean.config.uuid);
    (isKept ? kept : groups[state]).push(bean);
  }
  return { ...groups, open: [...kept, ...groups.open] };
}

/** The folded groups that are open at first: the frozen beans of whoever brews with these. */
export function openFromStart(
  { open, frozen }: Readonly<BeanChoices<ChoiceBean>>,
  chosen: readonly string[],
): BeanSegment[] {
  const isAsked =
    open.length === 0 ||
    frozen.some(({ config }) => chosen.includes(config.uuid));
  return frozen.length > 0 && isAsked ? ['frozen'] : [];
}

export interface ChoiceWords extends StockWords {
  /** A stored day as the lists of beans write it. */
  readonly day: (stored: string) => string;
}

/** A part of the line below the name; `low` says that little is left. */
export interface BeanChoicePart {
  readonly text: string;
  readonly tone?: 'low';
}

/** A bean as a row of its chooser. */
export interface BeanChoiceRow {
  readonly uuid: string;
  readonly name: string;
  readonly photo?: string;
  /** The roast degree from 1 to 5, 0 where nobody has set it. */
  readonly roast: number;
  readonly parts: readonly BeanChoicePart[];
  /** All of it in one piece, for a screen reader. */
  readonly said: string;
}

/** `isApart`: from the archive, but not in its group. */
export function beanChoiceRow(
  bean: ChoiceBean,
  usage: BeanUsage | undefined,
  words: ChoiceWords,
  isApart = false,
): BeanChoiceRow {
  const { t } = words;
  const { roaster, frozen, roasted } = beanPickRow(bean, 0);
  const known: BeanChoicePart[] = [
    ...(isApart ? [{ text: t('ARCHIVED') }] : []),
    ...tinOf(bean, frozen, t),
    ...(bean.finished
      ? roastedOn(roasted, words)
      : stockOf(bean, usage, words)),
    ...(roaster ? [{ text: textOf(roaster, t) }] : []),
  ];
  const parts =
    known.length > 0 ? known : [{ text: t('BEAN_CARD_NO_ROAST_DATE') }];
  const name = asText(bean.name);
  const photo = bean.attachments?.[0];
  return {
    uuid: bean.config.uuid,
    name,
    ...(photo && { photo }),
    roast: bean.roast_range ?? 0,
    parts,
    said: [name, ...parts.map(({ text }) => text)].join(', '),
  };
}

function textOf(part: Part, t: ChoiceWords['t']): string {
  return 'text' in part ? part.text : t(part.key);
}

/** What stands on the tin of a portion, as the portions of a bag have all else in common. */
function tinOf(
  { unfrozenDate }: ChoiceBean,
  frozen: ReturnType<typeof beanPickRow>['frozen'],
  t: ChoiceWords['t'],
): BeanChoicePart[] {
  return [
    ...(frozen && unfrozenDate ? [{ text: t(frozen.key) }] : []),
    ...(frozen?.id ? [{ text: frozen.id }] : []),
  ];
}

function stockOf(
  bean: ChoiceBean,
  usage: BeanUsage | undefined,
  words: ChoiceWords,
): BeanChoicePart[] {
  const { rest, isLow, age } = beanStock(bean, usage, words);
  // "empty" says it all by itself.
  const isEmpty = isLow && rest.text === rest.short;
  return [
    ...(rest
      ? [{ text: rest.text, ...(isEmpty && { tone: 'low' as const }) }]
      : []),
    ...(isLow && !isEmpty
      ? [{ text: words.t('BREW_BEAN_LINE.ALMOST_EMPTY'), tone: 'low' as const }]
      : []),
    ...(age ? [{ text: age }] : []),
  ];
}

/** A bag that is used up gets no older, and which one it was tells the day of its roast. */
function roastedOn(
  roasted: string | undefined,
  { t, day }: ChoiceWords,
): BeanChoicePart[] {
  return roasted
    ? [{ text: t('BEAN_CHOICE.ROASTED', { date: day(roasted) }) }]
    : [];
}
