import {
  createLegacyBackup,
  LEGACY_OLD_FORMS_BEAN_UUID,
  StoredEntry,
} from './legacy-data-fixture';

/**
 * Stored beans and green beans in the forms older versions and imports left
 * behind: numbers as text, text as numbers or null, missing fields, a blend
 * with a share on its first origin only, a roast degree of 2.5 and zeros
 * where nothing was entered. Each call gives a copy of its own.
 */

let backup: Record<string, StoredEntry[]> | undefined;

function fromBackup(key: string, uuid: string): StoredEntry {
  backup ??= createLegacyBackup() as Record<string, StoredEntry[]>;
  return structuredClone(
    backup[key].find((entry) => entry.config.uuid === uuid),
  );
}

/**
 * A bought bean of an 8.x backup: cost and weight as text, two origins with
 * one share as text and the mix unknown, roaster and cupping points as
 * numbers, note and url null, the CO2 value and best date missing.
 */
export function legacyBeanEntry(): StoredEntry {
  const bean = fromBackup('BEANS', LEGACY_OLD_FORMS_BEAN_UUID);
  Object.assign(bean, {
    name: 'Kenia AA',
    roaster: 42,
    note: null,
    cupping_points: 86,
    roast_range: 2.5,
    beanMix: 'UNKNOWN',
  });
  delete bean.co2e_kg;
  delete bean.bestDate;
  return bean;
}

/** A blend of an older version: only the first origin has a share. */
export function oldBlendEntry(): StoredEntry {
  const bean = legacyBeanEntry();
  Object.assign(bean, {
    config: { uuid: 'old-blend', unix_timestamp: 1_600_000_000 },
    name: 'House blend',
    beanMix: 'BLEND',
    cost: 0,
    bean_information: [
      { country: 'Brazil', percentage: 100 },
      { country: 'Peru' },
      { country: 'Colombia', variety: null },
    ],
  });
  return bean;
}

/**
 * A bean roasted from the green bean `greenBeanUuid`: green bean weight as
 * text, temperatures 0 or null, the machine null and the times missing.
 */
export function legacyRoastedBeanEntry(greenBeanUuid: string): StoredEntry {
  const bean = legacyBeanEntry();
  Object.assign(bean, {
    config: { uuid: 'roasted', unix_timestamp: 1_600_000_000 },
    name: 'Own roast',
    weight: '250',
    cost: 0,
    bean_roast_information: {
      bean_uuid: greenBeanUuid,
      green_bean_weight: '300',
      drop_temperature: 0,
      first_crack_temperature: '196',
      humidity: null,
      roaster_machine: null,
    },
  });
  return bean;
}

/**
 * A green bean of an 8.x backup: weight as text, cost null, cupping points
 * and article number as numbers, note and url null, flavours and
 * decaffeinated missing, its origin with the share as text.
 */
export function legacyGreenBeanEntry(): StoredEntry {
  const greenBean = fromBackup('GREEN_BEANS', 'green-bean-0');
  Object.assign(greenBean, {
    name: 'Raw Kenya',
    weight: '1000',
    cost: null,
    cupping_points: 86,
    ean_article_number: 4006381333931,
    note: null,
    url: null,
    bean_information: [{ country: 'Kenya', variety: null, percentage: '100' }],
  });
  delete greenBean.aromatics;
  delete greenBean.decaffeinated;
  return greenBean;
}
