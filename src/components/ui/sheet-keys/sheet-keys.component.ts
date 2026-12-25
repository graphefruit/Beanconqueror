import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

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
  host: { '[class.more]': 'hasMore()' },
  template: `
    @for (key of keys(); track key.press) {
      <button
        type="button"
        [class.main]="key.isMain"
        [attr.aria-label]="key.said"
        (click)="pressed.emit(key.press)"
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
  /** The last element of the content above, which is out of sight as long as there is more. */
  public readonly below = input<HTMLElement>();
  public readonly pressed = output<Press>();

  protected readonly hasMore = signal(false);

  public constructor() {
    afterRenderEffect((onCleanup) => {
      const end = this.below();
      if (!end) {
        return;
      }
      const watcher = new IntersectionObserver((seen) =>
        this.hasMore.set(!seen.at(-1).isIntersecting),
      );
      watcher.observe(end);
      onCleanup(() => watcher.disconnect());
    });
  }
}
