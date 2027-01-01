import { intersection, isEqual, orderBy, pick, union } from 'lodash';

import { DRAFT_KEYS, type DraftField } from '../brew-draft';
import { GRIND_FIELDS, grindChoice } from '../brew-draft-mill-rules';
import {
  startsFromEarlierBrew,
  takenFields,
  valuesOfBrew,
} from '../brew-draft-rules';
import type { GrindField } from '../brew-prefill-index';
import { changeOrigins, type ChangeOrigin } from '../change-origin-rules';
import type { ChangedOf, ReadAs, SeenChange } from '../changed-value-rules';
import { fieldView } from '../field-view-rules';
import {
  drawnBrewing,
  isChoice,
  played,
  shownOf,
  type Drawn,
  type Played,
  type Shown,
} from './drawn-brewing';
import { sourcesOf, type Kitchen } from './kitchen-to-brew-in';

function textOf({ text, unit = '' }: ReadAs): string {
  return text && `${text} ${unit}`.trim();
}

const CHOSEN: readonly string[] = [
  'bean_type',
  'method_of_preparation',
  'mill',
] satisfies DraftField[];

/** '' also without such a field. Of a grind size only the number counts. */
function read({ texts }: Pick<Shown, 'texts'>, of: string): string {
  const text = texts[of] ?? '';
  return of === 'grind_size' ? text.split(' ')[0] : text;
}

/**
 * What the form writes otherwise since the choice, as another value would be stored: one that
 * stays does not move with its field.
 */
function movedIn(before: Shown, now: Shown): string[] {
  const isSame = (of: string) =>
    of !== 'stop' &&
    DRAFT_KEYS[of as DraftField].every((key) =>
      isEqual(before.stored[key], now.stored[key]),
    );
  return union(Object.keys(before.texts), Object.keys(now.texts)).filter(
    (of) =>
      !CHOSEN.includes(of) && !isSame(of) && read(before, of) !== read(now, of),
  );
}

/** What is wrong, and `says()` for a sentence that has to be so. */
function complaints() {
  const wrong: string[] = [];
  const says = (isSo: boolean, what: string) => {
    if (!isSo) {
      wrong.push(what);
    }
  };
  return { wrong, says };
}

/** Whatever is told of a choice that is not so, or is so and not told. */
function wrongRows({ brew, before, entry, now }: Played): string[] {
  const { change, values } = brew.entry.draft;
  const { seen } = brew;
  const { wrong, says } = complaints();
  const moved = movedIn(before, now);
  const { changed = [], kept = [], bringsMill = false } = seen ?? {};
  const told: string[] = changed.map(({ of }) => of);
  says(
    told.length === moved.length &&
      intersection(told, moved).length === moved.length,
    `moved ${moved.join()}, told ${told.join()}`,
  );
  for (const { of, before: old, now: next, became } of changed) {
    says(textOf(old) === (before.texts[of] ?? ''), `${of} was otherwise`);
    says(textOf(next) === (now.texts[of] ?? ''), `${of} is otherwise`);
    const isGone = !(of in now.texts);
    says(isGone === (became === 'dropped') || of === 'stop', `${of} ${became}`);
  }
  const isOtherMill =
    change.of !== 'mill' &&
    (['mill', 'mill_burr'] as const).some(
      (key) => values[key] !== entry.draft.values[key],
    );
  says(bringsMill === isOtherMill, 'the grinder');
  const offers = kept.filter(({ instead }) => instead);
  says(
    (seen !== undefined) ===
      (moved.length > 0 || isOtherMill || offers.length > 0),
    'told of nothing',
  );
  for (const { of, now: own, instead } of offers) {
    says(textOf(own) === now.texts[of], `own ${of}`);
    says(textOf(instead) !== now.texts[of], `the same ${of} is offered`);
  }
  return wrong;
}

/** Each own value stands beside the one that the same brew has without it. */
function wrongOffers({ brew, before, now }: Played, drawn: Drawn): string[] {
  const { wrong, says } = complaints();
  const { kept = [] } = brew.seen ?? {};
  for (const of of new Set(drawn.steps.map((step) => step.of))) {
    const from = brew.entry.draft.origins[of as DraftField];
    if (of === undefined || (of !== 'stop' && from?.kind !== 'own')) {
      continue;
    }
    const without = played(drawn, of);
    if (without.brew.entry.draft.origins[of as DraftField]?.kind === 'own') {
      // Not typed, but left of several beans.
      continue;
    }
    const other = without.now.texts[of] ?? '';
    const row = kept.find((one) => one.of === of);
    const offered = row?.instead && textOf(row.instead);
    // What goes by the grinder is offered also with a method that fills in nothing.
    const isOfGrinder = GRIND_FIELDS.includes(of as GrindField);
    says(
      offered === undefined ||
        offered === other ||
        (isOfGrinder && other === ''),
      `${of}: ${offered} is offered, ${other} would stand there`,
    );
    const isMissing =
      other !== '' &&
      movedIn(without.before, without.now).includes(of) &&
      read(now, of) === read(before, of) &&
      read(now, of) !== read(without.now, of);
    says(!isMissing || offered !== undefined, `${of}: ${other} is not offered`);
  }
  return wrong;
}

