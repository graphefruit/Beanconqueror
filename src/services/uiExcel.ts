import { inject, Service } from '@angular/core';

import { AlertController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import type * as Xlsx from 'xlsx';
import type { WorkBook, WorkSheet } from 'xlsx';

import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { BrewFlow } from '../classes/brew/brewFlow';
import { sleep } from '../classes/devices';
import { GreenBean } from '../classes/green-bean/green-bean';
import { Settings } from '../classes/settings/settings';
import { StorageClass } from '../classes/storageClass';
import { storedYesNo } from '../classes/storedFields';
import { BEAN_ROASTING_TYPE_ENUM } from '../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../enums/beans/mix';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { IBeanInformation } from '../interfaces/bean/iBeanInformation';
import { averageScaleFlow } from '../stores/brews/flow-stats-rules';
import { numberText } from '../stores/core/number-text';
import { burrOfBrew, burrsOf } from '../stores/mills/burr-rules';
import { BrewBeanNames } from './brewBeanNames/brew-bean-names';
import {
  ExcelImportIssue,
  readBeanMix,
  readExcelDate,
} from './excel-import-rules';
import { UIAlert } from './uiAlert';
import { UIBeanHelper } from './uiBeanHelper';
import { UIBeanStorage } from './uiBeanStorage';
import { UIBrewStorage } from './uiBrewStorage';
import { UIFileHelper } from './uiFileHelper';
import { UIGreenBeanStorage } from './uiGreenBeanStorage';
import { UIHelper } from './uiHelper';
import { UILog } from './uiLog';
import { UIMillStorage } from './uiMillStorage';
import { UIPreparationStorage } from './uiPreparationStorage';
import { UISettingsStorage } from './uiSettingsStorage';
import { UIStorage } from './uiStorage';

/**
 * The ratio as the export has always written it, "1 / 16.67" or "1 / ?":
 * programs that read the file keep their format, whatever the app shows.
 */
function exportedRatio(brew: Brew): string {
  const quantity =
    brew.getPreparation().style_type === PREPARATION_STYLE_TYPE.ESPRESSO
      ? brew.brew_beverage_quantity
      : brew.brew_quantity;
  return quantity > 0 && brew.grind_weight > 0
    ? `1 / ${numberText(quantity / brew.grind_weight, 'en', { min: 2, max: 2, grouping: false })}`
    : '1 / ?';
}

/**
 * A time as the export writes it: "24", with milliseconds "24.050", as "24.50"
 * reads as half a second. A brew cut by an older version holds more than 999.
 */
function exportedTime(seconds: number, milliseconds: number): string {
  return milliseconds > 0
    ? `${seconds}.${String(Math.min(999, Math.floor(milliseconds))).padStart(3, '0')}`
    : String(seconds);
}

// Loaded on the first export or import: bundled at start it would push the
// app past its start-up size budget for a feature few people open.
let XLSX: typeof Xlsx;
export async function loadXlsx(): Promise<void> {
  XLSX ??= await import('xlsx');
}

@Service()
export class UIExcel {
  protected uiStorage = inject(UIStorage);
  protected uiHelper = inject(UIHelper);
  protected uiLog = inject(UILog);
  private readonly platform = inject(Platform);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiPreparationStoraage = inject(UIPreparationStorage);
  private readonly translate = inject(TranslateService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly beanNames = inject(BrewBeanNames);

  /** Read anew each time: importing a backup replaces the instance. */
  private get settings(): Settings {
    return this.uiSettingsStorage.getSettings();
  }

  private write(): WorkBook {
    /* generate worksheet */
    // const ws: WorkSheet = XLSX.utils.aoa_to_sheet(this.data);

    /* generate workbook and add the worksheet */
    const wb: WorkBook = XLSX.utils.book_new();

    this.exportBrews(wb);
    this.exportBeans(wb);
    this.exportPreparationMethods(wb);
    this.exportGrinders(wb);
    return wb;
  }

  /**
   * Excel allows 31 characters in a sheet name, none of \ / ? * [ ] :, no
   * apostrophe at either end and no name twice, whatever the case.
   */
  private appendSheet(_wb: WorkBook, _ws: WorkSheet, _name: string): void {
    const cleaned = _name.replace(/[\\/?*[\]:]/g, '_');
    const taken = _wb.SheetNames.map((name) => name.toLowerCase());
    let name = cleaned.slice(0, 31).replace(/^'|'$/g, '_');
    for (let counter = 2; taken.includes(name.toLowerCase()); counter++) {
      const suffix = ` (${counter})`;
      name = cleaned.slice(0, 31 - suffix.length).replace(/^'/, '_') + suffix;
    }
    XLSX.utils.book_append_sheet(_wb, _ws, name);
  }

  /**
   * Builds the workbook and hands the file over. Whatever fails on the way is
   * logged and reported, and the spinner closes in every case.
   */
  private async exportWorkbook(
    _filename: string,
    _build: () => WorkBook | Promise<WorkBook>,
  ): Promise<void> {
    try {
      await this.uiAlert.showLoadingSpinner('WAIT.EXPORT');
      try {
        await loadXlsx();
        const wb: WorkBook = await _build();
        const wbout: ArrayBuffer = XLSX.write(wb, {
          bookType: 'xlsx',
          type: 'array',
        });
        const blob: Blob = new Blob([wbout], {
          type: 'application/octet-stream',
        });
        await this.uiFileHelper.exportFileToDefaultDirectory(
          _filename,
          blob,
          true,
        );
      } finally {
        await this.uiAlert.hideLoadingSpinner();
      }
    } catch (ex) {
      // The file is written before the share sheet opens, and leaving that
      // sheet is reported as an error by the share plugin.
      if (/cancel/i.test(ex?.message)) {
        this.uiLog.log(`Excel export - Cancelled: ${ex?.message}`);
        return;
      }
      this.uiLog.error(`Excel export - Error occured: ${ex?.message}`);
      await this.uiAlert.showMessage(
        'ERROR_OCCURED',
        'EXCEL_EXPORT',
        undefined,
        true,
      );
    }
  }

  private generateBrewFlowProfileRaw(_flow: BrewFlow): WorkBook {
    const wb: WorkBook = XLSX.utils.book_new();
    const header: Array<string> = [];
    header.push('Timestamp');
    header.push('Brew time');
    header.push('Actual weight');
    header.push('Old weight');
    header.push('Actual smoothed weight');
    header.push('Old smoothed weight');

    let hasMutatedWeightEntry: boolean = false;
    if (_flow.weight.length > 0 && 'not_mutated_weight' in _flow.weight[0]) {
      header.push('Not mutated weight');
      hasMutatedWeightEntry = true;
    }

    const wsData: any[][] = [header];
    for (const entry of _flow.weight) {
      const wbEntry: Array<any> = [
        entry.timestamp,
        entry.brew_time,
        entry.actual_weight,
        entry.old_weight,
        entry.actual_smoothed_weight,
        entry.old_smoothed_weight,
      ];
      if (hasMutatedWeightEntry) {
        wbEntry.push(entry.not_mutated_weight);
      }
      wsData.push(wbEntry);
    }
    const ws: WorkSheet = XLSX.utils.aoa_to_sheet(wsData);
    this.appendSheet(wb, ws, this.translate.instant('Flow profile raw'));

    const header_flow: Array<string> = [];
    header_flow.push('Timestamp');
    header_flow.push('Time');
    header_flow.push('Value');

    const wsDataFlow: any[][] = [header_flow];
    for (const entry of _flow.waterFlow) {
      const wbEntry: Array<any> = [
        entry.timestamp,
        entry.brew_time,
        entry.value,
      ];
      wsDataFlow.push(wbEntry);
    }
    const wsFlow: WorkSheet = XLSX.utils.aoa_to_sheet(wsDataFlow);
    this.appendSheet(
      wb,
      wsFlow,
      this.translate.instant('Flow profile calculated'),
    );

    if (_flow.hasOwnProperty('realtimeFlow')) {
      const header_flow_realtime: Array<string> = [];
      header_flow_realtime.push('Timestamp');
      header_flow_realtime.push('Time');
      header_flow_realtime.push('Flow value');
      header_flow_realtime.push('Smoothed weight');

      header_flow_realtime.push('Timestamp delta');

      const wsDataFlowRealtime: any[][] = [header_flow_realtime];
      for (const entry of _flow.realtimeFlow) {
        const wbEntry: Array<any> = [
          entry.timestamp,
          entry.brew_time,
          entry.flow_value,
          entry.smoothed_weight,
          entry.timestampdelta,
        ];
        wsDataFlowRealtime.push(wbEntry);
      }
      const wsFlowRealtime: WorkSheet =
        XLSX.utils.aoa_to_sheet(wsDataFlowRealtime);
      this.appendSheet(
        wb,
        wsFlowRealtime,
        this.translate.instant('Flow profile realtime'),
      );
    }

    if (_flow.hasOwnProperty('pressureFlow')) {
      const header_pressure_flow: Array<string> = [];
      header_pressure_flow.push('Timestamp');
      header_pressure_flow.push('Time');
      header_pressure_flow.push('Actual');
      header_pressure_flow.push('Old');

      const wsDataPressureFlow: any[][] = [header_pressure_flow];
      for (const entry of _flow.pressureFlow) {
        const wbEntry: Array<any> = [
          entry.timestamp,
          entry.brew_time,
          entry.actual_pressure,
          entry.old_pressure,
        ];
        wsDataPressureFlow.push(wbEntry);
      }
      const wsFlowRealtime: WorkSheet =
        XLSX.utils.aoa_to_sheet(wsDataPressureFlow);
      this.appendSheet(
        wb,
        wsFlowRealtime,
        this.translate.instant('Flow pressure'),
      );
    }
    if (_flow.hasOwnProperty('temperatureFlow')) {
      const header_temperature_flow: Array<string> = [];
      header_temperature_flow.push('Timestamp');
      header_temperature_flow.push('Time');
      header_temperature_flow.push('Actual');
      header_temperature_flow.push('Old');

      const wsDataTemperatureFlow: any[][] = [header_temperature_flow];
      for (const entry of _flow.temperatureFlow) {
        const wbEntry: Array<any> = [
          entry.timestamp,
          entry.brew_time,
          entry.actual_temperature,
          entry.old_temperature,
        ];
        wsDataTemperatureFlow.push(wbEntry);
      }
      const wsFlowRealtime: WorkSheet = XLSX.utils.aoa_to_sheet(
        wsDataTemperatureFlow,
      );
      this.appendSheet(
        wb,
        wsFlowRealtime,
        this.translate.instant('Flow temperature'),
      );
    }

    if (
      _flow.hasOwnProperty('waterDispensed') &&
      _flow.waterDispensed != null
    ) {
      const header_water_dispensed: Array<string> = [];
      header_water_dispensed.push('Timestamp');
      header_water_dispensed.push('Time');
      header_water_dispensed.push('Actual');
      header_water_dispensed.push('Old');

      const wsDataWaterDispensed: any[][] = [header_water_dispensed];
      for (const entry of _flow.waterDispensed) {
        const wbEntry: Array<any> = [
          entry.timestamp,
          entry.brew_time,
          entry.actual,
          entry.old,
        ];
        wsDataWaterDispensed.push(wbEntry);
      }
      const wsWaterDispensed: WorkSheet =
        XLSX.utils.aoa_to_sheet(wsDataWaterDispensed);
      this.appendSheet(
        wb,
        wsWaterDispensed,
        this.translate.instant('Flow water dispensed'),
      );
    }

    if (
      _flow.hasOwnProperty('waterDispensedFlowSecond') &&
      _flow.waterDispensedFlowSecond != null
    ) {
      const header_water_dispensed_realtime: Array<string> = [];
      header_water_dispensed_realtime.push('Timestamp');
      header_water_dispensed_realtime.push('Time');
      header_water_dispensed_realtime.push('Actual');
      header_water_dispensed_realtime.push('Old');

      const wsDataWaterDispensedRealtime: any[][] = [
        header_water_dispensed_realtime,
      ];
      for (const entry of _flow.waterDispensedFlowSecond) {
        const wbEntry: Array<any> = [
          entry.timestamp,
          entry.brew_time,
          entry.actual,
          entry.old,
        ];
        wsDataWaterDispensedRealtime.push(wbEntry);
      }
      const wsWaterDispensedRealtime: WorkSheet = XLSX.utils.aoa_to_sheet(
        wsDataWaterDispensedRealtime,
      );
      this.appendSheet(
        wb,
        wsWaterDispensedRealtime,
        this.translate.instant('Flow water disp. realtime'),
      );
    }

    if (_flow.hasOwnProperty('customMetrics') && _flow.customMetrics != null) {
      for (const [key, metricsArray] of Object.entries(_flow.customMetrics) as [
        string,
        any,
      ][]) {
        if (!metricsArray || metricsArray.length === 0) continue;

        const header_custom_metric: Array<string> = [];
        header_custom_metric.push('Timestamp');
        header_custom_metric.push('Time');
        header_custom_metric.push('Value');

        const wsDataCustomMetric: any[][] = [header_custom_metric];
        for (const entry of metricsArray) {
          const wbEntry: Array<any> = [
            entry.timestamp,
            entry.brew_time,
            entry.value,
          ];
          wsDataCustomMetric.push(wbEntry);
        }
        const wsCustomMetric: WorkSheet =
          XLSX.utils.aoa_to_sheet(wsDataCustomMetric);
        this.appendSheet(
          wb,
          wsCustomMetric,
          this.translate.instant('Flow metric ') + key,
        );
      }
    }

    if (_flow.hasOwnProperty('brewbyweight')) {
      const header_final_weight: Array<string> = [];
      header_final_weight.push('target_weight');
      header_final_weight.push('lag_time');
      header_final_weight.push('brew_time');
      header_final_weight.push('timestamp');
      header_final_weight.push('last_flow_value');
      header_final_weight.push('actual_scale_weight');
      header_final_weight.push('calc_lag_time');
      header_final_weight.push('calc_exceeds_weight');
      header_final_weight.push('avg_flow_lag_residual_time');
      header_final_weight.push('residual_lag_time');
      header_final_weight.push('average_flow_rate');
      header_final_weight.push('scaleType');

      const wsDatafinalWeightFlow: any[][] = [header_final_weight];
      for (const entry of _flow.brewbyweight) {
        const wbEntry: Array<any> = [
          entry.target_weight,
          entry.lag_time,
          entry.brew_time,
          entry.timestamp,
          entry.last_flow_value,
          entry.actual_scale_weight,
          entry.calc_lag_time,
          entry.calc_exceeds_weight,
          entry.avg_flow_lag_residual_time,
          entry.residual_lag_time,
          entry.average_flow_rate,
          entry.scaleType,
        ];
        wsDatafinalWeightFlow.push(wbEntry);
      }
      const wsFinalWeight: WorkSheet = XLSX.utils.aoa_to_sheet(
        wsDatafinalWeightFlow,
      );
      this.appendSheet(wb, wsFinalWeight, 'Brew by weight');
    }

    return wb;
  }

  private exportGrinders(_wb: WorkBook) {
    const header: Array<string> = [];

    header.push(this.translate.instant('NAME'));
    header.push(this.translate.instant('NOTES'));
    header.push(this.translate.instant('ARCHIVED'));
    header.push(this.translate.instant('EXCEL.GRINDER.CREATION_DATE'));
    header.push(this.translate.instant('EXCEL.GRINDER.ID'));
    // Last, so that the columns before stay where they were.
    header.push(this.translate.instant('MILL_BURRS'));

    const wsData: any[][] = [header];
    for (const mill of this.uiMillStorage.getAllEntries()) {
      const entry: Array<any> = [
        mill.name,
        mill.note,
        mill.finished,
        this.uiHelper.formateDate(
          mill.config.unix_timestamp,
          this.settings.date_format + ' HH:mm:ss',
        ),
        mill.config.uuid,
        burrsOf(mill)
          .map((burr) => burr.name)
          .join(', '),
      ];
      wsData.push(entry);
    }

    const ws: WorkSheet = XLSX.utils.aoa_to_sheet(wsData);
    this.appendSheet(_wb, ws, this.translate.instant('NAV_MILL'));
  }
  private exportPreparationMethods(_wb: WorkBook) {
    const header: Array<string> = [];

    header.push(this.translate.instant('PREPARATION_TYPE'));
    header.push(this.translate.instant('PREPARATION_TYPE_NAME'));
    header.push(this.translate.instant('PREPARATION_TYPE_STYLE'));
    header.push(this.translate.instant('PREPARATION_TOOLS'));
    header.push(this.translate.instant('NOTES'));
    header.push(this.translate.instant('ARCHIVED'));
    header.push(this.translate.instant('EXCEL.PREPARATION.CREATION_DATE'));
    header.push(this.translate.instant('EXCEL.PREPARATION.ID'));

    const wsData: any[][] = [header];
    for (const preparation of this.uiPreparationStoraage.getAllEntries()) {
      const entry: Array<any> = [
        preparation.type,
        preparation.name,
        preparation.style_type,
        preparation.tools.map((e) => e.name).join(','),
        preparation.note,
        preparation.finished,
        this.uiHelper.formateDate(
          preparation.config.unix_timestamp,
          this.settings.date_format + ' HH:mm:ss',
        ),
        preparation.config.uuid,
      ];

      wsData.push(entry);
    }

    const ws: WorkSheet = XLSX.utils.aoa_to_sheet(wsData);
    this.appendSheet(_wb, ws, this.translate.instant('NAV_PREPARATION'));
  }

  private exportBeans(_wb: WorkBook) {
    const header: Array<string> = [];

    header.push(this.translate.instant('BEAN_DATA_NAME'));
    header.push(this.translate.instant('BEAN_DATA_ROASTER'));
    header.push(this.translate.instant('BEAN_DATA_ROASTING_DATE'));
    header.push(this.translate.instant('BEAN_DATA_ROASTING_TYPE'));
    header.push(this.translate.instant('BEAN_DATA_ROAST_NAME'));
    header.push(this.translate.instant('BEAN_DATA_ROAST_NAME_TYPE'));
    header.push(this.translate.instant('BEAN_DATA_CUSTOM_ROAST_NAME'));
    header.push(this.translate.instant('BEAN_DATA_MIX'));
    header.push(this.translate.instant('BEAN_DATA_WEIGHT'));
    header.push(this.translate.instant('BEAN_DATA_COST'));
    header.push(this.translate.instant('BEAN_DATA_AROMATICS'));
    header.push(this.translate.instant('BEAN_DATA_CUPPING_POINTS'));
    header.push(this.translate.instant('BEAN_DATA_DECAFFEINATED'));
    header.push(this.translate.instant('BEAN_DATA_URL'));
    header.push(this.translate.instant('BEAN_DATA_EAN'));
    header.push(this.translate.instant('NOTES'));
    header.push(this.translate.instant('BREW_DATA_RATING'));
    header.push(this.translate.instant('EXCEL.BEAN.CREATION_DATE'));
    header.push(this.translate.instant('EXCEL.BEAN.ID'));
    header.push(this.translate.instant('ARCHIVED'));

    const wsData: any[][] = [header];
    let maxSortRepeats: number = 1;
    for (const bean of this.uiBeanStorage.getAllEntries()) {
      const entry: Array<any> = [
        bean.name,
        bean.roaster,
        bean.roastingDate
          ? this.uiHelper.formateDatestr(
              bean.roastingDate,
              this.settings.date_format,
            )
          : '',
        BEAN_ROASTING_TYPE_ENUM[bean.bean_roasting_type],
        bean.roast_range,
        bean.getRoastName(),
        bean.getCustomRoastName(),
        BEAN_MIX_ENUM[bean.beanMix],
        bean.weight,
        bean.cost,
        bean.aromatics,
        bean.cupping_points,
        bean.decaffeinated,
        bean.url,
        bean.ean_article_number,
        bean.note,
        bean.rating,
        this.uiHelper.formateDate(
          bean.config.unix_timestamp,
          this.settings.date_format + ' HH:mm:ss',
        ),
        bean.config.uuid,
        bean.finished,
      ];

      if (maxSortRepeats < bean.bean_information.length) {
        maxSortRepeats = bean.bean_information.length;
      }
      for (const sortInformation of bean.bean_information) {
        entry.push(sortInformation.country);
        entry.push(sortInformation.region);
        entry.push(sortInformation.farm);
        entry.push(sortInformation.farmer);
        entry.push(sortInformation.elevation);
        entry.push(sortInformation.variety);
        entry.push(sortInformation.processing);
        entry.push(sortInformation.harvest_time);
        entry.push(sortInformation.percentage);
        entry.push(sortInformation.certification);
      }

      wsData.push(entry);
    }

    for (let i = 0; i < maxSortRepeats; i++) {
      header.push(i + 1 + '. ' + this.translate.instant('BEAN_DATA_COUNTRY'));
      header.push(i + 1 + '. ' + this.translate.instant('BEAN_DATA_REGION'));
      header.push(i + 1 + '. ' + this.translate.instant('BEAN_DATA_FARM'));
      header.push(i + 1 + '. ' + this.translate.instant('BEAN_DATA_FARMER'));
      header.push(i + 1 + '. ' + this.translate.instant('BEAN_DATA_ELEVATION'));
      header.push(i + 1 + '. ' + this.translate.instant('BEAN_DATA_VARIETY'));
      header.push(
        i + 1 + '. ' + this.translate.instant('BEAN_DATA_PROCESSING'),
      );
      header.push(
        i + 1 + '. ' + this.translate.instant('BEAN_DATA_HARVEST_TIME'),
      );
      header.push(
        i + 1 + '. ' + this.translate.instant('BEAN_DATA_PERCENTAGE'),
      );
      header.push(
        i + 1 + '. ' + this.translate.instant('BEAN_DATA_CERTIFICATION'),
      );
    }
    const ws: WorkSheet = XLSX.utils.aoa_to_sheet(wsData);
    this.appendSheet(_wb, ws, this.translate.instant('NAV_BEANS'));
  }

  private exportBrews(_wb: WorkBook) {
    const header: Array<string> = [];

    header.push(this.translate.instant('BREW_DATA_GRIND_SIZE'));
    header.push(this.translate.instant('BREW_DATA_GRIND_WEIGHT'));
    header.push(this.translate.instant('BREW_DATA_BREW_TEMPERATURE'));
    header.push(this.translate.instant('BREW_DATA_PREPARATION_METHOD'));
    header.push(this.translate.instant('BREW_DATA_BEAN_TYPE'));
    header.push(this.translate.instant('BREW_DATA_MILL'));
    header.push(this.translate.instant('BREW_DATA_MILL_SPEED'));
    header.push(this.translate.instant('BREW_DATA_MILL_TIMER'));
    header.push(this.translate.instant('BREW_DATA_PRESSURE_PROFILE'));
    header.push(this.translate.instant('BREW_DATA_PREPARATION_METHOD_TOOL'));
    header.push(this.translate.instant('BREW_DATA_TEMPERATURE_TIME'));
    header.push(this.translate.instant('BREW_DATA_TIME'));
    header.push(this.translate.instant('BREW_DATA_COFFEE_BLOOMING_TIME'));
    header.push(this.translate.instant('BREW_DATA_COFFEE_FIRST_DRIP_TIME'));
    header.push(this.translate.instant('BREW_DATA_BREW_QUANTITY'));
    header.push(this.translate.instant('BREW_DATA_COFFEE_TYPE'));
    header.push(this.translate.instant('BREW_DATA_COFFEE_CONCENTRATION'));
    header.push(this.translate.instant('BREW_DATA_RATING'));
    header.push(this.translate.instant('BREW_DATA_NOTES'));
    header.push(this.translate.instant('BREW_DATA_BREW_BEVERAGE_QUANTITY'));
    header.push(this.translate.instant('BREW_DATA_TDS'));
    header.push(
      this.translate.instant('BREW_DATA_CALCULATED_EXTRACTION_YIELD'),
    );
    // The whole date, while the form calls its field only the time of day.
    header.push(this.translate.instant('EXCEL.BEAN.CREATION_DATE'));
    header.push(this.translate.instant('BREW_INFORMATION_BREW_RATIO'));
    header.push(this.translate.instant('BREW_INFORMATION_BEAN_AGE'));
    header.push(this.translate.instant('ARCHIVED'));
    header.push(this.translate.instant('EXCEL.BEAN.ID'));
    header.push(this.translate.instant('EXCEL.PREPARATION.ID'));
    header.push(this.translate.instant('EXCEL.GRINDER.ID'));

    const waterEnabled: boolean =
      this.uiSettingsStorage.getSettings().show_water_section;
    if (waterEnabled) {
      header.push(this.translate.instant('BREW_DATA_WATER'));
    }
    // Last, so that the columns before stay where they were.
    header.push(this.translate.instant('BREW_BEAN_PART_AMOUNTS'));
    header.push(this.translate.instant('BREW_DATA_MILL_BURR'));
    header.push(this.translate.instant('BREW_DATA_MILL_FEED'));
    header.push(`${this.translate.instant('BREW_DATA_TARGET_WEIGHT')} (g)`);

    const millisecondsEnabled: boolean =
      this.uiSettingsStorage.getSettings().brew_milliseconds;
    const time = (seconds: number, milliseconds: number): string =>
      exportedTime(seconds, millisecondsEnabled ? milliseconds : 0);

    const wsData: any[][] = [header];
    for (const brew of this.uiBrewStorage.getAllEntries()) {
      const beanAge = brew.getCalculatedBeanAge();
      const entry: Array<any> = [
        brew.grind_size,
        brew.grind_weight,
        brew.brew_temperature,
        brew.getPreparation().name,
        brew.getBean().name,
        brew.getMill().name,
        brew.mill_speed,
        time(brew.mill_timer, brew.mill_timer_milliseconds),
        brew.pressure_profile,
        brew
          .getPreparation()
          .tools.filter(
            (e) =>
              brew.method_of_preparation_tools.includes(e.config.uuid) === true,
          )
          .map((e) => e.name)
          .join(','),
        time(
          brew.brew_temperature_time,
          brew.brew_temperature_time_milliseconds,
        ),
        time(brew.brew_time, brew.brew_time_milliseconds),
        time(brew.coffee_blooming_time, brew.coffee_blooming_time_milliseconds),
        time(
          brew.coffee_first_drip_time,
          brew.coffee_first_drip_time_milliseconds,
        ),
        brew.brew_quantity,
        brew.coffee_type,
        brew.coffee_concentration,
        brew.rating,
        brew.note,
        brew.brew_beverage_quantity,
        brew.tds,
        brew.getExtractionYield(),
        this.uiHelper.formateDate(
          brew.config.unix_timestamp,
          this.settings.date_format + ' HH:mm:ss',
        ),
        exportedRatio(brew),
        // Below zero there is no roast date, or it is after the brew.
        beanAge < 0 ? '' : beanAge,
        brew.getBean().finished,
        brew.getBean().config.uuid,
        brew.getPreparation().config.uuid,
        brew.getMill().config.uuid,
      ];

      if (waterEnabled) {
        let waterName = '';
        if (brew.water) {
          waterName = brew.getWater().name;
        }
        entry.push(waterName);
      }
      entry.push(this.beanNames.view(brew).sharesText);
      entry.push(burrOfBrew(brew.getMill(), brew)?.name ?? '');
      entry.push(brew.mill_feed);
      entry.push(brew.target_weight);

      wsData.push(entry);
    }
    const ws: WorkSheet = XLSX.utils.aoa_to_sheet(wsData);
    this.appendSheet(_wb, ws, this.translate.instant('NAV_BREWS'));
  }

  public async exportBrewFlowProfile(_flow: BrewFlow) {
    if (!_flow) {
      return;
    }
    await this.exportWorkbook(
      'Beanconqueror_Flowprofile_Raw_' +
        moment().format('HH_mm_ss_DD_MM_YYYY').toString() +
        '.xlsx',
      () => this.generateBrewFlowProfileRaw(_flow),
    );
  }

  public async exportBrewByWeightsSmall(
    _entry: Array<{ BREW: Brew; FLOW: BrewFlow }>,
  ) {
    await this.exportWorkbook(
      'Beanconqueror_All_Brew_ByWeights_' +
        moment().format('HH_mm_ss_DD_MM_YYYY').toString() +
        '.xlsx',
      () => this.brewByWeightsSmallWorkbook(_entry),
    );
  }

  private async brewByWeightsSmallWorkbook(
    _entry: Array<{ BREW: Brew; FLOW: BrewFlow }>,
  ): Promise<WorkBook> {
    let counter: number = 0;

    const wb: WorkBook = XLSX.utils.book_new();
    for (const exportEntry of _entry) {
      /**The wait time is important, because on more data, like 50, it can be like more then 10mb, and it somehow seems that to fast the RAM is used and not cleared again, and therefore the app reboots**/
      await sleep(50);
      if (exportEntry.FLOW.hasOwnProperty('brewbyweight')) {
        if (
          exportEntry.FLOW.brewbyweight &&
          (exportEntry.FLOW.brewbyweight.length === 0 ||
            exportEntry.FLOW.brewbyweight[0].timestamp === undefined)
        ) {
          continue;
        }
        const header_final_weight: Array<string> = [];
        header_final_weight.push('timestamp');
        header_final_weight.push('actual_scale_weight');
        header_final_weight.push('average_flow_rate');
        header_final_weight.push('calc_exceeds_weight');

        const wsDatafinalWeightFlow: any[][] = [header_final_weight];
        const startingDay = moment(new Date()).startOf('day');
        const delay =
          moment(exportEntry.FLOW.brewbyweight[0].timestamp, 'HH:mm:ss.SSS')
            .toDate()
            .getTime() - startingDay.toDate().getTime();
        for (const entry of exportEntry.FLOW.brewbyweight) {
          const newfloat = moment(
            new Date(
              moment(entry.timestamp, 'HH:mm:ss.SSS').toDate().getTime() -
                delay,
            ),
          ).format('ss.SSS');
          const wbEntry: Array<any> = [
            newfloat,
            String(entry.actual_scale_weight).replace(',', '.'),
            String(entry.average_flow_rate).replace(',', '.'),
            entry.calc_exceeds_weight,
          ];
          wsDatafinalWeightFlow.push(wbEntry);
        }
        const wsFinalWeight: WorkSheet = XLSX.utils.aoa_to_sheet(
          wsDatafinalWeightFlow,
        );
        this.appendSheet(wb, wsFinalWeight, 'S-' + counter);
        counter = counter + 1;
      }
    }

    return wb;
  }

  public async exportBrewByWeights(
    _entry: Array<{ BREW: Brew; FLOW: BrewFlow }>,
  ) {
    await this.exportWorkbook(
      'Beanconqueror_All_Brew_ByWeights_' +
        moment().format('HH_mm_ss_DD_MM_YYYY').toString() +
        '.xlsx',
      () => this.brewByWeightsWorkbook(_entry),
    );
  }

  private async brewByWeightsWorkbook(
    _entry: Array<{ BREW: Brew; FLOW: BrewFlow }>,
  ): Promise<WorkBook> {
    let counter: number = 0;

    const wb: WorkBook = XLSX.utils.book_new();
    for (const exportEntry of _entry) {
      /**The wait time is important, because on more data, like 50, it can be like more then 10mb, and it somehow seems that to fast the RAM is used and not cleared again, and therefore the app reboots**/
      await sleep(50);
      const grindWeight = exportEntry.BREW.grind_weight;
      const brewBeverageQuantity = exportEntry.BREW.brew_beverage_quantity;
      const avgFlow: number = this.getAvgFlow(exportEntry.FLOW);
      if (exportEntry.FLOW.hasOwnProperty('brewbyweight')) {
        const header_final_weight: Array<string> = [];
        header_final_weight.push('target_weight');
        header_final_weight.push('lag_time');
        header_final_weight.push('brew_time');
        header_final_weight.push('timestamp');
        header_final_weight.push('last_flow_value');
        header_final_weight.push('actual_scale_weight');
        header_final_weight.push('calc_lag_time');
        header_final_weight.push('calc_exceeds_weight');
        header_final_weight.push('avg_flow_lag_residual_time');
        header_final_weight.push('residual_lag_time');
        header_final_weight.push('average_flow_rate');
        header_final_weight.push('scaleType');
        header_final_weight.push('grindWeight');
        header_final_weight.push('brewBeverageQuantity');
        header_final_weight.push('avgFlow');
        header_final_weight.push('offsetWeight');
        header_final_weight.push('offsetWeightPercentage');

        const wsDatafinalWeightFlow: any[][] = [header_final_weight];
        for (const entry of exportEntry.FLOW.brewbyweight) {
          let percentageOffset =
            (Number(brewBeverageQuantity) * 100) / Number(entry.target_weight);
          if (percentageOffset >= 100) {
            percentageOffset = percentageOffset - 100;
          } else {
            percentageOffset = (percentageOffset - 100) * -1;
          }
          const wbEntry: Array<any> = [
            entry.target_weight,
            entry.lag_time,
            entry.brew_time,
            entry.timestamp,
            entry.last_flow_value,
            entry.actual_scale_weight,
            entry.calc_lag_time,
            entry.calc_exceeds_weight,
            entry.avg_flow_lag_residual_time,
            entry.residual_lag_time,
            entry.average_flow_rate,
            entry.scaleType,
            grindWeight,
            brewBeverageQuantity,
            avgFlow,
            Number(entry.target_weight) - Number(brewBeverageQuantity),
            Number(percentageOffset),
          ];
          wsDatafinalWeightFlow.push(wbEntry);
        }
        const wsFinalWeight: WorkSheet = XLSX.utils.aoa_to_sheet(
          wsDatafinalWeightFlow,
        );
        this.appendSheet(wb, wsFinalWeight, 'S-' + counter);
        counter = counter + 1;
      }
    }

    return wb;
  }
  /** Undefined without a recorded flow: an empty cell instead of a measured 0. */
  private getAvgFlow(_flow: BrewFlow): number | undefined {
    return _flow.waterFlow?.length > 0
      ? averageScaleFlow(_flow.waterFlow)
      : undefined;
  }

  /**
   * Stores the beans read from the file with one save: all of them, or none
   * and nothing of them is left in the storage. Resolves the stored beans.
   */
  private async storeImportedBeans<T extends Bean | GreenBean>(
    _storage: UIBeanStorage | UIGreenBeanStorage,
    _beans: Array<T>,
  ): Promise<Array<T>> {
    try {
      // Nothing to store is the wrong file, whatever the storage would say.
      if (_beans.length === 0) {
        return [];
      }
      return (await _storage.addMany(_beans)).added;
    } catch (ex) {
      this.uiLog.error(`Excel import - Beans not stored: ${ex?.message}`);
      return [];
    }
  }

  /**
   * Switches on the fields the stored beans have values for. Runs after the
   * beans are stored, so a failure here must not report the import as failed.
   */
  private async showFieldsOfImportedBeans(
    _beans: Array<Bean | GreenBean>,
  ): Promise<void> {
    try {
      if (
        _beans.some(
          (bean) =>
            'frozenDate' in bean && (bean.frozenDate || bean.unfrozenDate),
        ) &&
        this.settings.freeze_coffee_beans === false
      ) {
        this.settings.freeze_coffee_beans = true;
        await this.uiSettingsStorage.saveSettings(this.settings);
      }
      if (
        // A bean without variety data carries one empty entry.
        _beans.some((bean) =>
          bean.bean_information.some((info) => Object.keys(info).length > 0),
        ) &&
        this.settings.bean_manage_parameters.bean_information === false
      ) {
        this.settings.bean_manage_parameters.bean_information = true;
        await this.uiSettingsStorage.saveSettings(this.settings);
      }
    } catch (ex) {
      this.uiLog.error(`Excel import - Settings not saved: ${ex?.message}`);
    }
  }

  /**
   * Tells the user whether the beans read from the file were stored, with
   * the rows and cells that were not taken over. After `_storageReported`
   * the storage has told that they were not, and no second message is put
   * on top.
   */
  private async reportImport(
    _read: number,
    _stored: number,
    _successMessage: string,
    _storageReported: boolean,
    _issues: ExcelImportIssue[],
  ): Promise<void> {
    try {
      if (_read === 0) {
        await this.showImportMessage(
          'BEANS_IMPORTED_UNSUCCESSFULLY_WRONG_EXCELFILE',
          'IMPORT_UNSUCCESSFULLY',
          _issues,
        );
      } else if (_stored === 0) {
        if (!_storageReported) {
          await this.showImportMessage(
            'BEANS_IMPORTED_UNSUCCESSFULLY_NOT_SAVED',
            'IMPORT_UNSUCCESSFULLY',
            _issues,
          );
        }
      } else {
        await this.showImportMessage(
          _successMessage,
          'IMPORT_SUCCESSFULLY',
          _issues,
        );
      }
    } catch (ex) {
      this.uiLog.error(`Excel import - Message not shown: ${ex?.message}`);
    }
  }

  /** Shows the message, with a list of the issues when there are any. */
  private async showImportMessage(
    _message: string,
    _title: string,
    _issues: ExcelImportIssue[],
  ): Promise<void> {
    if (_issues.length === 0) {
      await this.uiAlert.showMessage(_message, _title, undefined, true);
      return;
    }
    await this.uiAlert.showMessageWithList(
      _message,
      _title,
      'EXCEL_IMPORT_NOT_TAKEN_OVER',
      _issues.map(
        (issue): string =>
          this.translate.instant(
            issue.field === 'Name'
              ? 'EXCEL_IMPORT_ROW_WITHOUT_NAME'
              : 'EXCEL_IMPORT_FIELD_NOT_READ',
            issue,
          ) as string,
      ),
    );
  }

  /**
   * The value of a cell as a date, '' when it is empty. A value that is no
   * date leaves the field empty and is noted in `_issues` and logged.
   */
  private readDate(
    _entry: unknown,
    _field: string,
    _issues: ExcelImportIssue[],
  ): string {
    const date = readExcelDate((_entry as Record<string, unknown>)[_field]);
    if (date === null) {
      this.noteIssue(_entry, _field, _issues);
      return '';
    }
    return date;
  }

  /**
   * The value of a yes/no cell, no when it is empty. A value that is neither
   * counts as no and is noted in `_issues` and logged.
   */
  private readYesNo(
    _entry: unknown,
    _field: string,
    _issues: ExcelImportIssue[],
  ): boolean {
    const value = storedYesNo((_entry as Record<string, unknown>)[_field]);
    if (value === undefined) {
      this.noteIssue(_entry, _field, _issues);
    }
    return value ?? false;
  }

  /** Notes a cell that was not read, without its value: it can be anything. */
  private noteIssue(
    _entry: unknown,
    _field: string,
    _issues: ExcelImportIssue[],
  ): void {
    // SheetJS gives each row its index in the sheet, counted from 0.
    const row = (_entry as { __rowNum__?: number }).__rowNum__ + 1;
    _issues.push({ row, field: _field });
    this.uiLog.warn(`Excel import - row ${row}, ${_field}: not read`);
  }

  /** Resolves the cells that were not read. */
  public async importGreenBeansByExcel(
    _arrayBuffer,
  ): Promise<ExcelImportIssue[]> {
    const issues: ExcelImportIssue[] = [];
    try {
      await this.uiAlert.showLoadingSpinner('WAIT.EXCEL_IMPORT');
      await loadXlsx();
      /* data is an ArrayBuffer */
      const wb = XLSX.read(_arrayBuffer);
      const data = XLSX.utils.sheet_to_json(wb.Sheets['Green Beans']);

      const toAddBeans: Array<GreenBean> = [];
      for (const entry of data) {
        /**
         * 1. Bean certification: 14
         * 1. Country: 5
         * 1. Elevation: 9
         * 1. Farm: 7
         * 1. Farmer: 8
         * 1. Harvested: 12
         * 1. Percentage: 13
         * 1. Processing: 11
         * 1. Region: 6
         * 1. Variety: 10
         * 1. Fob Price
         * 1. Purchasing Price
         * Archived: false -
         * Cost: 13 -
         * Cupping points: 92 -
         * Decaffeinated: false -
         * EAN / Articlenumber: 2 -
         * Flavour profile: "Red, whine, apple" -
         * Name: 123 -
         * Notes: 3
         * Rating: 4
         * Website: 1 -
         * Weight: 250 -
         * Buy Date
         */

        const bean: GreenBean = new GreenBean();

        // A name of blanks would be an entry the lists show without a name.
        const name = String(entry['Name'] ?? '').trim();
        if (name) {
          bean.name = name;
        } else {
          this.noteIssue(entry, 'Name', issues);
          continue;
        }

        const weightEntry = entry['Weight'];
        if (weightEntry && Number(weightEntry) > 0) {
          bean.weight = Number(weightEntry);
        }

        bean.date = this.readDate(entry, 'Buy Date', issues);

        const websiteEntry = entry['Website'];
        if (websiteEntry) {
          bean.url = websiteEntry.toString();
        }

        const flavourProfileEntry = entry['Flavour profile'];
        if (flavourProfileEntry) {
          bean.aromatics = flavourProfileEntry.toString();
        }

        const notesEntry = entry['Notes'];
        if (notesEntry) {
          bean.note = notesEntry.toString();
        }

        const eanArticleNumberEntry = entry['EAN / Articlenumber'];
        if (eanArticleNumberEntry) {
          bean.ean_article_number = eanArticleNumberEntry.toString();
        }

        bean.decaffeinated = this.readYesNo(entry, 'Decaffeinated', issues);

        const cuppingPointsEntry = entry['Cupping points'];
        if (cuppingPointsEntry) {
          bean.cupping_points = cuppingPointsEntry.toString();
        }

        const costEntry = entry['Cost'];
        if (costEntry) {
          bean.cost = Number(costEntry);
        }

        bean.finished = this.readYesNo(entry, 'Archived', issues);

        for (let i = 1; i < 5; i++) {
          const beanInformation: IBeanInformation = {} as IBeanInformation;
          let hasOneBeanInformation: boolean = false;
          const informationCertificationEntry =
            entry[i + '. Bean certification'];
          if (informationCertificationEntry) {
            beanInformation.certification =
              informationCertificationEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationCountryEntry = entry[i + '. Country'];
          if (informationCountryEntry) {
            beanInformation.country = informationCountryEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationElevationEntry = entry[i + '. Elevation'];
          if (informationElevationEntry) {
            beanInformation.elevation = informationElevationEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationFarmEntry = entry[i + '. Farm'];
          if (informationFarmEntry) {
            beanInformation.farm = informationFarmEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationFarmerEntry = entry[i + '. Farmer'];
          if (informationFarmerEntry) {
            beanInformation.farmer = informationFarmerEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationHarvestedEntry = entry[i + '. Harvested'];
          if (informationHarvestedEntry) {
            beanInformation.harvest_time = informationHarvestedEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationPercentageEntry = entry[i + '. Percentage'];
          if (
            informationPercentageEntry &&
            Number(informationPercentageEntry) > 0
          ) {
            beanInformation.percentage = Number(informationPercentageEntry);
            hasOneBeanInformation = true;
          }

          const informationProcessingEntry = entry[i + '. Processing'];
          if (informationProcessingEntry) {
            beanInformation.processing = informationProcessingEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationRegionEntry = entry[i + '. Region'];
          if (informationRegionEntry) {
            beanInformation.region = informationRegionEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationVarietyEntry = entry[i + '. Variety'];
          if (informationVarietyEntry) {
            beanInformation.variety = informationVarietyEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationFobPriceEntry = entry[i + '. Fob Price'];
          if (
            informationFobPriceEntry &&
            Number(informationFobPriceEntry) > 0
          ) {
            beanInformation.fob_price = Number(informationFobPriceEntry);
            hasOneBeanInformation = true;
          }

          const informationPurchasingPriceEntry =
            entry[i + '. Purchasing Price'];
          if (
            informationPurchasingPriceEntry &&
            Number(informationPurchasingPriceEntry) > 0
          ) {
            beanInformation.purchasing_price = Number(
              informationPurchasingPriceEntry,
            );
            hasOneBeanInformation = true;
          }

          if (hasOneBeanInformation) {
            bean.bean_information.push(beanInformation);
          }
        }

        if (bean.bean_information.length <= 0) {
          /** Add atleast one empty bean information**/
          const emptyBeanInformation: IBeanInformation = {} as IBeanInformation;
          bean.bean_information.push(emptyBeanInformation);
        }
        toAddBeans.push(bean);
      }

      const shown = StorageClass.getMessagesShown();
      const addedBeans: Array<GreenBean> = await this.storeImportedBeans(
        this.uiGreenBeanStorage,
        toAddBeans,
      );
      const storageReported = StorageClass.getMessagesShown() !== shown;
      await this.showFieldsOfImportedBeans(addedBeans);
      await this.uiAlert.hideLoadingSpinner();
      await this.reportImport(
        toAddBeans.length,
        addedBeans.length,
        'GREEN_BEANS_IMPORTED_SUCCESSFULLY_DESCRIPTION',
        storageReported,
        issues,
      );
    } catch (ex) {
      this.uiLog.error(`Excel import - Failed: ${ex?.message}`);
      await this.uiAlert.hideLoadingSpinner();
      void this.uiAlert.showMessage(
        'ERROR_OCCURED',
        'IMPORT_UNSUCCESSFULLY',
        undefined,
        true,
      );
    }
    return issues;
  }

  /** Resolves the cells that were not read. */
  public async importBeansByExcel(_arrayBuffer): Promise<ExcelImportIssue[]> {
    const issues: ExcelImportIssue[] = [];
    try {
      await this.uiAlert.showLoadingSpinner('WAIT.EXCEL_IMPORT');
      await loadXlsx();
      /* data is an ArrayBuffer */
      const wb = XLSX.read(_arrayBuffer);
      const data = XLSX.utils.sheet_to_json(wb.Sheets['Beans']);

      const toAddBeans: Array<Bean> = [];
      for (const entry of data) {
        /**
         * 1. Bean certification: 14
         * 1. Country: 5
         * 1. Elevation: 9
         * 1. Farm: 7
         * 1. Farmer: 8
         * 1. Harvested: 12
         * 1. Percentage: 13
         * 1. Processing: 11
         * 1. Region: 6
         * 1. Variety: 10
         * 1. Fob Price
         * 1. Purchasing Price
         * Archived: false -
         * Blend: "UNKNOWN" -
         * Cost: 13 -
         * Cupping points: 92 -
         * Decaffeinated: false -
         * Degree of Roast: "UNKNOWN" -
         * EAN / Articlenumber: 2 -
         * Flavour profile: "Red, whine, apple" -
         * Name: 123 -
         * Notes: 3
         * Rating: 4
         * Roast date: 44593
         * Roast type: "FILTER" -
         * Roaster: 123 -
         * Website: 1 -
         * Weight: 250 -
         * Frozen Date
         * Unfrozen Date
         * Freezing Storage Type
         * Frozen Note
         */

        const bean: Bean = new Bean();

        // A name of blanks would be an entry the lists show without a name.
        const name = String(entry['Name'] ?? '').trim();
        if (name) {
          bean.name = name;
        } else {
          this.noteIssue(entry, 'Name', issues);
          continue;
        }

        const weightEntry = entry['Weight'];
        if (weightEntry && Number(weightEntry) > 0) {
          bean.weight = Number(weightEntry);
        }

        bean.roastingDate = this.readDate(entry, 'Roast date', issues);

        const websiteEntry = entry['Website'];
        if (websiteEntry) {
          bean.url = websiteEntry.toString();
        }

        const rating = entry['Rating'];
        if (rating && Number(rating) > 0) {
          bean.rating = Number(rating);
        }

        const roasterEntry = entry['Roaster'];
        if (roasterEntry) {
          bean.roaster = roasterEntry.toString();
        }

        const roastTypeEntry = entry['Roast type'];
        if (roastTypeEntry) {
          bean.bean_roasting_type = roastTypeEntry;
        }

        const flavourProfileEntry = entry['Flavour profile'];
        if (flavourProfileEntry) {
          bean.aromatics = flavourProfileEntry.toString();
        }

        const notesEntry = entry['Notes'];
        if (notesEntry) {
          bean.note = notesEntry.toString();
        }

        const eanArticleNumberEntry = entry['EAN / Articlenumber'];
        if (eanArticleNumberEntry) {
          bean.ean_article_number = eanArticleNumberEntry.toString();
        }

        const degreeOfRoastEntry = entry['Degree of Roast'];
        if (degreeOfRoastEntry) {
          bean.roast = degreeOfRoastEntry;
          if (degreeOfRoastEntry === 'CUSTOM_ROAST') {
            const customDegreeOfRoast = entry['Custom degree of Roast'];
            if (customDegreeOfRoast) {
              bean.roast_custom = customDegreeOfRoast;
            }
          }
        }

        bean.decaffeinated = this.readYesNo(entry, 'Decaffeinated', issues);

        const cuppingPointsEntry = entry['Cupping points'];
        if (cuppingPointsEntry) {
          bean.cupping_points = cuppingPointsEntry.toString();
        }

        const costEntry = entry['Cost'];
        if (costEntry) {
          bean.cost = Number(costEntry);
        }

        const beanMix = readBeanMix(entry['Blend']);
        if (beanMix === null) {
          this.noteIssue(entry, 'Blend', issues);
        } else if (beanMix) {
          bean.beanMix = beanMix;
        }

        bean.finished = this.readYesNo(entry, 'Archived', issues);

        for (let i = 1; i < 5; i++) {
          const beanInformation: IBeanInformation = {} as IBeanInformation;
          let hasOneBeanInformation: boolean = false;
          //We support a max out of 4 entries.
          const informationCertificationEntry =
            entry[i + '. Bean certification'];
          if (informationCertificationEntry) {
            beanInformation.certification =
              informationCertificationEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationCountryEntry = entry[i + '. Country'];
          if (informationCountryEntry) {
            beanInformation.country = informationCountryEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationElevationEntry = entry[i + '. Elevation'];
          if (informationElevationEntry) {
            beanInformation.elevation = informationElevationEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationFarmEntry = entry[i + '. Farm'];
          if (informationFarmEntry) {
            beanInformation.farm = informationFarmEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationFarmerEntry = entry[i + '. Farmer'];
          if (informationFarmerEntry) {
            beanInformation.farmer = informationFarmerEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationHarvestedEntry = entry[i + '. Harvested'];
          if (informationHarvestedEntry) {
            beanInformation.harvest_time = informationHarvestedEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationPercentageEntry = entry[i + '. Percentage'];
          if (
            informationPercentageEntry &&
            Number(informationPercentageEntry) > 0
          ) {
            beanInformation.percentage = Number(informationPercentageEntry);
            hasOneBeanInformation = true;
          }

          const informationProcessingEntry = entry[i + '. Processing'];
          if (informationProcessingEntry) {
            beanInformation.processing = informationProcessingEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationRegionEntry = entry[i + '. Region'];
          if (informationRegionEntry) {
            beanInformation.region = informationRegionEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationVarietyEntry = entry[i + '. Variety'];
          if (informationVarietyEntry) {
            beanInformation.variety = informationVarietyEntry.toString();
            hasOneBeanInformation = true;
          }

          const informationFobPriceEntry = entry[i + '. Fob Price'];
          if (
            informationFobPriceEntry &&
            Number(informationFobPriceEntry) > 0
          ) {
            beanInformation.fob_price = Number(informationFobPriceEntry);
            hasOneBeanInformation = true;
          }

          const informationPurchasingPriceEntry =
            entry[i + '. Purchasing Price'];
          if (
            informationPurchasingPriceEntry &&
            Number(informationPurchasingPriceEntry) > 0
          ) {
            beanInformation.purchasing_price = Number(
              informationPurchasingPriceEntry,
            );
            hasOneBeanInformation = true;
          }
          if (hasOneBeanInformation) {
            bean.bean_information.push(beanInformation);
          }
        }
        if (bean.bean_information.length <= 0) {
          /** Add atleast one empty bean information**/
          const emptyBeanInformation: IBeanInformation = {} as IBeanInformation;
          bean.bean_information.push(emptyBeanInformation);
        }

        const freezingStorageTypeEntry = entry['Freezing Storage Type'];
        if (freezingStorageTypeEntry) {
          bean.frozenStorageType = freezingStorageTypeEntry;
        }

        const frozenNoteEntry = entry['Frozen Note'];
        if (frozenNoteEntry) {
          bean.frozenNote = frozenNoteEntry;
        }

        bean.frozenDate = this.readDate(entry, 'Frozen Date', issues);
        if (bean.frozenDate) {
          bean.frozenId = this.uiBeanHelper.generateFrozenId();
        }
        bean.unfrozenDate = this.readDate(entry, 'Unfrozen Date', issues);
        toAddBeans.push(bean);
      }

      const shown = StorageClass.getMessagesShown();
      const addedBeans: Array<Bean> = await this.storeImportedBeans(
        this.uiBeanStorage,
        toAddBeans,
      );
      const storageReported = StorageClass.getMessagesShown() !== shown;
      await this.showFieldsOfImportedBeans(addedBeans);
      await this.uiAlert.hideLoadingSpinner();
      await this.reportImport(
        toAddBeans.length,
        addedBeans.length,
        'BEANS_IMPORTED_SUCCESSFULLY_DESCRIPTION',
        storageReported,
        issues,
      );
      if (addedBeans.length > 0) {
        this.uiBeanHelper.showBeans(addedBeans);
      }
    } catch (ex) {
      this.uiLog.error(`Excel import - Failed: ${ex?.message}`);
      await this.uiAlert.hideLoadingSpinner();
      void this.uiAlert.showMessage(
        'ERROR_OCCURED',
        'IMPORT_UNSUCCESSFULLY',
        undefined,
        true,
      );
    }
    return issues;
  }

  /* Export button */
  public async export() {
    const dateTimeStr: string = this.uiHelper.formateDate(
      new Date().getTime() / 1000,
      'DD_MM_YYYY_HH_mm_ss',
    );
    await this.exportWorkbook(
      'Beanconqueror_export_' + dateTimeStr + '.xlsx',
      () => this.write(),
    );
  }
}
