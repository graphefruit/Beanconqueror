import { languageTag, numberText } from '../core/number-text';
import {
  SANREMO_EXIT,
  SANREMO_STAGE_MODE,
  SanremoProfile,
  SanremoProfileStage,
} from './profile-codec';
import {
  exitValue,
  profileFieldValue,
  SanremoProfileField,
  stageUnit,
  stageValue,
  usedExits,
} from './profile-edit-rules';
import { simulateSanremoProfile } from './profile-sim';
import { keyOfSlot, SanremoSlotOccupant } from './slot-journal-rules';

/**
 * The texts of the profile screens as translation keys with their values.
 * A value can be a text of its own, translated first. Numbers are formatted
 * in the language of the app here, so the screens only translate.
 */
export interface SrText {
  readonly key: string;
  readonly params?: Readonly<Record<string, string | number | SrText>>;
}

const P = 'SANREMO_PROFILE_';
const K = {
  stageShown: P + 'STAGE_SHOWN',
  stageSaid: P + 'STAGE_SAID',
  modePressure: P + 'MODE_PRESSURE',
  modeFlow: P + 'MODE_FLOW',
  modePower: P + 'MODE_POWER',
  modePulse: P + 'MODE_PULSE',
  soak: P + 'STAGE_SOAK',
  pulse: P + 'STAGE_PULSE',
  linear: P + 'STAGE_LINEAR',
  maxFlow: P + 'STAGE_MAX_FLOW',
  maxPressure: P + 'STAGE_MAX_PRESSURE',
  temperature: P + 'STAGE_TEMPERATURE',
  until1: P + 'STAGE_UNTIL_1',
  until2: P + 'STAGE_UNTIL_2',
  until3: P + 'STAGE_UNTIL_3',
  untilStop: P + 'STAGE_UNTIL_STOP',
  noEnd: P + 'STAGE_NO_END',
  stagesOne: P + 'STAGES_ONE',
  stagesOther: P + 'STAGES_OTHER',
  onKey: P + 'ON_KEY',
  onSlot: P + 'ON_SLOT',
  notOnMachine: P + 'NOT_ON_MACHINE',
  changed: P + 'CHANGED_SINCE_UPLOAD',
  ceilingLowered: P + 'CEILING_LOWERED_LINE',
  off: P + 'OFF',
  ml: P + 'VALUE_ML',
  seconds: P + 'VALUE_S',
  pmax: P + 'VALUE_PMAX',
  weight: P + 'VALUE_WEIGHT',
  slotKey: P + 'SLOT_KEY',
  slot: P + 'SLOT',
  whereKey: P + 'SLOT_WHERE_KEY',
  where: P + 'SLOT_WHERE',
  nowBuiltin: P + 'NOW_BUILTIN',
  nowOlder: P + 'NOW_OLDER',
  nowSent: P + 'NOW_SENT',
  nowSame: P + 'NOW_SAME',
  nowUnknown: P + 'NOW_UNKNOWN',
  nowBroken: P + 'NOW_BROKEN',
  askSent: P + 'OVERWRITE_SENT',
  askBuiltin: P + 'OVERWRITE_BUILTIN',
  askUnknown: P + 'OVERWRITE_UNKNOWN',
  legendFlow: P + 'LEGEND_FLOW',
  curveSaid: P + 'CURVE_SAID',
  tag: P + 'TAG',
} as const;

const EXIT_KEYS: Readonly<Record<number, string>> = {
  [SANREMO_EXIT.time]: P + 'EXIT_TIME',
  [SANREMO_EXIT.stageVolume]: P + 'EXIT_STAGE_VOLUME',
  [SANREMO_EXIT.totalVolume]: P + 'EXIT_TOTAL_VOLUME',
  [SANREMO_EXIT.pressureAbove]: P + 'EXIT_PRESSURE_ABOVE',
  [SANREMO_EXIT.pressureBelow]: P + 'EXIT_PRESSURE_BELOW',
  [SANREMO_EXIT.flowAbove]: P + 'EXIT_FLOW_ABOVE',
  [SANREMO_EXIT.flowBelow]: P + 'EXIT_FLOW_BELOW',
  [SANREMO_EXIT.stageWeight]: P + 'EXIT_STAGE_WEIGHT',
  [SANREMO_EXIT.totalWeight]: P + 'EXIT_TOTAL_WEIGHT',
  [SANREMO_EXIT.equilibrium]: P + 'EXIT_EQUILIBRIUM',
};

