import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  chevronForwardOutline,
  warningOutline,
} from 'ionicons/icons';

import { Sentence } from '../../../interfaces/i18n/sentence';
import { largeTextOfApp } from '../cell-grid/large-text';
import { SentenceComponent } from '../sentence/sentence.component';

/**
 * A row of a section card (`app-detail-group rows`) that opens a page or a sheet: its name,
 * the value at the end of the same line, and below it a quiet line, or several. With `strong`
 * the name leads and its lines stand right below it, as in a list of entries. `adds` makes
 * it "+ Add …", which has no arrow; `still` only shows, without a button.
 *
 * `locked` it stays where it is and says why in its quiet line. It still takes the focus and
 * reports a tap, so the page can say the reason aloud.
 */
@Component({
  selector: 'app-open-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet, SentenceComponent],
  styleUrl: './open-row.component.scss',
  host: { '[class.large]': 'large()' },
  template: `
    <ng-template #words>
      @if (said()) {
        <!-- In its content: the name of a button has to hold the words that it shows. -->
        <span class="visually-hidden">{{ said() }}</span>
      }
      <span class="shown" [attr.aria-hidden]="said() ? 'true' : null">
        @if (adds()) {
          <ion-icon class="plus" name="add-outline" aria-hidden="true" />
        }
        <span class="name">{{ name() }}</span>
        @if (value()) {
          &ngsp;<app-sentence class="value" [text]="value()" />
        }
        @if (lines().length > 0 || warning() || warningRoom()) {
          &ngsp;
          <span class="lines">
            @for (line of lines(); track $index) {
              <span class="line">{{ line }}</span>&ngsp;
            }
            @if (warning()) {
              <span class="line warning"
                ><ion-icon name="warning-outline" aria-hidden="true" /><span>{{
                  warning()
                }}</span></span
              >
            } @else if (warningRoom()) {
              <span
                class="line room"
                aria-hidden="true"
                [attr.data-text]="warningRoom()"
              ></span>
            }
          </span>
        }
      </span>
    </ng-template>
    @if (still()) {
      <div class="row" [class.strong]="strong()">
        <ng-container [ngTemplateOutlet]="words" />
      </div>
    } @else {
      <button
        type="button"
        class="row"
        [class.strong]="strong()"
        [class.adds]="adds()"
        [attr.id]="controlId() || null"
        [attr.aria-haspopup]="
          opens() === 'dialog' && !locked() ? 'dialog' : null
        "
        [attr.aria-disabled]="locked() || null"
        (click)="opened.emit()"
      >
        <ng-container [ngTemplateOutlet]="words" />
        @if (arrow() && !adds()) {
          <ion-icon
            class="arrow"
            name="chevron-forward-outline"
            [flipRtl]="true"
            aria-hidden="true"
          />
        }
      </button>
    }
  `,
})
export class OpenRowComponent {
  public readonly name = input.required<string>();
  /** A word or numbers at the end of the line of the name. */
  public readonly value = input<Sentence>('');
  /** The quiet line below, or several. */
  public readonly hint = input<string | readonly string[]>('');
  /** Something is not as it should be: a line of its own with a sign. */
  public readonly warning = input('');
  /** The warning that may come later: its lines keep their place until then. */
  public readonly warningRoom = input('');
  /** The name leads, over its lines. */
  public readonly strong = input(false, { transform: booleanAttribute });
  /** "+ Add …". */
  public readonly adds = input(false, { transform: booleanAttribute });
  /** Not where a button of its own follows the row. */
  public readonly arrow = input(true);
  /** Only shows. */
  public readonly still = input(false, { transform: booleanAttribute });
  /** It can do nothing now; its quiet line says why. */
  public readonly locked = input(false);
  public readonly opens = input<'dialog' | 'page'>('dialog');
  /**
   * What a screen reader hears, where what is shown reads badly: all of it in one sentence,
   * the warning included. It begins with the name.
   */
  public readonly said = input('');
  /** Id of the button, for the focus to come back to. */
  public readonly controlId = input('');
  public readonly opened = output();

  protected readonly large = largeTextOfApp();
  protected readonly lines = computed(() =>
    [this.hint()].flat().filter((line) => line !== ''),
  );

  public constructor() {
    addIcons({ addOutline, chevronForwardOutline, warningOutline });
  }
}
