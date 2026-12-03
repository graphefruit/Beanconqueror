import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import LINK_TRACKING from '../../../data/tracking/linkTracking';
import { ShareService } from '../../../services/shareService/share-service.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { SectionTitleComponent } from '../../settings/group/section-title.component';

/**
 * Support & contact: the ways to the support, each an action that leaves the
 * page (the share dialog, Discord, the website, GitHub).
 */
@Component({
  selector: 'contact',
  templateUrl: './contact.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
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

  public async shareLogs(): Promise<void> {
    await this.shareService.shareLogs();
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
