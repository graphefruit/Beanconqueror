import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { brewFieldSummary } from '../../brews/brew-field-summary-rules';
import {
  archivedTools,
  archiveHint,
  changedTools,
  draftFieldSummary,
  newPreparationDraft,
  ownFieldsOf,
  prefilledText,
  PreparationDraft,
  preparationDraft,
  presetFields,
  presetFieldSummary,
  savedPreparation,
  shownOwnFields,
  suggestionChips,
  suggestionsLabel,
  templateFields,
  toggledTool,
  TOOL_CHIPS_MAX,
  toolChips,
  toolLayout,
  toolSheet,
  toolSheetSections,
  toolSuggestions,
  toolSummary,
  toolSummaryTexts,
  unstoredTools,
  withChosenTools,
  withOwnFields,
  withPreset,
  withStoredTools,
  withType,
} from '../preparation-form-rules';
import { storedPreparation } from './preparation-fixtures';

const T = PREPARATION_TYPES;
const S = PREPARATION_STYLE_TYPE;

/** The key with its values, as the texts of these tests. */
function t(key: string, params?: Record<string, unknown>): string {
  return params ? `${key} ${JSON.stringify(params)}` : key;
}

function tool(name: string, uuid: string, archived = false) {
  return { name, archived, config: { uuid, unix_timestamp: 1 } };
}

describe('presetFields', () => {
  it('records the essentials of a pour-over in eight fields', () => {
    expect(presetFields('minimal', S.POUR_OVER)).toEqual([
      'mill',
      'grind_size',
      'grind_weight',
      'brew_quantity',
      'brew_temperature',
      'brew_time',
      'rating',
      'note',
    ]);
  });

  it('records the yield instead of the water and temperature for espresso', () => {
    expect(presetFields('minimal', S.ESPRESSO)).toEqual([
      'mill',
      'grind_size',
      'grind_weight',
      'brew_time',
      'brew_beverage_quantity',
      'rating',
      'note',
    ]);
  });

  it('adds what it takes to brew again, the bloom only where there is one', () => {
    const pourOver = presetFields('repeat', S.POUR_OVER);
    const immersion = presetFields('repeat', S.FULL_IMMERSION);

    expect(pourOver.length).toBe(13);
    expect(pourOver).toContain('coffee_blooming_time');
    expect(immersion).not.toContain('coffee_blooming_time');
    expect(presetFields('repeat', S.ESPRESSO)).toContain('pressure_profile');
  });

  it('measures all but the bloom of an espresso and the first drip of a pour-over', () => {
    const espresso = presetFields('all', S.ESPRESSO);
    const pourOver = presetFields('all', S.POUR_OVER);

    expect(espresso).not.toContain('coffee_blooming_time');
    expect(espresso).toContain('coffee_first_drip_time');
    expect(pourOver).not.toContain('coffee_first_drip_time');
    expect(pourOver).toContain('coffee_blooming_time');
    expect(presetFields('all', S.PERCOLATION)).toContain('tds');
  });

  it('leaves the temperature time out of "Measure everything", whatever the style', () => {
    for (const style of Object.values(S)) {
      expect(presetFields('all', style))
        .withContext(style)
        .not.toContain('brew_temperature_time');
    }
  });

  it('keeps the fields of the template for "As template"', () => {
    expect(presetFields('template', S.POUR_OVER)).toEqual([]);
  });
});

describe('newPreparationDraft', () => {
  it('starts with the name and style of the type and asks what to record', () => {
    expect(newPreparationDraft(T.AEROPRESS, 'AeroPress')).toEqual({
      name: 'AeroPress',
      note: '',
      type: T.AEROPRESS,
      style_type: S.FULL_IMMERSION,
      ownStyle: false,
      tools: [],
      preset: 'minimal',
    });
  });
});

