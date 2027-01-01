import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import { DRAFT_FIELDS, type DraftValues } from '../brew-draft';
import type { BrewWay } from '../brew-entry-open-rules';
import type { BrewToStore } from '../brew-entry-save-rules';
import type { ChangedOf } from '../changed-value-rules';
import type { TypedField } from '../field-text-rules';
import { ChoosingBrew } from './choosing-brew';
import {
  bean,
  brewAt,
  espresso,
  list,
  mill,
  repeats,
  settings,
  tool,
  v60,
  type Kitchen,
} from './kitchen-to-brew-in';

/**
 * A kitchen, and a brew in it in which somebody enters and chooses this and that, drawn by a
 * number: what holds for one choice has to hold for any other.
 */

/** `draw(3)` is 0, 1 or 2. */
type Draw = (below: number) => number;

/** The same numbers in the same order each time. */
function drawnFrom(seed: number): Draw {
  let last = seed + 1;
  const draw = (below: number) => {
    last = (last * 48_271) % 2_147_483_647;
    return last % below;
  };
  // Those that begin beside each other are alike for a while.
  draw(1);
  draw(1);
  return draw;
}

function oneOf<T>(draw: Draw, of: readonly T[]): T {
  return of[draw(of.length)];
}

/** Most of them. */
function someOf<T>(draw: Draw, of: readonly T[]): T[] {
  return of.filter(() => draw(5) > 0);
}

const BEANS = ['brazil', 'kenya', 'peru'];
const METHODS = ['espresso', 'v60', 'aeropress'];
const MILLS = ['comandante', 'niche', 'df64'];
const { SANREMO_YOU } = PreparationDeviceType;

function drawnMethod(
  draw: Draw,
  make: typeof espresso,
  uuid: string,
): Kitchen['methods'][number] {
  const own = drawnSettings(draw);
  const connectedPreparationDevice = {
    type: SANREMO_YOU,
    url: '',
    customParams: {
      stopWeightStart: oneOf(draw, ['fixed', 'bean', 'last']),
      brewStopAtWeightP1: oneOf(draw, [0, 30, 36]),
    },
  };
  return make({
    ...own,
    name: uuid,
    config: { uuid, unix_timestamp: 1 },
    use_custom_parameters: draw(2) > 0,
    tools: someOf(draw, [tool('tamper'), tool('scale')]),
    ...((uuid !== 'v60' && { connectedPreparationDevice }) as object),
  });
}

function drawnSettings(draw: Draw): Kitchen['settings'] {
  const all = settings(draw(3) > 0);
  const shown = Object.fromEntries(
    Object.entries(all.manage_parameters).map(([key, isOn]) => [
      key,
      isOn && (key === 'set_last_coffee_brew' || draw(6) > 0),
    ]),
  );
  return {
    ...all,
    manage_parameters: shown as never,
    default_last_coffee_parameters: list(someOf(draw, DRAFT_FIELDS)),
    repeat_coffee_parameters: repeats(someOf(draw, DRAFT_FIELDS), draw(2) > 0),
  };
}

function drawnBrew(draw: Draw, at: number): object {
  const made: Partial<DraftValues> = {
    bean: oneOf(draw, BEANS),
    method_of_preparation: oneOf(draw, METHODS),
    mill: oneOf(draw, MILLS),
    grind_size: oneOf(draw, ['', '12', '14', '14.0', '26']),
    mill_speed: oneOf(draw, [0, 90, 120]),
    mill_timer: oneOf(draw, [0, 8, 9]),
    grind_weight: oneOf(draw, [0, 15, 16, 18]),
    brew_temperature: oneOf(draw, [0, 92, 94, 96]),
    brew_quantity: oneOf(draw, [0, 250, 300]),
    brew_quantity_type: oneOf(draw, Object.values(BREW_QUANTITY_TYPES_ENUM)),
    pressure_profile: oneOf(draw, ['', '9 bar']),
    method_of_preparation_tools: oneOf(draw, [[], ['tamper']]),
  };
  const isStopped = made.method_of_preparation !== 'v60' && draw(3) > 0;
  const burr = made.mill === 'df64' && oneOf(draw, [undefined, 'ssp']);
  return {
    ...brewAt(at, made),
    ...(burr && { mill_burr: burr }),
    ...(isStopped && {
      preparationDeviceBrew: {
        type: SANREMO_YOU,
        params: {
          selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
          stopAtWeight: oneOf(draw, [0, 30, 40]),
        },
      },
    }),
  };
}

function drawnKitchen(draw: Draw): Kitchen {
  const SCALES = [
    { kind: 'text' },
    { kind: 'clicks', step: 1, min: 0, max: 60 },
    { kind: 'number', step: 0.5, min: 0, max: 50 },
  ] as const;
  const burrs = ['df64', 'ssp'].map((uuid) => ({
    name: uuid,
    archived: false,
    config: { uuid, unix_timestamp: 1 },
  }));
  return {
    settings: drawnSettings(draw),
    beans: BEANS.map((uuid) => bean(uuid)),
    methods: [
      drawnMethod(draw, espresso, 'espresso'),
      drawnMethod(draw, v60, 'v60'),
      drawnMethod(draw, espresso, 'aeropress'),
    ],
    mills: MILLS.map((uuid) =>
      mill(uuid, {
        grind_scale: oneOf(draw, SCALES),
        has_timer: draw(3) > 0,
        has_adjustable_speed: draw(3) > 0,
        burrs: uuid === 'df64' ? burrs : [],
      }),
    ),
    brews: Array.from(
      { length: draw(12) },
      (_, at) => drawnBrew(draw, 100 - at) as Record<string, unknown>,
    ),
  };
}

