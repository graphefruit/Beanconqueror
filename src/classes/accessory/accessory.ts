import {
  AccessoryKind,
  IAccessory,
} from '../../interfaces/accessory/iAccessory';
import { Config } from '../objectConfig/objectConfig';
import { storedFields, storedTexts } from '../storedFields';

export class Accessory implements IAccessory {
  public name: string;
  public kind: AccessoryKind;
  public note: string;
  public attachments: string[];
  public finished: boolean;
  public tool_uuids: string[];
  public config: Config;

  constructor() {
    this.name = '';
    this.kind = 'general';
    this.note = '';
    this.attachments = [];
    this.finished = false;
    this.tool_uuids = [];
    this.config = new Config();
  }

  public initializeByObject(_obj: IAccessory): void {
    Object.assign(this, storedFields(this, _obj));
    this.attachments = storedTexts(_obj.attachments);
    this.tool_uuids = storedTexts(_obj.tool_uuids);
  }
}
