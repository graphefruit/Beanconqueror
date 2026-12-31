import {
  sanremoProgramNamed,
  sanremoProgramOfMode,
} from '../../classes/preparationDevice/sanremo/sanremo-programs';
import type { SanremoShotReference } from '../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import type { ChoiceOption } from '../../components/ui/choice-sheet/choice-sheet.component';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { BrewBarLabel } from '../../interfaces/brew/brew-bar';
import type { ISanremoYOUParams } from '../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import type { StopProgram } from '../preparations/stop-weight-rules';
import { SanremoSlotRecord, slotOccupant } from '../sanremo/slot-journal-rules';

/** Rules of the Sanremo YOU group of a brew, as pure functions. */

/** Places 1–11 hold the built-in profiles (a load replaces one until the next restart), 12–16 are own places. */
const BUILTIN_PLACES = 11;
const PLACES = 16;

const PROGRAM_KEY: Readonly<Partial<Record<SanremoYOUMode, string>>> = {
  [SanremoYOUMode.PROFILE_P1_CONTROLLING]: 'SANREMO_BREW.PROGRAM_P1',
  [SanremoYOUMode.PROFILE_P2_CONTROLLING]: 'SANREMO_BREW.PROGRAM_P2',
  [SanremoYOUMode.PROFILE_P3_CONTROLLING]: 'SANREMO_BREW.PROGRAM_P3',
  [SanremoYOUMode.MANUAL_CONTROLLING]: 'SANREMO_BREW.PROGRAM_MANUAL',
  [SanremoYOUMode.SLOT_CONTROLLING]: 'SANREMO_BREW.PROGRAM_PLACE',
};

/** The app starts the shot, instead of only recording it. */
export function sanremoControls(mode: SanremoYOUMode | undefined): boolean {
  return (
    mode !== undefined &&
    mode !== SanremoYOUMode.LISTENING &&
    mode !== SanremoYOUMode.LISTENING_AND_CONTROLLING
  );
}

/** "Control" keeps the program chosen before, P1 when there was none. */
export function sanremoModeFor(
  control: boolean,
  current: SanremoYOUMode | undefined,
): SanremoYOUMode {
  if (!control) {
    return SanremoYOUMode.LISTENING;
  }
  return sanremoControls(current)
    ? current
    : SanremoYOUMode.PROFILE_P1_CONTROLLING;
}

/** The programs to start; a place only with the custom firmware. */
export function sanremoProgramOptions(
  placesOffered: boolean,
): readonly ChoiceOption<SanremoYOUMode>[] {
  const keys: ChoiceOption<SanremoYOUMode>[] = [
    SanremoYOUMode.PROFILE_P1_CONTROLLING,
    SanremoYOUMode.PROFILE_P2_CONTROLLING,
    SanremoYOUMode.PROFILE_P3_CONTROLLING,
    SanremoYOUMode.MANUAL_CONTROLLING,
  ].map((value) => ({ value, label: PROGRAM_KEY[value] }));
  return placesOffered
    ? [
        ...keys,
        {
          value: SanremoYOUMode.SLOT_CONTROLLING,
          label: 'SANREMO_BREW.PROGRAM_PLACE',
          hint: 'SANREMO_BREW.PROGRAM_PLACE_HINT',
        },
      ]
    : keys;
}

export function sanremoProgramKey(mode: SanremoYOUMode | undefined): string {
  return (
    PROGRAM_KEY[mode] ?? PROGRAM_KEY[SanremoYOUMode.PROFILE_P1_CONTROLLING]
  );
}

export interface SanremoPlaceRow {
  readonly place: number;
  /** The built-in profile the place holds as shipped. */
  readonly name: string | undefined;
  readonly detailKey: string;
}