/** What does not stand there again as it was. */
function wrongAfterUndo({ brew, before }: Played): string[] {
  brew.undoes();
  return movedIn(before, shownOf(brew)).map((of) => `${of} is not back`);
}

type StoredBrew = Kitchen['brews'][number];

/** The stored brews that a choice looks into, the newest first. */
function earlierBrews({ brew }: Played, stored: Kitchen) {
  const { values } = brew.entry.draft;
  const newestFirst = orderBy(stored.brews, madeAt, 'desc');
  const { method_of_preparation, mill: uuid } = values;
  const ofMethod = newestFirst.filter(
    (one) => one.method_of_preparation === method_of_preparation,
  );
  const openMill = () =>
    stored.mills.find(({ config }) => config.uuid === uuid);
  const burr = grindChoice(values, { ...sourcesOf(stored), openMill }).burr;
  // Base burrs are stored without a name.
  const onMill = ofMethod.filter(
    (one) => one.mill === uuid && (one.mill_burr || uuid) === (burr || uuid),
  );
  const ofBean = (brews: readonly StoredBrew[]) =>
    brews.filter((one) => one.bean === values.bean);
  return { ofMethod, onMill, ofBean };
}

function madeAt({ config }: StoredBrew): number {
  return (config as { unix_timestamp: number }).unix_timestamp;
}

/** What the form would write if it had the value of a stored brew. */
function readOf(stored: StoredBrew, of: DraftField, { brew }: Played): string {
  const { facts, words } = brew.facts.now;
  const its = pick(valuesOfBrew(stored), DRAFT_KEYS[of]);
  const values = { ...facts.shown.values, ...its };
  const from = { ...facts.shown.from, [of]: 'prefilled' as const };
  const shown = { values, from };
  return textOf(fieldView(of, { ...facts, shown, grindFor: undefined }, words));
}

type Told<K extends ChangeOrigin['by']> = Extract<ChangeOrigin, { by: K }>;

function originsOf(chosen: Played, stored: Kitchen) {
  const { facts, seen } = chosen.brew;
  const origins = seen
    ? changeOrigins(facts, seen, sourcesOf(stored))
    : undefined;
  return <K extends ChangeOrigin['by']>(kind: K) =>
    origins?.find((one): one is Told<K> => one.by === kind);
}

/** What goes neither by the grinder nor by the machine, nor in a way of its own. */
function isOfRecipe(of: ChangedOf): of is DraftField {
  const others: readonly ChangedOf[] = [
    ...GRIND_FIELDS,
    'method_of_preparation_tool',
    'stop',
  ];
  return !others.includes(of);
}

/** The values that have come with a choice, and those that are offered. */
function news({ changed, kept }: SeenChange) {
  return [
    ...changed
      .filter(({ became }) => became === 'changed')
      .map(({ of, now }) => ({ of, text: textOf(now) })),
    ...kept
      .filter(({ instead }) => instead)
      .map(({ of, instead }) => ({ of, text: textOf(instead) })),
  ];
}

/** Where values are said to be from, against the stored brews themselves. */
function wrongSources(chosen: Played, { stored }: Drawn): string[] {
  const { seen, entry } = chosen.brew;
  if (!seen || entry.draft.change.of === 'source') {
    return [];
  }
  const { wrong, says } = complaints();
  const told = originsOf(chosen, stored);
  const { ofMethod, onMill, ofBean } = earlierBrews(chosen, stored);
  const from = ofBean(ofMethod)[0] ?? ofMethod[0];
  const recipe = told('brew');
  const taken = seen.changed.filter(({ became }) => became !== 'dropped');
  if (recipe) {
    says(recipe.at === madeAt(from), 'another brew has the recipe');
    says(
      !recipe.isOffered ||
        (!seen.bringsMill && !taken.some(({ of }) => isOfRecipe(of))),
      'the recipe is taken over',
    );
    says(
      recipe.isOffered || seen.bringsMill || taken.length > 0,
      'the recipe is only offered',
    );
  }
  const offered = new Set(
    seen.kept.filter(({ instead }) => instead).map(({ of }) => of),
  );
  for (const { of, text } of news(seen)) {
    const isSame = (brew: StoredBrew | undefined) =>
      brew !== undefined &&
      read({ texts: { [of]: text } }, of) ===
        read({ texts: { [of]: readOf(brew, of as DraftField, chosen) } }, of);
    if (GRIND_FIELDS.includes(of as GrindField)) {
      const newest = (brews: readonly StoredBrew[]) =>
        brews.find((brew) => brew[of]);
      const mine = newest(ofBean(onMill));
      const source = mine ?? newest(onMill);
      const { fields = [] } = told(mine ? 'bean' : 'mill') ?? {};
      says(isSame(source), `${of} is of another brew`);
      says(
        fields.includes(of as GrindField) !== (!!recipe && source === from),
        `${of} is not said right`,
      );
    } else if (
      isOfRecipe(of) &&
      entry.draft.change.of !== 'bean_type' &&
      // The dose of one of several beans, whose field is there again.
      (offered.has(of) || entry.draft.origins[of]?.kind !== 'own')
    ) {
      says(!!recipe && isSame(from), `${of} is not of the recipe`);
    }
  }
  return wrong;
}

