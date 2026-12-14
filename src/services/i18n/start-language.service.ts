import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Settings } from '../../classes/settings/settings';
import { storedOrReported } from '../../classes/storedOrReported';
import { SettingsStore } from '../../stores/settings/settings.store';
import { UIAlert } from '../uiAlert';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { appLanguageOfSystem } from './start-language-rules';

/**
 * Sets the language of the app at the start: the stored one, or on a device
 * without one the language of the system, which is then stored.
 */
@Service()
export class StartLanguageService {
  private readonly platform = inject(Platform);
  private readonly translate = inject(TranslateService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiLog = inject(UILog);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly settingsStore = inject(SettingsStore);

  /**
   * A language that cannot be set must not stop the start: the data updates
   * and an interrupted delete still have to run before the app gets ready.
   */
  public async useDeviceLanguage(): Promise<void> {
    try {
      await this.setDeviceLanguage();
    } catch (ex) {
      this.uiLog.error('Language could not be set, using English', ex);
      moment.locale('en');
      await this.translate
        .use('en')
        .toPromise()
        .catch((enEx) =>
          this.uiLog.error('English texts could not be loaded', enEx),
        );
    }
  }

  private async setDeviceLanguage(): Promise<void> {
    const settings: Settings = this.uiSettingsStorage.getSettings();
    if (this.platform.is('capacitor')) {
      try {
        this.uiLog.info('Its a mobile device, try to set language now');

        if (
          settings.language === null ||
          settings.language === undefined ||
          settings.language === ''
        ) {
          await this.setSystemLanguage();
        } else {
          this.uiLog.info('Language settings already existing, set language');
          const settingLanguage: string = settings.language;
          this.uiLog.log(`Setting language: ${settingLanguage}`);
          await this.translate.use(settingLanguage).toPromise();
          this.uiHelper.setMomentLocale(settingLanguage);
        }
      } catch (ex) {
        this.uiLog.error('Exception occured when setting language', ex);
        await this.translate.use('en').toPromise();
        moment.locale('en');
        await this.saveLanguage('en');
      }
    } else {
      this.uiLog.info(
        'Cant set language for device, because no cordova device',
      );
      if (
        settings.language !== null &&
        settings.language !== undefined &&
        settings.language !== ''
      ) {
        this.uiLog.info(`Set language from settings: ${settings.language}`);
        await this.translate.use(settings.language).toPromise();
        this.uiHelper.setMomentLocale(settings.language);
      } else {
        this.uiLog.info(
          `Set default language from settings, because no settings set: en `,
        );
        await this.translate.use('en').toPromise();
        this.uiHelper.setMomentLocale('en');
        await this.saveLanguage('en');
      }
    }
  }

  /** Uses the language of the system, or English when that fails. */
  private async setSystemLanguage(): Promise<void> {
    try {
      // Run other functions after getting device default lang
      const normalizedSystemLanguage = navigator.language
        .toLowerCase()
        .replace('_', '-');
      this.uiLog.log(`Found system language: ${normalizedSystemLanguage}`);
      const settingLanguage = appLanguageOfSystem(normalizedSystemLanguage);
      this.uiLog.log(`Setting language: ${settingLanguage}`);
      await this.translate.use(settingLanguage).toPromise();
      this.uiHelper.setMomentLocale(settingLanguage);
      await this.saveLanguage(settingLanguage);
    } catch (ex) {
      this.uiLog.error('Exception occured when setting language', ex);
      await this.translate.use('en').toPromise();
      moment.locale('en');
    }
  }

  /**
   * After the language is in use, so that a message on a failure is in it.
   * Not saved, the language is looked up again at the next start.
   */
  private saveLanguage(_language: string): Promise<boolean> {
    return storedOrReported(this.uiAlert, () =>
      this.settingsStore.update((draft) => {
        draft.language = _language;
      }),
    );
  }
}
