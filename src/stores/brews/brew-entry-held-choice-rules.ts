import { isEqual, omit } from 'lodash';

import {
  inMilliseconds,
  type ClockTime,
} from '../../brew-session/rules/timer-status';
import { keepsSwap } from './brew-beans-undo-rules';
import {
  chooseBean,
  chooseMill,
  choosePreparation,
  chooseSource,
  fieldsWith,
} from './brew-choice-rules';
import {
  BrewDraft,
  DRAFT_FIELDS,
  DraftValues,
  FieldChange,
} from './brew-draft';
import {
  withAnotherBean,
  withBeanAt,
  withoutBean,
  type ChooseBeans,
} from './brew-entry-beans-rules';
import type { HeldEntry, HeldSources, NextHeld } from './brew-entry-held';
import { askedFor, clockAfter, isTimeDropped } from './brew-entry-held-rules';
import { withoutChange } from './brew-entry-rules';
import { filledFrom } from './brew-entry-source-rules';
import { undoneChange, withChoice } from './brew-entry-undo-rules';
import { isUnderWay } from './field-use-rules';
import { machineChoice } from './machine-choice-rules';

/**
 * Another bean, method, grinder or source for a brew in its form, as pure functions: what
 * follows in the draft (`brew-choice-rules.ts`), at the machine and in the clock, and the undo
 * of the last one. Undefined while the brew is under way: what it is made with cannot be chosen
 * then, though a chooser can still be open that was there before the scale has begun it.
 */

/** What somebody chooses for a brew that can bring other values along. */
export type Choice =
  | { readonly of: 'bean'; readonly uuid: string; readonly at: number }
  | { readonly of: 'method'; readonly uuid: string }
  | ({ readonly of: 'mill' } & Pick<DraftValues, 'mill' | 'mill_burr'>)
  | { readonly of: 'source'; readonly brew: object };

export function withChosen(
  held: HeldEntry,
  choice: Choice,
  sources: HeldSources,
): NextHeld | undefined {
  switch (choice.of) {
    case 'bean':
      return chosenBean(held, choice.uuid, choice.at, sources);
    case 'method':
      return chosenMethod(held, choice.uuid, sources);
    case 'mill': {
      const { mill, mill_burr } = choice;
      return chosenMill(held, { mill, mill_burr }, sources);
    }
    case 'source':
      return chosenSource(held, choice.brew, sources);
  }
}

/** The bean in a place of the brew, the first one unless there are several. */
export function chosenBean(
  held: HeldEntry,
  bean: string,
  at: number,
  sources: HeldSources,
): NextHeld | undefined {
  const { draft } = held.entry;
  const choose = beansOf(draft, sources);
  return withOther(held, withBeanAt(draft, at, bean, choose), sources);
}

/** One more, which has no dose yet. */
export function addedBean(
  held: HeldEntry,
  bean: string,
  sources: HeldSources,
): NextHeld | undefined {
  const { draft } = held.entry;
  const shown = fieldsWith(draft.values, sources.choice);
  const next = withAnotherBean(draft, bean, shown.includes('bean_weight_in'));
  const { change, values } = draft;
  // The swap of another bean before it can still be taken back, and nothing but that.
  return change?.of === 'bean_type' &&
    !isUnderWay(sources.now) &&
    keepsSwap(change.before.values, values, bean)
    ? { held: { ...held, entry: { ...held.entry, draft: next } } }
    : withOther(held, next, sources);
}

export function removedBean(
  held: HeldEntry,
  at: number,
  sources: HeldSources,
): NextHeld | undefined {
  const { draft } = held.entry;
  const choose = beansOf(draft, sources);
  return withOther(held, withoutBean(draft, at, choose), sources);
}

function beansOf(draft: BrewDraft, { choice }: HeldSources): ChooseBeans {
  return (beans) => chooseBean(draft, beans, choice);
}