/** Why there are none is said where that is so, and wherever a grind size has gone. */
function wrongReasons(chosen: Played, { stored }: Drawn): string[] {
  const { seen, entry } = chosen.brew;
  const { wrong, says } = complaints();
  const told = originsOf(chosen, stored);
  const { ofMethod, onMill } = earlierBrews(chosen, stored);
  const { draft } = entry;
  const method = stored.methods.find(
    ({ config }) => config.uuid === draft.values.method_of_preparation,
  );
  const isOff = !startsFromEarlierBrew(method, stored.settings);

  says(!told('noBrew') || ofMethod.length === 0, 'there is a brew');
  says(
    !told('noGrind') || !onMill.some(({ grind_size }) => grind_size),
    'there is a grind size',
  );
  says(!told('off') || (isOff && draft.entry === 'new'), 'it is on');
  const { fields: never = [] } = told('notFilled') ?? {};
  const isFilled =
    draft.entry !== 'edit' && takenFields(draft.entry, method, stored.settings);
  says(!isFilled || !never.some(isFilled), 'it is filled in');
  // A brew that somebody has chosen as the source can have none itself.
  const isGrindGone =
    draft.change.of !== 'source' &&
    seen?.changed.some(
      ({ of, became }) => of === 'grind_size' && became === 'emptied',
    );
  const reasons = (['noBrew', 'noGrind', 'off', 'notFilled'] as const).filter(
    (kind) => told(kind),
  );
  says(!isGrindGone || reasons.length > 0, 'the grind size is gone');
  return wrong;
}

/** The weight that stops the brew, against the page of its machine. */
function wrongStops(chosen: Played, { stored }: Drawn): string[] {
  const { brew } = chosen;
  const { wrong, says } = complaints();
  const stop = originsOf(chosen, stored)('stop');
  const { ofMethod, ofBean } = earlierBrews(chosen, stored);
  const method = stored.methods.find(
    ({ config }) =>
      config.uuid === brew.entry.draft.values.method_of_preparation,
  );
  const { brewStopAtWeightP1: fixed } = (method.connectedPreparationDevice
    ?.customParams ?? {}) as Record<string, unknown>;
  const weightsOf = (brews: readonly StoredBrew[]) =>
    brews.map(
      (one) =>
        (one.preparationDeviceBrew as { params?: { stopAtWeight: number } })
          ?.params?.stopAtWeight,
    );
  const of = {
    fixed: [fixed],
    bean: weightsOf(ofBean(ofMethod)),
    last: weightsOf(stored.brews),
  };
  if (stop) {
    const { stops } = brew.facts;
    const grams = stops.instead?.grams ?? stops.now;
    says(of[stop.from].includes(grams), `${grams} g are not ${stop.from}`);
  }
  return wrong;
}

describe('a choice in a drawn brew', () => {
  const SEEDS = Array.from({ length: 300 }, (_, seed) => seed);
  /** With the number that draws it again. */
  const wrongIn = (check: (played: Played, drawn: Drawn) => string[]) =>
    SEEDS.flatMap((seed) => {
      const drawn = drawnBrewing(seed);
      const chosen = played(drawn);
      const wrong = isChoice(chosen) ? check(chosen, drawn) : [];
      return wrong.map((what) => `${seed}: ${what}`);
    });

  it('tells of each value that reads otherwise since then, and of no other', () => {
    expect(wrongIn(wrongRows)).toEqual([]);
  });

  it('offers for each own value what would stand there without that', () => {
    expect(wrongIn(wrongOffers)).toEqual([]);
  });

  it('names the earlier brews that the values are really from', () => {
    expect(wrongIn(wrongSources)).toEqual([]);
  });

  it('gives the real reason where a value is empty since then', () => {
    expect(wrongIn(wrongReasons)).toEqual([]);
  });

  it('stops at what the page of the machine says', () => {
    expect(wrongIn(wrongStops)).toEqual([]);
  });

  it('can be taken back altogether', () => {
    expect(wrongIn(wrongAfterUndo)).toEqual([]);
  });
});
