import { Preparation } from '../../../classes/preparation/preparation';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';

/** A method as the storage holds it: plain data with all defaults. */
export function storedPreparation(
  uuid: string,
  fields: Partial<IPreparation> = {},
): IPreparation {
  const preparation = new Preparation();
  Object.assign(preparation, fields);
  preparation.config.uuid = uuid;
  preparation.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

/** A brew as the storage holds it, with the fields a test names. */
export function storedBrew(
  uuid: string,
  at: number,
  fields: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    config: { uuid, unix_timestamp: at },
    method_of_preparation: 'p1',
    ...fields,
  };
}
