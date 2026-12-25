import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import type { IManageBrewParameter } from '../../../interfaces/parameter/iManageBrewParameter';
import { DRAFT_FIELDS, DraftField, DraftValues } from '../brew-draft';
import type { BrewEntry } from '../brew-entry';
import {
  BrewWay,
  OpenedEntry,
  openEntry,
  OpenSources,
} from '../brew-entry-open-rules';
import {
  BREW_ORDER_FIELDS,
  DEFAULT_BREW_FIELD_ORDER,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import { prefillIndex } from '../brew-prefill-index';

type Settings = OpenSources['settings'];
type Method = OpenSources['methods'][number];
type Bean = OpenSources['beans'][number];
type Mill = OpenSources['mills'][number];
type Lists = Settings['default_last_coffee_parameters'];

/** What somebody has stored who brews; each entry is called as its uuid. */
export interface Kitchen {
  readonly settings: Settings;
  readonly beans: readonly Bean[];
  readonly methods: readonly Method[];
  readonly mills: readonly Mill[];
  readonly brews: readonly Record<string, unknown>[];
}

/** A list of switches with these on. */
export function list(on: readonly DraftField[] = DRAFT_FIELDS): Lists {
  return Object.fromEntries(
    DRAFT_FIELDS.map((field) => [field, on.includes(field)]),
  ) as unknown as Lists;
}

/** The same for repeating; `active` counts at a method with fields of its own. */
export function repeats(on?: readonly DraftField[], active = false) {
  return { ...list(on), repeat_coffee_active: active };
}

/** Every field is in the form, and each of them comes along; `prefills` is the main switch. */
function switches(prefills: boolean) {
  return {
    manage_parameters: {
      ...Object.fromEntries(BREW_ORDER_FIELDS.map((field) => [field, true])),
      set_last_coffee_brew: prefills,
    } as unknown as IManageBrewParameter,
    default_last_coffee_parameters: list(),
    repeat_coffee_parameters: repeats(),
    brew_order: writtenBrewOrder(
      DEFAULT_BREW_FIELD_ORDER,
    ) as unknown as Settings['brew_order'],
  };
}

const BY_NAME = {
  sort_after: PREPARATION_SORT_AFTER.NAME,
  sort_order: PREPARATION_SORT_ORDER.ASCENDING,
};

export function settings(
  prefills: boolean,
  changes: Partial<Settings> = {},
): Settings {
  return {
    ...switches(prefills),
    brew_milliseconds: true,
    preparation_sort: { OPEN: BY_NAME, ARCHIVED: BY_NAME },
    ...changes,
  };
}

export function bean(uuid: string, finished = false): Bean {
  return { name: uuid, finished, config: { uuid } } as Bean;
}

export function mill(uuid: string, changes: Partial<Mill> = {}): Mill {
  return {
    name: uuid,
    finished: false,
    config: { uuid, unix_timestamp: 1 },
    has_timer: true,
    has_adjustable_speed: true,
    burrs: [],
    ...changes,
  } as Mill;
}

export function tool(uuid: string, archived = false): Method['tools'][number] {
  return { name: uuid, archived, config: { uuid, unix_timestamp: 1 } };
}

function method(
  uuid: string,
  style_type: PREPARATION_STYLE_TYPE,
  type: PREPARATION_TYPES,
  { prefills = false, ...changes }: MethodChanges,
): Method {
  return {
    ...switches(prefills),
    name: uuid,
    note: '',
    type,
    style_type,
    finished: false,
    config: { uuid },
    use_custom_parameters: false,
    tools: [],
    ...changes,
  } as Method;
}

type MethodChanges = Partial<Method> & { readonly prefills?: boolean };

export function espresso(changes: MethodChanges = {}): Method {
  const { ESPRESSO } = PREPARATION_STYLE_TYPE;
  return method('espresso', ESPRESSO, PREPARATION_TYPES.PORTAFILTER, changes);
}

export function v60(changes: MethodChanges = {}): Method {
  const { POUR_OVER } = PREPARATION_STYLE_TYPE;
  return method('v60', POUR_OVER, PREPARATION_TYPES.V60, changes);
}

/** A stored brew that was made at this time, which it is called by. */
export function brewAt(
  at: number,
  fields: Partial<DraftValues>,
): Record<string, unknown> {
  // Also of the values of another one it is a brew of its own.
  return { ...fields, config: { uuid: `at ${at}`, unix_timestamp: at } };
}

/** Each bean once with each method, on a grinder for each; the last one is of Kenya with the V60. */
export const BREWS = [
  brewAt(10, {
    bean: 'brazil',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_size: '13',
    grind_weight: 17,
    brew_temperature: 92,
  }),
  brewAt(20, {
    bean: 'brazil',
    method_of_preparation: 'v60',
    mill: 'comandante',
    grind_size: '24',
    grind_weight: 15,
    brew_temperature: 94,
    brew_quantity: 250,
  }),
  brewAt(30, {
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_size: '14',
    grind_weight: 18,
    brew_temperature: 93,
  }),
  brewAt(40, {
    bean: 'kenya',
    method_of_preparation: 'v60',
    mill: 'comandante',
    grind_size: '26',
    grind_weight: 16,
    brew_temperature: 96,
    brew_quantity: 260,
  }),
];

/** Brazil, espresso and Comandante stand first in their lists. Prefilling is on for everything. */
export function kitchen(changes: Partial<Kitchen> = {}): Kitchen {
  return {
    settings: settings(true),
    beans: [bean('brazil'), bean('kenya')],
    methods: [espresso(), v60()],
    mills: [mill('comandante'), mill('niche')],
    brews: BREWS,
    ...changes,
  };
}

/** What the rules are asked with. The list of beans is sorted by name, and none is frozen. */
export function sourcesOf(
  { brews, ...stored }: Kitchen,
  changes: Partial<OpenSources> = {},
): OpenSources {
  const index = prefillIndex(brews);
  return {
    uuid: 'new brew',
    ...stored,
    asListed: (open) => open,
    methodUsage: () => new Map(),
    index: () => index,
    vesselOf: () => '',
    machineOf: () => undefined,
    atMachine: () => ({}),
    curveOf: () => undefined,
    ...changes,
  };
}

/** "+", with nothing put aside. */
export const NEW: BrewWay = { by: 'new' };

export function open(
  way: BrewWay = NEW,
  stored: Kitchen = kitchen(),
  changes: Partial<OpenSources> = {},
): OpenedEntry {
  return openEntry(way, sourcesOf(stored, changes));
}

/** Beans, method and grinder, then grind size, dose, temperature and water, as far as there are any. */
export function written({ draft }: BrewEntry): string {
  const { values } = draft;
  const beans = values.bean_parts?.map(
    (part) => `${part.bean} ${part.grind_weight} g`,
  );
  const chosen = [
    beans?.join(' + ') ?? values.bean,
    values.method_of_preparation,
    values.mill,
  ];
  const recipe = [
    values.grind_size,
    values.grind_weight && `${values.grind_weight} g`,
    values.brew_temperature && `${values.brew_temperature} °C`,
    values.brew_quantity && `${values.brew_quantity} g of water`,
  ].filter(Boolean);
  return `${chosen.join(', ')}: ${recipe.join(', ') || 'nothing'}`;
}
