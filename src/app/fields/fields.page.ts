import { ChangeDetectionStrategy, Component } from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { focusOnEnter } from '../settings/group/focus-on-enter';
import { FieldsOverviewComponent } from './fields-overview.component';

/**
 * Profile › Fields: the fields of the template, which every method without its own follows,
 * of every method, and of a bean in its form and on its card. A way from the beans opens it
 * at their fields.
 */
@Component({
  selector: 'app-fields-page',
  templateUrl: './fields.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    FieldsOverviewComponent,
    IonHeader,
    IonBackButton,
    IonContent,
  ],
})
export class FieldsPage {
  private readonly focusTarget = focusOnEnter();

  public ionViewDidEnter(): Promise<void> {
    return this.focusTarget();
  }
}

export default FieldsPage;
