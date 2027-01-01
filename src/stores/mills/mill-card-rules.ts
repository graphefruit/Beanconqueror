import moment from 'moment';

import { AppText } from '../../interfaces/i18n/appText';
import type { SentencePart } from '../../interfaces/i18n/sentence';
import { IGrindScale, IMill } from '../../interfaces/mill/iMill';
import type { EquipmentUsage } from '../brews/brew-usage-rules';
import { DeepReadonly } from '../core/read-only';
import { field } from '../core/stored-entry-fields';
import { TranslatedText } from '../delete-rules';
import { installedBurr, showsBurrChoice } from './burr-rules';
import { grindScaleOf, hearGrind, parseGrind, shownGrind } from './grind-scale';
import { brewSeconds, lastEnteredGrind, LastGrind } from './last-grind';
import { MILL_MODELS, MillKind, modelPreset } from './mill-models';

type Mill = DeepReadonly<IMill>;

/** What the card of a grinder shows, before it is translated. */
export interface MillCardFacts {
  /** Hand or electric, from the model the grinder was set up from. */
  readonly kind: MillKind | undefined;
  /** Translation key of the kind of scale of the grinder. */
  readonly scaleKey: string;
  /** Name of the installed burrs, only from two active burrs on. */
  readonly installed: string | undefined;
  readonly brews: number;
  /** Unix seconds of the last brew; undefined without brews. */
  readonly lastAt: number | undefined;
  /** The grind size entered last as shown, read in the scale of the grinder. */
  readonly lastGrind: string | undefined;
  /** How a screen reader says a grind size that fits the scale. */
  readonly lastGrindHeard: TranslatedText | undefined;
  /** Speed of the grinder in the brew of that grind size, where it has one. */
  readonly lastSpeed: number | undefined;
}

const SCALE_KEYS: Readonly<Record<IGrindScale['kind'], string>> = {
  number: 'MILL_SCALE_KIND_NUMBER',
  clicks: 'MILL_SCALE_KIND_CLICKS',
  turns: 'MILL_SCALE_KIND_TURNS',
  micron: 'MILL_SCALE_KIND_MICRON',
  text: 'MILL_SCALE_KIND_TEXT',
};

/** Hand or electric; only a known model tells. */
export function millKind(model: string | undefined): MillKind | undefined {
  return MILL_MODELS.find(({ id }) => id === model)?.kind;
}

/** The short name of a kind of scale; clicks with Red Clix by that name. */
export function scaleKindKey(scale: IGrindScale): string {
  return scale.kind === 'clicks' && scale.rc
    ? 'MILL_SCALE_KIND_RED_CLIX'
    : SCALE_KEYS[scale.kind];
}

/**
 * The facts of the card of `mill`. `millBrews` gives the stored brews of the
 * grinder; it is only read where the last brew cannot tell the last grind
 * size. Old grind sizes stay as they are when they do not fit
 * the scale.
 */
export function millCardFacts(
  mill: Mill,
  usage: Pick<EquipmentUsage, 'brews' | 'lastBrew'> | undefined,
  millBrews: () => readonly unknown[],
  language: string,
): MillCardFacts {
  const lastBrew = usage?.lastBrew;
  const config = lastBrew
    ? (field(lastBrew, 'config', null) as { unix_timestamp?: number } | null)
    : undefined;
  return {
    kind: millKind(mill.model),
    scaleKey: scaleKindKey(grindScaleOf(mill)),
    installed: showsBurrChoice(mill) ? installedBurr(mill)?.name : undefined,
    brews: usage?.brews ?? 0,
    lastAt: lastBrew ? (config?.unix_timestamp ?? -1) : undefined,
    ...lastGrindOf(mill, lastGrind(lastBrew, millBrews), language),
  };
}

/**
 * The grind size entered last. The last brew of the usage tells it, unless
 * it has none or an old time in milliseconds made it the last.
 */
function lastGrind(
  lastBrew: Record<string, unknown> | undefined,
  millBrews: () => readonly unknown[],
): LastGrind | undefined {
  if (!lastBrew) {
    return undefined;
  }
  const config = field(lastBrew, 'config', null) as {
    unix_timestamp?: unknown;
  } | null;
  const inSeconds = brewSeconds(lastBrew) === config?.unix_timestamp;
  return (
    (inSeconds ? lastEnteredGrind([lastBrew]) : undefined) ??
    lastEnteredGrind(millBrews())
  );
}

