import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';

import { Platform } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { RecognisedMarkComponent } from '../../../components/ui/recognised-mark/recognised-mark.component';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import {
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../../../services/ports/value-picker-port';
import { dateShown, quickDate } from '../../../stores/beans/bean-page-rules';
import { AppClock } from '../../../stores/core/app-clock';

let nextId = 0;

/**
 * A date of the bean page as a row: while empty "Today · Yesterday · Date …",
 * then the date, which opens the date picker to change it, and a button to
 * remove it. The focus goes along when the buttons and the date change places.
 */
@Component({
  selector: 'app-bean-date-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RecognisedMarkComponent],
  styleUrl: './bean-date-row.component.scss',
  host: { '[class.error]': "error() !== ''" },
  template: `
    <span class="label" [id]="labelId"
      >{{ label() | translate }}
      @if (recognised()) {
        <app-recognised-mark />
      }
    </span>
    @if (shown()) {
      <span class="chosen">
        <button
          type="button"
          class="date"
          [attr.aria-describedby]="error() || hint() ? noteId : null"
          [attr.aria-label]="
            'A11Y.CELL_VALUE'
              | translate: { label: (label() | translate), value: shown() }
          "
          (click)="pick()"
        >
          {{ shown() }}
        </button>
        <button
          type="button"
          [attr.aria-label]="
            'A11Y.CELL_VALUE'
              | translate
                : {
                    label: (label() | translate),
                    value: ('DATE_REMOVE' | translate),
                  }
          "
          (click)="set('')"
        >
          {{ 'DATE_REMOVE' | translate }}
        </button>
      </span>
    } @else {
      <span class="quick" role="group" [attr.aria-labelledby]="labelId">
        <button type="button" (click)="choose(0)">
          {{ 'TODAY' | translate }}
        </button>
        <button type="button" (click)="choose(1)">
          {{ 'YESTERDAY' | translate }}
        </button>
        <button
          type="button"
          class="pick"
          [attr.aria-label]="'BEAN_PAGE_DATE_PICK' | translate"
          (click)="pick()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M5 6h14v13H5zM5 10h14M9 4v4M15 4v4" />
          </svg>
        </button>
      </span>
    }
    @if (error() || hint(); as note) {
      <p class="note" [id]="noteId">{{ note | translate }}</p>
    }
  `,
})
export class BeanDateRowComponent {
  private readonly platform = inject(Platform);
  private readonly picker = inject(VALUE_PICKER_PORT);
  private readonly clock = inject(AppClock);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** The stored date, '' for none. */
  public readonly value = input<unknown>('');
  /** The date format of the settings. */
  public readonly format = input('DD.MM.YYYY');
  public readonly recognised = input(false);
  /** Translation key of what is wrong with the date; replaces the hint. */
  public readonly error = input('');
  /** Translation key of what to look at; it holds nothing up. */
  public readonly hint = input('');
  public readonly valueChange = output<string>();

  protected readonly labelId = `bean-date-${nextId++}`;
  protected readonly noteId = `${this.labelId}-note`;
  protected readonly shown = computed(() =>
    dateShown(this.value(), this.format()),
  );

  protected choose(daysBack: number): void {
    this.set(quickDate(this.clock.take(), daysBack));
  }

  /**
   * The date picker of the device; in the browser, which has none, the
   * date is now, as before.
   */
  protected async pick(): Promise<void> {
    if (!this.platform.is('capacitor')) {
      this.set(new Date(this.clock.take()).toISOString());
      return;
    }
    const current = this.value();
    const start =
      typeof current === 'string' && current !== ''
        ? new Date(current)
        : new Date(this.clock.take());
    const value = pickedDateValue(await this.picker.pickDate(start));
    if (value !== undefined) {
      this.set(value);
    }
  }

  protected set(value: string): void {
    this.valueChange.emit(value);
    // The buttons give way to the date, or back: the focus goes along.
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>('button'),
    );
  }
}