describe('preparationDraft', () => {
  it('edits what is stored, without asking what to record', () => {
    const stored = storedPreparation('p1', {
      name: 'V60 02',
      note: 'Rinse',
      type: T.V60,
      style_type: S.POUR_OVER,
      tools: [tool('Paper', 't1')],
    });

    expect(preparationDraft(stored)).toEqual({
      name: 'V60 02',
      note: 'Rinse',
      type: T.V60,
      style_type: S.POUR_OVER,
      ownStyle: false,
      tools: [tool('Paper', 't1')],
      preset: undefined,
    });
  });

  it('stores an unknown type, as from a newer app, unchanged', () => {
    const stored = storedPreparation('p1', {
      type: 'NEW_DRIPPER' as PREPARATION_TYPES,
      style_type: S.FULL_IMMERSION,
    });

    expect(
      savedPreparation(preparationDraft(stored), stored, new Settings()).type,
    ).toBe('NEW_DRIPPER' as PREPARATION_TYPES);
  });

  it('knows a style the user chose himself', () => {
    const stored = storedPreparation('p1', {
      type: T.V60,
      style_type: S.FULL_IMMERSION,
    });

    expect(preparationDraft(stored).ownStyle).toBeTrue();
  });
});

describe('withType', () => {
  it('changes the type and the style the type starts with', () => {
    const draft = newPreparationDraft(T.V60, 'V60');

    expect(withType(draft, T.PORTAFILTER)).toEqual({
      ...draft,
      type: T.PORTAFILTER,
      style_type: S.ESPRESSO,
    });
  });

  it('keeps a style the user chose himself, and every stored value', () => {
    const draft: PreparationDraft = {
      ...newPreparationDraft(T.V60, 'Mine'),
      style_type: S.FULL_IMMERSION,
      ownStyle: true,
      note: 'kept',
      tools: [tool('Paper', 't1')],
    };

    const changed = withType(draft, T.CHEMEX);

    expect(changed.style_type).toBe(S.FULL_IMMERSION);
    expect(changed.name).toBe('Mine');
    expect(changed.note).toBe('kept');
    expect(changed.tools).toEqual([tool('Paper', 't1')]);
  });
});

describe('toggledTool', () => {
  let ids: number;
  const newUuid = () => ({ uuid: `new-${++ids}`, unix_timestamp: 0 });
  const stored = new Set(['t1']);

  beforeEach(() => (ids = 0));

  it('adds a tool by its name', () => {
    const draft = newPreparationDraft(T.V60, 'V60');

    expect(toggledTool(draft, 'Melodrip', stored, newUuid).tools).toEqual([
      {
        name: 'Melodrip',
        archived: false,
        config: { uuid: 'new-1', unix_timestamp: 0 },
      },
    ]);
  });

  it('drops a tool added in the form again', () => {
    const draft = newPreparationDraft(T.V60, 'V60');
    const added = toggledTool(draft, 'Melodrip', stored, newUuid);

    expect(toggledTool(added, 'melodrip ', stored, newUuid).tools).toEqual([]);
  });

  it('archives a stored tool instead of removing it, so its brews keep it', () => {
    const draft = {
      ...newPreparationDraft(T.V60, 'V60'),
      tools: [tool('Paper', 't1')],
    };

    const off = toggledTool(draft, 'Paper', stored, newUuid);
    const on = toggledTool(off, 'Paper', stored, newUuid);

    expect(off.tools).toEqual([tool('Paper', 't1', true)]);
    expect(on.tools).toEqual([tool('Paper', 't1')]);
  });

  it('ignores an empty name', () => {
    const draft = newPreparationDraft(T.V60, 'V60');

    expect(toggledTool(draft, '  ', stored, newUuid)).toBe(draft);
  });
});

