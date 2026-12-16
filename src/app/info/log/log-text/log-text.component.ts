import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonRow,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import { UILog } from '../../../../services/uiLog';

@Component({
  selector: 'log-text',
  templateUrl: './log-text.component.html',
  styleUrls: ['./log-text.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class LogTextComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiLog = inject(UILog);

  public readonly logString = signal('');

  public ngOnInit(): void {
    this.logString.set(JSON.stringify(this.uiLog.getLogs()));
    this.uiLog.loadEarlier().then(
      () => this.logString.set(JSON.stringify(this.uiLog.getLogs())),
      // The entries of this session still help.
      (error: unknown) =>
        this.uiLog.error('Logs - earlier log entries not read', error),
    );
  }

  public dismiss(): void {
    this.modalController.dismiss({
      dismissed: true,
    });
  }
}
