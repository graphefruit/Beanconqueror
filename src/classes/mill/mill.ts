import { IGrindScale, IMill, IMillEvent } from '../../interfaces/mill/iMill';
import { Config } from '../objectConfig/objectConfig';

export class Mill implements IMill {
  public name: string;
  public note: string;
  public config: Config;
  public finished: boolean;
  public attachments: Array<string>;
  public has_adjustable_speed: boolean;
  public has_timer: boolean;
  // Only set when stored, so older grinders keep none.
  declare public model?: string;
  declare public grind_scale?: IGrindScale;
  declare public speed_range?: { min: number; max: number; step: number };
  public events: IMillEvent[];
  declare public bluetooth?: boolean;

  constructor() {
    this.name = '';
    this.note = '';
    this.config = new Config();
    this.finished = false;
    this.attachments = [];
    // Defaults to true for backward compatibility — existing mills loaded
    // from storage without these fields keep the constructor default.
    this.has_adjustable_speed = true;
    this.has_timer = true;
    this.events = [];
  }

  public initializeByObject(millObj: IMill): void {
    Object.assign(this, millObj);
  }

  public hasPhotos(): boolean {
    return this.attachments && this.attachments.length > 0;
  }
}
