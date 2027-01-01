import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import {
  BrewFieldSummary,
  brewFieldSummary,
} from '../brews/brew-field-summary-rules';
import { StoredTemplateFields } from '../brews/brew-takeover-rules';
import {
  EquipmentUsage,
  kilograms,
  lastUseOf,
} from '../brews/brew-usage-rules';
import { DeepReadonly } from '../core/read-only';
import {
  field,
  isStoredObject,
  numberField,
  textField,
} from '../core/stored-entry-fields';
import { MachineState, machineState } from './preparation-card-rules';
import { MachinePower, switchesMachinePower } from './preparation-device-rules';
import { machineLink, styleOf } from './preparation-type-rules';

/**
 * What the detail of a method shows, as pure functions of the method and of
 * its brews in their stored form. Nothing is stored.
 */

/** What the brews of a method add up to, as its head shows it. */
export interface PreparationUsageFacts {
  readonly brews: number;
  /** Unix seconds of the last brew, -1 for one without a time; undefined without brews. */
  readonly lastAt: number | undefined;
  readonly beans: number;
  readonly grams: number;
  /** What was drunk, in grams: the beverage, else the water. */
  readonly drunk: number;
  /** Mean of the rated brews, to one decimal; undefined without any. */
  readonly meanRating: number | undefined;
}

