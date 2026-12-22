import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import {
  IonButton,
  IonContent,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowDownOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { LogTextComponent } from '../../app/info/log/log-text/log-text.component';

@Component({
  selector: 'app-filesystem-error-popover',
  templateUrl: './filesystem-error-popover.component.html',
  styleUrls: ['./filesystem-error-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonContent, IonButton, IonIcon],
})
export class FilesystemErrorPopoverComponent {
  private readonly modalCtrl = inject(ModalController);

  constructor() {
    addIcons({ arrowDownOutline });
  }

  public async copyLogfiles(): Promise<void> {
    const modal = await this.modalCtrl.create({ component: LogTextComponent });
    await modal.present();
    await modal.onWillDismiss();
  }
}
