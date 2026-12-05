import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { EquipmentUsage, lastUseOf } from '../brews/brew-usage.store';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { FORM_FIELDS } from './preparation-form-rules';

/**
 * What the detail of a method shows, as pure functions of the method and of
 * its brews in their stored form. Nothing is stored.
 */

/** The line "412 brews · last today · 23 beans · 6.2 kg · mean ★ 4.2". */
export interface PreparationUsageFacts {
  readonly brews: number;
  /** Unix seconds of the last brew, -1 for one without a time; undefined without brews. */
  readonly lastAt: number | undefined;
  readonly beans: number;
  readonly grams: number;
  /** Mean of the rated brews, to one decimal; undefined without any. */
  readonly meanRating: number | undefined;
}

function rating(brew: Record<string, unknown>): number {
  const value = field(brew, 'rating', 0);
  return typeof value === 'number' ? value : 0;
}

/** The usage of the method from `usage` and its stored brews `brews`. */
export function preparationUsageFacts(
  usage: EquipmentUsage | undefined,
  brews: readonly unknown[],
): PreparationUsageFacts {
  const ratings = brews
    .filter(isStoredObject)
    .map(rating)
    .filter((value) => value > 0);
  return {
    brews: usage?.brews ?? 0,
    lastAt: lastUseOf(usage),
    beans: usage?.beans.size ?? 0,
    grams: usage?.grindWeight ?? 0,
    meanRating:
      ratings.length === 0
        ? undefined
        : Math.round(
            (ratings.reduce((sum, value) => sum + value, 0) / ratings.length) *
              10,
          ) / 10,
  };
}

/** A brew counts as a success from four of five stars on. */
const SUCCESS_SHARE = 0.8;
// 7 × 0.8 is 5.6000000000000005 in floating point; 5.6 of 7 still counts.
const SUCCESS_SLACK = 1e-9;

/**
 * "Last success": the newest of the stored brews rated at least 4/5 of
 * `ratingMax`, the highest rating of the settings; undefined without one.
 */
export function lastSuccess(
  brews: readonly unknown[],
  ratingMax: number,
): Record<string, unknown> | undefined {
  let best: Record<string, unknown> | undefined;
  let bestAt = -Infinity;
  for (const brew of brews) {
    if (
      !isStoredObject(brew) ||
      rating(brew) < ratingMax * SUCCESS_SHARE - SUCCESS_SLACK
    ) {
      continue;
    }
    const at =
      (field(brew, 'config', null) as { unix_timestamp?: number } | null)
        ?.unix_timestamp ?? 0;
    if (at > bestAt) {
      best = brew;
      bestAt = at;
    }
  }
  return best;
}

/** A row of the section "Accessories". */
export interface DetailTool {
  readonly uuid: string;
  readonly name: string;
  readonly brews: number;
}

/** The current tools in stored order, each with its brews from `toolUses`. */
export function detailTools(
  preparation: Pick<DeepReadonly<IPreparation>, 'tools'>,
  uses: ReadonlyMap<string, number>,
): DetailTool[] {
  return preparation.tools
    .filter((tool) => !tool.archived)
    .map((tool) => ({
      uuid: tool.config.uuid,
      name: tool.name,
      brews: uses.get(tool.config.uuid) ?? 0,
    }));
}

/** The section "Note" shows only with text; there is no empty row. */
export function showsNote(preparation: { readonly note: string }): boolean {
  return (preparation.note ?? '').trim() !== '';
}

/**
 * The number of fields the form of the method records ("Fields · 12"), or
 * undefined for a method that follows the template.
 */
export function ownFieldCount(
  preparation: Pick<
    DeepReadonly<IPreparation>,
    'use_custom_parameters' | 'manage_parameters'
  >,
): number | undefined {
  if (!preparation.use_custom_parameters) {
    return undefined;
  }
  const manage = preparation.manage_parameters as Readonly<
    Record<string, boolean>
  >;
  return FORM_FIELDS.filter((key) => manage[key] === true).length;
}
