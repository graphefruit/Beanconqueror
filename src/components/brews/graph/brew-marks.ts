import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { BrewByWeightWebhookConfig } from '../../../interfaces/settings/iSettings';
import { numberText } from '../../../stores/core/number-text';
import type { Extent } from './axis-scale';
import type { ChartAnnotation } from './brew-chart-port';
import type { AxisId } from './series-def';

/** What the graph of a brew marks. */
export type MarkedBrew = Pick<
  IBrew,
  | 'coffee_blooming_time'
  | 'coffee_blooming_time_milliseconds'
  | 'coffee_first_drip_time'
  | 'coffee_first_drip_time_milliseconds'
> & {
  readonly preparationDeviceBrew:
    | { readonly type: PreparationDeviceType; readonly params: unknown }
    | undefined;
};

type Texts = (key: string, params?: Record<string, string>) => string;

export interface MarkOptions {
  /**
   * Whether the machine can stop the running brew: the brew form knows, a
   * saved brew kept the stop weight of the machine it was made with.
   */
  machineConnected?: boolean;
  /** The stop weight of the running barista program, 0 if it stops at none. */
  programTarget?: number;
  /** The weight the brew-by-weight webhook fires at (webhookStopWeight). */
  webhookTarget?: number;
  /** The first drip can be changed by a tap on its mark (the brew form). */
  firstDripTappable?: boolean;
}

function seconds(sec: number, milliseconds: number): number {
  return (sec || 0) + (milliseconds || 0) / 1000;
}

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && value > 0 ? value : undefined;
}

/**
 * The stop weight a machine kept: Sanremo YOU unless it only listens, Move 2,
 * the Xenia stop at weight once a script started the shot (a script of its
 * own at weight need not stop it).
 */
function machineStopWeight(
  device: MarkedBrew['preparationDeviceBrew'],
): number | undefined {
  const params = (device?.params ?? {}) as {
    stopAtWeight?: unknown;
    selectedMode?: unknown;
    scriptStartId?: unknown;
    scriptAtWeightReachedId?: unknown;
    scriptAtWeightReachedNumber?: unknown;
  };
  switch (device?.type) {
    case PreparationDeviceType.SANREMO_YOU:
      return params.selectedMode === SanremoYOUMode.LISTENING
        ? undefined
        : positive(params.stopAtWeight);
    case PreparationDeviceType.MOVE2:
      return positive(params.stopAtWeight);
    case PreparationDeviceType.XENIA:
      return positive(params.scriptStartId) &&
        !positive(params.scriptAtWeightReachedId)
        ? positive(params.scriptAtWeightReachedNumber)
        : undefined;
    default:
      return undefined;
  }
}

/**
 * The weight a brew stops at: the first of its machine (the running barista
 * program, else the stop weight the machine kept) and its webhook.
 */
export function brewTargetWeight(
  device: MarkedBrew['preparationDeviceBrew'],
  options: Omit<MarkOptions, 'firstDripTappable'> = {},
): number | undefined {
  const machine =
    options.machineConnected === false
      ? undefined
      : options.programTarget !== undefined
        ? positive(options.programTarget)
        : machineStopWeight(device);
  const webhook = positive(options.webhookTarget);
  return machine !== undefined && webhook !== undefined
    ? Math.min(machine, webhook)
    : (machine ?? webhook);
}

/**
 * The weight the brew-by-weight webhook fires at, or none while it fires at
 * nothing: a beverage quantity alone stops no brew.
 */
export function webhookStopWeight(
  webhook: Pick<BrewByWeightWebhookConfig, 'active' | 'url'> | undefined,
  target: number,
): number | undefined {
  return webhook?.active && webhook.url?.trim() && target > 0
    ? target
    : undefined;
}

/**
 * The marks of a brew, at most one of each: its blooming (the pre-infusion of
 * an espresso, a range from the start), its first drip and its stop weight
 * (dashed). They are always shown, there is no setting for them.
 */
