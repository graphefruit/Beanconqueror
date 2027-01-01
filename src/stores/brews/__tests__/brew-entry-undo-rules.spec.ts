import { omit, pick } from 'lodash';

import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { IPreparationDeviceBrew } from '../../../interfaces/brew/iPreparationDeviceBrew';
import {
  BrewDraft,
  DRAFT_FIELDS,
  DraftField,
  DraftValues,
  EMPTY_VALUES,
} from '../brew-draft';
import {
  changeBean,
  changeMill,
  changePreparation,
  changeSource,
  enterValue,
  PreparationSources,
} from '../brew-draft-change-rules';
import { otherGrinder } from '../brew-draft-mill-rules';
import { emptied } from '../brew-draft-rules';
import type { BrewEntry, UndoStep } from '../brew-entry';
import { asOpened, started } from '../brew-entry-rules';
import {
  photosSince,
  undone,
  undoneChange,
  withChoice,
} from '../brew-entry-undo-rules';
import { prefillIndex } from '../brew-prefill-index';
import {
  correctedTo,
  draftWith,
  entryWith,
  MEASURED,
  OWN,
  PlayedBrew,
  TAKEN,
} from './played-brew';

const { GAGGIMATE, SANREMO_YOU, XENIA } = PreparationDeviceType;

/** What a brew has taken over; bean, method and grinder are the first three. */
const YESTERDAY: Partial<DraftValues> = {
  bean: 'kenya',
  method_of_preparation: 'espresso',
  mill: 'niche',
  grind_size: '14',
  grind_weight: 18,
  brew_temperature: 93,
  brew_beverage_quantity: 36,
  method_of_preparation_tools: ['tamper'],
  vessel: 'cup',
  note: 'sweet',
};
const CHOICES: readonly DraftField[] = [
  'bean_type',
  'method_of_preparation',
  'mill',
];
const FILLED: readonly DraftField[] = [
  ...CHOICES,
  'grind_size',
  'grind_weight',
  'brew_temperature',
  'brew_beverage_quantity',
  'method_of_preparation_tool',
  'vessel',
  'note',
];

function filled(fields: Partial<BrewEntry> = {}): BrewEntry {
  return entryWith({
    draft: draftWith(
      YESTERDAY,
      Object.fromEntries(FILLED.map((field) => [field, TAKEN])),
    ),
    ...fields,
  });
}

/** "Empty": all that was taken over goes, but for bean, method and grinder. */
function emptyAll(entry: BrewEntry): UndoStep {
  const { draft } = entry;
  const goes = DRAFT_FIELDS.filter(
    (field) =>
      draft.origins[field]?.kind === 'prefilled' && !CHOICES.includes(field),
  );
  const values = Object.assign({ ...draft.values }, ...goes.map(emptied));
  return {
    before: entry,
    after: {
      ...omit(entry, 'changed'),
      draft: {
        ...omit(draft, 'change'),
        values,
        origins: omit(draft.origins, goes),
      },
    },
  };
}

/** What somebody types into a draft. */
function types(
  entry: BrewEntry,
  field: DraftField,
  content: Partial<DraftValues>,
): BrewEntry {
  return { ...entry, draft: enterValue(entry.draft, field, content, 'own') };
}

/** Nothing was ever ground, so nothing is found for another choice. */
const SOURCES: PreparationSources = {
  index: () => prefillIndex([]),
  openMill: (uuid) =>
    uuid ? { config: { uuid, unix_timestamp: 1 }, burrs: [] } : undefined,
  shows: () => true,
  fills: () => true,
  milliseconds: true,
};

function machine(
  type: PreparationDeviceType,
  params: object,
): IPreparationDeviceBrew {
  return { type, params };
}

