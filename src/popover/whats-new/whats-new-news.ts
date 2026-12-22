import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { App } from '@capacitor/app';
import { TranslateService } from '@ngx-translate/core';

import { UILog } from '../../services/uiLog';
import {
  NewsTopic,
  newsTopics,
  releasedVersions,
  shortVersion,
  updateLines,
  UpdatePlatform,
  versionsUpTo,
} from '../../stores/settings/whats-new-rules';

/** The web build has no version of its own; it stands for the release the tests know. */
export const WEB_VERSION = '8.8.0';

/** The website lists the news of every version. */
export const ALL_VERSIONS_URL = 'https://beanconqueror.com/changelog/';

/** The news of every version, as the stores get them (fastlane release_notes). */
const NEWS = 'UPDATE_TEXT_TITLE_TITLE';

export interface VersionNews {
  readonly version: string;
  /** "8.8", as people name the version. */
  readonly label: string;
  readonly topics: readonly NewsTopic[];
}

/** "What's new" from the translations: no list of versions to keep up and no network. */
@Service()
export class WhatsNewNews {
  private readonly translate = inject(TranslateService);
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);

  public async appVersion(): Promise<string> {
    return this.platform.is('capacitor')
      ? (await App.getInfo()).version
      : WEB_VERSION;
  }

  /** Every version with news up to the app, newest first; none when the app version is not known. */
  public async upToApp(): Promise<string[]> {
    try {
      return versionsUpTo(this.released(), await this.appVersion());
    } catch (error) {
      this.uiLog.error("What's new - reading the app version failed", error);
      return [];
    }
  }

  /** The versions with news in the app language or in English, the newest first. */
  public released(): string[] {
    const keys: string[] = [];
    const languages = new Set([
      this.translate.getCurrentLang(),
      this.translate.getFallbackLang(),
    ]);
    for (const language of languages) {
      const section: unknown = language
        ? this.translate.getTranslations(language)?.[NEWS]
        : undefined;
      if (section !== null && typeof section === 'object') {
        keys.push(...Object.keys(section));
      }
    }
    return releasedVersions(keys);
  }

  /** The news of `version` for this platform; in English where the app language has none. */
  public news(version: string): VersionNews {
    const own = this.topics(version);
    return {
      version,
      label: shortVersion(version),
      topics: own.length > 0 ? own : this.topics(version, 'en'),
    };
  }

  private topics(version: string, language?: string): NewsTopic[] {
    const platform: UpdatePlatform = this.platform.is('android')
      ? 'android'
      : this.platform.is('ios')
        ? 'ios'
        : 'other';
    return newsTopics(
      updateLines(
        this.translate.instant(
          `${NEWS}.${version}.DESCRIPTION`,
          undefined,
          language,
        ),
        platform,
      ),
    );
  }
}
