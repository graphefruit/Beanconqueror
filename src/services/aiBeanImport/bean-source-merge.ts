import { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../../enums/beans/mix';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { searchKey } from '../../stores/core/name-match';
import {
  OriginFieldsResult,
  TopLevelFieldsResult,
} from './bean-extraction-types';

/** What one source, the label or the product page, says about the coffee. */
export interface BeanSource {
  readonly topLevel: TopLevelFieldsResult;
  readonly origin: OriginFieldsResult;
}

/**
 * One bean from the label and the product page. The label wins for the bag
 * in the hand (weight, roast type, decaf), the page for what the roaster
 * tells about the coffee (name, roaster, origin, mix, aromas, cupping
 * points, note); each fills what the other leaves open. The roast date comes
 * only from the label, as a page is never about one bag.
 */
export function mergeBeanSources(
  label: BeanSource,
  page: BeanSource,
): BeanSource {
  const bag = label.topLevel;
  const shop = page.topLevel;
  return {
    topLevel: {
      name: shop.name || bag.name,
      roaster: shop.roaster || bag.roaster,
      weight: bag.weight || shop.weight,
      bean_roasting_type:
        knownRoast(bag.bean_roasting_type) ?? shop.bean_roasting_type,
      decaffeinated: bag.decaffeinated ?? shop.decaffeinated,
      aromatics: shop.aromatics || bag.aromatics,
      cupping_points: shop.cupping_points || bag.cupping_points,
      note: shop.note || bag.note,
      roastingDate: bag.roastingDate,
    },
    origin: {
      beanMix:
        page.origin.beanMix === BEAN_MIX_ENUM.UNKNOWN
          ? label.origin.beanMix
          : page.origin.beanMix,
      bean_information: mergeOrigins(label.origin, page.origin),
    },
  };
}

/**
 * Whether a source says anything about a coffee. Roast type, mix and decaf do
 * not count, as a model answers them for any page of a shop, nor does a roast
 * date, which no page is asked for.
 */
export function hasBeanValue({ topLevel, origin }: BeanSource): boolean {
  return (
    [
      topLevel.name,
      topLevel.roaster,
      topLevel.weight,
      topLevel.aromatics,
      topLevel.cupping_points,
      topLevel.note,
    ].some((value) => !!value) || origin.bean_information.some(filled)
  );
}

function knownRoast(
  type: BEAN_ROASTING_TYPE_ENUM | undefined,
): BEAN_ROASTING_TYPE_ENUM | undefined {
  return type === BEAN_ROASTING_TYPE_ENUM.UNKNOWN ? undefined : type;
}

/**
 * The origins the page names, each completed from the one of the label it
 * belongs to: where both name a single one, and in a blend where each country
 * stands once on both sides. Else all come from one source, the page unless
 * it names fewer. A page about a single origin wins all the same, as the text
 * of a label is easily read as two.
 */
function mergeOrigins(
  label: OriginFieldsResult,
  page: OriginFieldsResult,
): IBeanInformation[] {
  const bag = label.bean_information.filter(filled);
  const shop = page.bean_information.filter(filled);
  if (bag.length === 1 && shop.length === 1) {
    return [completed(shop[0], bag[0])];
  }
  if (shop.length === 1 && page.beanMix === BEAN_MIX_ENUM.SINGLE_ORIGIN) {
    return shop;
  }
  const partners = shop.map(
    ({ country }) => onlyOneOf(country, shop) && onlyOneOf(country, bag),
  );
  if (
    bag.length === shop.length &&
    partners.every((partner) => partner !== undefined)
  ) {
    return shop.map((origin, at) => completed(origin, partners[at]));
  }
  return shop.length >= bag.length ? shop : bag;
}

/** The origin of a country; nothing when there is none, or more than one. */
function onlyOneOf(
  country: string,
  origins: readonly IBeanInformation[],
): IBeanInformation | undefined {
  // As a search compares them: case, accents and spaces around do not count.
  const wanted = searchKey(country);
  const found = origins.filter((one) => searchKey(one.country) === wanted);
  return wanted !== '' && found.length === 1 ? found[0] : undefined;
}

/** The origin, with what it leaves open taken from the other one. */
function completed(
  origin: IBeanInformation,
  other: IBeanInformation,
): IBeanInformation {
  const given = Object.entries(origin).filter(([, value]) => !!value);
  return { ...other, ...Object.fromEntries(given) };
}

function filled(origin: IBeanInformation): boolean {
  return Object.values(origin).some((value) => !!value);
}
