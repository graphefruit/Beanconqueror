import moment from 'moment';
import { Subscription } from 'rxjs';

import { BREW_GRAPH_TYPE } from '../../enums/brews/brewGraphType';
import {
  BREW_QUANTITY_TYPES_ENUM,
  brewQuantityTypeName,
} from '../../enums/brews/brewQuantityTypes';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IBean } from '../../interfaces/bean/iBean';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IBrewBeanPart } from '../../interfaces/brew/iBrewBeanPart';
import { IBrewCoordinates } from '../../interfaces/brew/iBrewCoordinates';
import { ICustomInformationBrew } from '../../interfaces/brew/ICustomInformationBrew';
import { IPreparationDeviceBrew } from '../../interfaces/brew/iPreparationDeviceBrew';
import { IReferenceGraph } from '../../interfaces/brew/iReferenceGraph';
import { ICupping } from '../../interfaces/cupping/iCupping';
import { IFlavor } from '../../interfaces/flavor/iFlavor';
import { IMill } from '../../interfaces/mill/iMill';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IVessel } from '../../interfaces/vessel/iVessel';
import { IWater } from '../../interfaces/water/iWater';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIMillStorage } from '../../services/uiMillStorage';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIVesselStorage } from '../../services/uiVesselStorage';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import {
  beanPartsOfBrew,
  beansArchiveMark,
  beanUuidsOfBrew,
  hasBeanParts,
} from '../../stores/brews/brew-bean-rules';
import { numberText } from '../../stores/core/number-text';
import { textField } from '../../stores/core/stored-entry-fields';
import { Bean } from '../bean/bean';
import { Mill } from '../mill/mill';
import { Config } from '../objectConfig/objectConfig';
import { Preparation } from '../preparation/preparation';
import { PreparationTool } from '../preparation/preparationTool';
import type { StorageClass } from '../storageClass';
import { Vessel } from '../vessel/vessel';
import { Water } from '../water/water';
import { CustomInformationBrew } from './customInformationBrew';
import { PreparationDeviceBrew } from './preparationDeviceBrew';
import { ReferenceGraph } from './referenceGraph';

type BrewRelatedCache =
  'preparations' | 'mills' | 'beans' | 'waters' | 'vessels';

/**
 * The bean, mill, preparation, water and vessel objects of the brews, one per uuid
 * and shared by all brews that use it.
 */
export class BrewInstanceHelper {
  constructor() {}

  public static preparations: any = {};
  public static mills: any = {};
  public static beans: any = {};
  public static waters: any = {};
  public static vessels: Record<string, Vessel | undefined> = {};

  public static setEntryAmountBackToZero() {
    this.preparations = {};
    this.mills = {};
    this.beans = {};
    this.waters = {};
    this.vessels = {};
  }

  /**
   * Drops the cached objects a change of their storage concerns: the entry
   * an event names, or the whole collection for events without one (delete,
   * read again).
   */
  public static forgetOnChange(
    _storages: Record<BrewRelatedCache, StorageClass>,
  ): Subscription[] {
    return Object.entries(_storages).map(([_cache, _storage]) =>
      _storage.attachOnEvent().subscribe((_event) => {
        if (_event?.uuid === undefined) {
          this[_cache] = {};
        } else {
          delete this[_cache][_event.uuid];
        }
      }),
    );
  }
}
export class Brew implements IBrew {
  public grind_size: string;
  public grind_weight: number;
  // UUID
  public method_of_preparation: string;
  // UUID
  public mill: string;
  // Only set when stored, so brews of grinders without burrs keep none.
  declare public mill_burr?: string;
  public mill_speed: number;
  public mill_timer: number;
  public mill_timer_milliseconds: number;
  public pressure_profile: string;
  // UUID
  public bean: string;
  public brew_temperature: number;
  public brew_temperature_time: number;

  public brew_temperature_time_milliseconds: number;

  public brew_time: number;
  public brew_time_milliseconds: number;
  public brew_quantity: number;
  public brew_quantity_type: BREW_QUANTITY_TYPES_ENUM;
  public note: string;
  public rating: number;
  public coffee_type: string;
  public coffee_concentration: string;
  public coffee_first_drip_time: number;
  public coffee_first_drip_time_milliseconds: number;
  public coffee_blooming_time: number;
  public coffee_blooming_time_milliseconds: number;
  public attachments: Array<string>;
  public tds: number;
  // UUID
  public water: string;
  public bean_weight_in: number;
  public bean_parts?: IBrewBeanPart[];

