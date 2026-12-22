import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { numberField } from '../../stores/core/stored-entry-fields';
import { Config } from '../objectConfig/objectConfig';
import { storedFields, storedYesNo } from '../storedFields';

export class GreenBean implements IGreenBean {
  public name: string;
  public note: string;
  public date: string;
  public config: Config;
  public aromatics: string;
  public weight: number;
  public finished: boolean;
  public cost: number;
  public attachments: Array<string>;
  public cupping_points: string;
  public decaffeinated: boolean;
  public url: string;
  public ean_article_number: string;
  public rating: number;

  public bean_information: Array<IBeanInformation>;

  constructor() {
    this.name = '';
    this.note = '';
    this.date = '';
    this.config = new Config();
    this.aromatics = '';
    this.weight = 0;
    this.finished = false;
    this.cost = 0;
    this.attachments = [];
    this.decaffeinated = false;
    this.cupping_points = '';

    this.bean_information = [];
    this.url = '';
    this.ean_article_number = '';
    this.rating = 0;
  }
  public initializeByObject(beanObj: IGreenBean): void {
    Object.assign(this, storedFields(this, beanObj));
    // Older versions stored the weight as text and the cost as null.
    for (const field of ['weight', 'cost'] as const) {
      if (beanObj && Object.hasOwn(beanObj, field)) {
        this[field] = numberField(
          beanObj as object as Record<string, unknown>,
          field,
        );
      }
    }
    // The Excel import once kept the text of its cells ("no").
    this.finished = storedYesNo(this.finished) ?? false;
    this.decaffeinated = storedYesNo(this.decaffeinated) ?? false;
  }
}
