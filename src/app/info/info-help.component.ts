import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
} from '@angular/core';

import { IonItem, IonLabel, IonList, Platform } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { RowLinkDirective } from '../../directive/row-link.directive';
import { ShareService } from '../../services/shareService/share-service.service';
import { UILog } from '../../services/uiLog';
import { activeDeviceLogs } from '../../stores/settings/settings-rules';
import { SettingsStore } from '../../stores/settings/settings.store';
import { ProfilePane } from '../profile/profile-pane';
import { SectionTitleComponent } from '../settings/group/section-title.component';
import { readAppVersion } from './app-version';

const INFO = '/home/profile/info';

/**
 * The group "Info & help" (K5, section 7): help (support, sharing the logs,
 * the log switches), the app and the legal texts. Only content: the page
 * around it brings header and ion-content, so the profile can also show it
 * beside the hub.
 */
@Component({
  selector: 'app-info-help',
  templateUrl: './info-help.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionTitleComponent,
    RowLinkDirective,
    TranslatePipe,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class InfoHelpComponent {
  private readonly shareService = inject(ShareService);
  private readonly settings = inject(SettingsStore).settings;
  /** Beside the hub on a wide tablet, the logs open there. */
  protected readonly pane = inject(ProfilePane, { optional: true });

  protected readonly links = {
    contact: `${INFO}/contact`,
    logs: `${INFO}/logs`,
    about: `${INFO}/about`,
    legal: [
      { link: `${INFO}/impressum`, labelKey: 'NAV_IMPRESSUM' },
      { link: `${INFO}/privacy`, labelKey: 'NAV_PRIVACY' },
      { link: `${INFO}/terms`, labelKey: 'NAV_TERMS' },
      { link: `${INFO}/cookie`, labelKey: 'NAV_COOKIE' },
      { link: `${INFO}/licences`, labelKey: 'NAV_LICENCES' },
    ],
  } as const;

  /** The line under "About": the version, on a device only. */
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);
  protected readonly version = resource({
    loader: () => readAppVersion(this.platform, this.uiLog),
  });

  /** The devices whose log is on, for the line under "Logs". */
  protected readonly activeLogs = computed(() =>
    activeDeviceLogs(this.settings()),
  );

  protected async shareLogs(): Promise<void> {
    await this.shareService.shareLogs();
  }
}
