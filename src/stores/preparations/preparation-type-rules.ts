import { ConnectedPreparationDevice } from '../../classes/preparationDevice/connectedPreparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { nameMatches } from '../core/name-match';
import { DeepReadonly } from '../core/read-only';

/**
 * The types of a preparation method as the type grid shows them, and what a
 * type sets, as pure functions. The visible group of a type is a style;
 * pots and own methods show under "Pot & machine" while the style a new
 * method of their type starts with stays the one of `presetStyleOf`.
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
  // A stored style may be empty.
  return preparation.style_type || presetStyleOf(preparation.type);
}

const PRESET_STYLES: Partial<Record<string, PREPARATION_STYLE_TYPE>> = {
  [T.CUSTOM_PREPARATION]: S.ESPRESSO,
  [T.PORTAFILTER]: S.ESPRESSO,
  [T.BIALETTI]: S.PERCOLATION,
  [T.V60]: S.POUR_OVER,
  [T.CHEMEX]: S.POUR_OVER,
  [T.AEROPRESS]: S.FULL_IMMERSION,
  [T.KALITA_WAVE]: S.POUR_OVER,
  [T.TURKISH]: S.FULL_IMMERSION,
  [T.AEROPRESS_INVERTED]: S.FULL_IMMERSION,
  [T.DRIPPER]: S.POUR_OVER,
  [T.DELTER_PRESS]: S.POUR_OVER,
  [T.COLD_BREW]: S.FULL_IMMERSION,
  [T.BLUE_DRIPPER]: S.POUR_OVER,
  [T.FRENCH_PRESS]: S.FULL_IMMERSION,
  [T.GINA]: S.POUR_OVER,
  [T.KONO]: S.POUR_OVER,
  [T.CAFELAT]: S.ESPRESSO,
  [T.ORIGAMI]: S.POUR_OVER,
  [T.OREA]: S.POUR_OVER,
  [T.FLAIR]: S.ESPRESSO,
  [T.HAND_LEVER]: S.ESPRESSO,
  [T.COLD_DRIP]: S.PERCOLATION,
  [T.APRIL_BREWER]: S.POUR_OVER,
  [T.ESPRO_BLOOM]: S.POUR_OVER,
  [T.FELLOW_STAGG]: S.POUR_OVER,
  [T.HSIAO_50]: S.POUR_OVER,
  [T.KARLSBADER_KANNE]: S.POUR_OVER,
  [T.MOCCA_MASTER]: S.PERCOLATION,
  [T.SIPHON]: S.FULL_IMMERSION,
  [T.CAFEC_FLOWER]: S.POUR_OVER,
  [T.DECEMBER_DRIPPER]: S.POUR_OVER,
  [T.DECENT_ESPRESSO]: S.ESPRESSO,
  [T.HARIO_SWITCH]: S.FULL_IMMERSION,
  [T.HARIO_WOODNECK]: S.POUR_OVER,
  [T.RATIO_SIX_COFFEE_BREWER]: S.PERCOLATION,
  [T.ROK]: S.ESPRESSO,
  [T.TORNADO_DUO]: S.POUR_OVER,
  [T.TRICOLATE]: S.POUR_OVER,
  [T.XBLOOM]: S.POUR_OVER,
  [T.METICULOUS]: S.ESPRESSO,
  [T.XENIA]: S.ESPRESSO,
  [T.SANREMO_YOU]: S.ESPRESSO,
  [T.GAGGIUINO]: S.ESPRESSO,
  [T.MOVE2]: S.ESPRESSO,
  [T.GAGGIMATE]: S.ESPRESSO,
  [T.CLEVER_DRIPPER]: S.FULL_IMMERSION,
  [T.FILTER_MACHINE]: S.PERCOLATION,
};

const ICONS: Partial<Record<string, string>> = {
  [T.BIALETTI]: 'beanconqueror-preparation-bialetti',
  [T.V60]: 'beanconqueror-preparation-v60',
  [T.CHEMEX]: 'beanconqueror-preparation-chemex',
  [T.AEROPRESS]: 'beanconqueror-preparation-aeropress',
  [T.KALITA_WAVE]: 'beanconqueror-preparation-kalita-wave',
  [T.PORTAFILTER]: 'beanconqueror-preparation-portafilter',
  [T.FRENCH_PRESS]: 'beanconqueror-preparation-frenchpress',
  [T.TURKISH]: 'beanconqueror-preparation-turkish',
  [T.AEROPRESS_INVERTED]: 'beanconqueror-preparation-aeropress-inverted',
  [T.DRIPPER]: 'beanconqueror-preparation-dripper',
  [T.MELITTA]: 'beanconqueror-preparation-dripper',
  [T.CLEVER_DRIPPER]: 'beanconqueror-preparation-dripper',
  [T.DELTER_PRESS]: 'beanconqueror-preparation-delter-press',
  [T.COLD_BREW]: 'beanconqueror-preparation-cold-brew',
  [T.BLUE_DRIPPER]: 'beanconqueror-preparation-blue-dripper',
  [T.GINA]: 'beanconqueror-preparation-gina',
  [T.KONO]: 'beanconqueror-preparation-kono',
  [T.ORIGAMI]: 'beanconqueror-preparation-origami',
  [T.CAFELAT]: 'beanconqueror-preparation-cafelat',
  [T.OREA]: 'beanconqueror-preparation-orea',
  [T.FLAIR]: 'beanconqueror-preparation-flair',
  [T.HAND_LEVER]: 'beanconqueror-preparation-hand-lever',
  [T.COLD_DRIP]: 'beanconqueror-preparation-cold-drip',
  [T.APRIL_BREWER]: 'beanconqueror-preparation-april-brewer',
  [T.ESPRO_BLOOM]: 'beanconqueror-preparation-espro-bloom',
  [T.FELLOW_STAGG]: 'beanconqueror-preparation-fellow-stagg',
  [T.HSIAO_50]: 'beanconqueror-preparation-hsiao-50',
  [T.KARLSBADER_KANNE]: 'beanconqueror-preparation-karlsbader-kanne',
  [T.MOCCA_MASTER]: 'beanconqueror-preparation-mocca-master',
  [T.FILTER_MACHINE]: 'beanconqueror-preparation-mocca-master',
  [T.SIPHON]: 'beanconqueror-preparation-siphon',
  [T.CAFEC_FLOWER]: 'beanconqueror-preparation-cafec-flower',
  [T.DECEMBER_DRIPPER]: 'beanconqueror-preparation-december-dripper',
  [T.DECENT_ESPRESSO]: 'beanconqueror-preparation-decent-espresso',
  [T.HARIO_SWITCH]: 'beanconqueror-preparation-hario-switch',
  [T.HARIO_WOODNECK]: 'beanconqueror-preparation-hario-woodneck',
  [T.RATIO_SIX_COFFEE_BREWER]:
    'beanconqueror-preparation-ratio-six-coffee-brewer',
  [T.ROK]: 'beanconqueror-preparation-rok',
  [T.TORNADO_DUO]: 'beanconqueror-preparation-tornado-duo',
  [T.TRICOLATE]: 'beanconqueror-preparation-tricolate',
  [T.XBLOOM]: 'beanconqueror-preparation-xbloom',
  [T.METICULOUS]: 'beanconqueror-preparation-meticulous',
  [T.SANREMO_YOU]: 'beanconqueror-preparation-sanremo-you',
  [T.XENIA]: 'beanconqueror-preparation-xenia',
  [T.GAGGIUINO]: 'beanconqueror-preparation-gaggiuino',
  [T.MOVE2]: 'beanconqueror-preparation-move2',
  [T.GAGGIMATE]: 'beanconqueror-preparation-gaggimate',
};

/** The style a new method of `type` starts with; pour-over for one not listed. */
export function presetStyleOf(type: string): PREPARATION_STYLE_TYPE {
  return PRESET_STYLES[type] ?? S.POUR_OVER;
}