  // UUID
  public vessel: string;

  public coordinates: IBrewCoordinates;

  public brew_beverage_quantity: number;

  public brew_beverage_quantity_type: BREW_QUANTITY_TYPES_ENUM;
  public config: Config;

  public cupping: ICupping;

  public cupped_flavor: IFlavor;

  public method_of_preparation_tools: Array<string>;

  public favourite: boolean;

  public best_brew: boolean;

  // Inherits the saved json path
  public flow_profile: string;

  // Inherits the referenced saved json path
  public reference_flow_profile: IReferenceGraph;

  public preparationDeviceBrew: IPreparationDeviceBrew;
  public customInformation: ICustomInformationBrew;
  constructor() {
    this.grind_size = '';
    this.grind_weight = 0;
    this.method_of_preparation = '';
    this.mill = '';
    this.mill_speed = 0;
    this.mill_timer = 0;
    this.pressure_profile = '';
    this.bean = '';
    this.brew_temperature_time = 0;
    this.brew_temperature = 0;
    this.brew_time = 0;
    this.brew_quantity = 0;
    this.brew_quantity_type = 'GR' as BREW_QUANTITY_TYPES_ENUM;
    this.note = '';
    this.rating = 0;
    this.coffee_type = '';
    this.coffee_concentration = '';
    this.coffee_first_drip_time = 0;
    this.coffee_blooming_time = 0;
    this.attachments = [];
    this.config = new Config();
    this.tds = 0;
    this.brew_beverage_quantity = 0;
    this.brew_beverage_quantity_type = 'GR' as BREW_QUANTITY_TYPES_ENUM;

    this.mill_timer_milliseconds = 0;
    this.brew_time_milliseconds = 0;
    this.brew_temperature_time_milliseconds = 0;
    this.coffee_first_drip_time_milliseconds = 0;
    this.coffee_blooming_time_milliseconds = 0;
    this.coordinates = {
      accuracy: null,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      latitude: null,
      longitude: null,
      speed: null,
    } as IBrewCoordinates;

    this.cupping = {
      body: 0,
      brightness: 0,
      clean_cup: 0,
      complexity: 0,
      cuppers_correction: 0,
      dry_fragrance: 0,
      finish: 0,
      flavor: 0,
      sweetness: 0,
      uniformity: 0,
      wet_aroma: 0,
      notes: '',
    };

    this.cupped_flavor = {
      predefined_flavors: {},
      custom_flavors: [],
    } as IFlavor;

    this.method_of_preparation_tools = [];
    this.bean_weight_in = 0;
    this.favourite = false;
    this.best_brew = false;
    this.water = '';
    this.vessel = '';

    this.flow_profile = '';
    this.reference_flow_profile = new ReferenceGraph();

    this.preparationDeviceBrew = new PreparationDeviceBrew();
    this.customInformation = new CustomInformationBrew();
  }

  public initializeByObject(brewObj: IBrew): void {
    Object.assign(this, brewObj);
    // Older versions stored the grind size also as a number.
    this.grind_size = textField(
      (brewObj ?? {}) as unknown as Record<string, unknown>,
      'grind_size',
    );
    // Its own parts, so that changing them in a form leaves the stored brew.
    if (Array.isArray(brewObj?.bean_parts)) {
      this.bean_parts = brewObj.bean_parts.map((_part) =>
        _part !== null && typeof _part === 'object' ? { ..._part } : _part,
      );
    }

    if (this.cupping === undefined) {
      this.cupping = {
        body: 0,
        brightness: 0,
        clean_cup: 0,
        complexity: 0,
        cuppers_correction: 0,
        dry_fragrance: 0,
        finish: 0,
        flavor: 0,
        sweetness: 0,
        uniformity: 0,
        wet_aroma: 0,
        notes: '',
      };
    }
    if (this.cupped_flavor === undefined) {
      this.cupped_flavor = {
        predefined_flavors: {},
        custom_flavors: [],
      } as IFlavor;
    }
  }