describe('toolSuggestions', () => {
  const others = [
    {
      type: T.V60,
      style_type: S.POUR_OVER,
      tools: [tool('Hario paper 02', 'a'), tool('Glass carafe', 'b')],
    },
    {
      type: T.V60,
      style_type: S.POUR_OVER,
      tools: [tool('hario paper 02', 'c'), tool('Old filter', 'd', true)],
    },
    {
      type: T.PORTAFILTER,
      style_type: S.ESPRESSO,
      tools: [tool('Basket 18 g', 'e')],
    },
  ];

  const none = new Map<string, number>();

  it('suggests the tools of methods of the same style, once each, without pots and archived ones', () => {
    expect(toolSuggestions(S.POUR_OVER, others, [], none)).toEqual([
      'Hario paper 02',
    ]);
  });

  it('leaves out what the method has already', () => {
    expect(
      toolSuggestions(S.POUR_OVER, others, [tool('HARIO paper 02', 'x')], none),
    ).toEqual([]);
  });

  it('takes an older method without a stored style by the style of its type', () => {
    const older = { type: T.V60, tools: [tool('Kalita filter', 'f')] };

    expect(toolSuggestions(S.POUR_OVER, [older], [], none)).toEqual([
      'Kalita filter',
    ]);
  });

  it('ranks by the brews made with a tool, then by the methods that have it', () => {
    const methods = [
      {
        type: T.V60,
        style_type: S.POUR_OVER,
        tools: [tool('Melodrip', 'm1'), tool('Paper 02', 'p1')],
      },
      {
        type: T.KALITA_WAVE,
        style_type: S.POUR_OVER,
        tools: [tool('Kalita filter', 'k1'), tool('paper 02', 'p2')],
      },
      {
        type: T.ORIGAMI,
        style_type: S.POUR_OVER,
        tools: [tool('Cloth', 'c1'), tool('Gooseneck', 'g1')],
      },
    ];
    const uses = new Map([
      ['k1', 9],
      ['p1', 2],
      ['p2', 5],
      ['g1', 1],
    ]);

    expect(toolSuggestions(S.POUR_OVER, methods, [], uses)).toEqual([
      'Kalita filter',
      'paper 02',
      'Gooseneck',
      'Melodrip',
      'Cloth',
    ]);
  });

  it('ranks tools without brews by the methods that have them', () => {
    const methods = [
      {
        type: T.V60,
        style_type: S.POUR_OVER,
        tools: [tool('Melodrip', 'm1')],
      },
      {
        type: T.V60,
        style_type: S.POUR_OVER,
        tools: [tool('Cloth', 'c1')],
      },
      {
        type: T.V60,
        style_type: S.POUR_OVER,
        tools: [tool('cloth', 'c2')],
      },
    ];

    expect(toolSuggestions(S.POUR_OVER, methods, [], none)).toEqual([
      'Cloth',
      'Melodrip',
    ]);
  });
});

describe('toolLayout and toolSummary', () => {
  it(`shows up to ${TOOL_CHIPS_MAX} offered tools as chips, more as one row`, () => {
    expect(toolLayout(6)).toBe('chips');
    expect(toolLayout(7)).toBe('row');
  });

  it('sums up the chosen tools of the row', () => {
    const tools = [
      tool('Basket', 'a'),
      tool('Leveler', 'b', true),
      tool('WDT', 'c'),
    ];

    expect(toolSummary(tools, ['Dosing cup'])).toEqual({
      chosen: 2,
      offered: 4,
      names: ['Basket', 'WDT'],
    });
  });
});

describe('toolSummaryTexts', () => {
  it('counts the chosen tools of the row, and names up to three', () => {
    const tools = [
      tool('Basket', 'a'),
      tool('Leveler', 'b', true),
      tool('WDT', 'c'),
    ];

    expect(toolSummaryTexts(tools, ['Dosing cup'], t)).toEqual({
      count: 'PREPARATION_FORM_TOOLS_COUNT {"chosen":2,"offered":4}',
      names: 'Basket, WDT',
      said: 'PREPARATION_FORM_TOOLS_SCREEN_READER {"chosenCount":2,"offeredCount":4,"toolNames":"Basket, WDT"}',
    });
  });

  it('ends with "…" after three names', () => {
    const tools = ['A', 'B', 'C', 'D'].map((name) => tool(name, name));

    expect(toolSummaryTexts(tools, [], t).names).toBe('A, B, C …');
  });

  it('has no names where none is chosen', () => {
    expect(toolSummaryTexts([tool('WDT', 'a', true)], [], t)).toEqual({
      count: 'PREPARATION_FORM_TOOLS_COUNT {"chosen":0,"offered":1}',
      names: '',
      said: 'PREPARATION_FORM_TOOLS_NONE_SCREEN_READER {"chosenCount":0,"offeredCount":1,"toolNames":""}',
    });
  });
});

describe('prefilledText', () => {
  it('names up to three fields and counts more', () => {
    expect(prefilledText([], t)).toBe('PREPARATION_FORM_PREFILLED_NONE');
    expect(prefilledText(['Grinder', 'Grind size', 'Dose'], t)).toBe(
      'PREPARATION_FORM_PREFILLED_NAMES {"names":"Grinder, Grind size, Dose"}',
    );
    expect(prefilledText(['A', 'B', 'C', 'D'], t)).toBe(
      'PREPARATION_FORM_PREFILLED_COUNT {"count":4}',
    );
  });
});