/** The usage of the method from `usage` and its stored brews `brews`. */
export function preparationUsageFacts(
  usage: EquipmentUsage | undefined,
  brews: readonly unknown[],
): PreparationUsageFacts {
  const ratings = brews
    .filter(isStoredObject)
    .map((brew) => numberField(brew, 'rating'))
    .filter((value) => value > 0);
  return {
    brews: usage?.brews ?? 0,
    lastAt: lastUseOf(usage),
    beans: usage?.beans.size ?? 0,
    grams: usage?.grindWeight ?? 0,
    drunk: usage?.quantity ?? 0,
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
      numberField(brew, 'rating') < ratingMax * SUCCESS_SHARE - SUCCESS_SLACK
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
  return (preparation.tools ?? [])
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
 * The own fields of the method: how many its form records and which of them
 * a new brew takes over, as its page of fields counts them; undefined for a
 * method that follows the template.
 */
export function ownFieldSummary(
  preparation: DeepReadonly<IPreparation>,
  settings: StoredTemplateFields,
): BrewFieldSummary | undefined {
  if (!preparation.use_custom_parameters) {
    return undefined;
  }
  return brewFieldSummary(
    { ...preparation, style_type: styleOf(preparation) },
    settings,
  );
}

/** A part of what the head says of the use of a method. */
export interface UsagePart {
  readonly kind: 'brews' | 'last' | 'beans' | 'kg' | 'litres' | 'rating';
  /** A count, unix seconds, kilograms, litres or the mean rating. */
  readonly value: number;
}

/**
 * The brews, the last one, beans, kilograms, litres drunk and the mean rating:
 * what is not known is left out, the brews are always named.
 */
export function usageParts(facts: PreparationUsageFacts): UsagePart[] {
  const parts: UsagePart[] = [{ kind: 'brews', value: facts.brews }];
  if (facts.lastAt !== undefined && facts.lastAt >= 0) {
    parts.push({ kind: 'last', value: facts.lastAt });
  }
  if (facts.beans > 0) {
    parts.push({ kind: 'beans', value: facts.beans });
  }
  const kg = kilograms(facts.grams);
  if (kg > 0) {
    parts.push({ kind: 'kg', value: kg });
  }
  // A gram of a beverage counts as a millilitre, as everywhere in the app.
  const litres = kilograms(facts.drunk);
  if (litres > 0) {
    parts.push({ kind: 'litres', value: litres });
  }
  if (facts.meanRating !== undefined) {
    parts.push({ kind: 'rating', value: facts.meanRating });
  }
  return parts;
}

/** What the card of "Last success" shows of its brew. */
export interface SuccessFacts {
  readonly uuid: string;
  /** Unix seconds; undefined for a brew without a time. */
  readonly at: number | undefined;
  /** The bean, of several the first; undefined without one. */
  readonly bean: string | undefined;
  readonly dose: number;
  /** The water, of an espresso the beverage. */
  readonly water: number;
  readonly seconds: number;
  /** As stored; its grinder knows what it is counted in. */
  readonly grind: string;
  /** The uuid of the grinder; '' without one. */
  readonly mill: string;
  readonly rating: number;
}

function firstBean(brew: Record<string, unknown>): string | undefined {
  const bean = field(brew, 'bean', '');
  if (typeof bean === 'string' && bean !== '') {
    return bean;
  }
  const parts = field(brew, 'bean_parts', []);
  const first: unknown = Array.isArray(parts) ? parts[0] : undefined;
  return isStoredObject(first) && typeof first.bean === 'string' && first.bean
    ? first.bean
    : undefined;
}

/** The facts of the stored brew `brew`; `espresso` measures the beverage. */
export function successFacts(
  brew: Record<string, unknown>,
  espresso: boolean,
): SuccessFacts {
  const config = field(brew, 'config', null) as {
    uuid?: string;
    unix_timestamp?: number;
  } | null;
  const at = config?.unix_timestamp;
  return {
    uuid: config?.uuid ?? '',
    at: at !== undefined && at >= 0 ? at : undefined,
    bean: firstBean(brew),
    dose: numberField(brew, 'grind_weight'),
    water: numberField(
      brew,
      espresso ? 'brew_beverage_quantity' : 'brew_quantity',
    ),
    seconds: numberField(brew, 'brew_time'),
    grind: textField(brew, 'grind_size'),
    mill: textField(brew, 'mill'),
    rating: numberField(brew, 'rating'),
  };
}

/** The row of the section "Machine". */
export interface DetailMachine {
  readonly type: PreparationDeviceType;
  readonly bluetooth: boolean;
  /** Only for a machine that can be switched, once its state is known. */
  readonly state: MachineState | undefined;
  /** "Switch on" may come beside it; never for an archived method. */
  readonly switchable: boolean;
  /** "Switch on" beside a machine in standby; never for an archived method. */
  readonly switchOn: boolean;
}

/**
 * The connected machine of `preparation`, with what the app learned of its
 * state (`power`); undefined without one.
 */
export function detailMachine(
  preparation: Pick<
    DeepReadonly<IPreparation>,
    'connectedPreparationDevice' | 'finished'
  >,
  power: MachinePower,
): DetailMachine | undefined {
  const device = preparation.connectedPreparationDevice;
  if (!device?.type || device.type === PreparationDeviceType.NONE) {
    return undefined;
  }
  const hasState = switchesMachinePower(device);
  const state = hasState ? machineState(power) : undefined;
  const switchable = hasState && !preparation.finished;
  return {
    type: device.type,
    bluetooth: device.type === PreparationDeviceType.MOVE2,
    state,
    switchable,
    switchOn: switchable && state === 'standby',
  };
}

/**
 * "Connect machine" for a method without one that can have one: a machine
 * type, or an espresso method as before; not for an archived one.
 */
export function connectsMachine(
  preparation: Pick<
    DeepReadonly<IPreparation>,
    'finished' | 'type' | 'style_type'
  > & {
    readonly connectedPreparationDevice?: {
      readonly type?: PreparationDeviceType;
    };
  },
): boolean {
  const type = preparation.connectedPreparationDevice?.type;
  return (
    !preparation.finished &&
    (!type || type === PreparationDeviceType.NONE) &&
    (machineLink(preparation.type) !== undefined ||
      preparation.style_type === PREPARATION_STYLE_TYPE.ESPRESSO)
  );
}

/**
 * What the detail asks for the state of a machine: the method and the
 * address of its machine. It is asked again when this changes, not for every
 * other change to the method.
 */
export function machineAsked(
  preparation: Pick<
    DeepReadonly<IPreparation>,
    'config' | 'connectedPreparationDevice'
  >,
): string {
  const device = preparation.connectedPreparationDevice;
  return [preparation.config.uuid, device?.type ?? '', device?.url ?? ''].join(
    ' ',
  );
}