  public hasCustomFlavors(): boolean {
    return this.cupped_flavor.custom_flavors.length > 0;
  }
  public hasPredefinedFlavors(): boolean {
    return Object.keys(this.cupped_flavor.predefined_flavors).length > 0;
  }

  public getBrewQuantityTypeName(): string {
    return brewQuantityTypeName(this.brew_quantity_type);
  }
  public getBrewBeverageQuantityTypeName(): string {
    return brewQuantityTypeName(this.brew_beverage_quantity_type);
  }

  public getBean(): Bean {
    return this.beanOf(this.bean);
  }

  /**
   * The beans of the brew in their order: the bean, or each of several that
   * is still there.
   */
  public getBeans(): Bean[] {
    const uuids = hasBeanParts(this) ? beanUuidsOfBrew(this) : [];
    return uuids.length > 0
      ? uuids.map((_uuid) => this.beanOf(_uuid))
      : [this.getBean()];
  }

  /** The bean of `uuid` while it is stored; undefined when it is gone. */
  public storedBean(uuid: string): Bean | undefined {
    const bean = uuid === '' ? undefined : this.beanOf(uuid);
    return bean?.config.uuid === uuid ? bean : undefined;
  }

  private beanOf(uuid: string): Bean {
    if (
      BrewInstanceHelper.beans[uuid] === undefined ||
      BrewInstanceHelper.beans[uuid].config.uuid !== uuid
    ) {
      const iBean: IBean = this.getBeanStorageInstance().getByUUID(
        uuid,
      ) as IBean;
      const bean: Bean = new Bean();
      // The bean can be gone, as after an import of data that was damaged:
      // the brew is still shown then, like one whose mill is gone.
      if (iBean) {
        bean.initializeByObject(iBean);
      }
      BrewInstanceHelper.beans[uuid] = bean;
    }
    return BrewInstanceHelper.beans[uuid];
  }

  /**We do this, else we get called all day and have performance downtimes **/

  public getPreparation(): Preparation {
    const uniqueCachingID = this.method_of_preparation;
    if (
      BrewInstanceHelper.preparations[uniqueCachingID] === undefined ||
      BrewInstanceHelper.preparations[uniqueCachingID].config.uuid !==
        this.method_of_preparation
    ) {
      const iPreparation: IPreparation =
        this.getPreparationStorageInstance().getByUUID(
          this.method_of_preparation,
        ) as IPreparation;
      const preparation: Preparation = new Preparation();
      if (iPreparation) {
        preparation.initializeByObject(iPreparation);
      }

      BrewInstanceHelper.preparations[uniqueCachingID] = preparation;
    }

    return BrewInstanceHelper.preparations[uniqueCachingID];
  }

  public getMill(): Mill {
    const uniqueCachingID = this.mill;
    if (
      BrewInstanceHelper.mills[uniqueCachingID] === undefined ||
      BrewInstanceHelper.mills[uniqueCachingID].config.uuid !== this.mill
    ) {
      const iMill: IMill = this.getMillStorageInstance().getByUUID(
        this.mill,
      ) as IMill;
      const mill: Mill = new Mill();
      mill.initializeByObject(iMill);
      BrewInstanceHelper.mills[uniqueCachingID] = mill;
    }
    return BrewInstanceHelper.mills[uniqueCachingID];
  }

  /** The vessel of the brew; undefined without one or when it is gone. */
  public getVessel(): Vessel | undefined {
    const uuid = this.vessel;
    if (!uuid) {
      return undefined;
    }
    if (!Object.hasOwn(BrewInstanceHelper.vessels, uuid)) {
      const stored = UIVesselStorage.getInstance()?.getByUUID(uuid) as
        IVessel | undefined;
      let vessel: Vessel | undefined;
      if (stored) {
        vessel = new Vessel();
        vessel.initializeByObject(stored);
      }
      BrewInstanceHelper.vessels[uuid] = vessel;
    }
    return BrewInstanceHelper.vessels[uuid];
  }

  public getWater(): Water {
    const uniqueCachingID = this.water;
    if (
      BrewInstanceHelper.waters[uniqueCachingID] === undefined ||
      BrewInstanceHelper.waters[uniqueCachingID].config.uuid !== this.water
    ) {
      const iWater: IWater = this.getWaterStorageInstance().getByUUID(
        this.water,
      ) as IWater;
      const water: Water = new Water();
      water.initializeByObject(iWater);
      BrewInstanceHelper.waters[uniqueCachingID] = water;
    }

    return BrewInstanceHelper.waters[uniqueCachingID];
  }