function lastGrindOf(
  mill: Mill,
  last: LastGrind | undefined,
  language: string,
): Pick<MillCardFacts, 'lastGrind' | 'lastGrindHeard' | 'lastSpeed'> {
  const raw = last?.text ?? '';
  const scale = grindScaleOf(mill);
  const value = parseGrind(raw, scale);
  const text = shownGrind(raw, scale, language);
  // An old text is said as it is.
  return {
    lastGrind: text === '' ? undefined : text,
    lastGrindHeard:
      value === undefined ? undefined : hearGrind(value, scale, language),
    lastSpeed: last?.speed,
  };
}

/** A grind size in so many words needs a line of its own. */
export function isLongGrind(grind: string): boolean {
  return grind.length > 9;
}

/** A grind size within a sentence: in the digits of values, or as words where it is long. */
export function grindPart(grind: string): SentencePart {
  return isLongGrind(grind) ? { strong: grind } : { number: grind, unit: '' };
}

const KIND_KEYS: Readonly<Record<MillKind, string>> = {
  hand: 'MILL_KIND_HAND',
  electric: 'MILL_KIND_ELECTRIC',
};

/**
 * What a grinder is: where a merged one went (`mergedName`), else its
 * installed burrs from two active burrs on, else its kind; undefined when
 * none is known, as the kind is never guessed.
 */
export function millLead(
  facts: Pick<MillCardFacts, 'kind' | 'installed'>,
  mergedName: string,
  t: AppText,
): string | undefined {
  if (mergedName) {
    return t('MILL_CARD_MERGED', { name: mergedName });
  }
  if (facts.installed) {
    return t('MILL_CARD_INSTALLED', { name: facts.installed });
  }
  return facts.kind ? t(KIND_KEYS[facts.kind]) : undefined;
}

/**
 * The line below the name in the head of the form: the model, unless the name says it, and
 * what it is.
 */
export function millFormLine(
  { name, model }: Pick<Mill, 'name' | 'model'>,
  t: AppText,
): string[] {
  const preset = modelPreset(model);
  const kind = millKind(model);
  const named = name.trim();
  if (!preset || !kind) {
    return named === '' ? [] : [t('MILL_MODEL_OTHER_GRINDER')];
  }
  return [
    ...(['', preset.name].includes(named) ? [] : [preset.name]),
    t(KIND_KEYS[kind]),
  ];
}

/**
 * The line below the name in the grinder list: what the
 * grinder is and its brews (`count` words them), each part that is known;
 * the last use is a value of the opened card, as for every equipment.
 */
export function millSubline(
  facts: Pick<MillCardFacts, 'kind' | 'installed' | 'brews'>,
  mergedName: string,
  t: AppText,
  count: (brews: number) => string,
): string[] {
  return [
    millLead(facts, mergedName, t),
    facts.brews > 0 ? count(facts.brews) : undefined,
  ].filter((part): part is string => !!part);
}

/**
 * The line below a grinder in "Choose grinder": its kind
 * when known, its kind of scale and its brews (`count` words them).
 */
export function millPickSubline(
  mill: Pick<Mill, 'model' | 'grind_scale'>,
  brews: number,
  t: AppText,
  count: (brews: number) => string,
): string {
  const kind = millKind(mill.model);
  return [
    kind ? t(KIND_KEYS[kind]) : undefined,
    t(scaleKindKey(grindScaleOf(mill))),
    brews > 0 ? count(brews) : undefined,
  ]
    .filter((part): part is string => !!part)
    .join(' · ');
}

/** The drawing of a grinder without a photo: its kind, else a neutral grinder. */
export function millIllustration(kind: MillKind | undefined): string {
  return kind ? `beanconqueror-mill-${kind}` : 'beanconqueror-mill';
}

/**
 * When a grinder was used last: "Today", "Yesterday", else the date of unix
 * seconds `at` in `dateFormat`; undefined without a brew.
 */
export function lastUsedText(
  at: number | undefined,
  dateFormat: string,
  t: (key: string) => string,
  now: moment.Moment,
): string | undefined {
  if (at === undefined || at < 0) {
    return undefined;
  }
  const day = moment.unix(at);
  if (day.isSame(now, 'day')) {
    return t('TODAY');
  }
  return day.isSame(now.clone().subtract(1, 'day'), 'day')
    ? t('YESTERDAY')
    : day.format(dateFormat);
}