describe('"Undo" of an action', () => {
  it('gives back all that it has changed', () => {
    const step = emptyAll(filled({ webhookGrams: 36 }));
    expect(step.after.draft.values.grind_weight).toBe(0);

    expect(undone(step.after, step)).toEqual(step.before);
  });

  it('empties again what an offer has filled, but nothing that was typed since', () => {
    const before = entryWith({ draft: draftWith({ grind_weight: 15 }) });
    const after = {
      ...before,
      draft: draftWith(
        { grind_weight: 15, brew_temperature: 94, brew_quantity: 250 },
        { brew_temperature: TAKEN, brew_quantity: TAKEN },
      ),
    };

    const { draft } = undone(
      types(after, 'brew_quantity', { brew_quantity: 240 }),
      {
        before,
        after,
      },
    );

    expect(draft.values).toEqual({
      ...before.draft.values,
      brew_quantity: 240,
    });
    expect(draft.origins).toEqual({ brew_quantity: OWN });
  });

  it('keeps what was entered since, field by field', () => {
    const step = emptyAll(filled());
    const since: readonly [DraftField, Partial<DraftValues>][] = [
      ['grind_size', { grind_size: '13' }],
      ['grind_weight', { grind_weight: 18.5 }],
      ['brew_beverage_quantity', { brew_beverage_quantity: 0 }],
      ['method_of_preparation_tool', { method_of_preparation_tools: ['wdt'] }],
      ['note', { note: 'finer' }],
      ['tds', { tds: 9 }],
    ];

    for (const [field, content] of since) {
      const { draft } = undone(types(step.after, field, content), step);

      expect(draft.values)
        .withContext(field)
        .toEqual({ ...step.before.draft.values, ...content });
      expect(draft.origins)
        .withContext(field)
        .toEqual({
          ...step.before.draft.origins,
          [field]: jasmine.objectContaining({ kind: 'own' }),
        });
    }
  });

  it('keeps a field that was cleared since', () => {
    const step = emptyAll(filled());
    const cleared = {
      ...step.after,
      draft: enterValue(step.after.draft, 'grind_weight', 'emptied', 'own'),
    };

    const { values, origins } = undone(cleared, step).draft;

    expect(values.grind_weight).toBe(0);
    expect(origins.grind_weight).toEqual({ kind: 'own', emptied: true });
    expect(values.brew_temperature).toBe(93);
  });

  it('keeps the same value where somebody has typed it since', () => {
    const before = filled();
    const after = types(before, 'grind_size', { grind_size: '13' });
    // The one who has typed it wants it, whoever brought it first.
    const taken = {
      ...before,
      draft: { ...after.draft, origins: before.draft.origins },
    };

    expect(
      undone(after, { before, after: taken }).draft.values.grind_size,
    ).toBe('13');
  });

  it('keeps a grind size typed for the next try after a reset, and brings back shot and corrections', () => {
    const brew = new PlayedBrew(filled())
      .starts()
      .measures({
        time: { seconds: 27, milliseconds: 0 },
        beverage: 36.4,
        temperature: 93.4,
      })
      .stops()
      .types('brew_beverage_quantity', { brew_beverage_quantity: 36.2 })
      .types('brew_temperature', { brew_temperature: 92 })
      .types('tds', { tds: 9.1 })
      .resets()
      .types('grind_size', { grind_size: '13.5' });
    expect(brew.shows('brew_time')).toEqual([0, 'empty']);

    brew.undoes();

    expect(brew.shows('grind_size')).toEqual(['13.5', 'own']);
    expect(brew.shows('brew_time')).toEqual([27, 'measured']);
    expect(brew.shows('brew_beverage_quantity')).toEqual([36.2, 'corrected']);
    expect(brew.shows('brew_temperature')).toEqual([92, 'corrected']);
    expect(brew.shows('tds')).toEqual([9.1, 'corrected']);
  });

  it('keeps an amount typed after a reset below the one that comes back', () => {
    const brew = new PlayedBrew()
      .starts()
      .stops()
      .types('brew_beverage_quantity', { brew_beverage_quantity: 36.2 })
      .resets()
      .types('brew_beverage_quantity', { brew_beverage_quantity: 40 })
      .undoes();

    expect(brew.shows('brew_beverage_quantity')).toEqual([36.2, 'corrected']);
    expect(brew.resets().shows('brew_beverage_quantity')).toEqual([40, 'own']);
  });

  it('keeps what was corrected since in a shot that it has left alone', () => {
    const tds = correctedTo({ tds: 9 });
    const step = emptyAll(filled({ corrected: { tds } }));
    const corrected = {
      brew_beverage_quantity: correctedTo({ brew_beverage_quantity: 35 }),
      tds,
    };

    expect(undone({ ...step.after, corrected }, step).corrected).toEqual(
      corrected,
    );
  });

  it('keeps a place and a photo that came late', () => {
    const { before, after } = emptyAll(filled());
    const { photos } = after;
    photos.attachments.push('late.jpg');
    const place = { latitude: 1, longitude: 2 } as BrewEntry['place'];

    const back = undone(
      { ...after, place },
      { before: asOpened(before), after },
    );

    expect(back.place).toBe(place);
    // The service of the photos knows by this very object which files to delete.
    expect(back.photos).toBe(photos);
    expect(photos.attachments).toEqual(['late.jpg']);
    expect(photosSince(after, { before, after })).toEqual([]);
  });

  it('keeps a reference and a time of day chosen since, and gives back those that went', () => {
    const before = filled({ at: 100, webhookGrams: 36 });
    const after = { ...omit(before, ['at', 'webhookGrams']) };
    const reference = { kind: 'imported' } as const;

    expect(undone({ ...after, at: 200, reference }, { before, after })).toEqual(
      { ...before, at: 200, reference },
    );
  });

  it('changes neither the entry nor the step', () => {
    const step = emptyAll(filled());
    const now = types(step.after, 'note', { note: 'finer' });
    const copies = structuredClone({ now, step });

    undone(now, step);

    expect({ now, step }).toEqual(copies);
  });

  describe('after another choice', () => {
    it('brings no grind size back beside another grinder, other burrs or another method, but all else', () => {
      const step = emptyAll(filled());
      const { draft } = step.after;

      for (const [name, chosen] of Object.entries({
        grinder: changeMill(draft, { mill: 'df64' }, SOURCES),
        burrs: changeMill(draft, { mill: 'niche', mill_burr: 'ssp' }, SOURCES),
        method: changePreparation(draft, 'v60', SOURCES),
      })) {
        const { values, origins } = undone(
          { ...step.after, draft: chosen },
          step,
        ).draft;

        expect(pick(values, ['mill', 'mill_burr', 'method_of_preparation']))
          .withContext(name)
          .toEqual(
            pick(chosen.values, ['mill', 'mill_burr', 'method_of_preparation']),
          );
        expect(values.grind_size).withContext(name).toBe('');
        expect(origins.grind_size).withContext(name).toBeUndefined();
        expect(values.grind_weight).withContext(name).toBe(18);
      }
    });

    it('leaves one alone that has followed the other grinder', () => {
      const step = emptyAll(filled());
      const onDf64 = {
        ...EMPTY_VALUES,
        ...YESTERDAY,
        config: { uuid: 'on df64', unix_timestamp: 5 },
        mill: 'df64',
        grind_size: '40',
      };
      const { draft } = step.after;
      const followed = changeMill(
        draft,
        { mill: 'df64' },
        { ...SOURCES, index: () => prefillIndex([onDf64]) },
      );

      const { values, origins } = undone(
        { ...step.after, draft: followed },
        step,
      ).draft;

      expect(values.grind_size).toBe('40');
      expect(origins.grind_size).toEqual(followed.origins.grind_size);
    });

    it('brings one back beside the grinder it was set for, though the brew had another', () => {
      const brew = new PlayedBrew(filled()).starts().stops();
      const chooses = (mill: string) => {
        const { entry } = brew;
        brew.entry = withChoice(
          entry,
          changeMill(entry.draft, { mill }, SOURCES),
        );
      };
      chooses('df64');
      brew.resets();
      chooses('niche');
      expect(brew.shows('grind_size')).toEqual(['', 'empty']);

      brew.undoes();

      expect(brew.entry.draft.values.mill).toBe('niche');
      expect(brew.shows('grind_size')).toEqual(['14', 'prefilled']);
      expect(otherGrinder(brew.entry.draft, SOURCES)).toBeUndefined();
    });

    it('brings it back beside the burrs it was for, named or not', () => {
      const step = emptyAll(filled());
      const { draft } = step.after;
      const named = { mill: 'niche', mill_burr: 'niche' };

      const { values } = undone(
        { ...step.after, draft: changeMill(draft, named, SOURCES) },
        step,
      ).draft;

      expect(values.grind_size).toBe('14');
    });

    it('goes by the same rules for the speed as the other choice did', () => {
      const withSpeed = (entry: BrewDraft['entry']): BrewEntry => {
        const { draft } = filled();
        return filled({
          draft: {
            entry,
            values: { ...draft.values, mill_speed: 900 },
            origins: { ...draft.origins, mill_speed: TAKEN },
          },
        });
      };
      const grindAfter = (
        entry: BrewDraft['entry'],
        choice: (draft: BrewDraft) => BrewDraft,
      ) => {
        const step = emptyAll(withSpeed(entry));
        const now = { ...step.after, draft: choice(step.after.draft) };
        const { values } = undone(now, step).draft;
        return [values.grind_size, values.mill_speed];
      };
      const method = (draft: BrewDraft) =>
        changePreparation(draft, 'v60', SOURCES);
      const grinder = (draft: BrewDraft) =>
        changeMill(draft, { mill: 'df64' }, SOURCES);

      expect(grindAfter('new', method)).toEqual(['', 900]);
      expect(grindAfter('new', grinder)).toEqual(['', 0]);
      // A repeated brew keeps the speed that it repeats.
      expect(grindAfter('repeat', grinder)).toEqual(['', 900]);
    });

    it('brings back what the user had typed, also a grind size that is then marked', () => {
      const own = types(filled(), 'grind_size', { grind_size: '13' });
      const typed = types(own, 'grind_weight', { grind_weight: 18.5 });
      const after = {
        ...typed,
        draft: draftWith(
          { ...YESTERDAY, grind_size: '8', grind_weight: 17 },
          { grind_size: MEASURED, grind_weight: MEASURED },
        ),
      };
      const chosen = {
        ...after,
        draft: changePreparation(
          changeMill(after.draft, { mill: 'df64' }, SOURCES),
          'v60',
          SOURCES,
        ),
      };

      const { values, origins } = undone(chosen, {
        before: typed,
        after,
      }).draft;

      expect(pick(values, ['mill', 'grind_size', 'grind_weight'])).toEqual({
        mill: 'df64',
        grind_size: '13',
        grind_weight: 18.5,
      });
      expect(origins.grind_size).toEqual({
        kind: 'own',
        grindOf: { mill: 'niche', method_of_preparation: 'espresso' },
      });
    });

    it('marks the grind size of a stored brew where it comes back beside another grinder', () => {
      const before = entryWith({
        draft: { ...draftWith(YESTERDAY), entry: 'edit' },
      });
      const after = {
        ...before,
        draft: enterValue(
          before.draft,
          'grind_size',
          { grind_size: '8' },
          'measured',
        ),
      };
      const chosen = {
        ...after,
        draft: changeMill(after.draft, { mill: 'df64' }, SOURCES),
      };

      const { draft } = undone(chosen, { before, after });

      expect(draft.values.grind_size).toBe('14');
      expect(otherGrinder(draft, SOURCES)?.mill).toBe('niche');
      // Beside its own grinder there is nothing to say.
      expect(undone(after, { before, after })).toEqual(before);
    });

    it('keeps a grind size that was typed once more for the other grinder', () => {
      const before = types(filled(), 'grind_size', { grind_size: '13' });
      const step = emptyAll(before);
      const chosen = {
        ...step.after,
        draft: changeMill(step.after.draft, { mill: 'df64' }, SOURCES),
      };

      const back = undone(
        types(chosen, 'grind_size', { grind_size: '13' }),
        step,
      );

      expect(back.draft.values.grind_size).toBe('13');
      expect(otherGrinder(back.draft, SOURCES)).toBeUndefined();
    });

    it('brings accessories only back with their method, also own ones', () => {
      const typed = types(filled(), 'method_of_preparation_tool', {
        method_of_preparation_tools: ['wdt'],
      });
      const after = {
        ...typed,
        draft: draftWith({ ...YESTERDAY, method_of_preparation_tools: [] }),
      };
      const chosen = {
        ...after,
        draft: changePreparation(after.draft, 'v60', SOURCES),
      };
      const tools = (now: BrewEntry) =>
        undone(now, { before: typed, after }).draft.values
          .method_of_preparation_tools;

      expect(tools(chosen)).toEqual([]);
      expect(tools(after)).toEqual(['wdt']);
    });
  });

  describe('of a brew that was begun anew', () => {
    /** Another brew in the place of one that was repeated, with its own of everything. */
    const BEFORE = filled({
      uuid: 'given up',
      draft: { ...filled().draft, entry: 'repeat' },
      machine: machine(XENIA, { scriptStartId: 3 }),
    });
    const AFTER = entryWith({
      uuid: 'anew',
      draft: draftWith(
        {
          bean: 'brazil',
          method_of_preparation: 'v60',
          mill: 'df64',
          grind_size: '60',
          grind_weight: 15,
          method_of_preparation_tools: ['paper'],
        },
        {
          bean_type: TAKEN,
          mill: TAKEN,
          grind_size: TAKEN,
          grind_weight: TAKEN,
        },
      ),
    });
    const step = { before: BEFORE, after: AFTER };

    it('brings back all of it, also that it repeats another one', () => {
      expect(undone(AFTER, step)).toEqual(BEFORE);
    });

    it('brings its photos back, as the very object that their files are known by', () => {
      const photos = {
        config: { uuid: 'given up' },
        attachments: ['mine.jpg'],
      };
      const before = { ...BEFORE, photos };

      expect(undone(AFTER, { before, after: AFTER }).photos).toBe(photos);
      expect(photos.attachments).toEqual(['mine.jpg']);
    });

    it('tells which photos the new one has got since, for who has to hand them over', () => {
      const photos = { config: { uuid: 'anew' }, attachments: ['since.jpg'] };
      const now = { ...AFTER, photos };

      expect(photosSince(now, step)).toEqual(['since.jpg']);
      expect(photosSince(AFTER, step)).toEqual([]);

      const third = { ...now, uuid: 'third' };
      expect(undone(third, step).photos).toBe(photos);
      expect(photosSince(third, step)).toEqual([]);
    });

    it('leaves nothing beside a method or a grinder that it was not chosen for', () => {
      const tools = types(AFTER, 'method_of_preparation_tool', {
        method_of_preparation_tools: ['scale'],
      });
      const followed = {
        ...tools,
        draft: {
          ...tools.draft,
          values: { ...tools.draft.values, grind_size: '62' },
          origins: {
            ...tools.draft.origins,
            grind_size: { ...TAKEN, brew: 'of another bean' },
          },
        },
      };

      const { values, origins } = undone(followed, step).draft;

      expect(
        pick(values, ['mill', 'grind_size', 'method_of_preparation_tools']),
      ).toEqual({
        mill: 'niche',
        grind_size: '14',
        method_of_preparation_tools: ['tamper'],
      });
      expect(origins.grind_size).toEqual(TAKEN);
    });

    it('leaves a grind size that somebody has typed since, for the grinder of then', () => {
      const typed = types(AFTER, 'grind_size', { grind_size: '58' });

      const { values, origins } = undone(typed, step).draft;

      expect(pick(values, ['mill', 'grind_size'])).toEqual({
        mill: 'niche',
        grind_size: '58',
      });
      expect(origins.grind_size).toEqual({
        kind: 'own',
        grindOf: { mill: 'df64', method_of_preparation: 'v60' },
      });
    });
  });

  describe('with several beans', () => {
    const PARTS = [
      { bean: 'kenya', grind_weight: 10 },
      { bean: 'brazil', grind_weight: 8 },
    ];
    const mixed = entryWith({
      draft: draftWith({
        bean: 'kenya',
        bean_parts: PARTS,
        grind_weight: 18,
      }),
    });
    const single = entryWith({
      draft: draftWith({ bean: 'ethiopia', grind_weight: 16 }),
    });
    const beansOf = (now: BrewEntry, step: UndoStep) =>
      pick(undone(now, step).draft.values, [
        'bean',
        'bean_parts',
        'grind_weight',
      ]);

    it('gives them back with the weights of their parts, unless another one was chosen', () => {
      const step = { before: mixed, after: single };
      const typed = types(single, 'grind_weight', { grind_weight: 17 });
      const another = {
        ...typed,
        draft: changeBean(typed.draft, { bean: 'sidamo' }, SOURCES),
      };

      expect(beansOf(typed, step)).toEqual({
        bean: 'kenya',
        bean_parts: PARTS,
        grind_weight: 18,
      });
      expect(beansOf(another, step)).toEqual({
        bean: 'sidamo',
        bean_parts: undefined,
        grind_weight: 17,
      });
    });

    it('leaves those that were chosen since their weights', () => {
      const before = entryWith({
        draft: draftWith({ bean: 'ethiopia', grind_weight: 15 }),
      });
      const after = entryWith({
        draft: draftWith({ bean: 'ethiopia', grind_weight: 18 }),
      });
      // Together they weigh what the action had left.
      const chosen = {
        ...after,
        draft: {
          ...after.draft,
          values: { ...after.draft.values, ...mixed.draft.values },
          origins: { bean_type: OWN },
        },
      };

      expect(beansOf(chosen, { before, after })).toEqual({
        bean: 'kenya',
        bean_parts: PARTS,
        grind_weight: 18,
      });
    });
  });

  describe('for the line that tells of the last change', () => {
    const changed = withChoice(
      filled(),
      changeBean(filled().draft, { bean: 'brazil' }, SOURCES),
    );

    it('has it back where the action has ended it, and knows what was entered since', () => {
      const step = emptyAll(changed);
      expect(step.after.draft.change).toBeUndefined();

      const back = undone(
        types(step.after, 'grind_weight', { grind_weight: 18.5 }),
        step,
      );

      expect(back.changed).toBe(changed.changed);
      expect(back.draft.change).toEqual({
        ...changed.draft.change,
        entered: ['grind_weight'],
      });
      expect(undoneChange(back, () => true).draft.values.grind_weight).toBe(
        18.5,
      );
    });

    it('leaves the one there is where the action has not touched it', () => {
      const before = changed;
      const after = { ...changed, webhookGrams: 40 };
      const now = types(after, 'note', { note: 'finer' });

      const back = undone(now, { before, after });

      expect(back.draft.change).toBe(now.draft.change);
      expect(back.changed).toBe(changed.changed);
    });

    it('has none once something else was chosen or the brew has started', () => {
      const step = emptyAll(changed);
      const another = withChoice(
        step.after,
        changeMill(step.after.draft, { mill: 'df64' }, SOURCES),
      );
      const source = withChoice(
        step.after,
        changeSource(
          step.after.draft,
          { ...YESTERDAY, note: 'sour' },
          { ...SOURCES, tools: [] },
        ),
      );

      for (const now of [another, source, started(step.after)]) {
        const back = undone(now, step);

        expect(back.draft.change).toBeUndefined();
        expect(back.changed).toBeUndefined();
      }
      expect(undone(started(step.after), step).draft.brewed).toBeTrue();
    });
  });
});