  /**
   * Get the calculated bean age for this brew
   * If no age could be calculated it returns -1
   */
  public getCalculatedBeanAge(): number {
    const bean: Bean = this.getBean();
    if (bean) {
      if (bean.roastingDate) {
        const roastingDate = moment(bean.roastingDate).startOf('day');
        const brewTime = moment.unix(this.config.unix_timestamp).startOf('day');

        let hasFrozenDate: boolean = false;
        if (bean.frozenDate) {
          hasFrozenDate = true;
        }
        let hasUnFrozenDate: boolean = false;
        if (bean.unfrozenDate) {
          hasUnFrozenDate = true;
        }

        if (hasFrozenDate === false) {
          // Normal calculcation as always
          return brewTime.diff(roastingDate, 'days');
        } else {
          // Something has been frozen, now its going down to the deep :)
          let normalDaysToAdd: number = 0;
          const frozenDate = moment(bean.frozenDate).startOf('day');

          const frozenDateDiff: number = frozenDate.diff(roastingDate, 'days');
          // We add now the time between roasting and the first freezing.
          normalDaysToAdd = normalDaysToAdd + frozenDateDiff;

          if (hasUnFrozenDate) {
            /**
             * We did unfreeze the bean and maybe it was still there one day or more.
             * We calculate now the unfreeze - freeze date and take into account that 90 days of freezing is one real day time.
             */
            const unfrozenDate = moment(bean.unfrozenDate).startOf('day');
            const freezingPeriodTime = unfrozenDate.diff(frozenDate, 'days');
            const priorToNormalDays = Math.floor(freezingPeriodTime / 90);
            normalDaysToAdd = normalDaysToAdd + priorToNormalDays;

            /**
             * After we've calculcated the time in between we check how much time has been gone after unfreezing
             */
            const diffOfBrewTime = brewTime.diff(unfrozenDate, 'days');
            normalDaysToAdd = normalDaysToAdd + diffOfBrewTime;
          } else {
            /** We didn't unfreeze the bean, and the bean was directly used.
             * So the beans where actually taken directly in frozen state.
             */
            const diffOfBrewTime = brewTime.diff(frozenDate, 'days');
            const priorToNormalDays = Math.floor(diffOfBrewTime / 90);
            normalDaysToAdd = normalDaysToAdd + priorToNormalDays;
          }
          return normalDaysToAdd;
        }
      }
    }

    return -1;
  }

  public getExtractionYield(): string {
    const grindWeight: number = this.grind_weight;
    const brewQuantity: number = this.brew_quantity;
    const brewBeverageQuantity: number = this.brew_beverage_quantity;
    const tds: number = this.tds;

    if (
      this.getPreparation().style_type ===
        PREPARATION_STYLE_TYPE.FULL_IMMERSION &&
      brewQuantity > 0
    ) {
      // #262
      // ey=(tds*total water)/dose
      return this.toFixedIfNecessary(
        (brewQuantity * tds) / grindWeight,
        2,
      ).toString();
    }

    return this.toFixedIfNecessary(
      (brewBeverageQuantity * tds) / grindWeight,
      2,
    ).toString();
  }

  private toFixedIfNecessary(value, dp) {
    const parsedFloat = parseFloat(value);
    if (isNaN(parsedFloat)) {
      return 0;
    }
    return +parsedFloat.toFixed(dp);
  }

  /** "1 / 16.67" in `language`, the app language where it is shown. */
  public getBrewRatio(language = 'en'): string {
    const grindWeight: number = this.grind_weight;
    let brewQuantity: number;

    if (this.getPreparation().style_type !== PREPARATION_STYLE_TYPE.ESPRESSO) {
      brewQuantity = this.brew_quantity;
    } else {
      brewQuantity = this.brew_beverage_quantity;
    }
    let ratio: string = '1 / ';

    if (brewQuantity > 0 && grindWeight > 0) {
      ratio += numberText(brewQuantity / grindWeight, language, {
        min: 2,
        max: 2,
        grouping: false,
      });
    } else {
      ratio += '?';
    }

    return ratio;
  }

