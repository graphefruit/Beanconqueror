import type { StartStop } from '../preparations/stop-weight-rules';
import { storedOne, type ChoiceSources } from './brew-choice-rules';
import type { BrewDraft, BrewSource, PrefillSource } from './brew-draft';
import { GRIND_FIELDS } from './brew-draft-mill-rules';
import { filledFields, startsFromEarlierBrew } from './brew-draft-rules';
import type { GrindField } from './brew-prefill-index';
import type { ChangedOf, ChangeFacts, SeenChange } from './changed-value-rules';
import { isStopOfPage } from './machine-choice-rules';
import { newestWith } from './prefill-rules';

/**
 * Where the values come from that the last choice in a brew has brought, and why it has brought
 * none, as a pure function. It goes value by value, as a grind size can be that of another brew
 * than the recipe beside it.
 */

export type ChangeOrigin =
  /** An earlier brew has all of the recipe; `isOffered` where nothing of it was taken over. */
  | { readonly by: 'brew'; readonly at: number; readonly isOffered: boolean }
  /** Used last with this bean, else with this grinder and its burrs. */
  | { readonly by: 'bean' | 'mill'; readonly fields: readonly GrindField[] }
  /** The vessel that was used last with the method. */
  | { readonly by: 'vessel' }
  /** The weight to stop at, as the page of the machine says. */
  | { readonly by: 'stop'; readonly from: StartStop['from'] }
  /** Nobody has brewed with this method yet, or ground for it with this grinder. */
  | { readonly by: 'noBrew' | 'noGrind' }
  /** Nothing is filled in with this method, or `isElsewhere` with another one. */
  | { readonly by: 'off'; readonly isElsewhere: boolean }
  /** Others are filled in, but never these. */
  | { readonly by: 'notFilled'; readonly fields: readonly GrindField[] };

export type OriginSources = Pick<
  ChoiceSources,
  'settings' | 'methods' | 'index'
>;

/** What goes by the grinder, by the method or by its machine, and not by an earlier brew. */
const NOT_OF_RECIPE: ReadonlySet<ChangedOf> = new Set<ChangedOf>([
  ...GRIND_FIELDS,
  'method_of_preparation_tool',
  'vessel',
  'stop',
]);

/** A value that came with the choice, or could have. */
interface Brought {
  readonly of: ChangedOf;
  readonly source?: PrefillSource;
  readonly isOffered: boolean;
}

function broughtBy(
  { origins, change }: BrewDraft,
  { changed, kept }: SeenChange,
): Brought[] {
  const found = (of: ChangedOf): PrefillSource | undefined => {
    const origin = of === 'stop' ? undefined : origins[of];
    return origin?.kind === 'prefilled' ? origin : undefined;
  };
  const offered = (of: ChangedOf) =>
    change.fields.find(({ field }) => field === of)?.suggestion?.source;
  // What somebody has entered can come back with its field, and is from no other brew.
  const isOwn = (of: ChangedOf) => of !== 'stop' && origins[of]?.kind === 'own';
  return [
    ...changed
      .filter(({ of, became }) => became !== 'dropped' && !isOwn(of))
      .map(({ of }) => ({ of, source: found(of), isOffered: false })),
    ...kept
      .filter(({ instead }) => instead)
      .map(({ of }) => ({ of, source: offered(of), isOffered: true })),
  ];
}

function isFrom(
  source: PrefillSource | undefined,
  brew: BrewSource | undefined,
): boolean {
  return (
    brew !== undefined &&
    source !== undefined &&
    'brew' in source &&
    source.brew === brew.brew
  );
}