export function brewMarks(
  brew: MarkedBrew,
  style: PREPARATION_STYLE_TYPE | undefined,
  t: Texts,
  language: string,
  options: MarkOptions = {},
): ChartAnnotation[] {
  const marks: ChartAnnotation[] = [];
  const bloom = seconds(
    brew.coffee_blooming_time,
    brew.coffee_blooming_time_milliseconds,
  );
  if (bloom > 0) {
    const label = t('BREW_DATA_COFFEE_BLOOMING_TIME');
    marks.push(
      style === PREPARATION_STYLE_TYPE.ESPRESSO
        ? { id: 'bloom', kind: 'range', t: 0, t2: bloom, label }
        : { id: 'bloom', kind: 'vline', t: bloom, label },
    );
  }
  const drip = seconds(
    brew.coffee_first_drip_time,
    brew.coffee_first_drip_time_milliseconds,
  );
  if (drip > 0) {
    marks.push({
      id: 'firstDrip',
      kind: 'vline',
      t: drip,
      label: t('BREW_DATA_COFFEE_FIRST_DRIP_TIME'),
      ...(options.firstDripTappable ? { tappable: true } : {}),
    });
  }
  const target = brewTargetWeight(brew.preparationDeviceBrew, options);
  if (target !== undefined) {
    marks.push({
      id: 'target',
      kind: 'hline',
      y: target,
      axisId: 'weight',
      label: t('GRAPH_MARK_STOP_AT_WEIGHT', {
        weight: numberText(target, language, { min: 1, max: 1 }),
      }),
    });
  }
  return marks;
}

/**
 * `brewMarks` of a brew, in the language of the app. The stop weight of a
 * machine counts only while the method has that machine: it stays on a brew
 * moved to another method or repeated with one.
 */
export function brewMarksIn(
  translate: {
    instant(key: string, params?: object): string;
    getCurrentLang(): string | undefined;
  },
  brew: MarkedBrew & {
    getPreparation():
      | {
          style_type: PREPARATION_STYLE_TYPE;
          connectedPreparationDevice?: { type: PreparationDeviceType };
        }
      | undefined;
  },
  options?: MarkOptions,
): ChartAnnotation[] {
  const preparation = brew.getPreparation();
  const device = brew.preparationDeviceBrew;
  return brewMarks(
    {
      ...brew,
      preparationDeviceBrew:
        device?.type === preparation?.connectedPreparationDevice?.type
          ? device
          : undefined,
    },
    preparation?.style_type,
    (key, params) => String(translate.instant(key, params)),
    translate.getCurrentLang() ?? 'en',
    options,
  );
}

/** The values of the lines on an axis, which the axis has to reach. */
export function markExtent(
  marks: readonly ChartAnnotation[],
  axisId: AxisId,
): Extent | null {
  let extent: Extent | null = null;
  for (const mark of marks) {
    if (
      mark.kind === 'hline' &&
      mark.axisId === axisId &&
      mark.y !== undefined
    ) {
      extent = {
        min: Math.min(extent?.min ?? mark.y, mark.y),
        max: Math.max(extent?.max ?? mark.y, mark.y),
      };
    }
  }
  return extent;
}

/**
 * Whether a weight sets the first drip of an espresso: the threshold is
 * reached and the brew has no first drip yet, so a time once set is never
 * overwritten. The barista page records no first drip.
 */
export function firstDripReached(input: {
  style: PREPARATION_STYLE_TYPE | undefined;
  weight: number;
  threshold: number;
  firstDripSec: number;
  /** Asked last: it runs for every weight that reaches the threshold. */
  fieldShown: () => boolean;
  baristamode: boolean;
}): boolean {
  return (
    input.style === PREPARATION_STYLE_TYPE.ESPRESSO &&
    input.weight >= input.threshold &&
    input.firstDripSec <= 0 &&
    !input.baristamode &&
    input.fieldShown()
  );
}
