import { isEqual, isMatch } from 'lodash';

import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { AppText } from '../../interfaces/i18n/appText';
import { IConfig } from '../../interfaces/objectConfig/iObjectConfig';
import { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IPreparationTool } from '../../interfaces/preparation/iPreparationTool';
import { ISettings } from '../../interfaces/settings/iSettings';
import {
  brewFieldSummary,
  BrewFieldSummary,
} from '../brews/brew-field-summary-rules';
import { pluralKey } from '../core/plural-key';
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
  /** Only when adding: the fields as changed on their page, instead of the preset's. */
  fields?: OwnFields;
}

type FieldKey = keyof IManageBrewParameter;

/**
 * The fields a preset can switch, in the order of the brew form. Bean and
 * method are always recorded; `set_last_coffee_brew` is no field.
 */
const FORM_FIELDS: readonly FieldKey[] = [
  'mill',
  'grind_size',
  'mill_speed',
  'mill_feed',
  'mill_timer',
  'bean_weight_in',
  'grind_weight',
  'brew_quantity',
  'target_weight',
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
          // It says nothing of what it measures, so nobody gets it unasked.
          key !== 'brew_temperature_time' &&
          // Few grinders have it, so that nobody gets it unasked either.
          key !== 'mill_feed' &&
          // What somebody wants is nothing to measure.
          key !== 'target_weight' &&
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

/** The presets of "What do you record?" in the order shown. */
export const CAPTURE_PRESETS: readonly CapturePreset[] = [
  'minimal',
  'repeat',
  'all',
  'template',
];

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
 * Tool names to suggest, best first: the current tools of other methods of
 * the same style, once each, without pots and carafes, which are the vessel
 * of a brew, and without those the method has. A tool used in more brews
 * (`uses`, brews by tool uuid) comes first, then one more methods have; a
 * name written in several ways takes the way used most.
 */
export function toolSuggestions(
  style: PREPARATION_STYLE_TYPE,
  preparations: readonly {
    readonly type: PREPARATION_TYPES;
    readonly style_type?: PREPARATION_STYLE_TYPE;
    readonly tools: readonly Pick<
      IPreparationTool,
      'name' | 'archived' | 'config'
    >[];
  }[],
  own: readonly Pick<IPreparationTool, 'name'>[],
  uses: ReadonlyMap<string, number>,
): string[] {
  const byName = new Map<
    string,
    { brews: number; methods: number; spellings: Map<string, number> }
  >();
  for (const preparation of preparations) {
    if (styleOf(preparation) !== style) {
      continue;
    }
    for (const tool of preparation.tools) {
      const name = tool.name.trim();
      if (
        tool.archived ||
        name === '' ||
        isVessel(name) ||
        own.some((other) => sameName(other.name, name))
      ) {
        continue;
      }
      const key = name.toLowerCase();
      const brews = uses.get(tool.config.uuid) ?? 0;
      const entry = byName.get(key) ?? {
        brews: 0,
        methods: 0,
        spellings: new Map<string, number>(),
      };
      entry.brews += brews;
      entry.methods += 1;
      entry.spellings.set(name, (entry.spellings.get(name) ?? 0) + brews);
      byName.set(key, entry);
    }
  }
  return [...byName.values()]
    .sort((a, b) => b.brews - a.brews || b.methods - a.methods)
    .map(({ spellings }) =>
      [...spellings].reduce((best, next) => (next[1] > best[1] ? next : best)),
    )
    .map(([name]) => name);
}

/** A chip of a tool: pressed while the method has it. */
export interface ToolChip {
  readonly name: string;
  readonly pressed: boolean;
}

/** The chips: the tools of the method in their order. */
export function toolChips(
  tools: readonly Pick<IPreparationTool, 'name' | 'archived'>[],
): ToolChip[] {
  return tools.map((tool) => ({ name: tool.name, pressed: !tool.archived }));
}

/** The suggested tools as chips, each with what a screen reader says. */
export function suggestionChips(
  names: readonly string[],
  t: AppText,
): { name: string; say: string }[] {
  return names.map((name) => ({
    name,
    say: t('PREPARATION_FORM_TOOLS_SUGGESTION_SAY', { name }),
  }));
}

/** The label of the suggestions, for the method by its name or else its type. */
export function suggestionsLabel(
  name: string,
  typeName: string,
  t: AppText,
): string {
  return t('PREPARATION_FORM_TOOLS_SUGGESTED', {
    name: name.trim() || typeName,
  });
}

/** A tool in the sheet of tools, with its brews; a suggestion has none. */
export interface SheetTool {
  readonly name: string;
  readonly brews: number | undefined;
}

/** Tools the sheet offers as "Last used with this method". */
const RECENT_TOOLS = 3;

/**
 * The sections of the sheet of tools: the chosen ones in their order, the
 * three not chosen that were used most with the method, and all not chosen,
 * by their brews (`uses` from `toolUses`), the suggestions last.
 */
export function toolSheetSections(
  tools: readonly Pick<IPreparationTool, 'name' | 'archived' | 'config'>[],
  suggestions: readonly string[],
  uses: ReadonlyMap<string, number>,
): { chosen: SheetTool[]; recent: SheetTool[]; others: SheetTool[] } {
  const withBrews = (tool: (typeof tools)[number]): SheetTool => ({
    name: tool.name,
    brews: uses.get(tool.config.uuid) ?? 0,
  });
  const notChosen = tools
    .filter((tool) => tool.archived)
    .map(withBrews)
    .sort((a, b) => (b.brews ?? 0) - (a.brews ?? 0));
  return {
    chosen: tools.filter((tool) => !tool.archived).map(withBrews),
    recent: notChosen
      .filter((tool) => (tool.brews ?? 0) > 0)
      .slice(0, RECENT_TOOLS),
    others: [
      ...notChosen,
      ...suggestions.map((name) => ({ name, brews: undefined })),
    ],
  };
}

/**
 * What the sheet of all tools (`ChoiceMultiSheetComponent`) shows: the
 * sections of `toolSheetSections`, each tool with its brews.
 */
export function toolSheet(
  tools: readonly Pick<IPreparationTool, 'name' | 'archived' | 'config'>[],
  suggestions: readonly string[],
  uses: ReadonlyMap<string, number>,
  t: AppText,
) {
  const sections = toolSheetSections(tools, suggestions, uses);
  const options = (list: readonly SheetTool[]) =>
    list.map((tool) => ({
      value: tool.name,
      label: tool.name,
      count: tool.brews,
    }));
  return {
    title: t('PREPARATION_FORM_TOOLS'),
    doneLabel: t('PREPARATION_FORM_TOOLS_DONE'),
    addLabel: t('PREPARATION_FORM_TOOLS_NEW'),
    searchLabel: t('PREPARATION_FORM_TOOLS_SEARCH'),
    searchName: t('A11Y.SEARCH_PREPARATION_TOOLS'),
    none: (query: string) => t('PREPARATION_FORM_TOOLS_SEARCH_NONE', { query }),
    chosen: sections.chosen.map((tool) => tool.name),
    sections: [
      {
        title: (count: number) => t('PREPARATION_FORM_TOOLS_CHOSEN', { count }),
        options: options(sections.chosen),
      },
      {
        title: t('PREPARATION_FORM_TOOLS_RECENT'),
        options: options(sections.recent),
      },
      {
        title: t('PREPARATION_FORM_TOOLS_ALL'),
        options: options(sections.others),
      },
    ],
  };
}

/**
 * The draft with exactly the tools `chosen` names, as the sheet of tools
 * left them: each tool whose state differs is toggled (`toggledTool`), a
 * new name is added.
 */
export function withChosenTools(
  draft: PreparationDraft,
  chosen: readonly string[],
  storedIds: ReadonlySet<string>,
  newConfig: () => IConfig,
): PreparationDraft {
  const isChosen = (name: string) =>
    chosen.some((other) => sameName(other, name));
  let next = draft;
  for (const tool of draft.tools) {
    if (isChosen(tool.name) === tool.archived) {
      next = toggledTool(next, tool.name, storedIds, newConfig);
    }
  }
  for (const name of chosen) {
    if (!next.tools.some((tool) => sameName(tool.name, name))) {
      next = toggledTool(next, name, storedIds, newConfig);
    }
  }
  return next;
}

/**
 * The draft after the page of accessories stored its changes: the stored
 * tools (`after`) in their order and with their names, each archived as the
 * form had it when the form changed that against `before`; tools added in
 * the form and not stored yet come last. Deleted tools are gone.
 */
export function withStoredTools(
  draft: PreparationDraft,
  before: readonly DeepReadonly<IPreparationTool>[],
  after: readonly DeepReadonly<IPreparationTool>[],
): PreparationDraft {
  const inDraft = new Map(draft.tools.map((tool) => [tool.config.uuid, tool]));
  const wasStored = new Map(before.map((tool) => [tool.config.uuid, tool]));
  const tools = after.map((stored) => {
    const own = inDraft.get(stored.config.uuid);
    const old = wasStored.get(stored.config.uuid);
    const changedHere = own && old && own.archived !== old.archived;
    return {
      ...(structuredClone(stored) as IPreparationTool),
      archived: changedHere ? own.archived : stored.archived,
    };
  });
  return { ...draft, tools: [...tools, ...unstoredTools(draft.tools, before)] };
}

/**
 * The tools added in the form that the stored method (`stored`) does not
 * have yet. The page of accessories shows only stored ones, so the form
 * stores these before it opens the page.
 */
export function unstoredTools(
  tools: readonly IPreparationTool[],
  stored: readonly DeepReadonly<IPreparationTool>[],
): IPreparationTool[] {
  const ids = new Set(stored.map((tool) => tool.config.uuid));
  return tools.filter((tool) => !ids.has(tool.config.uuid));
}

/**
 * The tools of the form that differ from the stored method (`stored`): the
 * ones added in the form, and stored ones taken off or chosen again, as
 * stored with the form's choice. The page of accessories shows the stored
 * state, so the form stores these before it opens the page.
 */
export function changedTools(
  tools: readonly IPreparationTool[],
  stored: readonly DeepReadonly<IPreparationTool>[],
): IPreparationTool[] {
  const byId = new Map(stored.map((tool) => [tool.config.uuid, tool]));
  return tools.flatMap((tool) => {
    const old = byId.get(tool.config.uuid);
    if (!old) {
      return [tool];
    }
    return old.archived === tool.archived
      ? []
      : [
          {
            ...(structuredClone(old) as IPreparationTool),
            archived: tool.archived,
          },
        ];
  });
}

/**
 * The tools current in `before` and archived in `after`, by uuid: the stored
 * tools a change of the form archives on "Save". A tool added in the form and
 * taken off again is gone, not archived (`toggledTool`).
 */
export function archivedTools(
  before: readonly IPreparationTool[],
  after: readonly IPreparationTool[],
): IPreparationTool[] {
  const current = new Set(
    before.filter((tool) => !tool.archived).map((tool) => tool.config.uuid),
  );
  return after.filter((tool) => tool.archived && current.has(tool.config.uuid));
}

/**
 * The hint when a change of the form (`before` to `after`) archives stored
 * tools on "Save", so that they are not taken for lost: one tool by name,
 * with the brews that keep it (`uses` from `toolUses`, read only then, as
 * counting goes through all brews); several by their number. Undefined when
 * the change archives none.
 */
export function archiveHint(
  before: readonly IPreparationTool[],
  after: readonly IPreparationTool[],
  uses: () => ReadonlyMap<string, number>,
  language: string,
  t: AppText,
): string | undefined {
  const archived = archivedTools(before, after);
  const [tool] = archived;
  if (!tool) {
    return undefined;
  }
  if (archived.length > 1) {
    return t(
      pluralKey(
        'PREPARATION_FORM_TOOLS_ARCHIVE_SEVERAL',
        archived.length,
        language,
      ),
      { count: archived.length },
    );
  }
  const count = uses().get(tool.config.uuid) ?? 0;
  return count === 0
    ? t('PREPARATION_FORM_TOOL_ARCHIVES', { name: tool.name })
    : t(pluralKey('PREPARATION_FORM_TOOL_ARCHIVES_KEPT', count, language), {
        name: tool.name,
        count,
      });
}

/** Up to this many tools of a method show as chips; more as one row with a sheet. */
export const TOOL_CHIPS_MAX = 6;

/** How the form offers the `tools` of a method: chips, or one row "4 of 10: …". */
export function toolLayout(tools: number): 'chips' | 'row' {
  return tools <= TOOL_CHIPS_MAX ? 'chips' : 'row';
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

/** Up to this many names stand in a line that sums up a choice. */
const SUMMARY_NAMES = 3;

/** The row of many tools: "4 of 10" over "Paper, Cloth, Kettle …". */
export function toolSummaryTexts(
  tools: readonly Pick<IPreparationTool, 'name' | 'archived'>[],
  suggestions: readonly string[],
  t: AppText,
): { count: string; names: string; said: string } {
  const summary = toolSummary(tools, suggestions);
  const { chosen, offered } = summary;
  const names =
    summary.names.slice(0, SUMMARY_NAMES).join(', ') +
    (chosen > SUMMARY_NAMES ? ' …' : '');
  return {
    count: t('PREPARATION_FORM_TOOLS_COUNT', { chosen, offered }),
    names,
    said: t(
      chosen === 0
        ? 'PREPARATION_FORM_TOOLS_NONE_SCREEN_READER'
        : 'PREPARATION_FORM_TOOLS_SCREEN_READER',
      { chosenCount: chosen, offeredCount: offered, toolNames: names },
    ),
  };
}

/** Which of its fields a new method takes over from the last brew: by name, or how many. */
export function prefilledText(names: readonly string[], t: AppText): string {
  const count = names.length;
  return count === 0
    ? t('PREPARATION_FORM_PREFILLED_NONE')
    : count <= SUMMARY_NAMES
      ? t('PREPARATION_FORM_PREFILLED_NAMES', { names: names.join(', ') })
      : t('PREPARATION_FORM_PREFILLED_COUNT', { count });
}

/** The field sets of the template that own fields start from. */
export type FieldTemplate = DeepReadonly<
  Pick<
    ISettings,
    | 'manage_parameters'
    | 'default_last_coffee_parameters'
    | 'visible_list_view_parameters'
    | 'card_view'
    | 'repeat_coffee_parameters'
    | 'brew_order'
  >
>;

/**
 * A copy of the sets of the template, as own fields of a method start with.
 * Only the sets: the template may be the whole settings.
 */
export function templateFields(
  template: FieldTemplate,
): Pick<IPreparation, keyof FieldTemplate> {
  return structuredClone({
    manage_parameters: template.manage_parameters,
    default_last_coffee_parameters: template.default_last_coffee_parameters,
    visible_list_view_parameters: template.visible_list_view_parameters,
    // Written even as delivered, so no own views of before stay behind.
    card_view: template.card_view ?? {},
    repeat_coffee_parameters: template.repeat_coffee_parameters,
    brew_order: template.brew_order,
  }) as unknown as Pick<IPreparation, keyof FieldTemplate>;
}

/**
 * The fields of a preset as own fields: all sets of the template, with the
 * fields of the form switched by the preset. Only fields the template has
 * are written; "As template" only follows the template.
 */
function presetParameters(
  preset: CapturePreset,
  style: PREPARATION_STYLE_TYPE,
  template: FieldTemplate,
): Partial<OwnFields> {
  if (preset === 'template') {
    return { use_custom_parameters: false };
  }
  const sets = templateFields(template);
  const manage = sets.manage_parameters as unknown as Record<string, boolean>;
  const on = presetSet(preset, style);
  for (const key of [...FORM_FIELDS, ...ALWAYS]) {
    if (Object.hasOwn(manage, key)) {
      manage[key] = ALWAYS.includes(key) || on.has(key);
    }
  }
  return { ...sets, use_custom_parameters: true };
}

/** The own fields of a method and whether it uses them. */
export type OwnFields = Pick<
  IPreparation,
  keyof FieldTemplate | 'use_custom_parameters'
>;

const OWN_FIELDS: readonly (keyof OwnFields)[] = [
  'use_custom_parameters',
  'manage_parameters',
  'default_last_coffee_parameters',
  'visible_list_view_parameters',
  'card_view',
  'repeat_coffee_parameters',
  'brew_order',
];

/** The draft with another preset, whose fields replace any changed ones. */
export function withPreset(
  draft: PreparationDraft,
  preset: CapturePreset,
): PreparationDraft {
  return { ...draft, preset, fields: undefined };
}

/** A copy of the own fields of `preparation`, so later changes do not reach it. */
export function ownFieldsOf(preparation: DeepReadonly<OwnFields>): OwnFields {
  const fields = Object.fromEntries(
    OWN_FIELDS.map((key) => [key, preparation[key]]),
  );
  // As delivered is stored as such, so taking these back clears views since.
  return structuredClone({
    ...fields,
    card_view: preparation.card_view ?? {},
  }) as OwnFields;
}

/** Whether `stored` has each of the fields in `own` as it is there; it may have more. */
export function sameOwnFields(
  own: DeepReadonly<OwnFields>,
  stored: DeepReadonly<OwnFields>,
): boolean {
  const [one, other] = [ownFieldsOf(own), ownFieldsOf(stored)];
  return isMatch(other, one) && isEqual(one.card_view, other.card_view);
}

/**
 * The fields the dialog of a method shows and changes, as a copy: its own,
 * or the template's while it follows the template ("As template"). Its first
 * change stores them as its own; until then its hidden own fields stay.
 */
export function shownOwnFields(
  preparation: DeepReadonly<OwnFields>,
  template: FieldTemplate,
): OwnFields {
  return preparation.use_custom_parameters
    ? ownFieldsOf(preparation)
    : { ...templateFields(template), use_custom_parameters: false };
}

/**
 * The draft with the fields of `preparation` as the page of the fields left
 * them while adding. Unchanged from `opened`, the draft keeps following its
 * preset, which a new style then changes as it does without the page.
 */
export function withOwnFields(
  draft: PreparationDraft,
  preparation: DeepReadonly<OwnFields>,
  opened: OwnFields,
): PreparationDraft {
  const fields = ownFieldsOf(preparation);
  return JSON.stringify(fields) === JSON.stringify(opened)
    ? draft
    : { ...draft, fields };
}

/**
 * What the form of a new method records with `preset` as `brewFieldSummary`
 * counts it; "As template" counts those of the template its form has.
 */
export function presetFieldSummary(
  preset: CapturePreset,
  style: PREPARATION_STYLE_TYPE,
  template: FieldTemplate,
): BrewFieldSummary {
  return ownFieldSummary(
    presetParameters(preset, style, template),
    style,
    template,
  );
}

/** What the form of the new method of `draft` records. */
export function draftFieldSummary(
  draft: PreparationDraft,
  template: FieldTemplate,
): BrewFieldSummary {
  return draft.fields
    ? ownFieldSummary(draft.fields, draft.style_type, template)
    : presetFieldSummary(
        draft.preset ?? 'template',
        draft.style_type,
        template,
      );
}

function ownFieldSummary(
  fields: Partial<OwnFields>,
  style: PREPARATION_STYLE_TYPE,
  template: FieldTemplate,
): BrewFieldSummary {
  return brewFieldSummary(
    { ...(fields as OwnFields), style_type: style },
    template,
  );
}

/**
 * The method "Save" stores: `base` (the stored method, a copy, or a new
 * method) with the fields of the form, so fields the form does not show stay
 * as they are. A preset chosen when adding sets the own fields once from
 * `template`, unless they were changed on their page.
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
    ...(draft.fields
      ? structuredClone(draft.fields)
      : draft.preset === undefined
        ? {}
        : presetParameters(draft.preset, draft.style_type, template)),
  };
}
