import { burrIdOfBrew, BurrMill, takenBurr } from '../mills/burr-rules';
import { BrewDraft, DraftValues, FoundValue, GrindGround } from './brew-draft';
import {
  beanAsGroup,
  GrindField,
  millKey,
  PrefillIndex,
} from './brew-prefill-index';
import { burrInMill, grindChain, GrindChoice } from './prefill-rules';

/**
 * The grinder and the burrs of a brew while it is prepared, and the grind
 * settings that go with them, as pure functions. The same grind size means
 * something else on another grinder or other burrs.
 */

/** Where grinders and earlier brews are looked up. */
export interface MillSources {
  /** The index of the stored brews; it is only asked for when it decides. */
  readonly index: () => PrefillIndex;
  /** Finds a grinder that is stored and not archived. */
  readonly openMill: (uuid: string) => BurrMill | undefined;
}

type MillValues = Readonly<Pick<DraftValues, 'mill' | 'mill_burr'>>;

export const GRIND_FIELDS: readonly GrindField[] = [
  'grind_size',
  'mill_speed',
  'mill_timer',
];

/**
 * What follows another grinder or other burrs. A repeated brew keeps the speed
 * and timer it repeats; only its grind size means nothing there.
 */
export function followingGrind(
  entry: BrewDraft['entry'],
): readonly GrindField[] {
  return entry === 'repeat' ? ['grind_size'] : GRIND_FIELDS;
}

/** The burrs a brew is ground with: those it names, else those in its grinder. */
function burrOf(
  { mill, mill_burr }: MillValues,
  { index, openMill }: MillSources,
): string | undefined {
  if (mill_burr) {
    return mill_burr;
  }
  const open = openMill(mill);
  return open && burrInMill(open, index);
}

/**
 * The grinder of an earlier brew, unless it is archived. A new brew gets it
 * with the burrs that are in it now, a repeated one with those of the brew it
 * repeats.
 */
export function takenMill(
  { mill, mill_burr }: MillValues,
  entry: 'new' | 'repeat',
  { index, openMill }: MillSources,
): MillValues | undefined {
  const open = openMill(mill);
  return (
    open && {
      mill,
      mill_burr:
        entry === 'new'
          ? burrInMill(open, index)
          : takenBurr(open, { mill_burr }),
    }
  );
}

/**
 * Whether a brew has another grinder or other burrs than an earlier one, so
 * that the grind size of that one means nothing for it. Without a grinder there
 * is none it would be wrong for.
 */
export function onOtherBurrs(
  brew: MillValues,
  earlier: MillValues,
  sources: MillSources,
): boolean {
  if (brew.mill !== earlier.mill) {
    return brew.mill !== '';
  }
  const mill = sources.openMill(brew.mill);
  return (
    !!mill &&
    burrIdOfBrew(mill, { mill_burr: burrOf(brew, sources) }) !==
      burrIdOfBrew(mill, earlier)
  );
}

/**
 * The grinder with the burrs that the grind size of a brew was set for, where the brew has
 * others: the number means nothing on them. One that was taken over goes with its grinder,
 * and only stays beside another one in a brew that has started or is stored.
 */
export function otherGrinder(
  { values, origins }: BrewDraft,
  sources: MillSources,
): MillValues | undefined {
  const grindOf = origins.grind_size?.grindOf;
  return grindOf &&
    !isNamedLike(values, grindOf) &&
    onOtherBurrs(values, grindOf, sources)
    ? { mill: grindOf.mill, mill_burr: grindOf.mill_burr }
    : undefined;
}

/** The burrs of one brew are the same ones at any time, also where it does not say which. */
function isNamedLike(one: MillValues, other: MillValues): boolean {
  return (
    one.mill === other.mill && (one.mill_burr || '') === (other.mill_burr || '')
  );
}

/** The key of what a grind setting goes by; speed and timer stay with another method. */
export function groundKey(
  field: GrindField,
  { mill, mill_burr, method_of_preparation }: GrindGround,
): string {
  return millKey(
    mill,
    mill_burr ?? '',
    field === 'grind_size' ? method_of_preparation : '',
  );
}

/** The grind settings that go with the grinder: those taken over, as what was entered stays. */
export function takenGrindFields({ entry, origins }: BrewDraft): GrindField[] {
  return followingGrind(entry).filter(
    (field) => origins[field]?.kind === 'prefilled',
  );
}

/**
 * Those of them that were set for another grinder, other burrs or another method than the
 * brew has now: it had started by then, so they did not follow.
 */
export function grindLeftBehind(draft: BrewDraft): GrindField[] {
  const { values, origins } = draft;
  return takenGrindFields(draft).filter((field) => {
    const { grindOf } = origins[field];
    return (
      grindOf !== undefined &&
      groundKey(field, grindOf) !== groundKey(field, values)
    );
  });
}

/** What the grind settings of a brew go by: its bean, grinder, burrs and preparation. */
export function grindChoice(
  values: Readonly<DraftValues>,
  sources: MillSources,
): GrindChoice {
  return {
    group: beanAsGroup({ bean: values.bean }),
    mill: values.mill,
    burr: burrOf(values, sources),
    preparation: values.method_of_preparation,
  };
}

/** The grind settings that go with what a brew has chosen, see `grindChain`. */
export function fittingGrind(
  values: Readonly<DraftValues>,
  sources: MillSources,
): (field: GrindField) => FoundValue | undefined {
  const chain = grindChain(sources.index(), grindChoice(values, sources));
  return (field) => {
    const { value, source } = chain[field];
    return value === undefined
      ? undefined
      : {
          values: typeof value === 'object' ? value : { [field]: value },
          source,
        };
  };
}
