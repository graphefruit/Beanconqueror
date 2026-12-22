import { difference, intersection, isEqual, omit, pick } from 'lodash';

import {
  BrewDraft,
  DRAFT_FIELDS,
  DRAFT_KEYS,
  DraftChange,
  DraftField,
  DraftValues,
  FieldChange,
  Origin,
  Origins,
  Suggestion,
} from './brew-draft';
import {
  copiedValues,
  DraftStart,
  emptied,
  hiddenFields,
  isEmpty,
  isOfParts,
  sourceOf,
  takenMill,
  valuesOfBrew,
} from './brew-draft-rules';
import { beanAsGroup, GrindField, PrefillIndex } from './brew-prefill-index';
import { grindChain, newestWith } from './prefill-rules';

/**
 * What follows when bean, preparation or grinder of a brew change, as pure
 * functions. What was taken over follows. What the user or a device entered
 * stays, and a value of the user gets the other one as a suggestion. A grind
 * size never comes from another grinder, other burrs or another preparation,
 * and one that was taken over does not stay beside them. The bean never
 * follows.
 */

export interface ChangeSources {
  readonly index: PrefillIndex;
  /** Whether the form shows a field once the change is made. */
  readonly shows: (field: DraftField) => boolean;
  /** Whether the change may fill a field, see `filledFields`. */
  readonly fills: (field: DraftField) => boolean;
  /** The burrs that are in a grinder, for a brew that names none. */
  readonly installedBurr: (mill: string) => string | undefined;
}

/** What a change of the preparation asks besides. */
export type PreparationSources = ChangeSources &
  Pick<DraftStart, 'milliseconds' | 'openMill' | 'vesselOf'>;

/** What the choice means for a field; without a value found it is emptied. */
interface Offer {
  readonly field: DraftField;
  readonly found?: Suggestion;
}

const GRIND_FIELDS: readonly GrindField[] = [
  'grind_size',
  'mill_speed',
  'mill_timer',
];

/** Fields that follow a preparation in a way of their own, or never. */
const NOT_OF_RECIPE: ReadonlySet<DraftField> = new Set<DraftField>([
  'bean_type',
  'method_of_preparation',
  'method_of_preparation_tool',
  'mill',
  'vessel',
  ...GRIND_FIELDS,
]);

/** The grind size follows the bean; dose and temperature stay. */
export function changeBean(
  draft: BrewDraft,
  beans: Pick<DraftValues, 'bean' | 'bean_parts'>,
  sources: ChangeSources,
): BrewDraft {
  const chosen = { bean_parts: undefined, ...beans };
  const grindFollows =
    follows(draft) &&
    sources.shows('grind_size') &&
    sources.fills('grind_size');
  return changed(
    draft,
    'bean_type',
    chosen,
    grindFollows ? grindOffers(draft, chosen, ['grind_size'], sources) : [],
  );
}

/**
 * Grind size, speed and timer follow grinder and burrs. A repeated brew keeps
 * the speed and timer it repeats; only its grind size means nothing on another
 * grinder.
 */
export function changeMill(
  draft: BrewDraft,
  mill: Pick<DraftValues, 'mill' | 'mill_burr'>,
  sources: ChangeSources,
): BrewDraft {
  const chosen = { mill_burr: undefined, ...mill };
  if (!follows(draft)) {
    return changed(draft, 'mill', chosen);
  }
  const fields: readonly GrindField[] =
    draft.entry === 'repeat' ? ['grind_size'] : GRIND_FIELDS;
  return changed(
    draft,
    'mill',
    chosen,
    grindOffers(draft, chosen, fields, sources),
    intersection(GRIND_FIELDS, hidden(draft, sources.shows)),
  );
}

/**
 * A new brew takes the values of the newest brew with the new preparation: of
 * the same bean, else of any. A repeated brew keeps its recipe. Values the new
 * form does not show go, so they are never stored.
 */
export function changePreparation(
  draft: BrewDraft,
  uuid: string,
  sources: PreparationSources,
): BrewDraft {
  const chosen = { method_of_preparation: uuid };
  const accessories: Offer = { field: 'method_of_preparation_tool' };
  if (!follows(draft)) {
    return changed(draft, 'method_of_preparation', chosen, [accessories]);
  }
  const recipe =
    draft.entry === 'new' ? recipeOffers(draft, uuid, sources) : [];
  const mill = recipe.find(({ field }) => field === 'mill')?.found?.values;
  return changed(
    draft,
    'method_of_preparation',
    chosen,
    [
      ...recipe,
      ...grindOffers(
        draft,
        { ...chosen, ...mill },
        mill ? GRIND_FIELDS : ['grind_size'],
        sources,
      ),
      ...vesselOffers(draft, uuid, sources),
      accessories,
    ],
    hidden(draft, sources.shows),
  );
}

