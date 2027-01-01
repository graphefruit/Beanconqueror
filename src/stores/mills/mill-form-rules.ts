import { isEqual } from 'lodash';

import {
  GrindScaleKind,
  IGrindScale,
  IMill,
  IMillBurr,
  ISpeedRange,
} from '../../interfaces/mill/iMill';
import { decimalSign, numberText, stepDecimals } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import { DeepReadonly, jsonCopy } from '../core/read-only';
import { TranslatedText } from '../delete-rules';
import { addedBurrs, archivable, BurrMill, NewBurr } from './burr-rules';
import {
  grindAt,
  grindExample,
  grindScaleOf,
  grindSteps,
  TEXT_SCALE,
} from './grind-scale';
import { modelPreset } from './mill-models';
import { hasAdjustableFeed } from './mill-rules';

/**
 * The grinder form as pure functions: what it starts with, what a model
 * fills in, and what "Save" stores. Nothing here writes; the form saves the
 * result through `MillCommands` in one write.
 */

/** What the form edits; `model` is '' for "Other grinder". */
export interface MillDraft {
  name: string;
  model: string;
  note: string;
  grind_scale: IGrindScale;
  has_adjustable_speed: boolean;
  /** Shown while speed is on; stored only then or when it was stored. */
  speed_range: ISpeedRange;
  has_adjustable_feed: boolean;
  has_timer: boolean;
  burrs: IMillBurr[];
}

export const DEFAULT_SPEED: ISpeedRange = { min: 300, max: 1500, step: 50 };

/** The steps offered for number and micron scales. */
export const SCALE_STEPS: Readonly<Record<'number' | 'micron', number[]>> = {
  number: [0.1, 0.25, 0.5, 1],
  micron: [1, 5, 10, 25],
};

type StoredMill = DeepReadonly<IMill>;

/**
 * The form of `mill`, or of a new grinder: free text, and neither speed nor
 * timer (the class defaults to both on for old grinders). The switches show
 * what is stored, never what the brews would suggest.
 */
export function millDraft(mill: StoredMill | undefined): MillDraft {
  return {
    name: mill?.name ?? '',
    model: mill?.model ?? '',
    note: mill?.note ?? '',
    grind_scale: grindScaleOf(mill),
    has_adjustable_speed: mill?.has_adjustable_speed ?? false,
    speed_range: jsonCopy((mill?.speed_range as ISpeedRange) ?? DEFAULT_SPEED),
    has_adjustable_feed: hasAdjustableFeed(mill),
    has_timer: mill?.has_timer ?? false,
    burrs: jsonCopy((mill?.burrs ?? []) as IMillBurr[]),
  };
}

/**
 * `mill`, a grinder or its draft, with the scale, speed and bean feed of model
 * `id`; name and timer stay, and so does everything for an id the list does
 * not know.
 */
export function takenModel<
  M extends Partial<Pick<IMill, 'has_adjustable_feed'>>,
>(mill: M, id: string) {
  const preset = modelPreset(id);
  if (!preset) {
    return mill;
  }
  const { model, grind_scale, has_adjustable_speed, speed_range } = preset;
  const has_adjustable_feed = hasAdjustableFeed(preset);
  return {
    ...mill,
    model,
    grind_scale,
    has_adjustable_speed,
    ...(speed_range ? { speed_range } : {}),
    ...(has_adjustable_feed || mill.has_adjustable_feed !== undefined
      ? { has_adjustable_feed }
      : {}),
  };
}

/**
 * `mill` with model `id`. Where its brews were made with another scale the user
 * may have answered that it was rebuilt: then it gets those new burrs, too.
 */
export function withTakenModel(
  mill: StoredMill,
  id: string,
  rebuilt?: NewBurr,
): IMill {
  return jsonCopy({
    ...takenModel(mill, id),
    ...(rebuilt
      ? {
          burrs: addedBurrs(mill, {
            ...rebuilt,
            hasBrews: true,
            installed: true,
          }),
        }
      : {}),
  }) as IMill;
}

/** The fields `withTakenModel` writes. */
const MODEL_FIELDS = [
  'model',
  'grind_scale',
  'has_adjustable_speed',
  'speed_range',
  'has_adjustable_feed',
  'burrs',
] as const satisfies readonly (keyof IMill)[];

/**
 * `mill` with the fields it got from model `id` as they were in `before`, the
 * grinder it was taken for. A field changed since then stays.
 */