  /** "60 g/l" in `language`, the app language where it is shown. */
  public getGramsPerLiter(language = 'en') {
    const grindWeight: number = this.grind_weight;
    let brewQuantity: number;

    if (this.getPreparation().style_type !== PREPARATION_STYLE_TYPE.ESPRESSO) {
      brewQuantity = this.brew_quantity;
    } else {
      brewQuantity = this.brew_beverage_quantity;
    }

    let ratio: string;

    if (brewQuantity > 0 && grindWeight > 0) {
      ratio =
        numberText((grindWeight * 1000) / brewQuantity, language, {
          max: 2,
          grouping: false,
        }) + ' g/l';
    } else {
      ratio = '? g/l';
    }

    return ratio;
  }

  public getPreparationToolName(_uuid: string): string {
    const tool: PreparationTool = this.getPreparation().tools.find(
      (e) => e.config.uuid === _uuid,
    );
    if (tool) {
      return tool.name;
    }
    return '';
  }

  public formateDate(_format?: string): string {
    const settingsDateFormat: string =
      this.getSettingsStorageInstance().getSettings().date_format;
    let format: string = settingsDateFormat + ', HH:mm:ss';
    if (_format) {
      format = _format;
    }

    return moment.unix(this.config.unix_timestamp).format(format);
  }

  public getMillisecondsFormat() {
    const millisecondsDigits: number =
      this.getSettingsStorageInstance().getSettings()
        .brew_milliseconds_leading_digits;
    if (millisecondsDigits === 3) {
      return '.SSS';
    } else if (millisecondsDigits === 2) {
      return '.SS';
    }
    return '.S';
  }