/** Nothing follows in a stored brew, or once a brew has started. */
function follows(draft: BrewDraft): boolean {
  return draft.entry !== 'edit' && !draft.brewed;
}

function isEntered({ origins }: BrewDraft, field: DraftField): boolean {
  const kind = origins[field]?.kind;
  return kind === 'own' || kind === 'measured';
}

/** Fields whose values the form does not show; what was measured is kept. */
function hidden(draft: BrewDraft, shows: ChangeSources['shows']): DraftField[] {
  return hiddenFields(
    draft.values,
    shows,
    (field) => draft.origins[field]?.kind === 'measured',
  );
}

function grindOffers(
  draft: BrewDraft,
  chosen: Partial<DraftValues>,
  fields: readonly GrindField[],
  { index, fills, installedBurr }: ChangeSources,
): Offer[] {
  const values = { ...draft.values, ...chosen };
  const chain = grindChain(index, {
    group: beanAsGroup({ bean: values.bean }),
    mill: values.mill,
    burr: values.mill_burr || installedBurr(values.mill),
    preparation: values.method_of_preparation,
  });
  return fields.map((field) => {
    const { value, source } = chain[field];
    // An own value gets its suggestion also while nothing is filled.
    return value === undefined || !(fills(field) || isEntered(draft, field))
      ? { field }
      : {
          field,
          found: {
            values: typeof value === 'object' ? value : { [field]: value },
            source,
          },
        };
  });
}

function recipeOffers(
  draft: BrewDraft,
  uuid: string,
  sources: PreparationSources,
): Offer[] {
  const { index, fills, milliseconds } = sources;
  const newest = newestWith(index, {
    group: beanAsGroup({ bean: draft.values.bean }),
    preparation: uuid,
  });
  const earlier = valuesOfBrew(newest?.brew ?? {});
  const offer = (field: DraftField, values: Partial<DraftValues>): Offer => ({
    field,
    found: { values, source: sourceOf(newest.brew, newest.rule) },
  });

  const recipe = DRAFT_FIELDS.filter(
    (field) =>
      fills(field) &&
      !NOT_OF_RECIPE.has(field) &&
      !isOfParts(field, draft.values),
  ).map((field) =>
    isEmpty(field, earlier)
      ? { field }
      : offer(field, copiedValues(field, earlier, milliseconds)),
  );
  const mill = otherMill(draft, earlier, newest?.at, sources);
  return mill ? [offer('mill', mill), ...recipe] : recipe;
}

/**
 * The grinder of the earlier brew when it is another one or has other burrs. An
 * own grinder stays without a suggestion.
 */
function otherMill(
  draft: BrewDraft,
  earlier: DraftValues,
  at: number | undefined,
  { fills, openMill, installedBurr }: PreparationSources,
): Partial<DraftValues> | undefined {
  if (!fills('mill') || isEntered(draft, 'mill')) {
    return undefined;
  }
  const { mill, mill_burr } = draft.values;
  const burr = mill_burr || installedBurr(mill);
  const taken = takenMill(earlier, openMill, at);
  return taken && (taken.mill !== mill || (taken.mill_burr ?? burr) !== burr)
    ? taken
    : undefined;
}

/** An own vessel stays without a suggestion. */
function vesselOffers(
  draft: BrewDraft,
  uuid: string,
  { fills, vesselOf }: PreparationSources,
): Offer[] {
  if (!fills('vessel') || isEntered(draft, 'vessel')) {
    return [];
  }
  const vessel = vesselOf?.(uuid);
  return [
    {
      field: 'vessel',
      ...(vessel && {
        found: {
          values: { vessel },
          source: { rule: 'vessel-of-preparation' },
        },
      }),
    },
  ];
}

function differs(
  field: DraftField,
  before: DraftValues,
  after: DraftValues,
): boolean {
  return (
    !(isEmpty(field, before) && isEmpty(field, after)) &&
    DRAFT_KEYS[field].some((key) => !isEqual(before[key], after[key]))
  );
}

/**
 * The draft with the choice and what follows it, and a list of what that did.
 * The fields in `dropped` are emptied, whatever is offered for them.
 */