/** What is empty since then is so in the earlier brew as well. */
function recipeOrigin(
  { change: { from } }: BrewDraft,
  brought: readonly Brought[],
  bringsMill: boolean,
): ChangeOrigin | undefined {
  const ofIt = brought.filter(
    ({ of, source }) => !NOT_OF_RECIPE.has(of) || isFrom(source, from),
  );
  return from && (bringsMill || ofIt.length > 0)
    ? {
        by: 'brew',
        at: from.at,
        isOffered: !bringsMill && ofIt.every(({ isOffered }) => isOffered),
      }
    : undefined;
}

const GRIND_RULES = [
  ['group-mill-preparation', 'bean'],
  ['mill-preparation', 'mill'],
] as const;

function grindOrigins(brought: readonly Brought[]): ChangeOrigin[] {
  return GRIND_RULES.map(([rule, by]) => ({
    by,
    fields: GRIND_FIELDS.filter((field) =>
      brought.some(({ of, source }) => of === field && source?.rule === rule),
    ),
  })).filter(({ fields }) => fields.length > 0);
}

/** Why a value is empty since then. */
function reasonsForNone(
  { values, entry, change }: BrewDraft & { readonly entry: 'new' | 'repeat' },
  { changed }: SeenChange,
  { settings, methods, index }: OriginSources,
): ChangeOrigin[] {
  const isEmptied = (field: ChangedOf) =>
    changed.some(({ of, became }) => of === field && became === 'emptied');
  const grind = GRIND_FIELDS.filter(isEmptied);
  const method = storedOne(methods, values.method_of_preparation);
  if (entry === 'new' && !startsFromEarlierBrew(method, settings)) {
    const isElsewhere = methods.some(
      (other) => !other.finished && startsFromEarlierBrew(other, settings),
    );
    return grind.length > 0 ? [{ by: 'off', isElsewhere }] : [];
  }
  const fills = filledFields(entry, method, settings);
  const never = grind.filter((field) => !fills(field));
  const isUnused =
    change.of === 'method_of_preparation' &&
    !newestWith(index(), {
      group: '',
      preparation: values.method_of_preparation,
    });
  const isNoneYet = isUnused
    ? changed.some(({ of }) => !NOT_OF_RECIPE.has(of) && isEmptied(of)) ||
      grind.length > never.length
    : isEmptied('grind_size') && fills('grind_size');
  return [
    ...(isNoneYet ? [{ by: isUnused ? 'noBrew' : 'noGrind' } as const] : []),
    ...(never.length > 0 ? [{ by: 'notFilled', fields: never } as const] : []),
  ];
}

function stopOrigin(
  { stops, now }: ChangeFacts,
  { changed, kept }: SeenChange,
): ChangeOrigin | undefined {
  const isStop = ({ of }: { readonly of: ChangedOf }) => of === 'stop';
  if (kept.some(isStop)) {
    return { by: 'stop', from: stops.instead.from };
  }
  const { stopFrom } = now.facts.entry;
  return changed.some(isStop) && isStopOfPage(stopFrom)
    ? { by: 'stop', from: stopFrom }
    : undefined;
}

/**
 * In the order in which they are told. Nothing follows in a stored brew or once one has started,
 * and another source names its brew itself.
 */
export function changeOrigins(
  facts: ChangeFacts,
  seen: SeenChange,
  sources: OriginSources,
): readonly ChangeOrigin[] {
  const { draft } = facts.now.facts.entry;
  const { change, brewed, entry } = draft;
  if (brewed || entry === 'edit' || change.of === 'source') {
    return [];
  }
  const brought = broughtBy(draft, seen);
  const recipe = recipeOrigin(draft, brought, seen.bringsMill);
  const others = brought.filter(({ source }) => !isFrom(source, change.from));
  const hasVessel = others.some(
    ({ source }) => source?.rule === 'vessel-of-preparation',
  );
  return [
    recipe,
    ...grindOrigins(others),
    ...reasonsForNone({ ...draft, entry }, seen, sources),
    hasVessel ? ({ by: 'vessel' } as const) : undefined,
    stopOrigin(facts, seen),
  ].filter((origin) => origin !== undefined);
}
