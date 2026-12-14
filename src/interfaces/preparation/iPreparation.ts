/**
 * Created by lars on 10/18/2017.
 */
import { PreparationTool } from '../../classes/preparation/preparationTool';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IConfig } from '../objectConfig/iObjectConfig';
import {
  IBrewParameter,
  IListViewBrewParameter,
} from '../parameter/iBrewParameter';
import { ICardView } from '../parameter/iCardView';
import { IOrderBrewParameter } from '../parameter/iOrderBrewParameter';
import { IConnectedPreparationDevice } from '../preparationDevices/iConnectedPreparationDevice';

export interface IPreparation {
  name: string;
  note: string;
  tools: Array<PreparationTool>;
  style_type: PREPARATION_STYLE_TYPE;
  type: PREPARATION_TYPES;
  config: IConfig;
  finished: boolean;
  manage_parameters: IBrewParameter;
  default_last_coffee_parameters: IBrewParameter;
  visible_list_view_parameters: IBrewParameter;
  /** The views of the brew card of the own fields; missing as delivered. */
  card_view?: ICardView<keyof IListViewBrewParameter>;
  repeat_coffee_parameters: IBrewParameter;
  brew_order: IOrderBrewParameter;
  use_custom_parameters: boolean;
  attachments: Array<string>;
  connectedPreparationDevice: IConnectedPreparationDevice;
}
