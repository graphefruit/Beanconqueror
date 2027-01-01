import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import type { IBean } from '../../interfaces/bean/iBean';
import type {
  IHandoffBean,
  IHandoffEnvelope,
} from '../../interfaces/brew/IHandoff';
import type { IMill } from '../../interfaces/mill/iMill';
import type { IPreparation } from '../../interfaces/preparation/iPreparation';
import { segmentOf } from '../beans/bean-list-rules';
import { bagKey, packGroupKey } from '../beans/pack-group-rules';
import { groupedBy } from '../core/grouped-by';
import type { DeepReadonly } from '../core/read-only';
import { asText } from '../core/stored-entry-fields';
import { mergedMillByName } from '../mills/merge-rules';

/**
 * Which bean, method and grinder the brews of another app belong to, as pure
 * functions. The other app knows them only by the names it uses itself.
 */

interface NamedEntry {
  readonly name: string;
  readonly finished?: boolean;
  readonly config: { readonly uuid: string };
}

export type NameMatch<T> =
  | { readonly kind: 'exact' | 'similar'; readonly entry: T }
  | {
      readonly kind: 'several';
      readonly entries: readonly T[];
      /** What they have in common with what was sent. */
      readonly by: 'name' | 'similarName' | 'type';
    }
  /** No entry has the name. */
  | { readonly kind: 'none' }
  /** No name was sent. */
  | { readonly kind: 'nameless' };

/** Names that differ only in case, outer spaces or the way accents are written have one key. */
export function nameKey(name: unknown): string {
  return asText(name).normalize('NFC').trim().toLocaleLowerCase();
}

/**
 * An archived entry cannot be brewed with, and a brew filed there would be
 * looked for in vain: none of them is ever matched.
 */
export function usableEntries<T extends NamedEntry>(
  entries: readonly T[],
): T[] {
  return entries.filter((entry) => !entry.finished);
}

/** "xBloom" goes on as "xBloom Studio", but "Ode" does not as "Odessa". */
function goesOn(longer: string, shorter: string): boolean {
  return (
    longer.length > shorter.length &&
    longer.startsWith(shorter) &&
    /[\s\-_/]/.test(longer.charAt(shorter.length))
  );
}

/**
 * The entry with a name, else the only one whose name is the whole beginning
 * of it or the other way round: a sender often knows the maker and not the
 * model, and people type the model. Several that fit are left to the user,
 * who tells them apart on purpose.
 */
export function matchByName<T extends NamedEntry>(
  entries: readonly T[],
  name: unknown,
): NameMatch<T> {
  const sent = nameKey(name);
  if (!sent) {
    return { kind: 'nameless' };
  }
  const usable = usableEntries(entries).map((entry) => ({
    entry,
    key: nameKey(entry.name),
  }));
  const same = usable.filter(({ key }) => key === sent);
  const found =
    same.length > 0
      ? same
      : usable.filter(
          ({ key }) => key !== '' && (goesOn(key, sent) || goesOn(sent, key)),
        );
  if (found.length === 0) {
    return { kind: 'none' };
  }
  if (found.length === 1) {
    return {
      kind: same.length > 0 ? 'exact' : 'similar',
      entry: found[0].entry,
    };
  }
  return {
    kind: 'several',
    entries: found.map(({ entry }) => entry),
    by: same.length > 0 ? 'name' : 'similarName',
  };
}

type Bean = DeepReadonly<IBean>;

/**
 * As `matchByName`, but all bags of the same coffee are one hit, whichever of
 * them has the name: their names can differ, and an archived one still tells
 * the coffee. Taken is the first bag in stock, else the first frozen one, in
 * the order of `beans`; a coffee with archived bags only is never matched.
 */
export function beanMatch<T extends Bean>(
  beans: readonly T[],
  name: unknown,
): NameMatch<T> {
  const bags = groupedBy(beans, bagKey);
  const coffees = groupedBy(beans, (bean) =>
    packGroupKey(bean, bags.get(bagKey(bean))),
  );
  const names = [...coffees.values()].flatMap((coffee) => {
    const usable = usableEntries(coffee);
    const first =
      usable.find((bean) => segmentOf(bean) === 'open') ?? usable[0];
    return first
      ? coffee.map(({ name, config }) => ({ name, config, first }))
      : [];
  });
  const match = matchByName(names, name);
  if (match.kind === 'none' || match.kind === 'nameless') {
    return match;
  }
  if (match.kind !== 'several') {
    return { kind: match.kind, entry: match.entry.first };
  }
  const entries = [...new Set(match.entries.map(({ first }) => first))];
  return entries.length === 1
    ? { kind: match.by === 'name' ? 'exact' : 'similar', entry: entries[0] }
    : { ...match, entries };
}