/** Each place with the profile it holds: as shipped, or as the slot journal noted a load. */
export function sanremoPlaceGroups(
  builtinNames: readonly string[],
  slots: ReadonlyMap<number, SanremoSlotRecord> = new Map(),
): {
  readonly builtin: readonly SanremoPlaceRow[];
  readonly own: readonly SanremoPlaceRow[];
} {
  const rows = Array.from({ length: PLACES }, (_, index) => {
    const place = index + 1;
    return {
      place,
      name: sanremoPlaceName(place, builtinNames, slots),
      detailKey: sanremoPlaceDetailKey(place, slots),
    };
  });
  return {
    builtin: rows.slice(0, BUILTIN_PLACES),
    own: rows.slice(BUILTIN_PLACES),
  };
}

/** The profile on each place, without the places of which the app does not know it. */
export function sanremoPlaceNames(
  builtinNames: readonly string[],
  slots: ReadonlyMap<number, SanremoSlotRecord>,
): ReadonlyMap<number, string> {
  const { builtin, own } = sanremoPlaceGroups(builtinNames, slots);
  return new Map(
    [...builtin, ...own].flatMap(({ place, name }) =>
      name ? [[place, name] as const] : [],
    ),
  );
}

/** Built-in as shipped, loaded by BeanConqueror, a load that broke off, or an own place. */
export function sanremoPlaceDetailKey(
  place: number,
  slots: ReadonlyMap<number, SanremoSlotRecord> = new Map(),
): string {
  const occupant = slotOccupant(slots, place - 1, []);
  if (occupant.kind === 'sent') {
    return 'SANREMO_BREW.PLACE_SENT';
  }
  if (occupant.kind === 'unknown' && occupant.at !== null) {
    return 'SANREMO_BREW.PLACE_UNKNOWN';
  }
  return place <= BUILTIN_PLACES
    ? 'SANREMO_BREW.PLACE_BUILTIN'
    : 'SANREMO_BREW.PLACE_OWN';
}

export function sanremoPlaceName(
  place: number | undefined,
  builtinNames: readonly string[],
  slots: ReadonlyMap<number, SanremoSlotRecord> = new Map(),
): string | undefined {
  if (place === undefined || place < 1 || place > PLACES) {
    return undefined;
  }
  return slotOccupant(slots, place - 1, builtinNames).name || undefined;
}

/**
 * "Start P1", "Start manual", or "Start place 12", said with its profile. The
 * plain start for a place not chosen yet and where the app starts nothing.
 */
export function sanremoStartLabel(
  mode: SanremoYOUMode | undefined,
  place: number | undefined,
  name: string | undefined,
): BrewBarLabel | undefined {
  if (mode === SanremoYOUMode.MANUAL_CONTROLLING) {
    return {
      key: 'SANREMO_BREW.START_MANUAL',
      spokenKey: 'SANREMO_BREW.START_MANUAL_SPOKEN',
      params: {},
    };
  }
  const program = sanremoProgramOfMode(mode)?.program;
  if (program) {
    return {
      key: 'SANREMO_BREW.START_PROGRAM',
      spokenKey: 'SANREMO_BREW.START_PROGRAM_SPOKEN',
      params: { program },
    };
  }
  if (mode !== SanremoYOUMode.SLOT_CONTROLLING || place === undefined) {
    return undefined;
  }
  return {
    key: 'SANREMO_BREW.START_PLACE',
    spokenKey: name
      ? 'SANREMO_BREW.START_PLACE_NAMED_SPOKEN'
      : 'SANREMO_BREW.START_PLACE_SPOKEN',
    params: name ? { place, name } : { place },
  };
}

/** What the barista mode calls the program that a shot is stored with; for a place there is none. */
export function sanremoShotKey(program: StopProgram | undefined): string {
  return (
    PROGRAM_KEY[sanremoProgramNamed(program)?.mode] ??
    'SANREMO_BREW.PROGRAM_UNKNOWN'
  );
}

/**
 * The barista mode's target of the program a shot runs. A place or an
 * unknown program has none, so the app does not stop it at a wrong weight.
 */
