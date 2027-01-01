import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** A chip of what narrows a list, e.g. "Archive ×". */
export interface ActiveChip {
  readonly key: string;
  /** Shown: "Archive", "Espresso". */
  readonly label: string;
}

/**
 * What narrows a list, under its search: one line with a chip for each
 * value, which removes it. The line never wraps, so the list keeps its place
 * however much is set; it scrolls sideways and fades out where it runs on. Beside it, or
 * below where it is too long, how many entries show, "4 of 11 methods", alone while only a
 * search narrows; the page says the count when it changes. At the end of that line, where
 * nothing scrolls it out of sight, "Reset filters" from two chips on, or from one where the
 * list asks for it.
 */
@Component({
  selector: 'app-active-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  styleUrl: './active-chips.component.scss',
  template: `
    @if (chips().length > 0) {
      <div
        #line
        class="chips"
        role="group"
        [class.more]="more()"
        [attr.aria-label]="'LIST_LIMITS' | translate"
        (scroll)="measure()"
        (focusin)="reveal($event)"
      >
        @for (chip of chips(); track chip.key; let at = $index) {
          <button
            type="button"
            class="chip"
            [attr.data-key]="chip.key"
            [attr.aria-label]="
              'LIST_LIMIT_REMOVE' | translate: { name: chip.label }
            "
            (click)="remove(chip.key, at)"
          >
            <span>{{ chip.label }}</span>
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        }
      </div>
    }
    <div class="foot">
      <p class="status">{{ status() }}</p>
      @if (resettable()) {
        <button type="button" class="reset" (click)="cleared.emit()">
          {{ 'LIST_FILTER_RESET_ALL' | translate }}
        </button>
      }
    </div>
  `,
})
export class ActiveChipsComponent {
  public readonly chips = input.required<readonly ActiveChip[]>();
  /** "4 of 11 methods". */
  public readonly status = input.required<string>();
  /** The key of the chip removed. */
  public readonly removed = output<string>();
  /** "Reset filters": the page clears everything and offers to undo it. */
  public readonly cleared = output<void>();

  /** "Reset filters" already beside one chip, e.g. the reference curves. */
  public readonly resetWithOne = input(false, { transform: booleanAttribute });

  /** The page has a button for that of its own, as below where nothing is found. */
  public readonly resetElsewhere = input(false);

  protected readonly resettable = computed(
    () =>
      !this.resetElsewhere() &&
      this.chips().length >= (this.resetWithOne() ? 1 : 2),
  );
  /** The line runs on past its end. */
  protected readonly more = signal(false);

  private readonly line = viewChild<ElementRef<HTMLElement>>('line');
  /** The chip just removed and where it stood, until the chips change. */
  private removing: { key: string; at: number } | undefined;

  public constructor() {
    addIcons({ closeOutline });
    // Width and text size change whether the line runs on.
    afterRenderEffect((onCleanup) => {
      const line = this.line()?.nativeElement;
      if (!line) {
        return;
      }
      const resize = new ResizeObserver(() => this.measure());
      resize.observe(line);
      onCleanup(() => resize.disconnect());
    });
    // Once a chip has gone the focus goes to the next one, else to the one
    // before; with none left the page moves it.
    afterRenderEffect(() => {
      const chips = this.chips();
      this.measure();
      const removing = this.removing;
      this.removing = undefined;
      if (!removing || chips.some((chip) => chip.key === removing.key)) {
        return;
      }
      const buttons =
        this.line()?.nativeElement.querySelectorAll<HTMLElement>('.chip');
      buttons?.[Math.min(removing.at, buttons.length - 1)]?.focus();
    });
  }

  protected remove(key: string, at: number): void {
    this.removing = { key, at };
    this.removed.emit(key);
  }

  /** A chip reached by the keyboard comes out from under the edge. */
  protected reveal(event: FocusEvent): void {
    (event.target as HTMLElement).scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
  }

  protected measure(): void {
    const line = this.line()?.nativeElement;
    // From right to left scrollLeft counts down from 0.
    this.more.set(
      !!line &&
        line.scrollWidth - line.clientWidth - Math.abs(line.scrollLeft) > 1,
    );
  }
}
