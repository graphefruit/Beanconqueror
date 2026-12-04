import {
  GrindScaleKind,
  IGrindScale,
  IMill,
  IMillBurr,
  ISpeedRange,
} from '../../interfaces/mill/iMill';
import { numberText, stepDecimals } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { TranslatedText } from '../delete-rules';
import {
  BurrMill,
  burrOfBrew,
  NewBurr,
  rebuiltBurrs,
  scaleOf,
} from './burr-rules';
import { grindScaleOf, TEXT_SCALE } from './grind-scale';
import { modelPreset } from './mill-models';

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

function copy<T>(value: T): T {
  return structuredClone(value);
}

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
    speed_range: copy((mill?.speed_range as ISpeedRange) ?? DEFAULT_SPEED),
    has_timer: mill?.has_timer ?? false,
    burrs: copy((mill?.burrs ?? []) as IMillBurr[]),
  };
}

/**
 * The draft with model `id`: name (unless the user named the grinder
 * himself), scale, speed and timer from the model. Undefined is "Other
 * grinder", which only forgets the model.
 */
export function withModel(draft: MillDraft, id: string | undefined): MillDraft {
  const preset = modelPreset(id);
  if (!preset) {
    return { ...draft, model: '' };
  }
  const name = draft.name.trim();
  const ownName = name !== '' && name !== modelPreset(draft.model)?.name;
  return {
    ...draft,
    name: ownName ? draft.name : preset.name,
    model: preset.model,
    grind_scale: preset.grind_scale,
    has_adjustable_speed: preset.has_adjustable_speed,
    speed_range: preset.speed_range ?? draft.speed_range,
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

/** The scale when `kind` is chosen: `current` if of that kind, else a start. */
export function scaleForKind(
  kind: GrindScaleKind,
  current: IGrindScale,
): IGrindScale {
  return current.kind === kind ? current : { ...KIND_DEFAULTS[kind] };
}

/** The scale in short, e.g. "Clicks 0 to 40", for the model sheet and rows. */
export function scaleSummary(
  scale: IGrindScale,
  language: string,
): TranslatedText {
  const kind =
    scale.kind === 'clicks' && scale.rc ? 'RED_CLIX' : scale.kind.toUpperCase();
  if (scale.kind === 'text') {
    return { key: 'MILL_SCALE_SUMMARY_TEXT', params: {} };
  }
  if (scale.kind === 'turns') {
    return {
      key: 'MILL_SCALE_SUMMARY_TURNS',
      params: { turns: scale.turns },
    };
  }
  const step = scale.step ?? 1;
  const text = (value: number) =>
    numberText(value, language, { max: stepDecimals(step), grouping: false });
  const range = { min: text(scale.min ?? 0), max: text(scale.max ?? 0) };
  return step === 1
    ? { key: `MILL_SCALE_SUMMARY_${kind}`, params: range }
    : {
        key: `MILL_SCALE_SUMMARY_${kind}_STEP`,
        params: { ...range, step: text(step) },
      };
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

/**
 * Whose scale a change may ask "Rebuilt?" about: the grinder (its base
 * burrs), then each further stored burrs, by `mill_burr` of their brews.
 */
export function scaleTargets(mill: StoredMill): (string | undefined)[] {
  return [
    undefined,
    ...(mill.burrs ?? [])
      .map((burr) => burr?.config?.uuid)
      .filter((uuid) => !!uuid && uuid !== mill.config.uuid),
  ];
}

/** "Rebuilt?" answered yes for the brews of burrs `burr` (undefined: base). */
export interface RebuiltAnswer extends NewBurr {
  readonly burr: string | undefined;
}

type MillFields = Pick<
  IMill,
  'name' | 'note' | 'has_adjustable_speed' | 'has_timer'
> &
  Partial<Pick<IMill, 'model' | 'grind_scale' | 'speed_range' | 'burrs'>>;

function asBurrMill(
  draft: MillDraft,
  stored: StoredMill | undefined,
): BurrMill & { grind_scale: IGrindScale; burrs: IMillBurr[] } {
  return {
    grind_scale: draft.grind_scale,
    ...(draft.has_adjustable_speed ? { speed_range: draft.speed_range } : {}),
    burrs: draft.burrs,
    config: stored?.config ?? { uuid: '', unix_timestamp: 0 },
  };
}

/** The scale the brews of `burr` are read in after saving `draft`. */
export function draftScaleOf(
  draft: MillDraft,
  stored: StoredMill,
  burr: string | undefined,
): IGrindScale {
  return scaleOf(asBurrMill(draft, stored), burr);
}

/** The old scale stays with the old brews; new burrs get the new one. */
function rebuild(
  mill: ReturnType<typeof asBurrMill>,
  stored: StoredMill,
  answer: RebuiltAnswer,
): void {
  const scale = scaleOf(mill, answer.burr);
  const old = copy(scaleOf(stored, answer.burr));
  const target = burrOfBrew(mill, { mill_burr: answer.burr });
  if (target) {
    (target as IMillBurr).grind_scale = old;
  } else {
    mill.grind_scale = old;
  }
  mill.burrs = rebuiltBurrs(mill, answer.burr, scale, answer);
}

/** An old grinder with speed on keeps having no range until one is set. */
function keepsSpeed(draft: MillDraft, stored: StoredMill | undefined): boolean {
  const speedSet =
    !stored?.has_adjustable_speed ||
    JSON.stringify(draft.speed_range) !== JSON.stringify(DEFAULT_SPEED);
  return !!stored?.speed_range || (draft.has_adjustable_speed && speedSet);
}

/**
 * The fields "Save" stores for `draft`. Without an answer a changed scale
 * counts for all brews (also "No, the scale was wrong"); each "Rebuilt"
 * keeps the old scale for the old brews and adds burrs with the new one.
 * Scale, speed range, model and burrs a grinder never had stay away.
 */
export function savedMill(
  draft: MillDraft,
  stored: StoredMill | undefined,
  rebuilt: readonly RebuiltAnswer[],
): MillFields {
  const mill = asBurrMill(copy(draft), stored);
  for (const answer of rebuilt) {
    rebuild(mill, stored, answer);
  }
  const keepScale = mill.grind_scale.kind !== 'text' || !!stored?.grind_scale;
  return {
    name: draft.name.trim(),
    note: draft.note,
    ...(draft.model || stored?.model ? { model: draft.model } : {}),
    ...(keepScale ? { grind_scale: mill.grind_scale } : {}),
    has_adjustable_speed: draft.has_adjustable_speed,
    ...(keepsSpeed(draft, stored)
      ? { speed_range: copy(draft.speed_range) }
      : {}),
    has_timer: draft.has_timer,
    ...(mill.burrs.length > 0
      ? {
          burrs: mill.burrs.map((burr) => ({
            ...burr,
            name: burr.name.trim(),
          })),
        }
      : {}),
  };
}
