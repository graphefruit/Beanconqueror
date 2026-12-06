import { Preparation } from '../../classes/preparation/preparation';
import { ConnectedPreparationDevice } from '../../classes/preparationDevice/connectedPreparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../core/read-only';
import { nameMatches } from '../mills/mill-models';
import { isPreparationTypeOffered } from './preparation-rules';

/**
 * The types of a preparation method as the type grid shows them, and what a
 * type sets, as pure functions. The visible group of a type is a style;
 * pots and own methods show under "Pot & machine" while the style a new
 * method of their type starts with stays the one of `getPresetStyleType`.
 */

const S = PREPARATION_STYLE_TYPE;
const T = PREPARATION_TYPES;

/** A group of the type grid, its types in the order shown. */
export interface TypeGroup {
  readonly group: PREPARATION_STYLE_TYPE;
  readonly types: readonly PREPARATION_TYPES[];
}

/** The types the concept draws, per group in its order. */
const DRAWN: readonly TypeGroup[] = [
  {
    group: S.POUR_OVER,
    types: [
      T.V60,
      T.KALITA_WAVE,
      T.ORIGAMI,
      T.CHEMEX,
      T.MELITTA,
      T.FELLOW_STAGG,
      T.KONO,
      T.APRIL_BREWER,
      T.OREA,
      T.BLUE_DRIPPER,
      T.TRICOLATE,
      T.XBLOOM,
    ],
  },
  {
    group: S.FULL_IMMERSION,
    types: [
      T.AEROPRESS,
      T.FRENCH_PRESS,
      T.CLEVER_DRIPPER,
      T.HARIO_SWITCH,
      T.SIPHON,
      T.COLD_BREW,
    ],
  },
  {
    group: S.ESPRESSO,
    types: [
      T.PORTAFILTER,
      T.FLAIR,
      T.CAFELAT,
      T.HAND_LEVER,
      T.SANREMO_YOU,
      T.MOVE2,
      T.METICULOUS,
      T.XENIA,
      T.GAGGIUINO,
      T.GAGGIMATE,
    ],
  },
  {
    group: S.PERCOLATION,
    types: [
      T.BIALETTI,
      T.FILTER_MACHINE,
      T.MOCCA_MASTER,
      T.RATIO_SIX_COFFEE_BREWER,
      T.KARLSBADER_KANNE,
      T.TURKISH,
      T.CUSTOM_PREPARATION,
    ],
  },
];

/** The style of a method; an old one without a stored style has the one of its type. */
export function styleOf(preparation: {
  readonly style_type?: PREPARATION_STYLE_TYPE;
  readonly type: PREPARATION_TYPES;
}): PREPARATION_STYLE_TYPE {
  return preparation.style_type ?? presetStyleOf(preparation.type);
}

/** The style a new method of `type` starts with. */
export function presetStyleOf(type: PREPARATION_TYPES): PREPARATION_STYLE_TYPE {
  const preparation = new Preparation();
  preparation.type = type;
  return preparation.getPresetStyleType();
}

let allGroups: readonly TypeGroup[] | undefined;

/**
 * Every type, each in one group: the drawn ones in their order, the others
 * of the enum after them in the group of their style, and the own method
 * always last, so no stored type goes missing from the grid. Built on first
 * use, as `Preparation` is not loaded yet while this module is.
 */
function groupsOfAllTypes(): readonly TypeGroup[] {
  if (allGroups) {
    return allGroups;
  }
  const drawn = new Set(DRAWN.flatMap((group) => group.types));
  const others = Object.values(T).filter((type) => !drawn.has(type));
  allGroups = DRAWN.map(({ group, types }) => {
    const own = types.filter((type) => type !== T.CUSTOM_PREPARATION);
    const last = types.length === own.length ? [] : [T.CUSTOM_PREPARATION];
    return {
      group,
      types: [
        ...own,
        ...others.filter((type) => presetStyleOf(type) === group),
        ...last,
      ],
    };
  });
  return allGroups;
}

/**
 * The groups of the type grid with the types that can be chosen; a type
 * behind a feature switch that is off is left out, a group without types
 * too.
 */
export function typeGroups(
  features: Readonly<Record<string, boolean>>,
): TypeGroup[] {
  return groupsOfAllTypes()
    .map(({ group, types }) => ({
      group,
      types: types.filter((type) => isPreparationTypeOffered(type, features)),
    }))
    .filter((group) => group.types.length > 0);
}

/**
 * The key of the name of a type; an unknown type, as of a newer app, is
 * named as an own method. Only the name: its stored type stays.
 */
export function typeNameKey(type: string): string {
  return (Object.values(T) as string[]).includes(type)
    ? `PREPARATION_TYPE_${type}`
    : `PREPARATION_TYPE_${T.CUSTOM_PREPARATION}`;
}

/** The group a type shows in; an unknown type, as of a newer app, under pour-over. */
export function groupOfType(type: string): PREPARATION_STYLE_TYPE {
  return (
    groupsOfAllTypes().find((group) =>
      (group.types as readonly string[]).includes(type),
    )?.group ?? S.POUR_OVER
  );
}

/**
 * The groups with the types whose name, as `nameOf` gives it in the
 * language, has a word starting with `query`; all for an empty query.
 */
export function typesMatching(
  groups: readonly TypeGroup[],
  query: string,
  nameOf: (type: PREPARATION_TYPES) => string,
): readonly TypeGroup[] {
  if (query.trim() === '') {
    return groups;
  }
  return groups
    .map(({ group, types }) => ({
      group,
      types: types.filter((type) => nameMatches(nameOf(type), query)),
    }))
    .filter((group) => group.types.length > 0);
}

/** How the app reaches a machine type: shown under its name in the grid. */
export type MachineLink = 'wifi' | 'bluetooth' | 'import';

const MACHINE_LINKS: Partial<Record<string, MachineLink>> = {
  [T.SANREMO_YOU]: 'wifi',
  [T.METICULOUS]: 'wifi',
  [T.XENIA]: 'wifi',
  [T.MOVE2]: 'bluetooth',
  [T.GAGGIUINO]: 'import',
  [T.GAGGIMATE]: 'import',
};

/** How a machine of `type` is reached; undefined for a type that is no machine. */
export function machineLink(type: string): MachineLink | undefined {
  return MACHINE_LINKS[type];
}

/** Words for a pot or carafe, which is the vessel of a brew, not a tool. */
const VESSEL_WORDS = ['kanne', 'karaffe', 'carafe', 'decanter', 'jug'];

/** Whether a tool name names a pot or carafe; they are never suggested as tools. */
export function isVessel(name: string): boolean {
  const lower = name.toLowerCase();
  return VESSEL_WORDS.some((word) => lower.includes(word));
}

/**
 * A copy of `source` to add as a new method under `name`: type, style,
 * tools, own fields and note. No machine, as two methods on one connection
 * would conflict, no photos and no archive mark. The copy and each tool get
 * ids of their own (`newUuid`), so the brews stay with the source; the
 * storage gives the copy its uuid when it is added.
 */
export function duplicatePreparation(
  source: DeepReadonly<IPreparation>,
  name: string,
  newUuid: () => string,
): IPreparation {
  const copy = structuredClone(source) as IPreparation;
  copy.name = name;
  copy.config = { uuid: '', unix_timestamp: 0 };
  copy.finished = false;
  copy.attachments = [];
  copy.connectedPreparationDevice = { ...new ConnectedPreparationDevice() };
  copy.tools = copy.tools.map((tool) => ({
    ...tool,
    config: { uuid: newUuid(), unix_timestamp: tool.config.unix_timestamp },
  }));
  return copy;
}
