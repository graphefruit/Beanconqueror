import { ChangeDetectionStrategy, Component } from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { focusOnEnter } from '../../settings/group/focus-on-enter';
import { LogContentComponent } from './log-content.component';

/** The log page of Info & help; a search hit for a log switch opens it with `?focus=<id>`. */
@Component({
  selector: 'log',
  templateUrl: './log.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    HeaderComponent,
    LogContentComponent,
  ],
})
export class LogComponent {
  private readonly focusTarget = focusOnEnter();

  public async ionViewDidEnter(): Promise<void> {
    await this.focusTarget();
  }
}
