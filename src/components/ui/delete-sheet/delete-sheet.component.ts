import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  hideSheetHandle,
  SheetHeadComponent,
} from '../sheet-head/sheet-head.component';

/** The answer chosen; undefined when the sheet was closed. */
type DeleteChoice = 'archive' | 'delete' | undefined;

/** `<prefix>_ONE` or `<prefix>_OTHER` with the count and `params`. */
function countKey(
  prefix: string,
  count: number,
  params: Readonly<Record<string, unknown>> = {},
) {
  return {
    key: `${prefix}_${count === 1 ? 'ONE' : 'OTHER'}`,
    params: { ...params, count },
  };
}

/** What the sheet says; the title and text default to deleting brews along. */
interface DeleteSheetTexts {
  brews: number;
  deletePlural: string;
  titlePlural?: string;
  textPlural?: string;
  params?: Readonly<Record<string, unknown>>;
  /** A button "Cancel" below deleting, besides × in the head. */
  cancel?: boolean;
}

/** The role the sheet closes with when one of its answers was chosen. */
const CHOSEN = 'chosen';

/**
 * Asked before an entry with brews is deleted: "Used in N brews", or
 * "Delete “Tap”?" with the brews in the text (`titlePlural`), with
 * archiving as the main answer over the full width and deleting as a text
 * button in the accent with the bin (V4 B2). Closes with the answer, or
 * without one.
 */
@Component({
  selector: 'app-delete-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [TranslatePipe, IonButton, IonIcon, IonContent, SheetHeadComponent],
  styles: `
    .answers {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: var(--bq-space-2);
    }

    .answers ion-button {
      min-height: calc(var(--bq-touch-target) + var(--bq-space-1));
      margin: 0;
    }

    /* Only deleting is red; "Cancel" is no second danger (V5 T13). */
    .answers ion-button.cancel {
      --color: var(--bq-text-primary);
    }

    /* The text right below the head: 8 to 12 under the title (V4 B2). */
    ion-content {
      --padding-top: 0;
    }

    .text {
      margin-block-start: 0;
    }
  `,
  template: `
    <app-sheet-head
      [title]="title().key | translate: title().params"
      (closed)="close($event, undefined)"
    />
    <ion-content class="ion-padding">
      <p class="bq-measure text">{{ text().key | translate: text().params }}</p>
      <div class="answers">
        <ion-button
          class="bq-primary"
          color="accent"
          expand="block"
          (click)="close($event.target, 'archive')"
        >
          {{ 'DELETE_SHEET_ARCHIVE' | translate }}
        </ion-button>
        <ion-button
          class="bq-text"
          fill="clear"
          (click)="close($event.target, 'delete')"
        >
          <ion-icon slot="start" name="trash-outline" aria-hidden="true" />
          {{ remove().key | translate: remove().params }}
        </ion-button>
        @if (cancel()) {
          <ion-button
            class="bq-text cancel"
            fill="clear"
            (click)="close($event.target, undefined)"
          >
            {{ 'CANCEL' | translate }}
          </ion-button>
        }
      </div>
    </ion-content>
  `,
})
export class DeleteSheetComponent {
  /** The brews deleting the entry takes along; set through componentProps. */
  public readonly brews = input.required<number>();
  /** Count key of the text button, e.g. "Delete grinder and N brews". */
  public readonly deletePlural = input.required<string>();
  /** Count keys of title and text, for an entry whose brews stay. */
  public readonly titlePlural = input('DELETE_SHEET_TITLE');
  public readonly textPlural = input('DELETE_SHEET_TEXT');
  /** Further parameters of the texts, such as the name. */
  public readonly params = input<Readonly<Record<string, unknown>>>({});
  public readonly cancel = input(false);

  protected readonly title = computed(() =>
    countKey(this.titlePlural(), this.brews(), this.params()),
  );
  protected readonly text = computed(() =>
    countKey(this.textPlural(), this.brews(), this.params()),
  );
  protected readonly remove = computed(() =>
    countKey(this.deletePlural(), this.brews(), this.params()),
  );

  public constructor() {
    addIcons({ trashOutline });
  }

  /** Opens the sheet, a dialog on a wide tablet; resolves the answer. */
  public static async ask(
    modalController: ModalController,
    translate: TranslateService,
    tablet: boolean,
    props: DeleteSheetTexts,
  ): Promise<DeleteChoice> {
    const title = countKey(
      props.titlePlural ?? 'DELETE_SHEET_TITLE',
      props.brews,
      props.params,
    );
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
    hideSheetHandle(modal);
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