/** The end conditions in the order the editor offers them. */
export const EDITABLE_EXITS: readonly number[] = [
  SANREMO_EXIT.time,
  SANREMO_EXIT.stageVolume,
  SANREMO_EXIT.totalVolume,
  SANREMO_EXIT.pressureAbove,
  SANREMO_EXIT.pressureBelow,
  SANREMO_EXIT.flowAbove,
  SANREMO_EXIT.flowBelow,
  SANREMO_EXIT.stageWeight,
  SANREMO_EXIT.totalWeight,
  SANREMO_EXIT.equilibrium,
];

/** The name of an end condition, "Druck unter". */
export function exitKindKey(kind: number): string {
  return P + 'EXIT_KIND_' + kind;
}

/** Every key the rules hand out, for the test that en and de have them. */
export function srTextKeys(): string[] {
  return [
    ...Object.values(K),
    ...Object.values(EXIT_KEYS),
    ...EDITABLE_EXITS.map(exitKindKey),
  ];
}

const MODE_KEYS = [K.modePressure, K.modeFlow, K.modePower, K.modePulse];

function decimal(value: number, language: string, digits = 1): string {
  return numberText(value, language, { max: digits, min: digits });
}

function whole(value: number, language: string): string {
  return numberText(value, language, { max: 1 });
}

/** "3 · Druck 9,0 bar" on the screen, "Stufe 3, Druck 9,0 bar" for a screen reader. */
export function stageTitle(
  stage: SanremoProfileStage,
  index: number,
  language: string,
): { readonly shown: SrText; readonly said: SrText } {
  const duty = stage.mode === SANREMO_STAGE_MODE.duty;
  const params = {
    n: index + 1,
    mode: { key: MODE_KEYS[stage.mode] ?? K.modePressure },
    value: duty
      ? whole(stage.target / 10, language)
      : decimal(stage.target / 10, language),
    unit: stageUnit(stage.mode, 'target'),
  };
  return {
    shown: { key: K.stageShown, params },
    said: { key: K.stageSaid, params },
  };
}

/** The second line of a stage: soaking, ramp, limit, temperature, how it ends. */
export function stageLine(
  stage: SanremoProfileStage,
  index: number,
  last: boolean,
  language: string,
): SrText[] {
  const parts: SrText[] = [];
  if (stage.mode === SANREMO_STAGE_MODE.flow && stage.target === 0) {
    parts.push({ key: K.soak });
  }
  const pulse = stage.mode === SANREMO_STAGE_MODE.pulse;
  if (pulse) {
    parts.push({
      key: K.pulse,
      params: {
        on: whole(stageValue(stage, 'ramp'), language),
        off: whole(stageValue(stage, 'pause'), language),
      },
    });
  }
  if (!pulse && stage.shape === 1 && stage.ramp > 0) {
    parts.push({
      key: K.linear,
      params: { s: whole(stage.ramp / 10, language) },
    });
  }
  const limit = stageValue(stage, 'limit');
  if (limit > 0) {
    parts.push({
      key:
        stage.mode === SANREMO_STAGE_MODE.pressure ? K.maxFlow : K.maxPressure,
      params: { value: decimal(limit, language) },
    });
  }
  if (index > 0 && stage.opt16 > 0) {
    parts.push({
      key: K.temperature,
      params: { value: decimal(stage.opt16 / 10, language) },
    });
  }
  parts.push(untilText(stage, last, language));
  return parts;
}

function untilText(
  stage: SanremoProfileStage,
  last: boolean,
  language: string,
): SrText {
  const exits = usedExits(stage).map(({ exit }) =>
    exitText(exit.kind, exitValue(exit), language),
  );
  if (exits.length === 0) {
    return { key: last ? K.untilStop : K.noEnd };
  }
  const [a, b, c] = exits;
  const key = [K.until1, K.until2, K.until3][exits.length - 1];
  return { key, params: { a, ...(b ? { b } : {}), ...(c ? { c } : {}) } };
}