describe('suggestionChips and suggestionsLabel', () => {
  it('says each suggestion as one to add', () => {
    expect(suggestionChips(['WDT'], t)).toEqual([
      {
        name: 'WDT',
        say: 'PREPARATION_FORM_TOOLS_SUGGESTION_SAY {"name":"WDT"}',
      },
    ]);
  });

  it('names the method, or its type while it has no name', () => {
    expect(suggestionsLabel(' My V60 ', 'V60', t)).toBe(
      'PREPARATION_FORM_TOOLS_SUGGESTED {"name":"My V60"}',
    );
    expect(suggestionsLabel('  ', 'V60', t)).toBe(
      'PREPARATION_FORM_TOOLS_SUGGESTED {"name":"V60"}',
    );
  });
});

describe('savedPreparation', () => {
  let template: Settings;

  beforeEach(() => {
    template = new Settings();
    template.manage_parameters.mill_timer = true;
    template.brew_order.before.mill = 7;
  });

  it('writes the fields of the form onto the stored method and keeps all others', () => {
    const stored = storedPreparation('p1', {
      name: 'V60',
      type: T.V60,
      attachments: ['a.jpg'],
      use_custom_parameters: true,
      tools: [tool('Paper', 't1')],
    });
    const draft = {
      ...preparationDraft(stored),
      name: '  V60 02 ',
      note: 'new',
      tools: [tool('Paper', 't1', true)],
    };

    const saved = savedPreparation(draft, stored, template);

    expect(saved.name).toBe('V60 02');
    expect(saved.note).toBe('new');
    expect(saved.tools).toEqual([tool('Paper', 't1', true)]);
    expect(saved.attachments).toEqual(['a.jpg']);
    expect(saved.config.uuid).toBe('p1');
    expect(saved.use_custom_parameters).toBeTrue();
    expect(saved.manage_parameters).toEqual(stored.manage_parameters);
  });

  it('gives a new method its own fields from the template and the choice', () => {
    const base = storedPreparation('');
    const draft = newPreparationDraft(T.V60, 'V60');

    const saved = savedPreparation(draft, base, template);

    expect(saved.use_custom_parameters).toBeTrue();
    const shown = Object.entries(saved.manage_parameters)
      .filter(([, on]) => on)
      .map(([key]) => key);
    expect(shown.sort()).toEqual(
      [
        ...presetFields('minimal', S.POUR_OVER),
        'bean_type',
        'method_of_preparation',
      ].sort(),
    );
    expect(saved.brew_order.before.mill).toBe(7);
    expect(saved.repeat_coffee_parameters).toEqual(
      JSON.parse(JSON.stringify(template.repeat_coffee_parameters)),
    );
  });

  it('writes no field the template does not have', () => {
    const base = storedPreparation('');
    delete (
      template.manage_parameters as Partial<typeof template.manage_parameters>
    ).vessel;

    const saved = savedPreparation(
      { ...newPreparationDraft(T.V60, 'V60'), preset: 'all' },
      base,
      template,
    );

    expect(Object.hasOwn(saved.manage_parameters, 'vessel')).toBeFalse();
  });

  it('switches the temperature time of the template off for "Measure everything"', () => {
    template.manage_parameters.brew_temperature_time = true;

    const saved = savedPreparation(
      { ...newPreparationDraft(T.V60, 'V60'), preset: 'all' },
      storedPreparation(''),
      template,
    );

    expect(saved.manage_parameters.brew_temperature_time).toBeFalse();
    expect(saved.manage_parameters.tds).toBeTrue();
  });

  it('switches the bean feed of the template off for "Measure everything"', () => {
    template.manage_parameters.mill_feed = true;

    const saved = savedPreparation(
      { ...newPreparationDraft(T.V60, 'V60'), preset: 'all' },
      storedPreparation(''),
      template,
    );

    expect(saved.manage_parameters.mill_feed).toBeFalse();
    expect(saved.manage_parameters.mill_speed).toBeTrue();
  });

  it('lets a new method follow the template for "As template"', () => {
    const base = storedPreparation('');

    const saved = savedPreparation(
      { ...newPreparationDraft(T.V60, 'V60'), preset: 'template' },
      base,
      template,
    );

    expect(saved.use_custom_parameters).toBeFalse();
    expect(saved.manage_parameters).toEqual(base.manage_parameters);
  });

  it('changes neither the draft nor the stored method', () => {
    const stored: IPreparation = storedPreparation('p1');
    const before = JSON.stringify(stored);

    savedPreparation(preparationDraft(stored), stored, template);

    expect(JSON.stringify(stored)).toBe(before);
  });
});

