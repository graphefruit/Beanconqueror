import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { sendOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { ShareService } from '../../../services/shareService/share-service.service';
import { focusOnEnter } from '../../settings/group/focus-on-enter';
import { LogContentComponent } from './log-content.component';

/** The log page of Info & help; a search hit for a log switch opens it with `?focus=<id>`. */
@Component({
  selector: 'log',
  templateUrl: './log.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    HeaderComponent,
    HeaderButtonComponent,
    LogContentComponent,
  ],
})
export class LogComponent {
  private readonly shareService = inject(ShareService);
  private readonly focusTarget = focusOnEnter();

  constructor() {
    addIcons({ sendOutline });
  }

  public async ionViewDidEnter(): Promise<void> {
    await this.focusTarget();
  }

  public async send(): Promise<void> {
    await this.shareService.shareLogs();
  }
}
