import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

/** The answer chosen; undefined when the sheet was closed. */
type DeleteChoice = 'archive' | 'delete' | undefined;

/** `<prefix>_ONE` or `<prefix>_OTHER` with the count. */
function countKey(prefix: string, count: number) {
  return {
    key: `${prefix}_${count === 1 ? 'ONE' : 'OTHER'}`,
    params: { count },
  };
}

/** The role the sheet closes with when one of its answers was chosen. */
const CHOSEN = 'chosen';

/**
 * Asked before an entry with brews is deleted: "Used in N brews", with
 * archiving as the main answer and deleting the entry with its brews as a
 * text button. Closes with the answer, or without one.
 */
@Component({
  selector: 'app-delete-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target, undefined)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            title().key | translate: title().params
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <p class="bq-measure">{{ text().key | translate: text().params }}</p>
      <div class="bq-btnline">
        <ion-button
          class="bq-primary"
          color="accent"
          (click)="close($event.target, 'archive')"
        >
          {{ 'DELETE_SHEET_ARCHIVE' | translate }}
        </ion-button>
        <ion-button
          class="bq-text"
          fill="clear"
          (click)="close($event.target, 'delete')"
        >
          {{ remove().key | translate: remove().params }}
        </ion-button>
      </div>
    </ion-content>
  `,
})
export class DeleteSheetComponent {
  /** The brews deleting the entry takes along; set through componentProps. */
  public readonly brews = input.required<number>();
  /** Count key of the text button, e.g. "Delete grinder and N brews". */
  public readonly deletePlural = input.required<string>();

  protected readonly title = computed(() =>
    countKey('DELETE_SHEET_TITLE', this.brews()),
  );
  protected readonly text = computed(() =>
    countKey('DELETE_SHEET_TEXT', this.brews()),
  );
  protected readonly remove = computed(() =>
    countKey(this.deletePlural(), this.brews()),
  );

  public constructor() {
    addIcons({ closeOutline });
  }

  /** Opens the sheet, a dialog on a wide tablet; resolves the answer. */
  public static async ask(
    modalController: ModalController,
    translate: TranslateService,
    tablet: boolean,
    props: { brews: number; deletePlural: string },
  ): Promise<DeleteChoice> {
    const title = countKey('DELETE_SHEET_TITLE', props.brews);
    const modal = await modalController.create({
      component: DeleteSheetComponent,
      cssClass: 'bq-sheet',
      ...(tablet ? {} : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: props,
      // The title in the head is a heading, not the dialog's name.
      htmlAttributes: {
        'aria-label': translate.instant(title.key, title.params) as string,
      },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<DeleteChoice>();
    return role === CHOSEN ? data : undefined;
  }

  protected async close(
    from: EventTarget | null,
    choice: DeleteChoice,
  ): Promise<void> {
    const modal = (from as HTMLElement | null)?.closest('ion-modal');
    await modal?.dismiss(choice, choice ? CHOSEN : 'cancel');
  }
}