/** Something done in the form; `of` is what somebody has entered with it. */
interface Step {
  readonly of?: ChangedOf;
  readonly does: (brew: ChoosingBrew) => ChoosingBrew;
}

function drawnEntry(draw: Draw): Step {
  const typed: [TypedField, string][] = [
    ['grind_size', '14'],
    ['grind_size', '9'],
    ['grind_weight', '15'],
    ['brew_temperature', '92'],
    ['brew_quantity', '300'],
    ['mill_speed', '90'],
    ['mill_timer', '0:08'],
    ['pressure_profile', '6 bar'],
  ];
  if (draw(8) === 0) {
    return {
      of: 'stop',
      does: (brew) => (brew.stop === undefined ? brew : brew.stopsAt('38')),
    };
  }
  const [of, text] = oneOf(draw, typed);
  // Nobody can type where there is no field, or into the dose of several beans at once.
  return {
    of,
    does: (brew) =>
      of in brew.reads &&
      (of !== 'grind_weight' || !brew.entry.draft.values.bean_parts)
        ? brew.types(of, text)
        : brew,
  };
}

function drawnChoice(draw: Draw, brews: Kitchen['brews']): Step {
  const at = draw(2);
  const other = (of: readonly string[], now: string) =>
    of.filter((one) => one !== now)[at];
  const steps: Step['does'][] = [
    (brew) => brew.bean(other(BEANS, brew.entry.draft.values.bean)),
    (brew) => brew.method(methodAfter(brew)),
    (brew) => brew.method(methodAfter(brew)),
    (brew) => brew.mill(other(MILLS, brew.entry.draft.values.mill)),
    // The burrs that are in it, or the others.
    (brew) => brew.mill('df64', at > 0 ? 'ssp' : undefined),
    (brew) => {
      const { bean: first, bean_parts } = brew.entry.draft.values;
      if (bean_parts) {
        return brew.takesOut(at);
      }
      const both = brew.adds(other(BEANS, first));
      return 'grind_weight' in both.reads
        ? both.types('grind_weight', '7', 0).types('grind_weight', '5', 1)
        : both;
    },
    (brew) => {
      const same = brews.filter(
        ({ method_of_preparation }) =>
          method_of_preparation ===
          brew.entry.draft.values.method_of_preparation,
      );
      return same.length > 0 ? brew.source(same[at % same.length]) : brew;
    },
  ];
  const methodAfter = ({ entry }: ChoosingBrew) =>
    other(METHODS, entry.draft.values.method_of_preparation);
  return { does: oneOf(draw, steps) };
}

export interface Drawn {
  readonly stored: Kitchen;
  readonly way: BrewWay;
  /** The last one is a choice. */
  readonly steps: readonly Step[];
  readonly isBrewed: boolean;
}

export function drawnBrewing(seed: number): Drawn {
  const draw = drawnFrom(seed);
  const stored = drawnKitchen(draw);
  const { brews } = stored;
  const brew = brews[draw(Math.max(brews.length, 1))] as unknown as IBrew;
  const ways: BrewWay[] = [
    { by: 'new' },
    { by: 'method', method: oneOf(draw, METHODS) },
    { by: 'method', method: oneOf(draw, METHODS) },
    ...(brew
      ? ([
          { by: 'repeat', brew },
          { by: 'edit', brew },
        ] as const)
      : []),
  ];
  const before = Array.from({ length: draw(6) }, () =>
    draw(3) > 0 ? drawnEntry(draw) : drawnChoice(draw, brews),
  );
  return {
    stored,
    way: oneOf(draw, ways),
    steps: [...before, drawnChoice(draw, brews)],
    isBrewed: draw(6) === 0,
  };
}

/** What the form shows of a brew, and what it would store. */
export interface Shown {
  readonly texts: Readonly<Record<string, string>>;
  readonly stored: BrewToStore;
}

export function shownOf(brew: ChoosingBrew): Shown {
  return { texts: brew.reads, stored: brew.stores };
}

/** Plays it: the brew up to its last choice, and with that; without what was entered in one field. */
export function played(
  { stored, way, steps, isBrewed }: Drawn,
  without?: ChangedOf,
) {
  const done = steps.filter(({ of }) => of === undefined || of !== without);
  const brew = done
    .slice(0, -1)
    .reduce((now, { does }) => does(now), new ChoosingBrew(way, stored));
  if (isBrewed && !brew.entry.stored) {
    brew.brews({ beverage: 36 });
  }
  const { entry } = brew;
  const before = shownOf(brew);
  done.at(-1).does(brew);
  return { brew, before, entry, now: shownOf(brew) };
}

export type Played = ReturnType<typeof played>;

/** Not where nothing was chosen, or once more what was there. */
export function isChoice({ brew, entry }: Played): boolean {
  const { change } = brew.entry.draft;
  return change !== undefined && change !== entry.draft.change;
}
