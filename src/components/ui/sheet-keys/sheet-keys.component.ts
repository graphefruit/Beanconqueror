import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { isInSight } from '../sheet/in-sight';

/** A key at the foot of a sheet. */
export interface SheetKey<Press extends string = string> {
  readonly press: Press;
  readonly text: string;
  /** Its name for a screen reader, where the text alone says too little; it holds the text. */
  readonly said?: string;
  /** The name of a registered sign before the text. */
  readonly icon?: string;
  /** What the sheet is there for, in the colour of the app. */
  readonly isMain?: boolean;
  /** Something is lost with it. */
  readonly isDanger?: boolean;
  /** Without a frame, below the main one: it only leads back. */
  readonly isQuiet?: boolean;
  /** In a line of its own, as the first of three. */
  readonly isAlone?: boolean;
  /** It has nothing to do yet, as long as something is missing in the sheet. */
  readonly isWaiting?: boolean;
}

/**
 * The keys at the foot of a sheet of a brew, below its content and always in reach: side by side
 * as they fit, each a pill. While something of the content lies below them there is a line above.
 */
@Component({
  selector: 'app-sheet-keys',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './sheet-keys.component.scss',
  host: { '[class.more]': '!isAtEnd()' },
  template: `
    @for (key of keys(); track key.press) {
      <button
        type="button"
        [class.main]="key.isMain"
        [class.danger]="key.isDanger"
        [class.quiet]="key.isQuiet"
        [class.alone]="key.isAlone"
        [attr.aria-label]="key.said"
        [attr.aria-disabled]="key.isWaiting || null"
        [attr.data-sr-focus]="$first && answers() ? '' : null"
        [attr.aria-describedby]="$first ? answers() : null"
        (click)="press(key)"
      >
        @if (key.icon; as icon) {
          <ion-icon [name]="icon" aria-hidden="true" />
        }
        {{ key.text }}
      </button>
    }
  `,
})
export class SheetKeysComponent<Press extends string = string> {
  public readonly keys = input.required<readonly SheetKey<Press>[]>();
  /** The last element of the content above (`.bq-sheet-end`), out of sight as long as there is more. */
  public readonly below = input<HTMLElement>();
  /** The id of the sentence that they answer: the first one has the focus then, and says it. */
  public readonly answers = input<string>();
  public readonly pressed = output<Press>();

  /** Nothing of the content lies below them. */
  public readonly isAtEnd = isInSight(this.below);

  protected press({ press, isWaiting }: SheetKey<Press>): void {
    if (!isWaiting) {
      this.pressed.emit(press);
    }
  }
}
