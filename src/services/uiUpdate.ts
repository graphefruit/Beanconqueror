import { inject, Service } from '@angular/core';

import { ModalController, Platform } from '@ionic/angular';

import { App } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { TranslateService } from '@ngx-translate/core';
import { keys, maxBy } from 'lodash';

import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { FAILED_DATA_UPDATE_STORAGE_KEY } from '../classes/changeTracking/localStorageKeys';
import { Mill } from '../classes/mill/mill';
import { RepeatBrewParameter } from '../classes/parameter/repeatBrewParameter';
import { Preparation } from '../classes/preparation/preparation';
import { Settings } from '../classes/settings/settings';
import { Version } from '../classes/version/iVersion';
import { BREW_DISPLAY_IMAGE_TYPE } from '../enums/brews/brewDisplayImageType';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { IBeanInformation } from '../interfaces/bean/iBeanInformation';
import { UpdatePopoverComponent } from '../popover/update-popover/update-popover.component';
import { BrewReferencesService } from './brewReferences/brew-references.service';
import { ChangeTrackingMigrationService } from './changeTracking/change-tracking-migration.service';
import { DuplicateEntriesMigrationService } from './changeTracking/duplicate-entries-migration.service';
import {
  DATA_UPDATES,
  DataUpdateSignal,
  dataUpdateSignal,
  keepsEarlierMigrationBackup,
  nextFailedDataUpdate,
  showsFailedDataUpdateHint,
} from './dataUpdates/data-update-rules';
import { ShareService } from './shareService/share-service.service';
import { UIAlert } from './uiAlert';
import { UIBeanStorage } from './uiBeanStorage';
import { UIBrewStorage } from './uiBrewStorage';
import { UIExportImportHelper } from './uiExportImportHelper';
import { UIFileHelper } from './uiFileHelper';
import { UIHelper } from './uiHelper';
import { UILog } from './uiLog';
import { UIMillStorage } from './uiMillStorage';
import { UIPreparationStorage } from './uiPreparationStorage';
import { UISettingsStorage } from './uiSettingsStorage';
import { UIStorage } from './uiStorage';
import { UiVersionStorage } from './uiVersionStorage';

/**
 * The updates that run on every imported backup, also when its VERSION
 * entry lists them as done: brews of an older app can be in it.
 */
const REOPENED_AFTER_IMPORT = ['UPDATE_18', 'UPDATE_20'];

