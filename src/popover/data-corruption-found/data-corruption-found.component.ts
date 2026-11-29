import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonRow,
  IonTitle,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import type {
  BackupCounts,
  BackupEntries,
} from '../../services/uiExportImportHelper';

@Component({
  selector: 'app-data-corruption-found',
  templateUrl: './data-corruption-found.component.html',
  styleUrls: ['./data-corruption-found.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonTitle,
    IonContent,
    IonCard,
    IonCardContent,
    IonIcon,
    IonFooter,
    IonRow,
    IonCol,
    IonButton,
  ],
})
export class DataCorruptionFoundComponent {
  private readonly modalController = inject(ModalController);

  public static POPOVER_ID: string = 'data-corruption-found-popover';

  // Set by UIExportImportHelper.showDataCorruptionPopover through the modal's componentProps.
  /** The entries stored on the device. */
  public readonly actualUIStorageDataObj = input<BackupCounts>();
  /** The entries of the backup file. */
  public readonly backupDataObj = input<BackupEntries>();

  constructor() {
    addIcons({ alertCircleOutline });
    try {
      // Only the buttons answer the question.
      const hardwareBack = inject(Platform).backButton.subscribeWithPriority(
        9999,
        () => undefined,
      );
      inject(DestroyRef).onDestroy(() => hardwareBack.unsubscribe());
    } catch {
      // Without a back button there is nothing to hold back.
    }
  }

  public async dismiss() {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      DataCorruptionFoundComponent.POPOVER_ID,
    );
  }

  public async import() {
    void this.modalController.dismiss(
      {
        dismissed: true,
        import: true,
      },
      undefined,
      DataCorruptionFoundComponent.POPOVER_ID,
    );
  }
}
