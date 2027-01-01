import type { IBean } from '../../../interfaces/bean/iBean';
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
import { listPicture } from '../../../stores/core/list-picture';
import type { DeepReadonly } from '../../../stores/core/read-only';
import type { ChosenView } from '../brew-form/plate/chosen-view';
import { methodView, millView } from '../brew-form/plate/chosen-view-rules';
import type { ChangeTile } from './change-view';

/** Where names and pictures are looked up. */
export interface TileSources {
  readonly methodOf: (uuid: string) => DeepReadonly<IPreparation> | undefined;
  readonly millOf: (uuid: string) => DeepReadonly<IMill> | undefined;
  readonly beanOf: (
    uuid: string,
  ) => Pick<DeepReadonly<IBean>, 'attachments' | 'roast_range'> | undefined;
  /** As BrewBeanNames gives them. */
  readonly titlesOf: (parts: readonly BrewBeanPart[]) => readonly PartTitle[];
  readonly words: SourceWords;
}

const BEAN = { icon: 'beanconqueror-nodo-coffee-bean' };

function tile(
  picture: ChangeTile['picture'],
  name: string,
  before: string | undefined,
  { words }: TileSources,
): ChangeTile {
  const instead = before && words.t('BREW_CHANGE.INSTEAD', { name: before });
  return { picture, name, ...(instead && { instead }) };
}

/** Two beans of one name are told apart, as the plate does with those of one brew. */
function beanTile(
  { come, gone }: OtherBeans,
  sources: TileSources,
): ChangeTile {
  const parts = [come, gone]
    .filter((bean) => bean !== undefined)
    .map((bean) => ({ bean, grind_weight: 0 }));
  const [name, before] = sources.titlesOf(parts).map(titleText);
  const bean = sources.beanOf(come ?? gone);
  return {
    ...tile(listPicture(BEAN, bean ?? {}), name, before, sources),
    roast: bean?.roast_range ?? 0,
  };
}

function millNow(
  { mill, mill_burr }: Readonly<DraftValues>,
  { millOf }: TileSources,
): ChosenView {
  return millView(millOf(mill), mill_burr);
}

function millText({ name, detail }: ChosenView): string {
  return [name, detail].filter((text) => !!text).join(' · ');
}

function millTile(
  before: Readonly<DraftValues>,
  values: Readonly<DraftValues>,
  sources: TileSources,
): ChangeTile {
  const now = millNow(values, sources);
  const old = millNow(before, sources);
  return before.mill === values.mill
    ? tile(now.picture, now.detail ?? '', old.detail, sources)
    : tile(now.picture, millText(now), millText(old), sources);
}

function methodTile(
  before: Readonly<DraftValues>,
  values: Readonly<DraftValues>,
  sources: TileSources,
): ChangeTile {
  const [now, old] = [values, before].map(({ method_of_preparation }) =>
    methodView(sources.methodOf(method_of_preparation)),
  );
  return tile(now.picture, now.name, old.name, sources);
}

/** The earlier brew by its day and time, with the picture of the method that both have. */
function sourceTile(
  { from, before }: DraftChange,
  values: Readonly<DraftValues>,
  sources: TileSources,
): ChangeTile {
  const { picture } = methodView(
    sources.methodOf(values.method_of_preparation),
  );
  const { words } = sources;
  const source = filledFrom(before);
  return tile(
    picture,
    whenTitle(from.at, words),
    source && whenText(source.at, words),
    sources,
  );
}

/** What was chosen last, and the grinder that has come along with it. */
export function changeTiles(
  { change, values }: BrewDraft,
  bringsMill: boolean,
  sources: TileSources,
): readonly ChangeTile[] {
  const before = change.before.values;
  const chosen = {
    bean: () => beanTile(otherBeans(before, values), sources),
    beanGone: () => beanTile(otherBeans(before, values), sources),
    method: () => methodTile(before, values, sources),
    mill: () => millTile(before, values, sources),
    burrs: () => millTile(before, values, sources),
    source: () => sourceTile(change, values, sources),
  }[chosenKind(change, values)];
  return [chosen(), ...(bringsMill ? [millTile(before, values, sources)] : [])];
}