@Service()
export class UIUpdate {
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiLog = inject(UILog);
  private readonly uiVersionStorage = inject(UiVersionStorage);
  private readonly platform = inject(Platform);
  private readonly modalCtrl = inject(ModalController);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly translate = inject(TranslateService);
  private readonly uiStorage = inject(UIStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly changeTrackingMigration = inject(
    ChangeTrackingMigrationService,
  );
  private readonly duplicateEntriesMigration = inject(
    DuplicateEntriesMigrationService,
  );
  private readonly brewReferences = inject(BrewReferencesService);
  private readonly uiExportImportHelper = inject(UIExportImportHelper);
  private readonly shareService = inject(ShareService);
  /**
   * The first update of this check that is done in memory but not stored as
   * done yet; it runs again at the next start.
   */
  private unsavedUpdate: string | undefined;

  /**
   * `_afterImport`: the stored data was just replaced by a backup chosen
   * in the settings. Its VERSION entry tells which updates the installation
   * it comes from had run, but UPDATE_18 and UPDATE_20 run on each of these
   * backups. A backup restored at the start goes by its VERSION entry alone.
   *
   * Before the first open update the current data is written into a backup
   * file, once; whether one of an earlier start is kept, see
   * keepsEarlierMigrationBackup(), after an import never. When it cannot be
   * written, none of them runs and the next start tries again. Not for an
   * empty database, and not for the updates opened again by an import: the
   * imported file holds that data, and the data before the import was
   * backed up already.
   *
   * When the stored data cannot be read, neither the backup nor an update
   * runs; the next start tries again.
   *
   * Returns the outcome for Matomo, see dataUpdateSignal().
   */
  public async checkUpdate(
    _afterImport: boolean = false,
  ): Promise<DataUpdateSignal | undefined> {
    this.uiLog.info('Check updates');
    const dataState = await this.uiStorage.getDataState();
    if (dataState === 'unknown') {
      this.uiLog.error(
        'Check updates - the data could not be read, nothing is backed up or updated',
      );
      return undefined;
    }
    const hasData = dataState === 'data';
    const isOpen = (_update: string) =>
      !this.uiVersionStorage.getVersion().checkIfDataVersionWasUpdated(_update);
    const openAtStart = hasData && DATA_UPDATES.some(isOpen);
    const noneDone = DATA_UPDATES.every(isOpen);
    let backedUp = true;
    this.unsavedUpdate = undefined;

    try {
      let backupPending = openAtStart;
      if (_afterImport) {
        for (const update of REOPENED_AFTER_IMPORT) {
          await this.__reopenDataVersion(update);
        }
      }
      const version: Version = this.uiVersionStorage.getVersion();
      const _silentUpdate = hasData;
      for (const updateVersion of DATA_UPDATES) {
        if (version.checkIfDataVersionWasUpdated(updateVersion) === false) {
          if (!_silentUpdate) {
            // Something needs to be updated, so show loading spinner
            await this.uiAlert.showLoadingSpinner();
            break;
          }
        }
      }

      let failedUpdate: string | undefined;
      for (const updateVersion of DATA_UPDATES) {
        if (
          backupPending &&
          !version.checkIfDataVersionWasUpdated(updateVersion)
        ) {
          backupPending = false;
          // A backup that throws counts as failed.
          backedUp = false;
          const previousFailed: unknown = noneDone
            ? await this.uiStorage.get(FAILED_DATA_UPDATE_STORAGE_KEY)
            : undefined;
          backedUp = await this.uiExportImportHelper.writeBackupBeforeMigration(
            updateVersion,
            // The data was just replaced, a kept backup holds other data.
            !_afterImport &&
              keepsEarlierMigrationBackup(
                updateVersion,
                noneDone,
                previousFailed,
              ),
          );
          if (!backedUp) {
            break;
          }
        }
        // An update that is not done ends the check: the updates after it
        // build on it and run in order at a later start.
        if (
          !(await this.__checkUpdateForDataVersion(updateVersion, !hasData))
        ) {
          failedUpdate = updateVersion;
          break;
        }
      }
      // The user was told already when the backup failed.
      if (backedUp && hasData && !_afterImport) {
        await this.__noteFailedUpdate(failedUpdate);
      }
    } catch (ex) {
      if (this.uiAlert.isLoadingSpinnerShown()) {
        await this.uiAlert.hideLoadingSpinner();
      }
    }
    if (this.uiAlert.isLoadingSpinnerShown()) {
      await this.uiAlert.hideLoadingSpinner();
    }
    return dataUpdateSignal(
      openAtStart,
      backedUp,
      this.unsavedUpdate ?? DATA_UPDATES.find(isOpen),
    );
  }

  private async __updateDataVersion(_version): Promise<boolean> {
    const promise: Promise<boolean> = new Promise(async (resolve, reject) => {
      try {
        switch (_version) {
          case 'UPDATE_1':
            this.__stored(await this.brewReferences.addStandardMill());
            // We made an update, filePath just could storage one image, but we want to storage multiple ones.
            if (this.uiBeanStorage.getAllEntries().length > 0) {
              const beans: Array<any> = this.uiBeanStorage.getAllEntries();
              let needsUpdate: boolean = false;
              for (const bean of beans) {
                if (
                  bean.filePath !== undefined &&
                  bean.filePath !== null &&
                  bean.filePath !== ''
                ) {
                  bean.attachments.push(bean.filePath);
                  delete bean.filePath;
                  needsUpdate = true;
                } else if (
                  bean.filePath !== undefined &&
                  bean.filePath !== null &&
                  bean.filePath === ''
                ) {
                  delete bean.filePath;
                  needsUpdate = true;
                }
                const beanInformation: IBeanInformation =
                  {} as IBeanInformation;
                if (
                  bean.variety ||
                  bean.country ||
                  (bean.processing && bean.bean_information.length <= 0)
                ) {
                  beanInformation.country = bean.country;
                  beanInformation.variety = bean.variety;
                  beanInformation.processing = bean.processing;

                  bean.bean_information.push(beanInformation);
                  needsUpdate = true;
                }
                if (
                  'variety' in bean ||
                  'country' in bean ||
                  'processing' in bean
                ) {
                  delete bean.country;
                  delete bean.variety;
                  delete bean.processing;
                  needsUpdate = true;
                }
                if (bean.bean_information.length <= 0) {
                  // Add empty one.
                  bean.bean_information.push(beanInformation);
                  needsUpdate = true;
                }
                if (bean.fixDataTypes() || needsUpdate) {
                  this.__stored(
                    await this.uiBeanStorage.update(bean, { touch: false }),
                  );
                }
              }
            }

            if (this.uiPreparationStorage.getAllEntries().length > 0) {
              const preparations: Array<any> =
                this.uiPreparationStorage.getAllEntries();
              let needsUpdate: boolean = false;
              for (const preparation of preparations) {
                if (preparation.style_type === undefined) {
                  preparation.style_type = preparation.getPresetStyleType();
                  needsUpdate = true;
                }
                if (needsUpdate) {
                  const preparationBrews: Array<any> = this.uiBrewStorage
                    .getAllEntries()
                    .filter(
                      (e) =>
                        e.method_of_preparation === preparation.config.uuid,
                    );
                  if (
                    preparation.style_type === PREPARATION_STYLE_TYPE.ESPRESSO
                  ) {
                    for (const brew of preparationBrews) {
                      if (
                        brew.brew_beverage_quantity === 0 &&
                        brew.brew_quantity > 0
                      ) {
                        brew.brew_beverage_quantity = brew.brew_quantity;
                        brew.brew_beverage_quantity_type =
                          brew.brew_quantity_type;
                        this.__stored(
                          await this.uiBrewStorage.update(brew, {
                            touch: false,
                          }),
                        );
                      }
                    }
                  }
                  this.__stored(
                    await this.uiPreparationStorage.update(preparation, {
                      touch: false,
                    }),
                  );
                }
              }
            }
            // Fix wrong types
            if (this.uiBrewStorage.getRawEntries().length > 0) {
              const brews: Array<Brew> = this.uiBrewStorage.getAllEntries();
              for (const brew of brews) {
                if (brew.fixDataTypes()) {
                  this.__stored(
                    await this.uiBrewStorage.update(brew, { touch: false }),
                  );
                }
              }
            }

            const settings: any = this.uiSettingsStorage.getSettings();
            if (
              settings.brew_order.after.tds === null ||
              settings.brew_order.after.tds === undefined
            ) {
              const settingsAfter = settings.brew_order.after;
              const maxKey = maxBy(
                keys(settingsAfter),
                (o) => settingsAfter[o],
              );
              const highestNumber = settingsAfter[maxKey];
              settings.brew_order.after.tds = highestNumber + 1;
              this.__stored(
                await this.uiSettingsStorage.saveSettings(settings),
              );
            }
            if (
              settings.brew_order.after.brew_beverage_quantity === null ||
              settings.brew_order.after.brew_beverage_quantity === undefined
            ) {
              const settingsAfter = settings.brew_order.after;
              const maxKey = maxBy(
                keys(settingsAfter),
                (o) => settingsAfter[o],
              );
              const highestNumber = settingsAfter[maxKey];
              settings.brew_order.after.brew_beverage_quantity =
                highestNumber + 1;
              this.__stored(
                await this.uiSettingsStorage.saveSettings(settings),
              );
            }

            if (
              settings.brew_order.before.method_of_preparation_tool === null ||
              settings.brew_order.before.method_of_preparation_tool ===
                undefined
            ) {
              const settingsBefore = settings.brew_order.before;
              const maxKey = maxBy(
                keys(settingsBefore),
                (o) => settingsBefore[o],
              );
              const highestNumber = settingsBefore[maxKey];
              settings.brew_order.before.method_of_preparation_tool =
                highestNumber + 1;

              settings.manage_parameters.brew_time = settings.brew_time;
              settings.manage_parameters.brew_temperature_time =
                settings.brew_temperature_time;
              settings.manage_parameters.grind_size = settings.grind_size;
              settings.manage_parameters.grind_weight = settings.grind_weight;
              settings.manage_parameters.mill = settings.mill;
              settings.manage_parameters.mill_speed = settings.mill_speed;
              settings.manage_parameters.mill_timer = settings.mill_timer;
              settings.manage_parameters.pressure_profile =
                settings.pressure_profile;
              // This will be fixed value
              settings.manage_parameters.method_of_preparation = true;
              settings.manage_parameters.bean_type = true;
              settings.manage_parameters.mill = true;

              settings.manage_parameters.brew_quantity = settings.brew_quantity;
              settings.manage_parameters.brew_temperature =
                settings.brew_temperature;
              settings.manage_parameters.note = settings.note;
              settings.manage_parameters.attachments = settings.attachments;
              settings.manage_parameters.rating = settings.rating;
              settings.manage_parameters.coffee_type = settings.coffee_type;
              settings.manage_parameters.coffee_concentration =
                settings.coffee_concentration;
              settings.manage_parameters.coffee_first_drip_time =
                settings.coffee_first_drip_time;
              settings.manage_parameters.coffee_blooming_time =
                settings.coffee_blooming_time;
              settings.manage_parameters.set_last_coffee_brew =
                settings.set_last_coffee_brew;
              settings.manage_parameters.set_custom_brew_time =
                settings.set_custom_brew_time;
              settings.manage_parameters.tds = settings.tds;
              settings.manage_parameters.brew_beverage_quantity =
                settings.brew_beverage_quantity;

              // This will be fixed value
              settings.default_last_coffee_parameters.method_of_preparation = true;

              // With this property there also came the change that we moved all parameters to manage_parameters
              this.__stored(
                await this.uiSettingsStorage.saveSettings(settings),
              );
            }

            delete settings.brew_time;
            delete settings.brew_temperature_time;
            delete settings.grind_size;
            delete settings.grind_weight;
            delete settings.mill;
            delete settings.mill_speed;
            delete settings.mill_timer;
            delete settings.pressure_profile;
            delete settings.brew_quantity;
            delete settings.brew_temperature;
            delete settings.note;
            delete settings.attachments;
            delete settings.rating;
            delete settings.coffee_type;
            delete settings.coffee_concentration;
            delete settings.coffee_first_drip_time;
            delete settings.coffee_blooming_time;
            delete settings.set_last_coffee_brew;
            delete settings.set_custom_brew_time;
            delete settings.tds;
            delete settings.brew_beverage_quantity;

            this.__stored(await this.uiSettingsStorage.saveSettings(settings));

            break;
          case 'UPDATE_2':
            const settings_v2: Settings = this.uiSettingsStorage.getSettings();
            // Reset after we've set new brewfilter
            settings_v2.resetFilter();
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v2),
            );
            break;
          case 'UPDATE_3':
            const settings_v3: any = this.uiSettingsStorage.getSettings();
            // Delete old analytics property
            delete settings_v3.analytics;
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v3),
            );
            break;
          case 'UPDATE_4':
            if (this.platform.is('capacitor') && this.platform.is('ios')) {
              // Greenbean and roasting machines just existing in this updated version then.
              const allEntries: Array<Brew | Mill | Preparation | Bean> = [
                ...this.uiBrewStorage.getAllEntries(),
                ...this.uiMillStorage.getAllEntries(),
                ...this.uiPreparationStorage.getAllEntries(),
                ...this.uiBeanStorage.getAllEntries(),
              ];

              if (allEntries.length > 0) {
                this.uiLog.log(
                  `${_version} - Check ${allEntries.length} entries`,
                );
                // The files are moved before their entry is written: run again,
                // it could no longer find the files of an entry not stored.
                let notStored_v4 = 0;
                let entryIndex: number = -1;
                for (const entry of allEntries) {
                  entryIndex++;
                  try {
                    this.uiLog.log(
                      `${_version} - Check entry ${entryIndex} of ${allEntries.length}`,
                    );
                    let entryNeedsUpdate: boolean = false;
                    for (let i = 0; i < entry.attachments.length; i++) {
                      this.uiLog.log(`${_version} - Check attachments ${i}`);
                      // We don't have a real path here, just the name
                      let oldPath = entry.attachments[i];
                      if (oldPath.startsWith('/')) {
                        // Remove the first slash
                        oldPath = oldPath.substr(1);
                      }
                      this.uiLog.log(
                        `${_version} - Move file from data directory to document directory; Name: ${oldPath}`,
                      );
                      await Filesystem.rename({
                        directory: Directory.Data,
                        from: oldPath,
                        to: oldPath,
                        toDirectory: Directory.Documents,
                      });
                      const { uri: newPath } = await Filesystem.getUri({
                        path: oldPath,
                        directory: Directory.Documents,
                      });

                      this.uiLog.log(
                        `${_version} Update path from ${oldPath} to ${newPath}`,
                      );
                      entry.attachments[i] = newPath;
                      entryNeedsUpdate = true;
                    }

                    if (entryNeedsUpdate) {
                      this.uiLog.log(
                        `${_version} - Update entry ${entryIndex} of ${allEntries.length}`,
                      );

                      this.uiAlert.setLoadingSpinnerMessage(
                        this.translate.instant('UPDATE_ENTRY_OF', {
                          index: entryIndex,
                          count: allEntries.length,
                        }),
                      );

                      let storageToUpdate:
                        | UIBrewStorage
                        | UIBeanStorage
                        | UIPreparationStorage
                        | UIMillStorage;
                      if (entry instanceof Brew) {
                        storageToUpdate = this.uiBrewStorage;
                      } else if (entry instanceof Mill) {
                        storageToUpdate = this.uiMillStorage;
                      } else if (entry instanceof Preparation) {
                        storageToUpdate = this.uiPreparationStorage;
                      } else if (entry instanceof Bean) {
                        storageToUpdate = this.uiBeanStorage;
                      }
                      if (
                        !(await storageToUpdate.update(entry, { touch: false }))
                      ) {
                        notStored_v4++;
                      }
                    }
                  } catch (ex) {
                    this.uiLog.log(
                      `${_version} - Update exception ${ex.message}`,
                    );
                  }
                }
                this.__logNotStored(_version, notStored_v4);
              }
            }
            break;
          case 'UPDATE_5':
            const settings_v5: any = this.uiSettingsStorage.getSettings();
            if (
              settings_v5.brew_order.before.water === null ||
              settings_v5.brew_order.before.water === undefined
            ) {
              const settings_v5Before = settings_v5.brew_order.before;
              const maxKey = maxBy(
                keys(settings_v5Before),
                (o) => settings_v5Before[o],
              );
              const highestNumber = settings_v5Before[maxKey];

              settings_v5.brew_order.before.water = highestNumber + 1;
              settings_v5.brew_order.before.bean_weight_in = highestNumber + 2;
              settings_v5.brew_order.before.vessel = highestNumber + 3;
              // Run again after the settings were stored, it would leave out
              // the preparations, so it does not run again.
              let notStored_v5 = 0;
              if (!(await this.uiSettingsStorage.saveSettings(settings_v5))) {
                notStored_v5++;
              }

              const preparations_v5: any =
                this.uiPreparationStorage.getAllEntries();
              for (const prep of preparations_v5) {
                prep.brew_order.before.water = highestNumber + 1;
                prep.brew_order.before.bean_weight_in = highestNumber + 2;
                prep.brew_order.before.vessel = highestNumber + 3;
                if (
                  !(await this.uiPreparationStorage.update(prep, {
                    touch: false,
                  }))
                ) {
                  notStored_v5++;
                }
              }
              this.__logNotStored(_version, notStored_v5);
            }
            break;
          case 'UPDATE_6':
            const beans_v6: any = this.uiBeanStorage.getAllEntries();
            for (const bean of beans_v6) {
              // We have issues with references, so we deep copy to remove them
              bean.bean_information = this.uiHelper.cloneData(
                bean.bean_information,
              );
              this.__stored(
                await this.uiBeanStorage.update(bean, { touch: false }),
              );
            }

            const settings_v6: any = this.uiSettingsStorage.getSettings();
            // Delete old onces
            delete settings_v6.bean_filter;
            delete settings_v6.green_bean_filter;

            // Reset filter, because we got a new sort on beans
            settings_v6.resetFilter();
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v6),
            );

