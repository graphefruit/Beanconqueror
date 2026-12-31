import { brewQuantityUnit } from '../../enums/brews/brewQuantityTypes';
import type { IGrindScale } from '../../interfaces/mill/iMill';
import { field, numberField, textField } from '../core/stored-entry-fields';
import {
  clampGrind,
  formatGrind,
  grindAt,
  grindIndex,
  grindSteps,
  parseGrind,
  sameGrind,
  writtenGrind,
} from '../mills/grind-scale';
import type { BrewDraft } from './brew-draft';
import {
  grindChoice,
  otherGrinder,
  type MillSources,
} from './brew-draft-mill-rules';
import type { StoredBrew } from './brew-overview-rules';
import { brewRef, BrewRef, Newest, PrefillIndex } from './brew-prefill-index';
import { GrindChoice, grindsOfBean } from './prefill-rules';

/**
 * The grind size of a brew while it is set: a step finer or coarser, the ones
 * used last, and what each has brought. It is the text a brew stores.
 */

/** Finer or coarser: a smaller number counts as finer, as on every scale. */
export type GrindStep = -1 | 1;

/**
 * What a grinder counts in: its scale, else the last digit that was written,
 * 22 in ones, 14.5 in halves, 2.4 in tenths. Undefined for words, and for turns
 * ("2.4.7") whose numbers no scale explains.
 */
function countedIn(scale: IGrindScale, since: string): IGrindScale | undefined {
  if (scale.kind !== 'text') {
    return scale;
  }
  const number = writtenGrind(since)?.number ?? '';
  const [whole, decimals = '', ...turns] = number.split(/[.,]/);
  return whole === '' || turns.length > 0
    ? undefined
    : {
        kind: 'number',
        step: decimals === '5' ? 0.5 : 10 ** -decimals.length,
        min: 0,
        max: Infinity,
      };
}

/** A number read in a scale it need not fit; NaN for none. */
export function numberIn(grind: string, scale: IGrindScale): number {
  const setting = parseGrind(grind, scale);
  if (setting !== undefined || scale.kind === 'turns') {
    return setting ?? NaN;
  }
  return Number(writtenGrind(grind)?.number.replace(',', '.'));
}

/** The setting after `value`; undefined past the ends of the scale. */
function nextSetting(
  value: number,
  scale: IGrindScale,
  by: GrindStep,
): number | undefined {
  const nearest = clampGrind(value, scale);
  // From between two settings the way leads to the next one, not past it.
  const onTheWay = (nearest - value) * by > 1e-6;
  const index = grindIndex(nearest, scale) + (onTheWay ? 0 : by);
  return index < 0 || index > grindSteps(scale)
    ? undefined
    : grindAt(index, scale);
}

/** A number in the way another was written, "15,5" after "14,5". */
function writtenLike(like: string, number: string): string {
  const { number: before, unit } = writtenGrind(like);
  return (before.includes(',') ? number.replace('.', ',') : number) + unit;
}

/**
 * The grind size one step finer or coarser; undefined where there is none: at
 * the end of the scale and for what cannot be counted. A grinder without a
 * scale counts by `since`, which stood there before the first step, so that
 * 14.5 goes on to 15 and 15.5, and back to 14.5.
 */
export function steppedGrind(
  grind: string,
  scale: IGrindScale,
  by: GrindStep,
  since = grind,
): string | undefined {
  const counted = countedIn(scale, since);
  const value = counted ? numberIn(grind, counted) : NaN;
  const next = Number.isNaN(value)
    ? undefined
    : nextSetting(value, counted, by);
  if (next === undefined) {
    return undefined;
  }
  const number = formatGrind(next, counted);
  return scale.kind === 'text' ? writtenLike(since, number) : number;
}

/** Whether a grind size is a sentence, so that no number of it can lead. */
export function isGrindInWords(grind: string): boolean {
  return grind.trim() !== '' && writtenGrind(grind) === undefined;
}

/**
 * The grind sizes used last with what a brew has chosen, each once, the newest
 * first, without the one that is set: two beside that, three while none is.
 */
export function lastGrinds(
  index: PrefillIndex,
  choice: GrindChoice,
  { grind, scale }: { readonly grind: string; readonly scale: IGrindScale },
): readonly Newest<string>[] {
  const enough = grind.trim() === '' ? 3 : 2;
  const others: Newest<string>[] = [];
  for (const { brew } of grindsOfBean(index, choice)?.brews ?? []) {
    if (others.length === enough) {
      break;
    }
    const value = textField(brew, 'grind_size');
    const named = [grind, ...others.map((other) => other.value)];
    if (!named.some((one) => sameGrind(one, value, scale))) {
      others.push({ value, ...brewRef(brew) });
    }
  }
  return others;
}

/** A grind size that was counted to, and the one that stood there before the first step. */
export interface CountedGrind {
  readonly grind: string;
  readonly since: string;
}

/**
 * The grind size of a brew after a step; undefined where there is none. Where that of another
 * grinder still stands there, a step of it means nothing on this one: both keys lead to the last
 * one that was used here. `counted` is what the step before has given, as long as that stands.
 */
export function steppedInBrew(
  draft: BrewDraft,
  by: GrindStep,
  sources: MillSources & { readonly scale: IGrindScale },
  counted?: CountedGrind,
): CountedGrind | undefined {
  const { values } = draft;
  const { scale, index } = sources;
  if (otherGrinder(draft, sources)) {
    const choice = grindChoice(values, sources);
    const [last] = lastGrinds(index(), choice, { grind: '', scale });
    return last && { grind: last.value, since: last.value };
  }
  const { grind_size } = values;
  const since = counted?.grind === grind_size ? counted.since : grind_size;
  const grind = steppedGrind(grind_size, scale, by, since);
  return grind === undefined ? undefined : { grind, since };
}

/** A brew with its grind size and what came of it. */
export interface GroundBrew extends BrewRef {
  readonly grind: string;
  /** The beverage of an espresso, the water of any other brew; 0 for none. */
  readonly amount: number;
  readonly unit: string;
  readonly seconds: number;
  readonly milliseconds: number;
  /** 0 where it was not rated. */
  readonly rating: number;
  readonly best: boolean;
}

function groundBrew(brew: StoredBrew, espresso: boolean): GroundBrew {
  const amount = espresso ? 'brew_beverage_quantity' : 'brew_quantity';
  return {
    ...brewRef(brew),
    grind: textField(brew, 'grind_size'),
    amount: numberField(brew, amount),
    unit: brewQuantityUnit(textField(brew, `${amount}_type`)),
    seconds: numberField(brew, 'brew_time'),
    milliseconds: numberField(brew, 'brew_time_milliseconds'),
    rating: Math.max(0, numberField(brew, 'rating')),
    best: field(brew, 'best_brew', false) === true,
  };
}

/**
 * Every brew with what a brew has chosen, the newest first, to compare what
 * each grind size has brought.
 */
export function grindHistory(
  index: PrefillIndex,
  choice: GrindChoice,
  espresso: boolean,
): GroundBrew[] {
  return (grindsOfBean(index, choice)?.brews ?? []).map(({ brew }) =>
    groundBrew(brew, espresso),
  );
}