export function chosenMethod(
  held: HeldEntry,
  uuid: string,
  sources: HeldSources,
): NextHeld | undefined {
  const draft = choosePreparation(held.entry.draft, uuid, sources.choice);
  // Of its machine nobody has heard yet.
  const unheard = { ...sources, told: { connected: undefined } };
  const isOther = uuid !== held.entry.draft.values.method_of_preparation;
  return withOther(held, draft, isOther ? unheard : sources);
}

export function chosenMill(
  held: HeldEntry,
  mill: Pick<DraftValues, 'mill' | 'mill_burr'>,
  sources: HeldSources,
): NextHeld | undefined {
  const draft = chooseMill(held.entry.draft, mill, sources.choice);
  return withOther(held, draft, sources);
}

/** Another earlier brew that the values come from. */
export function chosenSource(
  held: HeldEntry,
  brew: object,
  sources: HeldSources,
): NextHeld | undefined {
  const now = held.entry.draft;
  const draft = chooseSource(now, brew, sources.choice);
  // It can have the same values, or only other ones to offer.
  const isOther = filledFrom(draft)?.brew !== filledFrom(now)?.brew;
  return withOther(held, draft, sources, isOther || hasOther(draft, now));
}

function hasOther({ values }: BrewDraft, before: BrewDraft): boolean {
  return !isEqual(values, before.values);
}

/**
 * What is chosen again as it was is no choice. Nothing moves with one more bean, so there is
 * nothing to take back, and the choice before it is not the last one any more.
 */
function withOther(
  held: HeldEntry,
  draft: BrewDraft,
  sources: HeldSources,
  isOther = hasOther(draft, held.entry.draft),
): NextHeld | undefined {
  const { entry } = held;
  if (isUnderWay(sources.now)) {
    return undefined;
  }
  if (!isOther) {
    return { held };
  }
  if (draft.change?.before === entry.draft.change?.before) {
    return { held: { ...held, entry: withoutChange({ ...entry, draft }) } };
  }
  const { time } = sources.now.measured;
  const dropsTime = isTimeDropped(entry.draft, draft);
  const next = dropsTime ? withTimeNamed(draft, time) : draft;
  const asked = askedFor(held, next, sources);
  const after = withChoice(entry, next, machineChoice(entry, next, asked));
  const { changed } = after;
  const isOtherMethod =
    draft.values.method_of_preparation !==
    entry.draft.values.method_of_preparation;
  return {
    held: {
      ...held,
      // Only the last step can be taken back; but a shot or a whole brew that was given up
      // would be lost for good.
      undos: omit(held.undos, 'emptied'),
      entry:
        changed && dropsTime
          ? { ...after, changed: { ...changed, time } }
          : after,
      ...(isOtherMethod && { isChoiceGone: false }),
    },
    ...clockAfter(entry, after, undefined),
  };
}

/** The rule for the change does not see the time go, as it lies in the clock. */
function withTimeNamed(draft: BrewDraft, time: ClockTime): BrewDraft {
  const { change } = draft;
  if (!change || inMilliseconds(time) === 0) {
    return draft;
  }
  const dropped: FieldChange = {
    field: 'brew_time',
    became: 'dropped',
    before: {
      brew_time: time.seconds,
      brew_time_milliseconds: time.milliseconds,
    },
    after: { brew_time: 0, brew_time_milliseconds: 0 },
  };
  const fields = DRAFT_FIELDS.flatMap((field) =>
    field === dropped.field
      ? [dropped]
      : change.fields.filter((other) => other.field === field),
  );
  return { ...draft, change: { ...change, fields } };
}

/**
 * The undo of the last choice; what the form does not show then goes with it. The time that lies
 * in a stored shot is that of the shot, whatever fields there are.
 */
export function withoutChoice(
  held: HeldEntry,
  { choice, now }: HeldSources,
): NextHeld | undefined {
  const { entry } = held;
  const { change } = entry.draft;
  if (isUnderWay(now)) {
    return undefined;
  }
  if (!change) {
    return { held };
  }
  const shown = fieldsWith(change.before.values, choice);
  const after = undoneChange(entry, (field) => shown.includes(field));
  return {
    held: { ...held, entry: after },
    ...(now.phase === 'before' &&
      clockAfter(entry, after, entry.changed?.time)),
  };
}
