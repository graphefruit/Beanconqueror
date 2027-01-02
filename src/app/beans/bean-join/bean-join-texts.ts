import { IBean } from '../../../interfaces/bean/iBean';
import { THAWED_KEY } from '../../../stores/beans/bean-card-rules';
import { storedText } from '../../../stores/beans/bean-page-rules';
import {
  hasFrozenInformation,
  isFrozen,
} from '../../../stores/beans/bean-rules';
import { NO_USAGE } from '../../../stores/beans/bean-usage.store';
import { packSum } from '../../../stores/beans/pack-card-rules';
import { JoinBag } from '../../../stores/beans/pack-join-rules';
import { countKey } from '../../../stores/core/count-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { asShown, ValueText } from '../../../stores/core/value-text';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import {
  gramsOf,
  packName,
  packRest,
  PackTextContext,
  packWord,
} from '../bean-card/pack-card-texts';

/** How the sheets that join bags name each of them. */

type BeanEntry = DeepReadonly<IBean>;

/** A bag in a list to tick from. */
export interface JoinRow {
  readonly key: string;
  readonly name: string;
  /** What stands below it. */
  readonly parts: readonly string[];
  /** All of it, as it is said. */
  readonly said: string;
}

function rowOf(
  { key }: JoinBag,
  name: ValueText,
  parts: readonly (ValueText | undefined)[],
): JoinRow {
  const known = parts.filter((part) => !!part?.shown);
  return {
    key,
    name: name.shown,
    parts: known.map(({ shown }) => shown),
    said: spokenName([name, ...known].map(({ spoken }) => spoken)),
  };
}

const isArchived = ({ beans }: JoinBag) => beans.every((bean) => bean.finished);

function portionsOf({ beans }: JoinBag): number {
  return beans.length > 1 ? beans.filter(hasFrozenInformation).length : 0;
}

/** "Kiambu AA" over "Rösterei Nord · Geröstet 8. Dez. · 4 Portionen · im Archiv". */
export function coffeeRow(bag: JoinBag, context: PackTextContext): JoinRow {
  const { t, language } = context;
  const [first] = bag.beans;
  const portions = portionsOf(bag);
  return rowOf(bag, asShown(storedText(first.name).trim()), [
    asShown(storedText(first.roaster).trim()),
    packName(first, context),
    portions > 0
      ? asShown(
          t(countKey('BEAN_CARD_PORTIONS', portions, language).key, {
            count: portions,
          }),
        )
      : undefined,
    isArchived(bag) ? asShown(t('BEAN_PACK_IN_ARCHIVE')) : undefined,
  ]);
}

/** What is left of a bag, of one in the archive what it held, "160 g in 2 Portionen". */
function restOf(bag: JoinBag, context: PackTextContext): ValueText {
  if (bag.beans.length === 1) {
    return packRest(bag.beans[0], context);
  }
  const sum = packSum(
    bag.beans,
    isArchived(bag) ? () => NO_USAGE : context.usageOf,
  );
  return sum === undefined
    ? asShown(context.t('BEAN_CARD_NO_WEIGHT'))
    : gramsOf(sum, portionsOf(bag), context);
}

function freezerWord(beans: readonly BeanEntry[]): string | undefined {
  if (beans.some(isFrozen)) {
    return 'FROZEN_BEANS';
  }
  return beans.some(hasFrozenInformation) ? THAWED_KEY : undefined;
}

/**
 * "Geröstet 12. Dez." over "250 g · voll · 4 Brühungen · „kiambu aa“": a bag among others of
 * one name, its name only where it is written in another way than `name`.
 */
export function bagRow(
  bag: JoinBag,
  name: string,
  context: PackTextContext,
): JoinRow {
  const { t, language, usageOf } = context;
  const [first] = bag.beans;
  const freezer = freezerWord(bag.beans);
  const brews = bag.beans.reduce(
    (sum, { config }) => sum + usageOf(config.uuid).brews,
    0,
  );
  const ownName = storedText(first.name).trim();
  return rowOf(bag, packName(first, context), [
    freezer && !isArchived(bag) ? asShown(t(freezer)) : undefined,
    restOf(bag, context),
    isArchived(bag)
      ? asShown(t('BEAN_PACK_IN_ARCHIVE'))
      : asShown(bag.beans.length === 1 ? packWord(first, context) : ''),
    brews > 0
      ? asShown(
          t(countKey('BEAN_PACK_BREWS', brews, language).key, {
            count: brews,
          }),
        )
      : undefined,
    ownName === name
      ? undefined
      : asShown(t('BEAN_PACK_SAME_SPELLED', { name: ownName })),
  ]);
}
