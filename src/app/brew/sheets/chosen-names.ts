import type { IMill } from '../../../interfaces/mill/iMill';
import type { IPreparation } from '../../../interfaces/preparation/iPreparation';
import {
  titleText,
  type PartTitle,
} from '../../../stores/brews/brew-bean-names';
import type { BrewBeanPart } from '../../../stores/brews/brew-bean-rules';
import type {
  BrewDraft,
  DraftChange,
  DraftValues,
} from '../../../stores/brews/brew-draft';
import {
  filledFrom,
  whenText,
  whenTitle,
  type SourceWords,
} from '../../../stores/brews/brew-entry-source-rules';
import {
  chosenKind,
  otherBeans,
  type OtherBeans,
} from '../../../stores/brews/chosen-kind-rules';
import type { DeepReadonly } from '../../../stores/core/read-only';
import type { ChosenView } from '../brew-form/plate/chosen-view';
import { methodView, millView } from '../brew-form/plate/chosen-view-rules';
import type { ChosenNames } from './change-view';

/** Where names are looked up. */
export interface NameSources {
  readonly methodOf: (uuid: string) => DeepReadonly<IPreparation> | undefined;
  readonly millOf: (uuid: string) => DeepReadonly<IMill> | undefined;
  /** As BrewBeanNames gives them. */
  readonly titlesOf: (parts: readonly BrewBeanPart[]) => readonly PartTitle[];
  readonly words: SourceWords;
}

function names(now: string, before = ''): ChosenNames {
  return { now, ...(before && { before }) };
}

/** Two beans of one name are told apart, as the plate does with those of one brew. */
function beanNames(
  { come, gone }: OtherBeans,
  sources: NameSources,
): ChosenNames {
  const parts = [come, gone]
    .filter((bean) => bean !== undefined)
    .map((bean) => ({ bean, grind_weight: 0 }));
  const [name, before] = sources.titlesOf(parts).map(titleText);
  return names(name, before);
}

function millNow(
  { mill, mill_burr }: Readonly<DraftValues>,
  { millOf }: NameSources,
): ChosenView {
  return millView(millOf(mill), mill_burr);
}

function millText({ name, detail }: ChosenView): string {
  return [name, detail].filter((text) => !!text).join(' · ');
}

function millNames(
  before: Readonly<DraftValues>,
  values: Readonly<DraftValues>,
  sources: NameSources,
): ChosenNames {
  const now = millNow(values, sources);
  const old = millNow(before, sources);
  return before.mill === values.mill
    ? names(now.detail ?? '', old.detail)
    : names(millText(now), millText(old));
}

function methodNames(
  before: Readonly<DraftValues>,
  values: Readonly<DraftValues>,
  sources: NameSources,
): ChosenNames {
  const [now, old] = [values, before].map(({ method_of_preparation }) =>
    methodView(sources.methodOf(method_of_preparation)),
  );
  return names(now.name, old.name);
}

/** The earlier brew by its day and time. */
function sourceNames(
  { from, before }: DraftChange,
  { words }: NameSources,
): ChosenNames {
  const source = filledFrom(before);
  return names(whenTitle(from.at, words), source && whenText(source.at, words));
}

/** What was chosen last, and the grinder that has come along with it. */
export function chosenNames(
  { change, values }: BrewDraft,
  bringsMill: boolean,
  sources: NameSources,
): readonly ChosenNames[] {
  const before = change.before.values;
  const chosen = {
    bean: () => beanNames(otherBeans(before, values), sources),
    beanGone: () => beanNames(otherBeans(before, values), sources),
    method: () => methodNames(before, values, sources),
    mill: () => millNames(before, values, sources),
    burrs: () => millNames(before, values, sources),
    source: () => sourceNames(change, sources),
  }[chosenKind(change, values)];
  return [
    chosen(),
    ...(bringsMill ? [millNames(before, values, sources)] : []),
  ];
}