/** Undefined for a type that this app does not know. */
export function knownPreparationType(
  type: unknown,
): PREPARATION_TYPES | undefined {
  return Object.values(PREPARATION_TYPES).find((known) => known === type);
}

type Method = NamedEntry & { readonly type?: unknown };

/** The methods of a known type that can be brewed with. */
export function methodsOfType<T extends Method>(
  methods: readonly T[],
  type: unknown,
): T[] {
  const known = knownPreparationType(type);
  return known === undefined
    ? []
    : usableEntries(methods).filter((method) => method.type === known);
}

/** The type goes before the name, which is free text on both sides. */
export function preparationMatch<T extends Method>(
  methods: readonly T[],
  name: unknown,
  type: unknown,
): NameMatch<T> {
  const ofType = methodsOfType(methods, type);
  if (ofType.length === 1) {
    return { kind: 'exact', entry: ofType[0] };
  }
  const match = matchByName(ofType.length > 0 ? ofType : methods, name);
  return ofType.length > 0 &&
    (match.kind === 'none' || match.kind === 'nameless')
    ? { kind: 'several', entries: ofType, by: 'type' }
    : match;
}

/**
 * A grinder that was merged into another is archived. Its name leads to the
 * grinder it went to, with its burrs, unless a current grinder has exactly
 * that name. One whose name only begins with it does not count: that is often
 * the one it went to, and its own burrs would be wrong.
 */
export function millMatch<T extends DeepReadonly<IMill>>(
  mills: readonly T[],
  name: unknown,
): NameMatch<T> & { readonly burr?: string } {
  const match = matchByName(mills, name);
  if (
    match.kind === 'nameless' ||
    match.kind === 'exact' ||
    (match.kind === 'several' && match.by === 'name')
  ) {
    return match;
  }
  const merged = mergedMillByName(
    mills,
    asText(name),
    (a, b) => nameKey(a) === nameKey(b),
  );
  const entry = mills.find(({ config }) => config.uuid === merged?.mill);
  return merged && entry ? { kind: 'exact', entry, burr: merged.burr } : match;
}

const BEAN_DETAILS = [
  'roaster',
  'roastingDate',
  'origin',
  'region',
  'farm',
  'farmer',
  'elevation',
  'process',
  'variety',
  'aromatics',
  'note',
  'beanMix',
  'decaffeinated',
] as const satisfies readonly (keyof IHandoffBean)[];

/** What was sent of a bean besides its name. Its picture is left out: it is not taken over. */
export function beanDetails(
  bean: IHandoffBean | undefined,
): (typeof BEAN_DETAILS)[number][] {
  return BEAN_DETAILS.filter((detail) => bean?.[detail] !== undefined);
}

/** What the user has, each in stored order; of the bags of a coffee the one to use first. */
export interface HandoffStock {
  readonly beans: readonly Bean[];
  readonly preparations: readonly DeepReadonly<IPreparation>[];
  readonly mills: readonly DeepReadonly<IMill>[];
}

/** One bean, method or grinder that was sent, for all brews that name it. */
export interface TakeoverChoice {
  readonly key: string;
  readonly of: 'bean' | 'preparation' | 'mill';
  /** Its name as it was sent, for `shownForeignText`; empty without one. */
  readonly sent: string;
  readonly state: 'found' | 'similar' | 'new' | 'choose' | 'empty';
  /** Why the user has to choose. */
  readonly because?: 'several' | 'notSent' | 'notListed';
  /** How many fit when several do. */
  readonly fitting?: number;
  /** The entry that is suggested, a grinder with its burrs. */
  readonly uuid?: string;
  readonly burr?: string;
  /** What would be created: by which of the brews, with how many details besides the name. */
  readonly creates?: { readonly from: number; readonly details: number };
  /** The brews that need it, by their place in the link. */
  readonly brews: readonly number[];
}

interface Sent {
  readonly envelope: IHandoffEnvelope;
  readonly at: number;
}

type Standing = Pick<
  TakeoverChoice,
  'state' | 'because' | 'fitting' | 'uuid' | 'burr'
>;

function standing(
  match: NameMatch<NamedEntry> & { readonly burr?: string },
  missing: Record<'none' | 'nameless', Standing>,
): Standing {
  switch (match.kind) {
    case 'exact':
    case 'similar':
      return {
        state: match.kind === 'exact' ? 'found' : 'similar',
        uuid: match.entry.config.uuid,
        ...(match.burr && { burr: match.burr }),
      };
    case 'several':
      return {
        state: 'choose',
        because: 'several',
        fitting: match.entries.length,
      };
    default:
      return missing[match.kind];
  }
}

const NEW: Standing = { state: 'new' };
const NOT_SENT: Standing = { state: 'choose', because: 'notSent' };

