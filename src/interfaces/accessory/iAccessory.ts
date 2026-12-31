import { IConfig } from '../objectConfig/iObjectConfig';

/** Which preparations an accessory is offered with. */
export type AccessoryKind = 'general' | 'espresso' | 'filter';

/** An accessory shared by all preparations, such as a basket or a tamper. */
export interface IAccessory {
  name: string;
  /**
   * As stored: a newer version may have kinds this one does not know. Read
   * with `accessoryKind()`.
   */
  kind: AccessoryKind;
  note: string;
  attachments: string[];
  finished: boolean;
  /** Accessories of preparations this one stands for; their brews keep them. */
  tool_uuids: string[];
  config: IConfig;
}