describe('the fields a new method records', () => {
  let template: Settings;

  beforeEach(() => {
    template = new Settings();
    template.manage_parameters.set_last_coffee_brew = true;
  });

  it('counts the fields of a preset with bean and method, and the preset ones', () => {
    const summary = presetFieldSummary('minimal', S.POUR_OVER, template);

    expect(summary.inForm).toBe(
      presetFields('minimal', S.POUR_OVER).length + 2,
    );
    // All fields but the temperature time, which is off.
    expect(summary.total).toBe(25);
    // The defaults preset grinder, grind size, dose, water and temperature
    // and the time; rating and note are not taken over.
    expect([...summary.prefilled].sort() as string[]).toEqual(
      [
        'bean_type',
        'brew_quantity',
        'brew_temperature',
        'brew_time',
        'grind_size',
        'grind_weight',
        'mill',
      ].sort(),
    );
  });

  it('counts for "Measure everything" what the form of the style has', () => {
    const inForm = [S.POUR_OVER, S.FULL_IMMERSION, S.PERCOLATION, S.ESPRESSO];

    expect(
      inForm.map((style) => presetFieldSummary('all', style, template).inForm),
    ).toEqual([24, 25, 25, 23]);
  });

  it('counts the fields of the template for "As template"', () => {
    template.manage_parameters.tds = true;

    const summary = presetFieldSummary('template', S.ESPRESSO, template);
    const all = brewFieldSummary(undefined, template);

    // All of them but the water, which an espresso does not have.
    expect(summary.inForm).toBe(all.inForm - 1);
    expect(summary.prefilled).toEqual(
      all.prefilled.filter((key) => key !== 'brew_quantity'),
    );
    // And a filter that has no own fields does not have the first drip.
    expect(
      presetFieldSummary('template', S.POUR_OVER, template).prefilled,
    ).toEqual(all.prefilled.filter((key) => key !== 'coffee_first_drip_time'));
  });

  it('follows the fields changed on their page while adding, until another preset is chosen', () => {
    const own = savedPreparation(
      newPreparationDraft(T.V60, 'V60'),
      storedPreparation(''),
      template,
    );
    const opened = ownFieldsOf(own);
    own.manage_parameters.tds = true;
    const draft = withOwnFields(newPreparationDraft(T.V60, 'V60'), own, opened);

    expect(draftFieldSummary(draft, template).inForm).toBe(
      presetFieldSummary('minimal', S.POUR_OVER, template).inForm + 1,
    );
    expect(
      savedPreparation(draft, storedPreparation(''), template).manage_parameters
        .tds,
    ).toBeTrue();

    const other = withPreset(draft, 'all');
    expect(other.fields).toBeUndefined();
    expect(draftFieldSummary(other, template)).toEqual(
      presetFieldSummary('all', S.POUR_OVER, template),
    );
  });

  it('keeps following the preset when the page of the fields closes unchanged', () => {
    const own = savedPreparation(
      newPreparationDraft(T.V60, 'V60'),
      storedPreparation(''),
      template,
    );
    const draft = withOwnFields(
      newPreparationDraft(T.V60, 'V60'),
      own,
      ownFieldsOf(own),
    );

    expect(draft.fields).toBeUndefined();
    // So another style still gets the fields the preset has for it.
    const espresso = { ...draft, style_type: S.ESPRESSO };
    expect(draftFieldSummary(espresso, template)).toEqual(
      presetFieldSummary('minimal', S.ESPRESSO, template),
    );
  });

  it('takes only the fields of the method from their page, as a copy', () => {
    const own = savedPreparation(
      newPreparationDraft(T.V60, 'V60'),
      storedPreparation(''),
      template,
    );
    const opened = ownFieldsOf(own);
    own.name = 'changed elsewhere';
    own.manage_parameters.rating = !own.manage_parameters.rating;

    const draft = withOwnFields(newPreparationDraft(T.V60, 'V60'), own, opened);
    own.manage_parameters.tds = true;

    expect(draft.name).toBe('V60');
    expect(draft.fields?.manage_parameters.tds).toBeFalse();
    expect(opened.manage_parameters.rating).not.toBe(
      own.manage_parameters.rating,
    );
    expect(Object.keys(draft.fields).sort()).toEqual(
      [
        'brew_order',
        'card_view',
        'default_last_coffee_parameters',
        'manage_parameters',
        'repeat_coffee_parameters',
        'use_custom_parameters',
        'visible_list_view_parameters',
      ].sort(),
    );
  });
});

