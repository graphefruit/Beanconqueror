import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Injector,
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

import { PluralKeyPipe } from '../../../pipes/plural-key';
import { SheetHeadComponent } from '../sheet-head/sheet-head.component';

/** The answer chosen; undefined when the sheet was closed. */
type DeleteChoice = 'archive' | 'delete' | undefined;

/** What the sheet says; the title and text default to deleting brews along. */
interface DeleteSheetTexts {
  brews: number;
  deletePlural: string;
  titlePlural?: string;
  textPlural?: string;
  params?: Readonly<Record<string, unknown>>;
  /** A button "Cancel" below deleting, besides × in the head. */
  cancel?: boolean;
  /** The entry is in the archive already: no "Archive instead". */
  archived?: boolean;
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
  imports: [
    TranslatePipe,
    PluralKeyPipe,
    IonButton,
    IonIcon,
    IonContent,
    SheetHeadComponent,
  ],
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
      [title]="titlePlural() | pluralKey: brews() | translate: counted()"
      (closed)="close($event, undefined)"
    />
    <ion-content class="ion-padding">
      @let text = textPlural() | pluralKey: brews() | translate: counted();
      <p class="bq-measure text">{{ text }}</p>
      <div class="answers">
        @if (!archived()) {
          <ion-button
            class="bq-primary"
            color="accent"
            expand="block"
            (click)="close($event.target, 'archive')"
          >
            {{ 'DELETE_SHEET_ARCHIVE' | translate }}
          </ion-button>
        }
        <ion-button
          class="bq-text"
          fill="clear"
          (click)="close($event.target, 'delete')"
        >
          <ion-icon slot="start" name="trash-outline" aria-hidden="true" />
          {{ deletePlural() | pluralKey: brews() | translate: counted() }}
        </ion-button>
        @if (cancel() || archived()) {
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
  public readonly archived = input(false);

  protected readonly counted = computed(() => ({
    ...this.params(),
    count: this.brews(),
  }));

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
    // ask() is static, so the pipe that picks the plural form is made here.
    const plural = Injector.create({
      providers: [
        { provide: TranslateService, useValue: translate },
        PluralKeyPipe,
      ],
    }).get(PluralKeyPipe);
    const title = plural.transform(
      props.titlePlural ?? 'DELETE_SHEET_TITLE',
      props.brews,
    );
    const modal = await modalController.create({
      component: DeleteSheetComponent,
      cssClass: 'bq-sheet',
      ...(tablet
        ? {}
        : {
            breakpoints: [0, 1],
            initialBreakpoint: 1,
            handleBehavior: 'none',
          }),
      componentProps: props,
      // The title in the head is a heading, not the dialog's name.
      htmlAttributes: {
        'aria-label': translate.instant(title, {
          ...props.params,
          count: props.brews,
        }) as string,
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
