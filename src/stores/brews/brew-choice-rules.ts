import { omit } from 'lodash';

import type { IBean } from '../../interfaces/bean/iBean';
import type { IMill } from '../../interfaces/mill/iMill';
import type { IPreparation } from '../../interfaces/preparation/iPreparation';
import type { ISettings } from '../../interfaces/settings/iSettings';
import { byName } from '../core/archive-rules';
import type { DeepReadonly } from '../core/read-only';
import { burrOfBrew } from '../mills/burr-rules';
import { millLists } from '../mills/mill-rules';
import { firstOfList } from '../preparations/preparation-list-rules';
import { beanPartsOfBrew, beansFromPreviousBrew } from './brew-bean-rules';
import type { BrewDraft, DraftField, DraftValues } from './brew-draft';
import {
  changeBean,
  changeMill,
  changePreparation,
  changeSource,
  EarlierBrewSources,
  PreparationSources,
  type ChosenBeans,
} from './brew-draft-change-rules';
import { takenMill } from './brew-draft-mill-rules';
import { filledFields } from './brew-draft-rules';
import type { LeftOut } from './brew-entry';
import { shownFields } from './brew-field-rules';
import type { BrewFieldKey } from './brew-fields';
import type { PrefillIndex } from './brew-prefill-index';
import type { EquipmentUsage } from './brew-usage-rules';

/**
 * Bean, method and grinder of a brew, as pure functions of all that are stored: which come
 * first, what follows another one, and what a brew begins with instead of one that is gone,
 * into the archive or altogether.
 */

interface Stored {
  readonly name: string;
  /** In the archive. */
  readonly finished: boolean;
  readonly config: { readonly uuid: string };
}

/** What can be chosen for a brew, and what decides about what follows. */
export interface ChoiceSources {
  readonly settings: Pick<
    DeepReadonly<ISettings>,
    | 'manage_parameters'
    | 'default_last_coffee_parameters'
    | 'repeat_coffee_parameters'
    | 'brew_order'
    | 'brew_milliseconds'
    | 'preparation_sort'
  >;
  /** All of them, also those in the archive. */
  readonly beans: readonly DeepReadonly<IBean>[];
  readonly methods: readonly DeepReadonly<IPreparation>[];
  readonly mills: readonly DeepReadonly<IMill>[];
  /** Open beans, given by name, as their list shows them: in its order, without frozen ones. */
  readonly asListed: (
    beans: readonly DeepReadonly<IBean>[],
  ) => readonly Pick<Stored, 'config'>[];
  /** When each method was used, which their list can be sorted by. */
  readonly methodUsage: () => ReadonlyMap<string, EquipmentUsage>;
  readonly index: () => PrefillIndex;
  /** The vessel that was used last with a method. */
  readonly vesselOf: (method: string) => string;
}

/** The same for a brew that is taken up again. */
export interface KeptSources extends ChoiceSources {
  /** A bean that counts as open, as somebody has brought it from the archive. */
  readonly fromArchive?: string;
}

export function storedOne<E extends Stored>(
  entries: readonly E[],
  uuid: string,
): E | undefined {
  return entries.find(({ config }) => config.uuid === uuid);
}

export function openOne<E extends Stored>(
  entries: readonly E[],
  uuid: string,
): E | undefined {
  const entry = storedOne(entries, uuid);
  return entry?.finished ? undefined : entry;
}

type MillWithBurrs = Pick<DraftValues, 'mill' | 'mill_burr'>;

/** A grinder with the burrs that are in it now, as a brew gets it where nobody names any. */
export function millNow(
  mill: string,
  { mills, index }: Pick<ChoiceSources, 'mills' | 'index'>,
): MillWithBurrs {
  const openMill = (uuid: string) => openOne(mills, uuid);
  return takenMill({ mill }, 'new', { index, openMill }) ?? { mill };
}

type Choice = Pick<DraftValues, 'bean' | 'method_of_preparation' | 'mill'>;

/** What stands first in the lists, as no brew goes without bean, method and grinder. */
export function firstChoice(sources: ChoiceSources): Choice {
  const { settings, methods, mills } = sources;
  const beans = byName(sources.beans.filter(({ finished }) => !finished));
  const sort = settings.preparation_sort?.OPEN;
  // The list of beans is empty where only frozen ones are left.
  const bean = sources.asListed(beans)[0] ?? beans[0];
  const method = firstOfList(methods, sources.methodUsage(), sort);
  const [mill] = millLists(mills).open;
  return {
    bean: bean?.config.uuid ?? '',
    method_of_preparation: method?.config.uuid ?? '',
    mill: mill?.config.uuid ?? '',
  };
}