describe('"Undo" at the machine', () => {
  it('takes back each setting that still is as it was left', () => {
    const before = filled({
      machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight: 36 }),
      stopFrom: 'bean',
    });
    const after = {
      ...before,
      machine: machine(SANREMO_YOU, {
        selectedMode: 'P1',
        stopAtWeight: 40,
        slot: 3,
      }),
      stopFrom: 'fixed' as const,
    };
    const since = (params: object, stopFrom: BrewEntry['stopFrom']) =>
      undone(
        {
          ...after,
          machine: machine(SANREMO_YOU, { ...after.machine.params, ...params }),
          stopFrom,
        },
        { before, after },
      );

    expect(since({ selectedMode: 'P2' }, 'fixed')).toEqual({
      ...before,
      machine: machine(SANREMO_YOU, { selectedMode: 'P2', stopAtWeight: 36 }),
    });
    expect(since({ stopAtWeight: 38 }, 'own')).toEqual({
      ...before,
      machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight: 38 }),
      stopFrom: 'own',
    });
  });

  it('keeps what was chosen for the next shot after a reset', () => {
    const entry = filled({
      machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight: 36 }),
      stopFrom: 'bean',
    });
    const chosen = {
      machine: machine(SANREMO_YOU, { selectedMode: 'P2', stopAtWeight: 40 }),
      stopFrom: 'own' as const,
    };
    const brew = new PlayedBrew(entry).starts().stops().resets();
    brew.entry = { ...brew.entry, ...chosen };

    brew.undoes();

    expect(pick(brew.entry, ['machine', 'stopFrom'])).toEqual(chosen);
  });

  it('brings the machine of the method back, with the weight that was chosen there', () => {
    const espresso = filled({
      machine: machine(XENIA, { scriptStartId: 3 }),
      stopFrom: 'bean',
    });
    const other = withChoice(
      espresso,
      changePreparation(espresso.draft, 'portafilter', SOURCES),
      {
        machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight: 40 }),
        aside: espresso.machine,
        stopFrom: 'fixed',
      },
    );
    const typed = {
      ...other,
      machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight: 38 }),
      stopFrom: 'own' as const,
    };

    for (const now of [other, typed]) {
      expect(undoneChange(now, () => true)).toEqual(espresso);
    }
  });

  it('leaves the machine of a method that was chosen since, and takes the shot out of the one set aside', () => {
    const before = filled({ machine: machine(GAGGIMATE, {}) });
    const after = {
      ...before,
      machine: machine(GAGGIMATE, { shotId: 7, shotTimestamp: 100 }),
    };
    const now = {
      ...after,
      draft: changePreparation(after.draft, 'v60', SOURCES),
      machine: machine(SANREMO_YOU, { selectedMode: 'P1' }),
      aside: after.machine,
    };

    const back = undone(now, { before, after });

    expect(back.machine).toEqual(now.machine);
    expect(back.aside).toEqual(machine(GAGGIMATE, {}));
  });

  it('leaves the machine of a method that was chosen after the action had brought another', () => {
    const before = filled({ machine: machine(XENIA, { scriptStartId: 3 }) });
    const after = {
      ...before,
      draft: changePreparation(before.draft, 'v60', SOURCES),
      machine: machine(SANREMO_YOU, { selectedMode: 'P1' }),
    };
    const now = {
      ...after,
      draft: changePreparation(after.draft, 'other', SOURCES),
      machine: machine(SANREMO_YOU, { selectedMode: 'P2' }),
    };

    const back = undone(now, { before, after });

    expect(back.draft.values.method_of_preparation).toBe('other');
    expect(back.machine).toEqual(now.machine);
  });

  it('gives back what was set aside for the machine of another method, too', () => {
    const before = filled({
      machine: machine(SANREMO_YOU, { selectedMode: 'P1' }),
      aside: machine(XENIA, { scriptStartId: 3 }),
    });
    const after = omit(before, 'aside');
    const now = {
      ...after,
      machine: machine(SANREMO_YOU, { selectedMode: 'P2' }),
    };

    expect(undone(after, { before, after })).toEqual(before);
    expect(undone(now, { before, after }).aside).toEqual(before.aside);
    expect(undone(now, { before, after }).machine).toEqual(now.machine);
  });

  it('keeps a choice made since at a machine that had none', () => {
    const before = filled({ webhookGrams: 36 });
    const after = { ...before, webhookGrams: 40 };
    const now = {
      ...after,
      machine: machine(SANREMO_YOU, { selectedMode: 'P2' }),
      stopFrom: 'own' as const,
    };

    expect(undone(now, { before, after })).toEqual({
      ...now,
      webhookGrams: 36,
    });
  });

  it('leaves the machine of the method that the action had brought where that was chosen again', () => {
    const before = filled({ machine: machine(XENIA, { scriptStartId: 3 }) });
    const after = {
      ...entryWith({ draft: draftWith({ method_of_preparation: 'v60' }) }),
      machine: machine(SANREMO_YOU, { selectedMode: 'P1' }),
    };
    const there = changePreparation(after.draft, 'other', SOURCES);
    const now = { ...after, draft: changePreparation(there, 'v60', SOURCES) };

    const back = undone(now, { before, after });

    expect(back.draft.values.method_of_preparation).toBe('v60');
    expect(back.machine).toEqual(now.machine);
  });

  it('leaves the weight of a method that was chosen since with its source', () => {
    const before = filled({
      machine: machine(XENIA, { scriptStartId: 3 }),
      stopFrom: 'own',
    });
    const after = {
      ...before,
      draft: changePreparation(before.draft, 'v60', SOURCES),
      machine: machine(SANREMO_YOU, { stopAtWeight: 36 }),
      stopFrom: 'fixed' as const,
    };
    const now = {
      ...after,
      draft: changePreparation(after.draft, 'other', SOURCES),
      machine: machine(SANREMO_YOU, { stopAtWeight: 40 }),
    };

    expect(undone(now, { before, after }).stopFrom).toBe('fixed');
  });

  it('keeps where the weight of a machine comes from that was set aside', () => {
    const typed = filled({
      machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight: 38 }),
      stopFrom: 'own',
    });
    const other = withChoice(
      typed,
      changePreparation(typed.draft, 'other', SOURCES),
      {
        machine: machine(XENIA, { scriptAtWeightReachedNumber: 36 }),
        stopFrom: 'fixed',
        aside: typed.machine,
        asideStopFrom: 'own',
      },
    );
    expect(other.asideStopFrom).toBe('own');
    expect(undoneChange(other, () => true)).toEqual(typed);

    // That one was set aside for a third since, and its weight was typed as well.
    const third = {
      ...other,
      draft: changePreparation(other.draft, 'third', SOURCES),
      machine: undefined,
      aside: other.machine,
    };
    const back = undone(third, { before: typed, after: other });

    expect(back.aside).toEqual(other.machine);
    expect(back.asideStopFrom).toBe('own');
  });

  it('makes up no settings for a brew that had none', () => {
    const before = filled({ machine: machine(GAGGIMATE, undefined) });
    const after = { ...before, machine: machine(GAGGIMATE, { shotId: 7 }) };
    const chosenSince = {
      ...after,
      machine: machine(GAGGIMATE, { shotId: 7, chosenProfileId: 3 }),
    };

    expect(undone(after, { before, after }).machine).toEqual(before.machine);
    expect(undone(chosenSince, { before, after }).machine).toEqual(
      machine(GAGGIMATE, { chosenProfileId: 3 }),
    );
  });
});