describe('toolChips', () => {
  it('shows the tools of the method, the current ones pressed; suggestions have their own line', () => {
    const tools = [tool('Paper', 'a'), tool('Cloth', 'b', true)];

    expect(toolChips(tools)).toEqual([
      { name: 'Paper', pressed: true },
      { name: 'Cloth', pressed: false },
    ]);
  });
});

describe('toolSheetSections', () => {
  const tools = [
    tool('Basket 18 g', 'a'),
    tool('Leveler', 'b', true),
    tool('Dosing ring', 'c', true),
    tool('Old basket', 'd', true),
    tool('Tamper', 'e'),
    tool('Spare ring', 'f', true),
  ];
  const uses = new Map([
    ['a', 40],
    ['b', 22],
    ['c', 25],
    ['d', 0],
    ['e', 28],
    ['f', 3],
  ]);

  it('lists the chosen tools in their order with their brews', () => {
    expect(toolSheetSections(tools, [], uses).chosen).toEqual([
      { name: 'Basket 18 g', brews: 40 },
      { name: 'Tamper', brews: 28 },
    ]);
  });

  it('offers the three tools last used with the method, most used first', () => {
    expect(
      toolSheetSections(tools, [], uses).recent.map((tool) => tool.name),
    ).toEqual(['Dosing ring', 'Leveler', 'Spare ring']);
  });

  it('lists all others by their brews, the suggestions without brews after them', () => {
    expect(toolSheetSections(tools, ['WDT'], uses).others).toEqual([
      { name: 'Dosing ring', brews: 25 },
      { name: 'Leveler', brews: 22 },
      { name: 'Spare ring', brews: 3 },
      { name: 'Old basket', brews: 0 },
      { name: 'WDT', brews: undefined },
    ]);
  });
});

describe('toolSheet', () => {
  it('shows the sections with their brews and the chosen tools ticked', () => {
    const tools = [
      tool('Basket', 'a'),
      tool('Leveler', 'b', true),
      tool('Tamper', 'c', true),
    ];
    const sheet = toolSheet(
      tools,
      ['WDT'],
      new Map([
        ['a', 4],
        ['b', 2],
      ]),
      t,
    );

    expect(sheet.title).toBe('PREPARATION_FORM_TOOLS');
    expect(sheet.doneLabel).toBe('PREPARATION_FORM_TOOLS_DONE');
    expect(sheet.addLabel).toBe('PREPARATION_FORM_TOOLS_NEW');
    expect(sheet.searchLabel).toBe('PREPARATION_FORM_TOOLS_SEARCH');
    expect(sheet.searchName).toBe('A11Y.SEARCH_PREPARATION_TOOLS');
    expect(sheet.none('x')).toBe(
      'PREPARATION_FORM_TOOLS_SEARCH_NONE {"query":"x"}',
    );
    expect(sheet.chosen).toEqual(['Basket']);
    const [chosen, recent, all] = sheet.sections;
    expect((chosen.title as (count: number) => string)(1)).toBe(
      'PREPARATION_FORM_TOOLS_CHOSEN {"count":1}',
    );
    expect(chosen.options).toEqual([
      { value: 'Basket', label: 'Basket', count: 4 },
    ]);
    expect(recent.title).toBe('PREPARATION_FORM_TOOLS_RECENT');
    expect(recent.options).toEqual([
      { value: 'Leveler', label: 'Leveler', count: 2 },
    ]);
    expect(all.title).toBe('PREPARATION_FORM_TOOLS_ALL');
    expect(all.options).toEqual([
      { value: 'Leveler', label: 'Leveler', count: 2 },
      { value: 'Tamper', label: 'Tamper', count: 0 },
      { value: 'WDT', label: 'WDT', count: undefined },
    ]);
  });
});

