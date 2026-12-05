import type { SanremoShotReference } from '../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import type { ChoiceOption } from '../../components/ui/choice-sheet/choice-sheet.component';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';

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

/** groupStatus 1–4 as the text of its program. */
const GROUP_PROGRAM_KEY = [
  'SANREMO_BREW.PROGRAM_P1',
  'SANREMO_BREW.PROGRAM_P2',
  'SANREMO_BREW.PROGRAM_P3',
  'SANREMO_BREW.PROGRAM_MANUAL',
];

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

/**
 * The places to brew from. The machine does not tell what a place holds, so
 * 1–11 carry the names of the built-in profiles they hold as shipped.
 */
export function sanremoPlaceGroups(builtinNames: readonly string[]): {
  readonly builtin: readonly SanremoPlaceRow[];
  readonly own: readonly SanremoPlaceRow[];
} {
  const rows = Array.from({ length: PLACES }, (_, index) => {
    const place = index + 1;
    return {
      place,
      name: sanremoPlaceName(place, builtinNames),
      detailKey: sanremoPlaceDetailKey(place),
    };
  });
  return {
    builtin: rows.slice(0, BUILTIN_PLACES),
    own: rows.slice(BUILTIN_PLACES),
  };
}

/** Built-in as shipped on 1–11, an own place on 12–16. */
export function sanremoPlaceDetailKey(place: number): string {
  return place <= BUILTIN_PLACES
    ? 'SANREMO_BREW.PLACE_BUILTIN'
    : 'SANREMO_BREW.PLACE_OWN';
}

export function sanremoPlaceName(
  place: number | undefined,
  builtinNames: readonly string[],
): string | undefined {
  return place !== undefined && place >= 1 && place <= BUILTIN_PLACES
    ? builtinNames[place - 1]
    : undefined;
}

/** What a shot ran: its program, its place, or "program unknown". */
export function sanremoShotLabel(reference: SanremoShotReference): {
  readonly key: string;
  readonly params?: { readonly place: number };
} {
  switch (reference.kind) {
    case 'slot':
      return { key: 'SANREMO_BREW.PLACE', params: { place: reference.slot } };
    case 'program':
      return {
        key:
          GROUP_PROGRAM_KEY[reference.program - 1] ??
          'SANREMO_BREW.PROGRAM_UNKNOWN',
      };
    default:
      return { key: 'SANREMO_BREW.PROGRAM_UNKNOWN' };
  }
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
