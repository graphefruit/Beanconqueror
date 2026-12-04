import {
  ChangeDetectionStrategy,
  Component,
  inject,
  resource,
} from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  Platform,
} from '@ionic/angular';

import { AppLauncher } from '@capacitor/app-launcher';
import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import LINK_TRACKING from '../../../data/tracking/linkTracking';
import { ShareService } from '../../../services/shareService/share-service.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { readAppVersion, supportMailUrl } from '../app-version';

/**
 * Support & contact: the ways to the support, each an action that leaves the
 * page (the share dialog, a mail, Discord, the website, GitHub).
 */
@Component({
  selector: 'contact',
  templateUrl: './contact.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    HeaderComponent,
    SectionTitleComponent,
  ],
})
export class ContactComponent {
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly shareService = inject(ShareService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly platform = inject(Platform);
  private readonly version = resource({
    loader: () => readAppVersion(this.platform, this.uiLog),
  });

  public async shareLogs(): Promise<void> {
    await this.shareService.shareLogs();
  }

  /** Opens the mail app; without one, says where to write instead. */
  public async mailSupport(): Promise<void> {
    const url = supportMailUrl(
      this.version.hasValue() ? this.version.value() : undefined,
    );
    try {
      const { completed } = await AppLauncher.openUrl({ url });
      if (completed === false) {
        throw new Error('No app opened the mail');
      }
    } catch (error) {
      this.uiLog.error('Support: opening the mail failed', error);
      await this.uiAlert.showMessage(
        'INFO_HELP.EMAIL_SUPPORT_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }

  public openDiscord() {
    this.open(LINK_TRACKING.ACTIONS.DISCORD, 'https://discord.gg/vDzA5dZjG8');
  }

  public openGithub() {
    this.open(
      LINK_TRACKING.ACTIONS.GITHUB,
      'https://github.com/graphefruit/Beanconqueror/issues',
    );
  }

  public openWebsite() {
    this.open(LINK_TRACKING.ACTIONS.WEBSITE, 'https://beanconqueror.com');
  }

  private open(action: string, url: string): void {
    this.uiAnalytics.trackEvent(LINK_TRACKING.TITLE, action);
    this.uiHelper.openExternalWebpage(url);
  }
}