/** The fields of a brew with this method and grinder; with none yet it has all of a grinder. */
export function fieldsWith(
  { method_of_preparation, mill }: Partial<Choice>,
  {
    settings,
    methods,
    mills,
  }: Pick<ChoiceSources, 'settings' | 'methods' | 'mills'>,
): BrewFieldKey[] {
  return shownFields(
    settings,
    storedOne(methods, method_of_preparation),
    storedOne(mills, mill),
  );
}

/** All that the rules for a change ask, whatever is chosen. */
type Asked = PreparationSources & EarlierBrewSources;

function asked(
  entry: BrewDraft['entry'],
  chosen: Partial<Choice>,
  sources: ChoiceSources,
): Asked {
  const { settings, methods, mills, index, vesselOf } = sources;
  const fields = fieldsWith(chosen, sources);
  const method = storedOne(methods, chosen.method_of_preparation);
  return {
    index,
    vesselOf,
    milliseconds: settings.brew_milliseconds,
    openMill: (uuid) => openOne(mills, uuid),
    tools: method?.tools ?? [],
    shows: (field) => fields.includes(field),
    fills:
      method && entry !== 'edit'
        ? filledFields(entry, method, settings)
        : () => false,
  };
}

/**
 * What follows a choice, by the fields that the brew has then. It is made twice, as another
 * method or source can bring its grinder along: the first time shows which one that is.
 */
function withItsFields(
  { entry, values }: BrewDraft,
  sources: ChoiceSources,
  choose: (asks: Asked) => BrewDraft,
  method_of_preparation = values.method_of_preparation,
): BrewDraft {
  const asks = (mill?: string) =>
    asked(entry, { method_of_preparation, mill }, sources);
  const { mill } = choose(asks()).values;
  return choose(asks(mill));
}

/**
 * Another bean, and below another grinder, method or source: each is the rule for that change
 * (`brew-draft-change-rules.ts`) with all that it asks.
 */
export function chooseBean(
  draft: BrewDraft,
  beans: ChosenBeans,
  sources: ChoiceSources,
): BrewDraft {
  return withItsFields(draft, sources, (asks) =>
    changeBean(draft, beans, asks),
  );
}

/** Grind size, speed and timer follow a grinder that somebody chooses, also while new brews start empty. */
export function chooseMill(
  draft: BrewDraft,
  mill: MillWithBurrs,
  sources: ChoiceSources,
): BrewDraft {
  return withMill(draft, mill, sources, { fills: () => true });
}

function withMill(
  draft: BrewDraft,
  mill: MillWithBurrs,
  sources: ChoiceSources,
  follows: Partial<Pick<Asked, 'fills'>> = {},
): BrewDraft {
  // A stored brew that names none was ground with those that the grinder came with.
  const isKept = draft.entry === 'edit' && draft.values.mill === mill.mill;
  const chosen = mill.mill_burr || isKept ? mill : millNow(mill.mill, sources);
  return withItsFields(draft, sources, (asks) =>
    changeMill(draft, chosen, { ...asks, ...follows }),
  );
}

export function choosePreparation(
  draft: BrewDraft,
  uuid: string,
  sources: ChoiceSources,
): BrewDraft {
  const change = (asks: Asked) => changePreparation(draft, uuid, asks);
  return withItsFields(draft, sources, change, uuid);
}

export function chooseSource(
  draft: BrewDraft,
  brew: object,
  sources: ChoiceSources,
): BrewDraft {
  return withItsFields(draft, sources, (asks) =>
    changeSource(draft, brew, asks),
  );
}

/** Nobody has chosen this in the form, so it is no change, and nothing that has to stay. */
function begunWith(field: DraftField, draft: BrewDraft): BrewDraft {
  return { ...omit(draft, 'change'), origins: omit(draft.origins, field) };
}

/** The draft with this bean alone, and the grind size that goes with it. */
export function withBean(
  draft: BrewDraft,
  bean: string,
  sources: ChoiceSources,
): BrewDraft {
  return begunWith('bean_type', chooseBean(draft, { bean }, sources));
}

