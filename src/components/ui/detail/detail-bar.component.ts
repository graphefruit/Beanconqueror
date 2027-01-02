import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { createOutline, ellipsisHorizontal } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../header/header.component';
import { headBelowBar } from '../../header/rolling-heads';
import { DetailHeadComponent } from './detail-head.component';

/**
 * The bar of a detail that opens over its list: Back, the kind of the entry as
 * the title, Edit and "…". Once the head of the entry (`app-detail-head` on the
 * same page) has rolled away, its name stands in the place of the title, and a
 * tap on it leads back to the top.
 */
@Component({
  selector: 'app-detail-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, HeaderComponent, IonButton, IonIcon],
  template: `
    <app-header
      [class.bq-head-goes-on]="goesOn()"
      [title]="title()"
      [inPane]="inPane()"
      [runningName]="name()"
      [rolled]="rolled()"
      (runningPressed)="toTop()"
    >
      @if (!inPane()) {
        <ion-button
          header-slot="start"
          fill="clear"
          class="back"
          [attr.aria-label]="'BACK' | translate"
          (click)="back.emit()"
        >
          <ion-icon
            slot="icon-only"
            name="chevron-back-outline"
            aria-hidden="true"
          />
        </ion-button>
      }
      @if (editLabel() !== undefined) {
        <ion-button
          header-slot="end"
          fill="clear"
          class="edit"
          [attr.aria-label]="editLabel() | translate"
          (click)="edit.emit()"
        >
          <ion-icon slot="icon-only" name="create-outline" aria-hidden="true" />
        </ion-button>
      }
      <ion-button
        header-slot="end"
        fill="clear"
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
    </app-header>
  `,
})
export class DetailBarComponent {
  /** The kind of the entry: "Brew", "Bean". */
  public readonly title = input.required<string>();
  /** The name of the entry, which names "…". */
  public readonly name = input.required<string>();
  public readonly menuOpen = input(false);
  /** In the right column beside its list: no Back. */
  public readonly inPane = input(false, { transform: booleanAttribute });
  /** Edit named with its object: "Edit brew"; none where nothing is edited. */
  public readonly editLabel = input<string>();
  public readonly back = output<void>();
  public readonly edit = output<void>();
  public readonly more = output<void>();

  private readonly head = headBelowBar(DetailHeadComponent);
  protected readonly rolled = computed(() => this.head()?.rolled());
  /** The head of the entry ends in the red line while it is in sight. */
  protected readonly goesOn = computed(() => this.rolled() === false);

  public constructor() {
    addIcons({ ellipsisHorizontal, createOutline });
  }

  protected toTop(): void {
    void this.head()?.element.closest('ion-content')?.scrollToTop(0);
  }
}
