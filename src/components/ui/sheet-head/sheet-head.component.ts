import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * Lets a sheet be closed by swiping and by a tap beside it, or not: closed
 * while it writes, nobody would be told how the write ended.
 */
export function setSheetDismissible(
  modal: HTMLIonModalElement | null,
  dismissible: boolean,
): void {
  if (modal) {
    modal.canDismiss = dismissible;
    modal.backdropDismiss = dismissible;
  }
}

/**
 * The head of every sheet: the title on the start side as a heading
 * of level 1, which wraps and is never cut off, "✕" at the end. A sheet that
 * leads on from another has "‹" before the title, named after where it goes.
 * `closed` and `back` pass the button, from which the sheet finds its modal.
 */
@Component({
  selector: 'app-sheet-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './sheet-head.component.scss',
  host: { '[class.with-back]': '!!backName()' },
  template: `
    @if (backName(); as name) {
      <button
        type="button"
        class="close back"
        [attr.aria-label]="name"
        (click)="back.emit($event.currentTarget)"
      >
        <ion-icon name="chevron-back-outline" aria-hidden="true" />
      </button>
    }
    <div class="text">
      <!-- prettier-ignore -->
      <h1 #heading class="title" tabindex="-1" [attr.id]="titleId()" [attr.aria-label]="titleSaid() || null">{{ title() }}</h1>
      <ng-content />
    </div>
    @if (actionIcon(); as icon) {
      <button
        type="button"
        class="close action"
        [attr.aria-label]="actionName()"
        (click)="acted.emit()"
      >
        <ion-icon [name]="icon" aria-hidden="true" />
        @if (actionCount() > 0) {
          <span class="badge" aria-hidden="true">{{ actionCount() }}</span>
        }
      </button>
    }
    @if (closable()) {
      <button
        type="button"
        class="close"
        [attr.aria-label]="'CLOSE' | translate"
        (click)="closed.emit($event.currentTarget)"
      >
        <ion-icon name="close-outline" aria-hidden="true" />
      </button>
    }
  `,
})
export class SheetHeadComponent {
  public readonly title = input.required<string>();
  /** The title as said, where it is said other than it is shown. */
  public readonly titleSaid = input('');
  /** Id of the title, for what it names. */
  public readonly titleId = input<string>();
  /** False while the sheet must not close, e.g. while it sends to a machine. */
  public readonly closable = input(true);
  public readonly closed = output<EventTarget | null>();
  /** Name of "‹", "Back" or e.g. "Back to View"; without it the head has none. */
  public readonly backName = input<string>();
  public readonly back = output<EventTarget | null>();
  /** A symbol before "✕", e.g. searching again; named by `actionName`. */
  public readonly actionIcon = input<string>();
  public readonly actionName = input('');
  /** Shown on that symbol when above 0, e.g. the filters set; `actionName` says it as well. */
  public readonly actionCount = input(0);
  public readonly acted = output<void>();

  private readonly heading =
    viewChild.required<ElementRef<HTMLElement>>('heading');

  public constructor() {
    addIcons({ closeOutline, chevronBackOutline });
  }

  /** Puts the focus on the title, e.g. once it has changed. */
  public focus(): void {
    this.heading().nativeElement.focus();
  }
}
