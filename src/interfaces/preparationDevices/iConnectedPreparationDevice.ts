import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';

export interface IConnectedPreparationDevice {
  type: PreparationDeviceType;
  url: string;
  bluetoothId: string;
  bluetoothName: string;
  customParams: any;
}
