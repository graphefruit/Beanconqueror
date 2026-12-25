import type {
  FieldView,
  FieldWords,
} from '../../../../stores/brews/field-view';
import { numberIn } from '../../../../stores/brews/grind-step-rules';
import { grindText } from '../../../../stores/core/value-text';
import { shownGrind, writtenGrind } from '../../../../stores/mills/grind-scale';
import type { ChosenView } from './chosen-view';
import type { EarlierGrind, EarlierGrinds, GrindView } from './grind-view';

/** What the grind size of a brew is compared with follows from. */
export interface EarlierGrindFacts {
  readonly size: FieldView;
  /** It was filled in from a brew with another bean, see beanOfGrind(). */
  readonly isOfOtherBean: boolean;
  /** Those of the last brews with this bean, as they are stored, see lastGrinds(). */
  readonly last: readonly string[];
  readonly words: FieldWords;
}

/** What the grind size on the plate follows from. */
export interface GrindFacts extends EarlierGrindFacts {
  readonly mill?: ChosenView;
  /** What a step leads to, as it is stored. */
  readonly steps: { readonly finer?: string; readonly coarser?: string };
}

/** A grind size as a screen reader says it, "24 clicks". */
export function saidGrind(
  stored: string,
  { grindScale, ...words }: FieldWords,
): string {
  const mill = { grind_scale: grindScale };
  return grindText(stored, mill, words.language, words.t)?.spoken ?? stored;
}

function earlierGrind(stored: string, words: FieldWords): EarlierGrind {
  const shown = shownGrind(stored, words.grindScale, words.language);
  return {
    text: writtenGrind(shown)?.number ?? shown,
    said: saidGrind(stored, words),
    stored,
  };
}

/** What stands beside the grind size, or below one in words. */
export function earlierGrinds({
  size,
  isOfOtherBean,
  last,
  words,
}: EarlierGrindFacts): EarlierGrinds {
  // One that was set for another grinder says so in their place.
  const isOffered = size.tools.includes('lastGrinds') && !size.hint;
  const own = isOffered ? last : [];
  return {
    last: own.map((stored) => earlierGrind(stored, words)),
    // Those of this bean can be taken, and their sheet says where the one that is set comes from.
    isOfOtherBean: isOfOtherBean && own.length === 0,
  };
}

/** Whether there is anything to compare a grind size with. */
export function hasEarlier({ last, isOfOtherBean }: EarlierGrinds): boolean {
  return last.length > 0 || isOfOtherBean;
}

/** The number, and what is behind it where no scale but the text itself says that. */
function numberOf({
  size,
  words,
}: EarlierGrindFacts): Pick<GrindView, 'size' | 'ownUnit'> {
  const { label, text, state, fresh, hint } = size;
  const written = size.unit ? undefined : writtenGrind(text);
  const unit = size.unit ?? written?.unit.trim();
  // One of another grinder, or from before this one got its scale, means nothing here.
  const goesAlong = words.grindScale.kind === 'text' && !hint;
  const ownUnit = goesAlong ? written?.unit : '';
  // That of another grinder does not count in the scale of this one.
  const number = hint ? NaN : numberIn(text, words.grindScale);
  return {
    ...(ownUnit && { ownUnit }),
    size: {
      field: 'grind_size',
      label,
      text: written?.number ?? text,
      ...(!Number.isNaN(number) && { number }),
      ...(unit && { unit }),
      isNamedByUnit: !!unit && text !== '',
      state,
      fresh,
      inWords: size.keyboard === 'text',
    },
  };
}

/** The longest of a number and of those that a step leads to: 14 takes as much room as 14.5. */
function widestOf(
  { size }: Pick<GrindView, 'size'>,
  { steps: { finer, coarser }, words }: GrindFacts,
): string | undefined {
  // A unit stands right behind its number, so nothing is kept free there.
  if (size.text === '' || size.isNamedByUnit) {
    return undefined;
  }
  return [finer, coarser]
    .filter((step) => step !== undefined)
    .map((step) => earlierGrind(step, words).text)
    .reduce(
      (widest, text) => (text.length > widest.length ? text : widest),
      size.text,
    );
}

export function grindView(facts: GrindFacts): GrindView {
  const { mill, steps, words } = facts;
  const { hint } = facts.size;
  const number = numberOf(facts);
  const widest = widestOf(number, facts);
  return {
    ...earlierGrinds(facts),
    ...number,
    ...(widest && { widest }),
    ...(mill && { mill }),
    ...(hint && { hint }),
    ...(steps.finer && { finer: saidGrind(steps.finer, words) }),
    ...(steps.coarser && { coarser: saidGrind(steps.coarser, words) }),
  };
}

/** What was typed in the place of a number whose unit is a part of its text. */
export function typedGrind(typed: string, ownUnit = ''): string {
  const written = writtenGrind(typed);
  return written?.unit === '' ? written.number + ownUnit : typed;
}
