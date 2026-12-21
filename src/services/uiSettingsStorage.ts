import { Service } from '@angular/core';

import { Settings } from '../classes/settings/settings';
import { StorageClass } from '../classes/storageClass';
import { EXPERIENCE_MODE_ENUM } from '../enums/settings/experienceMode';
import { ISettings } from '../interfaces/settings/iSettings';
import {
  applyPatch,
  NEW_INSTALL_SETTINGS,
  newInstallationSettings,
} from '../stores/settings/settings-rules';

@Service()
export class UISettingsStorage extends StorageClass {
  /**
   * Singelton instance
   */
  public static instance: UISettingsStorage;
  private settings: Settings = new Settings();
  private isSettingsInitialized = -1;
  private settingsIsTakenOver: () => void;
  /** Resolves when `isSettingsInitialized` is set, also after a failed read. */
  private readonly settingsTakenOver = new Promise<void>((resolve) => {
    this.settingsIsTakenOver = resolve;
  });

  public static getInstance(): UISettingsStorage {
    if (UISettingsStorage.instance) {
      return UISettingsStorage.instance;
    }

    return undefined;
  }

  constructor() {
    super('SETTINGS');

    if (UISettingsStorage.instance === undefined) {
      UISettingsStorage.instance = this;
    }
    super.storageReady().then(
      async () => {
        const entries: any[] = this.getAllEntries();
        if (entries.length > 0) {
          // We already had some settings here.
          if (this.settings === undefined) {
            this.settings = new Settings();
          }
          this.settings.initializeByObject(entries[0]);
          this.isSettingsInitialized = 1;
          this.settingsIsTakenOver();
        } else {
          // Take the new settings obj.
          await this.startNewSettings();
          const data: any = await super.add(this.settings);
          this.settings = new Settings();
          this.settings.initializeByObject(data);
          this.isSettingsInitialized = 1;
          this.settingsIsTakenOver();
        }
      },
      () => {
        // Outsch, cant do much.
        this.isSettingsInitialized = 0;
        this.settingsIsTakenOver();
      },
    );
  }

  public async initializeStorage() {
    await super.__initializeStorage();
  }

  public async storageReady(): Promise<any> {
    const already = this.isSettingsInitialized !== -1;
    await this.settingsTakenOver;
    if (this.isSettingsInitialized === 1) {
      this.uiLog.log(
        already
          ? `Storage ${this.DB_PATH} - already - ready`
          : `Storage ${this.DB_PATH} ready`,
      );
      return undefined;
    }
    this.uiLog.log(
      already
        ? `Storage ${this.DB_PATH} - already - not - ready`
        : `Storage ${this.DB_PATH} not ready`,
    );
    return Promise.reject();
  }

  public async reinitializeStorage() {
    await super.reinitializeStorage();

    await super.storageReady().then(
      async () => {
        const entries: any[] = this.getAllEntries();
        if (entries.length > 0) {
          // We already had some settings here.

          // Issue found - when we add new data types or over import, we need to clean up settings before and then initialize by object
          this.settings = new Settings();
          this.settings.initializeByObject(entries[0]);
        } else {
          await this.startNewSettings();
          const data: any = await super.add(this.settings);
          this.settings = new Settings();
          this.settings.initializeByObject(data);
        }
      },
      () => {
        // Outsch, cant do much.
      },
    );
  }
  /**
   * Settings created now start with the values of a new installation. When
   * the app picks the advanced mode on its own, the note about the mode is
   * still to be shown and the welcome is not. Only a new installation gets the brew fields sorted
   * by topic: when just the settings went missing, the first sorting backs up
   * the data first, which needs no flat list stored yet.
   */
  private async startNewSettings(): Promise<void> {
    const mode = await this.experienceModeForNewSettings();
    applyPatch(
      this.settings,
      mode === EXPERIENCE_MODE_ENUM.BEGINNER
        ? newInstallationSettings()
        : NEW_INSTALL_SETTINGS,
    );
    this.settings.user.experience_mode = mode;
    const usedBefore = mode === EXPERIENCE_MODE_ENUM.ADVANCED;
    this.settings.user.mode_hint_pending = usedBefore;
    // Whoever used the app before is not welcomed again; only the questions
    // never answered are asked.
    this.settings.welcome_page_showed = usedBefore;
  }

  /**
   * Settings are created when none are stored. On a new installation that
   * starts the beginner mode. If brews, beans or finished data updates are
   * already stored, the app has been used before and only the settings went
   * missing, so the advanced mode is kept. When that cannot be read, the
   * advanced mode is used as well, so an existing user is never downgraded.
   */
  private async experienceModeForNewSettings(): Promise<EXPERIENCE_MODE_ENUM> {
    try {
      const version: unknown = await this.uiStorage.getOrFail('VERSION');
      if (
        Array.isArray(version) &&
        version.some(
          (_entry) =>
            Array.isArray(_entry?.updatedDataVersions) &&
            _entry.updatedDataVersions.length > 0,
        )
      ) {
        return EXPERIENCE_MODE_ENUM.ADVANCED;
      }
      for (const key of ['BREWS', 'BEANS']) {
        const stored: unknown = await this.uiStorage.getOrFail(key);
        if (Array.isArray(stored) && stored.length > 0) {
          return EXPERIENCE_MODE_ENUM.ADVANCED;
        }
      }
      return EXPERIENCE_MODE_ENUM.BEGINNER;
    } catch (ex) {
      this.uiLog.log(
        'Settings - Could not check for existing data, keep advanced mode',
        ex,
      );
      return EXPERIENCE_MODE_ENUM.ADVANCED;
    }
  }

  public getSettings(): Settings {
    return this.settings;
  }

  /**
   * Whether the person still has to be told which experience mode the app
   * chose for them and that it can be changed (IUserProfile.mode_hint_pending).
   */
  public isModeHintPending(): boolean {
    return this.settings.user.mode_hint_pending === true;
  }

  /**
   * To be called once the note about the experience mode was shown; it is
   * not shown again. Resolves whether the settings were stored.
   */
  public async markModeHintShown(): Promise<boolean> {
    if (!this.isModeHintPending()) {
      return true;
    }
    this.settings.user.mode_hint_pending = false;
    const saved = await this.saveSettings(this.settings);
    if (!saved) {
      // Still stored as pending, so it stays pending here as well.
      this.settings.user.mode_hint_pending = true;
    }
    return saved;
  }

  public async saveSettings(settings: ISettings | Settings): Promise<boolean> {
    return await super.storeOnlyEntry(settings);
  }
}
