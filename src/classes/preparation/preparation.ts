import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { UIHelper } from '../../services/uiHelper';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import {
  preparationIcon,
  presetStyleOf,
} from '../../stores/preparations/preparation-type-rules';
import { Config } from '../objectConfig/objectConfig';
import { DefaultBrewParameter } from '../parameter/defaultBrewParameter';
import { ListViewBrewParameter } from '../parameter/listViewBrewParameter';
import { ManageBrewParameter } from '../parameter/manageBrewParameter';
import { OrderBrewParameter } from '../parameter/orderBrewParameter';
import { RepeatBrewParameter } from '../parameter/repeatBrewParameter';
import { PreparationDeviceType } from '../preparationDevice';
import { BluetoothPreparationDevice } from '../preparationDevice/bluetoothPreparationDevice';
import { ConnectedPreparationDevice } from '../preparationDevice/connectedPreparationDevice';
import { PreparationDevice } from '../preparationDevice/preparationDevice';
import { storedFields } from '../storedFields';
import { PreparationTool } from './preparationTool';

export class Preparation implements IPreparation {
  public name: string;
  public note: string;
  public config: Config;
  public style_type: PREPARATION_STYLE_TYPE;
  public type: PREPARATION_TYPES;
  public finished: boolean;
  public use_custom_parameters: boolean;
  public manage_parameters: ManageBrewParameter;
  public default_last_coffee_parameters: DefaultBrewParameter;
  public visible_list_view_parameters: ListViewBrewParameter;
  public repeat_coffee_parameters: RepeatBrewParameter;
  public brew_order: OrderBrewParameter;
  public tools: Array<PreparationTool>;
  public attachments: Array<string>;
  public connectedPreparationDevice: ConnectedPreparationDevice;

  constructor() {
    this.name = '';
    this.note = '';
    this.config = new Config();
    this.type = 'CUSTOM_PREPARATION' as PREPARATION_TYPES;
    this.style_type = undefined;
    this.finished = false;

    this.use_custom_parameters = false;
    this.manage_parameters = new ManageBrewParameter();
    this.default_last_coffee_parameters = new DefaultBrewParameter();
    this.visible_list_view_parameters = new ListViewBrewParameter();
    this.repeat_coffee_parameters = new RepeatBrewParameter();
    this.repeat_coffee_parameters.repeat_coffee_active = false;
    this.repeat_coffee_parameters.coffee_first_drip_time = false;
    this.repeat_coffee_parameters.brew_beverage_quantity = false;
    this.repeat_coffee_parameters.brew_quantity = false;

    this.brew_order = new OrderBrewParameter();
    this.tools = [];
    this.attachments = [];

    this.connectedPreparationDevice = new ConnectedPreparationDevice();
  }

  public initializeByObject(preparationObj: IPreparation): void {
    Object.assign(this, storedFields(this, preparationObj));

    // We need to reassign brew order here, else the class would be dismissed.
    this.brew_order = new OrderBrewParameter();

    Object.assign(this.brew_order, preparationObj.brew_order);

    this.default_last_coffee_parameters = new DefaultBrewParameter();
    Object.assign(
      this.default_last_coffee_parameters,
      preparationObj.default_last_coffee_parameters,
    );

    // Maybe the connectedPreparationDevice is not existing as parameter, so we cant assign it.
    if ('connectedPreparationDevice' in preparationObj) {
      Object.assign(
        this.connectedPreparationDevice,
        preparationObj.connectedPreparationDevice,
      );
    } else {
      this.connectedPreparationDevice = new ConnectedPreparationDevice();
    }
    if (this.connectedPreparationDevice.customParams === undefined) {
      this.connectedPreparationDevice.customParams = {};
    }
  }

  public getPresetStyleType(): PREPARATION_STYLE_TYPE {
    return presetStyleOf(this.type);
  }

  public getIcon(_key?: PREPARATION_TYPES): string {
    return preparationIcon(_key ?? this.type);
  }

  public addTool(_toolName: string): boolean {
    const nextTool = _toolName;
    if (nextTool.trim() !== '') {
      const prepTool: PreparationTool = new PreparationTool();
      prepTool.name = nextTool;
      prepTool.config.uuid = UIHelper.generateUUID();
      prepTool.config.unix_timestamp = UIHelper.getUnixTimestamp();
      this.tools.push(prepTool);
      return true;
    }
    return false;
  }

  public addToolByObject(_tool: PreparationTool): boolean {
    const nextTool = _tool;
    if (nextTool.name !== '') {
      const prepTool: PreparationTool = new PreparationTool();
      prepTool.name = nextTool.name;
      prepTool.config.uuid = UIHelper.generateUUID();
      prepTool.config.unix_timestamp = UIHelper.getUnixTimestamp();
      prepTool.archived = _tool.archived;
      this.tools.push(prepTool);
      return true;
    }
    return false;
  }

  public deleteTool(_tool: PreparationTool): boolean {
    const tool: PreparationTool = _tool as PreparationTool;
    for (let i = 0; i < this.tools.length; i++) {
      if (this.tools[i].config.uuid === tool.config.uuid) {
        this.tools.splice(i, 1);
        return true;
      }
    }
    return false;
  }
  public updateTool(_tool: PreparationTool): boolean {
    const tool: PreparationTool = _tool as PreparationTool;
    for (let i = 0; i < this.tools.length; i++) {
      if (this.tools[i].config.uuid === tool.config.uuid) {
        this.tools[i] = _tool;
        return true;
      }
    }
    return false;
  }

  public hasPhotos(): boolean {
    return this.attachments && this.attachments.length > 0;
  }
  public hasDeviceConnection(): boolean {
    return this.connectedPreparationDevice?.type !== PreparationDeviceType.NONE;
  }

  private getUIPreparationHelperInstance(): UIPreparationHelper {
    let uiPreparationHelper: UIPreparationHelper;
    uiPreparationHelper = UIPreparationHelper.getInstance();

    return uiPreparationHelper;
  }

  public getConnectedDevice(): PreparationDevice {
    const connectedDevice: PreparationDevice =
      this.getUIPreparationHelperInstance().getConnectedDevice(this);
    return connectedDevice;
  }
}