describe('"Undo" of another bean, method, grinder or source', () => {
  const bean = (entry: BrewEntry, uuid: string, stopAtWeight: number) =>
    withChoice(entry, changeBean(entry.draft, { bean: uuid }, SOURCES), {
      machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight }),
      stopFrom: 'bean',
    });
  const FIRST = filled({
    machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight: 36 }),
    stopFrom: 'bean',
  });

  it('gives back values, machine and weight, and none of the choice before', () => {
    const second = bean(FIRST, 'brazil', 40);
    const third = bean(second, 'ethiopia', 45);
    expect(third.draft.values.grind_size).toBe('');

    const back = undoneChange(third, () => true);
    expect(back.draft.values).toEqual(second.draft.values);
    expect([back.machine, back.stopFrom]).toEqual([second.machine, 'bean']);
    expect([back.changed, back.draft.change]).toEqual([undefined, undefined]);
    expect(undoneChange(back, () => true)).toBe(back);
  });

  it('keeps what was typed since, also the weight to stop at', () => {
    const second = types(bean(FIRST, 'brazil', 40), 'grind_weight', {
      grind_weight: 18.5,
    });

    const back = undoneChange(
      {
        ...second,
        machine: machine(SANREMO_YOU, { selectedMode: 'P1', stopAtWeight: 38 }),
        stopFrom: 'own',
      },
      () => true,
    );

    expect(
      pick(back.draft.values, ['bean', 'grind_size', 'grind_weight']),
    ).toEqual({ bean: 'kenya', grind_size: '14', grind_weight: 18.5 });
    expect(back.machine.params.stopAtWeight).toBe(38);
    expect(back.stopFrom).toBe('own');
    expect(back.changed).toBeUndefined();
  });

  it('takes back what only the form of the method that goes has shown', () => {
    const filter = withChoice(
      FIRST,
      changePreparation(FIRST.draft, 'v60', SOURCES),
    );
    const typed = types(filter, 'brew_quantity', { brew_quantity: 260 });

    const back = (shows: (field: DraftField) => boolean) =>
      undoneChange(typed, shows).draft.values.brew_quantity;

    expect(back(() => true)).toBe(260);
    expect(back((field) => field !== 'brew_quantity')).toBe(0);
  });

  it('is there for a method without a machine as well', () => {
    const chosen = withChoice(
      FIRST,
      changePreparation(FIRST.draft, 'v60', SOURCES),
      { machine: undefined, aside: FIRST.machine, stopFrom: undefined },
    );

    expect(Object.keys(chosen)).not.toContain('machine');
    expect(Object.keys(chosen)).not.toContain('stopFrom');
    expect(chosen.aside).toBe(FIRST.machine);
    expect(undoneChange(chosen, () => true)).toEqual(FIRST);
  });

  it('is there for a choice that was put right after the shot, but not in the next try', () => {
    const brew = new PlayedBrew(bean(FIRST, 'brazil', 40)).starts().stops();
    const { entry } = brew;
    brew.entry = withChoice(
      entry,
      changeMill(entry.draft, { mill: 'df64' }, SOURCES),
    );
    const putRight = brew.entry;
    expect(undoneChange(putRight, () => true)).toEqual(entry);

    brew.resets();

    expect(brew.entry.draft.values.mill).toBe('df64');
    expect(brew.entry.draft.change).toBeUndefined();
    expect(brew.entry.changed).toBeUndefined();
    expect(undoneChange(brew.entry, () => true)).toBe(brew.entry);
    expect(brew.undoes().entry).toEqual(putRight);
  });

  it('is still there for a stored brew that is recorded anew', () => {
    const { draft } = FIRST;
    const stored = { ...FIRST, draft: { ...draft, entry: 'edit' as const } };
    const brew = new PlayedBrew(bean(stored, 'brazil', 36)).stops().resets();

    expect(undoneChange(brew.entry, () => true)).toEqual(stored);
  });

  describe('in a stored brew that is recorded anew since', () => {
    const { draft } = FIRST;
    const STORED = filled({
      draft: { ...draft, entry: 'edit' },
      machine: machine(GAGGIMATE, { chosenProfileId: 2, shotId: 7 }),
      stored: { flow_profile: 'brews/old.json' } as BrewEntry['stored'],
    });
    const recordedAnew = () =>
      PlayedBrew.of(
        withChoice(STORED, changePreparation(STORED.draft, 'v60', SOURCES), {
          machine: undefined,
          aside: STORED.machine,
        }),
        {},
      ).resets();

    it('brings nothing of its old shot back', () => {
      const back = undoneChange(recordedAnew().entry, () => true);

      expect(back.draft.values.method_of_preparation).toBe('espresso');
      expect(back.machine).toEqual(machine(GAGGIMATE, { chosenProfileId: 2 }));
      expect(back.stored.flow_profile).toBe('');
      expect(back.recordedAnew).toBeTrue();
    });

    it('brings all of it back once that shot has come back itself', () => {
      const { entry } = recordedAnew().undoes();

      expect(undoneChange(entry, () => true)).toEqual(STORED);
    });
  });

  it('is not there without a change, nor once the brew has started', () => {
    const chosen = bean(FIRST, 'brazil', 40);
    const running = { ...chosen, draft: { ...chosen.draft, brewed: true } };

    expect(undoneChange(FIRST, () => true)).toBe(FIRST);
    expect(withChoice(chosen, FIRST.draft).changed).toBeUndefined();
    expect(undoneChange(running, () => true)).toBe(running);
    expect(started(chosen).changed).toBeUndefined();
    expect(started(chosen).draft.change).toBeUndefined();
  });
});

