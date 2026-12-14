import { IVessel } from '../../interfaces/vessel/iVessel';
import { Config } from '../objectConfig/objectConfig';
import { storedFields } from '../storedFields';

export class Vessel implements IVessel {
  public name: string;
  public weight: number;
  public finished: boolean;
  public sort_index: number;
  public config: Config;

  constructor() {
    this.name = '';
    this.weight = 0;
    this.finished = false;
    this.sort_index = 0;
    this.config = new Config();
  }

  public initializeByObject(_obj: IVessel): void {
    Object.assign(this, storedFields(this, _obj));
  }
}