describe('withChosenTools', () => {
  let ids: number;
  const newUuid = () => ({ uuid: `new-${++ids}`, unix_timestamp: 0 });
  const stored = new Set(['a', 'b']);

  beforeEach(() => (ids = 0));

  it('archives what is no longer chosen, brings back and adds what is', () => {
    const draft = {
      ...newPreparationDraft(T.PORTAFILTER, 'Espresso'),
      tools: [tool('Basket', 'a'), tool('Leveler', 'b', true)],
    };

    const chosen = withChosenTools(draft, ['Leveler', 'WDT'], stored, newUuid);

    expect(chosen.tools).toEqual([
      tool('Basket', 'a', true),
      tool('Leveler', 'b'),
      {
        name: 'WDT',
        archived: false,
        config: { uuid: 'new-1', unix_timestamp: 0 },
      },
    ]);
  });

  it('keeps the draft when the choice is the same', () => {
    const draft = {
      ...newPreparationDraft(T.PORTAFILTER, 'Espresso'),
      tools: [tool('Basket', 'a')],
    };

    expect(withChosenTools(draft, ['basket'], stored, newUuid)).toEqual(draft);
  });
});

describe('withStoredTools', () => {
  it('takes what the page of accessories stored and keeps what the form changed', () => {
    const before = [tool('Paper', 'a'), tool('Cloth', 'b'), tool('Old', 'c')];
    const after = [
      tool('Hario paper', 'a', true),
      tool('Cloth', 'b'),
      tool('Leveler', 'd'),
    ];
    const draft = {
      ...newPreparationDraft(T.V60, 'V60'),
      tools: [
        tool('Paper', 'a'),
        tool('Cloth', 'b', true),
        tool('Old', 'c'),
        tool('Melodrip', 'new-1'),
      ],
    };

    expect(withStoredTools(draft, before, after).tools).toEqual([
      tool('Hario paper', 'a', true),
      tool('Cloth', 'b', true),
      tool('Leveler', 'd'),
      tool('Melodrip', 'new-1'),
    ]);
  });
});

describe('the fields of a method as its dialog shows them', () => {
  let template: Settings;

  beforeEach(() => {
    template = new Settings();
    template.manage_parameters.tds = true;
    template.visible_list_view_parameters.water = true;
  });

  it('copies all sets of the template, which later changes do not reach', () => {
    const fields = templateFields(template);

    expect(fields.manage_parameters.tds).toBeTrue();
    expect(fields.visible_list_view_parameters.water).toBeTrue();
    expect(JSON.stringify(fields.brew_order)).toBe(
      JSON.stringify(template.brew_order),
    );
    fields.manage_parameters.tds = false;
    expect(template.manage_parameters.tds).toBeTrue();
    // Only the sets: the template may be the whole settings.
    expect(Object.keys(fields).sort()).toEqual([
      'brew_order',
      'card_view',
      'default_last_coffee_parameters',
      'manage_parameters',
      'repeat_coffee_parameters',
      'visible_list_view_parameters',
    ]);
  });

  it('copies the views of the card of the template, those as delivered as such', () => {
    template.card_view = { compact: ['brew_time'], order: ['tds'] };

    const fields = templateFields(template);

    expect(fields.card_view).toEqual({
      compact: ['brew_time'],
      order: ['tds'],
    });
    fields.card_view?.compact?.push('water');
    expect(template.card_view.compact).toEqual(['brew_time']);
    // Without views of its own the template still gives them, so that a
    // method taking its fields keeps no views of before.
    expect(templateFields(new Settings()).card_view).toEqual({});
  });

  it('keeps the views of the card with the own fields of a method', () => {
    const method = storedPreparation('');
    expect(ownFieldsOf(method).card_view).toEqual({});
    method.card_view = { detailed: ['water'] };

    const own = ownFieldsOf(method);

    expect(own.card_view).toEqual({ detailed: ['water'] });
    own.card_view?.detailed?.push('tds');
    expect(method.card_view.detailed).toEqual(['water']);
  });

  it('shows the fields of the template for a method that follows it, not its hidden own ones', () => {
    const method = storedPreparation('');
    method.use_custom_parameters = false;
    method.manage_parameters.tds = false;

    const shown = shownOwnFields(method, template);

    expect(shown.use_custom_parameters).toBeFalse();
    expect(shown.manage_parameters.tds).toBeTrue();
    expect(shown.visible_list_view_parameters.water).toBeTrue();
    // The method itself keeps its own until a change is stored.
    expect(method.manage_parameters.tds).toBeFalse();
  });

  it('shows a copy of the own fields of a method that has them', () => {
    const method = storedPreparation('');
    method.use_custom_parameters = true;
    method.manage_parameters.tds = false;

    const shown = shownOwnFields(method, template);

    expect(shown).toEqual(ownFieldsOf(method));
    shown.manage_parameters.tds = true;
    expect(method.manage_parameters.tds).toBeFalse();
  });
});

