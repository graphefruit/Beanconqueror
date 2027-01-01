import {
  difference,
  intersection,
  isEqual,
  omit,
  partition,
  pick,
} from 'lodash';

import type { BeanPartWeight } from './brew-bean-form-rules';
import { beansWithout } from './brew-beans-undo-rules';
import {
  BrewDraft,
  BrewSource,
  DRAFT_FIELDS,
  DRAFT_KEYS,
  DraftChange,
  DraftField,
  DraftValues,
  FieldChange,
  FieldContent,
  FoundValue,
  GrindGround,
  Origin,
  Origins,
} from './brew-draft';
import {
  fittingGrind,
  followingGrind,
  GRIND_FIELDS,
  groundKey,
  MillSources,
  onOtherBurrs,
  takenMill,
} from './brew-draft-mill-rules';
import {
  copiedValues,
  DraftPreparation,
  DraftStart,
  EarlierBrew,
  emptied,
  hiddenFields,
  isEmpty,
  isOfParts,
  lastTarget,
  originOf,
  sourceOf,
  takenValue,
  TakingBrew,
  valueKeys,
  valuesOfBrew,
} from './brew-draft-rules';
import { beanAsGroup, GrindField } from './brew-prefill-index';
import { FoundBrew, newestWith } from './prefill-rules';
import { withoutWater, type Offer } from './target-rules';

/**
 * What follows when bean, preparation or grinder of a brew change, or the
 * earlier brew it is filled from, as pure functions. What was taken over
 * follows. What the user or a device entered stays, and a value of the user
 * gets the other one as a suggestion. A grind size never comes from another
 * grinder, other burrs or another preparation, and one that was taken over does
 * not stay beside them. The bean never follows.
 */

export interface ChangeSources extends MillSources {
  /** Whether the form shows a field once the change is made. */
  readonly shows: (field: DraftField) => boolean;
  /** Whether the change may fill a field, see `filledFields`. */
  readonly fills: (field: DraftField) => boolean;
}

/** What a change of the preparation asks besides. */
export type PreparationSources = ChangeSources &
  Pick<DraftStart, 'milliseconds' | 'vesselOf'>;

/** What a change of the source asks besides: the accessories of the preparation. */
export type EarlierBrewSources = ChangeSources &
  Pick<DraftStart, 'milliseconds'> &
  Pick<DraftPreparation, 'tools'>;

/** Fields that follow a preparation in a way of their own, or never. */
const NOT_OF_RECIPE: ReadonlySet<DraftField> = new Set<DraftField>([
  'bean_type',
  'method_of_preparation',
  'method_of_preparation_tool',
  'mill',
  'vessel',
  'target_weight',
  ...GRIND_FIELDS,
]);

/** The beans of a brew; several bring their weights along, which somebody has entered. */
export type ChosenBeans = Pick<DraftValues, 'bean' | 'bean_parts'> &
  Partial<Pick<DraftValues, BeanPartWeight>>;

const WEIGHTS: readonly BeanPartWeight[] = ['grind_weight', 'bean_weight_in'];

/** Grind size and target follow the first bean; temperature and dose stay, but for the weights of several. */
export function changeBean(
  draft: BrewDraft,
  beans: ChosenBeans,
  sources: ChangeSources,
): BrewDraft {
  const chosen = { bean_parts: undefined, ...beans };
  const grindFollows =
    beans.bean !== draft.values.bean &&
    follows(draft) &&
    sources.shows('grind_size') &&
    sources.fills('grind_size');
  const next = changed(draft, 'bean_type', chosen, [
    ...(grindFollows
      ? grindOffers(draft, chosen, ['grind_size'], sources)
      : []),
    ...(beans.bean !== draft.values.bean
      ? targetOffers(draft, chosen, sources)
      : []),
  ]);
  // Nobody has entered the 0 of a bean that has no weight yet.
  const [none, weighed] = partition(
    WEIGHTS.filter((field) => field in beans),
    (field) => isEmpty(field, next.values),
  );
  return {
    ...next,
    origins: {
      ...omit(next.origins, none),
      ...Object.fromEntries(weighed.map((field) => [field, { kind: 'own' }])),
    },
  };
}

