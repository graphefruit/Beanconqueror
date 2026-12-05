import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IConfig } from '../../interfaces/objectConfig/iObjectConfig';
import { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IPreparationTool } from '../../interfaces/preparation/iPreparationTool';
import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';
import { isVessel, presetStyleOf, styleOf } from './preparation-type-rules';

/**
 * The one form of a preparation method, for adding, editing and duplicating,
 * as pure functions: what it starts with, what a type sets, and what "Save"
 * stores. Nothing here writes; the form saves the result through
 * `PreparationCommands`.
 */

/** "What do you record?": asked once when adding, never a lasting label. */
export type CapturePreset = 'minimal' | 'repeat' | 'all' | 'template';

/** What the form edits. */
export interface PreparationDraft {
  name: string;
  note: string;
  type: PREPARATION_TYPES;
  style_type: PREPARATION_STYLE_TYPE;
  /** The user chose the style himself; a new type then keeps it. */
  ownStyle: boolean;
  /** Archived tools are the ones not chosen; they stay for their brews. */
  tools: IPreparationTool[];
  /** Only when adding; undefined leaves the fields as they are. */
  preset: CapturePreset | undefined;
}

type FieldKey = keyof IManageBrewParameter;

/**
 * The fields a preset can switch, in the order of the brew form. Bean and
 * method are always recorded; `set_last_coffee_brew` is no field.
 */
export const FORM_FIELDS: readonly FieldKey[] = [
  'mill',
  'grind_size',
  'mill_speed',
  'mill_timer',
  'bean_weight_in',
  'grind_weight',
  'brew_quantity',
  'water',
  'brew_temperature',
  'vessel',
  'method_of_preparation_tool',
  'pressure_profile',
  'coffee_type',
  'brew_time',
  'coffee_first_drip_time',
  'coffee_blooming_time',
  'brew_temperature_time',
  'brew_beverage_quantity',
  'tds',
  'rating',
  'note',
  'coffee_concentration',
  'attachments',
  'set_custom_brew_time',
];

const ALWAYS: readonly FieldKey[] = ['bean_type', 'method_of_preparation'];

function presetSet(
  preset: Exclude<CapturePreset, 'template'>,
  style: PREPARATION_STYLE_TYPE,
): ReadonlySet<FieldKey> {
  const S = PREPARATION_STYLE_TYPE;
  const espresso = style === S.ESPRESSO;
  if (preset === 'all') {
    return new Set(
      FORM_FIELDS.filter(
        (key) =>
          !(espresso && key === 'coffee_blooming_time') &&
          !(style === S.POUR_OVER && key === 'coffee_first_drip_time'),
      ),
    );
  }
  const essentials: FieldKey[] = espresso
    ? ['brew_beverage_quantity']
    : style === S.PERCOLATION
      ? ['brew_quantity']
      : ['brew_quantity', 'brew_temperature'];
  essentials.push(
    'mill',
    'grind_size',
    'grind_weight',
    'brew_time',
    'rating',
    'note',
  );
  if (preset === 'repeat') {
    essentials.push(
      ...((espresso
        ? [
            'bean_weight_in',
            'method_of_preparation_tool',
            'pressure_profile',
            'coffee_first_drip_time',
            'brew_temperature',
            'water',
          ]
        : [
            'method_of_preparation_tool',
            'water',
            'vessel',
            'brew_beverage_quantity',
            ...(style === S.FULL_IMMERSION ? [] : ['coffee_blooming_time']),
          ]) as FieldKey[]),
    );
  }
  return new Set(essentials);
}

/**
 * The fields a preset records for a style, in the order of the form:
 * espresso without bloom, pour-over without first drip. None for
 * "As template", which keeps following the template.
 */
export function presetFields(
  preset: CapturePreset,
  style: PREPARATION_STYLE_TYPE,
): FieldKey[] {
  if (preset === 'template') {
    return [];
  }
  const set = presetSet(preset, style);
  return FORM_FIELDS.filter((key) => set.has(key));
}

/** The form of a new method of `type`, named as the type is in the language. */
export function newPreparationDraft(
  type: PREPARATION_TYPES,
  name: string,
): PreparationDraft {
  return {
    name,
    note: '',
    type,
    style_type: presetStyleOf(type),
    ownStyle: false,
    tools: [],
    preset: 'minimal',
  };
}

/**
 * The form of a stored method, or of a copy from `duplicatePreparation`:
 * the same fields in the same order for both.
 */
export function preparationDraft(
  preparation: DeepReadonly<IPreparation>,
): PreparationDraft {
  return {
    name: preparation.name,
    note: preparation.note,
    type: preparation.type,
    style_type: styleOf(preparation),
    ownStyle: styleOf(preparation) !== presetStyleOf(preparation.type),
    tools: structuredClone(preparation.tools) as IPreparationTool[],
    preset: undefined,
  };
}

/**
 * The draft with another type: picture, suggestions and field names follow
 * the type through its style, unless the user chose the style himself.
 * Name, note, tools and fields stay.
 */
export function withType(
  draft: PreparationDraft,
  type: PREPARATION_TYPES,
): PreparationDraft {
  return {
    ...draft,
    type,
    style_type: draft.ownStyle ? draft.style_type : presetStyleOf(type),
  };
}