describe('changedTools', () => {
  it('finds the tools added, taken off or chosen again in the form, as stored', () => {
    const stored = [
      tool('Paper', 'a'),
      tool('Cloth', 'b', true),
      tool('Kettle', 'c'),
    ];
    const tools = [
      tool('Paper', 'a', true),
      tool('Cloth', 'b'),
      tool('Kettle', 'c'),
      tool('Melodrip', 'new-1'),
    ];

    expect(changedTools(tools, stored)).toEqual([
      tool('Paper', 'a', true),
      tool('Cloth', 'b'),
      tool('Melodrip', 'new-1'),
    ]);
    expect(changedTools(stored, stored)).toEqual([]);
  });
});

describe('archivedTools', () => {
  it('finds the tools current before and archived now, in their order', () => {
    const before = [
      tool('Paper', 'a'),
      tool('Cloth', 'b', true),
      tool('Kettle', 'c'),
      tool('Melodrip', 'new-1'),
    ];
    const after = [
      tool('Paper', 'a', true),
      tool('Cloth', 'b', true),
      tool('Kettle', 'c', true),
      tool('Scale', 'new-2', true),
    ];

    expect(archivedTools(before, after)).toEqual([
      tool('Paper', 'a', true),
      tool('Kettle', 'c', true),
    ]);
    expect(archivedTools(before, before)).toEqual([]);
  });
});

describe('archiveHint', () => {
  const before = [tool('Paper', 'a'), tool('Cloth', 'b'), tool('Kettle', 'c')];
  const uses = new Map([
    ['a', 2],
    ['b', 1],
  ]);
  const hint = (after: typeof before) =>
    archiveHint(before, after, () => uses, 'en', t);

  it('says nothing when no stored tool is archived', () => {
    expect(hint(before)).toBeUndefined();
  });

  it('counts the brews only for one archived tool', () => {
    const read = jasmine.createSpy('uses').and.returnValue(uses);
    const several = [tool('Paper', 'a', true), tool('Cloth', 'b', true)];

    archiveHint(before, before, read, 'en', t);
    archiveHint(before, several, read, 'en', t);

    expect(read).not.toHaveBeenCalled();
  });

  it('names one tool and the brews that keep it', () => {
    expect(hint([tool('Paper', 'a', true), ...before.slice(1)])).toBe(
      'PREPARATION_FORM_TOOL_ARCHIVES_KEPT_OTHER {"name":"Paper","count":2}',
    );
    expect(hint([before[0], tool('Cloth', 'b', true), before[2]])).toBe(
      'PREPARATION_FORM_TOOL_ARCHIVES_KEPT_ONE {"name":"Cloth","count":1}',
    );
  });

  it('names one tool without brews alone', () => {
    expect(hint([...before.slice(0, 2), tool('Kettle', 'c', true)])).toBe(
      'PREPARATION_FORM_TOOL_ARCHIVES {"name":"Kettle"}',
    );
  });

  it('counts several tools', () => {
    expect(
      hint([tool('Paper', 'a', true), tool('Cloth', 'b', true), before[2]]),
    ).toBe('PREPARATION_FORM_TOOLS_ARCHIVE_SEVERAL_OTHER {"count":2}');
  });
});