/** Grind size, speed and timer follow grinder and burrs. */
export function changeMill(
  draft: BrewDraft,
  mill: Pick<DraftValues, 'mill' | 'mill_burr'>,
  sources: ChangeSources,
): BrewDraft {
  const chosen = { mill_burr: undefined, ...mill };
  if (!follows(draft)) {
    return withGrindOf(changed(draft, 'mill', chosen), draft);
  }
  return changed(
    draft,
    'mill',
    chosen,
    grindOffers(draft, chosen, followingGrind(draft.entry), sources),
    hiddenOfGrinder(draft, sources.shows),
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
    return withGrindOf(
      changed(draft, 'method_of_preparation', chosen, [accessories]),
      draft,
    );
  }
  const newest =
    draft.entry === 'new' ? newestOf(draft, uuid, sources) : undefined;
  const recipe =
    draft.entry === 'new' ? recipeOffers(draft, newest, sources) : [];
  const mill = recipe.find(({ field }) => field === 'mill')?.found?.values;
  const next = changed(
    draft,
    'method_of_preparation',
    chosen,
    [
      ...recipe,
      ...targetOffers(draft, chosen, sources),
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
  return newest && recipe.length > 0
    ? lookedUpIn(next, sourceOf(newest.brew, newest.rule))
    : next;
}

/** The brew that a new one takes its recipe from with another preparation. */
function newestOf(
  { values }: BrewDraft,
  preparation: string,
  { index }: MillSources,
): FoundBrew | undefined {
  const group = beanAsGroup({ bean: values.bean });
  return newestWith(index(), { group, preparation });
}

function lookedUpIn(draft: BrewDraft, from: BrewSource): BrewDraft {
  return { ...draft, change: { ...draft.change, from } };
}

/** Fields that follow another earlier brew in a way of their own, or never. */
const NOT_OF_SOURCE: ReadonlySet<DraftField> = new Set<DraftField>([
  'bean_type',
  'method_of_preparation',
  'mill',
]);

/**
 * Another earlier brew with the preparation of this one to take the values
 * from: this brew then holds what it would have if it had been opened with
 * that one. Its bean and preparation stay, which the user has chosen.
 */
export function changeSource(
  draft: BrewDraft,
  brew: object,
  sources: EarlierBrewSources,
): BrewDraft {
  if (!follows(draft)) {
    return draft;
  }
  const from: EarlierBrew = {
    values: valuesOfBrew(brew),
    source: sourceOf(brew, 'chosen'),
    method: draft.values.method_of_preparation,
    tools: sources.tools,
  };
  const taking: TakingBrew = { ...sources, entry: draft.entry };
  const mill = sourceMill(draft, from, taking, sources);
  const values = { ...draft.values, ...mill?.found.values };
  const others = DRAFT_FIELDS.filter(
    (field) =>
      sources.shows(field) &&
      sources.fills(field) &&
      !NOT_OF_SOURCE.has(field) &&
      !isOfParts(field, draft.values) &&
      // That of a new brew goes with its preparation, whatever brew it is.
      (field !== 'vessel' || draft.entry === 'repeat'),
  ).map((field): Offer => {
    // Whether the water goes with the target is told once that is known, see withoutWater().
    const found = takenValue(field, from, taking, {
      ...values,
      target_weight: 0,
    });
    return found && !isEmpty(field, found.values)
      ? { field, found }
      : { field };
  });
  const next = mill
    ? changed(
        draft,
        'source',
        {},
        [mill, ...others],
        hiddenOfGrinder(draft, sources.shows),
      )
    : changed(draft, 'source', {}, others);
  return lookedUpIn(next, from.source);
}

/** The grinder of the earlier brew, when it is another one or has other burrs. */
function sourceMill(
  draft: BrewDraft,
  from: EarlierBrew,
  taking: TakingBrew,
  { shows, fills }: ChangeSources,
): Offer | undefined {
  const found =
    shows('mill') && fills('mill') && !isEntered(draft, 'mill')
      ? takenValue('mill', from, taking, draft.values)
      : undefined;
  const before = draft.values;
  const isOther =
    found !== undefined &&
    (before.mill === '' ||
      onOtherBurrs(before, { ...before, ...found.values }, taking));
  return isOther ? { field: 'mill', found } : undefined;
}

/**
 * A draft where grind settings stand beside another grinder or method than in `from`, as
 * they have not followed: each says then what it was set for, unless it does so already.
 */
export function withGrindOf(
  draft: BrewDraft,
  from: BrewDraft,
  fields: readonly DraftField[] = GRIND_FIELDS,
): BrewDraft {
  const grindOf = groundOf(from.values);
  const said = GRIND_FIELDS.filter(
    (field) =>
      fields.includes(field) &&
      !isEmpty(field, draft.values) &&
      !originOf(draft, field).grindOf &&
      groundKey(field, draft.values) !== groundKey(field, grindOf),
  ).map((field) => [field, { ...originOf(draft, field), grindOf }]);
  return {
    ...draft,
    origins: { ...draft.origins, ...Object.fromEntries(said) },
  };
}

function groundOf(values: Readonly<DraftValues>): GrindGround {
  return pick(values, ['mill', 'mill_burr', 'method_of_preparation']);
}

/** Nothing follows in a stored brew, or once a brew has started. */
function follows(
  draft: BrewDraft,
): draft is BrewDraft & { readonly entry: 'new' | 'repeat' } {
  return draft.entry !== 'edit' && !draft.brewed;
}

/** Whether the user or a device has put something into a field, or the user has cleared it. */
export function isEntered({ origins }: BrewDraft, field: DraftField): boolean {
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

/** What another grinder does not have. */
function hiddenOfGrinder(
  draft: BrewDraft,
  shows: ChangeSources['shows'],
): DraftField[] {
  return intersection(GRIND_FIELDS, hidden(draft, shows));
}

function grindOffers(
  draft: BrewDraft,
  chosen: Partial<DraftValues>,
  fields: readonly GrindField[],
  sources: ChangeSources,
): Offer[] {
  const fitting = fittingGrind({ ...draft.values, ...chosen }, sources);
  return fields.map((field) =>
    // An own value gets its suggestion also while nothing is filled.
    sources.fills(field) || isEntered(draft, field)
      ? { field, found: fitting(field) }
      : { field },
  );
}

function recipeOffers(
  draft: BrewDraft,
  newest: FoundBrew | undefined,
  sources: PreparationSources,
): Offer[] {
  const { fills, milliseconds } = sources;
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
  const mill = otherMill(draft, earlier, sources);
  return mill ? [offer('mill', mill), ...recipe] : recipe;
}

/**
 * The grinder of the earlier brew when it is another one. An own grinder stays
 * without a suggestion.
 */
function otherMill(
  draft: BrewDraft,
  earlier: DraftValues,
  sources: PreparationSources,
): Partial<DraftValues> | undefined {
  return sources.fills('mill') &&
    !isEntered(draft, 'mill') &&
    earlier.mill !== draft.values.mill
    ? takenMill(earlier, 'new', sources)
    : undefined;
}

/** A repeated brew keeps the target that it repeats. */
function targetOffers(
  draft: BrewDraft,
  chosen: Partial<DraftValues>,
  sources: ChangeSources,
): Offer[] {
  const field = 'target_weight';
  return follows(draft) &&
    draft.entry === 'new' &&
    sources.shows(field) &&
    sources.fills(field)
    ? [{ field, found: lastTarget({ ...draft.values, ...chosen }, sources) }]
    : [];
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

/** Whether a field holds something else; two empty ones do not, whatever their unit. */
export function differs(
  field: DraftField,
  before: Readonly<DraftValues>,
  after: Readonly<DraftValues>,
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
  const shown = offers.filter(({ field }) => !dropped.includes(field));
  const open =
    follows(draft) && !dropped.includes('target_weight')
      ? withoutWater(shown, draft.values, (field) => isEntered(draft, field))
      : shown;
  const taken = open.filter(
    ({ field }) =>
      // Accessories belong to the preparation, also those the user chose.
      (of === 'method_of_preparation' &&
        field === 'method_of_preparation_tool') ||
      !isEntered(draft, field),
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
      // The source is no field, each value names it itself.
      ...(of !== 'source' && { [of]: { kind: 'own' } }),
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

function ownOrigin(field: DraftField, values: Readonly<DraftValues>): Origin {
  return field === 'grind_size'
    ? { kind: 'own', grindOf: groundOf(values) }
    : { kind: 'own' };
}

/** What fields hold and where that comes from, of a draft or only of some of them. */
interface HeldFields {
  readonly values: Readonly<Partial<DraftValues>>;
  readonly origins: Origins;
}

/** A field as `from` holds it, instead of what `draft` has in it. */
export function withFieldOf(
  draft: BrewDraft,
  field: DraftField,
  from: HeldFields,
): BrewDraft {
  return {
    ...draft,
    values: {
      ...omit(draft.values, DRAFT_KEYS[field]),
      ...pick(from.values, DRAFT_KEYS[field]),
    } as DraftValues,
    origins: { ...omit(draft.origins, field), ...pick(from.origins, field) },
  };
}

/** The last change once a field was entered after it, so its undo leaves that. */
export function enteredSince(
  change: DraftChange,
  field: DraftField,
): DraftChange {
  return {
    ...change,
    fields: change.fields.filter((other) => other.field !== field),
    entered: [...change.entered.filter((other) => other !== field), field],
  };
}

function withEntered(
  draft: BrewDraft,
  field: DraftField,
  from: HeldFields,
): BrewDraft {
  const next = withFieldOf(draft, field, from);
  return draft.change
    ? { ...next, change: enteredSince(draft.change, field) }
    : next;
}

/**
 * What the user or a device puts into a field; it stays with every change to come. A unit
 * alone is no value: with it an empty field is as empty as before, and a weighed amount still
 * is one.
 */
export function enterValue(
  draft: BrewDraft,
  field: DraftField,
  content: FieldContent,
  kind: 'own' | 'measured',
): BrewDraft {
  // No milliseconds, no second bean and no burrs stay of what stood there before.
  const cleared = {
    ...omit(draft.values, valueKeys(field)),
    ...emptied(field),
  } as DraftValues;
  if (content === 'emptied') {
    return withEntered(draft, field, {
      values: cleared,
      origins: { [field]: { kind: 'own', emptied: true } },
    });
  }
  const isUnit = !valueKeys(field).some((key) => key in content);
  const values = { ...(isUnit ? draft.values : cleared), ...content };
  const isMeasured = originOf(draft, field).kind === 'measured';
  if (isUnit && (isMeasured || isEmpty(field, values))) {
    return withEntered(draft, field, { values, origins: draft.origins });
  }
  const origin = kind === 'own' ? ownOrigin(field, values) : { kind };
  return withEntered(draft, field, { values, origins: { [field]: origin } });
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
 * size, the accessories of a preparation and what only its form `shows`. Of
 * several beans only the one that was chosen goes back, see `beansWithout()`. A choice from before the start
 * stays, one that was put right since can be taken back.
 */
export function undoChange(
  draft: BrewDraft,
  shows: ChangeSources['shows'],
): BrewDraft {
  const { change } = draft;
  if (!change || (draft.brewed && !change.before.brewed)) {
    return draft;
  }
  const goes = hidden(draft, shows);
  if (change.of === 'method_of_preparation') {
    goes.push('method_of_preparation_tool');
  }
  // Another source leaves bean and preparation, so a grind size only goes with
  // the grinder that it may have brought.
  if (
    change.of !== 'source' ||
    differs('mill', change.before.values, draft.values)
  ) {
    goes.push('grind_size');
  }
  // The weights of several beans are in the beans: both stay, or go with the bean that was chosen.
  const staysWithBeans =
    change.of !== 'bean_type' && change.entered.includes('bean_type');
  if (!staysWithBeans) {
    goes.push('bean_type');
  }
  const restored = difference(change.entered, goes)
    .filter(
      (field) => staysWithBeans || !isOfParts(field, change.before.values),
    )
    .reduce((next, field) => withEntered(next, field, draft), change.before);
  const beans = change.of === 'bean_type' && beansWithout(change, draft.values);
  return beans
    ? { ...restored, values: { ...restored.values, ...beans } }
    : restored;
}
