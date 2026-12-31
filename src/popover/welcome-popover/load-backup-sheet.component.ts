import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
} from '@angular/core';

import { IonContent, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { DataBackupComponent } from '../../app/profile/data/data-backup.component';
import { SheetEdgeComponent } from '../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../components/ui/sheet/open-sheet';

/** The role the sheet closes with once a backup replaced the data. */
const LOADED = 'loaded';

/**
 * "Load backup" of the welcome: the ways to restore of Profile › Data &
 * backup, which ask before anything is replaced and back up the data of the
 * device first.
 */
@Component({
  selector: 'app-load-backup-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    DataBackupComponent,
    TranslatePipe,
    IonContent,
  ],
  styles: `
    ion-content {
      --padding-top: 0;
      --padding-bottom: var(--bq-space-4);
    }
  `,
  template: `
    <app-sheet-head
      [title]="'WELCOME.LOAD_BACKUP' | translate"
      (closed)="close($event)"
    />
    <ion-content>
      <app-sheet-edge />
      <app-data-backup restoreOnly (imported)="loaded()" />
    </ion-content>
  `,
})
export class LoadBackupSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Resolves true once a backup replaced the data, false when closed. */
  public static async open(
    modalController: ModalController,
    tablet: boolean,
  ): Promise<boolean> {
    const { role } = await openSheet(modalController, {
      component: LoadBackupSheetComponent,
      props: {},
      tablet,
    });
    return role === LOADED;
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }

  protected loaded(): void {
    void closeSheet(this.host, undefined, LOADED);
  }
}