/** The icon of a type; the one of an own method for a type not listed. */
export function preparationIcon(type: string): string {
  return ICONS[type] ?? 'beanconqueror-preparation-custom';
}

/**
 * Every type, each in one group: the drawn ones in their order, the others
 * of the enum after them in the group of their style, and the own method
 * always last, so no stored type goes missing from the grid.
 */
const ALL_GROUPS: readonly TypeGroup[] = (() => {
  const drawn = new Set(DRAWN.flatMap((group) => group.types));
  const others = Object.values(T).filter((type) => !drawn.has(type));
  return DRAWN.map(({ group, types }) => {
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
})();

/** The types behind a feature switch, offered only while it is on. */
const SWITCHED_TYPES: readonly string[] = [T.SANREMO_YOU, T.MOVE2];

/**
 * Whether a method of this type can be added or chosen in the edit form:
 * always, unless it is behind a feature switch that is not on.
 */
export function isPreparationTypeOffered(
  type: string,
  features: Readonly<Record<string, boolean>>,
): boolean {
  return !SWITCHED_TYPES.includes(type) || features[type] === true;
}

/**
 * The groups of the type grid with the types that can be chosen; a type
 * behind a feature switch that is off is left out, a group without types
 * too.
 */
export function typeGroups(
  features: Readonly<Record<string, boolean>>,
): TypeGroup[] {
  return ALL_GROUPS.map(({ group, types }) => ({
    group,
    types: types.filter((type) => isPreparationTypeOffered(type, features)),
  })).filter((group) => group.types.length > 0);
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

/** The name of a method; one without a name is called by its type. */
export function methodName(
  method: { readonly name?: string; readonly type: string },
  translate: (key: string) => string,
): string {
  return method.name?.trim() || translate(typeNameKey(method.type));
}

/**
 * The groups with the types whose name, as `nameOf` gives it in the
 * language, has a word starting with `query`; all for an empty query. Where the
 * name of a group matches, as `groupNameOf` gives it, all its types belong to it.
 */
export function typesMatching(
  groups: readonly TypeGroup[],
  query: string,
  nameOf: (type: PREPARATION_TYPES) => string,
  groupNameOf: (group: PREPARATION_STYLE_TYPE) => string,
): readonly TypeGroup[] {
  if (query.trim() === '') {
    return groups;
  }
  return groups
    .map(({ group, types }) => ({
      group,
      types: nameMatches(groupNameOf(group), query)
        ? types
        : types.filter((type) => nameMatches(nameOf(type), query)),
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
