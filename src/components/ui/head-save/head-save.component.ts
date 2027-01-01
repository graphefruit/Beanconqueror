import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * "Save" of a form, the red key at the end of its head: `<ion-buttons
 * slot="end">` of a toolbar, `header-slot="end"` of `app-header`. While `busy` a
 * second tap does nothing, so no entry is stored twice; the key keeps the focus
 * for when saving fails. A ring says that it goes on once it takes longer than a
 * second. `done` shows a tick in place of the word while the form closes.
 */
@Component({
  selector: 'app-head-save',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, IonSpinner, TranslatePipe],
  styleUrl: './head-save.component.scss',
  template: `
    <button
      type="button"
      [class.done]="done()"
      [disabled]="disabled()"
      [attr.aria-disabled]="held() || null"
      [attr.aria-busy]="busy() || null"
      [attr.aria-label]="say() ? (say() | translate) : null"
      (click)="press()"
    >
      <span class="word">{{ label() | translate }}</span>
      @if (done()) {
        <ion-icon name="checkmark-outline" aria-hidden="true" />
      } @else if (busy()) {
        <ion-spinner class="bq-ring ring" name="crescent" aria-hidden="true" />
      }
    </button>
  `,
})
export class HeadSaveComponent {
  /** It is being saved. */
  public readonly busy = input(false);
  /** The key of its word; "NEXT" where a further step follows. */
  public readonly label = input('SAVE');
  /** The key of its name where that says more; it contains the word. */
  public readonly say = input('');
  /** It is saved, and the form closes. */
  public readonly done = input(false);
  /** Something without which nothing can be saved is missing. */
  public readonly disabled = input(false);
  public readonly save = output();

  protected readonly held = computed(() => this.busy() || this.done());

  public constructor() {
    addIcons({ checkmarkOutline });
  }

  protected press(): void {
    if (!this.held()) {
      this.save.emit();
    }
  }
}