/** One end condition: "10 s", "unter 4,0 bar", "36 g". */
export function exitText(
  kind: number,
  value: number,
  language: string,
): SrText {
  const fine =
    kind === SANREMO_EXIT.pressureAbove ||
    kind === SANREMO_EXIT.pressureBelow ||
    kind === SANREMO_EXIT.flowAbove ||
    kind === SANREMO_EXIT.flowBelow;
  return {
    key: EXIT_KEYS[kind] ?? EXIT_KEYS[SANREMO_EXIT.time],
    params: { value: fine ? decimal(value, language) : whole(value, language) },
  };
}

export type SanremoProfileMode = 'PRESSURE' | 'FLOW' | 'POWER';

/** A profile with a flow or pulse stage counts as flow, as on the machine. */
export function profileMode(profile: SanremoProfile): SanremoProfileMode {
  const modes = profile.stages.map((stage) => stage.mode);
  if (
    modes.includes(SANREMO_STAGE_MODE.flow) ||
    modes.includes(SANREMO_STAGE_MODE.pulse)
  ) {
    return 'FLOW';
  }
  return modes.includes(SANREMO_STAGE_MODE.pressure) ? 'PRESSURE' : 'POWER';
}

export function modeText(mode: SanremoProfileMode): SrText {
  return {
    key: { PRESSURE: K.modePressure, FLOW: K.modeFlow, POWER: K.modePower }[
      mode
    ],
  };
}

export function stagesText(count: number): SrText {
  return { key: count === 1 ? K.stagesOne : K.stagesOther, params: { count } };
}

/** "5 Stufen · Fluss · auf P1"; the place only where a machine is known. */
export function profileLine(
  profile: SanremoProfile,
  placements: readonly { readonly slot: number; readonly changed: boolean }[],
  withPlace: boolean,
): SrText[] {
  const parts = [
    stagesText(profile.stages.length),
    modeText(profileMode(profile)),
  ];
  if (!withPlace) {
    return parts;
  }
  if (placements.length === 0) {
    return [...parts, { key: K.notOnMachine }];
  }
  return [
    ...parts,
    ...placements.map((placement) => placeText(placement.slot)),
    ...(placements.some((placement) => placement.changed)
      ? [{ key: K.changed }]
      : []),
  ];
}

/** "auf P1" or "auf Platz 12". */
export function placeText(slot: number): SrText {
  const key = keyOfSlot(slot);
  return key === null
    ? { key: K.onSlot, params: { n: slot + 1 } }
    : { key: K.onKey, params: { key } };
}

/** "Med-Dark · Lever · 1:2,5 · 8 Stufen", and the ceiling when it was lowered. */
export function libraryLine(
  shipped: {
    readonly tag: string | null;
    readonly profile: SanremoProfile;
    readonly ceilingLowered: boolean;
    readonly originalCeiling: number;
  },
  language: string,
): SrText[] {
  const tags = (shipped.tag ?? '')
    .split('|')
    .map((tag) => tag.trim())
    .filter((tag) => tag !== '')
    .map((tag) => ({ key: K.tag, params: { tag: localRatio(tag, language) } }));
  const parts = [...tags, stagesText(shipped.profile.stages.length)];
  if (shipped.ceilingLowered) {
    parts.push({
      key: K.ceilingLowered,
      params: { from: whole(shipped.originalCeiling / 10, language) },
    });
  }
  return parts;
}

/** The tags of the library are its own words (B10); a ratio like "1:2.5" takes the decimal sign of the language. */
function localRatio(tag: string, language: string): string {
  return tag.replace(/\d+\.\d+/g, (number) => whole(Number(number), language));
}

/** The value of a profile field with its note; 0 is off. */
export function fieldText(
  profile: SanremoProfile,
  field: SanremoProfileField,
  language: string,
): SrText {
  const value = profileFieldValue(profile, field);
  switch (field) {
    case 'pmax':
      return { key: K.pmax, params: { value: decimal(value, language) } };
    case 'maxVolume':
      return value > 0
        ? { key: K.ml, params: { value: whole(value, language) } }
        : { key: K.off };
    case 'maxTime':
      return value > 0
        ? { key: K.seconds, params: { value: whole(value, language) } }
        : { key: K.off };
    case 'finalWeight':
      return value > 0
        ? { key: K.weight, params: { value: decimal(value, language) } }
        : { key: K.off };
  }
}

