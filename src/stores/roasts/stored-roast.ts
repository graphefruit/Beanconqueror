import { IBeanRoastInformation } from '../../interfaces/bean/iBeanRoastInformation';
import {
  asText,
  isStoredObject,
  numberField,
} from '../core/stored-entry-fields';

const NUMBER_FIELDS = [
  'drop_temperature',
  'roast_length',
  'green_bean_weight',
  'outside_temperature',
  'humidity',
  'first_crack_minute',
  'first_crack_temperature',
  'second_crack_minute',
  'second_crack_temperature',
] as const satisfies readonly (keyof IBeanRoastInformation)[];

/**
 * The roast of a stored bean as the model reads it. Older versions stored
 * it as null, its numbers also as text ('300') and its texts as null; added
 * up as they are, green bean weights joined as text. Fields it lacks stay
 * missing, so the defaults of the model fill them in; fields it does not
 * know, from a newer version or another device, stay as stored.
 */
export function storedRoast(stored: unknown): Partial<IBeanRoastInformation> {
  if (!isStoredObject(stored)) {
    return {};
  }
  const roast = { ...stored } as Partial<IBeanRoastInformation>;
  for (const field of NUMBER_FIELDS) {
    if (Object.hasOwn(stored, field)) {
      roast[field] = numberField(stored, field);
    }
  }
  for (const field of ['roaster_machine', 'bean_uuid'] as const) {
    if (Object.hasOwn(stored, field)) {
      roast[field] = asText(stored[field]);
    }
  }
  return roast;
}