describe('a shot that is thrown away', () => {
  const BEFORE = filled({
    machine: machine(GAGGIMATE, { chosenProfileId: 2 }),
  });

  /** A shot from the machine, taken over into `BEFORE`. */
  function imported(): UndoStep {
    const { draft } = BEFORE;
    const taken = [
      ['grind_weight', { grind_weight: 17.2 }],
      ['grind_size', { grind_size: '8' }],
      ['note', { note: 'from the machine' }],
    ] as const;
    return {
      before: BEFORE,
      after: {
        ...BEFORE,
        draft: {
          ...taken.reduce(
            (next, [field, content]) =>
              enterValue(next, field, content, 'measured'),
            draft,
          ),
          brewed: true,
        },
        at: 1_700_000_000,
        machine: machine(GAGGIMATE, {
          chosenProfileId: 2,
          shotId: 7,
          shotTimestamp: 1_700_000_000,
        }),
      },
    };
  }

  it('goes with all that it has brought where it was imported', () => {
    const step = imported();
    const brew = new PlayedBrew(step.after)
      .stops()
      .measures({ beverage: 34 })
      .types('grind_size', { grind_size: '7.5' })
      .types('tds', { tds: 9 });

    brew.resets(step);

    expect(brew.entry).toEqual({
      ...BEFORE,
      draft: enterValue(
        BEFORE.draft,
        'grind_size',
        { grind_size: '7.5' },
        'own',
      ),
    });
  });

  it('takes its grind size along where the grinder was put right after it', () => {
    const step = imported();
    const brew = new PlayedBrew(step.after).stops();
    brew.entry = withChoice(
      brew.entry,
      changeMill(brew.entry.draft, { mill: 'df64' }, SOURCES),
    );
    const { entry } = brew;
    expect(otherGrinder(entry.draft, SOURCES)?.mill).toBe('niche');

    brew.resets(step);

    const { values, origins } = brew.entry.draft;
    expect(values.mill).toBe('df64');
    // Nor does the one from before the import, which belongs to the other grinder.
    expect(values.grind_size).toBe('');
    expect(origins.grind_size).toBeUndefined();
    expect(brew.undoes().entry).toEqual(entry);
  });

  it('has all of it back with "Undo"', () => {
    const step = imported();
    const brew = new PlayedBrew(step.after)
      .stops()
      .measures({ beverage: 34 })
      .types('tds', { tds: 9 });
    const { entry } = brew;

    expect(brew.resets(step).undoes().entry).toEqual(entry);
    expect(brew.shows('brew_beverage_quantity')).toEqual([34, 'measured']);
  });

  it('takes its number out of a stored brew, also of a machine that was set aside', () => {
    const params = { chosenProfileId: 2, shotId: 7, shotTimestamp: 100 };
    const stored = filled({
      machine: machine(GAGGIMATE, params),
      aside: machine(GAGGIMATE, params),
    });

    const brew = new PlayedBrew(stored).stops().resets();

    expect(brew.entry.machine).toEqual(
      machine(GAGGIMATE, { chosenProfileId: 2 }),
    );
    expect(brew.entry.aside).toEqual(brew.entry.machine);
    expect(brew.undoes().entry).toEqual(stored);
  });
});