/** "P1 · Platz 1" for the slot of a key, "Platz 13" for any other. */
export function slotName(slot: number): SrText {
  const key = keyOfSlot(slot);
  return key === null
    ? { key: K.slot, params: { n: slot + 1 } }
    : { key: K.slotKey, params: { key, n: slot + 1 } };
}

function slotWhere(slot: number): SrText {
  const key = keyOfSlot(slot);
  return key === null
    ? { key: K.where, params: { n: slot + 1 } }
    : { key: K.whereKey, params: { key, n: slot + 1 } };
}

/** "dort jetzt: …" under a slot in the upload sheet. */
export function occupantText(
  occupant: SanremoSlotOccupant,
  profile: string,
  data: string,
): SrText {
  switch (occupant.kind) {
    case 'builtin':
      return { key: K.nowBuiltin, params: { name: occupant.name } };
    case 'sent':
      if (occupant.profile !== profile) {
        return { key: K.nowSent, params: { name: occupant.name } };
      }
      return {
        key: occupant.data === data ? K.nowSame : K.nowOlder,
        params: { name: occupant.name },
      };
    case 'unknown':
      return occupant.name === null
        ? { key: K.nowUnknown }
        : { key: K.nowBroken, params: { name: occupant.name } };
  }
}

/** The question before a slot is overwritten, with what lies there and since when. */
export function overwriteText(
  occupant: SanremoSlotOccupant,
  slot: number,
  language: string,
): SrText {
  const where = slotWhere(slot);
  switch (occupant.kind) {
    case 'sent':
      return {
        key: K.askSent,
        params: {
          where,
          name: occupant.name,
          date: shortDate(occupant.at, language),
        },
      };
    case 'builtin':
      return { key: K.askBuiltin, params: { where, name: occupant.name } };
    case 'unknown':
      return { key: K.askUnknown, params: { where } };
  }
}

/** Without a closing period ("3. Dez."), which the sentence adds. */
function shortDate(at: number, language: string): string {
  try {
    return new Intl.DateTimeFormat(languageTag(language), {
      day: 'numeric',
      month: 'short',
    })
      .format(at)
      .replace(/\.$/, '');
  } catch {
    return new Date(at).toISOString().slice(0, 10);
  }
}

/** bar × 100 at the top of the axis (9 bar) and ml/s × 100 (8 ml/s). */
const PRESSURE_TOP = 900;
const FLOW_TOP = 800;

export interface SanremoCurve {
  /** SVG paths in a box of width × height; empty when there is nothing to draw. */
  readonly pressure: string;
  readonly flow: string;
  readonly seconds: number;
  readonly legendFlow: SrText;
  /** The text alternative of the drawing. */
  readonly said: SrText;
}

/** The preview of the machine's own simulator, on axes of 0–9 bar and 0–8 ml/s. */
export function curveOf(
  profile: SanremoProfile,
  width: number,
  height: number,
  language: string,
): SanremoCurve {
  const points =
    profile.stages.length > 0 ? simulateSanremoProfile(profile) : [];
  const end = points[points.length - 1]?.tenths ?? 0;
  const path = (
    value: (point: (typeof points)[number]) => number,
    top: number,
  ) =>
    points.length === 0
      ? ''
      : [
          { tenths: 0, value: 0 },
          ...points.map((point) => ({
            tenths: point.tenths,
            value: value(point),
          })),
        ]
          .map(({ tenths, value: v }, at) => {
            const x = (tenths / end) * width;
            const y = height - (Math.min(Math.max(v, 0), top) / top) * height;
            return `${at === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ');
  const seconds = Math.round(end / 10);
  const peak = (value: (point: (typeof points)[number]) => number) =>
    decimal(Math.max(0, ...points.map(value)) / 100, language);
  return {
    pressure: path((point) => point.pressure, PRESSURE_TOP),
    flow: path((point) => point.flow, FLOW_TOP),
    seconds,
    legendFlow: { key: K.legendFlow, params: { s: seconds } },
    said: {
      key: K.curveSaid,
      params: {
        pressure: peak((point) => point.pressure),
        flow: peak((point) => point.flow),
        s: seconds,
      },
    },
  };
}