/**
 * The draft with the first choice in the place of a bean, method or grinder that is gone; the
 * same object where none is. What was filled in follows, and what was entered stays.
 */
export function withOpenChoice(
  draft: BrewDraft,
  sources: KeptSources,
): BrewDraft {
  // The method comes last, as its last brew can bring a grinder that is there.
  return [withOpenBeans, withOpenMill, withOpenMethod].reduce(
    (now, withOpen) => withOpen(now, sources),
    draft,
  );
}

const WITH_WEIGHTS = {
  bean_type: true,
  grind_weight: true,
  bean_weight_in: true,
};

function withOpenBeans(draft: BrewDraft, sources: KeptSources): BrewDraft {
  const { values } = draft;
  const { beans, fromArchive } = sources;
  const isOpen = (uuid: string) => {
    const bean =
      uuid === fromArchive ? storedOne(beans, uuid) : openOne(beans, uuid);
    return bean !== undefined;
  };
  if (beanPartsOfBrew(values).every(({ bean }) => isOpen(bean))) {
    return draft;
  }
  const { bean } = beansFromPreviousBrew(values, WITH_WEIGHTS, isOpen);
  return withBean(draft, bean || firstChoice(sources).bean, sources);
}

/** Another grinder, or the same one with the burrs that are in it now. */
function withOpenMill(draft: BrewDraft, sources: ChoiceSources): BrewDraft {
  const { values } = draft;
  const isOpen = openOne(sources.mills, values.mill) !== undefined;
  const hasBurrs = !archivedBurrs(values, sources.mills);
  if (isOpen && hasBurrs) {
    return draft;
  }
  const mill = isOpen ? values.mill : firstChoice(sources).mill;
  return begunWith('mill', withMill(draft, { mill }, sources));
}

function withOpenMethod(draft: BrewDraft, sources: ChoiceSources): BrewDraft {
  if (openOne(sources.methods, draft.values.method_of_preparation)) {
    return draft;
  }
  const { method_of_preparation } = firstChoice(sources);
  return begunWith(
    'method_of_preparation',
    choosePreparation(draft, method_of_preparation, sources),
  );
}

/** The burrs that are named where they are archived, but not their grinder. */
function archivedBurrs(
  { mill, mill_burr }: DraftValues,
  mills: ChoiceSources['mills'],
) {
  const grinder = openOne(mills, mill);
  const burrs =
    grinder && mill_burr ? burrOfBrew(grinder, { mill_burr }) : undefined;
  return burrs?.archived === true ? burrs : undefined;
}

/** What of beans, method and grinder in `before` is gone, so that `after` goes without. */
export function leftOut(
  before: DraftValues,
  after: DraftValues,
  { beans, methods, mills }: ChoiceSources,
): LeftOut[] {
  const { method_of_preparation, mill } = before;
  const burrs = archivedBurrs(before, mills);
  return [
    ...beansLeftOut(before, after).map((uuid) =>
      named('bean_type', uuid, beans),
    ),
    ...whereGone('method_of_preparation', method_of_preparation, methods),
    ...(burrs
      ? [{ of: 'mill', name: burrs.name, gone: 'archived' } as const]
      : whereGone('mill', mill, mills)),
  ];
}

/** Of several beans also an open one, which does not come without the others. */
function beansLeftOut(before: DraftValues, after: DraftValues): string[] {
  const now = beanPartsOfBrew(after).map(({ bean }) => bean);
  const parts = beanPartsOfBrew(before);
  // An empty place in a blend is one of a deleted bean.
  const isLeftOut = (bean: string) =>
    bean === '' ? parts.length > 1 : !now.includes(bean);
  return parts.map(({ bean }) => bean).filter(isLeftOut);
}

function whereGone(
  of: LeftOut['of'],
  uuid: string,
  entries: readonly Stored[],
): LeftOut[] {
  const isGone = uuid !== '' && !openOne(entries, uuid);
  return isGone ? [named(of, uuid, entries)] : [];
}

function named(
  of: LeftOut['of'],
  uuid: string,
  entries: readonly Stored[],
): LeftOut {
  const entry = storedOne(entries, uuid);
  const gone = entry ? entry.finished && 'archived' : 'deleted';
  return { of, name: entry?.name ?? '', ...(gone && { gone }) };
}
