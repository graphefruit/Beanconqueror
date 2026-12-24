import { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../../enums/beans/mix';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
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
      bean_information: mergeOrigins(
        label.origin.bean_information,
        page.origin.bean_information,
      ),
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
 * The origins of a blend come from one source, as nothing says which of the
 * label belongs to which of the page: the page, unless it names fewer.
 */
function mergeOrigins(
  label: readonly IBeanInformation[],
  page: readonly IBeanInformation[],
): IBeanInformation[] {
  const bag = label.filter(filled);
  const shop = page.filter(filled);
  if (bag.length === 1 && shop.length === 1) {
    const given = Object.entries(shop[0]).filter(([, value]) => !!value);
    return [{ ...bag[0], ...Object.fromEntries(given) }];
  }
  return shop.length >= bag.length ? shop : bag;
}

function filled(origin: IBeanInformation): boolean {
  return Object.values(origin).some((value) => !!value);
}