/** A line for each name: `keyOf` says which brews mean the same. */
function choicesOf(
  of: TakeoverChoice['of'],
  sent: readonly Sent[],
  nameOf: (envelope: IHandoffEnvelope) => unknown,
  standingOf: (envelope: IHandoffEnvelope) => Standing,
  typeOf: (envelope: IHandoffEnvelope) => string = () => '',
): TakeoverChoice[] {
  const lines = groupedBy(
    sent,
    ({ envelope }) => `${of}|${typeOf(envelope)}|${nameKey(nameOf(envelope))}`,
  );
  return [...lines].map(([key, brews]) => {
    const { envelope } = brews[0];
    const found = standingOf(envelope);
    return {
      key,
      of,
      sent: asText(nameOf(envelope)).trim(),
      ...found,
      ...(found.state === 'new' && {
        creates:
          of === 'bean'
            ? fullestBean(brews)
            : { from: brews[0].at, details: 0 },
      }),
      brews: brews.map(({ at }) => at),
    };
  });
}

/** Not every brew of a batch has to tell all of its bean. */
function fullestBean(
  brews: readonly Sent[],
): NonNullable<TakeoverChoice['creates']> {
  return brews
    .map(({ envelope, at }) => ({
      from: at,
      details: beanDetails(envelope.bean).length,
    }))
    .reduce((best, next) => (next.details > best.details ? next : best));
}

/**
 * Where the sent brews belong as it is suggested: a line for each bean, then
 * each method, then each grinder that they name, also for a name that is
 * missing. Nothing is ever replaced by an entry that only comes first.
 */
export function takeoverChoices(
  envelopes: readonly IHandoffEnvelope[],
  stock: HandoffStock,
): TakeoverChoice[] {
  const sent = envelopes.map((envelope, at) => ({ envelope, at }));
  return [
    ...choicesOf(
      'bean',
      sent,
      ({ bean }) => bean?.name,
      ({ bean }) =>
        standing(beanMatch(stock.beans, bean?.name), {
          none: NEW,
          nameless: NOT_SENT,
        }),
    ),
    ...choicesOf(
      'preparation',
      sent,
      ({ brew }) => brew.preparationMethod,
      ({ brew: { preparationMethod, preparationType } }) =>
        standing(
          preparationMatch(
            stock.preparations,
            preparationMethod,
            preparationType,
          ),
          {
            // Without its type nobody knows what to create.
            none: knownPreparationType(preparationType)
              ? NEW
              : { state: 'choose', because: 'notListed' },
            nameless: NOT_SENT,
          },
        ),
      ({ brew }) => knownPreparationType(brew.preparationType) ?? '',
    ),
    ...choicesOf(
      'mill',
      sent,
      ({ brew }) => brew.grinderName,
      ({ brew }) =>
        standing(millMatch(stock.mills, brew.grinderName), {
          none: NEW,
          nameless: { state: 'empty' },
        }),
    ),
  ];
}

/** The first line that still waits for a choice; `chosen` has the keys of those made. */
export function missingChoice(
  choices: readonly TakeoverChoice[],
  chosen: Pick<ReadonlyMap<string, unknown>, 'has'>,
): TakeoverChoice | undefined {
  return choices.find(
    ({ key, state }) => state === 'choose' && !chosen.has(key),
  );
}

/** Where the brews of a line go: to an entry, a grinder with its burrs, or to one that is created. */
export type HandoffTarget =
  | { readonly uuid: string; readonly burr?: string }
  | {
      /** The brew, by its place in the link, that tells what to create. */
      readonly createFrom: number;
      /**
       * The entries there were when this was chosen. One of the same name that
       * came since is taken instead: another link or an earlier try made it.
       */
      readonly known: ReadonlySet<string>;
    };

/** A line of `takeoverChoices` with what was chosen for it. */
export interface HandoffChoice extends Pick<
  TakeoverChoice,
  'key' | 'of' | 'brews'
> {
  /** Missing as long as nothing is chosen; a grinder can stay without. */
  readonly to?: HandoffTarget;
}

/** No brew can be stored without a bean and a method. */
export function waitsForChoice({ of, to }: HandoffChoice): boolean {
  return of !== 'mill' && to === undefined;
}

/** A link that holds more than the app takes in at once. */
export class HandoffTooMuchError extends Error {
  constructor(
    message: string,
    public readonly limit: 'bytes' | 'brews',
  ) {
    super(message);
  }
}

/** What the user can be told of a link that failed; the log has the exact reason. */
export function handoffProblem(error: unknown): 'unreadable' | 'tooMuch' {
  return error instanceof HandoffTooMuchError ? 'tooMuch' : 'unreadable';
}
