/**
 * Created by lars on 10/18/2017.
 */
import { WATER_TYPES } from '../../enums/water/waterTypes';
import { WATER_UNIT } from '../../enums/water/waterUnit';
import { WATER_UNIT_TDS } from '../../enums/water/waterUnitTds';
import { IConfig } from '../objectConfig/iObjectConfig';

export interface IWater {
  name: string;
  attachments: Array<string>;
  finished: boolean;
  note: string;
  config: IConfig;

  general_hardness: number;
  general_hardness_type: WATER_UNIT;
  total_alkalinity: number;
  total_alkalinity_type: WATER_UNIT;

  calcium: number;
  calcium_type: WATER_UNIT;
  magnesium: number;
  magnesium_type: WATER_UNIT;
  sodium: number;
  sodium_type: WATER_UNIT;
  potassium: number;
  potassium_type: WATER_UNIT;

  chloride: number;
  chloride_type: WATER_UNIT;
  sulfate: number;
  sulfate_type: WATER_UNIT;

  tds: number;
  tds_type: WATER_UNIT_TDS;
  type: WATER_TYPES;
}