export function withoutTakenModel(
  mill: StoredMill,
  before: StoredMill,
  id: string,
  rebuilt?: NewBurr,
): IMill {
  const taken = withTakenModel(before, id, rebuilt);
  const back = jsonCopy(mill as IMill);
  for (const key of MODEL_FIELDS) {
    if (!isEqual(mill[key], taken[key])) {
      continue;
    }
    if (before[key] === undefined) {
      delete back[key];
    } else {
      Object.assign(back, jsonCopy({ [key]: before[key] }));
    }
  }
  return back;
}

/**
 * The draft with model `id`: name (unless the user named the grinder
 * himself), scale, speed, bean feed and timer from the model. Undefined is
 * "Other grinder", which only forgets the model.
 */
export function withModel(draft: MillDraft, id: string | undefined): MillDraft {
  const preset = modelPreset(id);
  if (!preset) {
    return { ...draft, model: '' };
  }
  const name = draft.name.trim();
  const ownName = name !== '' && name !== modelPreset(draft.model)?.name;
  return {
    ...takenModel(draft, preset.model),
    name: ownName ? draft.name : preset.name,
    has_timer: preset.has_timer,
  };
}

const KIND_DEFAULTS: Readonly<Record<GrindScaleKind, IGrindScale>> = {
  number: { kind: 'number', step: 1, min: 0, max: 50 },
  clicks: { kind: 'clicks', step: 1, min: 0, max: 40, rc: false },
  turns: { kind: 'turns', turns: 3, numbers: 10, ticks: 10 },
  micron: { kind: 'micron', step: 1, min: 0, max: 1000 },
  text: TEXT_SCALE,
};

/**
 * The scale when `kind` is chosen: `current` if of that kind, else that of
 * the model (`model`) if of that kind, else a start.
 */
export function scaleForKind(
  kind: GrindScaleKind,
  current: IGrindScale,
  model?: IGrindScale,
): IGrindScale {
  if (current.kind === kind) {
    return current;
  }
  return { ...(model?.kind === kind ? model : KIND_DEFAULTS[kind]) };
}

/** The kinds of scale the grinder form offers as chips, µm among them. */
export const SCALE_KINDS: readonly GrindScaleKind[] = [
  'number',
  'clicks',
  'turns',
  'micron',
  'text',
];

/**
 * The example below the scale: its middle setting, where the preview
 * starts, explained; from the model (`model`, its scale) while the scale is
 * still the model's, since a changed scale shows values the model never has.
 * Undefined for free text.
 */
export function scaleExample(
  scale: IGrindScale,
  model: IGrindScale | undefined,
  language: string,
): { key: string; example: TranslatedText } | undefined {
  const example = grindExample(
    grindAt(Math.floor(grindSteps(scale) / 2), scale),
    scale,
    language,
  );
  return example
    ? {
        key:
          model &&
          isEqual(
            grindScaleOf({ grind_scale: model }),
            grindScaleOf({ grind_scale: scale }),
          )
            ? 'MILL_SCALE_EXAMPLE_MODEL'
            : 'MILL_SCALE_EXAMPLE',
        example,
      }
    : undefined;
}

/**
 * A grind size that does not fit the scale, as it is shown: a number with the decimal sign
 * of `language`, and words or the setting of another scale ("2.4.7") as they are.
 */
export function unfitGrindText(text: string, language: string): string {
  return /^\d+[.,]\d+$/.test(text)
    ? text.replace(/[.,]/, decimalSign(language))
    : text;
}

/** The scale in short, e.g. "Clicks 0 to 40", for the model sheet and rows. */
export function scaleSummary(
  scale: IGrindScale,
  language: string,
  grouping = false,
): TranslatedText {
  const kind =
    scale.kind === 'clicks' && scale.rc ? 'RED_CLIX' : scale.kind.toUpperCase();
  if (scale.kind === 'text') {
    return { key: 'MILL_SCALE_SUMMARY_TEXT', params: {} };
  }
  if (scale.kind === 'turns') {
    return {
      key: pluralKey('MILL_SCALE_SUMMARY_TURNS', scale.turns ?? 0, language),
      params: { turns: scale.turns },
    };
  }
  const step = scale.step ?? 1;
  const text = (value: number) =>
    numberText(value, language, { max: stepDecimals(step), grouping });
  const range = { min: text(scale.min ?? 0), max: text(scale.max ?? 0) };
  return step === 1
    ? { key: `MILL_SCALE_SUMMARY_${kind}`, params: range }
    : {
        key: `MILL_SCALE_SUMMARY_${kind}_STEP`,
        params: { ...range, step: text(step) },
      };
}

