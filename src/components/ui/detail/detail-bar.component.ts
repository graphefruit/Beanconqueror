import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonIcon,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ellipsisHorizontal, pencilOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * The bar of a detail that opens over its list: "‹ Back", the kind of the
 * entry as the title, "Edit" and "…". Where the bar is narrow, Back and Edit
 * keep only their symbols and the title only its name for screen readers.
 * Where the title would be cut ("Röstmasch…"), Edit keeps its pencil only.
 */
@Component({
  selector: 'app-detail-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.squeezed]': 'squeezed()' },
  imports: [
    TranslatePipe,
    IonToolbar,
    IonButtons,
    IonTitle,
    IonButton,
    IonIcon,
  ],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }

    /* 17 in the ink, the chevron 24 two before the word. */
    .back {
      --color: var(--bq-text-primary);
      --padding-start: calc(var(--bq-space-1) / 2);
      --padding-end: var(--bq-space-2);
      min-height: var(--bq-touch-target);
      font-size: var(--bq-type-backlink);
      font-weight: 400;
      text-transform: none;
      letter-spacing: normal;
    }

    .back ion-icon,
    .edit ion-icon {
      font-size: var(--bq-space-6);
    }

    /* 16/600 in the colour of actions. */
    .edit {
      --color: var(--bq-text-accent);
      --ion-toolbar-color: var(--bq-text-accent);
      --padding-start: var(--bq-space-3);
      --padding-end: var(--bq-space-3);
      min-height: var(--bq-touch-target);
      font-size: var(--bq-type-body);
      font-weight: 600;
      text-transform: none;
      letter-spacing: normal;
    }

    .edit ion-icon {
      display: none;
    }

    .more {
      --color: var(--bq-text-primary);
      width: var(--bq-touch-target);
      height: var(--bq-touch-target);
    }

    .more ion-icon {
      font-size: var(--bq-space-6);
    }

    /* 18/700 in one line between the buttons, 4 from each: Ionic keeps 20,
       which cut "Brühung" at 320. */
    ion-title {
      padding-inline: var(--bq-space-1);
    }

    .title {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Measured: the title would be cut beside the word. */
    :host(.squeezed) .edit {
      --color: var(--bq-text-primary);
      --ion-toolbar-color: var(--bq-text-primary);
    }

    :host(.squeezed) .edit .word {
      display: none;
    }

    :host(.squeezed) .edit ion-icon {
      display: inline-block;
    }

    @container (width < 22em) {
      .back .word {
        display: none;
      }
    }

    @container (width < 17em) {
      .edit {
        --color: var(--bq-text-primary);
        --ion-toolbar-color: var(--bq-text-primary);
      }

      .edit .word {
        display: none;
      }

      .edit ion-icon {
        display: inline-block;
      }

      .title {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
  `,
  template: `
    <ion-toolbar class="bq-head">
      @if (!inPane()) {
        <ion-buttons slot="start">
          <ion-button
            class="back"
            [attr.aria-label]="'BACK' | translate"
            (click)="back.emit()"
          >
            <ion-icon name="beanconqueror-chevron-back" aria-hidden="true" />
            <span class="word" aria-hidden="true">{{
              'BACK' | translate
            }}</span>
          </ion-button>
        </ion-buttons>
      }
      <ion-title>
        <span
          #titleText
          class="title"
          [class.visually-hidden]="inPane()"
          role="heading"
          aria-level="1"
          >{{ title() }}</span
        >
      </ion-title>
      <ion-buttons slot="end">
        <ion-button
          #editButton
          class="edit"
          [attr.aria-label]="editLabel() | translate"
          (click)="edit.emit()"
        >
          <span class="word" aria-hidden="true">{{ 'EDIT' | translate }}</span>
          <ion-icon name="pencil-outline" aria-hidden="true" />
        </ion-button>
        <ion-button
          class="more"
          aria-haspopup="dialog"
          [attr.aria-expanded]="menuOpen()"
          [attr.aria-label]="'A11Y.OPTIONS_FOR' | translate: { name: name() }"
          (click)="more.emit()"
        >
          <ion-icon
            slot="icon-only"
            name="ellipsis-horizontal"
            aria-hidden="true"
          />
        </ion-button>
      </ion-buttons>
    </ion-toolbar>
  `,
})
export class DetailBarComponent {
  /** The kind of the entry: "Brew", "Bean". */
  public readonly title = input.required<string>();
  /** The name of the entry, which names "…". */
  public readonly name = input.required<string>();
  public readonly menuOpen = input(false);
  /** In the right column beside its list: no Back, the title only for screen readers. */
  public readonly inPane = input(false, { transform: booleanAttribute });
  /** Edit named with its object: "Edit brew". */
  public readonly editLabel = input.required<string>();
  public readonly back = output<void>();
  public readonly edit = output<void>();
  public readonly more = output<void>();

  private readonly titleText = viewChild<ElementRef<HTMLElement>>('titleText');
  private readonly editButton = viewChild('editButton', { read: ElementRef });
  protected readonly squeezed = signal(false);
  /** The width of Edit with its word, to know when the title fits again. */
  private withWord = 0;

  public constructor() {
    addIcons({ ellipsisHorizontal, pencilOutline });
    // A new title of the same height changes no size: measured after render.
    afterRenderEffect(() => {
      this.title();
      this.fit();
    });
    afterRenderEffect((onCleanup) => {
      const title = this.titleText()?.nativeElement;
      if (!title || typeof ResizeObserver === 'undefined') {
        return;
      }
      const observer = new ResizeObserver(() => this.fit());
      observer.observe(title);
      onCleanup(() => observer.disconnect());
    });
  }

  private fit(): void {
    const title = this.titleText()?.nativeElement;
    const edit = (
      this.editButton()?.nativeElement as HTMLElement | undefined
    )?.getBoundingClientRect().width;
    if (!title || edit === undefined || this.inPane()) {
      return;
    }
    // The width of the text itself: scrollWidth is never below the box.
    const range = title.ownerDocument.createRange();
    range.selectNodeContents(title);
    const text = range.getBoundingClientRect().width;
    if (!this.squeezed()) {
      if (text > title.clientWidth + 1) {
        this.withWord = edit;
        this.squeezed.set(true);
      }
    } else if (text + this.withWord - edit <= title.clientWidth) {
      this.squeezed.set(false);
    }
  }
}