  public getFormattedTotalCoffeeBrewTime(): string {
    const secs = this.brew_time;

    const millisecondsEnabled: boolean =
      this.getSettingsStorageInstance().getSettings().brew_milliseconds;
    let formatted: string;
    if (millisecondsEnabled) {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.brew_time_milliseconds)
        .format('mm:ss' + this.getMillisecondsFormat());
    } else {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.brew_time_milliseconds)
        .format('mm:ss');
    }

    if (moment.utc(secs * 1000).hours() > 0) {
      if (millisecondsEnabled) {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.brew_time_milliseconds)
          .format('HH:mm:ss' + this.getMillisecondsFormat());
      } else {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.brew_time_milliseconds)
          .format('HH:mm:ss');
      }
    }
    return formatted;
  }

  public getFormattedTotalMillTimerTime(): string {
    const secs = this.mill_timer;

    const millisecondsEnabled: boolean =
      this.getSettingsStorageInstance().getSettings().brew_milliseconds;
    let formatted: string;
    if (millisecondsEnabled) {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.mill_timer_milliseconds)
        .format('mm:ss' + this.getMillisecondsFormat());
    } else {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.mill_timer_milliseconds)
        .format('mm:ss');
    }

    if (moment.utc(secs * 1000).hours() > 0) {
      if (millisecondsEnabled) {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.mill_timer_milliseconds)
          .format('HH:mm:ss' + this.getMillisecondsFormat());
      } else {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.mill_timer_milliseconds)
          .format('HH:mm:ss');
      }
    }
    return formatted;
  }
  public getFormattedTotalCoffeeTemperatureTime(): string {
    const secs = this.brew_temperature_time;

    const millisecondsEnabled: boolean =
      this.getSettingsStorageInstance().getSettings().brew_milliseconds;
    let formatted: string;
    if (millisecondsEnabled) {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.brew_temperature_time_milliseconds)
        .format('mm:ss' + this.getMillisecondsFormat());
    } else {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.brew_temperature_time_milliseconds)
        .format('mm:ss');
    }

    if (moment.utc(secs * 1000).hours() > 0) {
      if (millisecondsEnabled) {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.brew_temperature_time_milliseconds)
          .format('HH:mm:ss' + this.getMillisecondsFormat());
      } else {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.brew_temperature_time_milliseconds)
          .format('HH:mm:ss');
      }
    }
    return formatted;
  }
  public getFormattedTotalCoffeeBloomingTime(): string {
    const secs = this.coffee_blooming_time;

    const millisecondsEnabled: boolean =
      this.getSettingsStorageInstance().getSettings().brew_milliseconds;
    let formatted: string;
    if (millisecondsEnabled) {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.coffee_blooming_time_milliseconds)
        .format('mm:ss' + this.getMillisecondsFormat());
    } else {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.coffee_blooming_time_milliseconds)
        .format('mm:ss');
    }

    if (moment.utc(secs * 1000).hours() > 0) {
      if (millisecondsEnabled) {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.coffee_blooming_time_milliseconds)
          .format('HH:mm:ss' + this.getMillisecondsFormat());
      } else {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.coffee_blooming_time_milliseconds)
          .format('HH:mm:ss');
      }
    }
    return formatted;
  }

  public getFormattedTotalCoffeeFirstDripTime(): string {
    const secs = this.coffee_first_drip_time;

    const millisecondsEnabled: boolean =
      this.getSettingsStorageInstance().getSettings().brew_milliseconds;
    let formatted: string;
    if (millisecondsEnabled) {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.coffee_first_drip_time_milliseconds)
        .format('mm:ss' + this.getMillisecondsFormat());
    } else {
      formatted = moment
        .utc(secs * 1000)
        .add('milliseconds', this.coffee_first_drip_time_milliseconds)
        .format('mm:ss');
    }

    if (moment.utc(secs * 1000).hours() > 0) {
      if (millisecondsEnabled) {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.coffee_first_drip_time_milliseconds)
          .format('HH:mm:ss' + this.getMillisecondsFormat());
      } else {
        formatted = moment
          .utc(secs * 1000)
          .add('milliseconds', this.coffee_first_drip_time_milliseconds)
          .format('HH:mm:ss');
      }
    }
    return formatted;
  }

  public getFormattedBrewTime(): string {
    const secs = this.brew_time;
    let formattingStr: string = 'HH:mm:ss';
    const millisecondsEnabled: boolean =
      this.getSettingsStorageInstance().getSettings().brew_milliseconds;
    if (millisecondsEnabled) {
      formattingStr = 'HH:mm:ss' + this.getMillisecondsFormat();
    }
    const formatted = moment
      .utc(secs * 1000)
      .add('milliseconds', this.brew_time_milliseconds)
      .format(formattingStr);
    return formatted;
  }

  /**
   * Return the caffeine amount in grams (0.8 % of the ground coffee)
   * https://coffee.stackexchange.com/a/324
   */
  public getCaffeineAmount(): number {
    return this.grind_weight * 0.008;
  }

  /** The caffeine of the brew, without the share of decaffeinated beans. */
  public getCaffeinatedAmount(): number {
    if (!hasBeanParts(this)) {
      return this.getBean().decaffeinated || !(this.grind_weight > 0)
        ? 0
        : this.getCaffeineAmount();
    }
    const grams = beanPartsOfBrew(this)
      .filter((_part) => !this.beanOf(_part.bean).decaffeinated)
      .reduce((_sum, _part) => _sum + _part.grind_weight, 0);
    return grams * 0.008;
  }

  public getFormattedCoffeeBrewTime(): string {
    const secs = this.brew_time;
    let formattingStr: string = 'HH:mm:ss';
    const millisecondsEnabled: boolean =
      this.getSettingsStorageInstance().getSettings().brew_milliseconds;
    if (millisecondsEnabled) {
      formattingStr = 'HH:mm:ss' + this.getMillisecondsFormat();
    }
    const start = moment()
      .startOf('day')
      .add('seconds', secs)
      .add('milliseconds', this.brew_time_milliseconds);
    if (
      this.coffee_first_drip_time > 0 ||
      this.coffee_first_drip_time_milliseconds
    ) {
      const diffing = moment()
        .startOf('day')
        .add('seconds', this.coffee_first_drip_time)
        .add('milliseconds', this.coffee_first_drip_time_milliseconds);
      if (this.coffee_first_drip_time > this.brew_time) {
        return ' - ' + moment.utc(diffing.diff(start)).format(formattingStr);
      } else {
        return moment.utc(start.diff(diffing)).format(formattingStr);
      }
    } else {
      return start.format(formattingStr);
    }
  }

  private getBeanStorageInstance(): UIBeanStorage {
    let uiBeanStorage: UIBeanStorage;
    uiBeanStorage = UIBeanStorage.getInstance();

    return uiBeanStorage;
  }

  private getPreparationStorageInstance(): UIPreparationStorage {
    let uiPreparationStorage: UIPreparationStorage;
    uiPreparationStorage = UIPreparationStorage.getInstance();

    return uiPreparationStorage;
  }
  private getSettingsStorageInstance(): UISettingsStorage {
    let uiSettingsStorage: UISettingsStorage;
    uiSettingsStorage = UISettingsStorage.getInstance();

    return uiSettingsStorage;
  }
  private getMillStorageInstance(): UIMillStorage {
    let uiMillStorage: UIMillStorage;
    uiMillStorage = UIMillStorage.getInstance();

    return uiMillStorage;
  }

  private getWaterStorageInstance(): UIWaterStorage {
    let uiWaterStorage: UIWaterStorage;
    uiWaterStorage = UIWaterStorage.getInstance();

    return uiWaterStorage;
  }

  public getCoordinateMapLink(): string {
    if (this.coordinates && this.coordinates.latitude) {
      return `https://maps.google.com/?q=${this.coordinates.latitude},${this.coordinates.longitude}`;
    }
    return undefined;
  }

  public isArchived(): boolean {
    const mill: Mill = this.getMill();
    const preparation: Preparation = this.getPreparation();
    // With several beans, archived only when all of them are.
    const beanFinished = hasBeanParts(this)
      ? beansArchiveMark(
          beanUuidsOfBrew(this),
          (_uuid) =>
            (this.getBeanStorageInstance().getByUUID(_uuid) as IBean)
              ?.finished ?? false,
        ) === true
      : this.getBean().finished;

    if (beanFinished || mill.finished || preparation.finished) {
      return true;
    }
    return false;
  }

  /**
   * Sorry for this, but angular hates inputs which are string and needs numbers
   */
  public fixDataTypes(): boolean {
    let fixNeeded: boolean = false;

    if (Number(this.brew_quantity) !== this.brew_quantity) {
      this.brew_quantity = Number(this.brew_quantity);
      fixNeeded = true;
    }

    if (Number(this.grind_weight) !== this.grind_weight) {
      this.grind_weight = Number(this.grind_weight);
      fixNeeded = true;
    }

    if (Number(this.mill_speed) !== this.mill_speed) {
      this.mill_speed = Number(this.mill_speed);
      fixNeeded = true;
    }

    if (Number(this.brew_temperature) !== this.brew_temperature) {
      this.brew_temperature = Number(this.brew_temperature);
      fixNeeded = true;
    }

    if (Number(this.brew_temperature_time) !== this.brew_temperature_time) {
      this.brew_temperature_time = Number(this.brew_temperature_time);
      fixNeeded = true;
    }
    if (Number(this.brew_time) !== this.brew_time) {
      this.brew_time = Number(this.brew_time);
      fixNeeded = true;
    }

    if (Number(this.brew_quantity) !== this.brew_quantity) {
      this.brew_quantity = Number(this.brew_quantity);
      fixNeeded = true;
    }

    if (Number(this.coffee_first_drip_time) !== this.coffee_first_drip_time) {
      this.coffee_first_drip_time = Number(this.coffee_first_drip_time);
      fixNeeded = true;
    }

    if (Number(this.coffee_blooming_time) !== this.coffee_blooming_time) {
      this.coffee_blooming_time = Number(this.coffee_blooming_time);
      fixNeeded = true;
    }

    return fixNeeded;
  }

  public getGraphPath(_type: BREW_GRAPH_TYPE = BREW_GRAPH_TYPE.BREW) {
    if (_type === BREW_GRAPH_TYPE.BREW) {
      return 'brews/' + this.config.uuid + '_flow_profile.json';
    } else if (_type === BREW_GRAPH_TYPE.IMPORTED_GRAPH) {
      if (
        this.reference_flow_profile?.type ===
        REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH
      ) {
        return 'importedGraph/' + this.config.uuid + '_flow_profile.json';
      }
    }
    return '';
  }

  public getBeanAgeByBrewDate() {
    const bean: IBean = this.getBeanStorageInstance().getByUUID(
      this.bean,
    ) as IBean;
    if (bean) {
      if (bean.roastingDate) {
        const roastingDate = moment(bean.roastingDate);
        const brewTime = moment.unix(this.config.unix_timestamp);

        return brewTime.diff(roastingDate, 'days');
      }
    }

    return -1;
  }

  public hasPhotos() {
    return this.attachments && this.attachments.length > 0;
  }
}
