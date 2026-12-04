import moment from 'moment';

import { IGrindScale, IMill } from '../../interfaces/mill/iMill';
import { EquipmentUsage } from '../brews/brew-usage.store';
import { DeepReadonly } from '../core/read-only';
import { field } from '../core/stored-entry-fields';
import { TranslatedText } from '../delete-rules';
import {
  activeBurrs,
  burrOfBrew,
  burrUses,
  installedBurr,
  scaleOf,
  showsBurrChoice,
} from './burr-rules';
import { formatGrind, hearGrind, parseGrind } from './grind-scale';
import { MILL_MODELS, MillKind, nameMatches } from './mill-models';

/** The grinder page offers a search from this many current grinders on. */
export const SEARCH_FROM_ACTIVE_MILLS = 9;

type Mill = DeepReadonly<IMill>;

/** What the card of a grinder shows, before it is translated. */
export interface MillCardFacts {
  /** Hand or electric, from the model the grinder was set up from. */
  readonly kind: MillKind | undefined;
  /** Translation key of the kind of scale of the installed burrs. */
  readonly scaleKey: string;
  /** Name of the installed burrs, only from two active burrs on. */
  readonly installed: string | undefined;
  readonly brews: number;
  /** Unix seconds of the last brew; undefined without brews. */
  readonly lastAt: number | undefined;
  /** Grind size of the last brew as shown, read in the scale of its burrs. */
  readonly lastGrind: string | undefined;
  /** How a screen reader says a grind size that fits the scale. */
  readonly lastGrindHeard: TranslatedText | undefined;
}

const SCALE_KEYS: Readonly<Record<IGrindScale['kind'], string>> = {
  number: 'MILL_SCALE_KIND_NUMBER',
  clicks: 'MILL_SCALE_KIND_CLICKS',
  turns: 'MILL_SCALE_KIND_TURNS',
  micron: 'MILL_SCALE_KIND_MICRON',
  text: 'MILL_SCALE_KIND_TEXT',
};

/** The short name of a kind of scale; clicks with Red Clix by that name. */
export function scaleKindKey(scale: IGrindScale): string {
  return scale.kind === 'clicks' && scale.rc
    ? 'MILL_SCALE_KIND_RED_CLIX'
    : SCALE_KEYS[scale.kind];
}

/**
 * The facts of the card of `mill`. `millBrews` gives the stored brews of the
 * grinder; it is only read for a grinder with two active burrs, whose
 * installed burrs depend on the brews. Old grind sizes stay as they are when
 * they do not fit the scale.
 */
export function millCardFacts(
  mill: Mill,
  usage: Pick<EquipmentUsage, 'brews' | 'lastBrew'> | undefined,
  millBrews: () => readonly unknown[],
  language: string,
): MillCardFacts {
  const installed = showsBurrChoice(mill)
    ? installedBurr(mill, burrUses(millBrews(), mill))
    : activeBurrs(mill)[0];
  const lastBrew = usage?.lastBrew;
  const config = lastBrew
    ? (field(lastBrew, 'config', null) as { unix_timestamp?: number } | null)
    : undefined;
  return {
    kind: MILL_MODELS.find((model) => model.id === mill.model)?.kind,
    scaleKey: scaleKindKey(scaleOf(mill, installed?.config.uuid)),
    installed: showsBurrChoice(mill) ? installed?.name : undefined,
    brews: usage?.brews ?? 0,
    lastAt: lastBrew ? (config?.unix_timestamp ?? -1) : undefined,
    ...lastGrindOf(mill, lastBrew, language),
  };
}

function lastGrindOf(
  mill: Mill,
  lastBrew: Record<string, unknown> | undefined,
  language: string,
): Pick<MillCardFacts, 'lastGrind' | 'lastGrindHeard'> {
  const raw = lastBrew ? field(lastBrew, 'grind_size', '') : '';
  const burr = burrOfBrew(mill, {
    mill_burr: lastBrew ? field(lastBrew, 'mill_burr', '') : '',
  });
  const scale = scaleOf(mill, burr?.config.uuid);
  const value = parseGrind(raw, scale);
  if (value !== undefined) {
    return {
      lastGrind: formatGrind(value, scale, language),
      lastGrindHeard: hearGrind(value, scale, language),
    };
  }
  const text =
    typeof raw === 'string' || typeof raw === 'number'
      ? String(raw).trim()
      : '';
  // An old text is said as it is.
  return {
    lastGrind: text === '' ? undefined : text,
    lastGrindHeard: undefined,
  };
}

/**
 * When a grinder was used last: "Today", "Yesterday", else the date of unix
 * seconds `at` in `dateFormat`; undefined without a brew.
 */
export function lastUsedText(
  at: number | undefined,
  dateFormat: string,
  t: (key: string) => string,
  now: moment.Moment = moment(),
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

/** The grinders whose name has a word starting with `query`. */
export function millMatches<M extends Pick<Mill, 'name'>>(
  mills: readonly M[],
  query: string,
): readonly M[] {
  return query.trim() === ''
    ? mills
    : mills.filter((mill) => nameMatches(mill.name ?? '', query));
}

/** `prefix_ONE` or `prefix_OTHER` with the count, for texts with a number. */
export function countKey(prefix: string, count: number): TranslatedText {
  return {
    key: `${prefix}_${count === 1 ? 'ONE' : 'OTHER'}`,
    params: { count },
  };
}