/** The speed in short, "300–1,500 rpm", or only whether it can be set; `said` for a screen reader. */
export function speedSummary(
  mill: Pick<StoredMill, 'has_adjustable_speed' | 'speed_range'>,
  language: string,
): TranslatedText & { readonly said: string } {
  const range = mill.has_adjustable_speed ? mill.speed_range : undefined;
  if (!range) {
    const key = mill.has_adjustable_speed
      ? 'MILL_DETAIL_ON'
      : 'MILL_DETAIL_OFF';
    return { key, said: key, params: {} };
  }
  const text = (value: number) => numberText(value, language, { max: 0 });
  return {
    key: 'MILL_DETAIL_SPEED_RANGE',
    said: 'MILL_DETAIL_SPEED_RANGE_SAY',
    params: { min: text(range.min), max: text(range.max) },
  };
}

/**
 * Whether new burrs `uuid` may be discarded. The new base burrs would take the
 * other new ones with them, and without the last active ones a grinder would
 * be left with archived burrs only.
 */
export function discardable(
  mill: BurrMill & { readonly burrs: readonly IMillBurr[] },
  uuid: string,
): boolean {
  return (
    mill.burrs.length === 1 ||
    (uuid !== mill.config.uuid && archivable(mill, uuid))
  );
}

/**
 * The burrs without new burrs `uuid`; with the last new burrs, new base
 * burrs go as well, so the grinder is as it was. Stored burrs stay: they are
 * only archived.
 */
export function withoutBurr(
  burrs: readonly IMillBurr[],
  uuid: string,
  storedIds: ReadonlySet<string>,
): IMillBurr[] {
  if (storedIds.has(uuid)) {
    return [...burrs];
  }
  const rest = burrs.filter((burr) => burr.config.uuid !== uuid);
  const newOnes = rest.filter((burr) => !storedIds.has(burr.config.uuid));
  return newOnes.length === 1 && rest.length === 1 ? [] : rest;
}

type MillFields = Pick<
  IMill,
  'name' | 'note' | 'has_adjustable_speed' | 'has_timer'
> &
  Partial<
    Pick<
      IMill,
      'model' | 'grind_scale' | 'speed_range' | 'has_adjustable_feed' | 'burrs'
    >
  >;

/** An old grinder with speed on keeps having no range until one is set. */
function keepsSpeed(draft: MillDraft, stored: StoredMill | undefined): boolean {
  const speedSet =
    !stored?.has_adjustable_speed ||
    JSON.stringify(draft.speed_range) !== JSON.stringify(DEFAULT_SPEED);
  return !!stored?.speed_range || (draft.has_adjustable_speed && speedSet);
}

/**
 * The fields "Save" stores for `draft`. The scale is the grinder's, also for
 * old brews; "Rebuilt" (`rebuilt`) only adds burrs and installs them, so
 * statistics and suggestions start afresh for them. Scale, speed range, bean
 * feed, model and burrs a grinder never had stay away.
 */
export function savedMill(
  draft: MillDraft,
  stored: StoredMill | undefined,
  rebuilt?: NewBurr,
): MillFields {
  const burrs = rebuilt
    ? addedBurrs(
        {
          grind_scale: draft.grind_scale,
          burrs: draft.burrs,
          config: stored?.config ?? { uuid: '', unix_timestamp: 0 },
        },
        { ...rebuilt, hasBrews: true, installed: true },
      )
    : draft.burrs;
  const keepScale = draft.grind_scale.kind !== 'text' || !!stored?.grind_scale;
  return {
    name: draft.name.trim(),
    note: draft.note,
    ...(draft.model || stored?.model ? { model: draft.model } : {}),
    ...(keepScale ? { grind_scale: jsonCopy(draft.grind_scale) } : {}),
    has_adjustable_speed: draft.has_adjustable_speed,
    ...(keepsSpeed(draft, stored)
      ? { speed_range: jsonCopy(draft.speed_range) }
      : {}),
    // Left out, a stored value stays as it is, also a damaged one.
    ...(draft.has_adjustable_feed !== hasAdjustableFeed(stored)
      ? { has_adjustable_feed: draft.has_adjustable_feed }
      : {}),
    has_timer: draft.has_timer,
    ...(burrs.length > 0
      ? {
          burrs: jsonCopy(burrs).map((burr) => ({
            ...burr,
            name: burr.name.trim(),
          })),
        }
      : {}),
  };
}