/** Whether closing the form would lose input: it then asks first. */
export function draftChanged(
  draft: PreparationDraft,
  initial: PreparationDraft,
): boolean {
  return JSON.stringify(draft) !== JSON.stringify(initial);
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * The draft with the tool chip `name` pressed or released. A new name adds a
 * tool (`newConfig`); a tool added in this form goes again; a stored one is
 * archived and brought back, so the brews that name it keep it.
 */
export function toggledTool(
  draft: PreparationDraft,
  name: string,
  storedIds: ReadonlySet<string>,
  newConfig: () => IConfig,
): PreparationDraft {
  if (name.trim() === '') {
    return draft;
  }
  const index = draft.tools.findIndex((tool) => sameName(tool.name, name));
  if (index < 0) {
    return {
      ...draft,
      tools: [
        ...draft.tools,
        { name: name.trim(), archived: false, config: newConfig() },
      ],
    };
  }
  const tool = draft.tools[index];
  const tools = [...draft.tools];
  if (storedIds.has(tool.config.uuid)) {
    tools[index] = { ...tool, archived: !tool.archived };
  } else {
    tools.splice(index, 1);
  }
  return { ...draft, tools };
}

/**
 * Tool names to offer as chips: the current tools of other methods of the
 * same style, once each, without pots and carafes, which are the vessel of
 * a brew, and without those the method has.
 */
export function toolSuggestions(
  style: PREPARATION_STYLE_TYPE,
  preparations: readonly {
    readonly type: PREPARATION_TYPES;
    readonly style_type?: PREPARATION_STYLE_TYPE;
    readonly tools: readonly Pick<IPreparationTool, 'name' | 'archived'>[];
  }[],
  own: readonly Pick<IPreparationTool, 'name'>[],
): string[] {
  const names: string[] = [];
  for (const preparation of preparations) {
    if (styleOf(preparation) !== style) {
      continue;
    }
    for (const tool of preparation.tools) {
      const taken = [...own, ...names.map((name) => ({ name }))];
      if (
        !tool.archived &&
        tool.name.trim() !== '' &&
        !isVessel(tool.name) &&
        !taken.some((other) => sameName(other.name, tool.name))
      ) {
        names.push(tool.name.trim());
      }
    }
  }
  return names;
}

/** Up to this many offered tools show as chips; more as one row with a sheet. */
export const TOOL_CHIPS_MAX = 6;

/** How the form offers `offered` tools: chips, or one row "4 of 10: …". */
export function toolLayout(offered: number): 'chips' | 'row' {
  return offered <= TOOL_CHIPS_MAX ? 'chips' : 'row';
}

/** The row of many tools: how many are chosen of all offered, and which. */
export function toolSummary(
  tools: readonly Pick<IPreparationTool, 'name' | 'archived'>[],
  suggestions: readonly string[],
): { chosen: number; offered: number; names: string[] } {
  const names = tools.filter((tool) => !tool.archived).map((tool) => tool.name);
  return {
    chosen: names.length,
    offered: tools.length + suggestions.length,
    names,
  };
}

/** The field sets of the template that own fields start from. */
export type FieldTemplate = DeepReadonly<
  Pick<
    ISettings,
    | 'manage_parameters'
    | 'default_last_coffee_parameters'
    | 'visible_list_view_parameters'
    | 'repeat_coffee_parameters'
    | 'brew_order'
  >
>;

/**
 * The fields of a preset as own fields: all sets of the template, with the
 * fields of the form switched by the preset. Only fields the template has
 * are written; "As template" only follows the template.
 */
function presetParameters(
  preset: CapturePreset,
  style: PREPARATION_STYLE_TYPE,
  template: FieldTemplate,
): Partial<IPreparation> {
  if (preset === 'template') {
    return { use_custom_parameters: false };
  }
  // Only the sets: the template may be the whole settings.
  const sets = structuredClone({
    manage_parameters: template.manage_parameters,
    default_last_coffee_parameters: template.default_last_coffee_parameters,
    visible_list_view_parameters: template.visible_list_view_parameters,
    repeat_coffee_parameters: template.repeat_coffee_parameters,
    brew_order: template.brew_order,
  }) as Pick<IPreparation, keyof FieldTemplate>;
  const manage = sets.manage_parameters as unknown as Record<string, boolean>;
  const on = presetSet(preset, style);
  for (const key of [...FORM_FIELDS, ...ALWAYS]) {
    if (Object.hasOwn(manage, key)) {
      manage[key] = ALWAYS.includes(key) || on.has(key);
    }
  }
  return { ...sets, use_custom_parameters: true };
}

/**
 * The method "Save" stores: `base` (the stored method, a copy, or a new
 * method) with the fields of the form, so fields the form does not show stay
 * as they are. A preset chosen when adding sets the own fields once from
 * `template`.
 */
export function savedPreparation(
  draft: PreparationDraft,
  base: DeepReadonly<IPreparation>,
  template: FieldTemplate,
): IPreparation {
  return {
    ...(structuredClone(base) as IPreparation),
    name: draft.name.trim(),
    note: draft.note,
    type: draft.type,
    style_type: draft.style_type,
    tools: structuredClone(draft.tools),
    ...(draft.preset === undefined
      ? {}
      : presetParameters(draft.preset, draft.style_type, template)),
  };
}