export function sanremoProgramTarget(
  reference: SanremoShotReference,
  params: Pick<
    ISanremoYOUParams,
    'stopAtWeightP1' | 'stopAtWeightP2' | 'stopAtWeightP3' | 'stopAtWeightM'
  >,
): { readonly program: number; readonly targetWeight: number } | undefined {
  if (reference.kind !== 'program') {
    return undefined;
  }
  const targets = [
    params.stopAtWeightP1,
    params.stopAtWeightP2,
    params.stopAtWeightP3,
    params.stopAtWeightM,
  ];
  const index = reference.program - 1;
  return index >= 0 && index < targets.length
    ? { program: reference.program, targetWeight: targets[index] }
    : undefined;
}

/**
 * The app stops this shot at a weight: a mode that is not only recording, a
 * scale and a target. In the barista mode the program of the running shot
 * decides; before it shows, any program with a target. While this holds,
 * YOUmod is told the app keeps the target (heartbeat 246), so a shot the app
 * would not stop keeps the machine's own volumetric limit.
 */
export function sanremoWeightStopArmed(input: {
  readonly mode: SanremoYOUMode | undefined;
  readonly baristaMode: boolean;
  readonly scaleConnected: boolean;
  readonly params: Pick<
    ISanremoYOUParams,
    | 'stopAtWeight'
    | 'stopAtWeightP1'
    | 'stopAtWeightP2'
    | 'stopAtWeightP3'
    | 'stopAtWeightM'
  >;
  /** The running shot; undefined before it shows. */
  readonly shot: SanremoShotReference | undefined;
}): boolean {
  if (
    !input.scaleConnected ||
    input.mode === undefined ||
    input.mode === SanremoYOUMode.LISTENING
  ) {
    return false;
  }
  if (!input.baristaMode) {
    return input.params.stopAtWeight > 0;
  }
  const { stopAtWeightP1, stopAtWeightP2, stopAtWeightP3, stopAtWeightM } =
    input.params;
  return input.shot
    ? (sanremoProgramTarget(input.shot, input.params)?.targetWeight ?? 0) > 0
    : [stopAtWeightP1, stopAtWeightP2, stopAtWeightP3, stopAtWeightM].some(
        (target) => target > 0,
      );
}

/** The modes of a Sanremo brew as the details name them. */
const MODE_KEY: Readonly<Partial<Record<SanremoYOUMode, string>>> = {
  [SanremoYOUMode.LISTENING]:
    'PREPARATION_DEVICE.TYPE_SANREMO_YOU.MODE_LISTENING',
  [SanremoYOUMode.MANUAL_CONTROLLING]:
    'PREPARATION_DEVICE.TYPE_SANREMO_YOU.MANUAL_CONTROLLING',
  [SanremoYOUMode.PROFILE_P1_CONTROLLING]:
    'PREPARATION_DEVICE.TYPE_SANREMO_YOU.PROFILE_P1_CONTROLLING',
  [SanremoYOUMode.PROFILE_P2_CONTROLLING]:
    'PREPARATION_DEVICE.TYPE_SANREMO_YOU.PROFILE_P2_CONTROLLING',
  [SanremoYOUMode.PROFILE_P3_CONTROLLING]:
    'PREPARATION_DEVICE.TYPE_SANREMO_YOU.PROFILE_P3_CONTROLLING',
};

/**
 * The mode a Sanremo brew ran in, a place with its number, and the weight a
 * shot the app started stopped at; a mode an older version did not store,
 * or a weight while only listening, is undefined.
 */
export function sanremoMachineValues(
  params:
    | Pick<ISanremoYOUParams, 'selectedMode' | 'stopAtWeight' | 'slot'>
    | undefined,
): {
  mode: { key: string; params?: { place: number | undefined } } | undefined;
  stopAtWeight: number | undefined;
} {
  const selected = params?.selectedMode;
  const key = selected === undefined ? undefined : MODE_KEY[selected];
  const mode =
    selected === SanremoYOUMode.SLOT_CONTROLLING
      ? { key: 'SANREMO_BREW.PLACE', params: { place: params?.slot } }
      : key
        ? { key }
        : undefined;
  const weight = Number(params?.stopAtWeight);
  return {
    mode,
    stopAtWeight: sanremoControls(selected) && weight > 0 ? weight : undefined,
  };
}