function changed(
  draft: BrewDraft,
  of: DraftChange['of'],
  chosen: Partial<DraftValues>,
  offers: readonly Offer[] = [],
  dropped: readonly DraftField[] = [],
): BrewDraft {
  const open = offers.filter(({ field }) => !dropped.includes(field));
  const taken = open.filter(
    ({ field }) =>
      // Accessories belong to the preparation, also those the user chose.
      field === 'method_of_preparation_tool' || !isEntered(draft, field),
  );
  const values = Object.assign(
    { ...draft.values, ...chosen },
    ...taken.map(({ field, found }) => found?.values ?? emptied(field)),
    ...dropped.map(emptied),
  ) as DraftValues;
  const fields = DRAFT_FIELDS.filter((field) => field !== of).map(
    (field) =>
      moved(
        field,
        draft.values,
        values,
        dropped.includes(field) ? 'dropped' : undefined,
      ) ?? kept(field, draft, open),
  );
  return {
    ...draft,
    values,
    origins: {
      ...omit(draft.origins, [...taken.map(({ field }) => field), ...dropped]),
      ...originsOf(taken),
      [of]: { kind: 'own' },
    },
    change: {
      of,
      fields: fields.filter((change) => change !== undefined),
      entered: [],
      before: draft,
    },
  };
}

function originsOf(taken: readonly Offer[]): Origins {
  return Object.fromEntries(
    taken
      .filter(({ found }) => found)
      .map(({ field, found }): [DraftField, Origin] => [
        field,
        { kind: 'prefilled', ...found.source },
      ]),
  );
}

/** What a field held and holds now; undefined when that is the same. */
function moved(
  field: DraftField,
  before: DraftValues,
  after: DraftValues,
  became: FieldChange['became'] = isEmpty(field, after) ? 'emptied' : 'changed',
): FieldChange | undefined {
  return differs(field, before, after)
    ? {
        field,
        became,
        before: pick(before, DRAFT_KEYS[field]),
        after: pick(after, DRAFT_KEYS[field]),
      }
    : undefined;
}

/** An entered value for which the choice would have brought another one. */
function kept(
  field: DraftField,
  { values, origins }: BrewDraft,
  offers: readonly Offer[],
): FieldChange | undefined {
  const suggestion = offers.find((offer) => offer.field === field)?.found;
  if (
    !suggestion ||
    !differs(field, values, { ...values, ...suggestion.values })
  ) {
    return undefined;
  }
  const own = pick(values, DRAFT_KEYS[field]);
  return {
    field,
    became: 'kept',
    before: own,
    after: own,
    ...(origins[field]?.kind === 'own' && { suggestion }),
  };
}

/** A value of the user or of a device, which stays with every change to come. */
export function enterValue(
  draft: BrewDraft,
  field: DraftField,
  entered: Readonly<Partial<DraftValues>>,
  kind: 'own' | 'measured',
): BrewDraft {
  const values = { ...draft.values, ...entered };
  const origin: Origin =
    kind === 'own' && field === 'grind_size'
      ? {
          kind,
          grindOf: pick(values, ['mill', 'mill_burr', 'method_of_preparation']),
        }
      : { kind };
  const { change } = draft;
  return {
    ...draft,
    values,
    origins: { ...draft.origins, [field]: origin },
    ...(change && {
      change: {
        ...change,
        fields: change.fields.filter((other) => other.field !== field),
        entered: [...change.entered.filter((other) => other !== field), field],
      },
    }),
  };
}

/** The user takes what a field would have got; it counts as taken over then. */
export function takeSuggestion(draft: BrewDraft, field: DraftField): BrewDraft {
  const { change, values: before } = draft;
  const suggestion = change?.fields.find(
    (other) => other.field === field,
  )?.suggestion;
  if (!suggestion) {
    return draft;
  }
  const values = { ...before, ...suggestion.values };
  return {
    ...draft,
    values,
    origins: {
      ...draft.origins,
      [field]: { kind: 'prefilled', ...suggestion.source },
    },
    change: {
      ...change,
      fields: change.fields.map((other) =>
        other.field === field ? moved(field, before, values) : other,
      ),
    },
  };
}

/**
 * The draft before its last change, with the change before that one. What was
 * entered since stays, unless it belongs to the choice that goes: the grind
 * size, the accessories of a preparation and what only its form `shows`. A
 * brew that has started stays as it is.
 */
export function undoChange(
  draft: BrewDraft,
  shows: ChangeSources['shows'],
): BrewDraft {
  const { change } = draft;
  if (!change || draft.brewed) {
    return draft;
  }
  const goes: DraftField[] = [...hidden(draft, shows), 'grind_size'];
  if (change.of === 'method_of_preparation') {
    goes.push('method_of_preparation_tool');
  }
  return difference(change.entered, goes).reduce(
    (restored, field) =>
      enterValue(
        restored,
        field,
        pick(draft.values, DRAFT_KEYS[field]),
        draft.origins[field]?.kind === 'measured' ? 'measured' : 'own',
      ),
    change.before,
  );
}