            const preparations_v6: Array<Preparation> =
              this.uiPreparationStorage.getAllEntries();
            for (const prep_v6 of preparations_v6) {
              for (const tool of prep_v6.tools) {
                tool.archived = false;
              }
              this.__stored(
                await this.uiPreparationStorage.update(prep_v6, {
                  touch: false,
                }),
              );
            }

            break;
          case 'UPDATE_7':
            const settings_v7: any = this.uiSettingsStorage.getSettings();
            // Convert to number, after we've missed out
            settings_v7.brew_rating_steps = Number(
              settings_v7.brew_rating_steps,
            );
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v7),
            );

            break;
          case 'UPDATE_8':
            const settings_v8: any = this.uiSettingsStorage.getSettings();
            // Convert to number, after we've missed out
            if (
              settings_v8.brew_rating_steps === null ||
              settings_v8.brew_rating_steps === undefined
            ) {
              settings_v8.brew_rating_steps = 1;
            }
            if (
              settings_v8.bean_rating_steps === null ||
              settings_v8.bean_rating_steps === undefined
            ) {
              settings_v8.bean_rating_steps = 1;
            }
            // Reset matomo analytics to undefined, so we get another update
            settings_v8.matomo_analytics = undefined;
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v8),
            );

            break;

          case 'UPDATE_9':
            // Already existing installation which has more then one bean.
            const settings_v9: Settings = this.uiSettingsStorage.getSettings();
            settings_v9.repeat_coffee_parameters = new RepeatBrewParameter();
            const beansListV9: Array<Bean> = this.uiBeanStorage.getAllEntries();
            if (beansListV9.length > 0) {
              this.uiLog.info(
                'Update 9 - We found more then zero beans, therefore its an existing instance, we need to update the beans, so the user will see all details again',
              );

              settings_v9.bean_manage_parameters.activateAll();
            }

            settings_v9.graph.FILTER.temperature = true;
            settings_v9.graph.ESPRESSO.temperature = true;

            // Reset filter, because we got a new sort on beans
            settings_v9.resetFilter();
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v9),
            );
            const preparationListV9: Array<Preparation> =
              this.uiPreparationStorage.getAllEntries();
            for (const prep of preparationListV9) {
              prep.repeat_coffee_parameters = new RepeatBrewParameter();
              prep.repeat_coffee_parameters.repeat_coffee_active = false;
              prep.repeat_coffee_parameters.coffee_first_drip_time = false;
              prep.repeat_coffee_parameters.brew_beverage_quantity = false;
              prep.repeat_coffee_parameters.brew_quantity = false;
              this.__stored(
                await this.uiPreparationStorage.update(prep, { touch: false }),
              );
            }

            break;
          case 'UPDATE_10':
            const settings_v10: Settings = this.uiSettingsStorage.getSettings();
            settings_v10.resetFilter();
            settings_v10.resetBeanSort();
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v10),
            );
            break;
          case 'UPDATE_11':
            //#776 - We added a new beansort, thats why we reset the bean sort here.
            const settings_v11: Settings = this.uiSettingsStorage.getSettings();
            settings_v11.resetBeanSort();
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v11),
            );
            break;
          case 'UPDATE_12':
            const settings_v12: Settings = this.uiSettingsStorage.getSettings();
            settings_v12.graph.FILTER.weightSecond = true;
            settings_v12.graph.FILTER.realtime_flowSecond = true;

            settings_v12.resetBrewSort();

            settings_v12.bluetooth_ignore_anomaly_values = false;
            settings_v12.bluetooth_ignore_negative_values = false;
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v12),
            );
            break;
          case 'UPDATE_13':
            const settings_v13: Settings = this.uiSettingsStorage.getSettings();
            settings_v13.resetBrewFilter();
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v13),
            );
            break;
          case 'UPDATE_14':
            const settings_v14: any = this.uiSettingsStorage.getSettings();
            if (settings_v14.brew_display_bean_image === true) {
              settings_v14.brew_display_image_type =
                BREW_DISPLAY_IMAGE_TYPE.BEAN;
            }
            delete settings_v14.brew_display_bean_image;
            this.__stored(
              await this.uiSettingsStorage.saveSettings(settings_v14),
            );
            break;
          case 'UPDATE_15': {
            const beans_v15: Array<Bean> = this.uiBeanStorage.getAllEntries();
            // Run again, it would convert the beans already stored a second
            // time, so it does not run again.
            let notStored_v15 = 0;
            for (const bean of beans_v15) {
              let updated = false;
              if (
                bean.bean_roast_information &&
                bean.bean_roast_information.first_crack_minute
              ) {
                bean.bean_roast_information.first_crack_minute = Math.round(
                  bean.bean_roast_information.first_crack_minute * 60,
                );
                updated = true;
              }
              if (
                bean.bean_roast_information &&
                bean.bean_roast_information.second_crack_minute
              ) {
                bean.bean_roast_information.second_crack_minute = Math.round(
                  bean.bean_roast_information.second_crack_minute * 60,
                );
                updated = true;
              }
              if (
                updated &&
                !(await this.uiBeanStorage.update(bean, { touch: false }))
              ) {
                notStored_v15++;
              }
            }
            this.__logNotStored(_version, notStored_v15);
            break;
          }
          case 'UPDATE_16':
            // Fills in the change info of all stored entries and stores the
            // user profile of existing installations. It also runs on new
            // installations, where the collections are empty and nothing is
            // written. When something could not be stored it is not marked
            // as done, so the next start continues it.
            if (!(await this.changeTrackingMigration.run())) {
              resolve(false);
              return;
            }
            break;
          case 'UPDATE_17':
            // Removes identical copies of entries that share a uuid and
            // gives differing copies a new uuid when nothing depends on the
            // shared one. Collections without such copies are not written.
            // When something could not be stored it is not marked as done,
            // so the next start continues it.
            if (!(await this.duplicateEntriesMigration.run())) {
              resolve(false);
              return;
            }
            break;
          case 'UPDATE_18':
            // Takes the preparation tools out of each brew that do not
            // belong to its preparation. Unlike the updates before, the
            // changed brews count as changed, so a sync passes them on.
            // When the brews or preparations are not read or something
            // could not be stored it is not marked as done, so the next
            // start runs it again.
            if (!(await this.brewReferences.removeForeignTools())) {
              resolve(false);
              return;
            }
            break;
          case 'UPDATE_19':
            // Points the brews that the grinder "Standard" was added for at
            // it; up to now they were stored with an empty grinder.
            if (!(await this.brewReferences.repairStandardMill())) {
              resolve(false);
              return;
            }
            break;
          case 'UPDATE_20':
            // Moves the vessels the brews kept as name and weight of their
            // own into the list of vessels.
            if (!(await this.brewReferences.moveVesselsIntoList())) {
              resolve(false);
              return;
            }
            break;
          default:
            break;
        }
        resolve(true);
      } catch (ex) {
        this.uiLog.log('Update exception occured: ' + ex.message);
        resolve(false);
      }
    });
    return promise;
  }

  /**
   * Counts the starts in a row at which `_failed`, the update that did not
   * finish, stayed open, on this installation only. At the second one the
   * user is told once that the data before it is backed up, and can share
   * the logs. Never rejects: the count is only a reason for the hint.
   */
  private async __noteFailedUpdate(_failed: string | undefined): Promise<void> {
    try {
      const previous: unknown = await this.uiStorage.get(
        FAILED_DATA_UPDATE_STORAGE_KEY,
      );
      const next = nextFailedDataUpdate(previous, _failed);
      if (next) {
        await this.uiStorage.set(FAILED_DATA_UPDATE_STORAGE_KEY, next);
      } else if (previous !== null && previous !== undefined) {
        await this.uiStorage.remove(FAILED_DATA_UPDATE_STORAGE_KEY);
      }
      // Only on a device is the data backed up before the updates.
      if (showsFailedDataUpdateHint(next) && this.platform.is('capacitor')) {
        const choice = await this.uiAlert.showConfirmWithYesNoTranslation(
          'DATA_UPDATE_FAILED',
          'DATA_UPDATE_FAILED_TITLE',
          'SHARE_LOGS',
          'OK',
          true,
        );
        if (choice === 'YES') {
          await this.shareService.shareLogs();
        }
      }
    } catch (ex) {
      this.uiLog.error('Data updates - failed update not noted', ex);
    }
  }

  /**
   * Stored as not run before it runs again, so a run that fails is repeated
   * at the next start.
   */
  private async __reopenDataVersion(_dataVersion: string): Promise<void> {
    const version: Version = this.uiVersionStorage.getVersion();
    if (version.checkIfDataVersionWasUpdated(_dataVersion)) {
      version.updatedDataVersions = version.updatedDataVersions.filter(
        (_version) => _version !== _dataVersion,
      );
      await this.uiVersionStorage.saveVersion(version);
    }
  }

  /** Resolves whether the update is done, at this or at an earlier start. */
  private async __checkUpdateForDataVersion(
    _dataVersion: string,
    _silentUpdate: boolean,
  ): Promise<boolean> {
    const version: Version = this.uiVersionStorage.getVersion();
    let somethingUpdated: boolean = false;

    this.uiLog.info('Check updates');

    if (version.checkIfDataVersionWasUpdated(_dataVersion) === false) {
      this.uiLog.info('Data version ' + _dataVersion + ' - Update');
      try {
        const updated: boolean = await this.__updateDataVersion(_dataVersion);
        if (updated) {
          version.pushUpdatedDataVersion(_dataVersion);
          somethingUpdated = true;
        } else {
          this.uiLog.info(
            'Data version ' + _dataVersion + ' - could not update',
          );
        }
      } catch (ex) {
        this.uiLog.error(
          'Data version ' + _dataVersion + ' - could not update ' + ex.message,
        );
      }
    } else {
      this.uiLog.info('Data version ' + _dataVersion + ' - No Update');
      return true;
    }

    if (somethingUpdated) {
      // Each save stores every update done so far.
      this.unsavedUpdate ??= _dataVersion;
      if (await this.uiVersionStorage.saveVersion(version)) {
        this.unsavedUpdate = undefined;
      }
    }
    return somethingUpdated;
  }

  /**
   * Ends a data update when one of its writes was not stored: it is not
   * recorded as done then and runs again at the next start. Only for the
   * updates that come to the same result when they run again on data they
   * changed in part.
   */
  private __stored(_saved: boolean): void {
    if (!_saved) {
      throw new Error('a write was not stored');
    }
  }

  /**
   * For the updates that would change entries a second time when they ran
   * again on data they changed in part: writes that were not stored are only
   * logged, and the update is recorded as done all the same.
   */
  private __logNotStored(_version: string, _notStored: number): void {
    if (_notStored > 0) {
      this.uiLog.error(
        `${_version} - ${_notStored} writes not stored, not run again`,
      );
    }
  }

  /** Never rejects: the start goes on without the update screen. */
  public async checkUpdateScreen(): Promise<void> {
    try {
      let versionCode: string;
      if (this.platform.is('capacitor')) {
        versionCode = (await App.getInfo()).version;
      } else {
        // Hardcored for testing
        versionCode = '8.8.0';
      }
      const version: Version = this.uiVersionStorage.getVersion();
      const displayingVersions =
        version.whichUpdateScreensShallBeDisplayed(versionCode);

      if (displayingVersions.length > 0) {
        await this.__showUpdateScreen(displayingVersions);

        for (const v of displayingVersions) {
          version.pushUpdatedVersion(v);
        }
        await this.uiVersionStorage.saveVersion(version);
      }
    } catch (ex) {
      this.uiLog.error('Update screen - not shown', ex);
    }
  }

  private async __showUpdateScreen(showingVersions: Array<string>) {
    const modal = await this.modalCtrl.create({
      component: UpdatePopoverComponent,
      id: 'update-popover',
      showBackdrop: true,
      componentProps: { versions: showingVersions },
    });
    await modal.present();
    await modal.onWillDismiss();
  }
}
